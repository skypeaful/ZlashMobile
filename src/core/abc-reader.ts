/** Structured parser for the ABC file format and AVM2 bytecode (Adobe AVM2 Overview). */
export class ABCReader {
  p=0;
  constructor(readonly b:Uint8Array){}
  need(n:number):void{if(!Number.isInteger(n)||n<0||this.p+n>this.b.length)throw new Error(`Truncated ABC at 0x${this.p.toString(16)} (need ${n} bytes).`);}
  u8():number{this.need(1);return this.b[this.p++];}
  s8():number{const v=this.u8();return v&0x80?v-0x100:v;}
  u16():number{const a=this.u8();return a|(this.u8()<<8);}
  u30():number{let v=0;for(let i=0,shift=0;i<5;i++,shift+=7){const b=this.u8();if(i===4&&(b&0xfc))throw new Error('ABC U30 exceeds 30 bits.');v+=(b&0x7f)*2**shift;if(!(b&0x80))return v;}throw new Error('Invalid ABC U30 encoding.');}
  s32():number{let value=0n,shift=0n;for(let i=0;i<5;i++){const b=this.u8();value|=BigInt(b&0x7f)<<shift;shift+=7n;if(!(b&0x80)){if(b&0x40)value|=(-1n)<<shift;return Number(BigInt.asIntN(32,value));}}throw new Error('Invalid ABC S32 encoding.');}
  s24():number{const a=this.u8(),b=this.u8(),c=this.u8(),v=a|(b<<8)|(c<<16);return v&0x800000?v-0x1000000:v;}
  f32():number{const b=this.bytes(4);return new DataView(b.buffer,b.byteOffset,4).getFloat32(0,true);}
  f64():number{const b=this.bytes(8);return new DataView(b.buffer,b.byteOffset,8).getFloat64(0,true);}
  bytes(n:number):Uint8Array{this.need(n);const v=this.b.slice(this.p,this.p+n);this.p+=n;return v;}
  string():string{return new TextDecoder('utf-8',{fatal:false}).decode(this.bytes(this.u30()));}
}

export interface ABCNamespace {kind:number;nameIndex:number;}
export interface ABCMultiname {kind:number;operands:number[];}
export interface ABCConstantPool {ints:number[];uints:number[];doubles:number[];strings:string[];namespaces:ABCNamespace[];namespaceSets:number[][];multinames:ABCMultiname[];decimals?:Uint8Array[];floats?:number[];float4s?:number[][];}
export interface ABCOption {valueIndex:number;kind:number;}
export interface ABCMethodInfo {paramTypes:number[];returnType:number;name:number;flags:number;options?:ABCOption[];paramNames?:number[];}
export interface ABCMetadata {name:number;items:{key:number;value:number}[];}
export interface ABCTrait {
  name:number; kind:number; attributes:number;
  slotId?:number; typeName?:number; valueIndex?:number; valueKind?:number;
  dispatchId?:number; method?:number; classIndex?:number; functionIndex?:number;
  metadata?:number[];
}
export interface ABCInstanceInfo {name:number;superName:number;flags:number;protectedNs?:number;interfaces:number[];iinit:number;traits:ABCTrait[];}
export interface ABCClassInfo {cinit:number;traits:ABCTrait[];}
export interface ABCScriptInfo {init:number;traits:ABCTrait[];}
export interface ABCExceptionInfo {from:number;to:number;target:number;exceptionType:number;variableName:number;}
export interface AVM2Instruction {offset:number;opcode:number;name:string;operands:number[];size:number;branchTargets?:number[];}
export interface ABCMethodBody {
  method:number;maxStack:number;localCount:number;initScopeDepth:number;maxScopeDepth:number;
  code:Uint8Array;instructions:AVM2Instruction[];exceptions:ABCExceptionInfo[];traits:ABCTrait[];decodeError?:string;
}
export interface ABCFile {
  minorVersion:number;majorVersion:number;constantPool:ABCConstantPool;methods:ABCMethodInfo[];
  metadata:ABCMetadata[];instances:ABCInstanceInfo[];classes:ABCClassInfo[];
  scripts:ABCScriptInfo[];methodBodies:ABCMethodBody[];trailingBytes:Uint8Array;
}

const MAX_ITEMS=1_000_000;
function count(r:ABCReader,label:string,max=MAX_ITEMS):number{const n=r.u30();if(n>max)throw new Error(`ABC ${label} count ${n} exceeds safety limit ${max}.`);return n;}
function readPool<T>(r:ABCReader,read:()=>T,label:string):T[]{const n=count(r,label),out:T[]=[undefined as T];for(let i=1;i<n;i++)out.push(read());return out;}
export function readABCConstantPool(data:Uint8Array):ABCConstantPool {
  const r=new ABCReader(data),minor=r.u16(),major=r.u16();
  const ints=readPool(r,()=>r.s32(),'integer'),uints=readPool(r,()=>r.u30(),'uint'),doubles=readPool(r,()=>r.f64(),'double');
  const decimals=minor>=17?readPool(r,()=>r.bytes(16),'decimal'):undefined;
  const hasFloats=major>47||(major===47&&minor>=16);
  const floats=hasFloats?readPool(r,()=>r.f32(),'float'):undefined;
  const float4s=hasFloats?readPool(r,()=>[r.f32(),r.f32(),r.f32(),r.f32()],'float4'):undefined;
  const strings=readPool(r,()=>r.string(),'string');
  const namespaces=readPool(r,()=>({kind:r.u8(),nameIndex:r.u30()}),'namespace');
  const namespaceSets=readPool(r,()=>{const n=count(r,'namespace set');const a:number[]=[];for(let i=0;i<n;i++)a.push(r.u30());return a;},'namespace set');
  const multinames=readPool(r,()=>{
    const kind=r.u8(),operands:number[]=[];
    switch(kind){
      case 0x07:case 0x0d:operands.push(r.u30(),r.u30());break;
      case 0x0f:case 0x10:operands.push(r.u30());break;
      case 0x11:case 0x12:break;
      case 0x09:case 0x0e:operands.push(r.u30(),r.u30());break;
      case 0x1b:case 0x1c:operands.push(r.u30());break;
      case 0x1d:{operands.push(r.u30());const n=count(r,'TypeName parameter');operands.push(n);for(let i=0;i<n;i++)operands.push(r.u30());break;}
      default:throw new Error(`Unknown ABC multiname kind 0x${kind.toString(16)}.`);
    }
    return {kind,operands};
  },'multiname');
  return {ints,uints,doubles,strings,namespaces,namespaceSets,multinames,...(decimals?{decimals}:{}),...(floats?{floats,float4s}: {})};
}
function readTraits(r:ABCReader):ABCTrait[]{
  const n=count(r,'trait'),out:ABCTrait[]=[];
  for(let i=0;i<n;i++){
    const name=r.u30(),kindAttr=r.u8(),kind=kindAttr&0x0f,attributes=kindAttr>>>4,t:ABCTrait={name,kind,attributes};
    switch(kind){
      case 0:case 6:{t.slotId=r.u30();t.typeName=r.u30();t.valueIndex=r.u30();if(t.valueIndex!==0)t.valueKind=r.u8();break;}
      case 1:case 2:case 3:t.dispatchId=r.u30();t.method=r.u30();break;
      case 4:t.slotId=r.u30();t.classIndex=r.u30();break;
      case 5:t.slotId=r.u30();t.functionIndex=r.u30();break;
      default:throw new Error(`Unknown ABC trait kind ${kind}.`);
    }
    if(attributes&4){const m=count(r,'trait metadata');t.metadata=[];for(let j=0;j<m;j++)t.metadata.push(r.u30());}
    out.push(t);
  }
  return out;
}
function readMethod(r:ABCReader):ABCMethodInfo{
  const paramCount=count(r,'method parameter'),returnType=r.u30(),paramTypes:number[]=[];for(let i=0;i<paramCount;i++)paramTypes.push(r.u30());
  const name=r.u30(),flags=r.u8(),m:ABCMethodInfo={paramTypes,returnType,name,flags};
  if(flags&0x08){const n=count(r,'optional parameter',paramCount);m.options=[];for(let i=0;i<n;i++)m.options.push({valueIndex:r.u30(),kind:r.u8()});}
  if(flags&0x80){m.paramNames=[];for(let i=0;i<paramCount;i++)m.paramNames.push(r.u30());}
  return m;
}
function readMetadata(r:ABCReader):ABCMetadata{
  const name=r.u30(),n=count(r,'metadata item'),items:{key:number;value:number}[]=[];
  const keys:number[]=[];for(let i=0;i<n;i++)keys.push(r.u30());for(let i=0;i<n;i++)items.push({key:keys[i],value:r.u30()});
  return {name,items};
}

interface OpcodeDef {name:string;operands?:('u30'|'s32'|'s8'|'u8'|'s24')[];}
const OPS:Record<number,OpcodeDef>={
  0x01:{name:'bkpt'},0x02:{name:'nop'},0x03:{name:'throw'},0x04:{name:'getsuper',operands:['u30']},0x05:{name:'setsuper',operands:['u30']},0x06:{name:'dxns',operands:['u30']},0x07:{name:'dxnslate'},0x08:{name:'kill',operands:['u30']},0x09:{name:'label'},
  0x0c:{name:'ifnlt',operands:['s24']},0x0d:{name:'ifnle',operands:['s24']},0x0e:{name:'ifngt',operands:['s24']},0x0f:{name:'ifnge',operands:['s24']},0x10:{name:'jump',operands:['s24']},0x11:{name:'iftrue',operands:['s24']},0x12:{name:'iffalse',operands:['s24']},0x13:{name:'ifeq',operands:['s24']},0x14:{name:'ifne',operands:['s24']},0x15:{name:'iflt',operands:['s24']},0x16:{name:'ifle',operands:['s24']},0x17:{name:'ifgt',operands:['s24']},0x18:{name:'ifge',operands:['s24']},0x19:{name:'ifstricteq',operands:['s24']},0x1a:{name:'ifstrictne',operands:['s24']},0x1b:{name:'lookupswitch'},0x1c:{name:'pushwith'},0x1d:{name:'popscope'},0x1e:{name:'nextname'},0x1f:{name:'hasnext'},0x20:{name:'pushnull'},0x21:{name:'pushundefined'},0x23:{name:'nextvalue'},0x24:{name:'pushbyte',operands:['s8']},0x25:{name:'pushshort',operands:['u30']},0x26:{name:'pushtrue'},0x27:{name:'pushfalse'},0x28:{name:'pushnan'},0x29:{name:'pop'},0x2a:{name:'dup'},0x2b:{name:'swap'},0x2c:{name:'pushstring',operands:['u30']},0x2d:{name:'pushint',operands:['u30']},0x2e:{name:'pushuint',operands:['u30']},0x2f:{name:'pushdouble',operands:['u30']},0x30:{name:'pushscope'},0x31:{name:'pushnamespace',operands:['u30']},0x32:{name:'hasnext2',operands:['u30','u30']},
  0x40:{name:'newfunction',operands:['u30']},0x41:{name:'call',operands:['u30']},0x42:{name:'construct',operands:['u30']},0x43:{name:'callmethod',operands:['u30','u30']},0x44:{name:'callstatic',operands:['u30','u30']},0x45:{name:'callsuper',operands:['u30','u30']},0x46:{name:'callproperty',operands:['u30','u30']},0x47:{name:'returnvoid'},0x48:{name:'returnvalue'},0x49:{name:'constructsuper',operands:['u30']},0x4a:{name:'constructprop',operands:['u30','u30']},0x4c:{name:'callproplex',operands:['u30','u30']},0x4e:{name:'callsupervoid',operands:['u30','u30']},0x4f:{name:'callpropvoid',operands:['u30','u30']},0x50:{name:'sxi1'},0x51:{name:'sxi8'},0x52:{name:'sxi16'},0x53:{name:'applytype',operands:['u30']},
  0x55:{name:'newobject',operands:['u30']},0x56:{name:'newarray',operands:['u30']},0x57:{name:'newactivation'},0x58:{name:'newclass',operands:['u30']},0x59:{name:'getdescendants',operands:['u30']},0x5a:{name:'newcatch',operands:['u30']},0x5d:{name:'findpropstrict',operands:['u30']},0x5e:{name:'findproperty',operands:['u30']},0x5f:{name:'finddef',operands:['u30']},0x60:{name:'getlex',operands:['u30']},0x61:{name:'setproperty',operands:['u30']},0x62:{name:'getlocal',operands:['u30']},0x63:{name:'setlocal',operands:['u30']},0x64:{name:'getglobalscope'},0x65:{name:'getscopeobject',operands:['u8']},0x66:{name:'getproperty',operands:['u30']},0x68:{name:'initproperty',operands:['u30']},0x6a:{name:'deleteproperty',operands:['u30']},0x6c:{name:'getslot',operands:['u30']},0x6d:{name:'setslot',operands:['u30']},0x6e:{name:'getglobalslot',operands:['u30']},0x6f:{name:'setglobalslot',operands:['u30']},
  0x70:{name:'convert_s'},0x71:{name:'esc_xelem'},0x72:{name:'esc_xattr'},0x73:{name:'convert_i'},0x74:{name:'convert_u'},0x75:{name:'convert_d'},0x76:{name:'convert_b'},0x77:{name:'convert_o'},0x78:{name:'checkfilter'},0x80:{name:'coerce',operands:['u30']},0x81:{name:'coerce_b'},0x82:{name:'coerce_a'},0x83:{name:'coerce_i'},0x84:{name:'coerce_d'},0x85:{name:'coerce_s'},0x86:{name:'astype',operands:['u30']},0x87:{name:'astypelate'},0x88:{name:'coerce_u'},0x89:{name:'coerce_o'},
  0x90:{name:'negate'},0x91:{name:'increment'},0x92:{name:'inclocal',operands:['u30']},0x93:{name:'decrement'},0x94:{name:'declocal',operands:['u30']},0x95:{name:'typeof'},0x96:{name:'not'},0x97:{name:'bitnot'},0xa0:{name:'add'},0xa1:{name:'subtract'},0xa2:{name:'multiply'},0xa3:{name:'divide'},0xa4:{name:'modulo'},0xa5:{name:'lshift'},0xa6:{name:'rshift'},0xa7:{name:'urshift'},0xa8:{name:'bitand'},0xa9:{name:'bitor'},0xaa:{name:'bitxor'},0xab:{name:'equals'},0xac:{name:'strictequals'},0xad:{name:'lessthan'},0xae:{name:'lessequals'},0xaf:{name:'greaterthan'},0xb0:{name:'greaterequals'},0xb1:{name:'instanceof'},0xb2:{name:'istype',operands:['u30']},0xb3:{name:'istypelate'},0xb4:{name:'in'},
  0xc0:{name:'increment_i'},0xc1:{name:'decrement_i'},0xc2:{name:'inclocal_i',operands:['u30']},0xc3:{name:'declocal_i',operands:['u30']},0xc4:{name:'negate_i'},0xc5:{name:'add_i'},0xc6:{name:'subtract_i'},0xc7:{name:'multiply_i'},
  0xd0:{name:'getlocal_0'},0xd1:{name:'getlocal_1'},0xd2:{name:'getlocal_2'},0xd3:{name:'getlocal_3'},0xd4:{name:'setlocal_0'},0xd5:{name:'setlocal_1'},0xd6:{name:'setlocal_2'},0xd7:{name:'setlocal_3'},
  0xef:{name:'debug',operands:['u8','u30','u8','u30']},0xf0:{name:'debugline',operands:['u30']},0xf1:{name:'debugfile',operands:['u30']},0xf2:{name:'bkptline',operands:['u30']},0xf3:{name:'timestamp'}
};
// Additional documented AVM2/Alchemy instructions, kept separate for readability.
Object.assign(OPS,{
  0x22:{name:'pushfloat',operands:['u30']},0x33:{name:'pushdecimal',operands:['u30']},0x34:{name:'pushdnan'},0x54:{name:'pushfloat4',operands:['u30']},
  0x35:{name:'li8'},0x36:{name:'li16'},0x37:{name:'li32'},0x38:{name:'lf32'},0x39:{name:'lf64'},
  0x3a:{name:'si8'},0x3b:{name:'si16'},0x3c:{name:'si32'},0x3d:{name:'sf32'},0x3e:{name:'sf64'},
  0x4d:{name:'callinterface',operands:['u30']},0x5b:{name:'deldescendants',operands:['u30']},0x67:{name:'getouterscope',operands:['u30']},0x7a:{name:'unplus'},
  0x69:{name:'setpropertylate'},0x6b:{name:'deletepropertylate'},
  0x79:{name:'convert_f'},0x7b:{name:'convert_f4'},
  0x8f:{name:'negate_p',operands:['u30']},0x9c:{name:'increment_p',operands:['u30']},0x9d:{name:'inclocal_p',operands:['u30','u30']},0x9e:{name:'decrement_p',operands:['u30']},0x9f:{name:'declocal_p',operands:['u30','u30']},
  0xb5:{name:'add_p',operands:['u30']},0xb6:{name:'subtract_p',operands:['u30']},0xb7:{name:'multiply_p',operands:['u30']},0xb8:{name:'divide_p',operands:['u30']},0xb9:{name:'modulo_p',operands:['u30']},

} satisfies Record<number,OpcodeDef>);
function opcodeDefinition(opcode:number,version:{majorVersion:number;minorVersion:number}={majorVersion:46,minorVersion:16}):OpcodeDef|undefined {
  if(opcode===0x7a){if(version.majorVersion===46&&version.minorVersion>=17)return {name:'convert_m_p',operands:['u30']};if(version.majorVersion>=47)return {name:'unplus'};}
  if(opcode===0x79){if(version.majorVersion===46&&version.minorVersion>=17)return {name:'convert_m'};if(version.majorVersion>=47)return {name:'convert_f'};}
  return OPS[opcode];
}
export function decodeAVM2Bytecode(code:Uint8Array,version:{majorVersion:number;minorVersion:number}={majorVersion:46,minorVersion:16}):AVM2Instruction[]{
  const r=new ABCReader(code),out:AVM2Instruction[]=[],decimalOps=version.majorVersion===46&&version.minorVersion>=17,floatOps=version.majorVersion>=47;
  while(r.p<code.length){
    const offset=r.p,opcode=r.u8();let name:string,operands:number[]=[],branchTargets:number[]|undefined;
    if(opcode===0x1b){name='lookupswitch';const def=r.s24(),n=r.u30(),offs:number[]=[];if(n>65535)throw new Error('AVM2 lookupswitch has excessive case count.');for(let i=0;i<=n;i++)offs.push(r.s24());branchTargets=[offset+def,...offs.map(x=>offset+x)];operands=[def,n,...offs];}
    else{
      let def=opcodeDefinition(opcode,version);
      if(opcode===0x79){if(!decimalOps&&!floatOps)throw new Error(`Opcode 0x79 requires ABC Decimal 46.17 or Float 47+ (at 0x${offset.toString(16)}).`);def={name:decimalOps?'convert_m':'convert_f'};}
      if(opcode===0x7a){if(!decimalOps&&!floatOps)throw new Error(`Opcode 0x7a requires ABC Decimal 46.17 or Float 47+ (at 0x${offset.toString(16)}).`);def=decimalOps?{name:'convert_m_p',operands:['u30']}:{name:'unplus'};}
      if(opcode===0x22&& !floatOps)throw new Error(`pushfloat requires ABC major version 47 (at 0x${offset.toString(16)}).`);
      if((opcode===0x54||opcode===0x7b)&&!floatOps)throw new Error(`Float4 opcode requires ABC major version 47 (at 0x${offset.toString(16)}).`);
      const decimalOpcode=[0x8f,0x9c,0x9d,0x9e,0x9f,0xb5,0xb6,0xb7,0xb8,0xb9].includes(opcode);
      if(((opcode===0x33||opcode===0x34)||decimalOpcode)&&!decimalOps)throw new Error(`Decimal opcode 0x${opcode.toString(16)} requires ABC 46.17 (at 0x${offset.toString(16)}).`);
      if(!def)throw new Error(`Unsupported or reserved AVM2 opcode 0x${opcode.toString(16)} at code offset 0x${offset.toString(16)}.`);
      name=def.name;for(const k of def.operands??[]){if(k==='u30')operands.push(r.u30());else if(k==='s32')operands.push(r.s32());else if(k==='s8')operands.push(r.s8());else if(k==='u8')operands.push(r.u8());else operands.push(r.s24());}
      if((def.operands??[]).includes('s24'))branchTargets=[r.p+operands[0]];
    }
    out.push({offset,opcode,name,operands,size:r.p-offset,...(branchTargets?{branchTargets}:{})});
  }
  return out;
}

export function parseABC(data:Uint8Array):ABCFile{
  const cursor=new ABCReader(data),minorVersion=cursor.u16(),majorVersion=cursor.u16();
  const constantPool=readABCConstantPool(data);cursor.p=4;
  // Read the same version-aware pool a second time to advance the main ABC cursor.
  const poolRead=(read:()=>unknown,label:string)=>readPool(cursor,read,label);
  poolRead(()=>cursor.s32(),'integer');poolRead(()=>cursor.u30(),'uint');poolRead(()=>cursor.f64(),'double');
  if(minorVersion>=17)poolRead(()=>cursor.bytes(16),'decimal');
  if(majorVersion>47||(majorVersion===47&&minorVersion>=16)){poolRead(()=>cursor.f32(),'float');poolRead(()=>[cursor.f32(),cursor.f32(),cursor.f32(),cursor.f32()],'float4');}
  poolRead(()=>cursor.string(),'string');poolRead(()=>({kind:cursor.u8(),nameIndex:cursor.u30()}),'namespace');
  poolRead(()=>{const n=count(cursor,'namespace set'),a:number[]=[];for(let i=0;i<n;i++)a.push(cursor.u30());return a;},'namespace set');
  poolRead(()=>{const kind=cursor.u8();switch(kind){case 7:case 13:cursor.u30();cursor.u30();break;case 15:case 16:cursor.u30();break;case 17:case 18:break;case 9:case 14:cursor.u30();cursor.u30();break;case 27:case 28:cursor.u30();break;case 29:{cursor.u30();const n=count(cursor,'TypeName parameter');for(let i=0;i<n;i++)cursor.u30();break;}default:throw new Error(`Unknown ABC multiname kind ${kind}.`);}},'multiname');
  const methodCount=count(cursor,'method'),methods:ABCMethodInfo[]=[];for(let i=0;i<methodCount;i++)methods.push(readMethod(cursor));
  const metadataCount=count(cursor,'metadata'),metadata:ABCMetadata[]=[];for(let i=0;i<metadataCount;i++)metadata.push(readMetadata(cursor));
  const classCount=count(cursor,'class'),instances:ABCInstanceInfo[]=[],classes:ABCClassInfo[]=[];
  for(let i=0;i<classCount;i++){const name=cursor.u30(),superName=cursor.u30(),flags=cursor.u8(),protectedNs=(flags&8)?cursor.u30():undefined,intrf=count(cursor,'interface'),interfaces:number[]=[];for(let j=0;j<intrf;j++)interfaces.push(cursor.u30());const iinit=cursor.u30(),traits=readTraits(cursor);instances.push({name,superName,flags,...(protectedNs===undefined?{}:{protectedNs}),interfaces,iinit,traits});}
  for(let i=0;i<classCount;i++){const cinit=cursor.u30(),traits=readTraits(cursor);classes.push({cinit,traits});}
  const scriptCount=count(cursor,'script'),scripts:ABCScriptInfo[]=[];for(let i=0;i<scriptCount;i++)scripts.push({init:cursor.u30(),traits:readTraits(cursor)});
  const bodyCount=count(cursor,'method body'),methodBodies:ABCMethodBody[]=[];
  for(let i=0;i<bodyCount;i++){
    const method=cursor.u30(),maxStack=cursor.u30(),localCount=cursor.u30(),initScopeDepth=cursor.u30(),maxScopeDepth=cursor.u30(),codeLength=count(cursor,'method code byte',16*1024*1024),code=cursor.bytes(codeLength);let instructions:AVM2Instruction[]=[],decodeError:string|undefined;try{instructions=decodeAVM2Bytecode(code,{majorVersion,minorVersion});}catch(error){decodeError=error instanceof Error?error.message:String(error);}const exceptionCount=count(cursor,'exception'),exceptions:ABCExceptionInfo[]=[];
    for(let j=0;j<exceptionCount;j++)exceptions.push({from:cursor.u30(),to:cursor.u30(),target:cursor.u30(),exceptionType:cursor.u30(),variableName:(majorVersion>46||(majorVersion===46&&minorVersion>=16))?cursor.u30():0});
    methodBodies.push({method,maxStack,localCount,initScopeDepth,maxScopeDepth,code,instructions,exceptions,traits:readTraits(cursor),...(decodeError?{decodeError}:{})});
  }
  const trailingBytes=cursor.bytes(data.length-cursor.p);
  return {minorVersion,majorVersion,constantPool,methods,metadata,instances,classes,scripts,methodBodies,trailingBytes};
}

function resolveMultiname(index:number,cp:ABCConstantPool):string {
  const m=cp.multinames[index];if(!m)return `multiname#${index}`;
  const stringAt=(n:number)=>cp.strings[n]??`string#${n}`;
  const namespaceAt=(n:number)=>{const ns=cp.namespaces[n];return ns?`${ns.kind}:${stringAt(ns.nameIndex)}`:`namespace#${n}`;};
  const o=m.operands;
  switch(m.kind){
    case 0x07:case 0x0d:return `${namespaceAt(o[0])}::${stringAt(o[1])}`;
    case 0x0f:case 0x10:return `RTQName(${stringAt(o[0])})`;
    case 0x11:case 0x12:return 'RTQNameL';
    case 0x09:case 0x0e:{const set=cp.namespaceSets[o[1]]??[];return `{${set.map(namespaceAt).join(',')}}::${stringAt(o[0])}`;}
    case 0x1b:case 0x1c:return 'MultinameL';
    case 0x1d:{const base=resolveMultiname(o[0],cp),params=o.slice(2).map(x=>resolveMultiname(x,cp));return `${base}<${params.join(', ')}>`;}
    default:return `multiname#${index}(kind=0x${m.kind.toString(16)})`;
  }
}
const MULTINAME_OPERANDS=new Set(['getsuper','setsuper','dxns','deldescendants','callproperty','callproplex','callsuper','callsupervoid','callpropvoid','constructprop','getdescendants','findpropglobalstrict','findpropglobal','findpropstrict','findproperty','finddef','getlex','setproperty','getproperty','initproperty','deleteproperty','astype','istype','coerce']);
function formatOperand(ins:AVM2Instruction,i:number,cp:ABCConstantPool|undefined):string {
  const n=ins.operands[i];if(!cp)return String(n);
  if(i===0&&['pushstring','debugfile'].includes(ins.name))return `${n} ${JSON.stringify(cp.strings[n]??'')}`;
  if(i===0&&ins.name==='pushint')return `${n} (${cp.ints[n]??'undefined'})`;
  if(i===0&&ins.name==='pushuint')return `${n} (${cp.uints[n]??'undefined'})`;
  if(i===0&&ins.name==='pushdouble')return `${n} (${cp.doubles[n]??'undefined'})`;
  if(i===0&&ins.name==='pushfloat')return `${n} (${cp.floats?.[n]??'undefined'})`;
  if(i===0&&ins.name==='pushfloat4')return `${n} (${cp.float4s?.[n]?.join(', ')??'undefined'})`;
  if(i===0&&ins.name==='pushnamespace'){const ns=cp.namespaces[n];return `${n} (${ns?`kind=${ns.kind}, ${cp.strings[ns.nameIndex]??''}`:'undefined'})`;}
  if(i===0&&MULTINAME_OPERANDS.has(ins.name))return `${n} (${resolveMultiname(n,cp)})`;
  return String(n);
}
export function disassembleABCMethod(body:ABCMethodBody,cp?:ABCConstantPool):string{
  return body.instructions.map(ins=>{
    const args=ins.operands.map((_,i)=>formatOperand(ins,i,cp)).join(', ');
    const targets=ins.branchTargets?.length?` ; -> ${ins.branchTargets.map(x=>`0x${x.toString(16)}`).join(', ')}`:'';
    return `${ins.offset.toString(16).padStart(6,'0')}  ${ins.name}${args?` ${args}`:''}${targets}`;
  }).join('\n');
}

// ---- Editable AVM2/ABC write pipeline ---------------------------------------
export type ABCPoolKind='ints'|'uints'|'doubles'|'strings'|'namespaces'|'namespaceSets'|'multinames'|'decimals'|'floats'|'float4s';
function writeU30Value(v:number,out:number[]):void {if(!Number.isInteger(v)||v<0||v>0x3fffffff)throw new Error(`ABC U30 out of range: ${v}.`);while(v>=0x80){out.push((v&0x7f)|0x80);v=Math.floor(v/128);}out.push(v);}
function writeS32Value(v:number,out:number[]):void {
  if(!Number.isInteger(v)||v< -0x80000000||v>0x7fffffff)throw new Error(`ABC S32 out of range: ${v}.`);
  let n=v;
  for(let i=0;i<5;i++){
    let b=n&0x7f;n>>=7;
    const done=(n===0&&(b&0x40)===0)||(n===-1&&(b&0x40)!==0);
    if(!done)b|=0x80;out.push(b);if(done)return;
  }
  throw new Error(`Could not encode ABC S32 ${v}.`);
}
function s32Size(v:number):number {const bytes:number[]=[];writeS32Value(v,bytes);return bytes.length;}
function writeU16Value(v:number,out:number[]):void {if(!Number.isInteger(v)||v<0||v>65535)throw new Error(`ABC U16 out of range: ${v}.`);out.push(v&255,v>>>8);}
function writeBytes(out:number[],bytes:Uint8Array):void {for(const b of bytes)out.push(b);}
function writeF32(v:number,out:number[]):void {const b=new ArrayBuffer(4);new DataView(b).setFloat32(0,v,true);writeBytes(out,new Uint8Array(b));}
function writeF64(v:number,out:number[]):void {const b=new ArrayBuffer(8);new DataView(b).setFloat64(0,v,true);writeBytes(out,new Uint8Array(b));}
function poolCount<T>(pool:T[]):number{return Math.max(1,pool.length);}
function writePool<T>(out:number[],pool:T[],write:(v:T)=>void):void {writeU30Value(poolCount(pool),out);for(let i=1;i<pool.length;i++)write(pool[i]);}
function writeTraitList(out:number[],traits:ABCTrait[]):void {
  writeU30Value(traits.length,out);for(const t of traits){writeU30Value(t.name,out);out.push(((t.attributes&0x0f)<<4)|(t.kind&0x0f));
    switch(t.kind){case 0:case 6:writeU30Value(t.slotId??0,out);writeU30Value(t.typeName??0,out);writeU30Value(t.valueIndex??0,out);if((t.valueIndex??0)!==0)out.push(t.valueKind??0);break;
      case 1:case 2:case 3:writeU30Value(t.dispatchId??0,out);writeU30Value(t.method??0,out);break;
      case 4:writeU30Value(t.slotId??0,out);writeU30Value(t.classIndex??0,out);break;
      case 5:writeU30Value(t.slotId??0,out);writeU30Value(t.functionIndex??0,out);break;
      default:throw new Error(`Cannot encode unknown ABC trait kind ${t.kind}.`);}
    if(t.attributes&4){const m=t.metadata??[];writeU30Value(m.length,out);for(const x of m)writeU30Value(x,out);}
  }
}
function writeABCMethod(out:number[],m:ABCMethodInfo):void {
  writeU30Value(m.paramTypes.length,out);writeU30Value(m.returnType,out);for(const t of m.paramTypes)writeU30Value(t,out);writeU30Value(m.name,out);out.push(m.flags&255);
  if(m.flags&8){const opts=m.options??[];writeU30Value(opts.length,out);for(const o of opts){writeU30Value(o.valueIndex,out);out.push(o.kind&255);}}
  if(m.flags&0x80){const names=m.paramNames??[];if(names.length!==m.paramTypes.length)throw new Error('ABC paramNames length does not match parameter count.');for(const n of names)writeU30Value(n,out);}
}
/** Serializes all parsed ABC structures. MethodBody.code is emitted verbatim unless explicitly reassembled first. */
export function writeABC(abc:ABCFile):Uint8Array {
  if(abc.instances.length!==abc.classes.length)throw new Error('ABC instance_info and class_info counts must match.');
  const out:number[]=[];writeU16Value(abc.minorVersion,out);writeU16Value(abc.majorVersion,out);const cp=abc.constantPool;
  writePool(out,cp.ints,v=>writeS32Value(v,out));writePool(out,cp.uints,v=>writeU30Value(v,out));writePool(out,cp.doubles,v=>writeF64(v,out));
  if(abc.minorVersion>=17)writePool(out,cp.decimals??[undefined as unknown as Uint8Array],v=>{if(v.length!==16)throw new Error('ABC Decimal constants must be 16 bytes.');writeBytes(out,v);});
  if(abc.majorVersion>47||(abc.majorVersion===47&&abc.minorVersion>=16)){writePool(out,cp.floats??[undefined as unknown as number],v=>writeF32(v,out));writePool(out,cp.float4s??[undefined as unknown as number[]],v=>{if(v.length!==4)throw new Error('ABC Float4 values must contain four components.');for(const x of v)writeF32(x,out);});}
  writePool(out,cp.strings,v=>{const b=new TextEncoder().encode(v);writeU30Value(b.length,out);writeBytes(out,b);});
  writePool(out,cp.namespaces,v=>{out.push(v.kind&255);writeU30Value(v.nameIndex,out);});
  writePool(out,cp.namespaceSets,v=>{writeU30Value(v.length,out);for(const n of v)writeU30Value(n,out);});
  writePool(out,cp.multinames,v=>{out.push(v.kind&255);const a=v.operands;switch(v.kind){case 7:case 13:case 9:case 14:writeU30Value(a[0]??0,out);writeU30Value(a[1]??0,out);break;case 15:case 16:writeU30Value(a[0]??0,out);break;case 17:case 18:break;case 27:case 28:writeU30Value(a[0]??0,out);break;case 29:writeU30Value(a[0]??0,out);writeU30Value(a[1]??0,out);for(let i=0;i<(a[1]??0);i++)writeU30Value(a[i+2]??0,out);break;default:throw new Error(`Cannot encode ABC multiname kind 0x${v.kind.toString(16)}.`);}});
  writeU30Value(abc.methods.length,out);for(const m of abc.methods)writeABCMethod(out,m);
  writeU30Value(abc.metadata.length,out);for(const m of abc.metadata){writeU30Value(m.name,out);writeU30Value(m.items.length,out);for(const i of m.items)writeU30Value(i.key,out);for(const i of m.items)writeU30Value(i.value,out);}
  writeU30Value(abc.instances.length,out);for(const i of abc.instances){writeU30Value(i.name,out);writeU30Value(i.superName,out);out.push(i.flags&255);if(i.flags&8)writeU30Value(i.protectedNs??0,out);writeU30Value(i.interfaces.length,out);for(const x of i.interfaces)writeU30Value(x,out);writeU30Value(i.iinit,out);writeTraitList(out,i.traits);}
  for(const c of abc.classes){writeU30Value(c.cinit,out);writeTraitList(out,c.traits);}
  writeU30Value(abc.scripts.length,out);for(const s of abc.scripts){writeU30Value(s.init,out);writeTraitList(out,s.traits);}
  writeU30Value(abc.methodBodies.length,out);for(const sourceBody of abc.methodBodies){const b=sourceBody.decodeError?sourceBody:replaceABCMethodInstructions(sourceBody,sourceBody.instructions,{majorVersion:abc.majorVersion,minorVersion:abc.minorVersion});writeU30Value(b.method,out);writeU30Value(b.maxStack,out);writeU30Value(b.localCount,out);writeU30Value(b.initScopeDepth,out);writeU30Value(b.maxScopeDepth,out);writeU30Value(b.code.length,out);writeBytes(out,b.code);writeU30Value(b.exceptions.length,out);for(const e of b.exceptions){writeU30Value(e.from,out);writeU30Value(e.to,out);writeU30Value(e.target,out);writeU30Value(e.exceptionType,out);if(abc.majorVersion>46||(abc.majorVersion===46&&abc.minorVersion>=16))writeU30Value(e.variableName,out);}writeTraitList(out,b.traits);}
  writeBytes(out,abc.trailingBytes);return new Uint8Array(out);
}
function u30Size(v:number):number {if(!Number.isInteger(v)||v<0||v>0x3fffffff)throw new Error(`Invalid U30 ${v}.`);return v<0x80?1:v<0x4000?2:v<0x200000?3:v<0x10000000?4:5;}
function writeS24(v:number,out:number[]):void {if(!Number.isInteger(v)||v< -0x800000||v>0x7fffff)throw new Error(`AVM2 S24 branch out of range: ${v}.`);out.push(v&255,(v>>>8)&255,(v>>>16)&255);}
function encodeOperand(type:'u30'|'s32'|'s8'|'u8'|'s24',value:number,out:number[]):void {
  if(type==='u30'){writeU30Value(value,out);return;}if(type==='s32'){writeS32Value(value,out);return;}if(type==='s8'){if(!Number.isInteger(value)||value< -128||value>127)throw new Error('AVM2 S8 operand is out of range.');out.push(value&255);return;}if(type==='u8'){if(!Number.isInteger(value)||value<0||value>255)throw new Error('AVM2 U8 operand is out of range.');out.push(value);return;}writeS24(value,out);
}
/** Reassembles decoded AVM2 instructions, recalculating all branch and lookupswitch offsets after edits. */
export function assembleAVM2Bytecode(instructions:AVM2Instruction[],version:{majorVersion:number;minorVersion:number}={majorVersion:46,minorVersion:16}):Uint8Array {
  const offsets=new Map<number,number>();let cursor=0;const sizes:number[]=[];
  for(const ins of instructions){offsets.set(ins.offset,cursor);const def=opcodeDefinition(ins.opcode,version);if(!def&&ins.opcode!==0x1b)throw new Error(`Cannot assemble unknown opcode 0x${ins.opcode.toString(16)}; retain original MethodBody.code.`);let size=1;
    if(ins.opcode===0x1b){const n=ins.operands[1]??0;size+=3+u30Size(n)+3*(n+1);}
    else {for(let i=0;i<(def?.operands??[]).length;i++){const type=def!.operands![i],v=ins.operands[i]??0;size+=type==='u30'?u30Size(v):type==='s32'?s32Size(v):type==='s24'?3:1;}}
    sizes.push(size);cursor+=size;
  }
  const endOld=instructions.length?instructions[instructions.length-1].offset+instructions[instructions.length-1].size:0;
  const newTarget=(old:number)=>{if(old===endOld)return cursor;const target=offsets.get(old);if(target===undefined)throw new Error(`Branch target ${old} does not point to a known instruction boundary.`);return target;};
  const out:number[]=[];for(let i=0;i<instructions.length;i++){const ins=instructions[i],newOffset=offsets.get(ins.offset)!;out.push(ins.opcode);
    if(ins.opcode===0x1b){const n=ins.operands[1]??0,targets=ins.branchTargets;if(targets&&targets.length!==n+2)throw new Error('lookupswitch branch target count mismatch.');const raw=ins.operands;writeS24(targets?newTarget(targets[0])-newOffset:(raw[0]??0),out);writeU30Value(n,out);for(let j=0;j<=n;j++)writeS24(targets?newTarget(targets[j+1])-newOffset:(raw[j+2]??0),out);continue;}
    const def=opcodeDefinition(ins.opcode,version)!;for(let j=0;j<(def.operands??[]).length;j++){const type=def.operands![j];let value=ins.operands[j]??0;if(type==='s24'&&ins.branchTargets?.[0]!==undefined)value=newTarget(ins.branchTargets[0])-(newOffset+sizes[i]);encodeOperand(type,value,out);}
  }
  return new Uint8Array(out);
}
/** Replaces a method's instruction list and moves its exception boundaries to the newly assembled byte offsets. */
export function replaceABCMethodInstructions(body:ABCMethodBody,instructions:AVM2Instruction[],version:{majorVersion:number;minorVersion:number}={majorVersion:46,minorVersion:16}):ABCMethodBody {
  const oldToNew=new Map<number,number>();let at=0;for(const ins of instructions){oldToNew.set(ins.offset,at);const def=opcodeDefinition(ins.opcode,version);let size=1;if(ins.opcode===0x1b)size+=3+u30Size(ins.operands[1]??0)+3*((ins.operands[1]??0)+1);else for(let j=0;j<(def?.operands??[]).length;j++){const t=def!.operands![j],v=ins.operands[j]??0;size+=t==='u30'?u30Size(v):t==='s32'?s32Size(v):t==='s24'?3:1;}at+=size;}
  const mapBoundary=(v:number)=>v===body.code.length?at:(oldToNew.get(v)??(()=>{throw new Error(`Exception boundary ${v} does not align to an instruction boundary.`);})());
  const code=assembleAVM2Bytecode(instructions,version);
  return {...body,code,instructions:decodeAVM2Bytecode(code,version),exceptions:body.exceptions.map(e=>({...e,from:mapBoundary(e.from),to:mapBoundary(e.to),target:mapBoundary(e.target)})),decodeError:undefined};
}
function mapped(index:number,map:ReadonlyMap<number,number>):number {return index===0?0:(map.get(index)??index);}
function reindexPool<T>(pool:T[],map:ReadonlyMap<number,number>,label:string):T[] {
  if(pool.length<=1)return pool.slice();
  const out=new Array<T>(pool.length);out[0]=pool[0];const used=new Set<number>();
  for(let old=1;old<pool.length;old++){const next=mapped(old,map);if(!Number.isInteger(next)||next<1||next>=pool.length)throw new Error(`${label} remap target ${next} is outside 1..${pool.length-1}.`);if(used.has(next))throw new Error(`${label} remap is not a permutation; duplicate target index ${next}. Provide a complete old-index -> new-index mapping.`);used.add(next);out[next]=pool[old];}
  return out;
}
/** Applies an old-index -> new-index remap throughout an ABC file, including decoded constant-pool operands. */
export function remapABCConstantPool(abc:ABCFile,kind:ABCPoolKind,map:ReadonlyMap<number,number>):ABCFile {
  const m=(n:number)=>mapped(n,map),cp=abc.constantPool;
  if(kind==='ints')cp.ints=reindexPool(cp.ints,map,'int');
  else if(kind==='uints')cp.uints=reindexPool(cp.uints,map,'uint');
  else if(kind==='doubles')cp.doubles=reindexPool(cp.doubles,map,'double');
  else if(kind==='strings')cp.strings=reindexPool(cp.strings,map,'string');
  else if(kind==='namespaces')cp.namespaces=reindexPool(cp.namespaces,map,'namespace');
  else if(kind==='namespaceSets')cp.namespaceSets=reindexPool(cp.namespaceSets,map,'namespace set');
  else if(kind==='multinames')cp.multinames=reindexPool(cp.multinames,map,'multiname');
  else if(kind==='decimals')cp.decimals=reindexPool(cp.decimals??[undefined as unknown as Uint8Array],map,'decimal');
  else if(kind==='floats')cp.floats=reindexPool(cp.floats??[undefined as unknown as number],map,'float');
  else if(kind==='float4s')cp.float4s=reindexPool(cp.float4s??[undefined as unknown as number[]],map,'float4');
  if(kind==='strings'){
    cp.namespaces=cp.namespaces.map((x,i)=>i===0?x:({...x,nameIndex:m(x.nameIndex)}));
    for(const method of abc.methods){
      method.name=m(method.name);method.paramNames=method.paramNames?.map(m);
      method.options=method.options?.map(option=>({...option,valueIndex:remapConstantValue(option.valueIndex,option.kind,'strings',m)}));
    }
    for(const md of abc.metadata){md.name=m(md.name);md.items=md.items.map(x=>({key:m(x.key),value:m(x.value)}));}
    for(const x of cp.multinames){if(!x)continue;if([7,13].includes(x.kind))x.operands[1]=m(x.operands[1]);else if([15,16].includes(x.kind))x.operands[0]=m(x.operands[0]);else if([9,14].includes(x.kind))x.operands[0]=m(x.operands[0]);}
    for(const inst of abc.instances){inst.traits=remapTraits(inst.traits,'strings',m);}for(const c of abc.classes)c.traits=remapTraits(c.traits,'strings',m);for(const s of abc.scripts)s.traits=remapTraits(s.traits,'strings',m);for(const b of abc.methodBodies)b.traits=remapTraits(b.traits,'strings',m);
  } else if(kind==='namespaces') {cp.namespaceSets=cp.namespaceSets.map((a,i)=>i===0?a:a.map(m));for(const x of cp.multinames)if(x&&[7,13].includes(x.kind))x.operands[0]=m(x.operands[0]);for(const i of abc.instances)if(i.protectedNs!==undefined)i.protectedNs=m(i.protectedNs);}
  else if(kind==='namespaceSets'){for(const x of cp.multinames)if(x&&[9,14,27,28].includes(x.kind))x.operands[x.kind===27||x.kind===28?0:1]=m(x.operands[x.kind===27||x.kind===28?0:1]);}
  else if(kind==='multinames'){
    for(const x of cp.multinames){if(!x)continue;if([7,13].includes(x.kind))x.operands[1]=m(x.operands[1]);else if([15,16].includes(x.kind))x.operands[0]=m(x.operands[0]);else if([9,14].includes(x.kind))x.operands[0]=m(x.operands[0]);else if(x.kind===29){x.operands[0]=m(x.operands[0]);for(let i=2;i<x.operands.length;i++)x.operands[i]=m(x.operands[i]);}}
    for(const method of abc.methods){method.returnType=m(method.returnType);method.paramTypes=method.paramTypes.map(m);}for(const i of abc.instances){i.name=m(i.name);i.superName=m(i.superName);i.protectedNs=i.protectedNs??0;i.interfaces=i.interfaces.map(m);i.traits=remapTraits(i.traits,'multinames',m);}for(const c of abc.classes)c.traits=remapTraits(c.traits,'multinames',m);for(const s of abc.scripts)s.traits=remapTraits(s.traits,'multinames',m);for(const b of abc.methodBodies){b.traits=remapTraits(b.traits,'multinames',m);b.exceptions=b.exceptions.map(e=>({...e,exceptionType:m(e.exceptionType),variableName:m(e.variableName)}));}
  } else {
    for(const inst of abc.instances)inst.traits=remapTraits(inst.traits,kind,m);for(const c of abc.classes)c.traits=remapTraits(c.traits,kind,m);for(const s of abc.scripts)s.traits=remapTraits(s.traits,kind,m);for(const b of abc.methodBodies)b.traits=remapTraits(b.traits,kind,m);
  }
  if(kind!=='strings')for(const method of abc.methods)method.options=method.options?.map(option=>({...option,valueIndex:remapConstantValue(option.valueIndex,option.kind,kind,m)}));
  for(const body of abc.methodBodies){if(body.decodeError)continue;for(const ins of body.instructions){const name=ins.name;let applies=false;
    if(kind==='ints')applies=name==='pushint';else if(kind==='uints')applies=name==='pushuint';else if(kind==='doubles')applies=name==='pushdouble';else if(kind==='strings')applies=name==='pushstring'||name==='dxns'||name==='debugfile';else if(kind==='namespaces')applies=name==='pushnamespace';else if(kind==='multinames')applies=MULTINAME_OPERANDS.has(name);else if(kind==='decimals')applies=name==='pushdecimal';else if(kind==='floats')applies=name==='pushfloat';else if(kind==='float4s')applies=name==='pushfloat4';
    if(applies&&ins.operands.length)ins.operands[0]=m(ins.operands[0]);}
    const updated=replaceABCMethodInstructions(body,body.instructions,{majorVersion:abc.majorVersion,minorVersion:abc.minorVersion});body.code=updated.code;body.instructions=updated.instructions;body.exceptions=updated.exceptions;
  }
  return abc;
}
function remapConstantValue(index:number,valueKind:number,kind:ABCPoolKind,m:(n:number)=>number):number {
  const target:Record<number,ABCPoolKind>={1:'strings',3:'ints',4:'uints',6:'doubles',8:'namespaces',0x16:'namespaces',0x17:'namespaces',0x18:'namespaces',0x19:'namespaces',0x1a:'namespaces',0x1d:'decimals',0x1e:'floats',0x1f:'float4s'};
  return target[valueKind]===kind?m(index):index;
}
function remapTraits(traits:ABCTrait[],kind:ABCPoolKind,m:(n:number)=>number):ABCTrait[]{return traits.map(t=>{const v={...t};if(kind==='multinames'){v.name=m(v.name);if(v.typeName!==undefined)v.typeName=m(v.typeName);}if(v.valueIndex!==undefined&&v.valueKind!==undefined)v.valueIndex=remapConstantValue(v.valueIndex,v.valueKind,kind,m);return v;});}

/** Conservative stack decompiler. It emits readable ActionScript-like pseudocode and preserves control-flow as labels/comments. */
export function decompileABCMethod(body:ABCMethodBody,abc:ABCFile,methodIndex=body.method):string {
  if(body.decodeError)return `// Method ${methodIndex}: cannot decompile: ${body.decodeError}\n// Original MethodBody bytes are preserved.`;
  const cp=abc.constantPool,stack:string[]=[],lines:string[]=[],local=(n:number)=>`local${n}`,pop=()=>stack.pop()??'/* stack-underflow */';
  const string=(n:number)=>JSON.stringify(cp.strings[n]??`string#${n}`),multi=(n:number)=>resolveMultiname(n,cp).replace(/^.*::/,'');
  lines.push(`// Conservative AVM2 decompilation of method ${methodIndex}; control flow is not fully reconstructed.`);
  for(const ins of body.instructions){const o=ins.operands,n=ins.name;
    if(n==='pushnull')stack.push('null');else if(n==='pushundefined')stack.push('undefined');else if(n==='pushtrue')stack.push('true');else if(n==='pushfalse')stack.push('false');else if(n==='pushnan')stack.push('NaN');
    else if(n==='pushstring')stack.push(string(o[0]));else if(n==='pushint')stack.push(String(cp.ints[o[0]]??0));else if(n==='pushuint')stack.push(String(cp.uints[o[0]]??0));else if(n==='pushdouble')stack.push(String(cp.doubles[o[0]]??0));else if(n==='pushbyte'||n==='pushshort')stack.push(String(o[0]));
    else if(/^getlocal_[0-3]$/.test(n))stack.push(local(Number(n.at(-1))));else if(n==='getlocal')stack.push(local(o[0]));
    else if(/^setlocal_[0-3]$/.test(n))lines.push(`${local(Number(n.at(-1)))} = ${pop()};`);else if(n==='setlocal')lines.push(`${local(o[0])} = ${pop()};`);
    else if(n==='getlex'||n==='findpropstrict'||n==='findproperty'||n==='findpropglobalstrict'||n==='findpropglobal'||n==='finddef')stack.push(multi(o[0]));
    else if(n==='getglobalscope')stack.push('globalThis');else if(n==='getscopeobject'||n==='getouterscope')stack.push(`scope${o[0]??''}`);
    else if(n==='getslot'||n==='getglobalslot'){const obj=n==='getglobalslot'?'globalThis':pop();stack.push(`${obj}/*slot ${o[0]}*/`);}
    else if(n==='setslot'||n==='setglobalslot'){const value=pop(),obj=n==='setglobalslot'?'globalThis':pop();lines.push(`${obj}/*slot ${o[0]}*/ = ${value};`);}
    else if(n==='getlocal0'||n==='getlocal1'||n==='getlocal2'||n==='getlocal3')stack.push(local(Number(n.at(-1))));
    else if(n==='pushnamespace')stack.push(JSON.stringify(cp.strings[cp.namespaces[o[0]]?.nameIndex??0]??`namespace#${o[0]}`));
    else if(n==='newfunction')stack.push(`function method_${o[0]}`);
    else if(n==='getproperty'||n==='getdescendants'){const obj=pop();stack.push(`${obj}.${multi(o[0])}`);}
    else if(n==='setproperty'||n==='initproperty'){const value=pop(),obj=pop();lines.push(`${obj}.${multi(o[0])} = ${value};`);}
    else if(n==='deleteproperty'){const obj=pop();stack.push(`delete ${obj}.${multi(o[0])}`);}
    else if(n==='callinterface'){lines.push(`// callinterface classIndex=${o[0]??0}; operand layout is known but runtime stack semantics are undocumented`);}
    else if(n==='callproperty'||n==='callproplex'||n==='callpropvoid'||n==='callsuper'||n==='callsupervoid'||n==='constructprop'||n==='callmethod'){const argc=o[1]??0,args=Array.from({length:argc},()=>pop()).reverse(),obj=pop(),member=n==='callmethod'?`method_${o[0]}`:multi(o[0]),call=`${obj}.${member}(${args.join(', ')})`;if(n==='callpropvoid'||n==='callsupervoid')lines.push(`${call};`);else stack.push(call);}
    else if(n==='call'||n==='construct'||n==='callstatic'){
      const argc=n==='callstatic'?(o[1]??0):(o[0]??0),args=Array.from({length:argc},()=>pop()).reverse(),fn=n==='callstatic'?`method_${o[0]}`:pop(),call=`${fn}(${args.join(', ')})`;if(n==='construct')stack.push(`new ${call}`);else stack.push(call);}
    
    else if(n==='newarray'){const values=Array.from({length:o[0]??0},()=>pop()).reverse();stack.push(`[${values.join(', ')}]`);}
    else if(n==='newobject'){const values:string[]=[];for(let i=0;i<(o[0]??0);i++){const value=pop(),key=pop();values.unshift(`${key}: ${value}`);}stack.push(`({${values.join(', ')}})`);}
    else if(['add','add_i','subtract','subtract_i','multiply','multiply_i','divide','modulo','equals','strictequals','lessthan','lessequals','greaterthan','greaterequals','and','or','bitand','bitor','bitxor','lshift','rshift','urshift','instanceof','in'].includes(n)){const b=pop(),a=pop(),op:Record<string,string>={add:'+',add_i:'+',subtract:'-',subtract_i:'-',multiply:'*',multiply_i:'*',divide:'/',modulo:'%',equals:'==',strictequals:'===',lessthan:'<',greaterthan:'>',lessequals:'<=',greaterequals:'>=',lshift:'<<',rshift:'>>',urshift:'>>>',instanceof:'instanceof',in:'in',and:'&&',or:'||',bitand:'&',bitor:'|',bitxor:'^'};stack.push(`(${a} ${op[n]??n} ${b})`);}
    else if(n==='negate'||n==='negate_i')stack.push(`(-${pop()})`);else if(n==='not'||n==='bitnot')stack.push(n==='not'?`(!${pop()})`:`(~${pop()})`);
    else if(['increment','increment_i','decrement','decrement_i','convert_i','convert_u','convert_d','convert_s','convert_b','convert_o','coerce_i','coerce_u','coerce_d','coerce_s','coerce_b','coerce_o','astype','istype','typeof'].includes(n)){const value=pop();stack.push(n==='increment'||n==='increment_i'?`(${value} + 1)`:n==='decrement'||n==='decrement_i'?`(${value} - 1)`:n==='typeof'?`typeof ${value}`:n==='istype'?`(${value} is type#${o[0]})`:n==='astype'||n==='coerce_o'?`(${value} as type#${o[0]??'*'})`:`${n}(${value})`);}
    else if(n==='inclocal'||n==='inclocal_i'||n==='declocal'||n==='declocal_i')lines.push(`${local(o[0])} ${n.startsWith('inc')?'+':'-'}= 1;`);
    else if(n==='pushscope'||n==='pushwith'||n==='popscope'||n==='checkfilter'||n==='timestamp'){}else if(n==='pop')lines.push(`${pop()};`);else if(n==='dup'){const x=stack[stack.length-1]??'undefined';stack.push(x);}
    else if(n==='returnvalue')lines.push(`return ${pop()};`);else if(n==='returnvoid')lines.push('return;');else if(n==='throw')lines.push(`throw ${pop()};`);
    else if(n==='jump'||n.startsWith('if'))lines.push(`// ${n}${ins.branchTargets?` -> L${ins.branchTargets[0]}`:''}; control-flow reconstruction required`);
    else if(n==='label'||n==='nop'||n==='bkpt'||n==='timestamp'){}
    else lines.push(`// ${n}${o.length?` ${o.join(', ')}`:''}${ins.branchTargets?` -> ${ins.branchTargets.join(', ')}`:''}`);
  }
  return `function method_${methodIndex}() {\n${lines.map(x=>`  ${x}`).join('\n')}\n}`;
}

function asIdentifier(value:string,fallback:string):string {
  const cleaned=value.replace(/[^A-Za-z0-9_$]/g,'_');
  return /^[A-Za-z_$]/.test(cleaned)?cleaned:fallback;
}
function abcDisplayName(index:number,cp:ABCConstantPool,fallbackPrefix='symbol'):string {
  const full=resolveMultiname(index,cp),raw=full.includes('::')?full.slice(full.lastIndexOf('::')+2):full;
  if(raw.startsWith('multiname#'))return `${fallbackPrefix}_${index}`;
  return asIdentifier(raw,`${fallbackPrefix}_${index}`);
}
function abcPackageName(index:number,cp:ABCConstantPool):string {
  const full=resolveMultiname(index,cp);if(!full.includes('::'))return '';
  const prefix=full.slice(0,full.lastIndexOf('::')).replace(/^\d+:/,'').replace(/^0:/,'');
  return prefix.startsWith('namespace#')?'':prefix;
}
function abcTypeName(index:number,cp:ABCConstantPool):string {return index===0?'*':abcDisplayName(index,cp,'Type');}
function abcConstant(index:number,kind:number,cp:ABCConstantPool):string {
  if(kind===0x0a)return 'false';if(kind===0x0b)return 'true';if(kind===0x0c)return 'null';if(index===0)return 'undefined';
  if(kind===1)return JSON.stringify(cp.strings[index]??`string#${index}`);
  if(kind===3)return String(cp.ints[index]??0);
  if(kind===4)return `${cp.uints[index]??0}u`;
  if(kind===6)return String(cp.doubles[index]??0);
  if(kind===8||(kind>=0x16&&kind<=0x1a))return JSON.stringify(cp.strings[cp.namespaces[index]?.nameIndex??0]??'');
  if(kind===0x1d)return `decimal#${index}`;
  if(kind===0x1e)return String(cp.floats?.[index]??0);
  if(kind===0x1f)return `float4(${(cp.float4s?.[index]??[]).join(', ')})`;
  return `/* constant kind 0x${kind.toString(16)} #${index} */ undefined`;
}
function abcMethodSignature(index:number,abc:ABCFile,overrideName?:string):string {
  const method=abc.methods[index];if(!method)return `function ${overrideName??`method_${index}`}()`;
  const params=method.paramTypes.map((type,i)=>{
    const raw=method.paramNames?.[i]?abc.constantPool.strings[method.paramNames[i]]:`arg${i}`;
    return `${asIdentifier(raw,`arg${i}`)}:${abcTypeName(type,abc.constantPool)}`;
  });
  if(method.flags&4)params.push('...rest');
  const options=method.options??[];for(let i=0;i<options.length;i++){const target=params.length-options.length+i;if(target>=0&&target<params.length){const option=options[i];params[target]+=` = ${abcConstant(option.valueIndex,option.kind,abc.constantPool)}`;}}
  const name=overrideName??(method.name?asIdentifier(abc.constantPool.strings[method.name]??'',`method_${index}`):`method_${index}`);
  return `function ${name}(${params.join(', ')}):${abcTypeName(method.returnType,abc.constantPool)}`;
}
function methodBodySource(index:number,abc:ABCFile):string {
  const body=abc.methodBodies.find(x=>x.method===index);if(!body)return '/* native or body not present */';
  const text=decompileABCMethod(body,abc,index),open=text.indexOf('{'),close=text.lastIndexOf('}');
  return open>=0&&close>open?text.slice(open+1,close).split('\n').map(x=>x.replace(/^  /,'')).join('\n'):'/* body unavailable */';
}
function abcTraitSource(trait:ABCTrait,abc:ABCFile,indent:string):string {
  const cp=abc.constantPool,name=abcDisplayName(trait.name,cp,'trait');
  if(trait.kind===0||trait.kind===6){const type=abcTypeName(trait.typeName??0,cp),keyword=trait.kind===6?'const':'var',value=trait.valueIndex?` = ${abcConstant(trait.valueIndex,trait.valueKind??0,cp)}`:'';return `${indent}${keyword} ${name}:${type}${value};`;}
  if(trait.kind===1||trait.kind===2||trait.kind===3){const index=trait.method??0,prefix=trait.kind===2?'get ':trait.kind===3?'set ':'';return `${indent}${prefix}${abcMethodSignature(index,abc,name)} {\n${methodBodySource(index,abc).split('\n').map(x=>indent+'  '+x).join('\n')}\n${indent}}`;}
  if(trait.kind===4)return `${indent}var ${name}:Class /* class ${trait.classIndex??0} */;`;
  if(trait.kind===5){const index=trait.functionIndex??0;return `${indent}${abcMethodSignature(index,abc,name)} {\n${methodBodySource(index,abc).split('\n').map(x=>indent+'  '+x).join('\n')}\n${indent}}`;}
  return `${indent}// unsupported trait ${trait.kind} ${name}`;
}
/** Reconstructs readable ActionScript-like package/class declarations from ABC metadata and method bodies.
 * Control flow not recognized by the conservative method decompiler is left as explicit bytecode comments.
 */
export function decompileABCFile(abc:ABCFile):string {
  const cp=abc.constantPool,packages=new Map<string,string[]>(),classesOut:string[]=[];
  for(let i=0;i<abc.instances.length;i++){
    const instance=abc.instances[i],classInfo=abc.classes[i],full=resolveMultiname(instance.name,cp),pkg=abcPackageName(instance.name,cp),name=abcDisplayName(instance.name,cp,'Class');
    const flags:string[]=[];if(!(instance.flags&1))flags.push('dynamic');if(instance.flags&2)flags.push('final');if(instance.flags&4)flags.push('interface');
    const base=instance.superName?abcDisplayName(instance.superName,cp,'Base'):'';
    const interfaces=instance.interfaces.map(x=>abcDisplayName(x,cp,'Interface'));
    const header=`${flags.join(' ')} ${instance.flags&4?'interface':'class'} ${name}${base&&base!=='Object'?` extends ${base}`:''}${interfaces.length?` implements ${interfaces.join(', ')}`:''}`.trim();
    const members:string[]=[];
    if(instance.iinit!==0){const signature=abcMethodSignature(instance.iinit,abc,name);members.push(`  ${signature.slice('function '.length)} {\n${methodBodySource(instance.iinit,abc).split('\n').map(x=>'    '+x).join('\n')}\n  }`);}
    for(const t of instance.traits)members.push(abcTraitSource(t,abc,'  '));
    for(const t of (classInfo?.traits??[]))members.push(abcTraitSource(t,abc,'  '));
    const body=`${header} {\n${members.join('\n\n')}\n}`;
    const list=packages.get(pkg)??[];list.push(body);packages.set(pkg,list);
    void full;
  }
  for(const [pkg,classes] of packages){classesOut.push(`${pkg?`package ${pkg} `:'package '}{\n${classes.map(x=>x.split('\n').map(y=>'  '+y).join('\n')).join('\n\n')}\n}`);}
  const globals:string[]=[];
  for(let i=0;i<abc.scripts.length;i++){const script=abc.scripts[i];for(const t of script.traits)globals.push(abcTraitSource(t,abc,''));if(script.init!==0)globals.push(`// script initializer ${script.init}\n${methodBodySource(script.init,abc)}`);}
  if(globals.length)classesOut.push(`// Script globals\n${globals.join('\n\n')}`);
  return classesOut.join('\n\n')||'// ABC has no class or script declarations.';
}

