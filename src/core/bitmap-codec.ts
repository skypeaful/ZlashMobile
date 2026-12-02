import { unzlibSync, zlibSync } from 'fflate';

export interface DecodedSWFBitmap {
  characterId: number;
  width: number;
  height: number;
  mime: 'image/png' | 'image/jpeg' | 'image/gif';
  bytes: Uint8Array;
  dataUrl: string;
  /** Separate 8-bit alpha mask for JPEG3/JPEG4 if browser rasterization is unavailable. */
  alphaMaskDataUrl?: string;
  deblockParam?: number;
}
export interface BitmapDecodeOptions {
  jpegTables?: Uint8Array;
  maxPixels?: number;
  /** Optional JPEG decoder; returns tightly-packed, straight-alpha RGBA pixels. */
  decodeJPEG?: (jpeg: Uint8Array, width?: number, height?: number) => Promise<{width:number;height:number;rgba:Uint8Array}>;
}

class Reader {
  p=0;
  constructor(readonly bytes:Uint8Array){}
  need(n:number){if(!Number.isInteger(n)||n<0||this.p+n>this.bytes.length)throw new Error(`SWF bitmap truncated at ${this.p} (need ${n}).`);}
  u8(){this.need(1);return this.bytes[this.p++];}
  u16(){const a=this.u8();return a|(this.u8()<<8);}
  u32(){const a=this.u16();return (a|(this.u16()<<16))>>>0;}
  take(n:number){this.need(n);const b=this.bytes.slice(this.p,this.p+n);this.p+=n;return b;}
  rest(){return this.take(this.bytes.length-this.p);}
}
const concat=(...parts:Uint8Array[])=>{const n=parts.reduce((s,p)=>s+p.length,0),out=new Uint8Array(n);let o=0;for(const p of parts){out.set(p,o);o+=p.length;}return out;};
const be32=(n:number)=>new Uint8Array([(n>>>24)&255,(n>>>16)&255,(n>>>8)&255,n&255]);
function crc32(bytes:Uint8Array):number {let crc=0xffffffff;for(const b of bytes){crc^=b;for(let k=0;k<8;k++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}return (crc^0xffffffff)>>>0;}
function pngChunk(type:string,data:Uint8Array):Uint8Array {const t=new TextEncoder().encode(type);return concat(be32(data.length),t,data,be32(crc32(concat(t,data))));}
function base64(bytes:Uint8Array):string {
  const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';let out='';
  for(let i=0;i<bytes.length;i+=3){const a=bytes[i],hasB=i+1<bytes.length,hasC=i+2<bytes.length,b=hasB?bytes[i+1]:0,c=hasC?bytes[i+2]:0,n=(a<<16)|(b<<8)|c;out+=alphabet[(n>>>18)&63]+alphabet[(n>>>12)&63]+(hasB?alphabet[(n>>>6)&63]:'=')+(hasC?alphabet[n&63]:'=');}
  return out;
}
export function bytesToDataUrl(bytes:Uint8Array,mime:string):string{return `data:${mime};base64,${base64(bytes)}`;}
function rgbaToPNG(width:number,height:number,rgba:Uint8Array):Uint8Array {
  if(rgba.length!==width*height*4)throw new Error('RGBA buffer length does not match bitmap dimensions.');
  const stride=width*4,raw=new Uint8Array(height*(stride+1));for(let y=0;y<height;y++){raw.set(rgba.subarray(y*stride,(y+1)*stride),y*(stride+1)+1);}
  const header=concat(be32(width),be32(height),new Uint8Array([8,6,0,0,0]));
  return concat(new Uint8Array([137,80,78,71,13,10,26,10]),pngChunk('IHDR',header),pngChunk('IDAT',zlibSync(raw)),pngChunk('IEND',new Uint8Array()));
}
function validateDimensions(width:number,height:number,maxPixels:number):void {
  if(!width||!height||width>32768||height>32768||width*height>maxPixels)throw new Error(`Unsafe SWF bitmap dimensions ${width}x${height}.`);
}
function fiveToEight(n:number):number{return (n<<3)|(n>>>2);}
function decodeLossless(tagId:20|36,c:Reader,maxPixels:number):{width:number;height:number;rgba:Uint8Array} {
  const format=c.u8(),width=c.u16(),height=c.u16();validateDimensions(width,height,maxPixels);const alpha=tagId===36;
  const paletteCount=format===3?c.u8()+1:0,compressed=c.rest(),decoded=unzlibSync(compressed);
  const rgba=new Uint8Array(width*height*4),row4=(n:number)=>(n+3)&~3;
  if(format===3){
    const bytesPerColor=alpha?4:3,paletteBytes=paletteCount*bytesPerColor,pixelStride=row4(width);
    const expected=paletteBytes+pixelStride*height;if(decoded.length!==expected)throw new Error(`Lossless colormap has ${decoded.length} bytes; expected ${expected}.`);
    const palette: number[][]=[];let p=0;for(let i=0;i<paletteCount;i++){const a=alpha?decoded[p++]:255;let r=decoded[p++],g=decoded[p++],b=decoded[p++];if(alpha&&a){r=Math.min(255,Math.round(r*255/a));g=Math.min(255,Math.round(g*255/a));b=Math.min(255,Math.round(b*255/a));}else if(alpha&&!a){r=0;g=0;b=0;}palette.push([r,g,b,a]);}
    for(let y=0;y<height;y++)for(let x=0;x<width;x++){const idx=decoded[paletteBytes+y*pixelStride+x],color=palette[idx];if(!color)throw new Error(`Bitmap palette index ${idx} is outside the color table.`);rgba.set(color,(y*width+x)*4);}
  } else if(format===4&&!alpha){
    const stride=row4(width*2);if(decoded.length!==stride*height)throw new Error('Lossless RGB15 payload length is invalid.');
    for(let y=0;y<height;y++)for(let x=0;x<width;x++){const p=y*stride+x*2,v=decoded[p]|(decoded[p+1]<<8),o=(y*width+x)*4;rgba[o]=fiveToEight((v>>>10)&31);rgba[o+1]=fiveToEight((v>>>5)&31);rgba[o+2]=fiveToEight(v&31);rgba[o+3]=255;}
  } else if(format===5){
    const stride=row4(width*4);if(decoded.length!==stride*height)throw new Error('Lossless RGB32 payload length is invalid.');
    for(let y=0;y<height;y++)for(let x=0;x<width;x++){const p=y*stride+x*4,o=(y*width+x)*4,a=decoded[p],r=decoded[p+1],g=decoded[p+2],b=decoded[p+3];rgba[o]=alpha&&a?Math.min(255,Math.round(r*255/a)):r;rgba[o+1]=alpha&&a?Math.min(255,Math.round(g*255/a)):g;rgba[o+2]=alpha&&a?Math.min(255,Math.round(b*255/a)):b;rgba[o+3]=alpha?a:255;}
  } else throw new Error(`Unsupported DefineBitsLossless${alpha?'2':''} BitmapFormat ${format}.`);
  return {width,height,rgba};
}
function mergeJPEGTables(tables:Uint8Array|undefined,image:Uint8Array):Uint8Array {
  let i=image;
  // Remove the obsolete EOI+SOI pair some legacy DefineBits encoders put at the front.
  if(i.length>=4&&i[0]===0xff&&i[1]===0xd9&&i[2]===0xff&&i[3]===0xd8)i=i.subarray(2);
  if(!tables||!tables.length)return i;
  let t=tables;
  if(t.length>=2&&t[0]===0xff&&t[1]===0xd8)t=t.subarray(2);
  if(t.length>=2&&t[t.length-2]===0xff&&t[t.length-1]===0xd9)t=t.subarray(0,t.length-2);
  if(i.length>=2&&i[0]===0xff&&i[1]===0xd8)i=i.subarray(2);
  return concat(new Uint8Array([0xff,0xd8]),t,i);
}
function jpegDimensions(data:Uint8Array):{width:number;height:number}|undefined {
  if(data.length<4||data[0]!==0xff||data[1]!==0xd8)return undefined;
  let p=2;while(p+4<=data.length){while(p<data.length&&data[p]!==0xff)p++;while(p<data.length&&data[p]===0xff)p++;if(p>=data.length)break;const marker=data[p++];if(marker===0xd9||marker===0xda)break;if(marker===0x01||(marker>=0xd0&&marker<=0xd7))continue;if(p+2>data.length)break;const length=(data[p]<<8)|data[p+1];if(length<2||p+length>data.length)break;if([0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf].includes(marker)&&length>=7){return {height:(data[p+3]<<8)|data[p+4],width:(data[p+5]<<8)|data[p+6]};}p+=length;}
  return undefined;
}

type EmbeddedImage = { mime:'image/jpeg'|'image/png'|'image/gif'; width?:number; height?:number; bytes:Uint8Array };
function embeddedImage(data:Uint8Array):EmbeddedImage {
  // Some pre-SWF8 encoders emitted an erroneous EOI before the JPEG SOI marker.
  if(data.length>=4&&data[0]===0xff&&data[1]===0xd9&&data[2]===0xff&&data[3]===0xd8)data=data.subarray(2);
  if(data.length>=24&&data[0]===0x89&&data[1]===0x50&&data[2]===0x4e&&data[3]===0x47&&data[4]===0x0d&&data[5]===0x0a&&data[6]===0x1a&&data[7]===0x0a){
    const width=((data[16]*0x1000000)+(data[17]<<16)+(data[18]<<8)+data[19])>>>0;
    const height=((data[20]*0x1000000)+(data[21]<<16)+(data[22]<<8)+data[23])>>>0;
    return {mime:'image/png',width,height,bytes:data};
  }
  if(data.length>=10&&data[0]===0x47&&data[1]===0x49&&data[2]===0x46&&data[3]===0x38&&data[4]===0x39&&data[5]===0x61){
    const width=data[6]|(data[7]<<8),height=data[8]|(data[9]<<8);
    return {mime:'image/gif',width,height,bytes:data};
  }
  if(data.length>=2&&data[0]===0xff&&data[1]===0xd8){const d=jpegDimensions(data);return {mime:'image/jpeg',...(d??{}),bytes:data};}
  throw new Error('Unsupported SWF embedded bitmap image. Expected JPEG, PNG, or GIF89a.');
}
function decodeAlphaMask(compressed:Uint8Array,width:number,height:number):Uint8Array {
  const a=unzlibSync(compressed);if(a.length!==width*height)throw new Error(`JPEG alpha plane has ${a.length} bytes; expected ${width*height}.`);return a;
}
function alphaMaskPNG(width:number,height:number,alpha:Uint8Array):Uint8Array {const rgba=new Uint8Array(width*height*4);for(let i=0;i<alpha.length;i++){const p=i*4;rgba[p]=255;rgba[p+1]=255;rgba[p+2]=255;rgba[p+3]=alpha[i];}return rgbaToPNG(width,height,rgba);}

/** Browser/WebView JPEG decoder. Call only in a browser context with Canvas support. */
export async function decodeJPEGInBrowser(jpeg:Uint8Array):Promise<{width:number;height:number;rgba:Uint8Array}> {
  if(typeof createImageBitmap!=='function'||typeof Blob==='undefined')throw new Error('This runtime does not expose createImageBitmap; supply BitmapDecodeOptions.decodeJPEG.');
  const copy=new Uint8Array(jpeg.length);copy.set(jpeg);
  const bitmap=await createImageBitmap(new Blob([copy],{type:'image/jpeg'}));
  try {
    let canvas:OffscreenCanvas|HTMLCanvasElement;
    if(typeof OffscreenCanvas!=='undefined')canvas=new OffscreenCanvas(bitmap.width,bitmap.height);
    else if(typeof document!=='undefined'){canvas=document.createElement('canvas');canvas.width=bitmap.width;canvas.height=bitmap.height;}
    else throw new Error('No Canvas implementation is available to rasterize JPEG.');
    const ctx=canvas.getContext('2d');if(!ctx)throw new Error('Could not create a 2D Canvas context.');
    ctx.drawImage(bitmap,0,0);
    const image=ctx.getImageData(0,0,bitmap.width,bitmap.height);
    return {width:bitmap.width,height:bitmap.height,rgba:new Uint8Array(image.data)};
  } finally {bitmap.close();}
}
function mergeAlpha(rgba:Uint8Array,alpha:Uint8Array):Uint8Array {
  if(rgba.length!==alpha.length*4)throw new Error('Decoded JPEG RGBA length does not match the SWF alpha plane.');
  const out=rgba.slice();for(let i=0;i<alpha.length;i++)out[i*4+3]=alpha[i];return out;
}

/** Decode SWF bitmap definition payloads. JPEG tags may use an injected native/browser decoder. */
export async function decodeSWFBitmap(tagId:6|20|21|35|36|90,data:Uint8Array,options:BitmapDecodeOptions={}):Promise<DecodedSWFBitmap> {
  const c=new Reader(data),characterId=c.u16(),maxPixels=options.maxPixels??64*1024*1024;
  if(tagId===20||tagId===36){const img=decodeLossless(tagId,c,maxPixels),png=rgbaToPNG(img.width,img.height,img.rgba);return {characterId,width:img.width,height:img.height,mime:'image/png',bytes:png,dataUrl:bytesToDataUrl(png,'image/png')};}
  let deblockParam:number|undefined,imageData:Uint8Array,alphaCompressed:Uint8Array|undefined;
  if(tagId===6){imageData=mergeJPEGTables(options.jpegTables,c.rest());}
  else if(tagId===21){imageData=c.rest();}
  else {
    const alphaOffset=c.u32();if(tagId===90)deblockParam=c.u16()/256;
    if(alphaOffset>c.bytes.length-c.p)throw new Error('JPEG alpha offset exceeds bitmap payload.');
    imageData=c.take(alphaOffset);alphaCompressed=c.rest();
  }
  // JPEG2/3/4 embed one of JPEG, PNG or non-animated GIF89a. PNG/GIF already carry
  // their own alpha; Adobe's separate BitmapAlphaData is only defined for JPEG.
  const image=embeddedImage(imageData);
  if(image.mime==='image/jpeg'&&options.jpegTables&&tagId!==6)image.bytes=mergeJPEGTables(options.jpegTables,image.bytes);
  let width=image.width,height=image.height;
  if(image.mime==='image/jpeg'&&options.decodeJPEG){
    const decoded=await options.decodeJPEG(image.bytes,width,height);width=decoded.width;height=decoded.height;
    validateDimensions(width,height,maxPixels);
    if(decoded.rgba.length!==width*height*4)throw new Error('JPEG decoder returned an invalid RGBA buffer length.');
    const rgba=alphaCompressed?mergeAlpha(decoded.rgba,decodeAlphaMask(alphaCompressed,width,height)):decoded.rgba;
    const png=rgbaToPNG(width,height,rgba);
    return {characterId,width,height,mime:'image/png',bytes:png,dataUrl:bytesToDataUrl(png,'image/png'),...(deblockParam===undefined?{}:{deblockParam})};
  }
  if(width!==undefined&&height!==undefined)validateDimensions(width,height,maxPixels);
  if(image.mime==='image/jpeg'&&alphaCompressed){
    if(!width||!height)throw new Error('Could not read JPEG frame dimensions for alpha bitmap.');
    const mask=alphaMaskPNG(width,height,decodeAlphaMask(alphaCompressed,width,height));
    return {characterId,width,height,mime:image.mime,bytes:image.bytes,dataUrl:bytesToDataUrl(image.bytes,image.mime),alphaMaskDataUrl:bytesToDataUrl(mask,'image/png'),...(deblockParam===undefined?{}:{deblockParam})};
  }
  return {characterId,width:width??0,height:height??0,mime:image.mime,bytes:image.bytes,dataUrl:bytesToDataUrl(image.bytes,image.mime),...(deblockParam===undefined?{}:{deblockParam})};
}

/** Decode raw JPEG table data (tag 8) so the caller can pass it to DefineBits. */
export function readJPEGTables(data:Uint8Array):Uint8Array{return data.slice();}
