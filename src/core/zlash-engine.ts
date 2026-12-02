import { buildSWF, parseSWF, readU32, SWF_TAG_NAMES } from './binary';
import type { SWFDocument, SWFTag } from './binary';
import { collectScriptBlocks, walkTags } from './scripts';
import type { ScriptBlock } from './scripts';
import { ZlashLuaRuntime } from './lua-runtime';
import { decodeKnownTag, encodeKnownTag } from './tag-codecs';
import { analyzeTimeline, analyzeSprite } from './timeline';
import type { Timeline } from './timeline';

export interface OpenResult {
  fileName: string;
  version: number;
  signature: string;
  frameCount: number;
  tagCount: number;
  scripts: ScriptBlock[];
  warnings: string[];
}

export class ZlashEngine {
  private swf: SWFDocument | null = null;
  private scripts: ScriptBlock[] = [];
  private runtime: ZlashLuaRuntime;
  private currentName = 'movie.swf';
  private pendingSave: Uint8Array | null = null;

  constructor(runtime = new ZlashLuaRuntime()) { this.runtime = runtime; }

  async initialize(luaBasePath?: string): Promise<void> {
    await this.runtime.initialize(luaBasePath);
  }

  async open(bytes: Uint8Array, fileName = 'movie.swf'): Promise<OpenResult> {
    const swf = parseSWF(bytes);
    this.swf = swf;
    this.currentName = fileName;
    this.scripts = collectScriptBlocks(swf);
    const warnings: string[] = [];
    if (swf.declaredLength !== swf.actualLength) warnings.push(`Header FileLength ${swf.declaredLength} differs from the uncompressed SWF size ${swf.actualLength}; saving an edited file will correct it.`);
    if (swf.signature === 'CWS' && swf.version < 6) warnings.push(`CWS compression is non-standard for SWF ${swf.version}; the file is retained in its original compression form.`);
    if (swf.signature === 'ZWS' && swf.version < 13) warnings.push(`ZWS/LZMA compression is non-standard before SWF 13; the file is retained in its original compression form.`);
    return {
      fileName,
      version: swf.version,
      signature: swf.signature,
      frameCount: swf.frameCount,
      tagCount: swf.tags.length,
      scripts: this.scripts,
      warnings,
    };
  }

  getScriptBlocks(): readonly ScriptBlock[] { return this.scripts; }
  getCurrentFileName(): string { return this.currentName; }
  getSWF(): SWFDocument | null { return this.swf; }

  getTagTree(): Array<{ tag: SWFTag; depth: number; path: string }> {
    return this.swf ? walkTags(this.swf.tags) : [];
  }

  /** Decode a known tag body using its registered typed codec; unknown tags remain raw. */
  decodeTag(tag: SWFTag): ReturnType<typeof decodeKnownTag> {
    if (!this.swf) throw new Error('Open an SWF file before decoding a tag.');
    return decodeKnownTag(tag, this.swf.version);
  }

  /** Replace a tag body using the matching typed codec and mark the movie dirty. */
  updateTag(tag: SWFTag, value: unknown): void {
    if (!this.swf) throw new Error('Open an SWF file before editing a tag.');
    this.validateFontTagLinks(tag.id, value);
    const next = encodeKnownTag(tag.id, value, this.swf.version);
    tag.data = next;
    this.swf.modified = true;
  }

  /** Validate cross-tag glyph counts before writing font metadata that depends on a font definition. */
  private validateFontTagLinks(tagId: number, value: unknown): void {
    if (!this.swf || (tagId !== 13 && tagId !== 62 && tagId !== 73)) return;
    const record = value as { characterId?: number; codeTable?: unknown[]; records?: unknown[] };
    if (!Number.isInteger(record.characterId)) return;
    const linked = this.getTagTree().map(row => row.tag).find(candidate => {
      if (tagId === 73 ? candidate.id !== 75 : ![10, 48, 75].includes(candidate.id)) return false;
      try {
        const decoded = decodeKnownTag(candidate, this.swf!.version).value as { characterId?: number; glyphs?: unknown[] };
        return decoded.characterId === record.characterId && Array.isArray(decoded.glyphs);
      } catch { return false; }
    });
    if (!linked) return; // Keep editing possible for incomplete/unusual movies; the raw association remains explicit.
    const font = decodeKnownTag(linked, this.swf.version).value as { glyphs: unknown[] };
    const expected = font.glyphs.length;
    if (tagId === 73 && Array.isArray(record.records) && record.records.length !== expected) {
      throw new Error(`DefineFontAlignZones has ${record.records.length} zone records, but font ${record.characterId} defines ${expected} glyphs.`);
    }
    if ((tagId === 13 || tagId === 62) && Array.isArray(record.codeTable) && record.codeTable.length !== expected) {
      throw new Error(`DefineFontInfo tag ${tagId} has ${record.codeTable.length} code entries, but font ${record.characterId} defines ${expected} glyphs.`);
    }
  }

  getTimeline(): Timeline {
    if (!this.swf) throw new Error('Open an SWF file before reading its timeline.');
    return analyzeTimeline(this.swf.tags, this.swf.version, undefined, this.swf.frameCount);
  }

  getSpriteTimeline(tag: SWFTag): Timeline {
    if (!this.swf) throw new Error('Open an SWF file before reading a sprite timeline.');
    return analyzeSprite(tag, this.swf.version);
  }

  /** Recursively list sprite timelines, retaining their tag paths for editor selection. */
  getNestedTimelines(): Array<{ path: string; tag: SWFTag; timeline: Timeline }> {
    if (!this.swf) return [];
    const out: Array<{ path: string; tag: SWFTag; timeline: Timeline }> = [];
    const visit = (tags: SWFTag[], path: string): void => {
      tags.forEach((tag, index) => {
        const current = `${path}/${tag.id}[${index}]`;
        if (tag.id === 39 && tag.children) out.push({ path: current, tag, timeline: analyzeSprite(tag, this.swf!.version) });
        if (tag.children) visit(tag.children, current);
      });
    };
    visit(this.swf.tags, 'root');
    return out;
  }

  decompileBytecode(block: ScriptBlock): string { return this.runtime.disassemble(block.code); }
  decompileActionScript(block: ScriptBlock): { text: string; messages: string[] } {
    return this.runtime.decompileActionScript(block.code);
  }

  compileBytecode(block: ScriptBlock, source: string, optimize = false): { bytes: Uint8Array; messages: string[] } {
    const result = this.runtime.assemble(source, optimize);
    block.commit(result.bytes);
    block.code = result.bytes.slice();
    return result;
  }

  compileActionScript(block: ScriptBlock, source: string, version = 7, optimize = false): {
    bytes: Uint8Array; assembly: string; messages: string[];
  } {
    const result = this.runtime.compileActionScript(source, version, optimize);
    block.commit(result.bytes);
    block.code = result.bytes.slice();
    return result;
  }

  save(): Uint8Array {
    if (!this.swf) throw new Error('Open an SWF file before saving.');
    const bytes = buildSWF(this.swf);
    this.pendingSave = bytes.slice();
    return bytes;
  }

  markSaved(savedBytes = this.pendingSave): void {
    if (!this.swf || !savedBytes) return;
    // Rebase the document after save. Without this, the next no-op Save would return
    // the pre-edit originalBytes and silently discard the previous successful save.
    const wasModified = this.swf.modified;
    this.swf.originalBytes = savedBytes.slice();
    this.swf.declaredLength = readU32(savedBytes, 4);
    // Only an edited rebuild guarantees that FileLength was recalculated.
    // A no-op save preserves the source bytes and must not hide an existing mismatch.
    if (wasModified) this.swf.actualLength = this.swf.declaredLength;
    this.swf.modified = false;
    this.pendingSave = null;
  }
  get isModified(): boolean { return this.swf?.modified ?? false; }
  dispose(): void { this.runtime.dispose(); }
}

export function tagName(tag: SWFTag): string {
  return SWF_TAG_NAMES[tag.id] ?? `UnknownTag${tag.id}`;
}
