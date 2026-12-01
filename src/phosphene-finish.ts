import type {Blueprint,Shot} from './contracts.ts';

export type PhospheneFinish={mode:'off'|'fit_720p'|'fit_1080p'|'ltx_x2';method?:'lanczos'|'pipersr';label:string};

export function spatialUpscalerReady(status:any){
    return !!status?.h3?.tiers?.some((tier:any)=>tier?.quality==='fast_hd'&&tier?.available===true);
}

export function finishPolicy(b:Blueprint,_s:Shot,status:any):PhospheneFinish{
    if(b.quality!=='high'){return {mode:'off',label:'no neural finish'};}
    const requested=process.env.STUDIO_PHOSPHENE_FINISH||'auto';
    if(requested==='off'){return {mode:'off',label:'Phosphene finish disabled'};}
    if(requested==='ltx_x2'){return {mode:'ltx_x2',label:'LTX-2.5 Pixel Spatial Upscaler ×2'};}
    if(requested==='fit_1080p'){return {mode:'fit_1080p',method:'lanczos',label:'Phosphene fit 1080p · Lanczos'};}
    if(requested==='pipersr'){return {mode:'fit_1080p',method:'pipersr',label:'Phosphene fit 1080p · PiperSR'};}
    if(requested!=='auto'){throw new Error('STUDIO_PHOSPHENE_FINISH must be auto, off, ltx_x2, fit_1080p or pipersr');}
    if(spatialUpscalerReady(status)){return {mode:'ltx_x2',label:'LTX-2.5 Pixel Spatial Upscaler ×2'};}
    return {mode:'fit_1080p',method:'lanczos',label:'Phosphene fit 1080p · Lanczos fallback'};
}

export function finishRequirement(status:any){
    const requested=process.env.STUDIO_PHOSPHENE_FINISH||'auto';
    if(requested==='ltx_x2'&&!spatialUpscalerReady(status)){return {name:'Phosphene Pixel Spatial Upscaler',state:'missing' as const,action:'Install the LTX-2.5 Pixel Spatial Upscaler / Upscale & Face Fix add-on in Phosphene, or set STUDIO_PHOSPHENE_FINISH=auto for capability-based fallback.'};}
    if(requested==='auto'&&!spatialUpscalerReady(status)){return {name:'Phosphene finish lane',state:'ready' as const,action:'Pixel Spatial Upscaler is not advertised yet; high shots use fit_1080p/Lanczos inside Phosphene. Install the add-on to enable automatic ×2 finishing.'};}
    return {name:'Phosphene finish lane',state:'ready' as const,action:requested==='ltx_x2'||requested==='auto'?'Pixel Spatial Upscaler is advertised and will be applied to high shots.':'Phosphene finish: '+requested+'.'};
}
