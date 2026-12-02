import type { DefineShape, ShapeRecord, FillStyle, LineStyle, RGBA, GradientRecord } from './shape-codec';
import type { MorphShape, MorphFillStyle, MorphShapeRecord } from './morph-codec';
import type { DefineText } from './text-codec';
import type { DefineFont1, DefineFont2, DefineFont4 } from './font-codec';
import { parseCFFFont } from './cff-codec';
import type { CFFFont } from './cff-codec';
import type { DecodedSWFBitmap } from './bitmap-codec';
import type { Matrix } from './swf-bits';

export interface BitmapAsset { href:string; width:number; height:number; maskHref?:string; }
export interface ShapeRenderOptions { scale?:number; bitmaps?:Record<number,BitmapAsset>; background?:string; }
export interface FontRenderAsset { font:DefineFont1|DefineFont2|DefineFont4; codes?:number[]; cff?:CFFFont; }
const esc=(s:string)=>s.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]!));
const color=(c:RGBA)=>`rgba(${byte(c.red)},${byte(c.green)},${byte(c.blue)},${Math.max(0,Math.min(255,c.alpha))/255})`;
const byte=(n:number)=>Math.max(0,Math.min(255,Math.round(n)));
const matrix=(m:Matrix)=>`matrix(${m.scaleX} ${m.rotateSkew1} ${m.rotateSkew0} ${m.scaleY} ${m.translateX} ${m.translateY})`;
const fmt=(n:number)=>Number.isFinite(n)?String(Number(n.toFixed(4))):'0';

class SVGDefs {
  readonly chunks:string[]=[]; private seq=0;
  next(prefix:string):string{return `${prefix}${++this.seq}`;}
  fill(fill:FillStyle|undefined,bitmaps:Record<number,BitmapAsset>):string {
    if(!fill)return 'none';
    if(fill.type==='solid')return color(fill.color);
    const id=this.next(fill.type==='bitmap'?'bmp':'grad');
    if(fill.type==='bitmap'){
      const bmp=bitmaps[fill.bitmapId];
      if(!bmp){this.chunks.push(`<pattern id="${id}" patternUnits="userSpaceOnUse" width="20" height="20"><rect width="20" height="20" fill="#888"/><path d="M0 0L20 20M20 0L0 20" stroke="#666"/></pattern>`);return `url(#${id})`;}
      const w=Math.max(1,bmp.width),h=Math.max(1,bmp.height),tileW=fill.repeating?w:1_000_000_000,tileH=fill.repeating?h:1_000_000_000,imageRendering=fill.smoothed?'auto':'pixelated';
      let mask='';if(bmp.maskHref){const maskId=this.next('mask');this.chunks.push(`<mask id="${maskId}" maskUnits="userSpaceOnUse" x="0" y="0" width="${w}" height="${h}"><image href="${esc(bmp.maskHref)}" x="0" y="0" width="${w}" height="${h}" preserveAspectRatio="none"/></mask>`);mask=` mask="url(#${maskId})"`;}
      this.chunks.push(`<pattern id="${id}" patternUnits="userSpaceOnUse" width="${tileW}" height="${tileH}" patternTransform="${matrix(fill.matrix)}"><image href="${esc(bmp.href)}" x="0" y="0" width="${w}" height="${h}" preserveAspectRatio="none" image-rendering="${imageRendering}"${mask}/></pattern>`);
      return `url(#${id})`;
    }
    const g=fill.gradient,stops=g.records.map(s=>`<stop offset="${s.ratio/255*100}%" stop-color="${color(s.color)}"/>`).join('');
    const spread=['pad','reflect','repeat'][g.spread]??'pad';
    const interp=g.interpolation===1?'linearRGB':'sRGB';
    if(fill.type==='linearGradient')this.chunks.push(`<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="-16384" y1="0" x2="16384" y2="0" gradientTransform="${matrix(g.matrix)}" spreadMethod="${spread}" color-interpolation="${interp}">${stops}</linearGradient>`);
    else this.chunks.push(`<radialGradient id="${id}" gradientUnits="userSpaceOnUse" cx="0" cy="0" r="16384" gradientTransform="${matrix(g.matrix)}" spreadMethod="${spread}" color-interpolation="${interp}"${fill.type==='focalGradient'?` fx="${fmt((g.focalPoint??0)/256*16384)}" fy="0"`:''}>${stops}</radialGradient>`);
    return `url(#${id})`;
  }
}

interface VectorSegment {
  from:{x:number;y:number}; to:{x:number;y:number};
  control?:{x:number;y:number};
}
const pointKey=(p:{x:number;y:number})=>`${p.x},${p.y}`;
function segmentCommand(s:VectorSegment):string {
  return s.control?`Q ${fmt(s.control.x)} ${fmt(s.control.y)} ${fmt(s.to.x)} ${fmt(s.to.y)}`:`L ${fmt(s.to.x)} ${fmt(s.to.y)}`;
}
/** Joins edge records into continuous contours. Fill contours are implicitly closed by SVG. */
function joinSegments(segments:VectorSegment[],close:boolean,closeLoops=false):string[] {
  const starts=new Map<string,VectorSegment[]>();
  for(const s of segments){const k=pointKey(s.from),bucket=starts.get(k)??[];bucket.push(s);starts.set(k,bucket);}
  const out:string[]=[],used=new Set<VectorSegment>();
  for(const first of segments){
    if(used.has(first))continue;
    used.add(first);let current=first,d=`M ${fmt(first.from.x)} ${fmt(first.from.y)}`;
    let guard=0;
    while(guard++<=segments.length){
      d+=` ${segmentCommand(current)}`;
      if(pointKey(current.to)===pointKey(first.from)){if(close||closeLoops)d+=' Z';break;}
      const next=(starts.get(pointKey(current.to))??[]).find(x=>!used.has(x));
      if(!next)break;
      used.add(next);current=next;
    }
    if(close&&!d.endsWith(' Z'))d+=' Z';
    out.push(d);
  }
  return out;
}
function reversedSegment(s:VectorSegment):VectorSegment {
  return {from:s.to,to:s.from,...(s.control?{control:s.control}:{})};
}
function capName(v:number|undefined):string{return v===1?'butt':v===2?'square':'round';}
function joinName(v:number|undefined):string{return v===1?'bevel':v===2?'miter':'round';}

export function shapeToSVG(shape:DefineShape,scaleOrOptions:number|ShapeRenderOptions=1):string {
  const options:ShapeRenderOptions=typeof scaleOrOptions==='number'?{scale:scaleOrOptions}:scaleOrOptions;
  const scale=options.scale??1,defs=new SVGDefs(),paths:string[]=[];
  let x=0,y=0,activeFill0=0,activeFill1=0,activeLine=0;
  let activeFills=[...shape.styles.fills],activeLines=[...shape.styles.lines];
  const fillEdges=new Map<number,VectorSegment[]>(),lineEdges=new Map<number,VectorSegment[]>();
  const add=(map:Map<number,VectorSegment[]>,id:number,segment:VectorSegment)=>{if(id<=0)return;const a=map.get(id)??[];a.push(segment);map.set(id,a);};
  for(const r of shape.records){
    if(r.kind==='end')break;
    if(r.kind==='style'){
      if(r.moveTo){x=r.moveTo.x;y=r.moveTo.y;}
      if(r.fillStyle0!==undefined)activeFill0=r.fillStyle0;
      if(r.fillStyle1!==undefined)activeFill1=r.fillStyle1;
      if(r.lineStyle!==undefined)activeLine=r.lineStyle;
      if(r.newStyles){activeFills.push(...r.newStyles.fills);activeLines.push(...r.newStyles.lines);}
      continue;
    }
    const from={x,y};let to:{x:number;y:number},control:{x:number;y:number}|undefined;
    if(r.edge==='straight')to={x:x+r.deltaX,y:y+r.deltaY};
    else{control={x:x+r.controlDeltaX,y:y+r.controlDeltaY};to={x:control.x+r.anchorDeltaX,y:control.y+r.anchorDeltaY};}
    const forward:VectorSegment={from,to,...(control?{control}:{})};
    add(fillEdges,activeFill1,forward);
    add(fillEdges,activeFill0,reversedSegment(forward));
    add(lineEdges,activeLine,forward);
    x=to.x;y=to.y;
  }
  for(const [index,edges] of fillEdges){
    const fill=defs.fill(activeFills[index-1],options.bitmaps??{});
    if(fill==='none')continue;
    const contours=joinSegments(edges,true);if(contours.length)paths.push(`<path d="${contours.join(' ')}" fill="${fill}" stroke="none" fill-rule="${shape.flags?.usesFillWindingRule?'nonzero':'evenodd'}"/>`);
  }
  for(const [index,edges] of lineEdges){
    const line=activeLines[index-1];if(!line)continue;
    const stroke=line.color?color(line.color):line.fill?defs.fill(line.fill,options.bitmaps??{}):'none';
    if(stroke==='none')continue;
    const vectorEffect=(line.noHScale||line.noVScale||shape.flags?.usesNonScalingStrokes)?' vector-effect="non-scaling-stroke"':'';
    for(const d of joinSegments(edges,false,!line.noClose))paths.push(`<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${fmt(line.width)}" stroke-linecap="${capName(line.startCap)}" stroke-linejoin="${joinName(line.join)}"${line.join===2?` stroke-miterlimit="${fmt(line.miterLimit??3)}"`:''}${vectorEffect}/>`);
  }
  const b=shape.bounds,w=Math.max(1,b.xMax-b.xMin),h=Math.max(1,b.yMax-b.yMin),bg=options.background?`<rect x="${b.xMin}" y="${b.yMin}" width="${w}" height="${h}" fill="${esc(options.background)}"/>`:'';
  // SWF coordinates are twips (20 twips per CSS pixel); keep a twip viewBox and scale physical size.
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="${b.xMin} ${b.yMin} ${w} ${h}" width="${fmt(w/20*scale)}" height="${fmt(h/20*scale)}"><defs>${defs.chunks.join('')}</defs>${bg}${paths.join('')}</svg>`;
}

const mix=(a:number,b:number,t:number)=>Math.round(a+(b-a)*t);
function mixColor(a:RGBA,b:RGBA,t:number):RGBA{return {red:byte(mix(a.red,b.red,t)),green:byte(mix(a.green,b.green,t)),blue:byte(mix(a.blue,b.blue,t)),alpha:byte(mix(a.alpha,b.alpha,t))};}
function mixMatrix(a:Matrix,b:Matrix,t:number):Matrix{return {scaleX:a.scaleX+(b.scaleX-a.scaleX)*t,scaleY:a.scaleY+(b.scaleY-a.scaleY)*t,rotateSkew0:a.rotateSkew0+(b.rotateSkew0-a.rotateSkew0)*t,rotateSkew1:a.rotateSkew1+(b.rotateSkew1-a.rotateSkew1)*t,translateX:mix(a.translateX,b.translateX,t),translateY:mix(a.translateY,b.translateY,t)};}
function mixMorphFill(fill:MorphFillStyle,t:number):FillStyle {
  if(fill.type==='solid')return {type:'solid',color:mixColor(fill.startColor,fill.endColor,t)};
  if(fill.type==='linearGradient'||fill.type==='radialGradient'){
    const records:GradientRecord[]=fill.records.map(g=>({ratio:byte(mix(g.startRatio,g.endRatio,t)),color:mixColor(g.startColor,g.endColor,t)}));
    return {type:fill.type,gradient:{matrix:mixMatrix(fill.startMatrix,fill.endMatrix,t),spread:0,interpolation:0,records}};
  }
  if('bitmapId' in fill)return {type:'bitmap',bitmapId:fill.bitmapId,matrix:mixMatrix(fill.startMatrix,fill.endMatrix,t),repeating:fill.fillType===0x40||fill.fillType===0x42,smoothed:fill.fillType===0x40||fill.fillType===0x41,fillType:fill.fillType};
  throw new Error('Unsupported MorphFillStyle variant.');
}
function morphEdgeAsCurve(edge:Extract<MorphShapeRecord,{kind:'edge'}>):{cx:number;cy:number;ax:number;ay:number} {
  if(edge.edge==='curved')return {cx:edge.controlDeltaX,cy:edge.controlDeltaY,ax:edge.anchorDeltaX,ay:edge.anchorDeltaY};
  return {cx:edge.deltaX/2,cy:edge.deltaY/2,ax:edge.deltaX/2,ay:edge.deltaY/2};
}
/** Builds a normal DefineShape at an arbitrary MorphShape ratio (0..65535). */
export function interpolateMorphShape(morph:MorphShape,ratio:number):DefineShape {
  if(!Number.isFinite(ratio))throw new Error('Morph ratio must be finite.');
  const t=Math.max(0,Math.min(65535,ratio))/65535;
  const fills:FillStyle[]=morph.fills.map(f=>mixMorphFill(f,t));
  const lines:LineStyle[]=morph.lines.map(line=>({
    width:mix(line.startWidth,line.endWidth,t),
    ...(line.fill?{fill:mixMorphFill(line.fill,t)}:{color:line.startColor&&line.endColor?mixColor(line.startColor,line.endColor,t):undefined}),
    ...(morph.tagId===84?{startCap:line.startCap??0,endCap:line.endCap??0,join:line.join??0,noHScale:!!line.noHScale,noVScale:!!line.noVScale,pixelHinting:!!line.pixelHinting,noClose:!!line.noClose,...(line.miterLimit===undefined?{}:{miterLimit:line.miterLimit})}:{})
  }));
  let endMoveIndex=0,endEdgeIndex=0;
  const endMoves=morph.endRecords.filter((r):r is Extract<MorphShapeRecord,{kind:'style'}>=>r.kind==='style'&&!!r.moveTo);
  const endEdges=morph.endRecords.filter((r):r is Extract<MorphShapeRecord,{kind:'edge'}>=>r.kind==='edge');
  const records:ShapeRecord[]=morph.startRecords.map(record=>{
    if(record.kind==='end')return {kind:'end'};
    if(record.kind==='style'){
      const moveTo=record.moveTo?(()=>{const end=endMoves[endMoveIndex++];if(!end?.moveTo)throw new Error('MorphShape paired MoveTo records are incomplete.');return {x:mix(record.moveTo.x,end.moveTo.x,t),y:mix(record.moveTo.y,end.moveTo.y,t)};})():undefined;
      return {kind:'style',...(moveTo?{moveTo}:{}),...(record.fillStyle0===undefined?{}:{fillStyle0:record.fillStyle0}),...(record.fillStyle1===undefined?{}:{fillStyle1:record.fillStyle1}),...(record.lineStyle===undefined?{}:{lineStyle:record.lineStyle})};
    }
    const end=endEdges[endEdgeIndex++];if(!end)throw new Error('MorphShape paired edge records are incomplete.');
    if(record.edge==='straight'&&end.edge==='straight')return {kind:'edge',edge:'straight',deltaX:mix(record.deltaX,end.deltaX,t),deltaY:mix(record.deltaY,end.deltaY,t)};
    const a=morphEdgeAsCurve(record),b=morphEdgeAsCurve(end);
    return {kind:'edge',edge:'curved',controlDeltaX:mix(a.cx,b.cx,t),controlDeltaY:mix(a.cy,b.cy,t),anchorDeltaX:mix(a.ax,b.ax,t),anchorDeltaY:mix(a.ay,b.ay,t)};
  });
  const mixRect=(a:DefineShape['bounds'],b:DefineShape['bounds'])=>({xMin:mix(a.xMin,b.xMin,t),xMax:mix(a.xMax,b.xMax,t),yMin:mix(a.yMin,b.yMin,t),yMax:mix(a.yMax,b.yMax,t)});
  const shapeVersion=morph.tagId===84?4:3,shapeTagId=morph.tagId===84?83:32;
  return {tagId:shapeTagId,version:shapeVersion,characterId:morph.characterId,bounds:mixRect(morph.startBounds,morph.endBounds),...(morph.tagId===84?{edgeBounds:mixRect(morph.startEdgeBounds??morph.startBounds,morph.endEdgeBounds??morph.endBounds),flags:{usesFillWindingRule:false,usesNonScalingStrokes:!!morph.usesNonScalingStrokes,usesScalingStrokes:!!morph.usesScalingStrokes}}:{}),styles:{fills,lines},records};
}
/** MorphShape preview rendered as SVG at an intermediate ratio. */
export function morphShapeToSVG(morph:MorphShape,ratio:number,options:ShapeRenderOptions={}):string {
  return shapeToSVG(interpolateMorphShape(morph,ratio),options);
}

function fontGlyphs(font:FontRenderAsset):Array<{shape:ShapeRecord[];code:number;path?:string}> {
  if('fontData' in font.font){return (font.cff?.glyphs??[]).map(g=>({shape:[],code:font.codes?.[g.index]??g.index,path:g.path}));}
  if('glyphs' in font.font && font.font.glyphs.length && typeof font.font.glyphs[0]==='object' && 'shape' in (font.font.glyphs[0] as any)){
    const f=font.font as DefineFont2;return f.glyphs.map((g)=>({shape:g.shape,code:g.code}));
  }
  const f=font.font as DefineFont1;return f.glyphs.map((shape,i)=>({shape,code:font.codes?.[i]??i}));
}
function glyphPath(records:ShapeRecord[]):string {
  let x=0,y=0,d='';
  for(const r of records){if(r.kind==='end')break;if(r.kind==='style'){if(r.moveTo){x=r.moveTo.x;y=r.moveTo.y;d+=` M ${fmt(x)} ${fmt(y)}`;}continue;}if(r.edge==='straight'){x+=r.deltaX;y+=r.deltaY;d+=` L ${fmt(x)} ${fmt(y)}`;}else{x+=r.controlDeltaX;y+=r.controlDeltaY;const cx=x,cy=y;x+=r.anchorDeltaX;y+=r.anchorDeltaY;d+=` Q ${fmt(cx)} ${fmt(cy)} ${fmt(x)} ${fmt(y)}`;}}
  return d;
}
/** Renders DefineText's already-shaped glyph runs using actual DefineFont glyph outlines and advances. */
export function defineTextToSVG(text:DefineText,fonts:Record<number,FontRenderAsset>,scale=1):string {
  const out:string[]=[];let currentFont=0,fontHeight=240,fill='rgba(0,0,0,1)',penX=0,penY=0;
  for(const record of text.records){
    if(record.fontId!==undefined)currentFont=record.fontId;
    if(record.fontHeight!==undefined)fontHeight=record.fontHeight;
    if(record.color)fill=color(record.color);
    if(record.xOffset!==undefined)penX=record.xOffset;
    if(record.yOffset!==undefined)penY=record.yOffset;
    const asset=fonts[currentFont];if(!asset)continue;
    const glyphs=fontGlyphs(asset),isFont4='fontData' in asset.font,s=isFont4?fontHeight/(asset.cff?.unitsPerEm??1000):fontHeight/(('tagId' in asset.font && asset.font.tagId===75)?1024*20:1024);
    for(const entry of record.glyphs){
      const glyph=glyphs[entry.glyphIndex];
      if(glyph){const d=glyph.path??glyphPath(glyph.shape);if(d)out.push(`<path d="${d}" transform="translate(${fmt(penX)} ${fmt(penY)}) scale(${fmt(s)} ${fmt(-s)})" fill="${fill}"/>`);}
      penX+=entry.advance;
    }
  }
  const b=text.bounds,w=Math.max(1,b.xMax-b.xMin),h=Math.max(1,b.yMax-b.yMin);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${b.xMin} ${b.yMin} ${w} ${h}" width="${fmt(w/20*scale)}" height="${fmt(h/20*scale)}"><g transform="${matrix(text.matrix)}">${out.join('')}</g></svg>`;
}

/** Device-text preview delegates shaping (ligatures, kerning and complex scripts) to the platform's SVG text engine. */
export function textPreviewSVG(text:string,width=480,height=120,options:{fontFamily?:string;fontSize?:number;color?:string;direction?:'ltr'|'rtl';background?:string}={}):string {
  const font=esc(options.fontFamily??'sans-serif'),size=options.fontSize??20,fill=esc(options.color??'#111'),bg=options.background??'#fff',dir=options.direction??'ltr';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><rect width="100%" height="100%" fill="${esc(bg)}"/><text x="8" y="${fmt(size+12)}" fill="${fill}" font-family="${font}" font-size="${fmt(size)}" direction="${dir}" unicode-bidi="plaintext" font-kerning="normal" font-feature-settings="&quot;kern&quot; 1, &quot;liga&quot; 1">${esc(text)}</text></svg>`;
}

/** Creates a font rendering asset from an embedded SWF DefineFont4 CFF program. */
export function defineFont4ToRenderAsset(font:DefineFont4,codes?:number[]):FontRenderAsset {
  if(!font.hasFontData)throw new Error('DefineFont4 has no embedded CFF data; it is a device-font reference.');
  return {font,codes,cff:parseCFFFont(font.fontData)};
}
/** Adapts decoded JPEG/Lossless SWF bitmap data for Shape SVG pattern fills. */
export function decodedBitmapToAsset(bitmap:DecodedSWFBitmap):BitmapAsset {
  if(!bitmap.width||!bitmap.height)throw new Error('Bitmap dimensions are unavailable; cannot create a tiled SVG asset.');
  return {href:bitmap.dataUrl,width:bitmap.width,height:bitmap.height,...(bitmap.alphaMaskDataUrl?{maskHref:bitmap.alphaMaskDataUrl}:{})};
}

/**
 * Decodes every bitmap definition found in a SWF tag tree into renderer assets.
 * JPEG table tags are collected first so DefineBits (tag 6) can be decoded even
 * when a malformed/legacy file places JPEGTables later in the stream.
 */
export async function decodeSWFBitmapAssets(tags:import('./binary').SWFTag[],options:import('./bitmap-codec').BitmapDecodeOptions={}):Promise<{assets:Record<number,BitmapAsset>;errors:Array<{tagId:number;tagIndex:number;message:string}>}> {
  const {decodeSWFBitmap,readJPEGTables}=await import('./bitmap-codec');
  const flat:import('./binary').SWFTag[]=[];
  const walk=(items:import('./binary').SWFTag[])=>{for(const tag of items){flat.push(tag);if(tag.children)walk(tag.children);}};walk(tags);
  const tablesTag=flat.find(t=>t.id===8),tables=tablesTag?readJPEGTables(tablesTag.data):options.jpegTables;
  const assets:Record<number,BitmapAsset>={},errors:Array<{tagId:number;tagIndex:number;message:string}>=[];
  for(let tagIndex=0;tagIndex<flat.length;tagIndex++){const tag=flat[tagIndex];if(![6,20,21,35,36,90].includes(tag.id))continue;
    try{const decoded=await decodeSWFBitmap(tag.id as 6|20|21|35|36|90,tag.data,{...options,jpegTables:tables});assets[decoded.characterId]=decodedBitmapToAsset(decoded);}
    catch(error){errors.push({tagId:tag.id,tagIndex,message:error instanceof Error?error.message:String(error)});}
  }
  return {assets,errors};
}
/** Convenience renderer: resolves the SWF character dictionary before applying bitmap fills. */
export async function shapeToSVGWithSWFBitmaps(shape:DefineShape,tags:import('./binary').SWFTag[],options:Omit<ShapeRenderOptions,'bitmaps'>={}):Promise<{svg:string;assets:Record<number,BitmapAsset>;errors:Array<{tagId:number;tagIndex:number;message:string}>}> {
  const decoded=await decodeSWFBitmapAssets(tags);
  return {svg:shapeToSVG(shape,{...options,bitmaps:decoded.assets}),...decoded};
}
