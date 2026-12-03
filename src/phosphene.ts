import {readdir,readFile,stat} from 'node:fs/promises';
import {homedir} from 'node:os';
import {basename,join} from 'node:path';
import {Agent as UndiciAgent} from 'undici';
import {checkpointControl,productionControlSignal,sleepWithProductionControl} from './job-control.ts';

export class ApiError extends Error {
    status:number;
    constructor(status:number,message:string){
        super(message);
        this.status=status;
    }
}

export type PhospheneWaitSnapshot={
    reason:string;
    status:any;
    error?:string;
};

export type DirectImageRequest={
    prompt:string;
    seed:number;
    engine:string;
    aspect:string;
    refs:string[];
    submittedAt:number;
};

function directImageEngineFamily(value:string){
    const engine=value.toLowerCase();
    if(engine.startsWith('flux3')||engine==='flux3'){return 'flux3';}
    if(engine.startsWith('h3image')||engine==='h3-image'){return 'h3image';}
    if(engine.startsWith('ph3image')||engine==='p-h3-image'){return 'ph3image';}
    if(engine.startsWith('ming')||engine==='ming-image'){return 'ming';}
    if(engine.startsWith('h3restyle')||engine==='h3restyle'){return 'h3restyle';}
    return engine;
}

function sameStringSet(left:unknown,right:unknown){
    if(!Array.isArray(left)||!Array.isArray(right)||left.length!==right.length){return false;}
    const sortedLeft=[...left].map(String).sort((a,b)=>a.localeCompare(b));
    const sortedRight=[...right].map(String).sort((a,b)=>a.localeCompare(b));
    return sortedLeft.every((value,index)=>value===sortedRight[index]);
}

export function findDirectImageResult(rows:unknown,request:DirectImageRequest){
    if(!Array.isArray(rows)){return null;}
    const expectedEngine=directImageEngineFamily(request.engine);
    const matches=rows.filter((row:any)=>{
        const generatedAt=Number(row?.generated_at);
        return row?.prompt===request.prompt&&
            Number(row?.seed)===request.seed&&
            directImageEngineFamily(String(row?.engine||''))===expectedEngine&&
            sameStringSet(row?.refs,request.refs)&&
            Number.isFinite(generatedAt)&&
            generatedAt*1000>=request.submittedAt-5000&&
            typeof row?.png_path==='string';
    });
    matches.sort((left:any,right:any)=>Number(right.generated_at)-Number(left.generated_at));
    return matches[0]??null;
}

const phospheneHttp=new UndiciAgent({
    connectTimeout:30_000,
    headersTimeout:2*60*60_000,
    bodyTimeout:2*60*60_000
});

function currentProgressSuffix(progress:any){
    if(!Number.isFinite(Number(progress?.pct))){return '';}
    const pct=`${Math.round(Number(progress.pct))}%`;
    const phase=progress?.phase_label?` ${progress.phase_label}`:'';
    return ` · ${pct}${phase}`;
}

function currentPhospheneReason(status:any){
    if(!status?.current){return null;}
    return `Phosphene đang chạy ${status.current.id||'external job'}${currentProgressSuffix(status.current.progress)}`;
}

export function phospheneBusyReason(status:any){
    if(status?.paused){return status.paused_reason||'Phosphene đang pause; Resume queue trong Phosphene để Studio tiếp tục.';}
    const current=currentPhospheneReason(status);
    if(current){return current;}
    if(status?.running){return 'Phosphene worker đang chuyển trạng thái; chờ queue trả về idle.';}
    if(status?.gpu?.busy){
        return status.gpu?.outside_queue
            ? `Phosphene đang dùng GPU cho ${status.gpu.holder||'Image/Speech bên ngoài queue'}`
            : 'Phosphene GPU busy; chờ trả về idle';
    }
    if(status?.engine_restart?.restarting){return status.engine_restart.text||'Phosphene đang restart engine';}
    if(status?.restart_busy_reason==='engine_install'){return 'Phosphene đang cài/cập nhật engine';}
    if(status?.hold?.scope==='all'){return status.hold.text||'Phosphene đang giữ toàn bộ queue';}
    const queued=Array.isArray(status?.queue)?status.queue.length:0;
    if(queued){return `Phosphene còn ${queued} job bên ngoài trong queue`;}
    return null;
}

export function isTransientPhospheneError(error:unknown){
    if(error instanceof ApiError){return [408,429,502,503,504].includes(error.status);}
    let message='';
    if(error instanceof Error){message=error.message;}
    else if(typeof error==='string'){message=error;}
    return /fetch failed|headers? timeout|body timeout|socket|ECONN|ENOTFOUND|network error|temporarily unavailable|timed?\s*out|GPU (?:is )?busy/i.test(message);
}

export function phospheneResultFiles(row:any){
    const values=[
        row?.output_path,
        row?.raw_path,
        ...(Array.isArray(row?.output_paths)?row.output_paths:[]),
        ...(Array.isArray(row?.outputs)?row.outputs:[]),
        ...(Array.isArray(row?.paths)?row.paths:[]),
        ...(Array.isArray(row?.params?.candidate_paths)?row.params.candidate_paths:[])
    ];
    const paths=values
        .map(value=>typeof value==='string'?value:value?.path)
        .filter((value):value is string=>typeof value==='string'&&isLoopbackFilePath(value));
    return [...new Set(paths)];
}

function isLoopbackFilePath(value:string){
    return value.startsWith('/')&&!value.includes('\0');
}

function isLoopbackHttp(url:URL){
    return url.protocol==='http:'&&['localhost','127.0.0.1','[::1]'].includes(url.hostname);
}

function requestBody(body:any){
    if(body===undefined||body instanceof FormData||body instanceof URLSearchParams){return body;}
    return JSON.stringify(body);
}

function requestHeaders(body:any):Record<string,string>|undefined{
    if(body===undefined||body instanceof FormData||body instanceof URLSearchParams){return undefined;}
    return {'content-type':'application/json'};
}

function responseError(path:string,status:number,data:any,raw:string){
    const pack=data.needs_pack?` — Phosphene Models: download ${data.pack_name||data.needs_pack} (${data.pack_state||'missing'})`:'';
    const licence=status===451?' — Read and accept license yourself in Phosphene.':'';
    return new ApiError(status,`${path}: ${data.error||raw}${pack}${licence}`);
}

function phosphenePollMs(){
    const configured=Number(process.env.POLL_MS||2000);
    if(!Number.isFinite(configured)){return 2000;}
    return Math.max(500,Math.min(5000,configured));
}

async function recordedPhospheneUrls(){
    const directory=join(homedir(),'.phosphene','servers');
    try{
        const files=await readdir(directory);
        const rows=await Promise.all(files.filter(file=>file.endsWith('.json')).map(async file=>{
            const path=join(directory,file);
            const modified=(await stat(path)).mtimeMs;
            return {path,modified};
        }));
        const sorted=[...rows];
        sorted.sort((left,right)=>right.modified-left.modified);
        const urls=await Promise.all(sorted.map(async row=>{
            try{return JSON.parse(await readFile(row.path,'utf8')).url as string;}
            catch{return '';}
        }));
        return urls.filter(Boolean);
    }catch{
        return [];
    }
}

async function discoverCandidates(){
    const explicit=process.env.PHOSPHENE_URL;
    if(explicit){return [explicit];}
    const records=await recordedPhospheneUrls();
    const scan=[8198,8199,...Array.from({length:70},(_,index)=>8930+index)].map(port=>`http://127.0.0.1:${port}`);
    return [...records,...scan];
}

async function connectPhosphene(candidate:string){
    try{
        const parsed=new URL(candidate);
        if(!isLoopbackHttp(parsed)){return null;}
        const client=new Phosphene(parsed.origin,null);
        const info=await client.request('/agents/info',undefined,1000);
        if(info.app!=='phosphene'){return null;}
        client.info=info;
        return client;
    }catch{
        return null;
    }
}

export class Phosphene {
    url:string;
    info:any;
    private lastRediscoveryAt=0;
    constructor(url:string,info:any){
        const parsed=new URL(url);
        if(!isLoopbackHttp(parsed)||parsed.username||parsed.password||parsed.pathname!=='/'||parsed.search||parsed.hash){
            throw new Error('Phosphene must use a local HTTP origin');
        }
        this.url=parsed.origin;
        this.info=info;
    }

    static async discover(){
        const candidates=await discoverCandidates();
        const clients=await Promise.all([...new Set(candidates)].map(connectPhosphene));
        const client=clients.find(item=>item!==null);
        if(client){return client;}
        throw new Error('Open Phosphene first; check Help > Connect an agent or PHOSPHENE_URL. Only loopback allowed.');
    }

    async rediscover(){
        const discovered=await Phosphene.discover();
        this.url=discovered.url;
        this.info=discovered.info;
        return this;
    }

    async request(path:string,body?:any,timeout=30000){
        const operation=productionControlSignal(timeout);
        try{
            const response=await fetch(this.url+path,{
                method:body===undefined?'GET':'POST',
                body:requestBody(body),
                headers:requestHeaders(body),
                redirect:'error',
                cache:'no-store',
                signal:operation.signal,
                dispatcher:phospheneHttp
            } as RequestInit & {dispatcher:UndiciAgent});
            const raw=await response.text();
            let data:any;
            try{data=JSON.parse(raw);}
            catch{throw new ApiError(response.status,`Non-JSON ${path}: ${raw.slice(0,300)}`);}
            if(!response.ok||data.ok===false||data.error){throw responseError(path,response.status,data,raw);}
            return data;
        }catch(error){
            throw operation.controlError()??error;
        }finally{
            operation.dispose();
        }
    }

    form(path:string,values:Record<string,any>){
        const fields=Object.entries(values)
            .filter(([,value])=>value!==undefined)
            .map(([key,value]):[string,string]=>[key,typeof value==='object'?JSON.stringify(value):String(value)]);
        return this.request(path,new URLSearchParams(fields));
    }

    async upload(file:string,kind:'image'|'audio'){
        const form=new FormData();
        form.append(kind,new Blob([await readFile(file)]),basename(file));
        const result=await this.request('/upload',form,120000);
        if(typeof result.path!=='string'){throw new TypeError('Upload missing path');}
        return result.path;
    }

    async refreshInfo(){
        const info=await this.request('/agents/info');
        if(info.app!=='phosphene'){throw new Error('Phosphene identity changed; reconnect and retry.');}
        this.info=info;
        return info;
    }

    status(){return this.request('/status');}

    async idle(){
        const status=await this.status(),reason=phospheneBusyReason(status);
        if(reason){throw new Error(reason);}
        return status;
    }

    private async waitForIdleLoop(onWait:((snapshot:PhospheneWaitSnapshot)=>void)|undefined,pollMs:number):Promise<any>{
        try{
            const status=await this.status(),reason=phospheneBusyReason(status);
            if(!reason){return status;}
            onWait?.({reason,status});
        }catch(error){
            if(!isTransientPhospheneError(error)){throw error;}
            let reason='Chờ Phosphene kết nối lại rồi Studio sẽ tự tiếp tục.';
            if(Date.now()-this.lastRediscoveryAt>=5000){
                this.lastRediscoveryAt=Date.now();
                try{
                    await this.rediscover();
                    reason=`Đã tìm lại Phosphene tại ${this.url}; kiểm tra provider trước khi tiếp tục.`;
                }catch{
                    reason='Chờ Phosphene khởi động lại rồi Studio sẽ tự kết nối, không submit trùng job.';
                }
            }
            onWait?.({reason,status:null,error:String(error)});
        }
        await sleepWithProductionControl(pollMs);
        return this.waitForIdleLoop(onWait,pollMs);
    }

    waitForIdle(onWait?:(snapshot:PhospheneWaitSnapshot)=>void,pollMs=2000){
        return this.waitForIdleLoop(onWait,pollMs);
    }

    private async waitForJob(
        id:string,
        deadline:number,
        missing:number,
        onWait?: (snapshot:PhospheneWaitSnapshot)=>void,
        lastReport=''
    ):Promise<any>{
        if(Date.now()>=deadline){throw new Error(`Job ${id} still running; resume later`);}
        checkpointControl(process.env.STUDIO_CONTROL_FILE);
        let row:any;
        let nextReport=lastReport;
        try{
            const status=await this.status();
            row=[status.current,...(status.queue||[]),...(status.history||[])].find(item=>item?.id===id);
            if(row&&['done','failed','cancelled','stopped','error','warning'].includes(row.status)){return row;}
            if(row){
                const pct=Number(row.progress?.pct);
                const bucket=Number.isFinite(pct)?Math.floor(pct/10)*10:null;
                const report=`${row.status||'running'}:${bucket??''}:${row.progress?.phase_label??''}`;
                if(report!==lastReport){console.log(`[${new Date().toISOString()}] ${id}: ${row.status||'running'} ${bucket??row.progress?.pct??''}% ${row.progress?.phase_label??''}`);}
                nextReport=report;
            }
            else if(missing>=2){throw new Error(`Job ${id} missing; reconcile in Phosphene, no automatic resubmit.`);}
        }catch(error){
            if(!isTransientPhospheneError(error)){throw error;}
            onWait?.({reason:`Đang chờ Phosphene phản hồi để re-attach job ${id}.`,status:null,error:String(error)});
            await sleepWithProductionControl(phosphenePollMs());
            return this.waitForJob(id,deadline,missing,onWait,nextReport);
        }
        await sleepWithProductionControl(phosphenePollMs());
        return this.waitForJob(id,deadline,row?0:missing+1,onWait,nextReport);
    }

    wait(id:string,onWait?:(snapshot:PhospheneWaitSnapshot)=>void){
        return this.waitForJob(id,Date.now()+12*3600e3,0,onWait);
    }

    async cancel(id?:string,allowUnidentifiedOutsideQueue=false){
        const status=await this.status();
        const rows=[status.current,...(status.queue||[]),...(status.history||[])];
        const row=id?rows.find(item=>item?.id===id):null;
        if(id&&row&&['done','failed','cancelled','stopped','error','warning'].includes(row.status)){
            return {cancelled:false,reason:'already-terminal',id};
        }
        if(id&&status.current?.id===id){
            return {...await this.form('/stop?id='+encodeURIComponent(id),{}),cancelled:true,id};
        }
        if(id&&status.queue?.some((item:any)=>item?.id===id)){
            return {...await this.form('/queue/remove',{id}),cancelled:true,id};
        }
        const direct=status.current===null&&status.gpu?.busy===true&&status.gpu?.outside_queue===true;
        if(!id&&allowUnidentifiedOutsideQueue&&direct){
            return {...await this.form('/stop',{}),cancelled:true};
        }
        return {cancelled:false,reason:id?'job-not-active':'no-owned-direct-job',id};
    }

    async copyResult(row:any,dest:string){
        const path=row.output_path||row.params?.candidate_paths?.[0];
        if(typeof path!=='string'){throw new TypeError('Job has no output path');}
        return this.copyPath(path,dest);
    }

    async copyPath(path:string,dest:string){
        const {copyFile,writeFile,rename}=await import('node:fs/promises');
        try{
            await copyFile(path,dest+'.part');
        }catch{
            const operation=productionControlSignal(600000);
            try{
                const response=await fetch(this.url+'/file?'+new URLSearchParams({path}),{
                    signal:operation.signal,
                    redirect:'error',
                    dispatcher:phospheneHttp
                } as RequestInit & {dispatcher:UndiciAgent});
                if(!response.ok){throw new Error('Cannot fetch '+path);}
                await writeFile(dest+'.part',Buffer.from(await response.arrayBuffer()));
            }catch(error){
                throw operation.controlError()??error;
            }finally{
                operation.dispose();
            }
        }
        await rename(dest+'.part',dest);
        return dest;
    }

    async libraryImages(){
        const result=await this.request('/library/images',undefined,30000);
        if(!Array.isArray(result?.images)){throw new TypeError('Phosphene image library response is invalid');}
        return result.images;
    }
}
