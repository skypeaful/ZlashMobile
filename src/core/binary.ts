import { unzlibSync, zlibSync } from 'fflate';
import { compress as lzmaCompress, decompressRawLzma1 } from 'lzma1';

export type ByteArray = Uint8Array;
export type SWFSignature = 'FWS' | 'CWS' | 'ZWS';

export interface SWFTag {
  id: number;
  data: ByteArray;
  children?: SWFTag[];
  childPrefix?: ByteArray;
  childTrailer?: ByteArray;
  longHeader: boolean;
  /** Original payload and complete record, used to preserve opaque/unknown tags exactly. */
  sourceData?: ByteArray;
  originalRecord?: ByteArray;
}

export interface SWFDocument {
  signature: SWFSignature;
  version: number;
  declaredLength: number;
  /** Actual uncompressed byte length, including the 8-byte SWF header. */
  actualLength: number;
  prefix: ByteArray;
  frameRateRaw: number;
  frameCount: number;
  tags: SWFTag[];
  tagTrailer: ByteArray;
  compressedTrailer: ByteArray;
  originalBytes: ByteArray;
  modified: boolean;
}

export interface ParseSWFOptions {
  /** Maximum accepted decompressed SWF size. Defaults to 512 MiB for mobile safety. */
  maxUncompressedBytes?: number;
  /** Maximum LZMA dictionary accepted from an untrusted ZWS header, in bytes. */
  maxLzmaDictionaryBytes?: number;
}

const DEFAULT_MAX_SWF_BYTES = 512 * 1024 * 1024;
const DEFAULT_MAX_LZMA_DICTIONARY = 256 * 1024 * 1024;

export function readU16(a: ByteArray, p: number): number {
  if (p < 0 || p + 2 > a.length) throw new Error('Unexpected end of SWF data (U16).');
  return a[p] | (a[p + 1] << 8);
}

export function readU32(a: ByteArray, p: number): number {
  if (p < 0 || p + 4 > a.length) throw new Error('Unexpected end of SWF data (U32).');
  return (a[p] | (a[p + 1] << 8) | (a[p + 2] << 16) | (a[p + 3] << 24)) >>> 0;
}

export function writeU16(v: number): ByteArray {
  const n = Number(v) & 0xffff;
  return new Uint8Array([n & 0xff, (n >>> 8) & 0xff]);
}

export function writeU32(v: number): ByteArray {
  const n = Number(v) >>> 0;
  return new Uint8Array([n & 0xff, (n >>> 8) & 0xff, (n >>> 16) & 0xff, (n >>> 24) & 0xff]);
}

export function concatBytes(...parts: ByteArray[]): ByteArray {
  const size = parts.reduce((n, p) => n + p.length, 0);
  const out = new Uint8Array(size);
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

function equalBytes(a: ByteArray, b: ByteArray): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

export function readCString(a: ByteArray, p: number, limit = a.length): { value: string; next: number } {
  if (p < 0 || p > limit || limit > a.length) throw new Error('Invalid string offset in SWF tag.');
  let end = p;
  while (end < limit && a[end] !== 0) end++;
  const value = new TextDecoder('latin1').decode(a.subarray(p, end));
  return { value, next: end < limit ? end + 1 : end };
}

export class BitReader {
  private bitOffset: number;
  constructor(private readonly data: ByteArray, byteOffset = 0) {
    this.bitOffset = byteOffset * 8;
  }
  read(count: number): number {
    if (count < 0 || count > 32) throw new Error(`Invalid bit count ${count}.`);
    let value = 0;
    for (let i = 0; i < count; i++) {
      const byteIndex = this.bitOffset >>> 3;
      if (byteIndex >= this.data.length) throw new Error('Unexpected end of bit-packed SWF structure.');
      value = (value * 2) + ((this.data[byteIndex] >>> (7 - (this.bitOffset & 7))) & 1);
      this.bitOffset++;
    }
    return value >>> 0;
  }
  signed(count: number): number {
    if (count === 0) return 0;
    const value = this.read(count);
    const sign = 2 ** (count - 1);
    return value >= sign ? value - (2 ** count) : value;
  }
  align(): void { this.bitOffset = (this.bitOffset + 7) & ~7; }
  get byteOffset(): number { return this.bitOffset >>> 3; }
}

export function skipMatrix(data: ByteArray, offset: number): number {
  const r = new BitReader(data, offset);
  if (r.read(1)) {
    const bits = r.read(5);
    r.read(bits); r.read(bits);
  }
  if (r.read(1)) {
    const bits = r.read(5);
    r.read(bits); r.read(bits);
  }
  const translateBits = r.read(5);
  r.read(translateBits); r.read(translateBits);
  r.align();
  return r.byteOffset;
}

export function skipCxform(data: ByteArray, offset: number, alpha: boolean): number {
  const r = new BitReader(data, offset);
  const hasAdd = r.read(1) !== 0;
  const hasMult = r.read(1) !== 0;
  const bits = r.read(4);
  const channels = alpha ? 4 : 3;
  if (hasMult) for (let i = 0; i < channels; i++) r.read(bits);
  if (hasAdd) for (let i = 0; i < channels; i++) r.read(bits);
  r.align();
  return r.byteOffset;
}

interface ParsedTagList {
  tags: SWFTag[];
  trailer: ByteArray;
}

function parseTagList(data: ByteArray, start = 0, end = data.length, depth = 0): ParsedTagList {
  if (depth > 64) throw new Error('SWF DefineSprite nesting limit exceeded.');
  const tags: SWFTag[] = [];
  let p = start;
  let guard = 0;
  while (p + 2 <= end && guard++ < 500_000) {
    const headerAt = p;
    const header = readU16(data, p);
    p += 2;
    const id = header >>> 6;
    let length = header & 0x3f;
    const longHeader = length === 0x3f;
    if (longHeader) {
      length = readU32(data, p);
      p += 4;
    }
    if (length > end - p) throw new Error(`SWF tag ${id} at offset ${headerAt} exceeds its container.`);
    const payload = data.slice(p, p + length);
    p += length;
    const tag: SWFTag = {
      id,
      data: payload,
      longHeader,
      sourceData: payload.slice(),
      originalRecord: data.slice(headerAt, p),
    };
    if (id === 39 && payload.length >= 4) {
      tag.childPrefix = payload.slice(0, 4);
      const nested = parseTagList(payload, 4, payload.length, depth + 1);
      tag.children = nested.tags;
      tag.childTrailer = nested.trailer;
    }
    tags.push(tag);
    if (id === 0) break;
  }
  if (guard >= 500_000) throw new Error('SWF tag count limit exceeded.');
  return { tags, trailer: data.slice(p, end) };
}

function serializeTagList(tags: SWFTag[], trailer: ByteArray = new Uint8Array(0)): ByteArray {
  const out: ByteArray[] = [];
  for (const tag of tags) {
    const payload = tag.children
      ? concatBytes(tag.childPrefix ?? new Uint8Array(4), serializeTagList(tag.children, tag.childTrailer))
      : tag.data;

    // Preserve exact source bytes for every unchanged tag, including unknown tags and header form.
    if (tag.originalRecord && tag.sourceData && equalBytes(payload, tag.sourceData)) {
      out.push(tag.originalRecord);
      continue;
    }

    const needsLong = tag.longHeader || payload.length >= 63;
    if (needsLong) {
      out.push(writeU16((tag.id << 6) | 63), writeU32(payload.length), payload);
    } else {
      out.push(writeU16((tag.id << 6) | payload.length), payload);
    }
  }
  out.push(trailer);
  return concatBytes(...out);
}

function decodeZwsBody(fileBytes: ByteArray, declaredLength: number, maxDictionaryBytes: number): {
  body: ByteArray;
  compressedTrailer: ByteArray;
} {
  if (fileBytes.length < 17) throw new Error('ZWS header is truncated (requires 17 bytes).');
  const compressedLength = readU32(fileBytes, 8);
  const streamStart = 17;
  if (compressedLength > fileBytes.length - streamStart) {
    throw new Error('ZWS compressed length exceeds the available file data.');
  }
  const properties = fileBytes[12];
  if (properties > 224) throw new Error(`Invalid ZWS LZMA properties byte: ${properties}.`);
  const rest = Math.floor(properties / 9);
  const lc = properties % 9;
  const lp = rest % 5;
  const pb = Math.floor(rest / 5);
  const dictSize = readU32(fileBytes, 13);
  if (dictSize > maxDictionaryBytes) {
    throw new Error(`ZWS dictionary (${dictSize.toLocaleString()} bytes) exceeds the configured mobile safety limit.`);
  }
  const expectedBodySize = declaredLength - 8;
  if (expectedBodySize < 0) throw new Error('Invalid ZWS uncompressed file length.');

  try {
    const body = decompressRawLzma1(fileBytes.subarray(streamStart, streamStart + compressedLength), {
      lc,
      lp,
      pb,
      dictSize: Math.max(4096, dictSize),
      uncompressedSize: expectedBodySize,
      memoryLimitKb: Math.floor(maxDictionaryBytes / 1024),
      maxOutputLength: expectedBodySize,
    });
    if (body.length !== expectedBodySize) {
      throw new Error(`LZMA produced ${body.length} bytes; SWF header requires ${expectedBodySize}.`);
    }
    return { body, compressedTrailer: fileBytes.slice(streamStart + compressedLength) };
  } catch (error) {
    throw new Error(`Unable to decompress ZWS/LZMA body: ${error instanceof Error ? error.message : String(error)}`);
  }
}

export function parseSWF(fileBytes: ByteArray, options: ParseSWFOptions = {}): SWFDocument {
  if (fileBytes.length < 8) throw new Error('File is too small to be an SWF.');
  const signature = String.fromCharCode(...fileBytes.subarray(0, 3));
  if (signature !== 'FWS' && signature !== 'CWS' && signature !== 'ZWS') {
    throw new Error('Invalid SWF signature. Expected FWS, CWS or ZWS.');
  }
  const version = fileBytes[3];
  const declaredLength = readU32(fileBytes, 4);
  const maxUncompressedBytes = options.maxUncompressedBytes ?? DEFAULT_MAX_SWF_BYTES;
  const maxDictionaryBytes = options.maxLzmaDictionaryBytes ?? DEFAULT_MAX_LZMA_DICTIONARY;
  if (!Number.isSafeInteger(maxUncompressedBytes) || maxUncompressedBytes < 8) {
    throw new Error('maxUncompressedBytes must be a safe integer of at least 8 bytes.');
  }
  if (!Number.isSafeInteger(maxDictionaryBytes) || maxDictionaryBytes < 4096) {
    throw new Error('maxLzmaDictionaryBytes must be a safe integer of at least 4096 bytes.');
  }
  if (declaredLength < 8) throw new Error(`Invalid SWF declared length: ${declaredLength}.`);
  if (declaredLength > maxUncompressedBytes) {
    throw new Error(`SWF declares ${declaredLength.toLocaleString()} bytes; mobile limit is ${maxUncompressedBytes.toLocaleString()}.`);
  }

  let body: ByteArray;
  let compressedTrailer: ByteArray = new Uint8Array(0);
  try {
    if (signature === 'FWS') {
      if (fileBytes.length > maxUncompressedBytes) {
        throw new Error(`Uncompressed FWS file exceeds the configured ${maxUncompressedBytes.toLocaleString()}-byte limit.`);
      }
      body = fileBytes.slice(8);
    } else if (signature === 'CWS') {
      body = unzlibSync(fileBytes.subarray(8));
    } else {
      const decoded = decodeZwsBody(fileBytes, declaredLength, maxDictionaryBytes);
      body = decoded.body;
      compressedTrailer = decoded.compressedTrailer;
    }
    if (body.length + 8 > maxUncompressedBytes) {
      throw new Error(`Uncompressed SWF body exceeds the configured ${maxUncompressedBytes.toLocaleString()}-byte limit.`);
    }
  } catch (error) {
    if (signature === 'ZWS' && error instanceof Error && error.message.startsWith('Unable to decompress ZWS')) throw error;
    throw new Error(`Unable to decompress SWF body: ${error instanceof Error ? error.message : String(error)}`);
  }

  const rect = new BitReader(body);
  const nbits = rect.read(5);
  if (nbits > 31) throw new Error('Invalid SWF RECT header.');
  for (let i = 0; i < 4; i++) rect.read(nbits);
  rect.align();
  const frameOffset = rect.byteOffset;
  const tagStart = frameOffset + 4;
  if (tagStart > body.length) throw new Error('Incomplete SWF frame header.');
  const parsedTags = parseTagList(body, tagStart, body.length);

  return {
    signature,
    version,
    declaredLength,
    actualLength: body.length + 8,
    prefix: body.slice(0, tagStart),
    frameRateRaw: readU16(body, frameOffset),
    frameCount: readU16(body, frameOffset + 2),
    tags: parsedTags.tags,
    tagTrailer: parsedTags.trailer,
    compressedTrailer,
    originalBytes: fileBytes.slice(),
    modified: false,
  };
}

export function buildSWF(swf: SWFDocument): ByteArray {
  if (!swf.modified) return swf.originalBytes.slice();

  const body = concatBytes(swf.prefix, serializeTagList(swf.tags, swf.tagTrailer));
  const uncompressedLength = body.length + 8;
  if (!Number.isSafeInteger(uncompressedLength) || uncompressedLength > 0xffffffff) {
    throw new Error('Edited SWF exceeds the 32-bit FileLength field.');
  }
  const head = concatBytes(
    new TextEncoder().encode(swf.signature),
    new Uint8Array([swf.version]),
    writeU32(uncompressedLength),
  );

  if (swf.signature === 'FWS') return concatBytes(head, body);
  if (swf.signature === 'CWS') return concatBytes(head, zlibSync(body));

  // lzma1.compress emits a 13-byte .lzma header (5-byte properties + 8-byte size).
  // ZWS stores the properties separately and the raw LZMA1 stream after its 17-byte header.
  const alone = lzmaCompress(body, { level: 5, endMarker: true });
  if (alone.length < 13) throw new Error('LZMA encoder returned a truncated stream.');
  const properties = alone.subarray(0, 5);
  const rawStream = alone.subarray(13);
  return concatBytes(
    head,
    writeU32(rawStream.length),
    properties,
    rawStream,
    swf.compressedTrailer,
  );
}

export const SWF_TAG_NAMES: Record<number, string> = {
  0: 'End', 1: 'ShowFrame', 2: 'DefineShape', 3: 'FreeCharacter', 4: 'PlaceObject',
  5: 'RemoveObject', 6: 'DefineBits', 7: 'DefineButton', 8: 'JPEGTables', 9: 'SetBackgroundColor',
  10: 'DefineFont', 11: 'DefineText', 12: 'DoAction', 13: 'DefineFontInfo', 14: 'DefineSound',
  15: 'StartSound', 16: 'StopSound', 17: 'DefineButtonSound', 18: 'SoundStreamHead', 19: 'SoundStreamBlock',
  20: 'DefineBitsLossless', 21: 'DefineBitsJPEG2', 22: 'DefineShape2', 23: 'DefineButtonCxform',
  24: 'Protect', 26: 'PlaceObject2', 28: 'RemoveObject2', 31: 'FreeAll', 32: 'DefineShape3',
  33: 'DefineText2', 34: 'DefineButton2', 35: 'DefineBitsJPEG3', 36: 'DefineBitsLossless2',
  37: 'DefineEditText', 38: 'DefineMovie', 39: 'DefineSprite', 40: 'NameCharacter', 41: 'ProductInfo',
  42: 'DefineTextFormat', 43: 'FrameLabel', 45: 'SoundStreamHead2', 46: 'DefineMorphShape',
  48: 'DefineFont2', 49: 'GeneratorCommand', 50: 'DefineCommandObject', 51: 'CharacterSet',
  52: 'ExternalFont', 56: 'ExportAssets', 57: 'ImportAssets', 58: 'EnableDebugger', 59: 'DoInitAction',
  60: 'DefineVideoStream', 61: 'VideoFrame', 62: 'DefineFontInfo2', 64: 'EnableDebugger2',
  65: 'ScriptLimits', 66: 'SetTabIndex', 69: 'FileAttributes', 70: 'PlaceObject3',
  71: 'ImportAssets2', 73: 'DefineFontAlignZones', 74: 'CSMTextSettings', 75: 'DefineFont3',
  76: 'SymbolClass', 77: 'Metadata', 78: 'DefineScalingGrid', 82: 'DoABC', 83: 'DefineShape4',
  84: 'DefineMorphShape2', 86: 'DefineSceneAndFrameLabelData', 87: 'DefineBinaryData',
  88: 'DefineFontName', 89: 'StartSound2', 90: 'DefineBitsJPEG4', 91: 'DefineFont4', 93: 'EnableTelemetry',
};
