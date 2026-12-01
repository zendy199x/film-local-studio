import { readFileSync, writeFileSync, mkdtempSync, rmSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { cinematicEnabled } from "./cinematic.ts";
import { ff } from './media.ts';
import {visionJudgmentSchema} from './ollama-schemas.ts';
import {productionControlSignal} from './job-control.ts';
export type Judgment={pass:boolean;identity:number;style:number;composition:number;continuity:number;defects:string[];repair:string};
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
export async function ollama(prompt:string, images:string[]=[], model=process.env.STUDIO_VISION_MODEL||'qwen2.5vl:7b',schema?:Record<string,unknown>){
 assertLocalModelName(model);
 const u=new URL(process.env.STUDIO_OLLAMA_URL||'http://127.0.0.1:11434');if(u.protocol!=='http:'||!['localhost','127.0.0.1','[::1]'].includes(u.hostname)){throw new Error('Ollama must be local');}
 await verifyOllamaModel(model);
 const board=visionContactSheet(images);
 try{
  const content=board.count>1?`${prompt}\n\nThe attached image is a single row-major contact sheet containing ${board.count} source images in the exact original input order. Refer to them as tiles 1 through ${board.count}; never assume the model received separate image encodings.`:prompt;
  const operation=productionControlSignal(900000);
  try{
   const r=await fetch(u.origin+'/api/chat',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({model,stream:false,format:schema??'json',keep_alive:0,options:{temperature:0,num_ctx:16384},messages:[{role:'user',content,images:board.images.map(p=>readFileSync(p).toString('base64'))}]}),signal:operation.signal,redirect:'error'});
   if(!r.ok){throw new Error('Ollama: '+await r.text());}
   const data=await r.json();
   if(typeof data.message?.content==='string'){return JSON.parse(data.message.content);}
   if(data.message?.content&&typeof data.message.content==='object'){return data.message.content;}
   throw new Error('Ollama returned no structured JSON content');
  }catch(error){
   throw operation.controlError()??error;
  }finally{
   operation.dispose();
  }
 }finally{board.cleanup();}
}
export function parseJudgment(x:any,threshold:number):Judgment{for(const k of ['identity','style','composition','continuity']){if(typeof x[k]!=='number'||!Number.isFinite(x[k])||x[k]<0||x[k]>1){throw new Error('Invalid vision score '+k);}}if(!Array.isArray(x.defects)||x.defects.some((d:any)=>typeof d!=='string')||typeof x.repair!=='string'||typeof x.pass!=='boolean'){throw new Error('Invalid vision response');}return {...x,pass:x.pass&&x.defects.length===0&&['identity','style','composition','continuity'].every(k=>x[k]>=threshold)};}
export async function review(targets:string[],refs:string[],description:string,threshold:number,report:string,context:string[]=[]){const x=await ollama(`You are a strict animated film continuity and artifact reviewer. First ${refs.length} source images are labeled-by-order canonical references; next ${context.length} are context-only images (prior shot or approved style sample), remaining ${targets.length} are candidate frames in exact chronological order. Context-only images establish artistic medium, shape grammar and material finish, not required character, pose, composition, location or lighting, except when the Expected instruction explicitly identifies a recurring character, wardrobe or location. Canonical outfit references may intentionally differ from the new outfit when the Expected instruction explicitly calls for a wardrobe change. Never demand that unrelated subjects look alike. Evaluate candidates against the film-wide style and compare style coherence with context; reject unmotivated medium changes, material drift or plastic/photoreal rendering when the selected art direction excludes them. Expected: ${description}. If there are zero canonical references, assess the written description rather than invent a face match; identity means fidelity to the described subject. Inspect every candidate in sequence for extra or missing limbs, hands, fingers, eyes, ears, tails, teeth, props, people, accessories or background objects; duplicated limbs/faces; detached contact; impossible joints; face/body swapping; elastic morphing; silhouette or material drift; flicker; texture crawling; ghosting; object-count jumps; and unexplained costume/prop/location resets. One artifact in one temporal tile is enough to reject the whole candidate. Check face/hair/body, wardrobe, prop state, geography, style, framing, visible support/contact, plausible balance, spatial relationships, anticipation and reaction. Flag only observable contradictions; do not infer unseen physics or treat sampled frames as proof of physical correctness. Assess expressive silhouette, visible emotional reaction when requested, motivated staging, readable hands and eye lines. Reject distracting unintended text, logos, captions or watermark-like marks, but do not penalize intentional quiet holds. Assess readable action, intended start/end state, gaze and prop contact, and avoid a still photo with only camera movement when acting is expected. Score each dimension independently (1 excellent, 0.8 clearly suitable, 0.5 material mismatch, 0 unusable); never inflate scores to pass. For cinematic realism check believable lighting/contact shadows, spatial depth, natural expressive pose, consistent material, and avoid a flat paper-cutout look when the intended style is three-dimensional. Never claim you can hear audio or judge exact lip sync from stills. If unsure mark fail. Return JSON only. Defects list only blocking problems and name the affected tile/frame when possible.`,[...refs,...context,...targets],process.env.STUDIO_VISION_MODEL||'qwen2.5vl:7b',visionJudgmentSchema as unknown as Record<string,unknown>);const result=parseJudgment(x,threshold);writeFileSync(report,JSON.stringify(result,null,2));return result;}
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
export async function verifyOllamaModel(model=process.env.STUDIO_VISION_MODEL||'qwen2.5vl:7b'){assertLocalModelName(model);const u=new URL(process.env.STUDIO_OLLAMA_URL||'http://127.0.0.1:11434');if(u.protocol!=='http:'||!['localhost','127.0.0.1','[::1]'].includes(u.hostname)){throw new Error('Ollama must be local');}const operation=productionControlSignal(5000);try{const r=await fetch(u.origin+'/api/tags',{cache:'no-store',signal:operation.signal,redirect:'error'});if(!r.ok){throw new Error('Ollama model list unavailable');}const j=await r.json();const row=j.models?.find((m:any)=>m.name===model||m.model===model);if(!row){throw new Error('Install local Ollama model: ollama pull '+model);}if(row.remote_host||row.remote_model||row.details?.remote_host||row.details?.remote_model||row.size===0){throw new Error('Ollama model is remote or has no local weights: '+model);}}catch(error){throw operation.controlError()??error;}finally{operation.dispose();}}
