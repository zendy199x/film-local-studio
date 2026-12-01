import {spawnSync} from 'node:child_process';
import {existsSync} from 'node:fs';
import {ComfyUI,enabled,requiresWan,wanGraph,upscaleGraph,aiUpscale} from './comfyui.ts';
import {provider,motionMethod,rifeConfig,trainingEnabled} from './advanced.ts';
import type {Blueprint} from './contracts.ts';
import {fluxRequirement} from './flux-image.ts';
import {finishRequirement} from './phosphene-finish.ts';
import {hardwareRequirement} from './hardware-profile.ts';
import {oneShotOptions,oneShotPayload,oneShotRequestFromPlan} from './native-sequence.ts';
import {Phosphene} from './phosphene.ts';
import {complianceRequirements} from './provenance.ts';
import {referenceCapabilityIssues} from './reference-manifest.ts';
import {nativeSequencePlan,optimizeNativeSequencePlan,sequencePolicy} from './sequence.ts';
import {verifyOllamaModel} from './vision.ts';
import {estimateProduction} from './production-estimate.ts';

export type Requirement={
    name:string;
    state:'ready'|'missing'|'unknown'|'waiting';
    action:string;
    category?:'model'|'runtime'|'hardware'|'compliance'|'policy'|'qa'|'workflow';
    progress?:number;
    displayStatus?:string;
};

const uiRequirement=(name:string)=>`Phosphene → Models → ${name} → Download. Studio sẽ kiểm tra readiness thực tế tự động sau khi tải.`;

function engineState(info:any,status:any,keys:string[]){
    const advertised=keys.map(key=>info?.engines?.[key]?.available).find(value=>typeof value==='boolean');
    if(keys[0]==='ltx'&&typeof status?.base_available==='boolean'&&(status.base_available===false||advertised===undefined)){
        return status.base_available;
    }
    return advertised;
}

function engineRequirement(info:any,status:any,name:string,keys:string[],action:string):Requirement{
    const value=engineState(info,status,keys);
    let state:Requirement['state']='unknown';
    if(value===true){state='ready';}
    if(value===false){state='missing';}
    return {name,state,category:'model',action};
}

function addEngineRequirements(rows:Requirement[],b:Blueprint,info:any,status:any){
    const engines=new Set([
        ...b.shots.map(shot=>shot.engine),
        ...(b.shots.some(shot=>shot.soundMode==='regenerate')?['h3']:[])
    ]);
    for(const engine of engines){
        const label=engine==='h3'?'Hailuo H3':'LTX-2.5';
        rows.push(engineRequirement(info,status,label,[engine],uiRequirement(label)));
    }
}

function addHighEngineRequirements(rows:Requirement[],b:Blueprint,status:any){
    if(b.quality==='high'&&b.shots.some(shot=>shot.engine==='h3')){
        const h3=rows.find(row=>row.name==='Hailuo H3');
        if(h3?.state==='ready'){
            h3.action='High / Best · H3 runtime ready. M1 Max profile selects Full (BF16) in Phosphene and Turbo 1.3 only when its runner capability is advertised; active precision is not verified by the status API. No downgrade is requested.';
        }
    }
    if(b.quality==='high'&&b.shots.some(shot=>shot.engine==='ltx')){
        const baseReady=rows.some(row=>row.name==='LTX-2.5'&&row.state==='ready');
        let state:Requirement['state']='unknown';
        if(status?.q8_available===false){state='missing';}
        if(status?.q8_available===true&&baseReady){state='ready';}
        rows.push({name:'LTX High (Q8)',state,category:'model',action:uiRequirement('LTX High / Q8 weights')+' High requires Q8; check installed variant. Runner will reject missing pack; no downgrade.'});
    }
}

function addVideoRequirements(rows:Requirement[],b:Blueprint,info:any,status:any){
    addEngineRequirements(rows,b,info,status);
    addHighEngineRequirements(rows,b,status);
}

function addImageRequirements(rows:Requirement[],b:Blueprint,info:any,imageStatus:unknown){
    if(b.imageEngine==='flux3'){
        rows.push(fluxRequirement(imageStatus));
    }else{
        const label=b.imageEngine==='h3image'?'MiniMax-H3-Image':'Image engine';
        rows.push(engineRequirement(info,{},label,[b.imageEngine],uiRequirement(label)));
    }
    if(b.imageEngine!=='flux3'&&info?.engines?.image?.available===false){
        rows.push({name:'Image runtime',state:'missing',action:uiRequirement(b.imageEngine==='h3image'?'MiniMax-H3-Image':'FLUX 3 [klein]')});
    }
}

function addAudioRequirements(rows:Requirement[],b:Blueprint,info:any,status:any){
    if(b.shots.some(shot=>shot.dialogue)){
        rows.push(engineRequirement(info,status,'Qwen3-TTS',['speech','tts'],uiRequirement('Qwen3-TTS')));
    }
    if(b.music.mode==='yue2'){
        rows.push(engineRequirement(info,status,'YuE2',['music'],uiRequirement('YuE2')+' Best soundtrack lane is requested; no creative downgrade.'));
    }
    if(b.shots.some(shot=>shot.soundMode==='regenerate')){
        rows.push({name:'H3 Add Sound',state:status?.h3?.video_to_audio===true?'ready':'missing',category:'runtime',action:uiRequirement('Hailuo H3')+' Update runner if still unavailable.'});
    }
}

function addCapabilityRequirements(rows:Requirement[],b:Blueprint,status:any){
    if(process.env.STUDIO_NATIVE_CONTINUATION==='1'&&b.shots.some(shot=>shot.cinematic?.transition==='continuous'&&shot.engine==='h3')){
        const available=status?.h3?.extend===true;
        rows.push({name:available?'H3 native Extend':'Continuation — frame fallback',state:'ready',action:available?'Runner advertises Extend. Eligible no-dialogue native-sound high-quality pairs can use it.':'Not advertised: use approved-frame I2V continuation instead. No forced upgrade.'});
    }
    if(b.shots.some(shot=>shot.endKeyframe)){
        rows.push({name:'H3 Keyframes',state:status?.h3?.keyframes===true?'ready':'missing',action:uiRequirement('Hailuo H3')+' Update the runner or disable endKeyframe.'});
    }
    if(b.shots.some(shot=>shot.dialogue&&shot.engine==='h3')){
        rows.push({name:'H3 audio-driven video',state:status?.h3?.audio_drive===true?'ready':'missing',action:uiRequirement('Hailuo H3')+' Update runner or revise blueprint to LTX.'});
    }
}

function downloadProgress(status:any){
    const progress=status?.app_models;
    if(typeof progress?.done_bytes!=='number'||typeof progress?.total_bytes!=='number'||progress.total_bytes<=0){return undefined;}
    return Math.max(0,Math.min(100,Math.floor(100*progress.done_bytes/progress.total_bytes)));
}

function addRuntimeRequirements(rows:Requirement[],b:Blueprint,status:any){
    const downloading=Boolean(status?.app_models?.locked||status?.app_models?.active===true||status?.restart_busy_reason==='model_download'||status?.deferred_downloads?.active===true);
    if(downloading){
        rows.push({name:'Model download',state:'waiting',category:'runtime',action:'Background downloads are informational when all required models are ready. The runner may still defer or reject jobs if it is locked.',progress:downloadProgress(status)});
    }
    const h3Hold=status?.hold?.scope==='h3'&&b.shots.some(shot=>shot.engine==='h3');
    const busy=Boolean(status?.paused||status?.current||status?.running||status?.gpu?.busy||(status?.queue??[]).length||status?.engine_restart?.restarting||status?.hold?.scope==='all'||h3Hold||status?.restart_busy_reason==='engine_install');
    if(busy){
        rows.push({name:'Phosphene runtime / queue',state:'waiting',category:'runtime',action:status?.paused?'Resume the Phosphene queue after reviewing its reason.':'Wait until Phosphene finishes existing work or engine reload.'});
    }
}

export function modelRequirements(b:Blueprint,info:any,status:any,imageStatus?:unknown):Requirement[]{
    const rows:Requirement[]=[hardwareRequirement(),...referenceCapabilityIssues(b),...complianceRequirements(b)];
    if(b.quality==='high'){rows.push(finishRequirement(status));}
    addVideoRequirements(rows,b,info,status);
    addImageRequirements(rows,b,info,imageStatus);
    addAudioRequirements(rows,b,info,status);
    addCapabilityRequirements(rows,b,status);
    addRuntimeRequirements(rows,b,status);
    return rows;
}

async function ollamaRequirements(rows:Requirement[],b:Blueprint){
    if(provider()!=='phosphene'&&process.env.STUDIO_REQUIRE_VISION==='1'&&b.review?.mode!=='vision'){
        rows.push({name:'Vision quality policy',state:'missing',action:'Set review.mode to vision, attempts to 3 and threshold to 0.82; install the local vision model. For deliberate technical-only testing, set STUDIO_REQUIRE_VISION=0 in .env.'});
    }
    if(provider()==='phosphene'||b.review?.mode!=='vision'){return;}
    try{
        await verifyOllamaModel();
        rows.push({name:'Ollama Vision QA',state:'ready',action:''});
    }catch(error){
        rows.push({name:'Ollama Vision QA',state:'missing',action:'Start Ollama, then ollama pull '+(process.env.STUDIO_VISION_MODEL||'qwen2.5vl:7b')+' — '+String(error)});
    }
}

function speechQaRequirement(rows:Requirement[],b:Blueprint){
    if(b.review?.speech){
        const path=process.env.STUDIO_WHISPER_MODEL;
        rows.push({name:'Whisper speech QA',state:path&&existsSync(path)?'ready':'missing',action:'brew install whisper-cpp; download a Whisper model and set STUDIO_WHISPER_MODEL in .env'});
    }
}

function motionQaRequirement(rows:Requirement[]){
    if(process.env.STUDIO_MOTION_QA==='1'){
        const python=process.env.STUDIO_RESEARCH_PYTHON||'python3';
        const probe=spawnSync(python,['-c','import cv2,numpy'],{stdio:'ignore'});
        const strict=process.env.STUDIO_STRICT_MOTION_QA!=='0';
        rows.push({name:'Optical-flow motion QA',state:!probe.error&&probe.status===0?'ready':'missing',action:(strict?'High take gate: severe local morph/jump spikes force a repair retake. ':'Diagnostic only. ')+'Install the local QA environment: python3 -m venv .venv-qa, then .venv-qa/bin/pip install opencv-python-headless numpy, and set STUDIO_RESEARCH_PYTHON to its Python path.'});
    }
}

function adapterQaRequirements(rows:Requirement[],b:Blueprint){
    if(process.env.STUDIO_CONTROL_ADAPTER){
        rows.push({name:'Control reference adapter',state:existsSync(process.env.STUDIO_CONTROL_ADAPTER)?'ready':'missing',action:'Trusted executable must implement --image --control --role --output --seconds --prompt --width --height --fps and optional --audio.'});
    }
    if(process.env.STUDIO_PHONEME_QA==='1'&&b.shots.some(shot=>shot.dialogue)){
        rows.push({name:'Phoneme-viseme evaluator',state:process.env.STUDIO_PHONEME_EVALUATOR&&existsSync(process.env.STUDIO_PHONEME_EVALUATOR)?'ready':'missing',action:'Configure evaluator executable per docs/ADVANCED.md.'});
    }
}

function localQaRequirements(rows:Requirement[],b:Blueprint){
    speechQaRequirement(rows,b);
    motionQaRequirement(rows);
    adapterQaRequirements(rows,b);
}

async function nativeSequenceRequirement(rows:Requirement[],b:Blueprint,ph:Phosphene){
    const candidates=nativeSequencePlan(b);
    const oneShotGroups=candidates.filter(group=>group.kind==='oneshot');
    if(!oneShotGroups.length){return;}
    try{
        const options=await oneShotOptions(ph);
        const optimized=(trainingEnabled()?candidates:optimizeNativeSequencePlan(b,candidates,options,sequencePolicy(b)))
            .filter(group=>group.kind==='oneshot');
        optimized.forEach(group=>oneShotPayload(oneShotRequestFromPlan(b,group),options));
        const fastGroups=optimized.filter(group=>'requestedEngine' in group&&group.requestedEngine&&group.requestedEngine!==group.engine);
        const fast=new Set(fastGroups.flatMap(group=>group.shots));
        const remainingH3=b.shots.filter(shot=>shot.engine==='h3'&&!fast.has(shot.id));
        if(!remainingH3.length){
            const h3=rows.find(row=>row.name==='Hailuo H3');
            if(h3?.state==='missing'){
                h3.state='unknown';
                h3.action='H3 is unavailable, but every H3 Blueprint shot is covered by an advertised LTX One Shot fast route. If strict QA rejects that route, H3 must be installed before fallback.';
            }
        }
        const fastCount=fastGroups.length;
        rows.push({name:'Phosphene One Shot',state:'ready',action:fastCount
            ?`${fastCount} stable group routed from H3 to LTX One Shot for speed. Every split shot still receives strict QA and falls back to H3 on failure.`
            :'Capability-advertised native groups will be split and gated as per-shot candidates.'});
    }catch(error){
        const required=sequencePolicy(b)==='native';
        rows.push({name:'Phosphene One Shot',state:required?'missing':'ready',action:required?String(error):'One Shot is not advertised; auto mode will use the approved-frame/per-shot fallback. '+String(error)});
    }
}

async function comfyRequirement(rows:Requirement[],b:Blueprint){
    if(!requiresWan(b)&&!aiUpscale(b)){return;}
    if(!enabled()){
        rows.push({name:'ComfyUI local',state:'missing',action:'Select a combination with ComfyUI in Studio, or set STUDIO_ENABLE_COMFYUI=1 for CLI.'});
        return;
    }
    try{
        const client=new ComfyUI();
        const errors=[...(requiresWan(b)?await client.inspect(wanGraph(b,'preflight.png','test',3,1)):[]),...(aiUpscale(b)?await client.inspect(upscaleGraph('preflight.png')):[])];
        rows.push({name:'ComfyUI / '+(requiresWan(b)?'Wan 2.2 5B':'AI Upscale'),state:errors.length?'missing':'ready',action:errors.length?errors.join('; ')+' — see docs/COMFYUI.md':'Nodes and model filenames detected; GPU compatibility still needs live render.'});
        await client.idle();
    }catch(error){
        rows.push({name:'ComfyUI service / queue',state:'missing',action:String(error)+' — start local ComfyUI, check docs/COMFYUI.md'});
    }
}

function optionalPathRequirements(rows:Requirement[],b:Blueprint){
    const paths=[
        ['DINOv2 local model',process.env.STUDIO_DINO_MODEL],
        ['MMAudio local adapter',b.shots.some(shot=>shot.soundMode==='regenerate')?process.env.STUDIO_MMAUDIO_BIN:undefined],
        ['SeedVR2 local adapter',process.env.STUDIO_SEEDVR2_BIN]
    ] as const;
    for(const [name,path] of paths){
        if(path){rows.push({name,state:existsSync(path)?'ready':'missing',action:'Local path check only; runtime compatibility must be tested. See docs/RESEARCH-V40.md'});}
    }
}
function productionPolicyRequirements(rows:Requirement[],b:Blueprint){
    if(process.env.STUDIO_REQUIRE_CONTINUITY==='1'&&!b.continuity){
        rows.push({name:'Continuity Blueprint',state:'missing',action:'Ask ChatGPT to include continuity and direction for every shot using studio-demo.json.'});
    }
    if(provider()==='ollama'){
        rows.push({name:'Media engine',state:'missing',action:'Ollama-only can plan and mock; switch to hybrid or phosphene for live render.'});
    }
    if(trainingEnabled()&&b.shots.some(shot=>shot.engine==='ltx'&&!shot.dialogue&&shot.cast.length===1)){
        rows.push({name:'Character training / LTX high weights',state:'unknown',action:'Download Character training and LTX high weights in Phosphene. Training API will enforce compatibility.'});
    }
    if(motionMethod()==='rife'){
        try{rifeConfig();rows.push({name:'RIFE',state:'ready',action:'Paths found; actual GPU compatibility is checked during interpolation.'});}
        catch(error){rows.push({name:'RIFE',state:'missing',action:String(error)});}
    }
}

export async function inspectRequirements(b:Blueprint,ph:Phosphene,checkIdle=false,liveStatus?:unknown){
    const info=await ph.refreshInfo();
    const status=liveStatus??await ph.status();
    let imageStatus:unknown;
    if(b.imageEngine==='flux3'){
        imageStatus=await ph.request('/image/engine_status',undefined,10000).catch(()=>undefined);
    }
    const rows=modelRequirements(b,info,status,imageStatus).filter(row=>checkIdle||row.name!=='Phosphene runtime / queue');
    productionPolicyRequirements(rows,b);
    await ollamaRequirements(rows,b);
    localQaRequirements(rows,b);
    await nativeSequenceRequirement(rows,b,ph);
    await comfyRequirement(rows,b);
    optionalPathRequirements(rows,b);
    return rows;
}

export const blockingRequirement=(requirement:Requirement)=>requirement.category!=='compliance'&&(requirement.state==='missing'||requirement.state==='waiting'&&requirement.name!=='Model download');
export function readiness(rows:Requirement[]){
    return {
        blocked:rows.some(blockingRequirement),
        unknown:rows.filter(row=>row.state==='unknown'&&row.category!=='compliance').map(row=>row.name).sort((a,b)=>a.localeCompare(b)),
        compliancePending:rows.filter(row=>row.category==='compliance'&&row.state!=='ready').map(row=>row.name).sort((a,b)=>a.localeCompare(b))
    };
}
export async function livePreflight(b:Blueprint){
    let requirements:Requirement[];
    let estimate:ReturnType<typeof estimateProduction>=null;
    try{
        const ph=await Phosphene.discover();
        const status=await ph.status();
        requirements=await inspectRequirements(b,ph,true,status);
        estimate=estimateProduction(b,status);
    }catch(error){
        requirements=[{name:'Phosphene / live verification',state:'missing',action:String(error)}];
    }
    return {requirements,estimate,checkedAt:new Date().toISOString(),...readiness(requirements)};
}
