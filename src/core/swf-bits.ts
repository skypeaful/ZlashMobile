/** Bit-level primitives and common SWF structures (MSB-first within each byte). */
export interface Rect { xMin:number; xMax:number; yMin:number; yMax:number; }
export interface Matrix { scaleX:number; scaleY:number; rotateSkew0:number; rotateSkew1:number; translateX:number; translateY:number; }
export interface ColorTransform { redMult:number; greenMult:number; blueMult:number; alphaMult:number; redAdd:number; greenAdd:number; blueAdd:number; alphaAdd:number; hasMult:boolean; hasAdd:boolean; }

export class SWFBitReader {
  private bitPos:number;
  constructor(readonly bytes:Uint8Array, byteOffset=0, readonly end=bytes.length) {
    if(byteOffset<0 || byteOffset>end || end>bytes.length) throw new RangeError('Invalid SWF bit-reader bounds.');
    this.bitPos=byteOffset*8;
  }
  readUBits(n:number):number {
    if(!Number.isInteger(n)||n<0||n>32) throw new RangeError(`Invalid UB[${n}].`);
    if(this.bitPos+n>this.end*8) throw new Error('Unexpected end of bit-packed SWF data.');
    let v=0;
    for(let i=0;i<n;i++){ const p=this.bitPos++; v=v*2+((this.bytes[p>>>3]>>>(7-(p&7)))&1); }
    return v>>>0;
  }
  readSBits(n:number):number { if(n===0)return 0; const u=this.readUBits(n); const s=2**(n-1); return u>=s?u-2**n:u; }
  align():void { this.bitPos=(this.bitPos+7)&~7; }
  readU8():number { this.align(); return this.readUBits(8); }
  readU16():number { const lo=this.readU8(),hi=this.readU8(); return lo|(hi<<8); }
  readI16():number { const n=this.readU16(); return n&0x8000?n-0x10000:n; }
  readU32():number { const a=this.readU16(),b=this.readU16(); return (a|(b<<16))>>>0; }
  readI32():number { const n=this.readU32(); return n>0x7fffffff?n-0x100000000:n; }
  readBytes(n:number):Uint8Array { this.align(); if(!Number.isInteger(n)||n<0||this.byteOffset+n>this.end)throw new Error('Truncated SWF byte sequence.'); const p=this.byteOffset; this.bitPos=(p+n)*8; return this.bytes.slice(p,p+n); }
  readCString(encoding:'latin1'|'utf-8'='latin1'):string { this.align(); const start=this.byteOffset; let end=start; while(end<this.end&&this.bytes[end]!==0)end++; if(end===this.end)throw new Error('Unterminated SWF STRING.'); const s=new TextDecoder(encoding).decode(this.bytes.subarray(start,end)); this.bitPos=(end+1)*8; return s; }
  get byteOffset():number { return this.bitPos>>>3; }
  get remainingBytes():number { return this.end-this.byteOffset; }
}

export class SWFBitWriter {
  private out:number[]=[]; private bitPos=0;
  writeUBits(value:number,n:number):void {
    if(!Number.isInteger(n)||n<0||n>32)throw new RangeError(`Invalid UB[${n}].`);
    if(n<32 && (value<0 || value>=2**n))throw new RangeError(`Value ${value} does not fit UB[${n}].`);
    if(n===32 && (!Number.isInteger(value)||value<0||value>0xffffffff))throw new RangeError('Value does not fit UB[32].');
    for(let i=n-1;i>=0;i--){ const b=(value/2**i)&1; const index=this.bitPos>>>3; if(index===this.out.length)this.out.push(0); this.out[index]|=b<<(7-(this.bitPos&7)); this.bitPos++; }
  }
  writeSBits(value:number,n:number):void {
    if(!Number.isInteger(value)||!Number.isInteger(n)||n<0||n>32)throw new RangeError('Invalid signed bit field.');
    if(n===0){if(value!==0)throw new RangeError('Non-zero value cannot fit SB[0].');return;}
    const min=-(2**(n-1)), max=2**(n-1)-1; if(value<min||value>max)throw new RangeError(`Value ${value} does not fit SB[${n}].`);
    this.writeUBits(value<0?value+2**n:value,n);
  }
  align():void { while(this.bitPos&7)this.writeUBits(0,1); }
  writeU8(v:number):void { this.align(); this.writeUBits(v&255,8); }
  writeU16(v:number):void { this.writeU8(v&255); this.writeU8((v>>>8)&255); }
  writeI16(v:number):void { this.writeU16(v); }
  writeU32(v:number):void { this.writeU16(v&0xffff); this.writeU16((v>>>16)&0xffff); }
  writeBytes(v:Uint8Array):void { this.align(); for(const b of v)this.writeUBits(b,8); }
  writeCString(s:string,encoding:'latin1'|'utf-8'='latin1'):void { if(s.includes('\0'))throw new Error('SWF STRING cannot contain NUL.'); this.writeBytes(new TextEncoder().encode(s)); this.writeU8(0); }
  toUint8Array():Uint8Array { this.align(); return new Uint8Array(this.out); }
  get byteLength():number { return Math.ceil(this.bitPos/8); }
}

function signedBits(values:number[]):number { let n=1; for(const v of values){if(!Number.isInteger(v))throw new Error('SWF twip coordinates must be integers.'); while(v<-(2**(n-1))||v>2**(n-1)-1)n++;} return n; }
export function readRECT(r:SWFBitReader):Rect { const n=r.readUBits(5); if(n>31)throw new Error('Invalid RECT bit width.'); const rect={xMin:r.readSBits(n),xMax:r.readSBits(n),yMin:r.readSBits(n),yMax:r.readSBits(n)}; r.align(); if(rect.xMin>rect.xMax||rect.yMin>rect.yMax)throw new Error('Invalid SWF RECT bounds.'); return rect; }
export function writeRECT(w:SWFBitWriter,v:Rect):void { const n=signedBits([v.xMin,v.xMax,v.yMin,v.yMax]); if(n>31)throw new Error('RECT coordinates exceed 31-bit signed fields.'); w.writeUBits(n,5); w.writeSBits(v.xMin,n);w.writeSBits(v.xMax,n);w.writeSBits(v.yMin,n);w.writeSBits(v.yMax,n);w.align(); }
export const identityMatrix=():Matrix=>({scaleX:1,scaleY:1,rotateSkew0:0,rotateSkew1:0,translateX:0,translateY:0});
function fixed16(v:number):number { return Math.round(v*65536); }
export function readMATRIX(r:SWFBitReader):Matrix {
  const m=identityMatrix();
  if(r.readUBits(1)){const n=r.readUBits(5);m.scaleX=r.readSBits(n)/65536;m.scaleY=r.readSBits(n)/65536;}
  if(r.readUBits(1)){const n=r.readUBits(5);m.rotateSkew0=r.readSBits(n)/65536;m.rotateSkew1=r.readSBits(n)/65536;}
  const n=r.readUBits(5);m.translateX=r.readSBits(n);m.translateY=r.readSBits(n);r.align();return m;
}
export function writeMATRIX(w:SWFBitWriter,m:Matrix):void {
  const sx=fixed16(m.scaleX),sy=fixed16(m.scaleY);const hasScale=sx!==65536||sy!==65536;w.writeUBits(hasScale?1:0,1);
  if(hasScale){const n=signedBits([sx,sy]);w.writeUBits(n,5);w.writeSBits(sx,n);w.writeSBits(sy,n);}
  const r0=fixed16(m.rotateSkew0),r1=fixed16(m.rotateSkew1),hasRotate=r0!==0||r1!==0;w.writeUBits(hasRotate?1:0,1);
  if(hasRotate){const n=signedBits([r0,r1]);w.writeUBits(n,5);w.writeSBits(r0,n);w.writeSBits(r1,n);}
  const n=signedBits([m.translateX,m.translateY]);w.writeUBits(n,5);w.writeSBits(m.translateX,n);w.writeSBits(m.translateY,n);w.align();
}
export function readCXFORM(r:SWFBitReader,withAlpha:boolean):ColorTransform {
  const hasAdd=!!r.readUBits(1),hasMult=!!r.readUBits(1),n=r.readUBits(4),channels=withAlpha?4:3;
  const mult=[1,1,1,1],add=[0,0,0,0];if(hasMult)for(let i=0;i<channels;i++)mult[i]=r.readSBits(n)/256;if(hasAdd)for(let i=0;i<channels;i++)add[i]=r.readSBits(n);
  r.align();return {redMult:mult[0],greenMult:mult[1],blueMult:mult[2],alphaMult:mult[3],redAdd:add[0],greenAdd:add[1],blueAdd:add[2],alphaAdd:add[3],hasMult,hasAdd};
}
export function writeCXFORM(w:SWFBitWriter,v:ColorTransform,withAlpha:boolean):void {
  const channels=withAlpha?4:3,m=[v.redMult,v.greenMult,v.blueMult,v.alphaMult].slice(0,channels).map(x=>Math.round(x*256)),a=[v.redAdd,v.greenAdd,v.blueAdd,v.alphaAdd].slice(0,channels);
  const hasMult=m.some((x,i)=>x!==(i===3?256:256)),hasAdd=a.some(x=>x!==0);let n=hasMult?signedBits(m):1;if(hasAdd)n=Math.max(n,signedBits(a));
  w.writeUBits(hasAdd?1:0,1);w.writeUBits(hasMult?1:0,1);w.writeUBits(n,4);if(hasMult)for(const x of m)w.writeSBits(x,n);if(hasAdd)for(const x of a)w.writeSBits(x,n);w.align();
}
export function readRGBA(r:SWFBitReader,alpha=true):{red:number;green:number;blue:number;alpha:number}{const red=r.readU8(),green=r.readU8(),blue=r.readU8();return {red,green,blue,alpha:alpha?r.readU8():255};}
export function writeRGBA(w:SWFBitWriter,c:{red:number;green:number;blue:number;alpha?:number},alpha=true):void {w.writeU8(c.red);w.writeU8(c.green);w.writeU8(c.blue);if(alpha)w.writeU8(c.alpha??255);}
