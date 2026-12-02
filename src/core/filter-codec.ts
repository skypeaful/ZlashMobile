import { SWFBitReader, SWFBitWriter } from './swf-bits';

export type FilterParameters = Record<string, number|boolean|number[]>;
export interface FilterRecord { id:number; name:string; parameters:FilterParameters; raw:Uint8Array; }
const NAMES=['DropShadow','Blur','Glow','Bevel','GradientGlow','Convolution','ColorMatrix','GradientBevel'];
function readFloat(r:SWFBitReader):number { const b=r.readBytes(4);return new DataView(b.buffer,b.byteOffset,4).getFloat32(0,true); }
function writeFloat(w:SWFBitWriter,v:number):void { if(!Number.isFinite(v))throw new Error('Filter FLOAT values must be finite.');const b=new ArrayBuffer(4),d=new DataView(b);d.setFloat32(0,v,true);if(!Number.isFinite(d.getFloat32(0,true)))throw new Error('Filter FLOAT value overflows IEEE-754 single precision.');w.writeBytes(new Uint8Array(b)); }
function readColor(r:SWFBitReader):number[] { return [r.readU8(),r.readU8(),r.readU8(),r.readU8()]; }
function writeColor(w:SWFBitWriter,c:number[]|undefined,label:string):void { if(!c||c.length!==4)throw new Error(`${label} must be RGBA[4].`);for(const x of c)byteRange(x,label);for(const x of c)w.writeU8(x); }
function byteRange(x:number,label:string):void { if(!Number.isInteger(x)||x<0||x>255)throw new Error(`${label} values must be byte integers.`); }
function fixed16(r:SWFBitReader):number{return r.readI32()/65536;}
function putFixed16(w:SWFBitWriter,v:number):void{if(!Number.isFinite(v)||v< -32768||v>32767.99998474121)throw new Error('FIXED values must fit signed 16.16.');w.writeU32(Math.round(v*65536)>>>0);}
function fixed8(r:SWFBitReader):number{return r.readI16()/256;}
function putFixed8(w:SWFBitWriter,v:number):void{if(!Number.isFinite(v)||v< -128||v>127.99609375)throw new Error('FIXED8 values must fit signed 8.8.');w.writeU16(Math.round(v*256)&0xffff);}
function bitFlag(p:FilterParameters,key:string):boolean{return p[key]===true;}
function numberParam(p:FilterParameters,key:string,def=0):number{const v=p[key];if(typeof v!=='number'||!Number.isFinite(v))return def;return v;}
function arrayParam(p:FilterParameters,key:string):number[]{const v=p[key];if(!Array.isArray(v)||!v.every(Number.isFinite))throw new Error(`Filter parameter ${key} must be a numeric array.`);return v;}
function readShadowFlags(r:SWFBitReader,p:FilterParameters,bevel=false):void{const f=r.readU8();p.innerShadow=!!(f&0x80);p.knockout=!!(f&0x40);p.compositeSource=!!(f&0x20);if(bevel)p.onTop=!!(f&0x10);p.passes=f&(bevel?0x0f:0x1f);}
function writeShadowFlags(w:SWFBitWriter,p:FilterParameters,bevel=false):void{const passes=numberParam(p,'passes');if(!Number.isInteger(passes)||passes<0||passes>(bevel?15:31))throw new Error('Filter passes is outside valid range.');w.writeU8((bitFlag(p,'innerShadow')?0x80:0)|(bitFlag(p,'knockout')?0x40:0)|(bitFlag(p,'compositeSource')?0x20:0)|(bevel&&bitFlag(p,'onTop')?0x10:0)|passes);}
function readGlowFlags(r:SWFBitReader,p:FilterParameters):void{const f=r.readU8();p.innerGlow=!!(f&0x80);p.knockout=!!(f&0x40);p.compositeSource=!!(f&0x20);p.passes=f&0x1f;}
function writeGlowFlags(w:SWFBitWriter,p:FilterParameters):void{const passes=numberParam(p,'passes');if(!Number.isInteger(passes)||passes<0||passes>31)throw new Error('Glow passes must fit 5 bits.');w.writeU8((bitFlag(p,'innerGlow')?0x80:0)|(bitFlag(p,'knockout')?0x40:0)|(bitFlag(p,'compositeSource')?0x20:0)|passes);}
function readBlurStrength(r:SWFBitReader,p:FilterParameters):void{p.blurX=fixed16(r);p.blurY=fixed16(r);p.strength=fixed8(r);}
function writeBlurStrength(w:SWFBitWriter,p:FilterParameters):void{putFixed16(w,numberParam(p,'blurX'));putFixed16(w,numberParam(p,'blurY'));putFixed8(w,numberParam(p,'strength'));}
function readCommonShadow(r:SWFBitReader,p:FilterParameters):void{p.blurX=fixed16(r);p.blurY=fixed16(r);p.angle=fixed16(r);p.distance=fixed16(r);p.strength=fixed8(r);}
function writeCommonShadow(w:SWFBitWriter,p:FilterParameters):void{putFixed16(w,numberParam(p,'blurX'));putFixed16(w,numberParam(p,'blurY'));putFixed16(w,numberParam(p,'angle'));putFixed16(w,numberParam(p,'distance'));putFixed8(w,numberParam(p,'strength'));}

export function decodeFilterList(data:Uint8Array):FilterRecord[] {
  const r=new SWFBitReader(data),count=r.readU8(),out:FilterRecord[]=[];
  for(let i=0;i<count;i++){
    const start=r.byteOffset,id=r.readU8(),p:FilterParameters={};
    switch(id){
      case 0: p.color=readColor(r);readCommonShadow(r,p);readShadowFlags(r,p);break;
      case 2: p.color=readColor(r);readBlurStrength(r,p);readGlowFlags(r,p);break;
      case 1: p.blurX=fixed16(r);p.blurY=fixed16(r);{const f=r.readU8();p.passes=f>>>3;p.reserved=f&7;}break;
      case 3: p.shadowColor=readColor(r);p.highlightColor=readColor(r);readCommonShadow(r,p);readShadowFlags(r,p,true);break;
      case 4: case 7:{
        const n=r.readU8();p.colors=Array.from({length:n*4},()=>0);for(let j=0;j<n;j++){const c=readColor(r);(p.colors as number[]).splice(j*4,4,...c);}p.ratios=Array.from({length:n},()=>r.readU8());
        readCommonShadow(r,p);readShadowFlags(r,p,true);break;
      }
      case 5:{
        const mx=r.readU8(),my=r.readU8();if(mx<1||my<1||mx*my>4096)throw new Error('Convolution matrix dimensions are invalid or exceed safety limit.');
        p.matrixX=mx;p.matrixY=my;p.divisor=readFloat(r);p.bias=readFloat(r);p.matrix=Array.from({length:mx*my},()=>readFloat(r));p.defaultColor=readColor(r);const f=r.readU8();p.reserved=f>>>2;p.clamp=!!(f&2);p.preserveAlpha=!!(f&1);break;
      }
      case 6:p.matrix=Array.from({length:20},()=>readFloat(r));break;
      default: throw new Error(`Unknown FILTER id ${id}; its variable payload length cannot be inferred safely.`);
    }
    out.push({id,name:NAMES[id]??`Filter${id}`,parameters:p,raw:data.slice(start,r.byteOffset)});
  }
  if(r.remainingBytes!==0)throw new Error('Trailing bytes after FILTERLIST.');
  return out;
}
function encodeFilter(f:FilterRecord):Uint8Array {
  const w=new SWFBitWriter(),p=f.parameters;w.writeU8(f.id);
  switch(f.id){
    case 0: writeColor(w,p.color as number[]|undefined,'color');writeCommonShadow(w,p);writeShadowFlags(w,p);break;
    case 2: writeColor(w,p.color as number[]|undefined,'color');writeBlurStrength(w,p);writeGlowFlags(w,p);break;
    case 1:{putFixed16(w,numberParam(p,'blurX'));putFixed16(w,numberParam(p,'blurY'));const passes=numberParam(p,'passes'),reserved=numberParam(p,'reserved');if(!Number.isInteger(passes)||passes<0||passes>31||!Number.isInteger(reserved)||reserved<0||reserved>7)throw new Error('Blur passes/reserved fields are invalid.');w.writeU8((passes<<3)|reserved);break;}
    case 3:writeColor(w,p.shadowColor as number[]|undefined,'shadowColor');writeColor(w,p.highlightColor as number[]|undefined,'highlightColor');writeCommonShadow(w,p);writeShadowFlags(w,p,true);break;
    case 4: case 7:{
      const colors=arrayParam(p,'colors'),ratios=arrayParam(p,'ratios');if(colors.length%4!==0||colors.length/4!==ratios.length||ratios.length>255)throw new Error('Gradient filter needs matching RGBA colors and ratio entries.');
      w.writeU8(ratios.length);for(let i=0;i<ratios.length;i++)writeColor(w,colors.slice(i*4,i*4+4),'gradient color');for(const ratio of ratios){byteRange(ratio,'gradient ratio');w.writeU8(ratio);}writeCommonShadow(w,p);writeShadowFlags(w,p,true);break;
    }
    case 5:{
      const mx=numberParam(p,'matrixX'),my=numberParam(p,'matrixY'),matrix=arrayParam(p,'matrix');if(!Number.isInteger(mx)||!Number.isInteger(my)||mx<1||my<1||mx>255||my>255||mx*my!==matrix.length||matrix.length>4096)throw new Error('Convolution matrix dimensions do not match the matrix array.');
      w.writeU8(mx);w.writeU8(my);writeFloat(w,numberParam(p,'divisor',1));writeFloat(w,numberParam(p,'bias'));for(const x of matrix)writeFloat(w,x);writeColor(w,p.defaultColor as number[]|undefined,'defaultColor');const reserved=numberParam(p,'reserved');if(!Number.isInteger(reserved)||reserved<0||reserved>63)throw new Error('Convolution reserved bits must fit 6 bits.');w.writeU8((reserved<<2)|(bitFlag(p,'clamp')?2:0)|(bitFlag(p,'preserveAlpha')?1:0));break;
    }
    case 6:{const a=arrayParam(p,'matrix');if(a.length!==20)throw new Error('ColorMatrix filter requires exactly 20 FLOAT values.');for(const x of a)writeFloat(w,x);break;}
    default:throw new Error(`Unsupported SWF filter id ${f.id}.`);
  }
  return w.toUint8Array();
}
export function encodeFilterList(filters:FilterRecord[]):Uint8Array {
  if(filters.length>255)throw new Error('FILTERLIST cannot contain more than 255 filters.');
  const w=new SWFBitWriter();w.writeU8(filters.length);for(const f of filters)w.writeBytes(encodeFilter(f));return w.toUint8Array();
}
/** Returns a copy with one parameter changed; raw bytes remain available for diffing/auditing. */
export function updateFilterParameter(filter:FilterRecord,key:string,value:number|boolean|number[]):FilterRecord {
  if(!(key in filter.parameters))throw new Error(`Filter ${filter.name} has no parameter named ${key}.`);
  return {...filter,parameters:{...filter.parameters,[key]:Array.isArray(value)?value.slice():value}};
}
