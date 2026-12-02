import './style.css';
import { ZlashEngine, tagName } from './core/zlash-engine';
import type { ScriptBlock } from './core/scripts';
import { saveSWFBytes } from './platform';
import { parseABC, disassembleABCMethod, decompileABCMethod, decompileABCFile, writeABC } from './core/abc-reader';

const $ = <T extends HTMLElement>(id: string): T => {
  const node = document.getElementById(id);
  if (!node) throw new Error(`Missing UI element #${id}`);
  return node as T;
};

const engine = new ZlashEngine();
let selectedScript: ScriptBlock | null = null;
let selectedTag: import('./core/binary').SWFTag | null = null;
let selectedTagStructured = false;
let inspectorMode: 'tag' | 'timeline' = 'tag';
let activeTab: 'bytecode' | 'source' = 'bytecode';
let bytecodeSnapshot = '';
let sourceSnapshot = '';
let currentFileName = 'movie.swf';
let busy = false;

const logBox = $('log');
const statusText = $('statusText');
const statusRight = $('statusRight');
const bytecodeEditor = $('bytecodeEditor') as HTMLTextAreaElement;
const sourceEditor = $('sourceEditor') as HTMLTextAreaElement;
const tagInspectorEditor = $('tagInspectorEditor') as HTMLTextAreaElement;

function setStatus(message: string, right?: string): void {
  statusText.textContent = message;
  if (right !== undefined) statusRight.textContent = right;
}

function log(message: string, kind: 'info' | 'success' | 'danger' | 'muted' = 'info'): void {
  const line = document.createElement('div');
  line.className = `log-line log-${kind}`;
  line.textContent = message;
  logBox.appendChild(line);
  logBox.scrollTop = logBox.scrollHeight;
  $('logCount').textContent = `${logBox.children.length} message(s)`;
}

function clearLog(): void {
  logBox.replaceChildren();
  $('logCount').textContent = '0 messages';
}

function setBusy(value: boolean): void {
  busy = value;
  for (const id of [
    'openButton', 'saveButton', 'saveAsButton', 'decompileBytecodeButton', 'decompileSourceButton',
    'compileBytecodeButton', 'compileSourceButton', 'searchButton', 'showTimelineButton', 'applyTagButton',
  ]) $(id).toggleAttribute('disabled', value);
  updateButtonStates();
}

function editorHasUncompiledChanges(): boolean {
  if (!selectedScript) return false;
  return bytecodeEditor.value !== bytecodeSnapshot || sourceEditor.value !== sourceSnapshot;
}

function setEditorTab(tab: 'bytecode' | 'source'): void {
  activeTab = tab;
  bytecodeEditor.hidden = tab !== 'bytecode';
  sourceEditor.hidden = tab !== 'source';
  $('bytecodeTab').classList.toggle('active', tab === 'bytecode');
  $('sourceTab').classList.toggle('active', tab === 'source');
  $('editorHint').textContent = tab === 'bytecode'
    ? 'AVM1 assembly uses the original Zlash ActionsPrint / ActionsAssemble instruction names.'
    : 'ActionScript source is handled by the Zlash flac.lua compiler and deflac.lua decompiler running in the embedded Lua VM.';
}

function stringifyStructured(value: unknown): string {
  return JSON.stringify(value, (_key, item) => {
    if (item instanceof Uint8Array) return { $bytes: Array.from(item) };
    if (item instanceof Map) return { $map: Array.from(item.entries()) };
    return item;
  }, 2);
}

function parseStructured(text: string): unknown {
  return JSON.parse(text, (_key, item) => {
    if (item && typeof item === 'object' && Array.isArray(item.$bytes)) return new Uint8Array(item.$bytes);
    if (item && typeof item === 'object' && Array.isArray(item.$map)) return new Map(item.$map);
    return item;
  });
}

function inspectTag(tag: import('./core/binary').SWFTag, path: string): void {
  selectedTag = tag;
  inspectorMode = 'tag';
  try {
    const decoded = engine.decodeTag(tag);
    selectedTagStructured = decoded.structured;
    $('inspectorTitle').textContent = decoded.name;
    $('inspectorMeta').textContent = `${path} · tag ${tag.id} · ${tag.data.length} bytes`;
    tagInspectorEditor.value = stringifyStructured(decoded.value);
    tagInspectorEditor.disabled = !decoded.structured;
    $('applyTagButton').toggleAttribute('disabled', !decoded.structured || busy);
    if (tag.id === 82 && decoded.structured) {
      const abcTag = decoded.value as { flags: number; name: string; abcData: Uint8Array };
      try {
        const abc = parseABC(abcTag.abcData);
        const cp = abc.constantPool;
        const analysis = {
          flags: abcTag.flags, name: abcTag.name,
          abc,
          decompiledSource: decompileABCFile(abc),
          decompiledMethods: abc.methodBodies.map(body => ({method:body.method, source:decompileABCMethod(body,abc,body.method)})),
          note: 'Editable ABC model. Edit methodBodies[].instructions to change AVM2; writeABC reassembles instructions and recalculates branch and exception offsets. Unknown opcode bodies are preserved raw. decompiledMethods is conservative pseudocode, not a semantics-preserving ActionScript decompiler.',
        };
        tagInspectorEditor.value = stringifyStructured(analysis);
      } catch (error) {
        tagInspectorEditor.value = stringifyStructured({
          tag: 'DoABC', flags: abcTag.flags, name: abcTag.name,
          parseError: errorMessage(error), abcByteLength: abcTag.abcData.length,
          note: 'The raw DoABC payload remains preserved; this ABC version or an internal structure is not supported by the current reader.',
        });
      }
      tagInspectorEditor.disabled = false;
      selectedTagStructured = true;
      $('applyTagButton').toggleAttribute('disabled', busy);
      log(`DoABC ${abcTag.name}: editable ABC model and AVM2 disassembly displayed.`, 'muted');
    }
    if (!decoded.structured) {
      log(`Tag ${tag.id} has no typed editor yet; raw bytes are preserved.`, 'muted');
    }
    if (tag.id === 39 && tag.children) {
      const timeline = engine.getSpriteTimeline(tag);
      const summary = `Sprite ${timeline.spriteId}: ${timeline.frames.length} frames · ${timeline.warnings.length} warning(s)`;
      $('inspectorTitle').textContent = 'DefineSprite Timeline';
      $('inspectorMeta').textContent += ` · ${summary}`;
      tagInspectorEditor.value = stringifyStructured({
        spriteId: timeline.spriteId,
        declaredFrameCount: timeline.declaredFrameCount,
        warnings: timeline.warnings,
        frames: timeline.frames.map(frame => ({
          index: frame.index, label: frame.label, operations: frame.operations,
          displayList: Array.from(frame.displayList.entries()).map(([depth, entry]) => ({ depth, characterId: entry.characterId, name: entry.name, place: entry.place })),
        })),
      });
      tagInspectorEditor.disabled = true;
      selectedTagStructured = false;
      $('applyTagButton').setAttribute('disabled', '');
    }
  } catch (error) {
    selectedTagStructured = false;
    $('inspectorTitle').textContent = `Tag ${tag.id} (decode error)`;
    $('inspectorMeta').textContent = path;
    tagInspectorEditor.value = `Decode error: ${errorMessage(error)}\n\nRaw payload length: ${tag.data.length} bytes`;
    tagInspectorEditor.disabled = true;
    $('applyTagButton').setAttribute('disabled', '');
    log(`Tag ${tag.id} decode failed: ${errorMessage(error)}`, 'danger');
  }
}

function showTimeline(): void {
  if (!engine.getSWF()) return;
  try {
    inspectorMode = 'timeline';
    selectedTagStructured = false;
    const timeline = engine.getTimeline();
    $('inspectorTitle').textContent = 'Root Timeline';
    $('inspectorMeta').textContent = `${timeline.frames.length} frames · ${engine.getNestedTimelines().length} nested sprite timeline(s)`;
    tagInspectorEditor.value = stringifyStructured({
      declaredFrameCount: timeline.declaredFrameCount,
      warnings: timeline.warnings,
      frames: timeline.frames.map(frame => ({
        index: frame.index, label: frame.label, operations: frame.operations,
        displayList: Array.from(frame.displayList.entries()).map(([depth, entry]) => ({ depth, characterId: entry.characterId, name: entry.name, place: entry.place })),
      })),
      nestedSprites: engine.getNestedTimelines().map(item => ({ path: item.path, spriteId: item.timeline.spriteId, frames: item.timeline.frames.length, warnings: item.timeline.warnings })),
    });
    tagInspectorEditor.disabled = true;
    $('applyTagButton').setAttribute('disabled', '');
  } catch (error) {
    log(`Timeline inspection failed: ${errorMessage(error)}`, 'danger');
  }
}

function applyTagJson(): void {
  if (!selectedTag || !selectedTagStructured || inspectorMode !== 'tag' || busy) return;
  try {
    const value = parseStructured(tagInspectorEditor.value) as any;
    if(selectedTag.id===82&&value?.abc){
      const abcData=writeABC(value.abc);
      engine.updateTag(selectedTag,{flags:Number(value.flags??0),name:String(value.name??''),abcData});
    } else engine.updateTag(selectedTag, value);
    inspectTag(selectedTag, 'updated tag');
    log(`Updated tag ${selectedTag.id} from structured JSON.`, 'success');
    setStatus('Tag body updated. SWF has unsaved changes.', `${selectedTag.data.length} bytes`);
  } catch (error) {
    log(`Apply tag JSON failed: ${errorMessage(error)}`, 'danger');
  }
}

function renderTrees(): void {
  const tagTree = $('tagTree');
  const scriptTree = $('scriptTree');
  tagTree.replaceChildren();
  scriptTree.replaceChildren();
  const tags = engine.getTagTree();
  const scripts = engine.getScriptBlocks();
  $('tagCount').textContent = `${tags.length} tags`;
  $('scriptCount').textContent = `${scripts.length} scripts`;

  if (!tags.length) {
    const empty = document.createElement('div');
    empty.className = 'empty';
    empty.textContent = 'No SWF tags.';
    tagTree.appendChild(empty);
  } else {
    for (const row of tags) {
      const item = document.createElement('div');
      item.className = 'tree-row';
      item.style.paddingLeft = `${6 + row.depth * 13}px`;
      const icon = document.createElement('span');
      icon.className = 'tree-icon';
      icon.textContent = row.tag.children ? '▸' : '·';
      const label = document.createElement('span');
      label.className = 'tree-label';
      label.textContent = `${tagName(row.tag)}  (${row.tag.data.length} bytes)`;
      item.append(icon, label);
      item.addEventListener('click', () => {
        tagTree.querySelectorAll('.tree-row').forEach(row => row.classList.remove('selected'));
        item.classList.add('selected');
        inspectTag(row.tag, row.path);
      });
      tagTree.appendChild(item);
    }
  }

  if (!scripts.length) {
    const empty = document.createElement('div');
    empty.className = 'empty';
    empty.textContent = 'No editable ActionScript blocks found.';
    scriptTree.appendChild(empty);
  } else {
    scripts.forEach((script, index) => {
      const item = document.createElement('div');
      item.className = 'script-row';
      item.dataset.scriptId = script.id;
      const icon = document.createElement('span');
      icon.className = 'script-type';
      icon.textContent = script.kind === 'ClipAction' ? 'C' : script.kind === 'DoAction' ? 'A' : 'S';
      const label = document.createElement('span');
      label.className = 'script-name';
      label.textContent = `${index + 1}. ${script.label}`;
      item.append(icon, label);
      item.addEventListener('click', () => selectScript(script));
      scriptTree.appendChild(item);
    });
  }
  updateButtonStates();
}

function updateButtonStates(): void {
  const hasScript = !!selectedScript;
  $('decompileBytecodeButton').toggleAttribute('disabled', busy || !hasScript);
  $('decompileSourceButton').toggleAttribute('disabled', busy || !hasScript);
  $('compileBytecodeButton').toggleAttribute('disabled', busy || !hasScript);
  $('compileSourceButton').toggleAttribute('disabled', busy || !hasScript);
  $('saveButton').toggleAttribute('disabled', busy || !engine.getSWF());
  $('saveAsButton').toggleAttribute('disabled', busy || !engine.getSWF());
  $('showTimelineButton').toggleAttribute('disabled', busy || !engine.getSWF());
  $('applyTagButton').toggleAttribute('disabled', busy || !selectedTag || !selectedTagStructured || inspectorMode !== 'tag');
}

function selectScript(script: ScriptBlock): void {
  if (selectedScript && editorHasUncompiledChanges()) {
    const proceed = window.confirm('The current editor has uncompiled changes. Switch scripts and discard those editor changes?');
    if (!proceed) return;
  }
  selectedScript = script;
  bytecodeEditor.disabled = false;
  sourceEditor.disabled = false;
  try {
    const assembly = engine.decompileBytecode(script);
    bytecodeEditor.value = assembly;
    bytecodeSnapshot = assembly;
    sourceEditor.value = '';
    sourceSnapshot = '';
    sourceEditor.placeholder = 'Use Decompile Source to reconstruct ActionScript.';
    $('selectedTitle').textContent = script.label;
    $('selectedMeta').textContent = `${script.kind} · SWF tag ${script.tagId} · ${script.code.length} byte(s)`;
    setEditorTab('bytecode');
    $('scriptTree').querySelectorAll('.script-row').forEach(row => {
      row.classList.toggle('selected', (row as HTMLElement).dataset.scriptId === script.id);
    });
    log(`Selected ${script.kind}: ${script.code.length} byte(s).`, 'muted');
  } catch (error) {
    log(`Unable to disassemble ${script.label}: ${errorMessage(error)}`, 'danger');
  }
  updateButtonStates();
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

async function openFile(file: File): Promise<void> {
  if (busy) return;
  if ((engine.isModified || editorHasUncompiledChanges()) &&
      !window.confirm('The current SWF has unsaved or uncompiled changes. Open another file and discard them?')) return;
  setBusy(true);
  clearLog();
  setStatus('Reading SWF…', file.name);
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const result = await engine.open(bytes, file.name);
    currentFileName = file.name;
    selectedScript = null;
    selectedTag = null;
    selectedTagStructured = false;
    tagInspectorEditor.value = '';
    tagInspectorEditor.disabled = true;
    $('inspectorTitle').textContent = 'Tag Inspector';
    $('inspectorMeta').textContent = 'Select a tag to inspect its structure.';
    $('applyTagButton').setAttribute('disabled', '');
    bytecodeEditor.disabled = true;
    sourceEditor.disabled = true;
    bytecodeEditor.value = '';
    sourceEditor.value = '';
    bytecodeSnapshot = '';
    sourceSnapshot = '';
    $('fileName').textContent = file.name;
    $('fileInfo').textContent = `${result.signature} · SWF ${result.version} · ${result.frameCount} frame(s)`;
    $('selectedTitle').textContent = 'No script selected';
    $('selectedMeta').textContent = `${result.tagCount} top-level tag(s) · ${result.scripts.length} editable script block(s)`;
    renderTrees();
    log(`Loaded ${file.name} (${bytes.length.toLocaleString()} bytes).`, 'success');
    log(`SWF ${result.version} ${result.signature}; ${result.frameCount} frame(s); ${result.scripts.length} editable script block(s).`, 'success');
    result.warnings.forEach(warning => log(warning, 'muted'));
    setStatus('SWF loaded. Select a script to edit.', `${bytes.length.toLocaleString()} bytes`);
  } catch (error) {
    log(`Open failed: ${errorMessage(error)}`, 'danger');
    setStatus('Unable to open SWF.', 'Error');
  } finally {
    setBusy(false);
    updateButtonStates();
  }
}

function decompileBytecode(): void {
  if (!selectedScript || busy) return;
  try {
    const text = engine.decompileBytecode(selectedScript);
    bytecodeEditor.value = text;
    bytecodeSnapshot = text;
    setEditorTab('bytecode');
    log(`Disassembled ${selectedScript.label}.`, 'success');
  } catch (error) {
    log(`Bytecode decompile failed: ${errorMessage(error)}`, 'danger');
  }
}

function decompileSource(): void {
  if (!selectedScript || busy) return;
  setBusy(true);
  setStatus('Decompiling ActionScript…', selectedScript.label);
  try {
    const result = engine.decompileActionScript(selectedScript);
    sourceEditor.value = result.text;
    sourceSnapshot = result.text;
    result.messages.forEach(message => log(message, 'muted'));
    setEditorTab('source');
    log(`ActionScript reconstructed for ${selectedScript.label}.`, 'success');
    setStatus('ActionScript decompiled.', `${result.text.length.toLocaleString()} characters`);
  } catch (error) {
    log(`ActionScript decompile failed: ${errorMessage(error)}`, 'danger');
    setStatus('ActionScript decompile failed.', 'Error');
  } finally {
    setBusy(false);
    updateButtonStates();
  }
}

function compileBytecode(): void {
  if (!selectedScript || busy) return;
  setBusy(true);
  setStatus('Assembling AVM1 bytecode…', selectedScript.label);
  try {
    const result = engine.compileBytecode(selectedScript, bytecodeEditor.value, ($('optimizeCheck') as HTMLInputElement).checked);
    result.messages.forEach(message => log(message, 'muted'));
    bytecodeEditor.value = engine.decompileBytecode(selectedScript);
    bytecodeSnapshot = bytecodeEditor.value;
    sourceEditor.value = '';
    sourceSnapshot = '';
    $('selectedMeta').textContent = `${selectedScript.kind} · SWF tag ${selectedScript.tagId} · ${result.bytes.length} byte(s) · modified`;
    setEditorTab('bytecode');
    log(`Compiled bytecode and updated ${selectedScript.label} (${result.bytes.length} byte(s)).`, 'success');
    setStatus('Bytecode compiled. SWF has unsaved changes.', `${result.bytes.length} bytes`);
  } catch (error) {
    log(`Compile bytecode error: ${errorMessage(error)}`, 'danger');
    setStatus('Bytecode compilation failed.', 'Error');
  } finally {
    setBusy(false);
    updateButtonStates();
  }
}

function compileActionScript(): void {
  if (!selectedScript || busy) return;
  setBusy(true);
  setStatus('Compiling ActionScript…', selectedScript.label);
  try {
    const version = Number(($('versionSelect') as HTMLSelectElement).value);
    const result = engine.compileActionScript(selectedScript, sourceEditor.value, version, ($('optimizeCheck') as HTMLInputElement).checked);
    bytecodeEditor.value = result.assembly;
    bytecodeSnapshot = result.assembly;
    sourceSnapshot = sourceEditor.value;
    result.messages.forEach(message => log(message, 'muted'));
    setEditorTab('bytecode');
    $('selectedMeta').textContent = `${selectedScript.kind} · SWF tag ${selectedScript.tagId} · ${result.bytes.length} byte(s) · modified`;
    log(`Compiled ActionScript and updated ${selectedScript.label} (${result.bytes.length} byte(s)).`, 'success');
    setStatus('ActionScript compiled. SWF has unsaved changes.', `${result.bytes.length} bytes`);
  } catch (error) {
    log(`ActionScript compile error: ${errorMessage(error)}`, 'danger');
    setStatus('ActionScript compilation failed.', 'Error');
  } finally {
    setBusy(false);
    updateButtonStates();
  }
}

async function saveFile(saveAs: boolean): Promise<void> {
  if (!engine.getSWF() || busy) return;
  if (editorHasUncompiledChanges()) {
    const proceed = window.confirm('The editor has changes that have not been compiled. Save the last compiled SWF version anyway?');
    if (!proceed) return;
  }
  let fileName = currentFileName || 'edited.swf';
  if (saveAs) {
    const input = window.prompt('Export SWF as:', fileName);
    if (!input) return;
    fileName = input.trim();
  }
  setBusy(true);
  setStatus('Building SWF…', fileName);
  try {
    const bytes = engine.save();
    const result = await saveSWFBytes(bytes, fileName);
    engine.markSaved(bytes);
    currentFileName = fileName.toLowerCase().endsWith('.swf') ? fileName : `${fileName}.swf`;
    log(`${result} (${bytes.length.toLocaleString()} bytes).`, 'success');
    setStatus('SWF exported successfully.', `${bytes.length.toLocaleString()} bytes`);
  } catch (error) {
    log(`Save failed: ${errorMessage(error)}`, 'danger');
    setStatus('SWF save failed.', 'Error');
  } finally {
    setBusy(false);
    updateButtonStates();
  }
}

function searchEditor(): void {
  const editor = activeTab === 'bytecode' ? bytecodeEditor : sourceEditor;
  const query = ($('searchInput') as HTMLInputElement).value;
  if (!query) return;
  let at = editor.value.indexOf(query, editor.selectionEnd || 0);
  if (at < 0) at = editor.value.indexOf(query);
  if (at < 0) { log(`Cannot find “${query}”.`, 'muted'); return; }
  editor.focus();
  editor.setSelectionRange(at, at + query.length);
  log(`Found “${query}” at character ${at + 1}.`, 'muted');
}

$('openButton').addEventListener('click', () => $('fileInput').click());
$('fileInput').addEventListener('change', event => {
  const input = event.currentTarget as HTMLInputElement;
  const file = input.files?.[0];
  if (file) void openFile(file);
  input.value = '';
});
$('saveButton').addEventListener('click', () => void saveFile(false));
$('saveAsButton').addEventListener('click', () => void saveFile(true));
$('showTimelineButton').addEventListener('click', showTimeline);
$('applyTagButton').addEventListener('click', applyTagJson);
$('decompileBytecodeButton').addEventListener('click', decompileBytecode);
$('decompileSourceButton').addEventListener('click', decompileSource);
$('compileBytecodeButton').addEventListener('click', compileBytecode);
$('compileSourceButton').addEventListener('click', compileActionScript);
$('bytecodeTab').addEventListener('click', () => setEditorTab('bytecode'));
$('sourceTab').addEventListener('click', () => setEditorTab('source'));
$('searchButton').addEventListener('click', searchEditor);
$('searchInput').addEventListener('keydown', event => { if ((event as KeyboardEvent).key === 'Enter') searchEditor(); });
$('clearLogButton').addEventListener('click', clearLog);

for (const editor of [bytecodeEditor, sourceEditor]) {
  editor.addEventListener('keydown', event => {
    const keyEvent = event as KeyboardEvent;
    if (keyEvent.key === 'Tab') {
      keyEvent.preventDefault();
      const start = editor.selectionStart;
      const end = editor.selectionEnd;
      editor.setRangeText('\t', start, end, 'end');
    }
  });
}

async function startup(): Promise<void> {
  setStatus('Initializing original Zlash Lua engine…', 'Loading AVM1 compiler');
  setBusy(true);
  try {
    await engine.initialize();
    log('Loaded original Zlash AVM1 assembler/disassembler and ActionScript compiler.', 'success');
    log('ActionScript decompiler loaded from the original deflac.lua with its early-return blockers and stack bug fixed.', 'muted');
    log('SWF FWS/CWS/ZWS (LZMA) read/write is enabled. Unknown tag payloads are preserved; Flash playback is not included.', 'muted');
    setStatus('Zlash engine ready. Open an SWF file.', 'Mobile / ARM64 target');
  } catch (error) {
    log(`Engine initialization failed: ${errorMessage(error)}`, 'danger');
    setStatus('Engine initialization failed.', 'Error');
  } finally {
    setBusy(false);
    updateButtonStates();
  }
}

void startup();
