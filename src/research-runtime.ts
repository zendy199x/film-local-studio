import {spawnSync} from 'node:child_process';
import {existsSync,readFileSync,writeFileSync,renameSync} from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import * as media from './media.ts';
const script=fileURLToPath(new URL('../scripts/research-qa.py',import.meta.url));
export function researchPolicy(){return Object.fromEntries(['STUDIO_MOTION_QA','STUDIO_STRICT_MOTION_QA','STUDIO_LIPSYNC_QA','STUDIO_LIPSYNC_MIN_CORRELATION','STUDIO_DINO_MODEL','STUDIO_RESEARCH_PYTHON','STUDIO_MMAUDIO_BIN','STUDIO_SEEDVR2_BIN','STUDIO_ADAPTIVE_ROUTING','STUDIO_MMAUDIO_ROOT','STUDIO_MMAUDIO_PYTHON','STUDIO_SEEDVR2_ROOT','STUDIO_SEEDVR2_PYTHON','STUDIO_SEEDVR2_MODEL_DIR','STUDIO_SEEDVR2_DIT_MODEL','STUDIO_SEEDVR2_RESOLUTION'].map(k=>[k,process.env[k]||'']));}
function execute(bin:string,args:string[]){const r=spawnSync(bin,args,{encoding:'utf8',timeout:3600000,maxBuffer:4*1024*1024,env:{...process.env,HF_HUB_OFFLINE:'1',TRANSFORMERS_OFFLINE:'1',HF_DATASETS_OFFLINE:'1'}});if(r.error||r.status!==0){throw new Error('Local research tool failed: '+String(r.error||r.stderr).slice(-1800));}}
export function motionDiagnostics(video:string,prefix:string){
 if(process.env.STUDIO_MOTION_QA!=='1'){return null;}
 const output=prefix+'-motion.json';
 execute(process.env.STUDIO_RESEARCH_PYTHON||'python3',[script,'motion','--video',video,'--output',output]);
 const report=JSON.parse(readFileSync(output,'utf8'));
 if(typeof report.pass!=='boolean'||!Array.isArray(report.blockingSpikes)){
  throw new TypeError('Invalid motion QA report: '+output);
 }
 return report;
}
export function lipSyncDiagnostics(video:string,prefix:string){
 if(process.env.STUDIO_LIPSYNC_QA!=='1'){return null;}
 const output=prefix+'-lipsync.json';
 execute(process.env.STUDIO_RESEARCH_PYTHON||'python3',[script,'lipsync','--video',video,'--output',output]);
 const report=JSON.parse(readFileSync(output,'utf8'));
 if(report.pass!==null&&typeof report.pass!=='boolean'){
  throw new TypeError('Invalid lip-sync QA report: '+output);
 }
 if(report.blocking!==true&&report.blocking!==false){
  throw new TypeError('Invalid lip-sync blocking flag: '+output);
 }
 return report;
}
export function motionGateRepair(report:any){
 if(report?.pass!==false){return '';}
 const times=Array.isArray(report.blockingSpikes)
  ?report.blockingSpikes.map(Number).filter(Number.isFinite)
  :[];
 return 'Keep every frame temporally stable; remove sudden local morphing, duplicated detail, geometry jumps or flicker'+
  (times.length?' at '+times.join(', ')+' seconds':'')+'.';
}
export function researchDiagnostics(video:string,targets:string[],refs:string[],prefix:string,includeMotion=true){
 const motion=includeMotion?motionDiagnostics(video,prefix):null;
 const python=process.env.STUDIO_RESEARCH_PYTHON||'python3';
 if(process.env.STUDIO_DINO_MODEL&&targets.length&&refs.length){
  execute(python,[script,'dino','--model',resolve(process.env.STUDIO_DINO_MODEL),'--targets',...targets,'--refs',...refs,'--output',prefix+'-dino.json']);
 }
 return {motion,dinoPath:process.env.STUDIO_DINO_MODEL?prefix+'-dino.json':null};
}
// Explicitly configured, trusted local executables; no shell, remote URL or implicit fallback.
export function localMediaTool(kind:'MMAUDIO'|'SEEDVR2',input:string,output:string,seconds:number,prompt:string){const bin=process.env['STUDIO_'+kind+'_BIN'];if(!bin||!existsSync(bin)){throw new Error('Configure local executable for '+kind);}if(existsSync(output)){throw new Error('Research output exists; inspect before rerun: '+output);}const pending=output+'.pending.'+(kind==='MMAUDIO'?'wav':'mp4');if(existsSync(pending)){throw new Error('Pending research output requires reconciliation');}execute(resolve(bin),['--input',resolve(input),'--output',resolve(pending),'--seconds',String(seconds),'--prompt',prompt]);media.verify(pending,kind==='MMAUDIO'?'audio':'video',seconds);if(Math.abs(media.duration(pending)-seconds)>.2){throw new Error(kind+' duration mismatch');}if(kind==='MMAUDIO'&&!media.soundReview(pending,seconds).pass){throw new Error('MMAudio output silent');}if(kind==='SEEDVR2'&&!media.pictureReview(pending,seconds,false).pass){throw new Error('SeedVR2 picture rejected');}renameSync(pending,output);}
export type ControlToolRequest={image:string;control:string;role:string;output:string;seconds:number;prompt:string;width:number;height:number;fps:number;audio?:string};
export function localControlTool(request:ControlToolRequest){
 const {image,control,role,output,seconds,prompt,width,height,fps,audio}=request;
 const bin=process.env.STUDIO_CONTROL_ADAPTER;
 if(!bin||!existsSync(bin)){throw new Error('Configure STUDIO_CONTROL_ADAPTER to a trusted local executable implementing the control-reference contract');}
 if(existsSync(output)){throw new Error('Control output exists; inspect before rerun: '+output);}
 const pending=output+'.pending.mp4';if(existsSync(pending)){throw new Error('Pending control output requires reconciliation');}
 execute(resolve(bin),['--image',resolve(image),'--control',resolve(control),'--role',role,'--output',resolve(pending),'--seconds',String(seconds),'--prompt',prompt,'--width',String(width),'--height',String(height),'--fps',String(fps),...(audio?['--audio',resolve(audio)]:[])]);
 media.verify(pending,'video',seconds);media.verify(pending,'audio',seconds);
 if(Math.abs(media.duration(pending)-seconds)>.2){throw new Error('Control adapter duration mismatch');}
 renameSync(pending,output);
}
export type RouteSample={engine:'wan'|'phosphene';pass:boolean;ms:number};
export function preferredRoute(samples:RouteSample[]):'wan'|'phosphene'{const stats=(e:RouteSample['engine'])=>{const rows=samples.filter(r=>r.engine===e);return {n:rows.length,rate:rows.filter(r=>r.pass).length/Math.max(1,rows.length)}};const w=stats('wan'),p=stats('phosphene');return w.n>=3&&p.n>=3&&w.rate>p.rate+.2?'wan':'phosphene';}
export function recordRoute(file:string,sample:RouteSample){const old:RouteSample[]=existsSync(file)?JSON.parse(readFileSync(file,'utf8')):[];writeFileSync(file+'.tmp',JSON.stringify([...old,sample].slice(-100)));renameSync(file+'.tmp',file);}
