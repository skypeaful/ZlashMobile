import { SWFBitReader, SWFBitWriter, readRECT, writeRECT } from './swf-bits';
import type { Rect } from './swf-bits';
import { decodeGlyphShape, encodeGlyphShape } from './shape-codec';
import type { ShapeRecord } from './shape-codec';

export interface FontGlyph { shape:ShapeRecord[]; code:number; advance?:number; bounds?:Rect; }
export interface KerningPair { leftCode:number; rightCode:number; adjustment:number; }
export interface FontLayout { ascent:number; descent:number; leading:number; kerning:KerningPair[]; }
export interface DefineFont2 {
  tagId:48|75; characterId:number; name:string; languageCode:number;
  flags:{hasLayout:boolean,shiftJIS:boolean,smallText:boolean,ansi:boolean,wideOffsets:boolean,wideCodes:boolean,italic:boolean,bold:boolean};
  glyphs:FontGlyph[]; layout?:FontLayout;
}
export interface DefineFont4 { characterId:number; hasFontData:boolean; italic:boolean; bold:boolean; name:string; fontData:Uint8Array; }
export interface DefineFont1 { characterId:number; glyphs:ShapeRecord[][]; }

class Cursor {
  p=0; constructor(readonly d:Uint8Array){}
  need(n:number,label='font data'){if(n<0||this.p+n>this.d.length)throw new Error(`Truncated ${label} at ${this.p}.`);}
  u8(){this.need(1);return this.d[this.p++];}
  u16(){this.need(2);const v=this.d[this.p]|(this.d[this.p+1]<<8);this.p+=2;return v;}
  i16(){const v=this.u16();return v&0x8000?v-0x10000:v;}
  u32(){this.need(4);const v=(this.d[this.p]|this.d[this.p+1]<<8|this.d[this.p+2]<<16|this.d[this.p+3]<<24)>>>0;this.p+=4;return v;}
  bytes(n:number){this.need(n);const v=this.d.slice(this.p,this.p+n);this.p+=n;return v;}
  str(n:number){return new TextDecoder('utf-8',{fatal:false}).decode(this.bytes(n));}
}
function putU16(a:Uint8Array[],v:number){a.push(new Uint8Array([v&255,(v>>>8)&255]));}
function putU32(a:Uint8Array[],v:number){a.push(new Uint8Array([v&255,(v>>>8)&255,(v>>>16)&255,(v>>>24)&255]));}
function join(parts:Uint8Array[]):Uint8Array{const n=parts.reduce((a,b)=>a+b.length,0),out=new Uint8Array(n);let p=0;for(const x of parts){out.set(x,p);p+=x.length;}return out;}

export function decodeDefineFont2(data:Uint8Array,tagId:48|75):DefineFont2 {
  const c=new Cursor(data),characterId=c.u16(),rawFlags=c.u8(),languageCode=c.u8(),nameLen=c.u8(),name=c.str(nameLen),numGlyphs=c.u16();
  const flags={hasLayout:!!(rawFlags&0x80),shiftJIS:!!(rawFlags&0x40),smallText:!!(rawFlags&0x20),ansi:!!(rawFlags&0x10),wideOffsets:!!(rawFlags&0x08),wideCodes:!!(rawFlags&0x04),italic:!!(rawFlags&0x02),bold:!!(rawFlags&0x01)};
  const offsetBase=c.p,offsets:number[]=[];for(let i=0;i<numGlyphs;i++)offsets.push(flags.wideOffsets?c.u32():c.u16());const codeTableOffset=flags.wideOffsets?c.u32():c.u16();
  const codeTableAt=offsetBase+codeTableOffset;if(codeTableAt>data.length||codeTableAt<c.p)throw new Error('DefineFont2 code-table offset is outside the tag body.');
  const glyphs:FontGlyph[]=[];
  for(let i=0;i<numGlyphs;i++){const start=offsetBase+offsets[i],end=offsetBase+(i+1<numGlyphs?offsets[i+1]:codeTableOffset);if(start< c.p || end<start || end>codeTableAt)throw new Error(`Invalid DefineFont2 glyph offset at index ${i}.`);glyphs.push({shape:decodeGlyphShape(data.slice(start,end),tagId===75?3:2),code:0});}
  const codes=new Cursor(data);codes.p=codeTableAt;for(let i=0;i<numGlyphs;i++)glyphs[i].code=flags.wideCodes?codes.u16():codes.u8();
  let layout:FontLayout|undefined;
  if(flags.hasLayout){const l=new Cursor(data);l.p=codes.p;const ascent=l.i16(),descent=l.i16(),leading=l.i16();for(let i=0;i<numGlyphs;i++)glyphs[i].advance=l.i16();for(let i=0;i<numGlyphs;i++){const br=new SWFBitReader(data,l.p);glyphs[i].bounds=readRECT(br);l.p=br.byteOffset;}const count=l.u16(),kerning:KerningPair[]=[];for(let i=0;i<count;i++)kerning.push({leftCode:flags.wideCodes?l.u16():l.u8(),rightCode:flags.wideCodes?l.u16():l.u8(),adjustment:l.i16()});if(l.p!==data.length)throw new Error('DefineFont2 has unexpected trailing layout data.');layout={ascent,descent,leading,kerning};
  } else if(codes.p!==data.length) { throw new Error('DefineFont2 has unexpected bytes after code table.'); }
  return {tagId,characterId,name,languageCode,flags,glyphs,...(layout?{layout}:{})};
}

export function encodeDefineFont2(font:DefineFont2):Uint8Array {
  const {flags}=font,glyphShapes=font.glyphs.map(g=>encodeGlyphShape(g.shape,font.tagId===75?3:2));
  const rawFlags=(flags.hasLayout?0x80:0)|(flags.shiftJIS?0x40:0)|(flags.smallText?0x20:0)|(flags.ansi?0x10:0)|(flags.wideOffsets?8:0)|(flags.wideCodes?4:0)|(flags.italic?2:0)|(flags.bold?1:0);
  const name=new TextEncoder().encode(font.name);if(name.length>255)throw new Error('Font name exceeds UI8 length.');const n=font.glyphs.length;if(n>65535)throw new Error('Font glyph count exceeds UI16.');
  const offsetWidth=flags.wideOffsets?4:2,tableBytes=n*offsetWidth+offsetWidth;let cur=tableBytes;const offsets:number[]=[];for(const g of glyphShapes){offsets.push(cur);cur+=g.length;}const codeTableOffset=cur;
  if(!flags.wideOffsets&&codeTableOffset>65535)throw new Error('Font offsets exceed UI16; set wideOffsets.');
  const parts:Uint8Array[]=[new Uint8Array([font.characterId&255,(font.characterId>>>8)&255,rawFlags,font.languageCode&255,name.length]),name,new Uint8Array([n&255,(n>>>8)&255])];
  for(const o of offsets){if(flags.wideOffsets)putU32(parts,o);else putU16(parts,o);}if(flags.wideOffsets)putU32(parts,codeTableOffset);else putU16(parts,codeTableOffset);
  parts.push(...glyphShapes);
  for(const g of font.glyphs){if(flags.wideCodes)putU16(parts,g.code);else{if(g.code>255)throw new Error('Font code requires wideCodes flag.');parts.push(new Uint8Array([g.code]));}}
  if(flags.hasLayout){const l=font.layout??{ascent:0,descent:0,leading:0,kerning:[]};putU16(parts,l.ascent);putU16(parts,l.descent);putU16(parts,l.leading);for(const g of font.glyphs)putU16(parts,g.advance??0);for(const g of font.glyphs){if(!g.bounds)throw new Error('Font layout requires glyph bounds for every glyph.');const w=new SWFBitWriter();writeRECT(w,g.bounds);parts.push(w.toUint8Array());}putU16(parts,l.kerning.length);for(const k of l.kerning){if(flags.wideCodes){putU16(parts,k.leftCode);putU16(parts,k.rightCode);}else{parts.push(new Uint8Array([k.leftCode&255,k.rightCode&255]));}putU16(parts,k.adjustment);}}
  return join(parts);
}

export function decodeDefineFont4(data:Uint8Array):DefineFont4 {
  const c=new Cursor(data),characterId=c.u16(),f=c.u8(),nameLen=c.u8(),name=c.str(nameLen),hasFontData=!!(f&0x04),italic=!!(f&0x02),bold=!!(f&0x01);
  return {characterId,hasFontData,italic,bold,name,fontData:c.bytes(data.length-c.p)};
}
export function encodeDefineFont4(font:DefineFont4):Uint8Array {
  const name=new TextEncoder().encode(font.name);if(name.length>255)throw new Error('DefineFont4 name exceeds UI8 length.');if(!font.hasFontData&&font.fontData.length)throw new Error('DefineFont4 has font bytes but HasFontData is false.');
  return join([new Uint8Array([font.characterId&255,font.characterId>>>8,(font.hasFontData?4:0)|(font.italic?2:0)|(font.bold?1:0),name.length]),name,font.fontData]);
}

export function decodeDefineFont1(data:Uint8Array):DefineFont1 {
  const c=new Cursor(data),characterId=c.u16();if(data.length<4)throw new Error('DefineFont has no glyph offset table.');const offsetBase=c.p,firstOffset=data[c.p]|(data[c.p+1]<<8);if(firstOffset===0||firstOffset%2!==0)throw new Error('Invalid DefineFont first glyph offset.');const count=firstOffset/2;if(count>32767)throw new Error('DefineFont glyph count is unreasonable.');const offsets:number[]=[];for(let i=0;i<count;i++)offsets.push(c.u16());const glyphs:ShapeRecord[][]=[];for(let i=0;i<count;i++){const start=offsetBase+offsets[i],end=offsetBase+(i+1<count?offsets[i+1]:data.length-offsetBase);if(start< c.p||end<start||end>data.length)throw new Error('Invalid DefineFont glyph offsets.');glyphs.push(decodeGlyphShape(data.slice(start,end),1));}return {characterId,glyphs};
}
export function encodeDefineFont1(font:DefineFont1):Uint8Array {
  const glyphs=font.glyphs.map(g=>encodeGlyphShape(g,1)),offsetBase=font.glyphs.length*2;if(offsetBase>65535)throw new Error('DefineFont offset table exceeds UI16.');let o=offsetBase;const parts:Uint8Array[]=[new Uint8Array([font.characterId&255,font.characterId>>>8])];for(const g of glyphs){if(o>65535)throw new Error('DefineFont offsets overflow UI16.');putU16(parts,o);o+=g.length;}parts.push(...glyphs);return join(parts);
}

export interface DefineFontInfo {
  tagId:13|62; characterId:number; name:string; languageCode?:number;
  flags:{smallText:boolean;shiftJIS:boolean;ansi:boolean;italic:boolean;bold:boolean;wideCodes:boolean;reserved:number};
  codeTable:number[];
}
export function decodeDefineFontInfo(data:Uint8Array,tagId:13|62,swfVersion=10):DefineFontInfo {
  const c=new Cursor(data),characterId=c.u16(),nameLength=c.u8(),name=c.str(nameLength),raw=c.u8();
  const flags={reserved:raw&0xc0,smallText:!!(raw&0x20),shiftJIS:!!(raw&0x10),ansi:!!(raw&0x08),italic:!!(raw&0x04),bold:!!(raw&0x02),wideCodes:!!(raw&0x01)};
  const languageCode=tagId===62?c.u8():undefined;
  const width=flags.wideCodes?2:1;if(c.p%1!==0||(data.length-c.p)%width!==0)throw new Error('DefineFontInfo CodeTable has an invalid byte length.');
  const codeTable:number[]=[];while(c.p<data.length)codeTable.push(width===2?c.u16():c.u8());
  if(tagId===62&&swfVersion>=6&&!flags.wideCodes)throw new Error('DefineFontInfo2 must use 16-bit CodeTable entries.');
  return {tagId,characterId,name,...(languageCode===undefined?{}:{languageCode}),flags,codeTable};
}
export function encodeDefineFontInfo(v:DefineFontInfo,swfVersion=10):Uint8Array {
  const name=new TextEncoder().encode(v.name);if(name.length>255)throw new Error('FontInfo name exceeds UI8 length.');
  if(v.tagId===62&&swfVersion>=6&&!v.flags.wideCodes)throw new Error('DefineFontInfo2 must use 16-bit CodeTable entries.');
  const raw=(v.flags.reserved&0xc0)|(v.flags.smallText?0x20:0)|(v.flags.shiftJIS?0x10:0)|(v.flags.ansi?0x08:0)|(v.flags.italic?0x04:0)|(v.flags.bold?0x02:0)|(v.flags.wideCodes?1:0),parts:Uint8Array[]=[new Uint8Array([v.characterId&255,v.characterId>>>8,name.length]),name,new Uint8Array([raw])];
  if(v.tagId===62)parts.push(new Uint8Array([v.languageCode??0]));for(const code of v.codeTable){if(v.flags.wideCodes)putU16(parts,code);else{if(code>255)throw new Error('FontInfo code requires WideCodes.');parts.push(new Uint8Array([code]));}}return join(parts);
}
export interface DefineFontName {characterId:number;name:string;copyright:string;}
export function decodeDefineFontName(data:Uint8Array):DefineFontName {
  const c=new Cursor(data),characterId=c.u16();
  const nameEnd=data.indexOf(0,c.p);if(nameEnd<0)throw new Error('DefineFontName has no FontName terminator.');
  const name=new TextDecoder('utf-8',{fatal:false}).decode(data.subarray(c.p,nameEnd));
  c.p=nameEnd+1;const copyrightEnd=data.indexOf(0,c.p);
  if(copyrightEnd<0)throw new Error('DefineFontName has no FontCopyright terminator.');
  const copyright=new TextDecoder('utf-8',{fatal:false}).decode(data.subarray(c.p,copyrightEnd));
  if(copyrightEnd+1!==data.length)throw new Error('DefineFontName has trailing data.');
  return {characterId,name,copyright};
}
export function encodeDefineFontName(v:DefineFontName):Uint8Array {const str=(s:string)=>{if(s.includes('\0'))throw new Error('FontName cannot contain NUL.');const b=new TextEncoder().encode(s);return join([b,new Uint8Array([0])]);};return join([new Uint8Array([v.characterId&255,v.characterId>>>8]),str(v.name),str(v.copyright)]);}


export interface FontZoneData { alignmentCoordinate:number; range:number; }
export interface FontZoneRecord {
  zones:FontZoneData[]; zoneMaskY:boolean; zoneMaskX:boolean; reserved:number;
}
export interface DefineFontAlignZones {
  characterId:number; csmTableHint:number; reserved:number; records:FontZoneRecord[];
}
function halfToNumber(h:number):number {
  const sign=(h&0x8000)?-1:1,exp=(h>>>10)&0x1f,frac=h&0x3ff;
  if(exp===0)return sign*(frac===0?0:2**-14*(frac/1024));
  if(exp===31)return frac===0?sign*Infinity:NaN;
  return sign*2**(exp-15)*(1+frac/1024);
}
function numberToHalf(n:number):number {
  if(Number.isNaN(n))return 0x7e00;
  const sign=n<0||Object.is(n,-0)?0x8000:0;let x=Math.abs(n);
  if(x===Infinity)return sign|0x7c00;
  if(x===0)return sign;
  if(x>=65520)return sign|0x7c00;
  if(x<2**-24)return sign;
  if(x<2**-14){const frac=Math.round(x/2**-24);return sign|Math.min(frac,0x3ff);}
  let exp=Math.floor(Math.log2(x));let frac=Math.round((x/2**exp-1)*1024);
  if(frac===1024){exp++;frac=0;}
  if(exp>15)return sign|0x7c00;
  return sign|((exp+15)<<10)|(frac&0x3ff);
}
export function decodeDefineFontAlignZones(data:Uint8Array):DefineFontAlignZones {
  const c=new Cursor(data),characterId=c.u16(),hint=c.u8(),records:FontZoneRecord[]=[];
  const reserved=hint&0x3f,csmTableHint=hint>>>6;
  while(c.p<data.length){
    const count=c.u8();if(count>8)throw new Error(`DefineFontAlignZones has invalid NumZoneData ${count}.`);
    const zones:FontZoneData[]=[];
    for(let i=0;i<count;i++){zones.push({alignmentCoordinate:halfToNumber(c.u16()),range:halfToNumber(c.u16())});}
    const mask=c.u8();records.push({zones,reserved:(mask>>>2)&0x3f,zoneMaskY:!!(mask&2),zoneMaskX:!!(mask&1)});
  }
  return {characterId,csmTableHint,reserved,records};
}
export function encodeDefineFontAlignZones(v:DefineFontAlignZones):Uint8Array {
  if(v.csmTableHint<0||v.csmTableHint>3)throw new Error('CSMTableHint must fit two bits.');
  const parts:Uint8Array[]=[new Uint8Array([v.characterId&255,v.characterId>>>8,((v.csmTableHint&3)<<6)|(v.reserved&0x3f)])];
  for(const record of v.records){if(record.zones.length>255)throw new Error('NumZoneData exceeds UI8.');parts.push(new Uint8Array([record.zones.length]));for(const zone of record.zones){putU16(parts,numberToHalf(zone.alignmentCoordinate));putU16(parts,numberToHalf(zone.range));}parts.push(new Uint8Array([((record.reserved&0x3f)<<2)|(record.zoneMaskY?2:0)|(record.zoneMaskX?1:0)]));}
  return join(parts);
}
