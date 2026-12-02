import { readU16, writeU16, concatBytes } from './binary';
export interface CSMTextSettings { textId:number; useFlashType:boolean; gridFit:number; thickness:number; sharpness:number; reserved:number; }
export function decodeCSMTextSettings(d:Uint8Array):CSMTextSettings {
 if(d.length!==7) throw new Error(`CSMTextSettings must be 7 bytes, got ${d.length}`);
 const f=d[2]; return {textId:readU16(d,0),useFlashType:!!(f&0x40),gridFit:(f>>>3)&7,thickness:(((d[3]|(d[4]<<8))<<16)>>16)/256,sharpness:(((d[5]|(d[6]<<8))<<16)>>16)/256, reserved:f&0x87};
}
export function encodeCSMTextSettings(v:CSMTextSettings):Uint8Array {
 if(v.gridFit<0||v.gridFit>7) throw new Error('GridFit must be 0..7');
 const f=(v.reserved&0x87)|(v.useFlashType?0x40:0)|((v.gridFit&7)<<3);
 const t=Math.round(v.thickness*256),s=Math.round(v.sharpness*256);
 if(t< -32768||t>32767||s< -32768||s>32767) throw new Error('CSM fixed-point value out of range');
 const put=(n:number)=>new Uint8Array([n&255,(n>>>8)&255]);
 return concatBytes(writeU16(v.textId),new Uint8Array([f]),put(t),put(s));
}
