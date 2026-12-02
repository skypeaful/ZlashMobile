import { SWFBitReader, SWFBitWriter, readRECT, writeRECT, readMATRIX, writeMATRIX, readRGBA, writeRGBA } from './swf-bits';
import type { Rect, Matrix } from './swf-bits';

export interface GlyphEntry { glyphIndex:number; advance:number; }
export interface TextRecord { fontId?:number; color?:{red:number;green:number;blue:number;alpha:number}; xOffset?:number; yOffset?:number; fontHeight?:number; glyphs:GlyphEntry[]; }
export interface DefineText { tagId:11|33; characterId:number; bounds:Rect; matrix:Matrix; glyphBits:number; advanceBits:number; records:TextRecord[]; }
export interface EditTextLayout { align:number; leftMargin:number; rightMargin:number; indent:number; leading:number; }
export interface DefineEditText {
  characterId:number; bounds:Rect;
  flags:{hasText:boolean;wordWrap:boolean;multiline:boolean;password:boolean;readOnly:boolean;hasTextColor:boolean;hasMaxLength:boolean;hasFont:boolean;hasFontClass:boolean;autoSize:boolean;hasLayout:boolean;noSelect:boolean;border:boolean;wasStatic:boolean;html:boolean;useOutlines:boolean};
  fontId?:number; fontClass?:string; fontHeight?:number; textColor?:{red:number;green:number;blue:number;alpha:number}; maxLength?:number; layout?:EditTextLayout; variableName:string; initialText?:string;
}
function color(r:SWFBitReader,alpha:boolean){return readRGBA(r,alpha);}
function cstrW(w:SWFBitWriter,s:string){w.writeCString(s,'utf-8');}

export function decodeDefineText(data:Uint8Array,tagId:11|33):DefineText {
  const r=new SWFBitReader(data),characterId=r.readU16(),bounds=readRECT(r),matrix=readMATRIX(r),glyphBits=r.readU8(),advanceBits=r.readU8();
  if(glyphBits>32||advanceBits>32)throw new Error('Invalid DefineText glyph/advance bit width.');
  const records:TextRecord[]=[];let done=false,guard=0;
  while(r.remainingBytes>0&&guard++<65536){const flags=r.readU8();if(flags===0){done=true;break;}if(!(flags&0x80))throw new Error('Invalid TEXTRECORD TypeFlag (expected 1).');if(flags&0x70)throw new Error('TEXTRECORD reserved bits are non-zero.');
    const rec:TextRecord={glyphs:[]};if(flags&0x08)rec.fontId=r.readU16();if(flags&0x04)rec.color=color(r,tagId===33);if(flags&0x01)rec.xOffset=r.readI16();if(flags&0x02)rec.yOffset=r.readI16();if(flags&0x08)rec.fontHeight=r.readU16();
    const count=r.readU8();for(let i=0;i<count;i++)rec.glyphs.push({glyphIndex:r.readUBits(glyphBits),advance:r.readSBits(advanceBits)});r.align();records.push(rec);
  }
  if(!done)throw new Error('DefineText missing EndOfTextRecord (0x00).');
  if(r.remainingBytes>0){const extra=r.readBytes(r.remainingBytes);if(extra.some(x=>x!==0))throw new Error('Unexpected trailing data after DefineText records.');}
  return {tagId,characterId,bounds,matrix,glyphBits,advanceBits,records};
}
function neededUnsigned(v:number):number {if(!Number.isInteger(v)||v<0)throw new Error('Glyph index must be a non-negative integer.');return v===0?0:Math.ceil(Math.log2(v+1));}
function neededSigned(v:number):number {let n=1;while(v<-(2**(n-1))||v>2**(n-1)-1)n++;return n;}
export function encodeDefineText(text:DefineText):Uint8Array {
  const maxIndex=Math.max(0,...text.records.flatMap(x=>x.glyphs.map(g=>g.glyphIndex))),maxAdvance=Math.max(0,...text.records.flatMap(x=>x.glyphs.map(g=>Math.abs(g.advance))));
  const glyphBits=Math.max(text.glyphBits,neededUnsigned(maxIndex)),advanceBits=Math.max(text.advanceBits,neededSigned(maxAdvance));if(glyphBits>32||advanceBits>32)throw new Error('Glyph values exceed SWF bit width.');
  const w=new SWFBitWriter();w.writeU16(text.characterId);writeRECT(w,text.bounds);writeMATRIX(w,text.matrix);w.writeU8(glyphBits);w.writeU8(advanceBits);
  for(const rec of text.records){if(rec.glyphs.length>255)throw new Error('TEXTRECORD glyph count exceeds UI8.');let flags=0x80;if(rec.fontId!==undefined)flags|=8;if(rec.color)flags|=4;if(rec.yOffset!==undefined)flags|=2;if(rec.xOffset!==undefined)flags|=1;w.writeU8(flags);
    if(rec.fontId!==undefined)w.writeU16(rec.fontId);if(rec.color)writeRGBA(w,rec.color,text.tagId===33);if(rec.xOffset!==undefined)w.writeI16(rec.xOffset);if(rec.yOffset!==undefined)w.writeI16(rec.yOffset);if(rec.fontId!==undefined)w.writeU16(rec.fontHeight??0);
    w.writeU8(rec.glyphs.length);for(const g of rec.glyphs){w.writeUBits(g.glyphIndex,glyphBits);w.writeSBits(g.advance,advanceBits);}w.align();
  }
  w.writeU8(0);return w.toUint8Array();
}

const FLAG_KEYS=(['hasText','wordWrap','multiline','password','readOnly','hasTextColor','hasMaxLength','hasFont','hasFontClass','autoSize','hasLayout','noSelect','border','wasStatic','html','useOutlines'] as const);
export function decodeDefineEditText(data:Uint8Array):DefineEditText {
  const r=new SWFBitReader(data),characterId=r.readU16(),bounds=readRECT(r),f0=r.readU8(),f1=r.readU8(),flags:DefineEditText['flags']={
    hasText:!!(f0&0x80),wordWrap:!!(f0&0x40),multiline:!!(f0&0x20),password:!!(f0&0x10),readOnly:!!(f0&0x08),hasTextColor:!!(f0&0x04),hasMaxLength:!!(f0&0x02),hasFont:!!(f0&0x01),
    hasFontClass:!!(f1&0x80),autoSize:!!(f1&0x40),hasLayout:!!(f1&0x20),noSelect:!!(f1&0x10),border:!!(f1&0x08),wasStatic:!!(f1&0x04),html:!!(f1&0x02),useOutlines:!!(f1&0x01)};
  const out:DefineEditText={characterId,bounds,flags,variableName:'',...(flags.hasText?{initialText:''}:{})};
  if(flags.hasFont)out.fontId=r.readU16();if(flags.hasFontClass)out.fontClass=r.readCString('utf-8');if(flags.hasFont||flags.hasFontClass)out.fontHeight=r.readU16();
  if(flags.hasTextColor)out.textColor=readRGBA(r,true);if(flags.hasMaxLength)out.maxLength=r.readU16();
  if(flags.hasLayout){const align=r.readU8(),leftMargin=r.readU16(),rightMargin=r.readU16(),indent=r.readI16(),leading=r.readI16();out.layout={align,leftMargin,rightMargin,indent,leading};}
  out.variableName=r.readCString('utf-8');if(flags.hasText)out.initialText=r.readCString('utf-8');
  if(r.remainingBytes!==0)throw new Error('DefineEditText has trailing bytes.');return out;
}
export function encodeDefineEditText(v:DefineEditText):Uint8Array {
  const w=new SWFBitWriter();w.writeU16(v.characterId);writeRECT(w,v.bounds);let f0=0,f1=0;
  if(v.flags.hasText)f0|=0x80;if(v.flags.wordWrap)f0|=0x40;if(v.flags.multiline)f0|=0x20;if(v.flags.password)f0|=0x10;if(v.flags.readOnly)f0|=0x08;if(v.flags.hasTextColor)f0|=0x04;if(v.flags.hasMaxLength)f0|=0x02;if(v.flags.hasFont)f0|=0x01;
  if(v.flags.hasFontClass)f1|=0x80;if(v.flags.autoSize)f1|=0x40;if(v.flags.hasLayout)f1|=0x20;if(v.flags.noSelect)f1|=0x10;if(v.flags.border)f1|=0x08;if(v.flags.wasStatic)f1|=0x04;if(v.flags.html)f1|=0x02;if(v.flags.useOutlines)f1|=0x01;w.writeU8(f0);w.writeU8(f1);
  if(v.flags.hasFont){if(v.fontId===undefined)throw new Error('EditText HasFont requires FontID.');w.writeU16(v.fontId);}if(v.flags.hasFontClass){if(v.fontClass===undefined)throw new Error('EditText HasFontClass requires FontClass.');cstrW(w,v.fontClass);}if(v.flags.hasFont||v.flags.hasFontClass)w.writeU16(v.fontHeight??0);
  if(v.flags.hasTextColor)writeRGBA(w,v.textColor??{red:0,green:0,blue:0,alpha:255},true);if(v.flags.hasMaxLength)w.writeU16(v.maxLength??0);
  if(v.flags.hasLayout){const l=v.layout??{align:0,leftMargin:0,rightMargin:0,indent:0,leading:0};w.writeU8(l.align);w.writeU16(l.leftMargin);w.writeU16(l.rightMargin);w.writeI16(l.indent);w.writeI16(l.leading);}
  cstrW(w,v.variableName);if(v.flags.hasText)cstrW(w,v.initialText??'');return w.toUint8Array();
}
