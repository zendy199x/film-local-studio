import {existsSync,readFileSync} from 'node:fs';
import {setTimeout as sleep} from 'node:timers/promises';

export type ProductionControlAction='pause'|'cancel';
export type ProductionControl={action:ProductionControlAction;requestedAt:string;reason?:string};

export class ProductionControlRequested extends Error {
    action:ProductionControlAction;
    control:ProductionControl;
    constructor(control:ProductionControl){
        super(`Production ${control.action} requested; active model work is stopping now.`);
        this.name='ProductionControlRequested';
        this.action=control.action;
        this.control=control;
    }
}

export function readProductionControl(path:string|undefined):ProductionControl|null{
    if(!path||!existsSync(path)){return null;}
    const value=JSON.parse(readFileSync(path,'utf8'));
    if(!value||!['pause','cancel'].includes(value.action)||typeof value.requestedAt!=='string'){throw new Error('Invalid production control file');}
    return value as ProductionControl;
}

export function productionControlSignal(timeoutMs?:number){
    const controller=new AbortController();
    const path=process.env.STUDIO_CONTROL_FILE;
    let stopped=false;
    const check=()=>{
        if(stopped||controller.signal.aborted||!path){return;}
        try{checkpointControl(path);}
        catch(error){controller.abort(error);}
    };
    const interval=path?setInterval(check,250):null;
    const timeout=Number.isFinite(timeoutMs)
        ?setTimeout(()=>controller.abort(new Error(`Operation timed out after ${timeoutMs} ms`)),timeoutMs)
        :null;
    interval?.unref();
    timeout?.unref();
    check();
    return {
        signal:controller.signal,
        dispose(){
            stopped=true;
            if(interval){clearInterval(interval);}
            if(timeout){clearTimeout(timeout);}
        },
        controlError(){
            return controller.signal.reason instanceof ProductionControlRequested?controller.signal.reason:null;
        }
    };
}

export async function sleepWithProductionControl(milliseconds:number){
    checkpointControl(process.env.STUDIO_CONTROL_FILE);
    if(milliseconds<=0){return;}
    const chunk=Math.min(250,milliseconds);
    await sleep(chunk);
    return sleepWithProductionControl(milliseconds-chunk);
}

export function checkpointControl(path:string|undefined){
    const control=readProductionControl(path);
    if(control){throw new ProductionControlRequested(control);}
}
