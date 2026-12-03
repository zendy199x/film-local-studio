import {createHash,randomBytes,randomUUID,timingSafeEqual} from 'node:crypto';
import {execFile,spawn} from 'node:child_process';
import {chmodSync,createReadStream,createWriteStream,existsSync,lstatSync,mkdirSync,readdirSync,readFileSync,realpathSync,rmSync,statSync,unlinkSync,writeFileSync} from 'node:fs';
import {createServer} from 'node:http';
import type {IncomingMessage,ServerResponse} from 'node:http';
import {dirname,isAbsolute,join,relative,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {isDeepStrictEqual} from 'node:util';
import {allowOllama,addonMatrix,applyProvider,motionMethod,provider} from './advanced.ts';
import {buildAgentPlan} from './agent-plan.ts';
import {buildChatGPTPrompt,buildChatGPTRepairPrompt,chatGPTProjectId,directorKit,previewBlueprint} from './chatgpt.ts';
import {ComfyUI,enabled as comfyEnabled} from './comfyui.ts';
import {validate} from './contracts.ts';
import {defaultExecution,parseExecution,withExecution,workerEnv,assertExecutionSettings} from './execution-profile.ts';
import type {ExecutionProfile} from './execution-profile.ts';
import {validateDraft} from './draft.ts';
import {alignBlueprintUsage,applyBriefMusic,applyBriefStyle,assertBrief} from './film-brief.ts';
import {hardwareProfile} from './hardware-profile.ts';
import {applyOutput,outputSettings} from './output.ts';
import type {OutputSettings} from './output.ts';
import {Phosphene,phospheneBusyReason,phospheneResultFiles} from './phosphene.ts';
import {livePreflight} from './preflight.ts';
import {atomic,checkpointResumeCompatibility,isRecoverableDirectImageStep,root} from './production.ts';
import {applyRevision,proposeRevision,revisionPrompt} from './revision.ts';
import {verifyOllamaModel} from './vision.ts';
import {readProductionControl, type ProductionControl, type ProductionControlAction} from './job-control.ts';
import {activeProductionStep,directPhospheneCancelAllowed,jobRuntime} from './job-runtime.ts';
import {buildProductionPreview,resolveProductionPreviewArtifact} from './production-preview.ts';
import {styleReferencePolicy} from './style-references.ts';
import {acquireStudioLock,releaseStudioLock,studioLockPath,studioLockStatus,transferStudioLock,StudioLockActiveError,type StudioLockLease} from './studio-lock.ts';

type RequestJob={
    id:string;
    kind:'idea'|'blueprint';
    status:'queued'|'running'|'waiting_external'|'done'|'blocked'|'interrupted'|'paused'|'cancelled';
    createdAt:string;
    project?:string;
    error?:string;
    allowYue2?:boolean;
    mock?:boolean;
    demo?:boolean;
    planOnly?:boolean;
    settings?:OutputSettings;
    execution?:ExecutionProfile;
    checkpointPolicyMigration?:boolean;
    startedAt?:string;
    firstStartedAt?:string;
    lastRunStartedAt?:string;
    lastRunEndedAt?:string;
    currentTaskKey?:string;
    currentTaskStartedAt?:string;
    progressHighWaterPct?:number;
    runtimePersistenceVersion?:number;
    updatedAt?:string;
    control?:ProductionControl;
    providerCancellation?:unknown[];
    archiveAfterStop?:boolean;
    deleteAfterStop?:boolean;
    waitingFor?:{provider:string;reason:string;updatedAt:string};
    autoRecovery?:{attempts:number;lastError:string;detectedAt:string};
    lockRecoveryAttempts?:number;
};

function projectJobFolder(job:RequestJob){
    if(!job.project){return null;}
    return job.mock?`mock-${job.project}`:job.project;
}

function removeScopedDirectory(allowedRoot:string,target:string,label:string){
    const rootPath=resolve(allowedRoot);
    const targetPath=resolve(target);
    const inside=relative(rootPath,targetPath);
    if(!inside||inside.startsWith('..')||isAbsolute(inside)){
        throw new Error(`Refusing to delete ${label} outside ${rootPath}`);
    }
    if(!existsSync(targetPath)){return false;}
    const stat=lstatSync(targetPath);
    if(stat.isSymbolicLink()||!stat.isDirectory()){
        throw new Error(`Refusing to delete unsafe ${label}: ${targetPath}`);
    }
    rmSync(targetPath,{recursive:true});
    return true;
}

function providerArtifactRoots(info:any){
    const roots:string[]=[];
    if(typeof info?.outputs_dir==='string'&&isAbsolute(info.outputs_dir)){
        roots.push(resolve(info.outputs_dir),resolve(dirname(info.outputs_dir),'uploads'));
    }
    return roots;
}

function safeProviderArtifact(rootPaths:string[],candidate:string){
    if(!isAbsolute(candidate)){return false;}
    return rootPaths.some(root=>{
        const inside=relative(root,candidate);
        return Boolean(inside)&&!inside.startsWith('..')&&!isAbsolute(inside);
    });
}

function assertDeleteSelection(
    selected:RequestJob[],
    all:RequestJob[],
    selectedIds=new Set(selected.map(job=>job.id))
){
    const folders=new Set(selected.map(projectJobFolder).filter((folder):folder is string=>Boolean(folder)));
    const conflict=all.find(job=>{
        if(selectedIds.has(job.id)){return false;}
        const folder=projectJobFolder(job);
        return Boolean(folder&&folders.has(folder));
    });
    if(conflict){
        const folder=projectJobFolder(conflict);
        throw new Error(`Project ${folder} vẫn có job ${conflict.id}. Chọn xóa tất cả job của project này cùng lúc để tránh phá checkpoint/job đang dùng chung.`);
    }
}

function providerOwnership(state:any){
    const ids=new Set<string>(),paths=new Set<string>();
    for(const row of Object.values(state?.steps??{}) as any[]){
        if(row?.reusedFrom){continue;}
        if(typeof row?.jobId==='string'){ids.add(row.jobId);}
        for(const path of row?.providerPaths??[]){
            if(typeof path==='string'){paths.add(path);}
        }
    }
    return {ids,paths};
}

function combinedProviderOwnership(states:any[]){
    const ownership=states.map(providerOwnership);
    return {
        ids:new Set(ownership.flatMap(item=>[...item.ids])),
        paths:new Set(ownership.flatMap(item=>[...item.paths]))
    };
}

function collectOwnedProviderResultPaths(status:any,ownership:ReturnType<typeof combinedProviderOwnership>){
    for(const row of providerRows(status)){
        if(!row||!ownership.ids.has(row.id)){continue;}
        for(const path of phospheneResultFiles(row)){ownership.paths.add(path);}
    }
}

function deleteProviderFile(file:string,roots:string[],deleted:string[]){
    if(!safeProviderArtifact(roots,file)){return;}
    for(const candidate of [file,file+'.json']){
        if(!existsSync(candidate)){continue;}
        const stat=lstatSync(candidate);
        if(stat.isSymbolicLink()||!stat.isFile()){continue;}
        unlinkSync(candidate);
        deleted.push(candidate);
    }
}

const mockUI=()=>process.env.STUDIO_ALLOW_MOCK_UI!=='0';
const port=Number(process.env.STUDIO_PORT||4177);
const origin=`http://127.0.0.1:${port}`;
const localOrigins=new Set([origin,`http://localhost:${port}`]);
const jobId=(value:string)=>/^[a-f0-9-]{36}$/.test(value);
const projectId=(value:string)=>/^(mock-)?[a-z0-9][a-z0-9_-]{0,63}$/.test(value);
const read=(path:string)=>JSON.parse(readFileSync(path,'utf8'));
const providerRelaunchAt=new Map<string,number>();

function relaunchLocalProvider(key:string,app:string){
    if(process.platform!=='darwin'||process.env.STUDIO_AUTOSTART_APPS==='0'){return false;}
    const previous=providerRelaunchAt.get(key)??0;
    const now=Date.now();
    if(now-previous<60000){return false;}
    providerRelaunchAt.set(key,now);
    const child=spawn('/usr/bin/open',['-a',app],{stdio:'ignore'});
    child.on('error',error=>console.warn(`[${key}] Relaunch failed: ${error.message}`));
    child.unref();
    console.warn(`[${key}] Relaunch requested for unavailable local provider.`);
    return true;
}
function providerConnectionFailure(error:unknown){
 return /fetch failed|ECONNREFUSED|ECONNRESET|ENOTFOUND|timed?\s*out|AbortError|Open .* first/i.test(String(error));
}

function json(res:ServerResponse,status:number,data:unknown){
    res.writeHead(status,{'content-type':'application/json; charset=utf-8','cache-control':'no-store'}).end(JSON.stringify(data));
}

async function body(req:IncomingMessage){
    let size=0;
    const chunks:Buffer[]=[];
    for await(const chunk of req){
        const buffer=Buffer.from(chunk);
        size+=buffer.length;
        if(size>2_000_000){throw new Error('Input too large');}
        chunks.push(buffer);
    }
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

function allowLocalOrigin(req:IncomingMessage){
    return localOrigins.has(String(req.headers.origin))&&String(req.headers['content-type']).startsWith('application/json');
}

function requestOrigin(req:IncomingMessage){
    const value=typeof req.headers.origin==='string'?req.headers.origin:'';
    return localOrigins.has(value)?null:value;
}

function remoteWebOrigin(value:string){
    try{
        const url=new URL(value);
        const loopback=url.protocol==='http:'&&['127.0.0.1','localhost','[::1]'].includes(url.hostname);
        if(!loopback&&url.protocol!=='https:'){return null;}
        if(url.username||url.password||url.hash){return null;}
        return url.origin;
    }catch{
        return null;
    }
}

function configuredRemoteToken(work:string){
    const configured=process.env.STUDIO_REMOTE_TOKEN?.trim();
    if(configured){
        if(!/^[A-Za-z0-9_-]{32,512}$/.test(configured)){
            throw new Error('STUDIO_REMOTE_TOKEN must be 32..512 URL-safe characters');
        }
        return configured;
    }
    const file=join(work,'.studio-remote-token');
    if(existsSync(file)){
        const stat=lstatSync(file);
        if(stat.isSymbolicLink()||!stat.isFile()){
            throw new Error('Refusing unsafe remote token file: '+file);
        }
        const token=readFileSync(file,'utf8').trim();
        if(!/^[A-Za-z0-9_-]{32,512}$/.test(token)){
            throw new Error('Invalid persisted Studio remote token; delete '+file+' to rotate it');
        }
        chmodSync(file,0o600);
        return token;
    }
    const token=randomBytes(32).toString('base64url');
    writeFileSync(file,token,{mode:0o600});
    chmodSync(file,0o600);
    return token;
}

function bridgeLaunchUrl(webUrl:string,baseUrl:string,token:string){
    if(!webUrl){return null;}
    const url=new URL(webUrl);
    if(!remoteWebOrigin(url.href)||url.username||url.password||url.hash){
        throw new Error('STUDIO_WEB_URL must be an HTTPS hosted URL (or loopback HTTP for development)');
    }
    const payload=Buffer.from(JSON.stringify({version:1,baseUrl,token})).toString('base64url');
    url.hash='studio_pair='+payload;
    return url.href;
}

function bearerToken(req:IncomingMessage,url:URL){
    const header=req.headers.authorization;
    if(typeof header==='string'&&header.startsWith('Bearer ')){return header.slice(7).trim();}
    const explicit=req.headers['x-studio-token'];
    if(typeof explicit==='string'){return explicit.trim();}
    if(req.method==='GET'||req.method==='HEAD'||req.method==='OPTIONS'){return url.searchParams.get('studio_token')??'';}
    return '';
}

function tokensMatch(candidate:string,expected:string){
    const left=Buffer.from(candidate);
    const right=Buffer.from(expected);
    return left.length===right.length&&timingSafeEqual(left,right);
}

function authorizeRemoteRequest(req:IncomingMessage,res:ServerResponse,url:URL,remoteToken:string){
    const incomingOrigin=requestOrigin(req);
    if(!incomingOrigin){return {handled:false,authorizedRemote:false};}
    const allowed=remoteWebOrigin(incomingOrigin);
    if(!allowed){
        json(res,403,{error:'Remote Studio access requires an HTTPS origin'});
        return {handled:true,authorizedRemote:false};
    }
    if(!tokensMatch(bearerToken(req,url),remoteToken)){
        json(res,403,{error:'Pair this hosted page with the local Studio token first'});
        return {handled:true,authorizedRemote:false};
    }
    res.setHeader('Access-Control-Allow-Origin',allowed);
    res.setHeader('Access-Control-Allow-Methods','GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers','Authorization, Content-Type, X-Studio-Token, Range');
    res.setHeader('Access-Control-Allow-Private-Network','true');
    res.setHeader('Access-Control-Expose-Headers','Content-Length, Content-Range, Accept-Ranges');
    res.setHeader('Vary','Origin, Access-Control-Request-Private-Network');
    if(req.method==='OPTIONS'){
        res.setHeader('Access-Control-Max-Age','600');
        res.writeHead(204);
        res.end();
        return {handled:true,authorizedRemote:false};
    }
    if(url.pathname==='/api/bridge-config'){
        json(res,403,{error:'Pairing configuration is available only from the local Studio page'});
        return {handled:true,authorizedRemote:false};
    }
    return {handled:false,authorizedRemote:true};
}

function contentType(name:string){
    if(name.endsWith('.mp4')){return 'video/mp4';}
    if(name.endsWith('.png')){return 'image/png';}
    if(name.endsWith('.json')){return 'application/json';}
    if(name.endsWith('.vtt')){return 'text/vtt; charset=utf-8';}
    if(name.endsWith('.xml')){return 'application/xml; charset=utf-8';}
    return 'text/plain; charset=utf-8';
}

function workerFailure(code:number|null,stderr:string){
    const lines=stderr.split('\n').map(line=>line.trim()).filter(Boolean);
    const errorLine=[...lines].reverse().find(line=>line.startsWith('Error:')||line.includes('Error:'));
    const detail=errorLine??lines.at(-1);
    return new Error(`Worker exit ${code}${detail?': '+detail:''}; see studio.log`);
}

function isStudioLockHandoffFailure(error:unknown){
    const message=String(error);
    return /Studio lock exists:|Studio is already working in process|Studio lock is being initialized|Studio lock inheritance is invalid|Studio lock owner is no longer running|Studio lock ownership changed before worker transfer/.test(message);
}

export function isDroppedWorkerFailure(error:unknown){
 const message=String(error);
 return /Worker exit (?:null|SIG[A-Z0-9]+)|Worker process exited before updating/i.test(message);
}

export function canAutoRecoverDroppedWorker(error:unknown,state:any){
 if(!isDroppedWorkerFailure(error)){return false;}
 const active=activeProductionStep(state);
 return Boolean(active&&(active.row?.jobId||isRecoverableDirectImageStep(active.key,active.row)));
}

function archiveReason(job:RequestJob,resumeCompatibility?:any){
    if(['queued','running','waiting_external'].includes(job.status)){return 'Không thể xóa job đang chạy, chờ provider hoặc đang xếp hàng.';}
    if(['done','cancelled'].includes(job.status)){return null;}
    if(job.project&&!job.planOnly&&resumeCompatibility?.compatible===true){
        return 'Job này vẫn có thể Resume. Xóa chỉ khi checkpoint đã được migrate/xử lý hoặc job thuộc Blueprint khác.';
    }
    return null;
}

function blueprintInput(input:any){
    const value=input.settings?applyOutput(input.blueprint,input.settings):input.blueprint;
    const styled=applyBriefStyle(validate(value),input.brief);
    return applyBriefMusic(styled,input.brief,input.allowYue2===true?true:undefined);
}

function planningRuntime(job:RequestJob){
    const running=job.status==='running'||job.status==='waiting_external';
    let pct=0;
    if(running){pct=4;}
    if(job.status==='done'){pct=100;}
    const provider=running&&job.kind==='idea'?{
        name:'ollama',
        status:'running',
        phase:'Structured Blueprint generation',
        pct:null
    }:null;
    const reason=job.waitingFor?.reason||job.status;
    return {
        phase:job.planOnly?'planning':'prepare',
        currentStep:job.kind==='idea'&&!job.project?'Ollama Director Blueprint':'Đang chuẩn bị production',
        progress:{pct,label:reason,source:'queue',taskPct:null},
        tasks:{completed:0,total:1,currentIndex:running?1:0,currentStep:null,estimated:true},
        eta:{
            taskSeconds:null,
            taskElapsedSeconds:running&&job.startedAt?Math.max(0,Math.floor((Date.now()-Date.parse(job.startedAt))/1000)):null,
            jobElapsedSeconds:job.startedAt?Math.max(0,Math.floor((Date.now()-Date.parse(job.startedAt))/1000)):null,
            totalSeconds:null,
            partial:true,
            summary:'Chưa đủ dữ liệu ETA'
        },
        provider,
        updatedAt:job.updatedAt??null
    };
}

function transientProviderBlockReason(job:RequestJob,state:any){
    if(job.control||job.status==='waiting_external'){return job.waitingFor?.reason||'Đang chờ provider local trở lại.';}
    if(state?.status==='waiting_external'){return state.waitingFor?.reason||'Đang chờ provider local trở lại.';}
    if(state?.status!=='blocked'){return null;}
    const error=String(state.error||job.error||'');
    const transportError=/fetch failed|headers? timeout|body timeout|ECONN|socket|network|temporarily unavailable|timed?\s*out/i.test(error);
    const providerBusy=/GPU (?:is )?busy|Phosphene is busy|\b429\b|\b502\b|\b503\b|\b504\b/i.test(error);
    if(!transportError&&!providerBusy){
        return null;
    }
    const active=activeProductionStep(state);
    if(isRecoverableDirectImageStep(active?.key||state.current,active?.row??state.steps?.[state.current])||active?.row?.jobId){
        return error;
    }
    return providerBusy?error:null;
}

function providerRows(status:any){
    return [status?.current,...(status?.queue??[]),...(status?.history??[])].filter(Boolean);
}

function ownedProviderRecovery(state:any,status:any){
    const active=activeProductionStep(state),id=active?.row?.jobId;
    const busy=phospheneBusyReason(status);
    if(!id){return {ready:!busy,reason:busy};}
    if(providerRows(status).some((item:any)=>item?.id===id)){return {ready:true,reason:null};}
    if(busy){return {ready:false,reason:busy};}
    return {ready:false,reason:`Không còn thấy Phosphene job ${id}; cần reconcile thủ công.`};
}

function clearTransientDirectStep(state:any){
    const key=String(state.current||'');
    const row=state.steps?.[key];
    if(!isRecoverableDirectImageStep(key,row)){return false;}
    state.steps[key]={status:'retryable',previous:row,willRetryAt:new Date().toISOString()};
    return true;
}

async function cancelComfyStep(active:NonNullable<ReturnType<typeof activeProductionStep>>){
    if(typeof active.row.jobId!=='string'){
        return {provider:'comfyui',action:'abort-request',cancelled:false,reason:'submit-in-flight'};
    }
    try{return {provider:'comfyui',...await new ComfyUI().cancel(active.row.jobId)};}
    catch(error){return {provider:'comfyui',cancelled:false,error:String(error)};}
}

function recentPhospheneCandidates(status:any,job:RequestJob){
    const started=job.startedAt?Date.parse(job.startedAt)/1000:Date.now()/1000;
    return [status.current,...(status.queue??[])].filter((row:any)=>{
        if(!row?.id){return false;}
        const owned=typeof row.params?.label==='string'&&job.project&&row.params.label.startsWith(job.project+'-');
        const recent=Number(row.started_ts??row.queued_ts??0)>=started-2;
        return owned||recent;
    });
}

async function cancelPhospheneStep(job:RequestJob,state:any,active:NonNullable<ReturnType<typeof activeProductionStep>>){
    try{
        const client=await Phosphene.discover();
        const status=await client.status();
        if(typeof active.row.jobId==='string'){
            return {provider:'phosphene',...await client.cancel(active.row.jobId)};
        }
        if(directPhospheneCancelAllowed(state,status)){
            return {provider:'phosphene',...await client.cancel(undefined,true)};
        }
        const candidates=recentPhospheneCandidates(status,job);
        if(candidates.length===1){
            return {provider:'phosphene',ownership:'recent-studio-submit',...await client.cancel(candidates[0].id)};
        }
        return {provider:'phosphene',cancelled:false,reason:candidates.length?'ambiguous-owner':'no-active-owned-job'};
    }catch(error){
        return {provider:'phosphene',cancelled:false,error:String(error)};
    }
}

function validateSubmission(input:any,profile:ExecutionProfile){
    if(input.mock===true&&!mockUI()){throw new Error('Mock disabled in production UI; use explicit CLI tests.');}
    if(provider()==='ollama'&&input.mock!==true&&!(input.kind==='idea'&&input.planOnly===true)){throw new Error('Ollama-only: select plan-only or mock, not real render');}
    if(!['idea','blueprint'].includes(input.kind)){throw new Error('Unknown request kind');}
    if(input.kind==='idea'){
        allowOllama();
        if(typeof input.idea!=='string'||!input.idea.trim()||input.idea.length>20000){throw new Error('Enter idea (1..20000 characters)');}
        if(input.settings){assertExecutionSettings(profile,outputSettings(input.settings));}
        return null;
    }
    const blueprint=blueprintInput(input);
    assertBrief(blueprint,input.brief);
    if(input.mock!==true){assertExecutionSettings(profile,blueprint);}
    if(blueprint.music.mode==='file'||blueprint.references?.length||blueprint.shots.some(shot=>shot.cues?.length)){throw new Error('For local media or reference file inputs use the CLI with a blueprint directory');}
    return blueprint;
}

function handleBlueprintPost(
    res:ServerResponse,
    path:string,
    input:any,
    profile:ExecutionProfile,
    resolveProjectId:(id:string)=>string=id=>id
){
    if(path==='/api/chatgpt-prompt'){
        assertExecutionSettings(profile,outputSettings(input.settings));
        const availableId=resolveProjectId(chatGPTProjectId(
            input.idea,
            input.settings,
            input.brief,
            input.allowYue2===true
        ));
        json(res,200,{
            prompt:buildChatGPTPrompt(
                input.idea,
                input.settings,
                input.allowYue2===true,
                input.brief,
                undefined,
                availableId
            ),
            projectId:availableId
        });
        return;
    }
    if(path==='/api/repair-prompt'){
        assertExecutionSettings(profile,outputSettings(input.settings));
        json(res,200,{
            prompt:buildChatGPTRepairPrompt(
                input.original,
                input.error,
                input.idea,
                input.settings,
                input.allowYue2===true,
                input.brief
            )
        });
        return;
    }
    if(path==='/api/agent-plan'){
        const blueprint=blueprintInput(input);
        assertBrief(blueprint,input.brief);
        assertExecutionSettings(profile,blueprint);
        json(res,200,buildAgentPlan(blueprint));
        return;
    }
    if(path==='/api/align-usage'){
        if(input.confirmed!==true){throw new Error('Blueprint: Confirm the actual intended use first');}
        const normalized=applyBriefMusic(
            validate(input.blueprint),
            input.brief,
            input.allowYue2===true?true:undefined
        );
        const blueprint=alignBlueprintUsage(normalized,input.brief);
        const preview=previewBlueprint(blueprint,input.settings,input.brief);
        assertExecutionSettings(profile,input.settings?applyOutput(blueprint,input.settings):blueprint);
        json(res,200,{blueprint,preview});
        return;
    }
    const blueprint=blueprintInput(input);
    assertExecutionSettings(profile,blueprint);
    json(res,200,previewBlueprint(blueprint,undefined,input.brief));
}

function serveDashboard(res:ServerResponse){
    res.writeHead(200,{'content-type':'text/html; charset=utf-8','content-security-policy':"default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; media-src 'self'; frame-ancestors 'none'"}).end(readFileSync(new URL('./dashboard.html',import.meta.url)));
}

async function serveComfyStatus(res:ServerResponse){
    try{
        const client=new ComfyUI();
        await client.json('/system_stats');
        json(res,200,{ready:true,enabled:comfyEnabled(),message:'ComfyUI online · kiểm tra model khi Generate'});
    }catch(error){
        json(res,200,{ready:false,enabled:comfyEnabled(),message:String(error)});
    }
}

async function serveOllamaStatus(res:ServerResponse,url:URL){
    try{
        const model=url.searchParams.get('mode')==='director'?(process.env.STUDIO_DIRECTOR_MODEL||'qwen2.5:14b'):undefined;
        await verifyOllamaModel(model);
        json(res,200,{ready:true,message:'Required Ollama model ready'});
    }catch(error){
        if(providerConnectionFailure(error)){relaunchLocalProvider('ollama',process.env.STUDIO_OLLAMA_APP||'Ollama');}
        json(res,200,{ready:false,message:String(error)});
    }
}

async function serveLiveStatus(res:ServerResponse){
    try{
        const phosphene=await Phosphene.discover();
        const status=await phosphene.status();
        json(res,200,{connected:true,version:phosphene.info.version,edition:phosphene.info.edition,current:status.current?{id:status.current.id,progress:status.current.progress,status:status.current.status}:null,downloading:!!status.app_models?.locked});
    }catch(error){
        json(res,200,{connected:false,message:String(error)});
    }
}

function serveRange(req:IncomingMessage,res:ServerResponse,path:string,type:string,extraHeaders:Record<string,string>={}){
    const size=statSync(path).size;
    const range=req.headers.range?.match(/^bytes=(\d+)-(\d*)$/);
    if(range&&type==='video/mp4'){
        const start=Number(range[1]);
        const end=Math.min(range[2]?Number(range[2]):size-1,size-1);
        if(start>end||start>=size){
            res.writeHead(416,{'content-range':`bytes */${size}`}).end();
            return;
        }
        res.writeHead(206,{'content-type':type,'content-length':end-start+1,'content-range':`bytes ${start}-${end}/${size}`,'accept-ranges':'bytes',...extraHeaders});
        createReadStream(path,{start,end}).pipe(res);
        return;
    }
    res.writeHead(200,{'content-type':type,'content-length':size,'accept-ranges':type==='video/mp4'?'bytes':'none',...extraHeaders});
    createReadStream(path).pipe(res);
}

export function startStudioServer(){
    const work=root();
    const draftFile=join(work,'.studio-draft.json');
    const queue=join(work,'.studio-jobs');
    const queueArchive=join(work,'.studio-jobs-archive');
    mkdirSync(queue,{recursive:true});
    mkdirSync(queueArchive,{recursive:true});
    const legacyHiddenProjectsFile=join(work,'.studio-hidden-projects.json');
    if(existsSync(legacyHiddenProjectsFile)&&!lstatSync(legacyHiddenProjectsFile).isDirectory()){
        unlinkSync(legacyHiddenProjectsFile);
    }
    const remoteToken=configuredRemoteToken(work);
    const remotePairing=()=>{
        const webUrl=process.env.STUDIO_WEB_URL?.trim()??'';
        return {
            baseUrl:origin,
            token:remoteToken,
            webUrl,
            launchUrl:bridgeLaunchUrl(webUrl,origin,remoteToken)
        };
    };
    const jobs=()=>{
        const rows=readdirSync(queue,{withFileTypes:true}).filter(entry=>entry.isDirectory()&&jobId(entry.name)&&existsSync(join(queue,entry.name,'job.json')));
        return rows.map(entry=>read(join(queue,entry.name,'job.json')) as RequestJob).sort((left,right)=>left.createdAt.localeCompare(right.createdAt));
    };
    const save=(job:RequestJob)=>{
        job.updatedAt=new Date().toISOString();
        atomic(join(queue,job.id,'job.json'),job);
    };
    const startupLock=studioLockStatus(studioLockPath(work));
    for(const job of jobs()){
        if(job.startedAt&&!job.firstStartedAt){
            job.firstStartedAt=job.startedAt;
            job.runtimePersistenceVersion=1;
            save(job);
        }
        if(job.status==='running'){
            if(startupLock.active){continue;}
            const state=projectState(job);
            const waitReason=transientProviderBlockReason(job,state);
            if(waitReason){
                job.status='waiting_external';
                job.waitingFor={provider:'phosphene',reason:waitReason,updatedAt:new Date().toISOString()};
                job.error='Studio server restarted while provider work was pending; auto-recovery is active.';
            }else{
                job.status='interrupted';
                job.error='Studio server restarted. Reconcile Phosphene job and lock before resume.';
            }
            save(job);
        }
    }
    let working=false;
    let phospheneCache:{at:number;status:any}={at:0,status:null};
    let phosphenePending:Promise<any>|null=null;
    async function phospheneStatus(force=false){
        if(!force&&Date.now()-phospheneCache.at<1200){return phospheneCache.status;}
        if(phosphenePending){return phosphenePending;}
        phosphenePending=(async()=>{
            try{
                const client=await Phosphene.discover();
                const status=await client.status();
                phospheneCache={at:Date.now(),status};
                return status;
            }catch(error){
                const unavailable={unavailable:true,error:String(error)};
                if(providerConnectionFailure(error)){relaunchLocalProvider('phosphene',process.env.STUDIO_PHOSPHENE_APP||'Phosphene');}
                phospheneCache={at:Date.now(),status:unavailable};
                return unavailable;
            }finally{
                phosphenePending=null;
            }
        })();
        return phosphenePending;
    }

    async function runCommand(job:RequestJob,args:string[],lease:StudioLockLease){
        const log=createWriteStream(join(queue,job.id,'studio.log'),{flags:'a'});
        let stderr='';
        try{
            await new Promise<void>((resolve,reject)=>{
                const child=spawn(process.execPath,[fileURLToPath(new URL('./main.ts',import.meta.url)),...args],{
                    cwd:process.cwd(),
                    env:{...workerEnv(job.execution??defaultExecution()),STUDIO_CONTROL_FILE:join(queue,job.id,'control.json'),STUDIO_ALLOW_CHECKPOINT_POLICY_MIGRATION:job.checkpointPolicyMigration?'1':'0',STUDIO_LOCK_TOKEN:lease.token},
                    stdio:['ignore','pipe','pipe']
                });
                if(child.pid){transferStudioLock(lease,child.pid);}
                child.stdout.pipe(log,{end:false});
                child.stderr.on('data',chunk=>{stderr=(stderr+String(chunk)).slice(-8000);});
                child.stderr.pipe(log,{end:false});
                let finished=false;
                const finish=(error?:unknown)=>{
                    if(finished){return;}
                    finished=true;
                    try{transferStudioLock(lease,process.pid);}
                    catch(transferError){reject(transferError);return;}
                    if(error){
                        reject(error instanceof Error?error:new Error('Studio worker process error'));
                    }
                    else{resolve();}
                };
                child.on('error',error=>finish(error));
                child.on('close',code=>{
                    finish(code===0?undefined:workerFailure(code,stderr));
                });
            });
        }finally{
            log.end();
        }
    }

    function requestBlueprintPath(job:RequestJob){
        if(job.demo){return fileURLToPath(new URL('../examples/animatic-15s.json',import.meta.url));}
        return join(queue,job.id,'production.json');
    }

    function checkpointPath(blueprint:any,mock:boolean){
        return join(work,(mock?'mock-':'')+blueprint.id,'blueprint.json');
    }

    function readableBlueprint(job:RequestJob){
        const path=requestBlueprintPath(job);
        if(!existsSync(path)){return null;}
        try{return validate(read(path));}
        catch(error){return {error:String(error)};}
    }

    function matchingBlueprintJob(blueprint:any,mock:boolean){
        return [...jobs()].reverse().find(job=>{
            if(job.project!==blueprint.id||job.mock!==mock){return false;}
            const value=readableBlueprint(job);
            return !!value&&!('error' in value)&&isDeepStrictEqual(value,blueprint);
        });
    }

    function differentBlueprintJob(blueprint:any,mock:boolean){
        return [...jobs()].reverse().find(job=>{
            if(job.project!==blueprint.id||job.mock!==mock||!['queued','running','waiting_external','blocked','interrupted','paused','cancelled'].includes(job.status)){return false;}
            const value=readableBlueprint(job);
            return !!value&&('error' in value||!isDeepStrictEqual(value,blueprint));
        });
    }

    function forkedProjectId(blueprint:any,mock=false){
        let attempt=0;
        let candidate='';
        do{
            const digest=createHash('sha256')
                .update(JSON.stringify([blueprint,attempt]))
                .digest('hex')
                .slice(0,10);
            candidate=`${blueprint.id.slice(0,48)}-rev-${digest}`;
            attempt++;
        }while(
            existsSync(checkpointPath({id:candidate},mock))||
            jobs().some(job=>job.project===candidate&&job.mock===mock)
        );
        return candidate;
    }

    function availablePromptProjectId(baseId:string){
        const occupied=(id:string)=>(
            existsSync(checkpointPath({id},false))||
            existsSync(checkpointPath({id},true))||
            jobs().some(job=>job.project===id)
        );
        if(!occupied(baseId)){return baseId;}
        let attempt=0;
        let candidate=baseId;
        do{
            const digest=createHash('sha256').update(JSON.stringify([baseId,attempt])).digest('hex').slice(0,10);
            candidate=`${baseId.slice(0,48)}-rev-${digest}`;
            attempt++;
        }while(occupied(candidate));
        return candidate;
    }

    function submissionConflict(blueprint:any,mock=false){
        const persisted=checkpointPath(blueprint,mock);
        if(existsSync(persisted)&&!isDeepStrictEqual(validate(read(persisted)),blueprint)){
            const saved=validate(read(persisted));
            return {
                name:'Existing project checkpoint',
                state:'missing' as const,
                category:'workflow' as const,
                displayStatus:'Blueprint không khớp',
                code:'checkpoint-blueprint-mismatch',
                existingProjectId:blueprint.id,
                suggestedProjectId:forkedProjectId(blueprint,mock),
                savedOutput:{width:saved.width,height:saved.height,fps:saved.fps,quality:saved.quality,title:saved.title},
                submittedOutput:{width:blueprint.width,height:blueprint.height,fps:blueprint.fps,quality:blueprint.quality,title:blueprint.title},
                action:`Project ${blueprint.id} đã thuộc Blueprint khác (${saved.width}×${saved.height}, ${saved.title}). Không ghi đè checkpoint. Có thể tạo project revision mới với ID được Studio gợi ý, hoặc Resume đúng Blueprint cũ.`
            };
        }
        const exactJob=matchingBlueprintJob(blueprint,mock);
        if(exactJob&&['queued','running','waiting_external','blocked','interrupted','paused','cancelled'].includes(exactJob.status)){
            return {
                name:'Existing production job',
                state:'waiting' as const,
                category:'workflow' as const,
                displayStatus:'Đã có job',
                existingJobId:exactJob.id,
                action:`Production ${exactJob.id} for this Blueprint is ${exactJob.status}. Open Production and Resume/monitor it instead of creating a duplicate job.`
            };
        }
        const differentJob=differentBlueprintJob(blueprint,mock);
        if(differentJob){
            const saved=readableBlueprint(differentJob);
            if(saved&&'error' in saved){
                return {
                    name:'Unreadable existing Blueprint job',
                    state:'missing' as const,
                    category:'workflow' as const,
                    displayStatus:'Cần reconcile',
                    action:`Job ${differentJob.id} has an unreadable/incompatible Blueprint. Reconcile or archive that queue entry before submitting this project: ${saved.error}`
                };
            }
            return {
                name:'Existing Blueprint job',
                state:'missing' as const,
                category:'workflow' as const,
                displayStatus:'Blueprint không khớp',
                code:'queue-blueprint-mismatch',
                existingProjectId:blueprint.id,
                existingJobId:differentJob.id,
                suggestedProjectId:forkedProjectId(blueprint,mock),
                savedOutput:{width:saved!.width,height:saved!.height,fps:saved!.fps,quality:saved!.quality,title:saved!.title},
                submittedOutput:{width:blueprint.width,height:blueprint.height,fps:blueprint.fps,quality:blueprint.quality,title:blueprint.title},
                action:`Project ${blueprint.id} already has job ${differentJob.id} for ${saved!.width}×${saved!.height}. Resume or cancel that job, or use a new project ID; do not queue a different Blueprint under the same immutable ID.`
            };
        }
        const projectState=join(work,(mock?'mock-':'')+blueprint.id,'state.json');
        if(existsSync(persisted)&&existsSync(projectState)&&read(projectState).status==='done'){
            return {
                name:'Completed production checkpoint',
                state:'missing' as const,
                category:'workflow' as const,
                displayStatus:'Đã hoàn thành',
                action:`Project ${blueprint.id} is already complete. Open Film Library or create a new project ID/revision before generating again.`
            };
        }
        return null;
    }

    function includeSubmissionConflict(blueprint:any,mock:boolean,check:any){
        const conflict=submissionConflict(blueprint,mock);
        if(!conflict){return check;}
        return {
            ...check,
            blocked:true,
            requirements:[...check.requirements,conflict]
        };
    }

    function resumeCompatibility(job:RequestJob){
        if(!job.project||job.planOnly||!['blocked','interrupted','paused','cancelled'].includes(job.status)){return undefined;}
        try{
            return withExecution(job.execution??defaultExecution(),()=>checkpointResumeCompatibility(requestBlueprintPath(job),job.mock===true,false));
        }catch(error){
            return {compatible:false,migrationRequired:false,reason:String(error)};
        }
    }

    function studioLog(job:RequestJob){
        const file=join(queue,job.id,'studio.log');
        return existsSync(file)?readFileSync(file,'utf8').slice(-18000):'';
    }

    function studioLogSummary(job:RequestJob){
        const raw=studioLog(job);
        const ignoreLine=(line:string)=>{
            const text=line.trim();
            if(text.startsWith('at ')||text.startsWith('Node.js v')||text.startsWith('DeprecationWarning:')){return true;}
            if(['[',']','{','}','],','},'].includes(text)){return true;}
            if(text.endsWith(':')&&!text.slice(0,-1).includes(' ')){return true;}
            return ['"name"', '"state"', '"category"', '"action"', '"error"', '"path"'].some(prefix=>text.startsWith(prefix));
        };
        const normalize=(line:string)=>{
            const trimmed=line.trim();
            const waitingPrefix='Waiting external:';
            if(trimmed.startsWith(waitingPrefix)){return `Đang đợi provider: ${trimmed.slice(waitingPrefix.length).trim()}`;}
            const separator=trimmed.indexOf(':');
            if(separator>0&&separator===trimmed.lastIndexOf(':')){
                const key=trimmed.slice(0,separator).trim();
                const status=trimmed.slice(separator+1).trim().toLowerCase();
                const labels:Record<string,string>={
                    submitting:'đang gửi',uploading:'đang upload',queued:'đang xếp hàng',running:'đang chạy',
                    reviewing:'đang kiểm tra QA',processing:'đang xử lý',done:'đã hoàn tất',
                    waiting_external:'đang đợi GPU',failed:'thất bại',rejected:'bị từ chối',
                    interrupted:'đã dừng giữa chừng'
                };
                if(labels[status]){return `${key}: ${labels[status]}`;}
            }
            return trimmed.length>420?trimmed.slice(0,417)+'...':trimmed;
        };
        const lines=raw.split('\n').map(line=>line.trimEnd()).filter(line=>line.trim()&&!ignoreLine(line));
        const grouped:{text:string;count:number;firstAt:number|null;lastAt:number|null}[]=[];
        for(const line of lines.slice(-160)){
            const timestampEnd=line.startsWith('[')?line.indexOf(']'): -1;
            const parsed=timestampEnd>1?Date.parse(line.slice(1,timestampEnd)):Number.NaN;
            const timestamp=Number.isFinite(parsed)?parsed:null;
            const content=timestampEnd>1?line.slice(timestampEnd+1).trim():line;
            const text=normalize(content);
            const previous=grouped.at(-1);
            if(previous?.text===text){
                previous.count++;
                if(timestamp!==null){previous.lastAt=timestamp;}
            }else{
                grouped.push({text,count:1,firstAt:timestamp,lastAt:timestamp});
            }
        }
        const visible=grouped.slice(-16).map(item=>{
            const start=item.firstAt===null?'':new Date(item.firstAt).toLocaleTimeString('vi-VN',{hour12:false});
            const end=item.lastAt===null?'':new Date(item.lastAt).toLocaleTimeString('vi-VN',{hour12:false});
            let interval='';
            if(start){interval=`[${start}] `;}
            if(start&&item.count>1&&end&&end!==start){interval=`[${start}–${end}] `;}
            let repeat='';
            if(item.count>1){repeat=' · lặp '+item.count+' lần';}
            return interval+item.text+repeat;
        });
        return visible.join('\n');
    }

    function taskClockFor(job:RequestJob,state:any){
        const active=activeProductionStep(state);
        if(active){
            if(job.currentTaskKey!==active.key||!job.currentTaskStartedAt){
                const startedAt=state?.runtime?.taskStartedAt??state?.steps?.[active.key]?.taskStartedAt
                    ??state?.runtime?.startedAt??job.lastRunStartedAt??job.firstStartedAt??job.startedAt??job.updatedAt;
                if(!startedAt){return undefined;}
                job.currentTaskKey=active.key;
                job.currentTaskStartedAt=startedAt;
                save(job);
            }
        }
        return job.currentTaskKey&&job.currentTaskStartedAt
            ?{key:job.currentTaskKey,startedAt:job.currentTaskStartedAt}
            :undefined;
    }

    function stabilizePipelineProgress(job:RequestJob,runtime:any){
        const current=Number(runtime.progress?.pct);
        if(job.status==='done'){
            runtime.progress.pct=100;
            if(job.progressHighWaterPct!==100){
                job.progressHighWaterPct=100;
                save(job);
            }
            return;
        }
        if(!Number.isFinite(current)){return;}
        const previous=job.progressHighWaterPct??current;
        runtime.progress.pct=Math.max(previous,current);
        if(job.progressHighWaterPct!==runtime.progress.pct){
            job.progressHighWaterPct=runtime.progress.pct;
            save(job);
        }
    }

    function jobProductionPreview(job:RequestJob,state:any,blueprint:any){
        const folder=projectJobFolder(job);
        if(!folder||!blueprint){return null;}
        const checkpoint=state??{
            id:blueprint.id,
            status:'new',
            steps:{},
            updatedAt:job.updatedAt??job.createdAt
        };
        return buildProductionPreview(work,folder,blueprint,checkpoint);
    }

    function jobView(job:RequestJob,livePhosphene:any=null){
        const compatibility=resumeCompatibility(job);
        const state=projectState(job);
        const blueprint=readableBlueprint(job);
        const validBlueprint=blueprint&&!('error' in blueprint)?blueprint:undefined;
        const projectFolder=projectJobFolder(job);
        const projectPath=projectFolder?join(work,projectFolder):null;
        const taskClock=taskClockFor(job,state);
        const endedAt=['done','cancelled'].includes(job.status)
            ?job.lastRunEndedAt??job.updatedAt
            :undefined;
        const runtime=state
            ?jobRuntime(validBlueprint,state,livePhosphene,{startedAt:job.firstStartedAt??job.startedAt,taskStartedAt:taskClock?.startedAt,endedAt})
            :planningRuntime(job);
        stabilizePipelineProgress(job,runtime);
        if(job.status==='waiting_external'&&job.waitingFor){
            runtime.progress.label=job.waitingFor.reason;
            runtime.provider={
                name:job.waitingFor.provider,
                id:null,
                status:'waiting',
                pct:null,
                phase:job.waitingFor.reason,
                remainingSeconds:null,
                elapsedSeconds:null
            };
            runtime.updatedAt=job.waitingFor.updatedAt;
        }
        const productionPreview=jobProductionPreview(job,state,validBlueprint);
        return {
            ...job,
            displayStatus:job.control&&['running','queued','waiting_external'].includes(job.status)?'stopping':job.status,
            log:studioLogSummary(job),
            rawLogAvailable:Boolean(studioLog(job)),
            projectFolder,
            projectPath,
            projectPathReady:Boolean(projectPath&&existsSync(join(projectPath,'state.json'))),
            runtime,
            productionPreview,
            checkpoint:state?{
                phase:state.phase,
                current:state.current,
                totalShots:state.totalShots,
                approvedShots:validBlueprint?validBlueprint.shots.filter((shot:any)=>state.steps?.['approved-'+shot.id]?.status==='done').length:undefined,
                updatedAt:state.updatedAt
            }:null,
            resumeCompatibility:compatibility,
            canArchive:['done','cancelled'].includes(job.status),
            canDelete:['blocked','interrupted','paused'].includes(job.status)||
                !job.deleteAfterStop&&!job.archiveAfterStop
        };
    }

    function archivedJobs(){
        return readdirSync(queueArchive,{withFileTypes:true})
            .filter(entry=>entry.isDirectory()&&jobId(entry.name)&&existsSync(join(queueArchive,entry.name,'job.json')))
            .map(entry=>read(join(queueArchive,entry.name,'job.json')) as RequestJob);
    }

    function removeCurrentJobRecord(job:RequestJob){
        return removeScopedDirectory(queue,join(queue,job.id),`queue job ${job.id}`);
    }

    function removeArchivedJobRecords(projectFolders:Set<string>,jobIds:Set<string>){
        const removed:string[]=[];
        for(const job of archivedJobs()){
            const folder=projectJobFolder(job);
            if(!jobIds.has(job.id)&&(!folder||!projectFolders.has(folder))){continue;}
            if(removeScopedDirectory(queueArchive,join(queueArchive,job.id),`archived job ${job.id}`)){
                removed.push(job.id);
            }
        }
        return removed;
    }

    async function deleteOwnedPhospheneFiles(mock:boolean,states:any[]){
        if(mock){return {deletedFiles:[],warning:null};}
        const ownership=combinedProviderOwnership(states);
        if(!states.length||!ownership.ids.size&&!ownership.paths.size){
            return {deletedFiles:[],warning:'Không có state ownership để xác định file gốc Phosphene; chỉ xóa dữ liệu project/queue đã biết.'};
        }
        try{
            const client=await Phosphene.discover();
            const [status,info]=await Promise.all([client.status(),client.refreshInfo()]);
            collectOwnedProviderResultPaths(status,ownership);
            const roots=providerArtifactRoots(info);
            const deletedFiles:string[]=[];
            for(const file of ownership.paths){deleteProviderFile(file,roots,deletedFiles);}
            return {deletedFiles,warning:null};
        }catch(error){
            return {
                deletedFiles:[],
                warning:`Không thể dọn file gốc Phosphene: ${String(error)}. Dữ liệu workspace/project vẫn được xóa.`
            };
        }
    }

    function controlForJob(job:RequestJob){
        const file=join(queue,job.id,'control.json');
        return existsSync(file)?readProductionControl(file):null;
    }

    async function cancelProviderWork(job:RequestJob){
        const state=projectState(job);
        const active=activeProductionStep(state);
        if(!state||job.kind==='idea'&&!job.project){
            return [{provider:'ollama',action:'abort-request',status:'control-file-sent'}];
        }
        if(!active){
            return [{provider:'worker',action:'checkpoint',status:'waiting-for-next-boundary'}];
        }
        if(state.status==='waiting_external'&&!active.row.jobId){
            return [{provider:'phosphene',action:'stop-studio-wait',cancelled:false,reason:'External provider job is not owned by this Studio job; left running safely.'}];
        }
        if(active.row.engine==='comfyui'){
            return [await cancelComfyStep(active)];
        }
        if(state.runtime?.provider==='ollama'){
            return [{provider:'ollama',action:'abort-request',status:'control-file-sent'}];
        }
        return [await cancelPhospheneStep(job,state,active)];
    }

    async function requestJobControl(job:RequestJob,action:ProductionControlAction,reason?:string){
        const existing=controlForJob(job);
        if(existing){
            return {job,control:existing,providerCancellation:job.providerCancellation??[],duplicate:true};
        }
        const control:ProductionControl={
            action,
            requestedAt:new Date().toISOString(),
            reason:reason?.slice(0,1000)
        };
        atomic(join(queue,job.id,'control.json'),control);
        job.control=control;
        save(job);
        job.providerCancellation=await cancelProviderWork(job);
        save(job);
        phospheneCache={at:0,status:null};
        return {job,control,providerCancellation:job.providerCancellation,duplicate:false};
    }

    async function purgeDeletedJobs(selected:RequestJob[],allSelectedIds=new Set(selected.map(job=>job.id))){
        const all=jobs();
        assertDeleteSelection(selected,all,allSelectedIds);
        const folders=new Set(selected.map(projectJobFolder).filter((folder):folder is string=>Boolean(folder)));
        const deletedProjects:string[]=[];
        const deletedProviderFiles:string[]=[];
        const warnings:string[]=[];
        const cleanups=await Promise.all([...folders].map(async folder=>{
            const representative=selected.find(job=>projectJobFolder(job)===folder);
            if(!representative){return {folder,providerCleanup:{deletedFiles:[],warning:null}};}
            const states=selected
                .filter(job=>projectJobFolder(job)===folder)
                .map(projectState)
                .filter(Boolean);
            const providerCleanup=await deleteOwnedPhospheneFiles(representative.mock===true,states);
            return {folder,providerCleanup};
        }));
        for(const {folder,providerCleanup} of cleanups){
            deletedProviderFiles.push(...providerCleanup.deletedFiles);
            if(providerCleanup.warning){warnings.push(providerCleanup.warning);}
            const projectPath=join(work,folder);
            if(removeScopedDirectory(work,projectPath,`project ${folder}`)){
                deletedProjects.push(folder);
            }
        }
        const selectedIds=new Set(selected.map(job=>job.id));
        const removedArchives=removeArchivedJobRecords(folders,selectedIds);
        const deletedJobs:string[]=[];
        for(const job of selected){
            const path=join(queue,job.id);
            if(removeScopedDirectory(queue,path,`queue job ${job.id}`)){
                deletedJobs.push(job.id);
            }
        }
        return {deletedJobs,deletedProjects,deletedProviderFiles,removedArchives,warnings};
    }

    function removeDeferredSiblingRecord(job:RequestJob){
        const archived=join(queueArchive,job.id);
        if(existsSync(archived)){removeScopedDirectory(queueArchive,archived,`archived job ${job.id}`);}
        removeScopedDirectory(queue,join(queue,job.id),`queue job ${job.id}`);
    }

    async function deleteJobs(res:ServerResponse,input:any){
        if(input.confirmed!==true){throw new Error('Confirm permanent deletion first');}
        if(!Array.isArray(input.ids)||!input.ids.length||input.ids.length>50||!input.ids.every((id:unknown)=>typeof id==='string'&&jobId(id))){
            throw new TypeError('Provide 1..50 valid job IDs');
        }
        const all=jobs();
        const ids=input.ids as string[];
        const selected=ids.map(id=>all.find(job=>job.id===id));
        if(selected.some(job=>!job)){throw new Error('One or more jobs no longer exist');}
        const jobsToDelete=selected.filter((job):job is RequestJob=>job!==undefined);
        assertDeleteSelection(jobsToDelete,all);
        const activeLock=studioLockStatus(studioLockPath(work));
        if(activeLock.active){
            await Promise.all(jobsToDelete.map(async job=>{
                job.deleteAfterStop=true;
                job.archiveAfterStop=true;
                save(job);
                await requestJobControl(job,'cancel','Permanent delete requested; waiting for the active Studio worker to stop');
                if(['queued','waiting_external'].includes(job.status)){
                    job.status='cancelled';
                    job.error='Permanent deletion requested while waiting for the active Studio lock.';
                    delete job.waitingFor;
                    save(job);
                }
            }));
            return json(res,202,{
                deletedJobs:[],
                deletedProjects:[],
                deletedProviderFiles:[],
                removedArchives:[],
                warnings:[],
                stopping:jobsToDelete.map(job=>job.id)
            });
        }
        const stopping:string[]=[];
        const deferredFolders=new Set<string>();
        const running=jobsToDelete.filter(job=>job.status==='running');
        for(const job of running){
            const folder=projectJobFolder(job);
            if(folder){deferredFolders.add(folder);}
        }
        await Promise.all(running.map(async job=>{
            job.deleteAfterStop=true;
            job.archiveAfterStop=true;
            save(job);
            await requestJobControl(job,'cancel','Permanent delete requested from Production queue');
            stopping.push(job.id);
        }));
        const immediate=jobsToDelete.filter(job=>job.status!=='running');
        const deferredSiblings=immediate.filter(job=>{
            const folder=projectJobFolder(job);
            return Boolean(folder&&deferredFolders.has(folder));
        });
        for(const job of deferredSiblings){removeDeferredSiblingRecord(job);}
        const deletableNow=immediate.filter(job=>!deferredSiblings.includes(job));
        await Promise.all(deletableNow.filter(job=>{
            if(job.status!=='waiting_external'){return false;}
            const active=activeProductionStep(projectState(job));
            return typeof active?.row?.jobId==='string';
        }).map(job=>
            requestJobControl(job,'cancel','Permanent delete requested while waiting on provider')
        ));
        const result=deletableNow.length
            ?await purgeDeletedJobs(deletableNow,new Set(jobsToDelete.map(job=>job.id)))
            :{deletedJobs:[],deletedProjects:[],deletedProviderFiles:[],removedArchives:[],warnings:[]};
        json(res,stopping.length?202:200,{
            deletedJobs:[...result.deletedJobs],
            deletedProjects:result.deletedProjects,
            deletedProviderFiles:result.deletedProviderFiles,
            removedArchives:result.removedArchives,
            warnings:result.warnings,
            stopping
        });
    }

    function controlledPlanState(job:RequestJob){
        const controlPath=join(queue,job.id,'control.json');
        if(!job.planOnly||!existsSync(controlPath)){return null;}
        const control=read(controlPath);
        return {
            status:control.action==='cancel'?'cancelled' as const:'paused' as const,
            error:'Control request applied after planning completed.'
        };
    }

    async function executeRequest(job:RequestJob,lease:StudioLockLease){
        const directory=join(queue,job.id);
        const blueprintPath=requestBlueprintPath(job);
        if(job.kind==='idea'&&!existsSync(blueprintPath)){
            await runCommand(job,['plan',join(directory,'idea.txt'),blueprintPath,...(job.allowYue2?['--allow-yue2']:[])],lease);
        }
        let blueprint=validate(read(blueprintPath));
        if(job.kind==='idea'&&job.settings){
            blueprint=validate(applyOutput(blueprint,job.settings));
            atomic(blueprintPath,blueprint);
        }
        job.project=blueprint.id;
        save(job);
        if(!job.planOnly){await runCommand(job,['render',blueprintPath,...(job.mock?['--mock']:[])],lease);}
        const controlled=controlledPlanState(job);
        if(controlled){
            job.status=controlled.status;
            job.error=controlled.error;
        }else{
            job.status='done';
        }
    }

    function projectStatePath(job:RequestJob){
        if(!job.project){return null;}
        return join(work,(job.mock?'mock-':'')+job.project,'state.json');
    }

    function projectState(job:RequestJob){
        const path=projectStatePath(job);
        return path&&existsSync(path)?read(path):null;
    }

    function beginExternalWait(job:RequestJob,state:any){
        const reason=transientProviderBlockReason(job,state);
        if(!reason){return false;}
        job.status='waiting_external';
        job.waitingFor={provider:'phosphene',reason,updatedAt:new Date().toISOString()};
        job.autoRecovery={
            attempts:(job.autoRecovery?.attempts??0)+1,
            lastError:String(state?.error||job.error||reason),
            detectedAt:new Date().toISOString()
        };
        save(job);
        return true;
    }

    function prepareWorkerDropRecovery(job:RequestJob,state:any,reason:string){
        if(!state){return false;}
        const active=activeProductionStep(state);
        if(!active||!active.row?.jobId&&!isRecoverableDirectImageStep(active.key,active.row)){return false;}
        clearTransientDirectStep(state);
        state.status='interrupted';
        state.error=reason;
        delete state.runtime;
        delete state.waitingFor;
        atomic(projectStatePath(job)!,state);
        job.status='waiting_external';
        job.waitingFor={provider:'phosphene',reason,updatedAt:new Date().toISOString()};
        job.autoRecovery={
            attempts:(job.autoRecovery?.attempts??0)+1,
            lastError:reason,
            detectedAt:new Date().toISOString()
        };
        save(job);
        return true;
    }

    function prepareExternalResume(job:RequestJob,state:any){
        clearTransientDirectStep(state);
        delete state.error;
        delete state.waitingFor;
        delete state.runtime;
        state.status='interrupted';
        state.autoRecoveries=[
            ...(state.autoRecoveries??[]),
            {
                at:new Date().toISOString(),
                reason:job.waitingFor?.reason??job.error??'Provider returned',
                attempt:job.autoRecovery?.attempts??1
            }
        ];
        atomic(projectStatePath(job)!,state);
        if(job.project&&!job.planOnly){
            const compatibility=withExecution(
                job.execution??defaultExecution(),
                ()=>checkpointResumeCompatibility(requestBlueprintPath(job),job.mock===true)
            );
            if(!compatibility.compatible){
                job.status='blocked';
                job.error=compatibility.reason;
                delete job.waitingFor;
                save(job);
                return;
            }
            if(compatibility.migrationRequired){
                const style=styleReferencePolicy();
                const safeStyleMigration=style.ready&&state.styleReferenceFingerprint!==style.fingerprint;
                if(!safeStyleMigration){
                    job.status='interrupted';
                    job.error=compatibility.reason+' Use "Tiếp tục với policy mới" to confirm the runtime change.';
                    delete job.waitingFor;
                    save(job);
                    return;
                }
                job.checkpointPolicyMigration=true;
            }
        }
        job.status='queued';
        delete job.error;
        delete job.waitingFor;
        save(job);
    }

    async function pollExternalWait(job:RequestJob){
        const state=projectState(job);
        if(!state){
            job.status='blocked';
            job.error='Không tìm thấy checkpoint để tự tiếp tục khi provider idle.';
            delete job.waitingFor;
            save(job);
            return;
        }
        const status=await phospheneStatus(true);
        if(status?.unavailable){
            job.waitingFor={provider:'phosphene',reason:`Chờ Phosphene kết nối lại: ${status.error}`,updatedAt:new Date().toISOString()};
            save(job);
            return;
        }
        const recovery=ownedProviderRecovery(state,status);
        if(!recovery.ready){
            job.waitingFor={provider:'phosphene',reason:recovery.reason||'Đang chờ provider local.',updatedAt:new Date().toISOString()};
            save(job);
            return;
        }
        prepareExternalResume(job,state);
    }

    function workerFailureStatus(job:RequestJob,error:unknown){
        const state=projectState(job),control=controlForJob(job);
        if(control){return {status:control.action==='cancel'?'cancelled' as const:'paused' as const,error:`Production ${control.action} request applied.`,state,control};}
        if(state?.status==='paused'||state?.status==='cancelled'){return {status:state.status,error:String(error),state,control};}
        const reason=transientProviderBlockReason(job,state);
        return {status:reason?'waiting_external' as const:'blocked' as const,error:String(error),reason,state,control};
    }

    function recordWorkerFailure(job:RequestJob,error:unknown){
        const attempts=(job.lockRecoveryAttempts??0)+1;
        if(isStudioLockHandoffFailure(error)&&attempts<=3){
            job.lockRecoveryAttempts=attempts;
            job.status='queued';
            job.error=`Studio lock handoff đang tự phục hồi (${attempts}/3); worker sẽ được khởi động lại an toàn.`;
            delete job.waitingFor;
            return;
        }
        if(isDroppedWorkerFailure(error)&&prepareWorkerDropRecovery(
            job,
            projectState(job),
            'Studio worker exited unexpectedly. Studio is reconciling the active provider job and will resume from the saved checkpoint.'
        )){
            return;
        }
        const outcome=workerFailureStatus(job,error);
        job.status=outcome.status;
        job.error=outcome.error;
        if(outcome.status!=='waiting_external'){return;}
        job.waitingFor={provider:'phosphene',reason:outcome.reason||outcome.error,updatedAt:new Date().toISOString()};
        job.autoRecovery={
            attempts:(job.autoRecovery?.attempts??0)+1,
            lastError:String(error),
            detectedAt:new Date().toISOString()
        };
    }

    function mergeConcurrentControl(job:RequestJob){
        const persistedPath=join(queue,job.id,'job.json');
        if(!existsSync(persistedPath)){return;}
        const persisted=read(persistedPath) as RequestJob;
        job.control=persisted.control;
        job.providerCancellation=persisted.providerCancellation;
        job.archiveAfterStop=persisted.archiveAfterStop;
        job.deleteAfterStop=persisted.deleteAfterStop;
    }

    async function runQueueJob(job:RequestJob){
        if(job.deleteAfterStop||job.archiveAfterStop){return;}
        let lease:StudioLockLease;
        try{
            lease=acquireStudioLock(studioLockPath(work),`Queue job ${job.id}`);
        }catch(error){
            if(error instanceof StudioLockActiveError){return;}
            throw error;
        }
        working=true;
        job.status='running';
        const runStartedAt=new Date().toISOString();
        job.firstStartedAt=job.firstStartedAt??job.startedAt??runStartedAt;
        job.lastRunStartedAt=runStartedAt;
        if(job.currentTaskKey){job.currentTaskStartedAt=runStartedAt;}
        job.startedAt=job.firstStartedAt;
        job.runtimePersistenceVersion=1;
        delete job.error;
        save(job);
        try{
            await executeRequest(job,lease);
            delete job.lockRecoveryAttempts;
        }catch(error){
            recordWorkerFailure(job,error);
        }finally{
            mergeConcurrentControl(job);
            save(job);
            if((job.deleteAfterStop||job.archiveAfterStop)&&!['queued','running','waiting_external'].includes(job.status)){
                try{
                    await purgeDeletedJobs([job]);
                }catch(error){
                    job.error=`Worker stopped, but permanent project deletion failed: ${String(error)}`;
                    delete job.deleteAfterStop;
                    delete job.archiveAfterStop;
                    save(job);
                }
            }
            job.lastRunEndedAt=new Date().toISOString();
            working=false;
            if(existsSync(join(queue,job.id,'job.json'))){save(job);}
            releaseStudioLock(lease);
        }
    }

    async function purgePendingDeletions(){
        const pendingDeletes=jobs().filter(job=>job.deleteAfterStop||job.archiveAfterStop);
        if(!pendingDeletes.length){return false;}
        let lease:StudioLockLease;
        try{
            lease=acquireStudioLock(studioLockPath(work),'Permanent queue cleanup');
        }catch(error){
            if(error instanceof StudioLockActiveError){return true;}
            throw error;
        }
        try{
            await purgeDeletedJobs(pendingDeletes,new Set(pendingDeletes.map(job=>job.id)));
        }catch(error){
            for(const job of pendingDeletes){
                const current=jobs().find(item=>item.id===job.id);
                if(!current){continue;}
                current.error=`Permanent project deletion deferred but failed: ${String(error)}`;
                delete current.deleteAfterStop;
                delete current.archiveAfterStop;
                save(current);
            }
        }finally{
            releaseStudioLock(lease);
        }
        return true;
    }

    const orphanLockGrace=new Map<string,number>();
    function interruptOrphanedWorker(rows:RequestJob[]){
        const lock=studioLockStatus(studioLockPath(work));
        const active=rows.find(item=>item.status==='running');
        const runningIds=new Set(rows.filter(item=>item.status==='running').map(item=>item.id));
        for(const id of orphanLockGrace.keys()){
            if(!runningIds.has(id)){orphanLockGrace.delete(id);}
        }
        if(!active){return false;}
        if(lock.active){
            orphanLockGrace.delete(active.id);
            return false;
        }
        const firstSeen=orphanLockGrace.get(active.id)??Date.now();
        orphanLockGrace.set(active.id,firstSeen);
        if(Date.now()-firstSeen<3000){return true;}
        const orphaned=active;
        orphanLockGrace.delete(orphaned.id);
        if(prepareWorkerDropRecovery(
            orphaned,
            projectState(orphaned),
            'Studio process restarted while this worker was active. Waiting for Phosphene to become safe, then resuming the same checkpoint automatically.'
        )){
            return true;
        }
        orphaned.status='interrupted';
        orphaned.error='Worker process exited before updating this queue record. Resume from the saved checkpoint.';
        save(orphaned);
        return true;
    }

    function recoverDroppedWorkerFailure(rows:RequestJob[]){
        const lock=studioLockStatus(studioLockPath(work));
        if(lock.active){return false;}
        const job=rows.find(item=>
            item.status==='blocked'&&
            isDroppedWorkerFailure(item.error)&&
            (item.autoRecovery?.attempts??0)<3
        );
        if(!job){return false;}
        return prepareWorkerDropRecovery(
            job,
            projectState(job),
            'Recovered an unexpected worker exit. Studio will reattach or retry only after Phosphene reports the GPU is safe and idle.'
        );
    }

    function recoverBlockedLockHandoff(rows:RequestJob[]){
        const lock=studioLockStatus(studioLockPath(work));
        if(lock.active){return false;}
        const job=rows.find(item=>
            item.status==='blocked'&&
            isStudioLockHandoffFailure(item.error)&&
            (item.lockRecoveryAttempts??0)<3
        );
        if(!job){return false;}
        job.status='queued';
        job.error='Lock Studio cũ đã nhả. Queue sẽ tự thử lại worker, không cần xóa tay .gpu.lock.';
        delete job.waitingFor;
        save(job);
        return true;
    }

    async function pump(){
        if(working){return;}
        if(await purgePendingDeletions()){return;}
        const queuedRows=jobs();
        if(interruptOrphanedWorker(queuedRows)){return;}
        if(recoverDroppedWorkerFailure(queuedRows)){return;}
        if(recoverBlockedLockHandoff(queuedRows)){return;}
        const blocked=queuedRows.find(item=>item.status==='blocked'&&transientProviderBlockReason(item,projectState(item)));
        if(blocked){
            beginExternalWait(blocked,projectState(blocked));
            await pollExternalWait(blocked);
            return;
        }
        const externalWait=queuedRows.find(item=>item.status==='waiting_external');
        if(externalWait){
            await pollExternalWait(externalWait);
            if(externalWait.status==='waiting_external'){return;}
        }
        const job=jobs().find(item=>item.status==='queued');
        if(!job){return;}
        await runQueueJob(job);
    }

    let timer:ReturnType<typeof setInterval>|null=null;
    const startQueuePump=()=>{
        if(timer){return;}
        timer=setInterval(()=>void pump().catch(console.error),1500);
    };

    async function handleRevision(res:ServerResponse,input:any){
        if(!projectId(input.folder)||!existsSync(join(work,input.folder,'blueprint.json'))){throw new Error('Unknown project');}
        const blueprint=validate(read(join(work,input.folder,'blueprint.json')));
        const prompt=revisionPrompt(blueprint,input.shot,input.comment);
        if(input.action==='prompt'){return json(res,200,{prompt});}
        if(input.action==='apply'){
            const id=`${blueprint.id.slice(0,44)}-rev-${randomUUID().slice(0,8)}`;
            return json(res,200,{blueprint:applyRevision(blueprint,input.shot,input.proposal,id)});
        }
        if(input.action==='ai'){
            if(working||jobs().some(job=>job.status==='queued'||job.status==='waiting_external')){throw new Error('Wait until production queue is idle');}
            working=true;
            try{
                allowOllama();
                if(provider()==='hybrid'){
                    const phosphene=await Phosphene.discover();
                    await phosphene.idle();
                }
                return json(res,200,{proposal:await proposeRevision(blueprint,input.shot,input.comment)});
            }finally{
                working=false;
            }
        }
        throw new Error('Unknown revision action');
    }

    function createQueuedJob(input:any,profile:ExecutionProfile,blueprint:any){
        const id=randomUUID();
        const directory=join(queue,id);
        mkdirSync(directory,{recursive:true});
        const job:RequestJob={
            id,
            kind:input.kind,
            status:'queued',
            createdAt:new Date().toISOString(),
            project:blueprint?.id,
            allowYue2:input.kind==='idea'&&input.allowYue2===true,
            mock:input.kind==='blueprint'&&input.mock===true,
            planOnly:input.kind==='idea'&&input.planOnly===true,
            settings:input.settings?outputSettings(input.settings):undefined,
            execution:profile
        };
        if(blueprint){atomic(join(directory,'production.json'),blueprint);}
        else{writeFileSync(join(directory,'idea.txt'),input.idea);}
        save(job);
        return job;
    }

    async function generationCheck(path:string,input:any,profile:ExecutionProfile,blueprint:any){
        if(path!=='/api/generate'){return undefined;}
        if(!blueprint||input.mock===true){throw new Error('Generate requires a real Blueprint');}
        const check=includeSubmissionConflict(blueprint,false,await livePreflight(applyProvider(blueprint)));
        if(check.blocked||check.compliancePending.length){return {...check,submitted:false};}
        const confirmed=Array.isArray(input.confirmedUnknown)?input.confirmedUnknown:[];
        if(check.unknown.length&&JSON.stringify(check.unknown)!==JSON.stringify(confirmed)){return {...check,submitted:false};}
        if(working||jobs().some(job=>job.status==='queued'||job.status==='running'||job.status==='waiting_external')){
            return {...check,blocked:true,submitted:false,requirements:[...check.requirements,{name:'Studio production queue',state:'waiting',action:'Wait for the current Studio production to finish.'}]};
        }
        return check;
    }

    async function handleSubmit(res:ServerResponse,path:string,input:any,profile:ExecutionProfile){
        const blueprint=validateSubmission(input,profile);
        const conflict=submissionConflict(blueprint,input.mock===true);
        if(path==='/api/submit'&&conflict){throw new Error(conflict.action);}
        const check=await generationCheck(path,input,profile,blueprint);
        if(check&&'submitted' in check&&check.submitted===false){return json(res,200,check);}
        const job=createQueuedJob(input,profile,blueprint);
        if(check){
            atomic(join(queue,job.id,'preflight-at-submit.json'),check);
            return json(res,202,{...job,submitted:true,checkedAt:check.checkedAt});
        }
        return json(res,202,job);
    }

    function listProjects(){
        return readdirSync(work,{withFileTypes:true})
            .filter(entry=>entry.isDirectory()&&projectId(entry.name)&&existsSync(join(work,entry.name,'state.json')))
            .map(entry=>({...read(join(work,entry.name,'state.json')),folder:entry.name}));
    }

    function projectDirectory(folder:unknown){
        if(typeof folder!=='string'||!projectId(folder)){throw new TypeError('Invalid project folder');}
        const path=resolve(work,folder);
        const inside=relative(resolve(work),path);
        if(!inside||inside.startsWith('..')||isAbsolute(inside)){
            throw new Error('Refusing unsafe project folder');
        }
        if(!existsSync(path)){throw new Error('Unknown project checkpoint');}
        const stat=lstatSync(path);
        if(stat.isSymbolicLink()||!stat.isDirectory()){
            throw new Error('Refusing unsafe project folder');
        }
        if(!existsSync(join(path,'state.json'))){throw new Error('Project checkpoint is incomplete');}
        return path;
    }

    async function openProjectFolder(res:ServerResponse,input:any){
        const folderPath=projectDirectory(input.folder);
        let command=process.env.STUDIO_FOLDER_OPENER?.trim()||'';
        if(!command&&process.platform==='darwin'){command='/usr/bin/open';}
        if(!command&&process.platform==='win32'){command='explorer.exe';}
        if(!command&&process.platform==='linux'){command='xdg-open';}
        if(!command){throw new Error('Opening folders is not supported on this operating system');}
        await new Promise<void>((resolveOpen,rejectOpen)=>{
            execFile(command,[folderPath],{timeout:10000,windowsHide:true},error=>{
                if(error){rejectOpen(new Error(`Cannot open project folder: ${error.message}`));return;}
                resolveOpen();
            });
        });
        return json(res,200,{folder:input.folder,opened:true});
    }

    async function purgeUnqueuedProject(folder:string){
        const folderPath=projectDirectory(folder);
        const state=read(join(folderPath,'state.json'));
        const archived=archivedJobs().filter(job=>projectJobFolder(job)===folder);
        const mock=archived.some(job=>job.mock===true)||folder.startsWith('mock-');
        const providerCleanup=await deleteOwnedPhospheneFiles(mock,[state]);
        const deletedProjects=removeScopedDirectory(work,folderPath,`project ${folder}`)?[folder]:[];
        const removedArchives=removeArchivedJobRecords(new Set([folder]),new Set());
        return {
            deletedJobs:[],
            deletedProjects,
            deletedProviderFiles:providerCleanup.deletedFiles,
            removedArchives,
            warnings:providerCleanup.warning?[providerCleanup.warning]:[],
            stopping:[]
        };
    }

    async function deleteProject(res:ServerResponse,input:any){
        if(input.confirmed!==true){throw new Error('Confirm permanent project deletion first');}
        projectDirectory(input.folder);
        const folder=input.folder as string;
        const related=jobs().filter(job=>projectJobFolder(job)===folder);
        if(related.length){
            return deleteJobs(res,{ids:related.map(job=>job.id),confirmed:true});
        }
        return json(res,200,await purgeUnqueuedProject(folder));
    }

    function reconcileResumeCheckpoint(job:RequestJob){
        const state=projectState(job);
        if(state&&!['paused','cancelled','blocked','interrupted'].includes(state.status)){
            const active=activeProductionStep(state);
            if(active?.row?.jobId||isRecoverableDirectImageStep(active?.key||state.current,active?.row??state.steps?.[state.current])){
                clearTransientDirectStep(state);
                state.status='interrupted';
                state.autoRecoveries=[
                    ...(state.autoRecoveries??[]),
                    {at:new Date().toISOString(),reason:'Confirmed manual Resume after an interrupted worker/provider handoff.',attempt:state.autoRecoveries?.length?state.autoRecoveries.length+1:1}
                ];
                delete state.error;
                delete state.waitingFor;
                delete state.runtime;
                atomic(projectStatePath(job)!,state);
            }
        }
    }

    function handleResume(res:ServerResponse,input:any){
        if(typeof input.id!=='string'||!jobId(input.id)){throw new Error('Invalid job id');}
        const job=jobs().find(item=>item.id===input.id);
        if(!job||!['blocked','interrupted','paused','cancelled'].includes(job.status)){throw new Error('Only blocked/interrupted/paused/cancelled requests can resume');}
        if(input.confirmed!==true){throw new Error('Confirm queue and stale lock reconciliation first');}
        reconcileResumeCheckpoint(job);
        if(job.project&&!job.planOnly){
            const compatibility=withExecution(job.execution??defaultExecution(),()=>checkpointResumeCompatibility(requestBlueprintPath(job),job.mock===true));
            if(!compatibility.compatible){throw new Error(compatibility.reason);}
            job.checkpointPolicyMigration=compatibility.migrationRequired;
        }else{
            job.checkpointPolicyMigration=false;
        }
        const control=join(queue,job.id,'control.json');
        if(existsSync(control)){unlinkSync(control);}
        delete job.control;
        delete job.providerCancellation;
        delete job.archiveAfterStop;
        delete job.deleteAfterStop;
        delete job.lockRecoveryAttempts;
        job.status='queued';
        delete job.error;
        save(job);
        return json(res,202,job);
    }

    async function handleControl(res:ServerResponse,input:any){
        if(typeof input.id!=='string'||!jobId(input.id)||!['pause','cancel'].includes(input.action)){throw new Error('Invalid production control request');}
        const job=jobs().find(item=>item.id===input.id);
        if(!job){throw new Error('Unknown job');}
        if(job.status==='queued'||job.status==='waiting_external'){
            job.status=input.action==='cancel'?'cancelled':'paused';
            job.error=job.waitingFor?'Provider wait stopped by user.':'Provider work never started.';
            delete job.waitingFor;
            save(job);
            return json(res,200,job);
        }
        if(job.status!=='running'){throw new Error('Only queued or running jobs can be controlled');}
        const result=await requestJobControl(job,input.action,typeof input.reason==='string'?input.reason:undefined);
        return json(res,202,{
            ...job,
            control:result.control,
            providerCancellation:result.providerCancellation,
            immediate:true
        });
    }

    async function handlePost(req:IncomingMessage,res:ServerResponse,path:string,authorizedRemote=false){
        if(!authorizedRemote&&!allowLocalOrigin(req)){return json(res,403,{error:'Local browser origin and JSON required'});}
        const input=await body(req);
        if(path==='/api/draft'){
            const draft=validateDraft(input.draft);
            const existing=existsSync(draftFile)?validateDraft(read(draftFile)):null;
            if(existing&&Date.parse(existing.savedAt)>Date.parse(draft.savedAt)){return json(res,409,{error:'A newer draft is already saved. Reload Studio before editing in another tab.'});}
            atomic(draftFile,draft);
            return json(res,200,{savedAt:draft.savedAt});
        }
        const profile=parseExecution(input.execution);
        return withExecution(profile,async()=>{
            if(path==='/api/revision'){return handleRevision(res,input);}
            if(['/api/chatgpt-prompt','/api/repair-prompt','/api/agent-plan','/api/align-usage','/api/validate-blueprint'].includes(path)){return handleBlueprintPost(res,path,input,profile,availablePromptProjectId);}
            if(path==='/api/demo'){
                if(!mockUI()){throw new Error('Mock disabled in production UI; use explicit CLI tests.');}
                return json(res,202,createQueuedJob({...input,kind:'blueprint',demo:true,mock:true},profile,{id:'paper-star-animatic'}));
            }
            if(path==='/api/preflight'){
                if(provider()==='ollama'){return json(res,200,{requirements:[{name:'Media engine',state:'missing',action:'Switch to hybrid or phosphene for live media.'}]});}
                const blueprint=blueprintInput(input);
                assertBrief(blueprint,input.brief);
                assertExecutionSettings(profile,blueprint);
                return json(res,200,includeSubmissionConflict(blueprint,false,await livePreflight(applyProvider(blueprint))));
            }
            if(path==='/api/submit'||path==='/api/generate'){return handleSubmit(res,path,input,profile);}
            if(path==='/api/resume'){return handleResume(res,input);}
            if(path==='/api/control'){return handleControl(res,input);}
            if(path==='/api/jobs/delete'||path==='/api/jobs/archive'){return deleteJobs(res,input);}
            if(path==='/api/projects/delete'){return deleteProject(res,input);}
            if(path==='/api/projects/open-folder'){return openProjectFolder(res,input);}
            return json(res,404,{error:'Unknown route'});
        });
    }

    function serveBrand(res:ServerResponse,name:string){
        const allowed=new Set(['logo.png','thumbnail.png','favicon.png','emblem.png']);
        if(!allowed.has(name)){json(res,404,{error:'Not found'});return;}
        const file=join(process.cwd(),'public',name);
        if(!existsSync(file)){json(res,404,{error:'Not found'});return;}
        serveRange({headers:{}} as IncomingMessage,res,file,'image/png',{'cache-control':'public, max-age=86400'});
    }

    async function serveExactGet(res:ServerResponse,url:URL,path:string){
        const handlers:Record<string,()=>void|Promise<void>>={
            '/api/bridge-config':()=>json(res,200,remotePairing()),
            '/api/draft':()=>json(res,200,{draft:existsSync(draftFile)?validateDraft(read(draftFile)):null}),
            '/api/director-kit':()=>json(res,200,directorKit()),
            '/api/capabilities':()=>json(res,200,{version:'4.1.0',hardware:hardwareProfile(),qualityProfile:process.env.STUDIO_QUALITY_PROFILE||'reference-commercial-m1max64',provider:provider(),interpolation:motionMethod(),addons:addonMatrix,mockUI:mockUI(),comfyEnabled:comfyEnabled(),execution:defaultExecution(),agentSurface:['agent-plan','preflight','generate','job-control','resume']}),
            '/api/comfy-status':()=>serveComfyStatus(res),
            '/api/jobs':async()=>{
                const queueJobs=jobs();
                const needsProvider=queueJobs.some(job=>job.status==='running'||job.status==='waiting_external');
                const live=needsProvider?await phospheneStatus():null;
                json(res,200,queueJobs.map(job=>jobView(job,live)));
            },
            '/api/ollama-status':()=>serveOllamaStatus(res,url),
            '/api/live-status':()=>serveLiveStatus(res),
            '/api/projects':()=>json(res,200,listProjects())
        };
        const handler=handlers[path];
        if(!handler){return false;}
        await handler();
        return true;
    }

    function handleShotReview(req:IncomingMessage,res:ServerResponse,path:string){
        const [, , ,project,shot]=path.split('/');
        if(!projectId(project)||!projectId(shot)){throw new Error('Invalid review ID');}
        const base=join(work,project);
        const state=read(join(base,'state.json'));
        const blueprint=validate(read(join(base,'blueprint.json')));
        const approved=state.steps?.['approved-'+shot]?.status==='done'&&state.steps?.['review-ready-'+shot]?.status==='done';
        if(!blueprint.shots.some(item=>item.id===shot)||!approved){return json(res,404,{error:'Shot preview not ready'});}
        const file=join(base,'shots',shot+'-review.mp4');
        if(!existsSync(file)){return json(res,404,{error:'Shot preview not ready'});}
        const relativePath=relative(realpathSync(base),realpathSync(file));
        if(relativePath.startsWith('..')||isAbsolute(relativePath)){throw new Error('Unsafe preview path');}
        serveRange(req,res,file,'video/mp4',{'cache-control':'no-store'});
    }

    function handleRenderArtifact(req:IncomingMessage,res:ServerResponse,path:string){
        const [, , ,folder,shot,artifact]=path.split('/');
        if(!folder||!shot||!artifact||!projectId(folder)||!projectId(shot)){
            return json(res,400,{error:'Invalid production preview request'});
        }
        const base=join(work,folder);
        const blueprintPath=join(base,'blueprint.json');
        const statePath=join(base,'state.json');
        if(!existsSync(blueprintPath)||!existsSync(statePath)){
            return json(res,404,{error:'Production preview not found'});
        }
        let result:ReturnType<typeof resolveProductionPreviewArtifact>;
        try{
            result=resolveProductionPreviewArtifact(work,folder,validate(read(blueprintPath)),read(statePath),shot,artifact);
        }catch(error){
            return json(res,404,{error:String(error).replace(/^Error:\s*/,'')});
        }
        serveRange(req,res,result.file,result.type,{'cache-control':'no-store'});
    }

    function handleMedia(req:IncomingMessage,res:ServerResponse,path:string){
        const [, ,project,name]=path.split('/');
        const allowed=new Set(['film-supervisor.json','studio-plan.json','final.mp4','report.json','provenance.json','provenance-claim.json','timeline.json','timeline.edl','timeline.fcp.xml','timeline.csv','sequence-plan.json','audio-events.json','soundtrack-plan.json','visual-memory.json','en.srt','vi.srt','en.vtt','vi.vtt','bilingual.mp4','bilingual.ass']);
        if(!projectId(project)||!allowed.has(name)){throw new Error('Invalid media path');}
        const base=join(work,project);
        const file=join(base,'exports',name);
        if(!existsSync(file)||read(join(base,'state.json')).status!=='done'){return json(res,404,{error:'No approved technical export'});}
        serveRange(req,res,file,contentType(name));
    }

    function serveBlueprintGet(res:ServerResponse,path:string){
        const id=path.split('/').at(-1)!;
        if(!projectId(id)){throw new Error('Invalid project');}
        json(res,200,validate(read(join(work,id,'blueprint.json'))));
    }
    function servePlanGet(res:ServerResponse,path:string){
        const id=path.split('/').at(-1)!;
        if(!jobId(id)){throw new Error('Invalid id');}
        const job=jobs().find(item=>item.id===id);
        if(!job?.planOnly||job.status!=='done'){throw new Error('No completed plan');}
        json(res,200,validate(read(join(queue,id,'production.json'))));
    }
    function serveLogGet(res:ServerResponse,path:string){
        const id=path.split('/').at(-1)!;
        if(!jobId(id)){throw new Error('Invalid id');}
        const file=join(queue,id,'studio.log');
        json(res,200,{log:existsSync(file)?readFileSync(file,'utf8').slice(-18000):''});
    }
    function serveJobBlueprintGet(res:ServerResponse,path:string){
        const id=path.split('/').at(-1)!;
        if(!jobId(id)){throw new Error('Invalid id');}
        const job=jobs().find(item=>item.id===id);
        if(!job){throw new Error('Unknown job');}
        const file=requestBlueprintPath(job);
        if(!existsSync(file)){throw new Error('Job has no Blueprint yet');}
        json(res,200,{blueprint:read(file),job:{id:job.id,status:job.status,project:job.project}});
    }
    function serveFilmReviewGet(res:ServerResponse,path:string){
        const id=path.split('/').at(-1)!;
        if(!projectId(id)){throw new Error('Invalid project ID');}
        const file=join(work,id,'qa','film-supervisor.json');
        if(existsSync(file)){json(res,200,read(file));return;}
        json(res,404,{error:'Film review not ready'});
    }
    function handleApiPrefixGet(req:IncomingMessage,res:ServerResponse,path:string){
        const prefix=['/api/blueprint/','/api/plan/','/api/log/','/api/job-blueprint/','/api/shot-review/','/api/render-artifact/','/api/film-review/','/media/'].find(value=>path.startsWith(value));
        if(!prefix){return false;}
        if(prefix==='/api/blueprint/'){serveBlueprintGet(res,path);}
        if(prefix==='/api/plan/'){servePlanGet(res,path);}
        if(prefix==='/api/log/'){serveLogGet(res,path);}
        if(prefix==='/api/job-blueprint/'){serveJobBlueprintGet(res,path);}
        if(prefix==='/api/shot-review/'){handleShotReview(req,res,path);}
        if(prefix==='/api/render-artifact/'){handleRenderArtifact(req,res,path);}
        if(prefix==='/api/film-review/'){serveFilmReviewGet(res,path);}
        if(prefix==='/media/'){handleMedia(req,res,path);}
        return true;
    }

    async function handleGet(req:IncomingMessage,res:ServerResponse,url:URL){
        const path=url.pathname;
        if(path==='/'){serveDashboard(res);return;}
        if(path==='/favicon.ico'){serveBrand(res,'favicon.png');return;}
        if(path.startsWith('/brand/')){serveBrand(res,path.split('/').at(-1)!);return;}
        if(await serveExactGet(res,url,path)){return;}
        if(handleApiPrefixGet(req,res,path)){return;}
        json(res,404,{error:'Not found'});
    }

    const server=createServer(async(req,res)=>{
        try{
            res.setHeader('X-Content-Type-Options','nosniff');
            res.setHeader('Referrer-Policy','no-referrer');
            res.setHeader('X-Frame-Options','DENY');
            res.setHeader('Cross-Origin-Resource-Policy','cross-origin');
            if(req.headers.host!==`127.0.0.1:${port}`&&req.headers.host!==`localhost:${port}`){return json(res,403,{error:'Loopback host only'});}
            const url=new URL(req.url||'/',origin);
            const remoteAccess=authorizeRemoteRequest(req,res,url,remoteToken);
            if(remoteAccess.handled){return;}
            if(req.method==='POST'){return await handlePost(req,res,url.pathname,remoteAccess.authorizedRemote);}
            if(req.method!=='GET'){return json(res,405,{error:'Method not allowed'});}
            return await handleGet(req,res,url);
        }catch(error){
            if(!res.headersSent){json(res,400,{error:String(error)});}
            else{res.end();}
        }
    });
    server.once('listening',startQueuePump);
    server.once('close',()=>{if(timer){clearInterval(timer);timer=null;}});
    server.once('error',()=>{if(timer){clearInterval(timer);timer=null;}});
    server.listen(port,'127.0.0.1',()=>console.log(`Studio http://127.0.0.1:${port}`));
    return server;
}
