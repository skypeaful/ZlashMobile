/**
 * HarfBuzz-backed OpenType text shaping and SVG path rendering.
 * Accepts SFNT/OpenType fonts (TTF/OTF/TTC); raw SWF DefineFont4 CFF blobs are
 * handled by cff-codec.ts because HarfBuzz expects an SFNT face container.
 */
export interface HarfBuzzOptions {
  direction?: 'ltr'|'rtl'|'ttb'|'btt';
  script?: string;
  language?: string;
  features?: string[];
  faceIndex?: number;
}
export interface ShapedGlyph {
  id:number;
  cluster:number;
  path:string;
  xAdvance:number;
  yAdvance:number;
  xOffset:number;
  yOffset:number;
}
export interface ShapedTextRun {
  text:string;
  unitsPerEm:number;
  direction:string;
  script?:string;
  language?:string;
  glyphs:ShapedGlyph[];
  advanceX:number;
  advanceY:number;
}

interface HBFeature { fromString(value:string):unknown; }
interface HBBuffer {
  addText(text:string):void;
  guessSegmentProperties():void;
  setDirection(direction:string):void;
  setScript(script:string):void;
  setLanguage(language:string):void;
  getGlyphInfos():Array<{codepoint:number;cluster:number}>;
  getGlyphPositions():Array<{xAdvance:number;yAdvance:number;xOffset:number;yOffset:number}>;
}
interface HBFont {
  setScale(x:number,y:number):void;
  glyphToPath(glyphId:number):string;
}
interface HBFace { upem:number; }
interface HarfBuzzModule {
  Blob:new(data:ArrayBuffer)=>unknown;
  Face:new(blob:unknown,index?:number)=>HBFace;
  Font:new(face:HBFace)=>HBFont;
  Buffer:new()=>HBBuffer;
  Feature:HBFeature;
  shape(font:HBFont,buffer:HBBuffer,features?:unknown[]):void;
}

/** Shapes Unicode text through HarfBuzz GSUB/GPOS and returns positioned glyph outlines. */
export async function shapeTextWithHarfBuzz(fontBytes:Uint8Array,text:string,options:HarfBuzzOptions={}):Promise<ShapedTextRun> {
  if(!fontBytes.length)throw new Error('OpenType font data is empty.');
  if(!text.length)return {text,unitsPerEm:1000,direction:options.direction??'ltr',script:options.script,language:options.language,glyphs:[],advanceX:0,advanceY:0};
  const hb=await import('harfbuzzjs') as unknown as HarfBuzzModule;
  const copy=new Uint8Array(fontBytes.length);copy.set(fontBytes);
  const blobData=new ArrayBuffer(copy.byteLength);new Uint8Array(blobData).set(copy);
  const face=new hb.Face(new hb.Blob(blobData),options.faceIndex??0);
  if(!Number.isFinite(face.upem)||face.upem<=0)throw new Error('HarfBuzz could not read unitsPerEm from this font.');
  const font=new hb.Font(face);font.setScale(face.upem,face.upem);
  const buffer=new hb.Buffer();buffer.addText(text);buffer.guessSegmentProperties();
  if(options.direction)buffer.setDirection(options.direction);
  if(options.script)buffer.setScript(options.script);
  if(options.language)buffer.setLanguage(options.language);
  const features=(options.features??[]).map(value=>{const feature=hb.Feature.fromString(value);if(!feature)throw new Error(`Invalid OpenType feature: ${value}`);return feature;});
  hb.shape(font,buffer,features);
  const infos=buffer.getGlyphInfos(),positions=buffer.getGlyphPositions();
  if(infos.length!==positions.length)throw new Error('HarfBuzz returned inconsistent glyph info/position counts.');
  const glyphs:ShapedGlyph[]=infos.map((info,i)=>{
    const pos=positions[i];return {id:info.codepoint,cluster:info.cluster,path:font.glyphToPath(info.codepoint),xAdvance:pos.xAdvance,yAdvance:pos.yAdvance,xOffset:pos.xOffset,yOffset:pos.yOffset};
  });
  return {text,unitsPerEm:face.upem,direction:options.direction??'auto',script:options.script,language:options.language,glyphs,advanceX:glyphs.reduce((n,g)=>n+g.xAdvance,0),advanceY:glyphs.reduce((n,g)=>n+g.yAdvance,0)};
}

/** Converts HarfBuzz's already-positioned glyph outlines into stand-alone SVG. */
export function shapedTextRunToSVG(run:ShapedTextRun,options:{fontSize?:number;color?:string;width?:number;height?:number;x?:number;baseline?:number;background?:string}={}):string {
  const size=options.fontSize??24,scale=size/run.unitsPerEm,x=options.x??8,baseline=options.baseline??size+8;
  const width=options.width??Math.max(1,Math.ceil(Math.abs(run.advanceX*scale)+x*2)),height=options.height??Math.ceil(size*1.6+16);
  const fill=(options.color??'#111').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]!));
  const esc=(s:string)=>s.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]!));
  let penX=0,penY=0;const paths:string[]=[];
  for(const g of run.glyphs){
    if(g.path)paths.push(`<path d="${esc(g.path)}" transform="translate(${x+(penX+g.xOffset)*scale} ${baseline-(penY+g.yOffset)*scale}) scale(${scale} ${-scale})" fill="${fill}"/>`);
    penX+=g.xAdvance;penY+=g.yAdvance;
  }
  const bg=options.background===undefined?'':`<rect width="100%" height="100%" fill="${esc(options.background)}"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${bg}${paths.join('')}</svg>`;
}

/** One-call text preview API for bundled TTF/OTF/TTC files. */
export async function shapeTextPreviewSVG(fontBytes:Uint8Array,text:string,options:HarfBuzzOptions & {fontSize?:number;color?:string;width?:number;height?:number;x?:number;baseline?:number;background?:string}={}):Promise<string> {
  const run=await shapeTextWithHarfBuzz(fontBytes,text,options);
  return shapedTextRunToSVG(run,options);
}
