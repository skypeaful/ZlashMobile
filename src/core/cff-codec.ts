/** CFF1 parser and Type 2 charstring outline interpreter for SWF DefineFont4. */
export interface CFFGlyph { index:number; sid?:number; path:string; advanceWidth?:number; }
export interface CFFFont { version:1; glyphs:CFFGlyph[]; unitsPerEm:number; fontName:string; warnings:string[]; }
interface IndexResult {objects:Uint8Array[];next:number;}
class CFFReader {
  p=0; constructor(readonly b:Uint8Array){}
  need(n:number){if(n<0||this.p+n>this.b.length)throw new Error(`CFF truncated at ${this.p} (need ${n}).`);}
  u8(){this.need(1);return this.b[this.p++];}
  u16(){return (this.u8()<<8)|this.u8();}
  u32(){return ((this.u8()*0x1000000)+(this.u8()<<16)+(this.u8()<<8)+this.u8())>>>0;}
  take(n:number){this.need(n);const v=this.b.slice(this.p,this.p+n);this.p+=n;return v;}
}
function readIndex(r:CFFReader):IndexResult {
  const count=r.u16();if(count===0)return {objects:[],next:r.p};const offSize=r.u8();if(offSize<1||offSize>4)throw new Error(`Invalid CFF INDEX offSize ${offSize}.`);
  const readOffset=()=>{let n=0;for(let i=0;i<offSize;i++)n=n*256+r.u8();return n;};const offsets:number[]=[];for(let i=0;i<=count;i++)offsets.push(readOffset());
  if(offsets[0]!==1)throw new Error('CFF INDEX first offset must be 1.');for(let i=1;i<offsets.length;i++)if(offsets[i]<offsets[i-1])throw new Error('CFF INDEX offsets are not monotonic.');
  const data=r.take(offsets[count]-1),objects:Uint8Array[]=[];for(let i=0;i<count;i++)objects.push(data.slice(offsets[i]-1,offsets[i+1]-1));return {objects,next:r.p};
}
function dictNumber(data:Uint8Array,p:{v:number}):number {
  const b=data[p.v++];if(b>=32&&b<=246)return b-139;if(b>=247&&b<=250)return (b-247)*256+data[p.v++]+108;if(b>=251&&b<=254)return -(b-251)*256-data[p.v++]-108;
  if(b===28){const n=(data[p.v]<<8)|data[p.v+1];p.v+=2;return n&0x8000?n-0x10000:n;}
  if(b===29){const n=((data[p.v]*0x1000000)+(data[p.v+1]<<16)+(data[p.v+2]<<8)+data[p.v+3]);p.v+=4;return n>0x7fffffff?n-0x100000000:n;}
  if(b===30){let s='',done=false;while(!done){const x=data[p.v++];for(const nib of [x>>>4,x&15]){if(nib<=9)s+=nib;else if(nib===10)s+='.';else if(nib===11)s+='E';else if(nib===12)s+='E-';else if(nib===14)s+='-';else if(nib===15){done=true;break;}}}return Number(s);}
  throw new Error(`Invalid CFF DICT number byte ${b}.`);
}
function parseDict(data:Uint8Array):Map<string,number[]> {
  const p={v:0},stack:number[]=[],dict=new Map<string,number[]>();
  while(p.v<data.length){const b=data[p.v];if(b>=28||b>=32){stack.push(dictNumber(data,p));continue;}p.v++;let op=String(b);if(b===12)op=`12 ${data[p.v++]}`;dict.set(op,stack.splice(0));}
  return dict;
}
function get(dict:Map<string,number[]>,key:string,index=0,def=0):number{return dict.get(key)?.[index]??def;}
function subrBias(n:number):number{return n<1240?107:n<33900?1131:32768;}
function fmt(n:number):string {return Number.isFinite(n)?String(Number(n.toFixed(3))):'0';}
function type2Number(data:Uint8Array,s:{p:number}):number|null {
  const b=data[s.p++];if(b>=32&&b<=246)return b-139;if(b>=247&&b<=250)return (b-247)*256+data[s.p++]+108;if(b>=251&&b<=254)return -(b-251)*256-data[s.p++]-108;
  if(b===28){const n=(data[s.p]<<8)|data[s.p+1];s.p+=2;return n&0x8000?n-0x10000:n;}
  if(b===255){const n=((data[s.p]*0x1000000)+(data[s.p+1]<<16)+(data[s.p+2]<<8)+data[s.p+3]);s.p+=4;return (n>0x7fffffff?n-0x100000000:n)/65536;}
  s.p--;return null;
}
interface PathState {x:number;y:number;commands:string[];stack:number[];stems:number;ended:boolean;widthSeen:boolean;transient:number[];}
function type2Path(charstring:Uint8Array,globalSubrs:Uint8Array[],localSubrs:Uint8Array[],warnings:string[],depth=0,state?:PathState):string {
  if(depth>16)throw new Error('CFF Type 2 subroutine recursion limit exceeded.');
  const st:PathState=state??{x:0,y:0,commands:[],stack:[],stems:0,ended:false,widthSeen:false,transient:new Array<number>(32).fill(0)},p={p:0};const stack=st.stack;
  const pop=()=>{if(!stack.length)throw new Error('CFF Type 2 operand stack underflow.');return stack.pop()!;};
  const move=(dx:number,dy:number)=>{st.x+=dx;st.y+=dy;st.commands.push(`M${fmt(st.x)} ${fmt(st.y)}`);};
  const line=(dx:number,dy:number)=>{st.x+=dx;st.y+=dy;st.commands.push(`L${fmt(st.x)} ${fmt(st.y)}`);};
  const curve=(dx1:number,dy1:number,dx2:number,dy2:number,dx3:number,dy3:number)=>{const x1=st.x+dx1,y1=st.y+dy1,x2=x1+dx2,y2=y1+dy2;st.x=x2+dx3;st.y=y2+dy3;st.commands.push(`C${fmt(x1)} ${fmt(y1)} ${fmt(x2)} ${fmt(y2)} ${fmt(st.x)} ${fmt(st.y)}`);};
  while(p.p<charstring.length){const num=type2Number(charstring,p);if(num!==null){if(stack.length>=48)throw new Error('CFF Type 2 stack overflow.');stack.push(num);continue;}const op=charstring[p.p++];
    switch(op){
      case 1:case 3:case 18:case 23:
        if(!st.widthSeen){if(stack.length&1)stack.shift();st.widthSeen=true;}
        st.stems+=Math.floor(stack.length/2);stack.length=0;break;
      case 19:case 20:{
        if(!st.widthSeen){if(stack.length&1)stack.shift();st.widthSeen=true;}
        st.stems+=Math.floor(stack.length/2);stack.length=0;const bytes=Math.ceil(st.stems/8);p.p+=bytes;if(p.p>charstring.length)throw new Error('CFF Type 2 hint mask is truncated.');break;
      }
      case 4:if(!st.widthSeen){if(stack.length===2)stack.shift();st.widthSeen=true;}move(0,pop());stack.length=0;break;
      case 21:{if(!st.widthSeen){if(stack.length===3)stack.shift();st.widthSeen=true;}const dy=pop(),dx=pop();move(dx,dy);stack.length=0;break;}
      case 22:if(!st.widthSeen){if(stack.length===2)stack.shift();st.widthSeen=true;}move(pop(),0);stack.length=0;break;
      case 5:while(stack.length>=2)line(stack.shift()!,stack.shift()!);stack.length=0;break;
      case 6:case 7:{let horizontal=op===6;while(stack.length){const v=pop();line(horizontal?v:0,horizontal?0:v);horizontal=!horizontal;}break;}
      case 8:while(stack.length>=6)curve(stack.shift()!,stack.shift()!,stack.shift()!,stack.shift()!,stack.shift()!,stack.shift()!);stack.length=0;break;
      case 24:while(stack.length>2)curve(stack.shift()!,stack.shift()!,stack.shift()!,stack.shift()!,stack.shift()!,stack.shift()!);if(stack.length===2)line(stack.shift()!,stack.shift()!);break;
      case 25:while(stack.length>6)line(stack.shift()!,stack.shift()!);if(stack.length===6)curve(stack.shift()!,stack.shift()!,stack.shift()!,stack.shift()!,stack.shift()!,stack.shift()!);break;
      case 26:case 27:{let axis=op===26?'v':'h',a=stack.splice(0);let k=0,first=a.length%4;if(first===1){const v=a[k++];if(axis==='v')curve(0,v,a[k++],a[k++],a[k++],0);else curve(v,0,a[k++],a[k++],0,a[k++]);}while(k+3<a.length){const v1=a[k++],v2=a[k++],v3=a[k++],v4=a[k++];if(axis==='v')curve(0,v1,v2,v3,v4,0);else curve(v1,0,v2,v3,0,v4);axis=axis==='v'?'h':'v';}break;}
      case 30:case 31:{let a=stack.splice(0),i=0,verticalFirst=op===30;while(i+3<a.length){const d1=a[i++],d2=a[i++],d3=a[i++],d4=a[i++];if(verticalFirst)curve(0,d1,d2,d3,d4,0);else curve(d1,0,d2,d3,0,d4);verticalFirst=!verticalFirst;if(i===a.length-1){const last=a[i++];if(verticalFirst)line(last,0);else line(0,last);}}break;}
      case 10:case 29:{const subIndex=Math.trunc(pop())+subrBias(op===10?localSubrs.length:globalSubrs.length),sub=(op===10?localSubrs:globalSubrs)[subIndex];if(!sub){warnings.push(`Missing ${op===10?'local':'global'} subroutine ${subIndex}.`);break;}type2Path(sub,globalSubrs,localSubrs,warnings,depth+1,st);break;}
      case 11:return st.commands.join(' ');
      case 14:if(!st.widthSeen&&stack.length===1)stack.shift();st.widthSeen=true;stack.length=0;st.ended=true;return st.commands.join(' ');
      case 12:{const esc=charstring[p.p++];switch(esc){
        case 34:{const [dx1,dx2,dy2,dx3,dx4,dx5,dx6]=stack.splice(0);if(dx6!==undefined){curve(dx1,0,dx2,dy2,dx3,0);curve(dx4,0,dx5,-dy2,dx6,0);}break;}
        case 35:{const a=stack.splice(0);if(a.length>=13){curve(a[0],a[1],a[2],a[3],a[4],a[5]);curve(a[6],a[7],a[8],a[9],a[10],a[11]);}break;}
        case 36:{const a=stack.splice(0);if(a.length===9){curve(a[0],a[1],a[2],a[3],a[4],0);curve(a[5],0,a[6],a[7],a[8],-(a[1]+a[3]+a[7]));}else warnings.push('Invalid hflex1 operand count.');break;}
        case 37:{const a=stack.splice(0);if(a.length===11){const sx=a[0]+a[2]+a[4]+a[6]+a[8],sy=a[1]+a[3]+a[5]+a[7]+a[9];curve(...a.slice(0,6) as [number,number,number,number,number,number]);const lastX=Math.abs(sx)>Math.abs(sy)?-sy:a[10],lastY=Math.abs(sx)>Math.abs(sy)?a[10]:-sx;curve(a[6],a[7],a[8],a[9],lastX,lastY);}else warnings.push('Invalid flex1 operand count.');break;}
        case 3:{const b=pop(),a=pop();stack.push(a!==0&&b!==0?1:0);break;}
        case 4:{const b=pop(),a=pop();stack.push(a!==0||b!==0?1:0);break;}
        case 5:stack.push(pop()===0?1:0);break;
        case 9:stack.push(Math.abs(pop()));break;
        case 10:{const b=pop(),a=pop();stack.push(a+b);break;}
        case 11:{const b=pop(),a=pop();stack.push(a-b);break;}
        case 12:{const b=pop(),a=pop();stack.push(b===0?0:a/b);break;}
        case 14:stack.push(-pop());break;
        case 15:{const b=pop(),a=pop();stack.push(a===b?1:0);break;}
        case 18:pop();break;
        case 20:{const index=Math.trunc(pop()),value=pop();if(index<0||index>=32)warnings.push(`CFF transient array index ${index} is out of range.`);else st.transient[index]=value;break;}
        case 21:{const index=Math.trunc(pop());stack.push(index>=0&&index<32?st.transient[index]:0);break;}
        case 22:{const v2=pop(),v1=pop(),s2=pop(),s1=pop();stack.push(v1<=v2?s1:s2);break;}
        case 23:stack.push(0.5);break; // deterministic midpoint for reproducible previews
        case 24:{const b=pop(),a=pop();stack.push(a*b);break;}
        case 26:{const a=pop();stack.push(a<0?0:Math.sqrt(a));break;}
        case 27:stack.push(stack[stack.length-1]??0);break;
        case 28:{const a=pop(),b=pop();stack.push(a,b);break;}
        case 29:{const i=Math.trunc(pop());stack.push(i<0?0:(stack[stack.length-1-i]??0));break;}
        case 30:{const j=Math.trunc(pop()),n=Math.trunc(pop());if(n<0||n>stack.length){warnings.push(`Invalid CFF roll count ${n}.`);break;}if(n>1){const start=stack.length-n,k=((j%n)+n)%n,values=stack.splice(start,n);stack.push(...values.slice(n-k),...values.slice(0,n-k));}break;}
        case 0:break; // dotsection (deprecated, no geometry effect)
        case opcodeNotSupported:break;
        default:warnings.push(`Unsupported Type 2 escaped operator 12 ${esc}.`);stack.length=0;
      }break;}
      default:warnings.push(`Unsupported Type 2 operator ${op}; glyph outline may be incomplete.`);stack.length=0;break;
    }
  }
  return st.commands.join(' ');
}
const opcodeNotSupported=0 as const;

function cffString(index:number,strings:Uint8Array[]):string {const standard=['.notdef','space','exclam','quotedbl','numbersign','dollar','percent','ampersand','quoteright','parenleft','parenright','asterisk','plus','comma','hyphen','period','slash'];if(index<standard.length)return standard[index];return strings[index-391]?new TextDecoder('ascii').decode(strings[index-391]):`SID${index}`;}
/** Parses a non-CID CFF1 font set and converts Type 2 glyph programs to SVG path data. */
export function parseCFFFont(data:Uint8Array):CFFFont {
  const r=new CFFReader(data);const major=r.u8(),minor=r.u8(),hdrSize=r.u8(),offSize=r.u8();if(major!==1)throw new Error(`DefineFont4 CFF parser supports CFF1 only (found major ${major}, minor ${minor}).`);if(hdrSize<4||hdrSize>data.length)throw new Error('Invalid CFF header size.');r.p=hdrSize;
  const names=readIndex(r).objects,topObjects=readIndex(r).objects,stringIndex=readIndex(r).objects,globalSubrs=readIndex(r).objects;if(!names.length||!topObjects.length)throw new Error('CFF has no Name or Top DICT INDEX entry.');
  const top=parseDict(topObjects[0]),charStringsOffset=get(top,'17');if(!charStringsOffset)throw new Error('CFF Top DICT has no CharStrings offset.');
  const csReader=new CFFReader(data);csReader.p=charStringsOffset;const charStrings=readIndex(csReader).objects;
  const readPrivateSubrs=(dict:Map<string,number[]>)=>{
    const privateInfo=dict.get('18');let local:Uint8Array[]=[];
    if(privateInfo&&privateInfo.length>=2){const privateSize=privateInfo[0],privateOffset=privateInfo[1];if(privateOffset+privateSize>data.length)throw new Error('CFF Private DICT exceeds font data.');const privateDict=parseDict(data.slice(privateOffset,privateOffset+privateSize)),subrsOffset=get(privateDict,'19');if(subrsOffset){const sr=new CFFReader(data);sr.p=privateOffset+subrsOffset;local=readIndex(sr).objects;}}
    return local;
  };
  const topLocalSubrs=readPrivateSubrs(top),subrsByFD:Uint8Array[][]=[];
  const fdArrayOffset=get(top,'12 36'),fdSelectOffset=get(top,'12 37');let fdSelect:number[]|undefined;
  if(top.has('12 36')||top.has('12 37')){
    if(!fdArrayOffset||!fdSelectOffset)throw new Error('CID-keyed CFF must have both FDArray and FDSelect offsets.');
    const fdr=new CFFReader(data);fdr.p=fdArrayOffset;const fdDicts=readIndex(fdr).objects;if(!fdDicts.length||fdDicts.length>256)throw new Error('CFF FDArray count is invalid.');
    for(const fdBytes of fdDicts)subrsByFD.push(readPrivateSubrs(parseDict(fdBytes)));
    const fs=new CFFReader(data);fs.p=fdSelectOffset;const format=fs.u8();fdSelect=[];
    if(format===0){for(let i=0;i<charStrings.length;i++)fdSelect.push(fs.u8());}
    else if(format===3){const n=fs.u16();if(n<1||n>charStrings.length)throw new Error('CFF FDSelect range count is invalid.');const ranges:{first:number;fd:number}[]=[];for(let i=0;i<n;i++)ranges.push({first:fs.u16(),fd:fs.u8()});const sentinel=fs.u16();if(ranges[0].first!==0||sentinel!==charStrings.length)throw new Error('CFF FDSelect ranges do not cover all glyphs.');for(let i=0;i<ranges.length;i++){const end=i+1<ranges.length?ranges[i+1].first:sentinel;if(end<ranges[i].first)throw new Error('CFF FDSelect ranges are unordered.');for(let g=ranges[i].first;g<end;g++)fdSelect[g]=ranges[i].fd;}}
    else throw new Error(`Unsupported CFF FDSelect format ${format}.`);
    for(const fd of fdSelect)if(fd>=subrsByFD.length)throw new Error(`CFF FDSelect references missing Font DICT ${fd}.`);
  }
  const matrix=top.get('12 7'),scale=Math.abs(matrix?.[0]??0.001)||0.001,unitsPerEm=Math.round(1/scale)||1000;
  const warnings:string[]=[];const charsetOffset=get(top,'15');let sids:number[]=[];
  if(charsetOffset===0)sids=charStrings.map((_,i)=>i);
  else if(charsetOffset===1||charsetOffset===2){sids=charStrings.map((_,i)=>i);}
  else {const cr=new CFFReader(data);cr.p=charsetOffset;sids=[0];let glyph=1;while(glyph<charStrings.length){const format=cr.u8();if(format===0){while(glyph<charStrings.length)sids.push(cr.u16()),glyph++;}else if(format===1||format===2){while(glyph<charStrings.length){const first=cr.u16(),nLeft=format===1?cr.u8():cr.u16();for(let j=0;j<=nLeft&&glyph<charStrings.length;j++)sids.push(first+j),glyph++;}}else throw new Error(`Unsupported CFF charset format ${format}.`);}}
  const fontName=new TextDecoder('ascii').decode(names[0]);const glyphs=charStrings.map((charstring,index)=>({index,sid:sids[index],path:type2Path(charstring,globalSubrs,fdSelect?subrsByFD[fdSelect[index]]:topLocalSubrs,warnings)}));
  return {version:1,glyphs,unitsPerEm,fontName,warnings};
}
