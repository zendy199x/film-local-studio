import {AsyncLocalStorage} from 'node:async_hooks';
export type Provider='hybrid'|'phosphene'|'ollama';
export type ExecutionProfile={provider:Provider;comfy:boolean};
const context=new AsyncLocalStorage<ExecutionProfile>();
export function defaultExecution():ExecutionProfile{
 const p=process.env.STUDIO_PROVIDER||'hybrid';
 if(!['hybrid','phosphene','ollama'].includes(p)){throw new Error('STUDIO_PROVIDER must be hybrid, phosphene or ollama');}
 return {provider:p as Provider,comfy:p!=='ollama'&&process.env.STUDIO_ENABLE_COMFYUI==='1'};
}
export function parseExecution(value:unknown):ExecutionProfile{
 if(value===undefined){return defaultExecution();}
 if(!value||typeof value!=='object'||Array.isArray(value)){throw new Error('Invalid execution profile');}
 const x=value as Record<string,unknown>;
 if(typeof x.provider!=='string'||!['hybrid','phosphene','ollama'].includes(x.provider)||typeof x.comfy!=='boolean'||x.provider==='ollama'&&x.comfy){throw new Error('Invalid provider combination. Ollama alone supports planning only.');}
 return {provider:x.provider as Provider,comfy:x.comfy};
}
export function execution(){return context.getStore()??defaultExecution();}
export function withExecution<T>(profile:ExecutionProfile,fn:()=>T):T{return context.run(profile,fn);}
export function workerEnv(profile:ExecutionProfile,base=process.env){return {...base,STUDIO_PROVIDER:profile.provider,STUDIO_ENABLE_COMFYUI:profile.comfy?'1':'0'};}
export function assertExecutionSettings(profile:ExecutionProfile,settings:{mediaRoute?:string;upscaleMethod?:string}){
 if(!profile.comfy&&(['wan','multi'].includes(settings.mediaRoute||'')||settings.upscaleMethod==='ai')){throw new Error('Select a combination with ComfyUI for Wan or AI upscale, or choose Phosphene / Lanczos.');}
}
