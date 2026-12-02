import { SWFBitReader, SWFBitWriter, readRECT, writeRECT, readMATRIX, writeMATRIX, readRGBA, writeRGBA } from './swf-bits';
import type { Rect, Matrix } from './swf-bits';

export interface RGBA { red:number; green:number; blue:number; alpha:number; }
export interface GradientRecord { ratio:number; color:RGBA; }
export interface Gradient { matrix:Matrix; spread:number; interpolation:number; records:GradientRecord[]; focalPoint?:number; }
export type FillStyle =
  | {type:'solid'; color:RGBA}
  | {type:'linearGradient'|'radialGradient'|'focalGradient'; gradient:Gradient}
  | {type:'bitmap'; bitmapId:number; matrix:Matrix; repeating:boolean; smoothed:boolean; fillType:number};
export interface LineStyle {width:number; color?:RGBA; fill?:FillStyle; startCap?:number; join?:number; endCap?:number; noHScale?:boolean; noVScale?:boolean; pixelHinting?:boolean; noClose?:boolean; miterLimit?:number;}
export interface ShapeStyles {fills:FillStyle[]; lines:LineStyle[];}
export type ShapeRecord =
  | {kind:'end'}
  | {kind:'edge'; edge:'straight'; deltaX:number; deltaY:number}
  | {kind:'edge'; edge:'curved'; controlDeltaX:number; controlDeltaY:number; anchorDeltaX:number; anchorDeltaY:number}
  | {kind:'style'; moveTo?:{x:number;y:number}; fillStyle0?:number; fillStyle1?:number; lineStyle?:number; newStyles?:ShapeStyles};
export interface DefineShape {
  tagId:2|22|32|83; version:number; characterId:number; bounds:Rect; edgeBounds?:Rect;
  flags?:{usesFillWindingRule:boolean;usesNonScalingStrokes:boolean;usesScalingStrokes:boolean};
  styles:ShapeStyles; records:ShapeRecord[];
}

function need(r:SWFBitReader,n:number,label:string):void{if(r.remainingBytes<n)throw new Error(`${label}: truncated shape data.`);}
function readCount(r:SWFBitReader,wide:boolean):number {const n=r.readU8();return wide&&n===255?r.readU16():n;}
function writeCount(w:SWFBitWriter,n:number,wide:boolean):void{if(n<0||n>65535)throw new Error('SWF style count exceeds UI16.');if(wide&&n>=255){w.writeU8(255);w.writeU16(n);}else if(n<255)w.writeU8(n);else throw new Error('SWF style count requires an extended count field.');}
function readFillStyle(r:SWFBitReader,shapeVer:number,swfVer:number):FillStyle {
  const type=r.readU8();
  if(type===0x00)return {type:'solid',color:readRGBA(r,shapeVer>=3)};
  if(type===0x10||type===0x12||type===0x13){const matrix=readMATRIX(r);const spread=swfVer>=8?r.readUBits(2):0,interpolation=swfVer>=8?r.readUBits(2):0,count=r.readUBits(4),records:GradientRecord[]=[];for(let i=0;i<count;i++)records.push({ratio:r.readU8(),color:readRGBA(r,shapeVer>=3)});let focalPoint:number|undefined;if(type===0x13)focalPoint=r.readI16();return {type:type===0x10?'linearGradient':type===0x12?'radialGradient':'focalGradient',gradient:{matrix,spread,interpolation,records,...(focalPoint===undefined?{}:{focalPoint})}};}
  if(type>=0x40&&type<=0x43){const bitmapId=r.readU16(),matrix=readMATRIX(r);return {type:'bitmap',bitmapId,matrix,repeating:type===0x40||type===0x42,smoothed:type===0x40||type===0x41,fillType:type};}
  throw new Error(`Unknown SWF FILLSTYLE type 0x${type.toString(16)}.`);
}
function writeFillStyle(w:SWFBitWriter,v:FillStyle,shapeVer:number,swfVer:number):void {
  if(v.type==='solid'){w.writeU8(0);writeRGBA(w,v.color,shapeVer>=3);return;}
  if(v.type==='linearGradient'||v.type==='radialGradient'||v.type==='focalGradient'){
    const g=v.gradient;w.writeU8(v.type==='linearGradient'?0x10:v.type==='radialGradient'?0x12:0x13);writeMATRIX(w,g.matrix);
    if(swfVer>=8){w.writeUBits(g.spread&3,2);w.writeUBits(g.interpolation&3,2);}w.writeUBits(g.records.length,4);
    if(g.records.length>15)throw new Error('Gradient cannot contain more than 15 records.');
    for(const x of g.records){w.writeU8(x.ratio);writeRGBA(w,x.color,shapeVer>=3);}if(v.type==='focalGradient')w.writeI16(g.focalPoint??0);return;
  }
  if(v.type==='bitmap'){w.writeU8(v.fillType);w.writeU16(v.bitmapId);writeMATRIX(w,v.matrix);return;}
  throw new Error('Unsupported fill style.');
}
function readFillArray(r:SWFBitReader,shapeVer:number,swfVer:number):FillStyle[]{const n=readCount(r,shapeVer>=2);const out:FillStyle[]=[];for(let i=0;i<n;i++)out.push(readFillStyle(r,shapeVer,swfVer));return out;}
function writeFillArray(w:SWFBitWriter,a:FillStyle[],shapeVer:number,swfVer:number):void{writeCount(w,a.length,shapeVer>=2);for(const x of a)writeFillStyle(w,x,shapeVer,swfVer);}
function readLineStyle(r:SWFBitReader,shapeVer:number):LineStyle {
  const width=r.readU16();if(shapeVer<4)return {width,color:readRGBA(r,shapeVer>=3)};
  const startCap=r.readUBits(2),join=r.readUBits(2),hasFill=r.readUBits(1)!==0,noHScale=r.readUBits(1)!==0,noVScale=r.readUBits(1)!==0,pixelHinting=r.readUBits(1)!==0;
  r.readUBits(5);const noClose=r.readUBits(1)!==0,endCap=r.readUBits(2);let miterLimit:number|undefined;if(join===2)miterLimit=r.readU16()/256;
  const fill=hasFill?readFillStyle(r,shapeVer,10):undefined;const color=hasFill?undefined:readRGBA(r,true);
  return {width,startCap,join,endCap,noHScale,noVScale,pixelHinting,noClose,...(miterLimit===undefined?{}:{miterLimit}),...(fill?{fill}:{color})};
}
function writeLineStyle(w:SWFBitWriter,v:LineStyle,shapeVer:number,swfVer:number):void {
  w.writeU16(v.width);if(shapeVer<4){writeRGBA(w,v.color??{red:0,green:0,blue:0,alpha:255},shapeVer>=3);return;}
  const hasFill=!!v.fill;w.writeUBits(v.startCap??0,2);w.writeUBits(v.join??0,2);w.writeUBits(hasFill?1:0,1);w.writeUBits(v.noHScale?1:0,1);w.writeUBits(v.noVScale?1:0,1);w.writeUBits(v.pixelHinting?1:0,1);w.writeUBits(0,5);w.writeUBits(v.noClose?1:0,1);w.writeUBits(v.endCap??0,2);
  if((v.join??0)===2)w.writeU16(Math.round((v.miterLimit??1)*256));if(hasFill)writeFillStyle(w,v.fill!,shapeVer,swfVer);else writeRGBA(w,v.color??{red:0,green:0,blue:0,alpha:255},true);
}
function readLineArray(r:SWFBitReader,shapeVer:number):LineStyle[]{const n=readCount(r,shapeVer>=2);const a:LineStyle[]=[];for(let i=0;i<n;i++)a.push(readLineStyle(r,shapeVer));return a;}
function writeLineArray(w:SWFBitWriter,a:LineStyle[],shapeVer:number,swfVer:number):void{writeCount(w,a.length,shapeVer>=2);for(const x of a)writeLineStyle(w,x,shapeVer,swfVer);}
function readStyles(r:SWFBitReader,shapeVer:number,swfVer:number):ShapeStyles{return {fills:readFillArray(r,shapeVer,swfVer),lines:readLineArray(r,shapeVer)};}
function writeStyles(w:SWFBitWriter,s:ShapeStyles,shapeVer:number,swfVer:number):void{writeFillArray(w,s.fills,shapeVer,swfVer);writeLineArray(w,s.lines,shapeVer,swfVer);}
const bitsFor=(n:number):number=>n<=0?0:Math.ceil(Math.log2(n+1));
function readShapeRecords(r:SWFBitReader,shapeVer:number,swfVer:number,stylesInitiallyPresent:boolean):ShapeRecord[]{
  let fillBits=0,lineBits=0; if(stylesInitiallyPresent){fillBits=r.readUBits(4);lineBits=r.readUBits(4);}const records:ShapeRecord[]=[];let guard=0;
  while(guard++<1_000_000){const edge=r.readUBits(1);if(edge){const straight=r.readUBits(1),n=r.readUBits(4)+2;if(straight){const general=r.readUBits(1);let dx=0,dy=0;if(general){dx=r.readSBits(n);dy=r.readSBits(n);}else if(r.readUBits(1)){dy=r.readSBits(n);}else{dx=r.readSBits(n);}records.push({kind:'edge',edge:'straight',deltaX:dx,deltaY:dy});}else records.push({kind:'edge',edge:'curved',controlDeltaX:r.readSBits(n),controlDeltaY:r.readSBits(n),anchorDeltaX:r.readSBits(n),anchorDeltaY:r.readSBits(n)});continue;}
    const flags=r.readUBits(5);if(flags===0){records.push({kind:'end'});r.align();return records;}
    const v:Extract<ShapeRecord,{kind:'style'}>={kind:'style'};if(flags&0x01){const n=r.readUBits(5);v.moveTo={x:r.readSBits(n),y:r.readSBits(n)};}
    if(flags&0x02)v.fillStyle0=r.readUBits(fillBits);if(flags&0x04)v.fillStyle1=r.readUBits(fillBits);if(flags&0x08)v.lineStyle=r.readUBits(lineBits);
    if(flags&0x10){r.align();const newStyles=readStyles(r,shapeVer,swfVer);v.newStyles=newStyles;fillBits=r.readUBits(4);lineBits=r.readUBits(4);}
    records.push(v);
  }
  throw new Error('Shape record count limit exceeded or missing EndShapeRecord.');
}
function writeShapeRecords(w:SWFBitWriter,records:ShapeRecord[],shapeVer:number,swfVer:number,initialStyles?:ShapeStyles):void{
  let fillBits=initialStyles?bitsFor(initialStyles.fills.length):0,lineBits=initialStyles?bitsFor(initialStyles.lines.length):0;if(initialStyles){w.writeUBits(fillBits,4);w.writeUBits(lineBits,4);}
  for(const rec of records){if(rec.kind==='end'){w.writeUBits(0,6);w.align();return;}if(rec.kind==='edge'){
      w.writeUBits(1,1);if(rec.edge==='straight'){w.writeUBits(1,1);const {deltaX:dx,deltaY:dy}=rec,n=signedBits([dx,dy]);if(n<2||n>17)throw new Error('Straight edge delta exceeds SWF edge bit width.');w.writeUBits(n-2,4);if(dx!==0&&dy!==0){w.writeUBits(1,1);w.writeSBits(dx,n);w.writeSBits(dy,n);}else{w.writeUBits(0,1);w.writeUBits(dy!==0?1:0,1);w.writeSBits(dy!==0?dy:dx,n);}}else{const n=signedBits([rec.controlDeltaX,rec.controlDeltaY,rec.anchorDeltaX,rec.anchorDeltaY]);if(n<2||n>17)throw new Error('Curved edge delta exceeds SWF edge bit width.');w.writeUBits(0,1);w.writeUBits(n-2,4);w.writeSBits(rec.controlDeltaX,n);w.writeSBits(rec.controlDeltaY,n);w.writeSBits(rec.anchorDeltaX,n);w.writeSBits(rec.anchorDeltaY,n);}continue;
    }
    const s=rec;let flags=0;if(s.newStyles)flags|=0x10;if(s.lineStyle!==undefined)flags|=0x08;if(s.fillStyle1!==undefined)flags|=0x04;if(s.fillStyle0!==undefined)flags|=0x02;if(s.moveTo)flags|=0x01;w.writeUBits(0,1);w.writeUBits(flags,5);
    if(s.moveTo){const n=signedBits([s.moveTo.x,s.moveTo.y]);w.writeUBits(n,5);w.writeSBits(s.moveTo.x,n);w.writeSBits(s.moveTo.y,n);}if(s.fillStyle0!==undefined)w.writeUBits(s.fillStyle0,fillBits);if(s.fillStyle1!==undefined)w.writeUBits(s.fillStyle1,fillBits);if(s.lineStyle!==undefined)w.writeUBits(s.lineStyle,lineBits);
    if(s.newStyles){w.align();writeStyles(w,s.newStyles,shapeVer,swfVer);fillBits=bitsFor(s.newStyles.fills.length);lineBits=bitsFor(s.newStyles.lines.length);w.writeUBits(fillBits,4);w.writeUBits(lineBits,4);}
  }
  w.writeUBits(0,6);w.align();
}
function signedBits(values:number[]):number{let n=1;for(const v of values){if(!Number.isInteger(v))throw new Error('Shape delta must be an integer.');while(v<-(2**(n-1))||v>2**(n-1)-1)n++;}return n;}
export function decodeDefineShape(data:Uint8Array,tagId:2|22|32|83,swfVersion=10):DefineShape{
  const r=new SWFBitReader(data);const characterId=r.readU16(),shapeVer=tagId===2?1:tagId===22?2:tagId===32?3:4,bounds=readRECT(r);let edgeBounds:Rect|undefined,flags:DefineShape['flags'];
  if(shapeVer===4){edgeBounds=readRECT(r);const reserved=r.readUBits(5);if(reserved!==0)throw new Error('DefineShape4 reserved bits are non-zero.');flags={usesFillWindingRule:!!r.readUBits(1),usesNonScalingStrokes:!!r.readUBits(1),usesScalingStrokes:!!r.readUBits(1)};r.align();}
  const styles=readStyles(r,shapeVer,swfVersion),records=readShapeRecords(r,shapeVer,swfVersion,true);
  return {tagId,version:shapeVer,characterId,bounds,...(edgeBounds?{edgeBounds}:{}),...(flags?{flags}:{}),styles,records};
}
export function encodeDefineShape(shape:DefineShape,swfVersion=10):Uint8Array{
  const w=new SWFBitWriter();w.writeU16(shape.characterId);writeRECT(w,shape.bounds);if(shape.version===4){writeRECT(w,shape.edgeBounds??shape.bounds);w.writeUBits(0,5);w.writeUBits(shape.flags?.usesFillWindingRule?1:0,1);w.writeUBits(shape.flags?.usesNonScalingStrokes?1:0,1);w.writeUBits(shape.flags?.usesScalingStrokes?1:0,1);w.align();}
  writeStyles(w,shape.styles,shape.version,swfVersion);writeShapeRecords(w,shape.records,shape.version,swfVersion,shape.styles);return w.toUint8Array();
}
export const shapeCodecIds=[2,22,32,83] as const;

/** Codec helpers for glyph SHAPE records inside DefineFont/DefineFont2/3. */
export function decodeGlyphShape(data:Uint8Array,shapeVersion=3,swfVersion=10):ShapeRecord[]{
  const r=new SWFBitReader(data);const records=readShapeRecords(r,shapeVersion,swfVersion,true);
  if(r.remainingBytes>0){const tail=r.readBytes(r.remainingBytes);if(tail.some(x=>x!==0))throw new Error('Unexpected bytes after glyph SHAPE records.');}
  return records;
}
export function encodeGlyphShape(records:ShapeRecord[],shapeVersion=3,swfVersion=10):Uint8Array{
  const w=new SWFBitWriter();writeShapeRecords(w,records,shapeVersion,swfVersion,{fills:[],lines:[]});return w.toUint8Array();
}
