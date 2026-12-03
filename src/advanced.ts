import {videoEncoding} from './output.ts';
import {existsSync, readFileSync, mkdirSync, mkdtempSync, readdirSync, rmSync} from 'node:fs';
import {join, resolve, basename, dirname} from 'node:path';
import {spawnSync} from 'node:child_process';
import type {Blueprint,Shot} from './contracts.ts';
import type {Phosphene} from './phosphene.ts';
import * as media from './media.ts';
import {execution} from './execution-profile.ts';
export type {Provider} from './execution-profile.ts';
export function provider(){return execution().provider;}
export function applyProvider(b:Blueprint):Blueprint {
 if(provider()==='ollama'){return b;}
 const configured=process.env.STUDIO_IMAGE_ENGINE?.trim();
 if(configured&&!['flux3','h3image','mflux','auto'].includes(configured)){
  throw new Error('Invalid STUDIO_IMAGE_ENGINE; use flux3, h3image, mflux or auto.');
 }
 const selected={
  ...b,
  ...(configured?{imageEngine:configured as Blueprint['imageEngine']}:{})
 };
 return provider()==='phosphene'
  ?{...selected,review:{...selected.review,mode:'technical',attempts:selected.review?.attempts||3,threshold:selected.review?.threshold||.75}}
  :selected;
}
export function allowLive(){if(provider()==='ollama'){throw new Error('Ollama-only supports planning, revision and mock, not live media generation. Set STUDIO_PROVIDER=hybrid or phosphene and start Phosphene.');}}
export function allowOllama(){if(provider()==='phosphene'){throw new Error('Phosphene-only: paste a ChatGPT blueprint/patch instead, or switch STUDIO_PROVIDER=hybrid.');}}
export type MotionMethod='repeat'|'optical'|'rife';
export function motionMethod():MotionMethod {const v=process.env.STUDIO_INTERPOLATION||'optical';if(!['repeat','optical','rife'].includes(v)){throw new Error('Invalid STUDIO_INTERPOLATION');}return v as MotionMethod;}
export function rifeConfig(){const bin=process.env.STUDIO_RIFE_BIN,model=process.env.STUDIO_RIFE_MODEL;if(!bin||!model||!existsSync(bin)||!existsSync(model)){throw new Error('Install RIFE ncnn Vulkan and set STUDIO_RIFE_BIN and STUDIO_RIFE_MODEL to absolute paths.');}return {bin,model};}
// Per-shot interpolation only: never synthesize frames across a film cut.
export function interpolateRife(src:string,dest:string,b:Blueprint,s:Shot){const {bin,model}=rifeConfig();const dir=mkdtempSync(join(dirname(dest),'.rife-'));const input=join(dir,'in'),out=join(dir,'out');mkdirSync(input);mkdirSync(out);try{const native=Number(media.probe(src).streams.find((x:any)=>x.codec_type==='video').avg_frame_rate.split('/')[0])/Number(media.probe(src).streams.find((x:any)=>x.codec_type==='video').avg_frame_rate.split('/')[1]);if(!Number.isFinite(native)||native<=0){throw new Error('Invalid input FPS');}if(b.fps<=native){media.ff(['-i',src,'-an','-vf',`scale=${b.width}:${b.height}:flags=lanczos:force_original_aspect_ratio=decrease:force_divisible_by=2,pad=${b.width}:${b.height}:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=${b.fps},format=yuv420p`,'-frames:v',String(Math.round(s.seconds*b.fps)),...videoEncoding(b.quality),dest]);media.verify(dest,'video',s.seconds);return;}media.ff(['-i',src,'-an','-t',String(s.seconds),'-vf',`fps=${native}`,'-threads','1',join(input,'%08d.png')]);const count=Math.round(s.seconds*b.fps);media.run(bin,['-i',input,'-o',out,'-n',String(count),'-m',model,'-f','%08d.png','-j','1:1:1']);const files=readdirSync(out).filter(x=>/^\d{8}\.png$/.test(x)).sort((left,right)=>left.localeCompare(right));if(files.length!==count){throw new Error(`RIFE returned ${files.length} frames, expected ${count}`);}media.ff(['-framerate',String(b.fps),'-start_number',String(Number(files[0].slice(0,8))),'-i',join(out,'%08d.png'),'-vf',`scale=${b.width}:${b.height}:flags=lanczos:force_original_aspect_ratio=decrease:force_divisible_by=2,pad=${b.width}:${b.height}:(ow-iw)/2:(oh-ih)/2,setsar=1,format=yuv420p`,'-frames:v',String(count),...videoEncoding(b.quality),dest]);media.verify(dest,'video',s.seconds);}finally{rmSync(dir,{recursive:true,force:true});}}
export function trainingEnabled(){return process.env.STUDIO_AUTO_LORA==='1';}
export function triggerFor(project:string,char:string){const {createHash}=requireHash();return 'studio'+createHash('sha256').update(project+':'+char).digest('hex').slice(0,12).replace(/\d/g,(d:string)=>'klmnopqrst'[Number(d)])+'trn';}
import * as crypto from 'node:crypto';
function requireHash(){return crypto;}
export async function uploadTraining(ph:Phosphene,images:string[],onProgress:(id:string,index:number)=>void){
 if(images.length<15||images.length>500){throw new Error('Character training requires 15–500 curated images');}
 const upload=async(dataset:string,index:number):Promise<string>=>{
  if(index>=images.length){return dataset;}
  const form=new FormData();
  if(dataset){form.append('job_id',dataset);}
  const bytes=readFileSync(images[index]);
  if(bytes.length>31*1024*1024){throw new Error('Training image too large');}
  form.append('file',new Blob([bytes]),basename(images[index]));
  const result=await ph.request('/train/upload',form,120000);
  if(typeof result.train_job_id!=='string'||dataset&&result.train_job_id!==dataset){throw new Error('Unexpected training dataset response');}
  onProgress(result.train_job_id,index+1);
  return upload(result.train_job_id,index+1);
 };
 return upload('',0);
}
export function trainedAdapter(rows:any,trigger:string){const c=rows?.characters?.find((x:any)=>x.id===trigger||x.trigger===trigger);if(!c||typeof c.face_lora_path!=='string'||c.adapter_verdict!=='ok'){throw new Error('Character LoRA not available or identity verdict is not ok: '+trigger);}return {trigger,path:c.face_lora_path};}
export type H3SpeedLane='best'|'flex'|'tristep'|'turbo';
export type ResolvedH3Speed={
    lane:H3SpeedLane;
    adaptive:boolean;
    reason:string;
    h3_flex:'0'|'1';
    h3_tristep:'0'|'1';
    h3_turbo:'0'|'1';
    h3_v13:'0'|'1';
};
type ConfiguredH3Speed='auto'|H3SpeedLane;
function configuredH3Speed(s:Shot):ConfiguredH3Speed{
    const configured=(s.h3Speed||process.env.STUDIO_H3_SPEED||'auto') as ConfiguredH3Speed;
    if(!['auto','best','flex','tristep','turbo'].includes(configured)){
        throw new Error('Unsupported H3 speed');
    }
    if((s.dialogue||s.endKeyframe)&&configured!=='auto'&&configured!=='best'){
        throw new Error('Use Best for audio-driven dialogue or keyframes; draft speed compatibility not assumed');
    }
    return configured;
}
function autoH3Lane(s:Shot,status:any,attempt:number):{lane:H3SpeedLane;reason:string}{
    const safeFast=!s.dialogue&&!s.endKeyframe&&s.cinematic?.transition!=='continuous';
    if(attempt===1&&safeFast&&status?.h3?.tristep?.available===true){
        return {lane:'tristep',reason:'Adaptive take 1: installed High Fast 3-step adapter; strict QA still gates the result.'};
    }
    if(!safeFast){return {lane:'best',reason:'Audio, keyframe or continuous motion requires the full-quality Best lane.'};}
    if(attempt>1){return {lane:'best',reason:'Adaptive fallback: the first fast take did not pass strict QA.'};}
    return {lane:'best',reason:'Fast adapter was not advertised; capability-safe Best fallback.'};
}
function validateExplicitH3Lane(configured:ConfiguredH3Speed,lane:H3SpeedLane,status:any){
    if(configured!=='auto'&&lane!=='best'&&status){
        const capability=status?.h3?.[lane];
        if(capability?.available!==true&&capability?.supported!==true){
            throw new Error(`H3 ${lane} speed is not advertised by this installation`);
        }
    }
}
export function resolveH3Speed(s:Shot,status?:any,attempt=1):ResolvedH3Speed{
    const configured=configuredH3Speed(s);
    const adaptive=configured==='auto';
    const selected=adaptive
        ?autoH3Lane(s,status,attempt)
        :{lane:configured as H3SpeedLane,reason:'Explicit H3 lane'};
    validateExplicitH3Lane(configured,selected.lane,status);
    const requested=process.env.STUDIO_H3_TURBO_V13||'auto';
    const useV13=selected.lane==='best'&&(requested==='1'||requested==='auto'&&status?.h3?.v13?.available===true);
    return {
        lane:selected.lane,
        adaptive,
        reason:selected.reason,
        h3_flex:selected.lane==='flex'?'1':'0',
        h3_tristep:selected.lane==='tristep'?'1':'0',
        h3_turbo:selected.lane==='turbo'?'1':'0',
        h3_v13:useV13?'1':'0'
    };
}
export function h3Speed(s:Shot,status?:any,attempt=1){
    const resolved=resolveH3Speed(s,status,attempt);
    return {
        h3_flex:resolved.h3_flex,
        h3_tristep:resolved.h3_tristep,
        h3_turbo:resolved.h3_turbo,
        h3_v13:resolved.h3_v13
    };
}
// Optional independent phoneme/viseme evaluator; no fabricated score. A real local evaluator must implement this contract.
export function phonemeGate(video:string,audio:string,text:string,report:string,seconds:number){const bin=process.env.STUDIO_PHONEME_EVALUATOR;if(!bin||!existsSync(bin)){throw new Error('Set STUDIO_PHONEME_EVALUATOR to an installed local executable implementing docs/ADVANCED.md');}const r=spawnSync(bin,['--video',resolve(video),'--audio',resolve(audio),'--text',text,'--output',resolve(report)],{encoding:'utf8',timeout:1800000,maxBuffer:1024*1024});if(r.error||r.status!==0){throw new Error('Phoneme evaluator failed: '+(r.error||r.stderr));}const x=JSON.parse(readFileSync(report,'utf8'));return validatePhonemes(x,seconds);}
export function validatePhonemes(x:any,seconds:number){if(x?.schemaVersion!==1||x.method!=='phoneme-viseme'||!Array.isArray(x.phones)||!x.phones.length||typeof x.pass!=='boolean'){throw new Error('Invalid phoneme/viseme report');}let last=0;for(const p of x.phones){if(typeof p.phone!=='string'||!p.phone||![p.start,p.end,p.visemeStart,p.confidence].every(Number.isFinite)||p.start<last-.001||p.end<=p.start||p.end>seconds+.05||p.visemeStart<0||p.visemeStart>seconds||p.confidence<0||p.confidence>1){throw new Error('Invalid phoneme timestamps or confidence');}last=p.end;}const threshold=Number(process.env.STUDIO_MAX_VISEME_ERROR_MS||120);if(!Number.isFinite(threshold)||threshold<=0||threshold>300){throw new Error('Invalid viseme threshold');}const maxError=Math.max(...x.phones.map((p:any)=>Math.abs(p.visemeStart-p.start)*1000));return {...x,maxErrorMs:maxError,pass:x.pass&&maxError<=threshold&&x.phones.every((p:any)=>p.confidence>=.7)};}
export const addonMatrix=[['Character training','Automatic opt-in for single-character LTX shots'],['H3 Flex','Shot speed selector'],['H3 Tri-step','Shot speed selector'],['H3 Turbo','Shot speed selector; Phosphene chooses installed variant'],['H3 Turbo 1.3','Runner-managed Best/High variant; no independent pin'],['Live preview','Phosphene progress via status; native preview remains in Phosphene'],['Prompt helper','Native Phosphene planner/enhance; external ChatGPT alternative'],['Ingredients','Manual in Phosphene; no verified form contract'],['Control','Manual in Phosphene; requires guide clip'],['Colorize','Manual in Phosphene; requires monochrome clip'],['Upscale & Face Fix','Manual in Phosphene; identity can drift'],['H3 Restyle','Automated pinned local BF16 pipeline after H3 Image; one-GPU and identity-preserving'],['H3 Flex Turbo','Excluded: Pro'],['H3 References','Excluded: Pro']];
