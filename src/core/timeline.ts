import { SWFBitReader, SWFBitWriter, readMATRIX, readCXFORM, writeMATRIX, writeCXFORM } from './swf-bits';
import type { Matrix, ColorTransform } from './swf-bits';
import type { SWFTag } from './binary';
import { decodeFilterList, encodeFilterList } from './filter-codec';
import type { FilterRecord } from './filter-codec';

export interface ClipActionRecord { eventFlags:number; keyCode?:number; actions:Uint8Array; }
export interface ClipActions { reserved:number; allEventFlags:number; records:ClipActionRecord[]; raw:Uint8Array; }
export interface PlaceObject {
  tagId:4|26|70; depth:number; move?:boolean; characterId?:number; className?:string;
  matrix?:Matrix; colorTransform?:ColorTransform; ratio?:number; name?:string; clipDepth?:number;
  blendMode?:number; bitmapCache?:number; visible?:boolean; opaqueBackground?:{red:number;green:number;blue:number;alpha:number};
  filters?:FilterRecord[]; filtersRaw?:Uint8Array; clipActions?:ClipActions; flags1?:number; flags2?:number; raw:Uint8Array;
}
export type TimelineOperation =
  | {kind:'place'; place:PlaceObject}
  | {kind:'remove'; depth:number; characterId?:number}
  | {kind:'label'; name:string; namedAnchor?:boolean}
  | {kind:'action'; tagId:number; data:Uint8Array}
  | {kind:'other'; tagId:number; data:Uint8Array};
export interface TimelineFrame { index:number; label?:string; operations:TimelineOperation[]; displayList:Map<number,{characterId?:number;name?:string;place:PlaceObject}>; }
export interface Timeline { spriteId?:number; declaredFrameCount?:number; frames:TimelineFrame[]; trailingTags:SWFTag[]; warnings:string[]; }

class R {
  p=0; constructor(readonly d:Uint8Array){}
  need(n:number){if(this.p+n>this.d.length)throw new Error('Truncated PlaceObject/ClipActions data.');}
  u8(){this.need(1);return this.d[this.p++];}u16(){this.need(2);const v=this.d[this.p]|this.d[this.p+1]<<8;this.p+=2;return v;}u32(){this.need(4);const v=(this.d[this.p]|this.d[this.p+1]<<8|this.d[this.p+2]<<16|this.d[this.p+3]<<24)>>>0;this.p+=4;return v;}
  bytes(n:number){this.need(n);const v=this.d.slice(this.p,this.p+n);this.p+=n;return v;} cstr(){let e=this.p;while(e<this.d.length&&this.d[e]!==0)e++;if(e===this.d.length)throw new Error('Unterminated PlaceObject STRING.');const s=new TextDecoder('latin1').decode(this.d.subarray(this.p,e));this.p=e+1;return s;}
  get remaining(){return this.d.length-this.p;}
}
function skipFilterList(r:R):number[]{const n=r.u8(),types:number[]=[];for(let i=0;i<n;i++){const type=r.u8();types.push(type);switch(type){
  case 0: // DropShadow
    r.bytes(4+4*4+2+1); break;
  case 1: // Blur
    r.bytes(4+4+1); break;
  case 2: // Glow (RGBA + BlurX + BlurY + Strength + Flags)
    r.bytes(4+4+4+2+1); break;
  case 3: // Bevel
    r.bytes(8+4*4+2+1); break;
  case 4: case 7: { // GradientGlow / GradientBevel
    const colors=r.u8();r.bytes(colors*4);r.bytes(colors);r.bytes(4*4+2+1);break;
  }
  case 5: { // Convolution
    const x=r.u8(),y=r.u8();r.bytes(8+x*y*4+4+1);break;
  }
  case 6: r.bytes(20*4);break; // ColorMatrix
  default: throw new Error(`Unknown SWF FILTER type ${type}; cannot locate following ClipActions safely.`);
  }}return types;}
export function decodeClipActions(data:Uint8Array,swfVersion:number):ClipActions {
  const r=new R(data);const reserved=r.u16(),wide=swfVersion>=6,allEventFlags=wide?r.u32():r.u16(),records:ClipActionRecord[]=[];
  const eventBytes=wide?4:2;let sawEnd=false;
  while(r.remaining>=eventBytes){const eventFlags=wide?r.u32():r.u16();if(eventFlags===0){sawEnd=true;break;}const size=r.u32();if(size>r.remaining)throw new Error('ClipActionRecord exceeds ClipActions block.');const record=r.bytes(size);let keyCode:number|undefined;let actions=record;
    if(eventFlags&0x00020000){if(record.length<1)throw new Error('KeyPress ClipAction lacks KeyCode.');keyCode=record[0];actions=record.slice(1);}records.push({eventFlags,...(keyCode===undefined?{}:{keyCode}),actions});
  }
  if(!sawEnd||r.remaining!==0)throw new Error('ClipActions is missing its end flag or contains trailing bytes.');
  return {reserved,allEventFlags,records,raw:data.slice()};
}
export function encodeClipActions(v:ClipActions,swfVersion:number):Uint8Array {
  const parts:Uint8Array[]=[];const u16=(n:number)=>new Uint8Array([n&255,(n>>>8)&255]);const u32=(n:number)=>new Uint8Array([n&255,(n>>>8)&255,(n>>>16)&255,(n>>>24)&255]);const wide=swfVersion>=6;
  parts.push(u16(v.reserved),wide?u32(v.allEventFlags):u16(v.allEventFlags));for(const rec of v.records){const body=rec.keyCode===undefined?rec.actions:new Uint8Array([rec.keyCode,...rec.actions]);parts.push(wide?u32(rec.eventFlags):u16(rec.eventFlags),u32(body.length),body);}parts.push(wide?u32(0):u16(0));return join(parts);
}
function join(parts:Uint8Array[]):Uint8Array{const n=parts.reduce((s,p)=>s+p.length,0),out=new Uint8Array(n);let at=0;for(const p of parts){out.set(p,at);at+=p.length;}return out;}
export function decodePlaceObject(tagId:4|26|70,data:Uint8Array,swfVersion:number):PlaceObject {
  if(tagId===4){const r=new R(data),characterId=r.u16(),depth=r.u16(),br=new SWFBitReader(data,r.p),matrix=readMATRIX(br);r.p=br.byteOffset;let colorTransform:ColorTransform|undefined;if(r.remaining){const cr=new SWFBitReader(data,r.p);colorTransform=readCXFORM(cr,false);r.p=cr.byteOffset;}return {tagId,characterId,depth,matrix,...(colorTransform?{colorTransform}:{}),raw:data.slice()};}
  const r=new R(data),flags1=r.u8(),flags2=tagId===70?r.u8():0,depth=r.u16();const has=(b:number,m:number)=>!!(b&m);
  const hasClipActions=has(flags1,1),hasClipDepth=has(flags1,2),hasName=has(flags1,4),hasRatio=has(flags1,8),hasCx=has(flags1,16),hasMatrix=has(flags1,32),hasCharacter=has(flags1,64),move=has(flags1,128);
  const hasImage=has(flags2,1),hasClass=has(flags2,2),hasCache=has(flags2,4),hasBlend=has(flags2,8),hasFilter=has(flags2,16),hasVisible=has(flags2,32),hasOpaque=has(flags2,64);
  let className:string|undefined,characterId:number|undefined,matrix:Matrix|undefined,colorTransform:ColorTransform|undefined,ratio:number|undefined,name:string|undefined,clipDepth:number|undefined,blendMode:number|undefined,bitmapCache:number|undefined,visible:boolean|undefined,opaqueBackground:PlaceObject['opaqueBackground'],filters:FilterRecord[]|undefined,clipActions:ClipActions|undefined;
  if(tagId===70&&hasClass&&(hasImage||hasCharacter))className=r.cstr();if(hasCharacter)characterId=r.u16();
  if(hasMatrix){const br=new SWFBitReader(data,r.p);matrix=readMATRIX(br);r.p=br.byteOffset;}
  if(hasCx){const br=new SWFBitReader(data,r.p);colorTransform=readCXFORM(br,true);r.p=br.byteOffset;}
  if(hasRatio)ratio=r.u16();if(hasName)name=r.cstr();if(hasClipDepth)clipDepth=r.u16();let filtersRaw:Uint8Array|undefined;if(hasFilter){const start=r.p;skipFilterList(r);filtersRaw=data.slice(start,r.p);filters=decodeFilterList(filtersRaw);}
  if(hasBlend)blendMode=r.u8();if(hasCache)bitmapCache=r.u8();if(hasVisible)visible=!!r.u8();if(hasOpaque)opaqueBackground={red:r.u8(),green:r.u8(),blue:r.u8(),alpha:r.u8()};
  if(hasClipActions)clipActions=decodeClipActions(r.bytes(r.remaining),swfVersion);else if(r.remaining)throw new Error(`PlaceObject${tagId===26?'2':'3'} has ${r.remaining} unparsed trailing byte(s).`);
  return {tagId,depth,move,...(characterId===undefined?{}:{characterId}),...(className===undefined?{}:{className}),...(matrix?{matrix}:{}),...(colorTransform?{colorTransform}:{}),...(ratio===undefined?{}:{ratio}),...(name===undefined?{}:{name}),...(clipDepth===undefined?{}:{clipDepth}),...(blendMode===undefined?{}:{blendMode}),...(bitmapCache===undefined?{}:{bitmapCache}),...(visible===undefined?{}:{visible}),...(opaqueBackground?{opaqueBackground}:{}),...(filters?{filters}:{}),...(filtersRaw?{filtersRaw}:{}),...(clipActions?{clipActions}:{}),flags1,flags2,raw:data.slice()};
}

function latin1Bytes(value:string):Uint8Array { const out=new Uint8Array(value.length); for(let i=0;i<value.length;i++){const c=value.charCodeAt(i);if(c>255)throw new Error('PlaceObject name must be representable as SWF single-byte string.');out[i]=c;}return out; }
function stringBytes(value:string):Uint8Array { const a=latin1Bytes(value),out=new Uint8Array(a.length+1);out.set(a);return out; }
export function encodePlaceObject(v:PlaceObject,swfVersion:number):Uint8Array {
  const u16=(n:number)=>new Uint8Array([n&255,(n>>>8)&255]);const u8=(n:number)=>new Uint8Array([n&255]);const parts:Uint8Array[]=[];
  if(v.tagId===4){if(v.characterId===undefined||!v.matrix)throw new Error('PlaceObject requires CharacterId and Matrix.');parts.push(u16(v.characterId),u16(v.depth));const w=new SWFBitWriter();writeMATRIX(w,v.matrix);parts.push(w.toUint8Array());if(v.colorTransform){const c=new SWFBitWriter();writeCXFORM(c,v.colorTransform,false);parts.push(c.toUint8Array());}return join(parts);}
  const is3=v.tagId===70;let f1=(v.move?0x80:0)|(v.characterId!==undefined?0x40:0)|(v.matrix?0x20:0)|(v.colorTransform?0x10:0)|(v.ratio!==undefined?0x08:0)|(v.name!==undefined?0x04:0)|(v.clipDepth!==undefined?0x02:0)|(v.clipActions?0x01:0);
  let f2=is3?(v.flags2??0):0;if(is3){if(v.className!==undefined)f2|=0x02;if(v.bitmapCache!==undefined)f2|=0x04;if(v.blendMode!==undefined)f2|=0x08;if(v.filtersRaw!==undefined||v.filters!==undefined)f2|=0x10;if(v.visible!==undefined)f2|=0x20;if(v.opaqueBackground!==undefined)f2|=0x40;}
  parts.push(u8(f1));if(is3)parts.push(u8(f2));parts.push(u16(v.depth));
  const hasImage=is3&&!!(f2&1),hasClass=is3&&!!(f2&2);if(is3&&hasClass&&(hasImage||v.characterId!==undefined)){if(v.className===undefined)throw new Error('PlaceObject3 class-name flag is set but ClassName is absent.');parts.push(stringBytes(v.className));}
  if(v.characterId!==undefined)parts.push(u16(v.characterId));if(v.matrix){const w=new SWFBitWriter();writeMATRIX(w,v.matrix);parts.push(w.toUint8Array());}if(v.colorTransform){const w=new SWFBitWriter();writeCXFORM(w,v.colorTransform,true);parts.push(w.toUint8Array());}
  if(v.ratio!==undefined)parts.push(u16(v.ratio));if(v.name!==undefined)parts.push(stringBytes(v.name));if(v.clipDepth!==undefined)parts.push(u16(v.clipDepth));
  if(is3&&(f2&0x10)){const encoded=v.filters!==undefined?encodeFilterList(v.filters):v.filtersRaw;if(!encoded)throw new Error('PlaceObject3 filter flag is set but no filter list is supplied.');parts.push(encoded);}
  if(is3&&(f2&0x08))parts.push(u8(v.blendMode??0));if(is3&&(f2&0x04))parts.push(u8(v.bitmapCache??0));if(is3&&(f2&0x20))parts.push(u8(v.visible===false?0:1));if(is3&&(f2&0x40)){const c=v.opaqueBackground??{red:0,green:0,blue:0,alpha:255};parts.push(new Uint8Array([c.red,c.green,c.blue,c.alpha]));}
  if(v.clipActions)parts.push(encodeClipActions(v.clipActions,swfVersion));return join(parts);
}

function tagName(tag:SWFTag):number{return tag.id;}
function parseLabel(data:Uint8Array):{name:string;namedAnchor?:boolean}{const r=new R(data),name=r.cstr();return {name,...(r.remaining?{namedAnchor:!!r.u8()}: {})};}
export function analyzeTimeline(tags:SWFTag[],swfVersion:number,spriteId?:number,declaredFrameCount?:number):Timeline {
  const frames:TimelineFrame[]=[],trailingTags:SWFTag[]=[],warnings:string[]=[];let current:TimelineOperation[]=[],label:string|undefined;const display=new Map<number,{characterId?:number;name?:string;place:PlaceObject}>();
  const commit=()=>{const snapshot=new Map(display);frames.push({index:frames.length,label,operations:current,displayList:snapshot});current=[];label=undefined;};
  for(const tag of tags){try{switch(tagName(tag)){
    case 0: break; // End closes the tag stream; it does not create a display-list operation or frame.
    case 1: commit();break;
    case 4: case 26: case 70:{const p=decodePlaceObject(tag.id as 4|26|70,tag.data,swfVersion);if(p.characterId!==undefined||!p.move||display.has(p.depth)){const old=display.get(p.depth);display.set(p.depth,{characterId:p.characterId??old?.characterId,name:p.name??old?.name,place:p});}current.push({kind:'place',place:p});break;}
    case 5:{const r=new R(tag.data),characterId=r.u16(),depth=r.u16();display.delete(depth);current.push({kind:'remove',depth,characterId});break;}
    case 28:{const r=new R(tag.data),depth=r.u16();display.delete(depth);current.push({kind:'remove',depth});break;}
    case 43:{const l=parseLabel(tag.data);label=l.name;current.push({kind:'label',...l});break;}
    case 12: case 59: current.push({kind:'action',tagId:tag.id,data:tag.data.slice()});break;
    default: current.push({kind:'other',tagId:tag.id,data:tag.data.slice()});if(tag.id===39&&tag.children){/* nested timeline is exposed by caller */}
    }}catch(e){warnings.push(`Tag ${tag.id}: ${e instanceof Error?e.message:String(e)}`);trailingTags.push(tag);}}
  if(current.length||frames.length===0)commit();
  if(declaredFrameCount!==undefined&&declaredFrameCount!==frames.length)warnings.push(`Declared frame count ${declaredFrameCount}; parsed ${frames.length} ShowFrame boundaries.`);
  return {spriteId,declaredFrameCount,frames,trailingTags,warnings};
}
export function replacePlaceObjectTag(tag:SWFTag,place:PlaceObject,swfVersion:number):void {
  if(tag.id!==place.tagId)throw new Error(`Tag ${tag.id} cannot be replaced by PlaceObject${place.tagId===4?'':place.tagId===26?'2':'3'}.`);
  tag.data=encodePlaceObject(place,swfVersion);
}
export function encodeRemoveObject(tagId:5|28,depth:number,characterId?:number):Uint8Array {
  const u16=(n:number)=>new Uint8Array([n&255,(n>>>8)&255]);
  if(tagId===5){if(characterId===undefined)throw new Error('RemoveObject requires CharacterId.');return join([u16(characterId),u16(depth)]);}
  return u16(depth);
}

export function analyzeSprite(tag:SWFTag,swfVersion:number):Timeline {
  if(tag.id!==39||!tag.children||!tag.childPrefix||tag.childPrefix.length<4)throw new Error('Expected a parsed DefineSprite tag.');const id=tag.childPrefix[0]|tag.childPrefix[1]<<8,frames=tag.childPrefix[2]|tag.childPrefix[3]<<8;return analyzeTimeline(tag.children,swfVersion,id,frames);
}
