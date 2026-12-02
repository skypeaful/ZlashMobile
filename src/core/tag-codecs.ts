import { decodeMorphShape, encodeMorphShape } from './morph-codec';
import { decodeCSMTextSettings, encodeCSMTextSettings } from './csm-text-settings';
import { concatBytes, readCString, readU16, readU32, writeU16, writeU32 } from './binary';
import type { SWFTag } from './binary';
import { decodeDefineShape, encodeDefineShape } from './shape-codec';
import { decodeDefineText, encodeDefineText, decodeDefineEditText, encodeDefineEditText } from './text-codec';
import { decodeDefineFont1, encodeDefineFont1, decodeDefineFont2, encodeDefineFont2, decodeDefineFont4, encodeDefineFont4, decodeDefineFontInfo, encodeDefineFontInfo, decodeDefineFontName, encodeDefineFontName, decodeDefineFontAlignZones, encodeDefineFontAlignZones } from './font-codec';
import { decodePlaceObject, encodePlaceObject, decodeClipActions, encodeClipActions, encodeRemoveObject } from './timeline';

export interface TagCodec<T> {
  readonly id: number;
  readonly name: string;
  decode(data: Uint8Array, version: number): T;
  encode(value: T, version: number): Uint8Array;
}
export interface RGB { red: number; green: number; blue: number; }
export interface FrameLabel { name: string; namedAnchor?: boolean; }
export interface ScriptLimits { maxRecursionDepth: number; scriptTimeoutSeconds: number; }
export interface FileAttributes {
  useDirectBlit: boolean; useGPU: boolean; hasMetadata: boolean; actionScript3: boolean;
  noCrossDomainCache: boolean; relativeURLs: boolean; useNetwork: boolean; reserved: number;
}
export interface DoABC { flags: number; name: string; abcData: Uint8Array; }
export interface Asset { characterId: number; name: string; }
export interface AssetTable { assets: Asset[]; }
export interface ImportAssets { url: string; reserved: number; assets: Asset[]; }
export interface Metadata { xml: string; }
export interface RawTag { bytes: Uint8Array; }

function need(d: Uint8Array, n: number, label: string): void {
  if (d.length < n) throw new Error(`${label}: truncated payload (need ${n}, have ${d.length}).`);
}
function cstr(s: string): Uint8Array {
  if (s.includes('\0')) throw new Error('SWF STRING contains NUL.');
  return concatBytes(new TextEncoder().encode(s), new Uint8Array([0]));
}
function parseAssets(d: Uint8Array, offset = 0): { assets: Asset[]; next: number } {
  need(d, offset + 2, 'Asset count');
  const count = readU16(d, offset); let p = offset + 2; const assets: Asset[] = [];
  for (let i = 0; i < count; i++) {
    need(d, p + 2, 'Asset CharacterId'); const characterId = readU16(d, p); p += 2;
    const s = readCString(d, p); if (s.next === p) throw new Error('Invalid asset name.');
    assets.push({ characterId, name: s.value }); p = s.next;
  }
  return { assets, next: p };
}
function writeAssets(assets: Asset[]): Uint8Array {
  if (assets.length > 65535) throw new Error('Asset count exceeds UI16.');
  return concatBytes(writeU16(assets.length), ...assets.flatMap(a => [writeU16(a.characterId), cstr(a.name)]));
}

export const codecs = new Map<number, TagCodec<any>>();
function add<T>(codec: TagCodec<T>): void { codecs.set(codec.id, codec); }
add<RGB>({ id: 9, name: 'SetBackgroundColor', decode(d) { need(d,3,'SetBackgroundColor'); return {red:d[0],green:d[1],blue:d[2]}; }, encode(v) { return new Uint8Array([v.red&255,v.green&255,v.blue&255]); } });
add<FrameLabel>({ id:43, name:'FrameLabel', decode(d) { const s=readCString(d,0); return {name:s.value,...(s.next<d.length?{namedAnchor:!!d[s.next]}:{})}; }, encode(v) { return concatBytes(cstr(v.name), ...(v.namedAnchor===undefined?[]:[new Uint8Array([v.namedAnchor?1:0])])); } });
add<AssetTable>({ id:56, name:'ExportAssets', decode(d) { const r=parseAssets(d); if(r.next!==d.length) throw new Error('ExportAssets has trailing bytes.'); return {assets:r.assets}; }, encode(v) { return writeAssets(v.assets); } });
add<ImportAssets>({ id:57, name:'ImportAssets', decode(d) { return decodeImportAssets(d); }, encode(v) { return encodeImportAssets(v); } });
add<ScriptLimits>({ id:65, name:'ScriptLimits', decode(d) { need(d,4,'ScriptLimits'); return {maxRecursionDepth:readU16(d,0),scriptTimeoutSeconds:readU16(d,2)}; }, encode(v) { return concatBytes(writeU16(v.maxRecursionDepth),writeU16(v.scriptTimeoutSeconds)); } });
add<FileAttributes>({ id:69, name:'FileAttributes', decode(d) { need(d,4,'FileAttributes'); const f=readU32(d,0); return {useDirectBlit:!!(f&0x40),useGPU:!!(f&0x20),hasMetadata:!!(f&0x10),actionScript3:!!(f&8),noCrossDomainCache:!!(f&4),relativeURLs:!!(f&2),useNetwork:!!(f&1),reserved:f&0xffffff80}; }, encode(v) { const f=(v.useDirectBlit?0x40:0)|(v.useGPU?0x20:0)|(v.hasMetadata?0x10:0)|(v.actionScript3?8:0)|(v.noCrossDomainCache?4:0)|(v.relativeURLs?2:0)|(v.useNetwork?1:0)|(v.reserved&0xffffff80); return writeU32(f); } });
add<AssetTable>({ id:76, name:'SymbolClass', decode(d) { const r=parseAssets(d); if(r.next!==d.length) throw new Error('SymbolClass has trailing bytes.'); return {assets:r.assets}; }, encode(v) { return writeAssets(v.assets); } });
add<Metadata>({ id:77, name:'Metadata', decode(d) { return {xml:new TextDecoder('utf-8').decode(d).replace(/\0+$/,'')}; }, encode(v) { return concatBytes(new TextEncoder().encode(v.xml),new Uint8Array([0])); } });
add<DoABC>({ id:82, name:'DoABC', decode(d) { need(d,5,'DoABC'); const flags=readU32(d,0), s=readCString(d,4); return {flags,name:s.value,abcData:d.slice(s.next)}; }, encode(v) { return concatBytes(writeU32(v.flags),cstr(v.name),v.abcData); } });

export function decodeImportAssets(data: Uint8Array): ImportAssets {
  const u=readCString(data,0); let p=u.next; need(data,p+4,'ImportAssets'); const reserved=readU16(data,p); p+=2;
  const r=parseAssets(data,p); if(r.next!==data.length) throw new Error('ImportAssets has trailing bytes.');
  return {url:u.value,reserved,assets:r.assets};
}
export function encodeImportAssets(v: ImportAssets): Uint8Array {
  return concatBytes(cstr(v.url),writeU16(v.reserved),writeAssets(v.assets));
}
export function decodeKnownTag(tag: SWFTag, version: number): { name: string; value: unknown; structured: boolean } {
  const codec=codecs.get(tag.id);
  if(!codec) return {name:`UnknownTag${tag.id}`,value:{bytes:tag.data.slice()} as RawTag,structured:false};
  return {name:codec.name,value:codec.decode(tag.data,version),structured:true};
}
export function encodeKnownTag<T>(id:number,value:T,version:number):Uint8Array {
  const codec=codecs.get(id); if(!codec) throw new Error(`No structured encoder for tag ${id}.`);
  return codec.encode(value,version);
}
export function codecNames(): Array<{id:number;name:string}> {
  return [...codecs.values()].map(c=>({id:c.id,name:c.name})).sort((a,b)=>a.id-b.id);
}


// Rich tag bodies ported in a second pass. Raw byte preservation remains the fallback
// whenever a particular tag codec cannot validate its payload.
add<any>({ id:2, name:'DefineShape', decode(d,v){ return decodeDefineShape(d,2,v); }, encode(x,v){ return encodeDefineShape(x,v); } });
add<any>({ id:22, name:'DefineShape2', decode(d,v){ return decodeDefineShape(d,22,v); }, encode(x,v){ return encodeDefineShape(x,v); } });
add<any>({ id:32, name:'DefineShape3', decode(d,v){ return decodeDefineShape(d,32,v); }, encode(x,v){ return encodeDefineShape(x,v); } });
add<any>({ id:83, name:'DefineShape4', decode(d,v){ return decodeDefineShape(d,83,v); }, encode(x,v){ return encodeDefineShape(x,v); } });
add<any>({ id:10, name:'DefineFont', decode(d){ return decodeDefineFont1(d); }, encode(x){ return encodeDefineFont1(x); } });
add<any>({ id:48, name:'DefineFont2', decode(d){ return decodeDefineFont2(d,48); }, encode(x){ return encodeDefineFont2(x); } });
add<any>({ id:75, name:'DefineFont3', decode(d){ return decodeDefineFont2(d,75); }, encode(x){ return encodeDefineFont2(x); } });
add<any>({ id:91, name:'DefineFont4', decode(d){ return decodeDefineFont4(d); }, encode(x){ return encodeDefineFont4(x); } });
add<any>({ id:11, name:'DefineText', decode(d){ return decodeDefineText(d,11); }, encode(x){ return encodeDefineText(x); } });
add<any>({ id:33, name:'DefineText2', decode(d){ return decodeDefineText(d,33); }, encode(x){ return encodeDefineText(x); } });
add<any>({ id:37, name:'DefineEditText', decode(d){ return decodeDefineEditText(d); }, encode(x){ return encodeDefineEditText(x); } });

add<any>({ id:13, name:'DefineFontInfo', decode(d,v){ return decodeDefineFontInfo(d,13,v); }, encode(x,v){ return encodeDefineFontInfo({...x,tagId:13},v); } });
add<any>({ id:62, name:'DefineFontInfo2', decode(d,v){ return decodeDefineFontInfo(d,62,v); }, encode(x,v){ return encodeDefineFontInfo({...x,tagId:62},v); } });
add<any>({ id:73, name:'DefineFontAlignZones', decode(d){ return decodeDefineFontAlignZones(d); }, encode(x){ return encodeDefineFontAlignZones(x); } });
add<any>({ id:88, name:'DefineFontName', decode(d){ return decodeDefineFontName(d); }, encode(x){ return encodeDefineFontName(x); } });
add<any>({ id:4, name:'PlaceObject', decode(d,v){ return decodePlaceObject(4,d,v); }, encode(x,v){ return encodePlaceObject({...x,tagId:4},v); } });
add<any>({ id:26, name:'PlaceObject2', decode(d,v){ return decodePlaceObject(26,d,v); }, encode(x,v){ return encodePlaceObject({...x,tagId:26},v); } });
add<any>({ id:70, name:'PlaceObject3', decode(d,v){ return decodePlaceObject(70,d,v); }, encode(x,v){ return encodePlaceObject({...x,tagId:70},v); } });
add<any>({ id:5, name:'RemoveObject', decode(d){ if(d.length!==4) throw new Error('RemoveObject must contain CharacterId and Depth.'); return {characterId:readU16(d,0),depth:readU16(d,2)}; }, encode(x){ return encodeRemoveObject(5,x.depth,x.characterId); } });
add<any>({ id:28, name:'RemoveObject2', decode(d){ if(d.length!==2) throw new Error('RemoveObject2 must contain Depth.'); return {depth:readU16(d,0)}; }, encode(x){ return encodeRemoveObject(28,x.depth); } });

add<any>({ id:46, name:'DefineMorphShape', decode(d){ return decodeMorphShape(d,46); }, encode(v){ return encodeMorphShape({...v,tagId:46}); } });
add<any>({ id:84, name:'DefineMorphShape2', decode(d){ return decodeMorphShape(d,84); }, encode(v){ return encodeMorphShape({...v,tagId:84}); } });
add<any>({ id:74, name:'CSMTextSettings', decode(d){ return decodeCSMTextSettings(d); }, encode(v){ return encodeCSMTextSettings(v); } });
