import { concatBytes, readCString, readU16, readU32, writeU16, writeU32, skipCxform, skipMatrix } from './binary';
import type { SWFDocument, SWFTag } from './binary';

export type ScriptKind = 'DoAction' | 'DoInitAction' | 'ButtonAction' | 'Button2Condition' | 'ClipAction';

export interface ScriptBlock {
  id: string;
  label: string;
  kind: ScriptKind;
  code: Uint8Array;
  tagId: number;
  path: string;
  /** Commits bytes into the owning SWF tag without rebuilding unrelated tag data. */
  commit(next: Uint8Array): void;
}

interface Button2Record { condition: number; code: Uint8Array; }
interface ClipRecord { flags: number; keyCode?: number; code: Uint8Array; }

function tagLabel(tag: SWFTag): string { return `Tag ${tag.id}`; }

function readZeroFlagRecords(data: Uint8Array, from: number, to: number, button2: boolean): number {
  let p = from;
  while (p < to) {
    const flags = data[p++];
    if (flags === 0) return p;
    if (p + 4 > to) throw new Error('Truncated button character record.');
    p += 4; // CharacterId + Depth
    p = skipMatrix(data, p);
    if (button2) p = skipCxform(data, p, true);
    if (p > to) throw new Error('Button character record exceeds tag.');
  }
  throw new Error('Button character records have no end marker.');
}

function readButton2ActionRecords(data: Uint8Array, actionStart: number): { records: Button2Record[]; suffix: Uint8Array } {
  let p = actionStart;
  const records: Button2Record[] = [];
  let guard = 0;
  while (p + 4 <= data.length && guard++ < 100_000) {
    const size = readU16(data, p);
    const condition = readU16(data, p + 2);
    p += 4;
    const codeSize = size === 0 ? data.length - p : size - 4;
    if (codeSize < 0 || codeSize > data.length - p) throw new Error('Invalid BUTTONCONDACTION size.');
    const code = data.slice(p, p + codeSize);
    p += codeSize;
    records.push({ condition, code });
    if (size === 0) return { records, suffix: data.slice(p) };
  }
  return { records, suffix: data.slice(p) };
}

function writeButton2ActionRecords(records: Button2Record[], suffix: Uint8Array): Uint8Array {
  const parts: Uint8Array[] = [];
  records.forEach((record, index) => {
    const isLast = index === records.length - 1;
    if (!isLast && record.code.length + 4 > 0xffff) throw new Error('BUTTONCONDACTION exceeds its 16-bit record length.');
    parts.push(
      isLast ? new Uint8Array([0, 0]) : writeU16(record.code.length + 4),
      new Uint8Array([record.condition & 0xff, (record.condition >>> 8) & 0xff]),
      record.code,
    );
  });
  return concatBytes(...parts, suffix);
}

function parseClipActions(data: Uint8Array, offset: number, swfVersion: number): {
  prefix: Uint8Array; reserved: Uint8Array; allFlags: Uint8Array; records: ClipRecord[]; suffix: Uint8Array; flagBytes: number;
} {
  const flagBytes = swfVersion < 6 ? 2 : 4;
  let p = offset;
  if (p + 2 + flagBytes > data.length) throw new Error('Truncated ClipActions header.');
  const prefix = data.slice(0, p);
  const reserved = data.slice(p, p + 2); p += 2;
  const allFlags = data.slice(p, p + flagBytes); p += flagBytes;
  const records: ClipRecord[] = [];
  const keyPressMask = 1 << 17;
  let guard = 0;
  while (p + flagBytes <= data.length && guard++ < 100_000) {
    const flagData = data.slice(p, p + flagBytes);
    p += flagBytes;
    const flags = flagBytes === 2 ? readU16(flagData, 0) : readU32(flagData, 0);
    if (flags === 0) return { prefix, reserved, allFlags, records, suffix: data.slice(p), flagBytes };
    if (p + 4 > data.length) throw new Error('Truncated ClipActionRecord size.');
    const size = readU32(data, p); p += 4;
    let remaining = size;
    let keyCode: number | undefined;
    if (flagBytes === 4 && (flags & keyPressMask) !== 0) {
      if (remaining < 1 || p >= data.length) throw new Error('Invalid key-press ClipActionRecord.');
      keyCode = data[p++];
      remaining--;
    }
    if (remaining > data.length - p) throw new Error('ClipActionRecord exceeds PlaceObject2 tag.');
    const code = data.slice(p, p + remaining); p += remaining;
    records.push({ flags, keyCode, code });
  }
  throw new Error('ClipActions has no terminating zero event-flags record.');
}

function writeClipActions(parsed: ReturnType<typeof parseClipActions>): Uint8Array {
  const parts: Uint8Array[] = [parsed.prefix, parsed.reserved, parsed.allFlags];
  const keyPressMask = 1 << 17;
  for (const record of parsed.records) {
    const flagsBytes = parsed.flagBytes === 2
      ? new Uint8Array([record.flags & 0xff, (record.flags >>> 8) & 0xff])
      : new Uint8Array([record.flags & 0xff, (record.flags >>> 8) & 0xff, (record.flags >>> 16) & 0xff, (record.flags >>> 24) & 0xff]);
    const hasKey = parsed.flagBytes === 4 && (record.flags & keyPressMask) !== 0;
    const key = hasKey ? new Uint8Array([record.keyCode ?? 0]) : new Uint8Array(0);
    parts.push(flagsBytes, writeU32(record.code.length + key.length), key, record.code);
  }
  parts.push(new Uint8Array(parsed.flagBytes), parsed.suffix);
  return concatBytes(...parts);
}

function parsePlaceObject2Clip(data: Uint8Array, swfVersion: number): ReturnType<typeof parseClipActions> | null {
  if (data.length < 3) return null;
  const flags = data[0];
  if ((flags & 0x80) === 0) return null;
  let p = 3; // flags byte + Depth
  try {
    if (flags & 0x02) { if (p + 2 > data.length) return null; p += 2; }
    if (flags & 0x04) p = skipMatrix(data, p);
    if (flags & 0x08) p = skipCxform(data, p, true);
    if (flags & 0x10) p += 2;
    if (flags & 0x20) p = readCString(data, p).next;
    if (flags & 0x40) p += 2;
    if (p > data.length) return null;
    return parseClipActions(data, p, swfVersion);
  } catch {
    return null;
  }
}

function skipBytes(data: Uint8Array, offset: number, length: number): number {
  const next = offset + length;
  if (length < 0 || next > data.length) throw new Error('PlaceObject3 field exceeds its tag.');
  return next;
}

function skipFilterList(data: Uint8Array, offset: number): number {
  let p = skipBytes(data, offset, 1);
  const count = data[offset];
  for (let i = 0; i < count; i++) {
    const filterId = data[p];
    p = skipBytes(data, p, 1);
    switch (filterId) {
      case 0: p = skipBytes(data, p, 23); break; // DropShadow
      case 1: p = skipBytes(data, p, 9); break;  // Blur
      case 2: p = skipBytes(data, p, 15); break; // Glow
      case 3: p = skipBytes(data, p, 27); break; // Bevel
      case 4: // GradientGlow
      case 7: { // GradientBevel
        const colors = data[p];
        p = skipBytes(data, p, 1 + colors * 5 + 19);
        break;
      }
      case 5: { // Convolution
        if (p + 2 > data.length) throw new Error('Truncated ConvolutionFilter.');
        const matrixX = data[p];
        const matrixY = data[p + 1];
        p = skipBytes(data, p, 2 + 4 + 4 + matrixX * matrixY * 4 + 4 + 1);
        break;
      }
      case 6: p = skipBytes(data, p, 80); break; // ColorMatrix
      default: throw new Error(`Unknown PlaceObject3 filter type ${filterId}.`);
    }
  }
  return p;
}

function parsePlaceObject3Clip(data: Uint8Array, swfVersion: number): ReturnType<typeof parseClipActions> | null {
  if (data.length < 4) return null;
  const flags1 = data[0];
  const flags2 = data[1];
  if ((flags1 & 0x80) === 0) return null;
  let p = 4; // Two flag bytes + Depth.
  try {
    const hasCharacter = (flags1 & 0x02) !== 0;
    const hasImage = (flags2 & 0x10) !== 0;
    const hasClassName = (flags2 & 0x08) !== 0;
    if (hasClassName || (hasImage && hasCharacter)) p = readCString(data, p).next;
    if (hasCharacter) p = skipBytes(data, p, 2);
    if (flags1 & 0x04) p = skipMatrix(data, p);
    if (flags1 & 0x08) p = skipCxform(data, p, true);
    if (flags1 & 0x10) p = skipBytes(data, p, 2);
    if (flags1 & 0x20) p = readCString(data, p).next;
    if (flags1 & 0x40) p = skipBytes(data, p, 2);
    if (flags2 & 0x01) p = skipFilterList(data, p);
    if (flags2 & 0x02) p = skipBytes(data, p, 1); // BlendMode
    if (flags2 & 0x04) p = skipBytes(data, p, 1); // BitmapCache
    if (flags2 & 0x20) p = skipBytes(data, p, 1); // Visible (SWF 11+)
    if (flags2 & 0x40) p = skipBytes(data, p, 4); // OpaqueBackground (SWF 11+)
    if (p > data.length) return null;
    return parseClipActions(data, p, swfVersion);
  } catch {
    return null;
  }
}

function getButton2ActionStart(data: Uint8Array): number | null {
  if (data.length < 5) return null;
  const actionOffset = readU16(data, 3);
  if (actionOffset === 0) return null;
  const start = 3 + actionOffset;
  return start >= 5 && start <= data.length ? start : null;
}

function getButton1ActionStart(data: Uint8Array): number | null {
  if (data.length < 3) return null;
  try { return readZeroFlagRecords(data, 2, data.length, false); }
  catch { return null; }
}

export function collectScriptBlocks(swf: SWFDocument): ScriptBlock[] {
  const out: ScriptBlock[] = [];
  let serial = 0;

  const add = (block: Omit<ScriptBlock, 'id'>): void => {
    serial++;
    out.push({ ...block, id: `script-${serial}` });
  };

  const visit = (tags: SWFTag[], path: string): void => {
    for (let i = 0; i < tags.length; i++) {
      const tag = tags[i];
      const tagPath = `${path}/${tagLabel(tag)}[${i + 1}]`;
      if (tag.id === 12) {
        add({ label: `DoAction · ${tagPath}`, kind: 'DoAction', tagId: tag.id, path: tagPath, code: tag.data.slice(), commit: next => { tag.data = next.slice(); swf.modified = true; } });
      } else if (tag.id === 59 && tag.data.length >= 2) {
        const spriteId = tag.data.slice(0, 2);
        add({ label: `DoInitAction (sprite ${readU16(tag.data, 0)}) · ${tagPath}`, kind: 'DoInitAction', tagId: tag.id, path: tagPath, code: tag.data.slice(2), commit: next => { tag.data = concatBytes(spriteId, next); swf.modified = true; } });
      } else if (tag.id === 7) {
        const start = getButton1ActionStart(tag.data);
        if (start !== null && start < tag.data.length) {
          const prefix = tag.data.slice(0, start);
          add({ label: `DefineButton Action · ${tagPath}`, kind: 'ButtonAction', tagId: tag.id, path: tagPath, code: tag.data.slice(start), commit: next => { tag.data = concatBytes(prefix, next); swf.modified = true; } });
        }
      } else if (tag.id === 34) {
        const start = getButton2ActionStart(tag.data);
        if (start !== null) {
          try {
            const { records, suffix } = readButton2ActionRecords(tag.data, start);
            const prefix = tag.data.slice(0, start);
            records.forEach((record, index) => {
              add({
                label: `DefineButton2 Condition ${index + 1} · ${tagPath}`,
                kind: 'Button2Condition', tagId: tag.id, path: tagPath, code: record.code.slice(),
                commit: next => {
                  record.code = next.slice();
                  tag.data = concatBytes(prefix, writeButton2ActionRecords(records, suffix));
                  swf.modified = true;
                },
              });
            });
          } catch {
            // A malformed button action list is kept byte-for-byte and is not exposed for editing.
          }
        }
      } else if (tag.id === 26 || tag.id === 70) {
        const clip = tag.id === 26
          ? parsePlaceObject2Clip(tag.data, swf.version)
          : parsePlaceObject3Clip(tag.data, swf.version);
        if (clip) {
          clip.records.forEach((record, index) => {
            add({
              label: `${tag.id === 70 ? 'PlaceObject3' : 'PlaceObject2'} ClipAction ${index + 1} (flags 0x${record.flags.toString(16)}) · ${tagPath}`,
              kind: 'ClipAction', tagId: tag.id, path: tagPath, code: record.code.slice(),
              commit: next => {
                record.code = next.slice();
                tag.data = writeClipActions(clip);
                swf.modified = true;
              },
            });
          });
        }
      }
      if (tag.children) visit(tag.children, `${tagPath}/DefineSprite`);
    }
  };

  visit(swf.tags, 'SWF');
  return out;
}

export function walkTags(tags: SWFTag[], depth = 0): Array<{ tag: SWFTag; depth: number; path: string }> {
  const rows: Array<{ tag: SWFTag; depth: number; path: string }> = [];
  const visit = (items: SWFTag[], d: number, prefix: string): void => {
    items.forEach((tag, index) => {
      const path = `${prefix}/${tag.id}:${index + 1}`;
      rows.push({ tag, depth: d, path });
      if (tag.children) visit(tag.children, d + 1, path);
    });
  };
  visit(tags, depth, '');
  return rows;
}
