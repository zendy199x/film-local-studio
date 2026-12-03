import { spawn, spawnSync } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { existsSync } from 'node:fs';
import { isAbsolute, resolve } from 'node:path';

export function loopbackURL(value) {
  const u = new URL(value);
  if (u.protocol !== 'http:' || !['127.0.0.1','localhost','[::1]'].includes(u.hostname) || u.username || u.password || u.pathname !== '/' || u.search || u.hash) throw new Error('Use a local HTTP origin only: '+value);
  return u.origin;
}
export function startupConfig(env=process.env) {
  const provider=env.STUDIO_PROVIDER||'hybrid';
  if (!['hybrid','phosphene','ollama'].includes(provider)) throw new Error('Invalid STUDIO_PROVIDER');
  const port=Number(env.STUDIO_PORT||4177), seconds=Number(env.STUDIO_STARTUP_WAIT_SECONDS||60);
  if (!Number.isInteger(port)||port<1024||port>65535||!Number.isInteger(seconds)||seconds<5||seconds>300) throw new Error('Invalid Studio port/startup timeout');
  const webUrl=env.STUDIO_WEB_URL?.trim()||'';
  if(webUrl){
    const url=new URL(webUrl);
    const loopback=url.protocol==='http:'&&['127.0.0.1','localhost','[::1]'].includes(url.hostname);
    if(!loopback&&url.protocol!=='https:')throw new Error('STUDIO_WEB_URL must use HTTPS for hosted deployments');
    if(url.username||url.password||url.hash)throw new Error('STUDIO_WEB_URL cannot contain credentials or a fragment');
  }
  return {provider,port,seconds,webUrl,comfyEnabled:env.STUDIO_ENABLE_COMFYUI==='1',comfy:loopbackURL(env.COMFYUI_URL||'http://127.0.0.1:8188'),comfyApp:env.STUDIO_COMFYUI_APP||'ComfyUI',ollama:loopbackURL(env.STUDIO_OLLAMA_URL||'http://127.0.0.1:11434'),phosphene:env.PHOSPHENE_URL?loopbackURL(env.PHOSPHENE_URL):'',vision:env.STUDIO_VISION_MODEL||'qwen3-vl:4b-instruct',director:env.STUDIO_DIRECTOR_MODEL||'qwen2.5:14b',openBrowser:env.STUDIO_OPEN_BROWSER!=='0',autostart:env.STUDIO_AUTOSTART_APPS!=='0',phospheneApp:env.STUDIO_PHOSPHENE_APP||'Phosphene',ollamaApp:env.STUDIO_OLLAMA_APP||'Ollama'};
}
export async function poll(probe,{seconds=60,interval=1000,now=Date.now,delay=sleep}={}) {
  const deadline=now()+seconds*1000;
  const attempt=async last=>{
    try{
      return await probe();
    }catch(error){
      if(now()>=deadline)throw new Error('Service not ready: '+String(error??last));
      await delay(Math.min(interval,Math.max(0,deadline-now())));
      return attempt(error);
    }
  };
  return attempt(undefined);
}
export async function tags(base) {
  const r=await fetch(loopbackURL(base)+'/api/tags',{signal:AbortSignal.timeout(3000),redirect:'error'});
  if(!r.ok){
    throw new Error('Ollama HTTP '+r.status);
  }
  const j=await r.json();
  if(!Array.isArray(j.models)){
    throw new TypeError('Invalid Ollama tags response');
  }
  return j.models.map(x=>x.name||x.model);
}
export function missingModels(config,models) {
  let required=[];
  if(config.provider==='hybrid')required=[config.vision];
  else if(config.provider==='ollama')required=[config.director];
  return required.filter(x=>!models.includes(x));
}
function trustedExecutable(name,configured){
  const candidates=[
    configured,
    ...(process.platform==='darwin'?['/opt/homebrew/bin/'+name,'/usr/local/bin/'+name]:[]),
    '/usr/bin/'+name
  ].filter(value=>typeof value==='string'&&value.length>0);
  return candidates.find(value=>isAbsolute(value)&&existsSync(value));
}
export function checkDependencies() {
  for(const name of ['ffmpeg','ffprobe']){
    const executable=trustedExecutable(
      name,
      name==='ffmpeg'?process.env.STUDIO_FFMPEG_BIN:process.env.STUDIO_FFPROBE_BIN
    );
    if(!executable){
      throw new Error(`Missing ${name}. Install with brew install ffmpeg or set its absolute binary path.`);
    }
    const result=spawnSync(executable,['-version'],{stdio:'ignore'});
    if(result.error||result.status!==0){
      throw new Error(`Missing ${name}. Install with brew install ffmpeg or set its absolute binary path.`);
    }
  }
}
function openApp(name) {
  if(process.platform!=='darwin')return false;
  const args=name.startsWith('/')?[name]:['-a',name];
  if(name.startsWith('/')&&!existsSync(resolve(name)))return false;
  return spawnSync('/usr/bin/open',args,{stdio:'ignore'}).status===0;
}
export async function ensureOllama(c,log=console.log) {
  let models;
  try{
    models=await tags(c.ollama);
  }catch{}
  if(models===undefined&&c.autostart&&process.platform==='darwin'){
    launchOllama(c,log);
  }
  models??=await poll(()=>tags(c.ollama),{seconds:c.seconds});
  const missing=missingModels(c,models);
  for(const model of missing)log('[Ollama] Missing required model: ollama pull '+model);
  if(c.provider==='hybrid'&&!models.includes(c.director))log('[Ollama] Optional director/revision: ollama pull '+c.director);
  return {state:missing.length?'missing':'ready',models,missing};
}
function launchOllama(c,log){
  if(openApp(c.ollamaApp)){
    log('[Ollama] Launch requested');
    return;
  }
  if(c.ollama!=='http://127.0.0.1:11434'&&c.ollama!=='http://localhost:11434'){
    return;
  }
  const executable=trustedExecutable('ollama',process.env.STUDIO_OLLAMA_BIN);
  if(!executable||spawnSync(executable,['--version'],{stdio:'ignore'}).error){
    return;
  }
  const child=spawn(executable,['serve'],{detached:true,stdio:'ignore'});
  child.on('error',error=>log('[Ollama] '+error.message));
  child.unref();
  log('[Ollama] CLI server launch requested (left running on exit)');
}
export async function ensurePhosphene(c,discover,log=console.log) {
  // Discovery validates the identity of the endpoint, not merely a listening port.
  let p;try{p=await discover();}catch{}
  if(!p&&c.autostart&&process.platform==='darwin')log(openApp(c.phospheneApp)?'[Phosphene] Launch requested':'[Phosphene] App not found. Install or set STUDIO_PHOSPHENE_APP.');
  p??=await poll(discover,{seconds:c.seconds});
  const s=await p.status();
  return {state:s.app_models?.locked||s.restart_busy_reason==='model_download'?'waiting':'ready',url:p.url,version:p.info.version,edition:p.info.edition};
}
export async function ensureComfy(c,log=console.log){
  const probe=async()=>{
    const response=await fetch(c.comfy+'/system_stats',{signal:AbortSignal.timeout(3000),redirect:'error'});
    if(!response.ok){
      throw new Error('ComfyUI HTTP '+response.status);
    }
    await response.json();
    return {state:'ready',url:c.comfy};
  };
  try{
    return await probe();
  }catch{}
  if(c.autostart&&process.platform==='darwin'){
    const message=openApp(c.comfyApp)
      ?'[ComfyUI] Launch requested'
      :'[ComfyUI] Start manually or set STUDIO_COMFYUI_APP';
    log(message);
  }
  return poll(probe,{seconds:c.seconds});
}
export async function readiness(c,discover,log=console.log) {
  const checks={};const run=async(key,fn)=>{try{checks[key]=await fn();}catch(e){checks[key]={state:'unavailable',message:String(e)};}log(`[${key}] ${JSON.stringify(checks[key])}`);};
  await Promise.all([c.provider!=='ollama'?run('phosphene',()=>ensurePhosphene(c,discover,log)):Promise.resolve(),c.provider!=='phosphene'?run('ollama',()=>ensureOllama(c,log)):Promise.resolve(),c.provider!=='ollama'&&c.comfyEnabled?run('comfyui',()=>ensureComfy(c,log)):Promise.resolve()]);
  return checks;
}
