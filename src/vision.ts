import { readFileSync, writeFileSync, mkdtempSync, rmSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import {Agent as UndiciAgent} from 'undici';
import { cinematicEnabled } from "./cinematic.ts";
import { ff } from './media.ts';
import {assetAuditSchema,styleJudgmentSchema,styleScoreSchema,visionJudgmentSchema} from './ollama-schemas.ts';
import {productionControlSignal} from './job-control.ts';
export type Judgment={pass:boolean;identity:number;style:number;composition:number;continuity:number;defects:string[];repair:string;styleOnlyFailure?:boolean};
const ollamaHttp=new UndiciAgent({connectTimeout:30_000,headersTimeout:20*60_000,bodyTimeout:20*60_000});
export function assertLocalModelName(model:string){if(!model.trim()||/(?:[-:]cloud)(?:$|[-:])/i.test(model)||model.includes('://')){throw new Error('Use a downloaded local Ollama model, not a cloud model: '+model);}}
export function visionContactSheet(images:string[]){
 if(images.length<=1){return {images:[...images],count:images.length,cleanup:()=>{}};}
 for(const image of images){if(!existsSync(image)){throw new Error('Missing vision input: '+image);}}
 const dir=mkdtempSync(join(tmpdir(),'studio-vision-')),out=join(dir,'contact-sheet.jpg');
 const columns=Math.min(3,images.length),tileWidth=480,tileHeight=270;
 const scaled=images.map((_,i)=>`[${i}:v]scale=${tileWidth}:${tileHeight}:force_original_aspect_ratio=decrease,pad=${tileWidth}:${tileHeight}:(ow-iw)/2:(oh-ih)/2:color=black,setsar=1[v${i}]`).join(';');
 const layout=images.map((_,i)=>`${(i%columns)*tileWidth}_${Math.floor(i/columns)*tileHeight}`).join('|');
 const inputs=images.flatMap(image=>['-i',image]);
 try{
  const streams=images.map((_,i)=>`[v${i}]`).join('');
  const filter=`${scaled};${streams}xstack=inputs=${images.length}:layout=${layout}:fill=black[out]`;
  ff([...inputs,'-filter_complex',filter,'-map','[out]','-frames:v','1','-q:v','2',out]);
  return {images:[out],count:images.length,cleanup:()=>rmSync(dir,{recursive:true,force:true})};
 }catch(e){rmSync(dir,{recursive:true,force:true});throw e;}
}
function ollamaContent(prompt:string,count:number,preserve:boolean){
 if(preserve){
  return prompt;
 }
 if(count<=1){return prompt;}
 return `${prompt}\n\nThe attached image is a single row-major contact sheet containing ${count} source images in the exact original input order. Refer to them as tiles 1 through ${count}; never assume the model received separate image encodings.`;
}
type OllamaReviewOptions={numCtx?:number;numPredict?:number;seed?:number;retryAttempt?:number};
class ThinkingOnlyOutput extends SyntaxError{
 constructor(){
  super('Ollama returned reasoning without structured JSON content');
  this.name='ThinkingOnlyOutput';
 }
}
function parseStructuredOllama(data:any){
 const content=data?.message?.content;
 if(typeof content==='string'&&content.trim()){return JSON.parse(content);}
 if(content&&typeof content==='object'){return content;}
 if(typeof data?.message?.thinking==='string'&&data.message.thinking.trim()){
  throw new ThinkingOnlyOutput();
 }
 throw new SyntaxError('Ollama returned no structured JSON content');
}
type StructuredOllamaRequest={
 url:URL;
 prompt:string;
 images:string[];
 model:string;
 schema:Record<string,unknown>|undefined;
 reviewOptions:OllamaReviewOptions;
 signal:AbortSignal;
 attempt:number;
};
async function requestStructuredOllama({url,prompt,images,model,schema,reviewOptions,signal,attempt}:StructuredOllamaRequest){
 const numPredict=(reviewOptions.numPredict??512)*(attempt+1);
 const seed=reviewOptions.seed===undefined?undefined:reviewOptions.seed+attempt;
 const response=await fetch(url.origin+'/api/chat',{
  method:'POST',
  headers:{'content-type':'application/json'},
  body:JSON.stringify({
   model,
   stream:false,
   format:schema??'json',
   keep_alive:0,
   think:false,
   options:{temperature:0,seed,num_ctx:reviewOptions.numCtx??16384,num_predict:numPredict},
   messages:[{role:'user',content:prompt,images:images.map(path=>readFileSync(path).toString('base64'))}]
  }),
  signal,
  redirect:'error',
  dispatcher:ollamaHttp
 } as RequestInit & {dispatcher:UndiciAgent});
 if(!response.ok){throw new Error('Ollama: '+await response.text());}
 return parseStructuredOllama(await response.json());
}
async function retryStructuredOllama(
 request:Omit<StructuredOllamaRequest,'attempt'>,
 operation:ReturnType<typeof productionControlSignal>
){
 try{
  return await requestStructuredOllama({...request,attempt:request.reviewOptions.retryAttempt??0});
 }catch(error){
  const attempt=request.reviewOptions.retryAttempt??0;
  if(attempt===1||operation.signal.aborted||!(error instanceof SyntaxError)){throw error;}
  const thinkingOnly=error instanceof ThinkingOnlyOutput;
  const configured=process.env.STUDIO_VISION_MODEL?.trim()||'qwen3-vl:4b-instruct';
  let fallbackModel=request.model;
  if(thinkingOnly&&request.model.startsWith('qwen3-vl:')&&!request.model.includes('-instruct')){
   fallbackModel=configured.includes('-instruct')?configured:'qwen3-vl:4b-instruct';
  }
  if(fallbackModel!==request.model){await verifyOllamaModel(fallbackModel);}
  const retryPrompt=thinkingOnly
   ?request.prompt+'\n\nDo not emit reasoning or thinking. Put the complete schema-valid result in message.content as JSON only.'
   :request.prompt;
  const retryLabel=fallbackModel===request.model?'with one larger output budget':'with the local Instruct model';
  console.warn(`[${new Date().toISOString()}] Ollama structured JSON was incomplete; retrying ${retryLabel}.`);
  return retryStructuredOllama({
   ...request,
   model:fallbackModel,
   prompt:retryPrompt,
   reviewOptions:{...request.reviewOptions,retryAttempt:1}
  },operation);
 }
}
export async function ollama(prompt:string, images:string[]=[], model=process.env.STUDIO_VISION_MODEL||'qwen3-vl:4b-instruct',schema?:Record<string,unknown>,preserveImages=false,reviewOptions:OllamaReviewOptions={}){
 assertLocalModelName(model);
 const u=new URL(process.env.STUDIO_OLLAMA_URL||'http://127.0.0.1:11434');if(u.protocol!=='http:'||!['localhost','127.0.0.1','[::1]'].includes(u.hostname)){throw new Error('Ollama must be local');}
 await verifyOllamaModel(model);
 const board=preserveImages
  ?{images, count:images.length, cleanup:()=>{}}
  :visionContactSheet(images);
 try{
  const content=ollamaContent(prompt,board.count,preserveImages);
  const operation=productionControlSignal(900000);
  try{
   return await retryStructuredOllama({url:u,prompt:content,images:board.images,model,schema,reviewOptions,signal:operation.signal},operation);
  }catch(error){
   throw operation.controlError()??error;
  }finally{
   operation.dispose();
  }
 }finally{board.cleanup();}
}
export function parseJudgment(x:any,threshold:number,styleThreshold=threshold):Judgment{
 for(const k of ['identity','style','composition','continuity']){
  if(typeof x[k]!=='number'||!Number.isFinite(x[k])||x[k]<0||x[k]>1){throw new Error('Invalid vision score '+k);}
 }
 if(!Array.isArray(x.defects)||x.defects.some((d:any)=>typeof d!=='string')||typeof x.repair!=='string'||typeof x.pass!=='boolean'){
  throw new Error('Invalid vision response');
 }
 const failed=[
  ...(x.identity<threshold?['Identity does not match the canonical description/reference.']:[]),
  ...(x.style<styleThreshold?['Rendering medium, shape language or material finish does not match the locked style reference.']:[]),
  ...(x.composition<threshold?['Composition does not match the intended framing.']:[]),
  ...(x.continuity<threshold?['Candidate breaks the required continuity or physical state.']:[])
 ];
 const pass=x.pass&&x.defects.length===0&&!failed.length;
 const defects=[...x.defects,...failed];
 const repair=pass?'':x.repair.trim()||failed.join(' ');
 return {
  ...x,
  pass,
  defects,
  repair
 };
}
function parseStyleJudgment(x:any){
 if(typeof x?.style!=='number'||!Number.isFinite(x.style)||x.style<0||x.style>1||typeof x.medium!=='string'||!Array.isArray(x.defects)||x.defects.some((item:any)=>typeof item!=='string')||typeof x.repair!=='string'){
  throw new Error('Invalid focused style response');
 }
 return x as {style:number;medium:string;defects:string[];repair:string};
}
export type ReviewOptions={
 styleThreshold?:number;
 styleContextCount?:number;
 assetKind?:'character'|'location'|'prop'|'shot';
};
function compactReviewDescription(description:string){
 const withoutPolicy=description
  .replace(/FILM-WIDE ART DIRECTION \(locked;[\s\S]*?never reinterpret the selected style or copy reference identities\./g,'')
  .replace(/The style-only reference board[\s\S]*?Do not demand that any source character, face, object or location appear in the candidate\./g,'')
  .replace(/\s+/g,' ')
  .trim();
 return withoutPolicy.slice(0,1800);
}
function reviewImageOrder(styleImageCount:number,refCount:number,contextCount:number,targetCount:number){
 if(!styleImageCount){
  return `The review contains ${refCount} canonical reference tiles, then ${contextCount} context tiles, then ${targetCount} candidate frames in exact chronological order.`;
 }
 const noun=styleImageCount===1?'image is':'images are';
 return `The first ${styleImageCount} attached ${noun} style-only reference boards. The next attached image is one row-major review contact sheet containing ${refCount} canonical reference tiles, then ${contextCount} other context tiles, then ${targetCount} candidate frames in exact chronological order.`;
}
type FocusedStyle=ReturnType<typeof parseStyleJudgment>;
type AssetKind=NonNullable<ReviewOptions['assetKind']>;
type AssetAuditResult={
 personCount:number;
 subjectCount:number;
 collage:boolean;
 repeatedSubjects:boolean;
 text:boolean;
 wrongSubject:boolean;
 defects:string[];
 repair:string;
};
function styleSubject(kind:AssetKind){
 switch(kind){
  case 'character':return 'mature restrained human proportions, readable facial planes and anatomy';
  case 'location':return 'coherent architecture, spatial scale, tactile environmental materials and deep foreground/midground/background';
  case 'prop':return 'recognizable physical prop geometry, exact material finish and sculptural lighting';
  default:return 'mature restrained shape grammar, tactile materials and coherent cinematic space';
 }
}
function styleRubric(kind:NonNullable<ReviewOptions['assetKind']>){
 const subject=styleSubject(kind);
 return {
  primary:`Image 1 is the target feature-film style board. Image 2 is a candidate. Ignore identity, pose and exact scene. Score only rendering medium and ${subject}. Target: premium painterly matte sculptural animated-film 3D, tactile materials and dimensional cinematic lighting. 1.0 = exact family; 0.7-0.8 = correct 3D family but generic; 0.5 or below = glossy live-action, flat generic CGI or collage; 0 = wrong/photoreal/flat. Return at most 2 short medium defects and one repair sentence under 20 words.`,
  tie:`Image 1 is the locked feature-film style board and Image 2 is the candidate. Ignore identity, pose, exact scene and content defects. Judge ${subject}. Return 1.0 only for controlled painterly matte sculptural animated-film 3D with tactile materials and dimensional cinematic light. Return 0.7 for generic or toy-like rendering. Return 0 for photoreal or flat rendering. Return only the one-field JSON score.`
 };
}
async function focusedStyleReview(styleImages:string[],candidate:string,model:string,styleThreshold:number,kind:AssetKind){
 const images=[...styleImages,candidate];
 const rubric=styleRubric(kind);
 let result=parseStyleJudgment(await ollama(
  rubric.primary,images,model,styleJudgmentSchema as unknown as Record<string,unknown>,true
 ));
 if(result.style>=styleThreshold){return result;}
 const tieModel=process.env.STUDIO_VISION_STYLE_TIEBREAK?.trim()||model;
 const tie=await ollama(
  rubric.tie,images,tieModel,styleScoreSchema as unknown as Record<string,unknown>,true,
  {numCtx:3072,numPredict:128,seed:7}
 );
 if(typeof tie?.style!=='number'||!Number.isFinite(tie.style)||tie.style<0||tie.style>1){
  throw new Error('Invalid focused style tie-break response');
 }
 return {...result,style:tie.style,defects:tie.style>=styleThreshold?[]:result.defects,repair:tie.style>=styleThreshold?'':result.repair};
}
function structuralRules(kind:AssetKind){
 switch(kind){
  case 'character':return 'This must show exactly one full or identifiable human character and exactly zero duplicate views. Any collage, repeated character, lineup, extra person, printed mark or handwriting-like detail is a failure.';
  case 'location':return 'This must show exactly zero people, characters or full-body figures in the location itself. One continuous establishing image is required. Any lineup, collage or repeated panel is a failure.';
  case 'prop':return 'This must show exactly one copy of the requested prop and exactly zero people. Any second prop, unrelated object, person, collage, repeated panel, logo, printed mark or handwriting-like detail is a failure, even if the marks are too small or blurred to read.';
  default:return 'Inspect one shot candidate for duplicated panels, unrelated repeated subjects and any printed or handwriting-like marks, without applying an exact object count.';
 }
}
function structuralDefects(audit:AssetAuditResult,kind:AssetKind){
 const defects=[...audit.defects];
 if(audit.collage){defects.push('Collage or contact-sheet structure is present.');}
 if(audit.repeatedSubjects){defects.push('A subject is duplicated or repeated within the candidate.');}
 if(audit.text){defects.push('Unwanted readable text, logo or writing is visible.');}
 if(audit.wrongSubject){defects.push('The required subject or object category is wrong.');}
 switch(kind){
  case 'character':
   if(audit.personCount!==1){defects.push(`Expected exactly one person, found ${audit.personCount}.`);}
   break;
  case 'location':
   if(audit.personCount!==0){defects.push(`Expected an empty location, found ${audit.personCount} people.`);}
   break;
  case 'prop':
   if(audit.personCount!==0){defects.push(`Expected no people, found ${audit.personCount}.`);}
   if(audit.subjectCount!==1){defects.push(`Expected one requested prop, found ${audit.subjectCount}.`);}
   break;
 }
 return [...new Set(defects.filter(Boolean))];
}
async function auditCandidateStructure(targetImage:string,expected:string,kind:AssetKind,model:string){
 const rules=structuralRules(kind);
 const audit=await ollama(
  `Candidate-only structural audit. Expected candidate: ${expected}. ${rules} Count visible people and copies of the main requested object in the candidate. Judge only what is actually visible. Return JSON only. If all structural checks pass, defects must be [] and repair empty.`,
  [targetImage],
  model,
  assetAuditSchema as unknown as Record<string,unknown>,
  true
 );
 if(!audit)return null;
 const typedAudit=audit as AssetAuditResult;
 const defects=structuralDefects(typedAudit,kind);
 return {pass:defects.length===0,defects,raw:typedAudit};
}
function mergeFocusedStyle(x:any,focusedStyle:FocusedStyle,styleThreshold:number){
 const styleFailed=focusedStyle.style<styleThreshold;
 const defects=styleFailed?focusedStyle.defects:[];
 x.style=focusedStyle.style;
 x.pass=Boolean(x.pass&&!styleFailed);
 x.defects=[...new Set([...(Array.isArray(x.defects)?x.defects:[]),...defects])];
 x.repair=styleFailed
  ?[focusedStyle.repair.trim(),String(x.repair||'').trim()].filter(Boolean).join(' ')
  :String(x.repair||'');
 return x;
}
function contentAuditFocus(kind:AssetKind){
 switch(kind){
  case 'character':return 'Judge identity, readable anatomy, wardrobe, pose, silhouette and the intended composition. Exact person count, duplicate panels and unwanted text are handled by a separate structural audit; do not repeat those checks here.';
  case 'location':return 'Judge the location identity, architecture, geography, atmosphere, framing, lighting and continuity only. Exact person count, duplicate panels, collage and unwanted text are handled by a separate structural audit; do not invent or score a person-count defect here.';
  case 'prop':return 'Judge the requested prop category, visible geometry, material, pose, scale and continuity only. Exact object/person count, collage and unwanted marks are handled by a separate structural audit; do not repeat those checks here.';
  default:return 'Judge subject identity, action, framing and continuity. Exact count, duplicated panels and unwanted text are handled by a separate structural audit; do not repeat those checks here.';
 }
}
export async function review(targets:string[],refs:string[],description:string,threshold:number,report:string,context:string[]=[],options:ReviewOptions={}){
 const styleThreshold=options.styleThreshold??threshold;
 const styleContextCount=options.styleContextCount??0;
 const styleImages=context.slice(0,Math.max(0,Math.min(styleContextCount,context.length)));
 const remainingContext=context.slice(styleImages.length);
 const targetBoard=styleImages.length?visionContactSheet(targets):null;
 const canonicalBoard=visionContactSheet([...refs,...remainingContext]);
 const candidateImages=targetBoard?.images[0]??targets[0];
 const imageOrder=reviewImageOrder(0,refs.length,remainingContext.length,targets.length);
 const expected=compactReviewDescription(description);
 const model=process.env.STUDIO_VISION_MODEL||'qwen3-vl:4b-instruct';
 try{
  const focusedStyle=styleImages.length
   ?await focusedStyleReview(styleImages,candidateImages,model,styleThreshold,options.assetKind??'shot')
   :null;
  const contentImages=[...(canonicalBoard.count?canonicalBoard.images:[]),candidateImages].filter(Boolean);
  const contentImageInstruction=canonicalBoard.count
   ?'The FIRST attached image is one reference/context contact sheet and MUST NEVER be scored as a candidate. The LAST attached image is the only candidate frame or target contact sheet.'
   :'The only attached image is the candidate frame or target contact sheet. Every score and defect must refer to that image alone.';
  const structure=options.assetKind?await auditCandidateStructure(candidateImages,expected,options.assetKind,model):null;
  const x=await ollama(
   `Strict candidate QA. ${contentImageInstruction} ${imageOrder} ${contentAuditFocus(options.assetKind??'shot')} Expected subject, action and framing: ${expected}. ${refs.length?'Use the first image only for identity and continuity.':'Use the text for identity; the candidate itself is the only identity evidence.'} Score identity, composition and continuity from 0 to 1. Inspect anatomy, contact, silhouette, geography and physical continuity, but never re-count people/objects, detect collages/panels or audit text because the dedicated structural result does that. Ignore rendering medium, material and color grade; set style exactly 1.0 because a separate style scorer handles that dimension. Equivalent color words and details hidden by crop are not mismatches. List only blocking visible defects; do not invent missing details. Do not judge audio or lip sync. Return JSON only; if pass is true defects must be [] and repair must be empty.`,
   contentImages,
   model,
   visionJudgmentSchema as unknown as Record<string,unknown>,
   true
  );
  const contentAccepted=Boolean(
   x.pass&&
   Array.isArray(x.defects)&&x.defects.length===0&&
   x.identity>=threshold&&x.composition>=threshold&&x.continuity>=threshold
  );
  if(focusedStyle){mergeFocusedStyle(x,focusedStyle,styleThreshold);}
  const result=parseJudgment(x,threshold,styleThreshold);
  if(structure&&!structure.pass){
   result.pass=false;
   result.defects=[...new Set([...result.defects,...structure.defects])];
   result.repair=structure.raw.repair||result.repair||'Regenerate one coherent subject with no duplicated panels, people, text or unrelated content.';
  }
  result.styleOnlyFailure=Boolean(
   focusedStyle&&focusedStyle.style<styleThreshold&&contentAccepted&&(structure?.pass??true)
  );
 writeFileSync(report,JSON.stringify(result,null,2));
 return result;
 }finally{
  targetBoard?.cleanup();
  canonicalBoard.cleanup();
 }
}
export function sampleVideo(file:string,prefix:string,seconds:number){
 const fractions=cinematicEnabled()
  ?[.04,.13,.25,.38,.5,.62,.75,.87,.96]
  :[.06,.28,.5,.72,.94];
 return fractions.map((fraction,i)=>{
  const out=`${prefix}-${i}.jpg`;
  ff(['-ss',String(seconds*fraction),'-i',file,'-frames:v','1','-vf','scale=640:-2,format=yuvj420p','-q:v','2','-threads','1',out]);
  return out;
 });
}
export async function verifyOllamaModel(model=process.env.STUDIO_VISION_MODEL||'qwen3-vl:4b-instruct'){assertLocalModelName(model);const u=new URL(process.env.STUDIO_OLLAMA_URL||'http://127.0.0.1:11434');if(u.protocol!=='http:'||!['localhost','127.0.0.1','[::1]'].includes(u.hostname)){throw new Error('Ollama must be local');}const operation=productionControlSignal(5000);try{const r=await fetch(u.origin+'/api/tags',{cache:'no-store',signal:operation.signal,redirect:'error'});if(!r.ok){throw new Error('Ollama model list unavailable');}const j=await r.json();const row=j.models?.find((m:any)=>m.name===model||m.model===model);if(!row){throw new Error('Install local Ollama model: ollama pull '+model);}if(row.remote_host||row.remote_model||row.details?.remote_host||row.details?.remote_model||row.size===0){throw new Error('Ollama model is remote or has no local weights: '+model);}}catch(error){throw operation.controlError()??error;}finally{operation.dispose();}}
