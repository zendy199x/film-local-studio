import {execution} from './execution-profile.ts';
import {readFileSync,writeFileSync,renameSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {setTimeout as sleep} from 'node:timers/promises';
import type {Blueprint,Shot} from './contracts.ts';
import {generationSize} from './cinematic.ts';
import {productionControlSignal,sleepWithProductionControl} from './job-control.ts';

export function loopbackURL(value:string){
 const url=new URL(value);
 if(url.protocol!=='http:'||!['127.0.0.1','localhost','[::1]'].includes(url.hostname)||url.username||url.password||url.pathname!=='/'||url.search||url.hash){
  throw new Error('ComfyUI must use a local HTTP origin');
 }
 return url.origin;
}

export type MediaRoute='auto'|'phosphene'|'wan'|'multi';
export const routes:MediaRoute[]=['auto','phosphene','wan','multi'];
export const enabled=()=>execution().comfy;
export function aiUpscale(b:Blueprint){return b.upscaleMethod==='ai'||b.upscaleMethod==='auto'&&enabled()&&process.env.STUDIO_AUTO_AI_UPSCALE==='1';}
export function route(b:Blueprint):MediaRoute{return b.mediaRoute??'auto';}

export function eligible(s:Shot){
 return !s.dialogue&&!s.endKeyframe&&['regenerate','silent'].includes(s.soundMode||'native')&&!(s.engine==='ltx'&&process.env.STUDIO_AUTO_LORA==='1'&&s.cast.length===1);
}

export function usesWan(b:Blueprint,s:Shot,attempt:number){
 if(!eligible(s)){return false;}
 const selected=route(b),index=b.shots.findIndex(item=>item.id===s.id);
 if(s.cinematic?.transition==='continuous'||b.shots[index+1]?.cinematic?.transition==='continuous'){return false;}
 if(selected==='auto'&&(s.direction?.matchPrevious||index>=0&&b.shots[index+1]?.direction?.matchPrevious)){return false;}
 if(selected==='wan'){return true;}
 if(selected==='multi'){return attempt%2===0;}
 return selected==='auto'&&enabled()&&/wide|establish|tracking|aerial|landscape/i.test(s.framing+' '+s.camera)&&attempt%2===0;
}

export function requiresWan(b:Blueprint){return b.shots.some(shot=>usesWan(b,shot,1)||usesWan(b,shot,2));}
export function comfyConfig(){
 return {
  url:loopbackURL(process.env.COMFYUI_URL||'http://127.0.0.1:8188'),
  unet:process.env.COMFYUI_WAN_UNET||'wan2.2_ti2v_5B_fp16.safetensors',
  clip:process.env.COMFYUI_WAN_CLIP||'umt5_xxl_fp8_e4m3fn_scaled.safetensors',
  vae:process.env.COMFYUI_WAN_VAE||'wan2.2_vae.safetensors',
  upscaler:process.env.COMFYUI_UPSCALE_MODEL||'RealESRGAN_x2plus.pth'
 };
}

export const negative='identity drift, inconsistent costume, extra limbs or fingers, warped anatomy, flickering textures, unstable geometry, duplicated subjects, subtitles, watermark, abrupt jump cuts, flat cutout, low detail, unintended frozen movement';

export function wanGraph(b:Blueprint,image:string,prompt:string,seconds:number,seed:number){
 const config=comfyConfig(),size=generationSize(b),width=Math.ceil(size.width/32)*32,height=Math.ceil(size.height/32)*32;
 const node=(class_type:string,inputs:Record<string,unknown>)=>({class_type,inputs});
 return {
  '1':node('UNETLoader',{unet_name:config.unet,weight_dtype:'default'}),
  '2':node('CLIPLoader',{clip_name:config.clip,type:'wan',device:'default'}),
  '3':node('VAELoader',{vae_name:config.vae}),
  '4':node('LoadImage',{image}),
  '5':node('CLIPTextEncode',{clip:['2',0],text:prompt}),
  '6':node('CLIPTextEncode',{clip:['2',0],text:negative}),
  '7':node('ModelSamplingSD3',{model:['1',0],shift:8}),
  '8':node('Wan22ImageToVideoLatent',{vae:['3',0],start_image:['4',0],width,height,length:Math.ceil(seconds*24/4)*4+1,batch_size:1}),
  '9':node('KSampler',{model:['7',0],positive:['5',0],negative:['6',0],latent_image:['8',0],seed,steps:b.quality==='high'?30:20,cfg:5,sampler_name:'uni_pc',scheduler:'simple',denoise:1}),
  '10':node('VAEDecode',{samples:['9',0],vae:['3',0]}),
  '11':node('CreateVideo',{images:['10',0],fps:24}),
  '12':node('SaveVideo',{video:['11',0],filename_prefix:'studio/wan',format:'mp4',codec:'h264'})
 };
}

export function upscaleGraph(image:string){
 const config=comfyConfig();
 return {
  '1':{class_type:'LoadImage',inputs:{image}},
  '2':{class_type:'UpscaleModelLoader',inputs:{model_name:config.upscaler}},
  '3':{class_type:'ImageUpscaleWithModel',inputs:{upscale_model:['2',0],image:['1',0]}},
  '4':{class_type:'SaveImage',inputs:{images:['3',0],filename_prefix:'studio/upscale'}}
 };
}

export type ComfyGraph=Record<string,{class_type:string;inputs:Record<string,unknown>}>;

function graphInputError(node:ComfyGraph[string],inputs:Record<string,any>,key:string,value:unknown){
 if(!(key in inputs)){
  if(node.class_type==='SaveVideo'&&key==='codec'&&inputs.format?.[0]==='DYNAMIC_COMBO'){return null;}
  return `${node.class_type} unsupported input ${key}`;
 }
 const options=inputs[key]?.[0];
 if(key!=='image'&&Array.isArray(options)&&typeof value==='string'&&!options.includes(value)){
  return `${node.class_type} missing/unsupported ${key}: ${value}`;
 }
 return null;
}

function graphNodeErrors(node:ComfyGraph[string],spec:any){
 if(!spec){return ['Missing node '+node.class_type];}
 const required=spec.input?.required||{};
 const inputs={...required,...spec.input?.optional};
 const missing=Object.keys(required).filter(key=>!(key in node.inputs)).map(key=>`${node.class_type} missing required input ${key}`);
 const invalid=Object.entries(node.inputs).map(([key,value])=>graphInputError(node,inputs,key,value)).filter((value):value is string=>value!==null);
 return [...missing,...invalid];
}

export function checkGraph(graph:ComfyGraph,info:any){
 return [...new Set(Object.values(graph).flatMap(node=>graphNodeErrors(node,info[node.class_type])))];
}

function requestPayload(body:unknown){
 if(body===undefined||body instanceof FormData){return body;}
 return JSON.stringify(body);
}

function requestSettings(body:unknown,signal:AbortSignal){
 const form=body instanceof FormData;
 return {
  method:body===undefined?'GET':'POST',
  cache:'no-store' as RequestCache,
  headers:body===undefined||form?undefined:{'content-type':'application/json'},
  body:requestPayload(body),
  signal,
  redirect:'error' as RequestRedirect
 };
}

function historyOutput(history:any,node:string,extensions:RegExp){
 const output=history.outputs?.[node]||{};
 return Object.values(output).flat().filter((file:any)=>typeof file?.filename==='string'&&file.type==='output'&&extensions.test(file.filename)) as any[];
}

export class ComfyUI {
 url:string;
 constructor(url=comfyConfig().url){this.url=loopbackURL(url);}

 async request(path:string,body?:unknown,timeout=15000){
  const operation=productionControlSignal(timeout);
  try{
   const response=await fetch(this.url+path,requestSettings(body,operation.signal));
   if(!response.ok){throw new Error(`ComfyUI ${path}: HTTP ${response.status} ${(await response.text()).slice(0,1500)}`);}
   return response;
  }catch(error){
   throw operation.controlError()??error;
  }finally{
   operation.dispose();
  }
 }

 async json(path:string,body?:unknown,timeout?:number){return (await this.request(path,body,timeout)).json();}
 async inspect(graph:ComfyGraph){return checkGraph(graph,await this.json('/object_info',undefined,30000));}

 async idle(){
  const queue=await this.json('/queue');
  if(!Array.isArray(queue.queue_running)||!Array.isArray(queue.queue_pending)){throw new TypeError('Invalid ComfyUI queue');}
  if(queue.queue_running.length||queue.queue_pending.length){throw new Error('ComfyUI busy: finish other workflows first');}
 }

 async upload(file:string){
  const form=new FormData();
  form.append('image',new Blob([readFileSync(file)],{type:'image/png'}),randomUUID()+'.png');
  form.append('type','input');
  form.append('subfolder','studio');
  const result=await this.json('/upload/image',form,120000);
  if(typeof result.name!=='string'||result.type!=='input'){throw new TypeError('Unexpected ComfyUI upload response');}
  return [result.subfolder,result.name].filter(Boolean).join('/');
 }

 async submit(graph:ComfyGraph){
  const result=await this.json('/prompt',{prompt:graph,client_id:randomUUID()});
  if(typeof result.prompt_id!=='string'||!result.prompt_id){throw new TypeError('No ComfyUI prompt ID; reconcile queue');}
  return result.prompt_id;
 }

 private async waitForOutput(id:string,node:string,extensions:RegExp,deadline:number):Promise<any>{
  if(Date.now()>=deadline){throw new Error('ComfyUI wait timeout; do not resubmit until reconciled: '+id);}
  const history=(await this.json('/history/'+encodeURIComponent(id)))[id];
  if(history){
   if(history.status?.status_str==='error'){throw new Error('ComfyUI execution failed: '+JSON.stringify(history.status).slice(0,1800));}
   if(history.status?.completed){
    const files=historyOutput(history,node,extensions);
    if(files.length!==1){throw new Error('Expected one ComfyUI output from node '+node);}
    return files[0];
   }
  }
  await sleepWithProductionControl(Number(process.env.COMFYUI_POLL_MS||1000));
  return this.waitForOutput(id,node,extensions,deadline);
 }

 wait(id:string,node='12',extensions=/\.(mp4|webm|mov)$/i){
  return this.waitForOutput(id,node,extensions,Date.now()+Number(process.env.COMFYUI_TIMEOUT_MS||14400000));
 }

 async cancel(id:string){
  const queue=await this.json('/queue');
  const running=queue.queue_running?.some((row:any)=>row?.[1]===id);
  const queued=queue.queue_pending?.some((row:any)=>row?.[1]===id);
  if(running){await this.json('/interrupt',{});return {cancelled:true,id,running:true};}
  if(queued){await this.json('/queue',{delete:[id]});return {cancelled:true,id,queued:true};}
  return {cancelled:false,id,reason:'job-not-active'};
 }

 async download(file:any,dest:string){
  const query=new URLSearchParams({filename:file.filename,subfolder:file.subfolder||'',type:'output'});
  const response=await this.request('/view?'+query,undefined,120000);
  const bytes=Buffer.from(await response.arrayBuffer());
  if(!bytes.length){throw new Error('Empty ComfyUI output');}
  writeFileSync(dest+'.part',bytes);
  renameSync(dest+'.part',dest);
 }

 private async waitForIdle(attempt:number):Promise<void>{
  try{
   await this.idle();
  }catch(error){
   if(attempt>=9){throw error;}
   await sleep(500);
   return this.waitForIdle(attempt+1);
  }
 }

 async unload(){
  await this.waitForIdle(0);
  await this.request('/free',{unload_models:true,free_memory:true});
 }
}
