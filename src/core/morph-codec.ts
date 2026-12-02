import { SWFBitReader, SWFBitWriter, readRECT, writeRECT, readMATRIX, writeMATRIX, readRGBA, writeRGBA } from './swf-bits';
import type { Rect, Matrix } from './swf-bits';
import type { RGBA } from './shape-codec';

export type MorphFillStyle =
  | { type:'solid'; startColor:RGBA; endColor:RGBA }
  | { type:'linearGradient'|'radialGradient'; startMatrix:Matrix; endMatrix:Matrix; records:MorphGradientRecord[] }
  | { type:'bitmap'; bitmapId:number; startMatrix:Matrix; endMatrix:Matrix; fillType:0x40|0x41|0x42|0x43 };
export interface MorphGradientRecord { startRatio:number; startColor:RGBA; endRatio:number; endColor:RGBA; }
export interface MorphLineStyle {
  startWidth:number; endWidth:number;
  startColor?:RGBA; endColor?:RGBA;
  startCap?:number; join?:number; hasFill?:boolean; noHScale?:boolean; noVScale?:boolean;
  pixelHinting?:boolean; noClose?:boolean; endCap?:number; miterLimit?:number;
  fill?:MorphFillStyle;
}
export type MorphShapeRecord =
  | { kind:'end' }
  | { kind:'edge'; edge:'straight'; deltaX:number; deltaY:number }
  | { kind:'edge'; edge:'curved'; controlDeltaX:number; controlDeltaY:number; anchorDeltaX:number; anchorDeltaY:number }
  | { kind:'style'; moveTo?:{x:number;y:number}; fillStyle0?:number; fillStyle1?:number; lineStyle?:number };
export interface MorphShape {
  tagId:46|84; characterId:number; startBounds:Rect; endBounds:Rect;
  startEdgeBounds?:Rect; endEdgeBounds?:Rect;
  usesNonScalingStrokes?:boolean; usesScalingStrokes?:boolean;
  fills:MorphFillStyle[]; lines:MorphLineStyle[];
  startRecords:MorphShapeRecord[]; endRecords:MorphShapeRecord[];
}

function signedWidth(values:number[]):number {
  let n=1;
  for(const v of values){if(!Number.isInteger(v))throw new Error('Morph coordinates must be integer twips.');while(v<-(2**(n-1))||v>2**(n-1)-1)n++;}
  if(n>31)throw new Error('Morph coordinate exceeds 31-bit signed width.');
  return n;
}
function readCount(r:SWFBitReader):number { const n=r.readU8(); return n===255?r.readU16():n; }
function writeCount(w:SWFBitWriter,n:number):void {
  if(!Number.isInteger(n)||n<0||n>65535)throw new Error('Morph style count must fit UI16.');
  if(n>=255){w.writeU8(255);w.writeU16(n);}else w.writeU8(n);
}
function readMorphFill(r:SWFBitReader):MorphFillStyle {
  const type=r.readU8();
  if(type===0)return {type:'solid',startColor:readRGBA(r,true),endColor:readRGBA(r,true)};
  if(type===0x10||type===0x12){
    const startMatrix=readMATRIX(r),endMatrix=readMATRIX(r),count=r.readU8();
    if(count<1||count>8)throw new Error(`Invalid MORPHGRADIENT record count ${count}.`);
    const records:MorphGradientRecord[]=[];
    for(let i=0;i<count;i++)records.push({startRatio:r.readU8(),startColor:readRGBA(r,true),endRatio:r.readU8(),endColor:readRGBA(r,true)});
    return {type:type===0x10?'linearGradient':'radialGradient',startMatrix,endMatrix,records};
  }
  if(type>=0x40&&type<=0x43){const bitmapId=r.readU16(),startMatrix=readMATRIX(r),endMatrix=readMATRIX(r);return {type:'bitmap',bitmapId,startMatrix,endMatrix,fillType:type as 0x40|0x41|0x42|0x43};}
  throw new Error(`Unsupported MORPHFILLSTYLE type 0x${type.toString(16)}.`);
}
function writeMorphFill(w:SWFBitWriter,v:MorphFillStyle):void {
  if(v.type==='solid'){w.writeU8(0);writeRGBA(w,v.startColor,true);writeRGBA(w,v.endColor,true);return;}
  if(v.type==='linearGradient'||v.type==='radialGradient'){
    if(v.records.length<1||v.records.length>8)throw new Error('MORPHGRADIENT requires 1..8 records.');
    w.writeU8(v.type==='linearGradient'?0x10:0x12);writeMATRIX(w,v.startMatrix);writeMATRIX(w,v.endMatrix);w.writeU8(v.records.length);
    for(const g of v.records){w.writeU8(g.startRatio);writeRGBA(w,g.startColor,true);w.writeU8(g.endRatio);writeRGBA(w,g.endColor,true);}return;
  }
  const bitmap=v as Extract<MorphFillStyle,{type:'bitmap'}>;w.writeU8(bitmap.fillType);w.writeU16(bitmap.bitmapId);writeMATRIX(w,bitmap.startMatrix);writeMATRIX(w,bitmap.endMatrix);
}
function readMorphLine(r:SWFBitReader,tagId:46|84):MorphLineStyle {
  const startWidth=r.readU16(),endWidth=r.readU16();
  if(tagId===46)return {startWidth,endWidth,startColor:readRGBA(r,true),endColor:readRGBA(r,true)};
  const startCap=r.readUBits(2),join=r.readUBits(2),hasFill=!!r.readUBits(1),noHScale=!!r.readUBits(1),noVScale=!!r.readUBits(1),pixelHinting=!!r.readUBits(1),reserved=r.readUBits(5),noClose=!!r.readUBits(1),endCap=r.readUBits(2);
  if(reserved!==0)throw new Error('MORPHLINESTYLE2 reserved bits must be zero.');
  const miterLimit=join===2?r.readU16()/256:undefined;
  return {startWidth,endWidth,startCap,join,hasFill,noHScale,noVScale,pixelHinting,noClose,endCap,...(miterLimit===undefined?{}:{miterLimit}),...(hasFill?{fill:readMorphFill(r)}:{startColor:readRGBA(r,true),endColor:readRGBA(r,true)})};
}
function writeMorphLine(w:SWFBitWriter,v:MorphLineStyle,tagId:46|84):void {
  for(const [label,width] of [['startWidth',v.startWidth],['endWidth',v.endWidth]] as const){if(!Number.isInteger(width)||width<0||width>65535)throw new Error(`MORPHLINESTYLE ${label} must fit UI16.`);}
  w.writeU16(v.startWidth);w.writeU16(v.endWidth);
  if(tagId===46){if(v.fill)throw new Error('DefineMorphShape v1 line style cannot contain a fill.');writeRGBA(w,v.startColor??{red:0,green:0,blue:0,alpha:255},true);writeRGBA(w,v.endColor??{red:0,green:0,blue:0,alpha:255},true);return;}
  const hasFill=!!v.fill;
  w.writeUBits(v.startCap??0,2);w.writeUBits(v.join??0,2);w.writeUBits(hasFill?1:0,1);w.writeUBits(v.noHScale?1:0,1);w.writeUBits(v.noVScale?1:0,1);w.writeUBits(v.pixelHinting?1:0,1);w.writeUBits(0,5);w.writeUBits(v.noClose?1:0,1);w.writeUBits(v.endCap??0,2);
  if((v.join??0)===2){const miter=v.miterLimit??1;if(!Number.isFinite(miter)||miter<0||miter>255.99609375)throw new Error('MORPHLINESTYLE2 miter limit must fit FIXED8.');w.writeU16(Math.round(miter*256));}
  if(hasFill)writeMorphFill(w,v.fill!);else{writeRGBA(w,v.startColor??{red:0,green:0,blue:0,alpha:255},true);writeRGBA(w,v.endColor??{red:0,green:0,blue:0,alpha:255},true);}
}
function readStyles(r:SWFBitReader,tagId:46|84):{fills:MorphFillStyle[];lines:MorphLineStyle[]} {
  const fills=Array.from({length:readCount(r)},()=>readMorphFill(r));
  const lines=Array.from({length:readCount(r)},()=>readMorphLine(r,tagId));
  return {fills,lines};
}
function writeStyles(w:SWFBitWriter,v:MorphShape):void {
  writeCount(w,v.fills.length);for(const f of v.fills)writeMorphFill(w,f);
  writeCount(w,v.lines.length);for(const l of v.lines)writeMorphLine(w,l,v.tagId);
}
function bitsFor(n:number):number{return n<=0?0:Math.ceil(Math.log2(n+1));}
function readShapeRecords(data:Uint8Array,allowStyles:boolean):MorphShapeRecord[]{
  const r=new SWFBitReader(data),fillBits=r.readUBits(4),lineBits=r.readUBits(4),out:MorphShapeRecord[]=[];let guard=0;
  if(!allowStyles&&(fillBits!==0||lineBits!==0))throw new Error('EndEdges must not define fill/line style index widths.');
  while(guard++<1_000_000){
    const edge=!!r.readUBits(1);
    if(edge){const straight=!!r.readUBits(1),n=r.readUBits(4)+2;if(straight){const general=!!r.readUBits(1);let dx=0,dy=0;if(general){dx=r.readSBits(n);dy=r.readSBits(n);}else if(r.readUBits(1))dy=r.readSBits(n);else dx=r.readSBits(n);out.push({kind:'edge',edge:'straight',deltaX:dx,deltaY:dy});}
      else out.push({kind:'edge',edge:'curved',controlDeltaX:r.readSBits(n),controlDeltaY:r.readSBits(n),anchorDeltaX:r.readSBits(n),anchorDeltaY:r.readSBits(n)});
      continue;
    }
    const flags=r.readUBits(5);if(flags===0){out.push({kind:'end'});r.align();if(r.remainingBytes&&r.readBytes(r.remainingBytes).some(b=>b!==0))throw new Error('Unexpected bytes after MorphShape EndShapeRecord.');return out;}
    if(!allowStyles&&(flags&0x1e))throw new Error('EndEdges may contain MoveTo records only; style changes belong to StartEdges.');
    if(flags&0x10)throw new Error('MorphShape StartEdges must not contain NewStyles records.');
    const rec:Extract<MorphShapeRecord,{kind:'style'}>={kind:'style'};
    if(flags&1){const n=r.readUBits(5);rec.moveTo={x:r.readSBits(n),y:r.readSBits(n)};}
    if(flags&2)rec.fillStyle0=r.readUBits(fillBits);
    if(flags&4)rec.fillStyle1=r.readUBits(fillBits);
    if(flags&8)rec.lineStyle=r.readUBits(lineBits);
    out.push(rec);
  }
  throw new Error('MorphShape record limit exceeded or missing EndShapeRecord.');
}
function writeShapeRecords(records:MorphShapeRecord[],fillCount:number,lineCount:number,allowStyles:boolean):Uint8Array {
  const w=new SWFBitWriter(),fb=allowStyles?bitsFor(fillCount):0,lb=allowStyles?bitsFor(lineCount):0;w.writeUBits(fb,4);w.writeUBits(lb,4);
  let ended=false;
  for(const rec of records){
    if(rec.kind==='end'){ended=true;break;}
    if(rec.kind==='edge'){
      w.writeUBits(1,1);
      if(rec.edge==='straight'){const {deltaX:dx,deltaY:dy}=rec,n=signedWidth([dx,dy]);if(n<2||n>17)throw new Error('Morph straight edge exceeds SWF bit width.');w.writeUBits(1,1);w.writeUBits(n-2,4);if(dx!==0&&dy!==0){w.writeUBits(1,1);w.writeSBits(dx,n);w.writeSBits(dy,n);}else{w.writeUBits(0,1);w.writeUBits(dy!==0?1:0,1);w.writeSBits(dy!==0?dy:dx,n);}}
      else{const n=signedWidth([rec.controlDeltaX,rec.controlDeltaY,rec.anchorDeltaX,rec.anchorDeltaY]);if(n<2||n>17)throw new Error('Morph curved edge exceeds SWF bit width.');w.writeUBits(0,1);w.writeUBits(n-2,4);w.writeSBits(rec.controlDeltaX,n);w.writeSBits(rec.controlDeltaY,n);w.writeSBits(rec.anchorDeltaX,n);w.writeSBits(rec.anchorDeltaY,n);}continue;
    }
    const s=rec;let flags=0;if(s.moveTo)flags|=1;if(s.fillStyle0!==undefined)flags|=2;if(s.fillStyle1!==undefined)flags|=4;if(s.lineStyle!==undefined)flags|=8;
    if(flags===0)throw new Error('Empty MorphShape StyleChangeRecord is invalid; use EndShapeRecord.');
    if(s.fillStyle0!==undefined&&(s.fillStyle0<0||s.fillStyle0>fillCount))throw new Error('Morph FillStyle0 index is outside the style array.');
    if(s.fillStyle1!==undefined&&(s.fillStyle1<0||s.fillStyle1>fillCount))throw new Error('Morph FillStyle1 index is outside the style array.');
    if(s.lineStyle!==undefined&&(s.lineStyle<0||s.lineStyle>lineCount))throw new Error('Morph LineStyle index is outside the style array.');
    if(!allowStyles&&flags&0x1e)throw new Error('EndEdges supports only MoveTo style records.');
    w.writeUBits(0,1);w.writeUBits(flags,5);
    if(s.moveTo){const n=signedWidth([s.moveTo.x,s.moveTo.y]);w.writeUBits(n,5);w.writeSBits(s.moveTo.x,n);w.writeSBits(s.moveTo.y,n);}
    if(s.fillStyle0!==undefined)w.writeUBits(s.fillStyle0,fb);if(s.fillStyle1!==undefined)w.writeUBits(s.fillStyle1,fb);if(s.lineStyle!==undefined)w.writeUBits(s.lineStyle,lb);
  }
  if(!ended)w.writeUBits(0,6);else w.writeUBits(0,6);w.align();return w.toUint8Array();
}
function morphPairSignature(records:MorphShapeRecord[]):string[] {
  const signature:string[]=[];
  for(const record of records){
    if(record.kind==='edge')signature.push('E');
    else if(record.kind==='style'&&record.moveTo)signature.push('M');
  }
  return signature;
}
function assertMorphPairing(startRecords:MorphShapeRecord[],endRecords:MorphShapeRecord[]):void {
  const start=morphPairSignature(startRecords),end=morphPairSignature(endRecords);
  if(start.length!==end.length||start.some((token,index)=>token!==end[index]))
    throw new Error('MorphShape StartEdges and EndEdges must have matching MoveTo/edge record order.');
}
function rectBytes(rect:Rect):Uint8Array{const w=new SWFBitWriter();writeRECT(w,rect);return w.toUint8Array();}

export function decodeMorphShape(data:Uint8Array,tagId:46|84):MorphShape {
  const r=new SWFBitReader(data),characterId=r.readU16(),startBounds=readRECT(r),endBounds=readRECT(r);
  let startEdgeBounds:Rect|undefined,endEdgeBounds:Rect|undefined,usesNonScalingStrokes:boolean|undefined,usesScalingStrokes:boolean|undefined;
  if(tagId===84){startEdgeBounds=readRECT(r);endEdgeBounds=readRECT(r);const f=r.readU8();if(f&0xfc)throw new Error('DefineMorphShape2 reserved flags are non-zero.');usesNonScalingStrokes=!!(f&2);usesScalingStrokes=!!(f&1);}
  const offset=r.readU32(),base=r.byteOffset,endStart=base+offset;
  if(endStart>data.length||endStart<base)throw new Error('MorphShape Offset exceeds tag payload.');
  const styleReader=new SWFBitReader(data,base,endStart),styles=readStyles(styleReader,tagId),startRecords=readShapeRecords(data.slice(styleReader.byteOffset,endStart),true),endRecords=readShapeRecords(data.slice(endStart),false);
  const startEdges=startRecords.filter(x=>x.kind==='edge').length,endEdges=endRecords.filter(x=>x.kind==='edge').length;
  if(startEdges!==endEdges)throw new Error(`MorphShape edge counts differ (${startEdges} start / ${endEdges} end).`);
  const startMoves=startRecords.filter(x=>x.kind==='style'&&!!x.moveTo).length,endMoves=endRecords.filter(x=>x.kind==='style'&&!!x.moveTo).length;
  if(startMoves!==endMoves)throw new Error(`MorphShape MoveTo counts differ (${startMoves} start / ${endMoves} end).`);
  assertMorphPairing(startRecords,endRecords);
  return {tagId,characterId,startBounds,endBounds,...(startEdgeBounds?{startEdgeBounds,endEdgeBounds}:{}),...(usesNonScalingStrokes===undefined?{}:{usesNonScalingStrokes,usesScalingStrokes}),...styles,startRecords,endRecords};
}
export function encodeMorphShape(v:MorphShape):Uint8Array {
  const startEdges=v.startRecords.filter(x=>x.kind==='edge').length,endEdges=v.endRecords.filter(x=>x.kind==='edge').length;
  const startMoves=v.startRecords.filter(x=>x.kind==='style'&&!!x.moveTo).length,endMoves=v.endRecords.filter(x=>x.kind==='style'&&!!x.moveTo).length;
  if(startEdges!==endEdges||startMoves!==endMoves)throw new Error('MorphShape StartEdges and EndEdges must have equal edge and MoveTo record counts.');
  assertMorphPairing(v.startRecords,v.endRecords);
  const pre:Uint8Array[]=[new Uint8Array([v.characterId&255,(v.characterId>>>8)&255]),rectBytes(v.startBounds),rectBytes(v.endBounds)];
  if(v.tagId===84){pre.push(rectBytes(v.startEdgeBounds??v.startBounds),rectBytes(v.endEdgeBounds??v.endBounds),new Uint8Array([(v.usesNonScalingStrokes?2:0)|(v.usesScalingStrokes?1:0)]));}
  const stylesWriter=new SWFBitWriter();writeStyles(stylesWriter,v);const styles=stylesWriter.toUint8Array();
  const start=writeShapeRecords(v.startRecords,v.fills.length,v.lines.length,true),end=writeShapeRecords(v.endRecords,0,0,false);
  const edgeBlock=new Uint8Array([...styles,...start]),offset=edgeBlock.length;
  if(offset>0xffffffff)throw new Error('MorphShape Offset exceeds UI32.');
  pre.push(new Uint8Array([offset&255,(offset>>>8)&255,(offset>>>16)&255,(offset>>>24)&255]),edgeBlock,end);
  return join(pre);
}
function join(parts:Uint8Array[]):Uint8Array{const length=parts.reduce((n,p)=>n+p.length,0),out=new Uint8Array(length);let p=0;for(const part of parts){out.set(part,p);p+=part.length;}return out;}
