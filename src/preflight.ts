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
import {styleReferenceStatus} from './style-references.ts';
import {localH3ImageConfig,localH3ImageEnabled,localH3RestyleConfig,localH3RestyleEnabled} from './h3-image-local.ts';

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
            const configured=process.env.STUDIO_H3_SPEED||'auto';
            const fastReady=status?.h3?.tristep?.available===true;
            const fastEligible=b.shots.some(shot=>shot.engine==='h3'&&!shot.dialogue&&!shot.endKeyframe&&shot.cinematic?.transition!=='continuous');
            h3.action=(configured==='auto'&&fastReady&&fastEligible)
                ? 'High adaptive: take 1 uses the installed 3-step Fast adapter; strict visual, motion, audio and boundary QA must pass before early exit. Any failed take escalates to High Best/v1.3. Dialogue and keyframes start on Best.'
                : 'High Best · H3 runtime ready. Full BF16 and v1.3 are selected only when advertised; active precision is not verified by the status API. Quality is not downgraded.';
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

function h3ImageEngineRequirement(imageStatus:unknown):Requirement{
 const engines=(imageStatus as {engines?:any[]}|undefined)?.engines;
 const row=Array.isArray(engines)?engines.find((item:any)=>item?.engine==='h3image_draft_inline'):undefined;
 if(!row){
  return {name:'MiniMax-H3-Image',state:'unknown',category:'model',action:'Image Studio did not report h3image_draft_inline. Open Phosphene → Models → MiniMax-H3-Image and verify the installed pack.'};
 }
 if(row.cached!==true||row.partial===true||row.fits_mac===false||row.family_installed===false){
  return {name:'MiniMax-H3-Image',state:'missing',category:'model',action:'Install or repair MiniMax-H3-Image. Its 4 MP Draft capability must be cached even though Studio can render 1 MP low-memory anchors.'};
 }
 const action=localH3ImageEnabled()
  ? '1 MP streamed low-memory runner · measured ~4–6 min per canonical still on M1 Max, peak about 5–7 GB. The locked style is enforced separately by Vision.'
  : 'Phosphene resident H3 Image route is available; enable STUDIO_H3_IMAGE_LOWMEM=1 for the safe 1 MP streamed route on busy 64 GB Macs.';
 return {name:'MiniMax-H3-Image',state:'ready',category:'model',action};
}

function localImageRequirement(name:string,probe:()=>void,readyAction:string):Requirement{
 try{
  probe();
  return {name,state:'ready',category:'runtime',action:readyAction};
 }catch(error){
  return {name,state:'missing',category:'runtime',action:String(error)};
 }
}

function addH3ImageRequirements(rows:Requirement[],info:any,imageStatus:unknown){
 rows.push(h3ImageEngineRequirement(imageStatus));
 if(localH3ImageEnabled()){
  rows.push(localImageRequirement('H3 Image low-memory runner',()=>localH3ImageConfig(info),'Installed 1 MP streamed runner and model paths are ready.'));
 }
 if(localH3RestyleEnabled()){
  rows.push(localImageRequirement('H3 Restyle canonical pass',()=>localH3RestyleConfig(info),'Pinned BF16 Restyle · measured about 3.7 min and 41.9 GB peak per canonical still. Runs only while Phosphene is idle.'));
 }
}

function addImageRequirements(rows:Requirement[],b:Blueprint,info:any,imageStatus:unknown){
 if(b.imageEngine==='flux3'){
  rows.push(fluxRequirement(imageStatus));
 }else if(b.imageEngine==='h3image'){
  addH3ImageRequirements(rows,info,imageStatus);
  if(process.env.STUDIO_CHARACTER_IMAGE_ENGINE?.trim()!=='h3image'){
   rows.push(fluxRequirement(imageStatus));
  }
 }else{
  rows.push(engineRequirement(info,{},'Image engine',[b.imageEngine],uiRequirement('Image engine')));
 }
 if(b.imageEngine!=='flux3'&&info?.engines?.image?.available===false){
  const label=b.imageEngine==='h3image'?'MiniMax-H3-Image':'FLUX 3 [klein]';
  rows.push({name:'Image runtime',state:'missing',action:uiRequirement(label)});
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
        const tie=process.env.STUDIO_VISION_STYLE_TIEBREAK?.trim();
        if(tie&&tie!==(process.env.STUDIO_VISION_MODEL||'qwen3-vl:4b-instruct')){await verifyOllamaModel(tie);}
        rows.push({name:'Ollama Vision QA',state:'ready',action:tie?'Instruct content QA + bounded two-pass medium tie-break are local and ready.':''});
    }catch(error){
        rows.push({name:'Ollama Vision QA',state:'missing',action:'Start Ollama, then ollama pull '+(process.env.STUDIO_VISION_MODEL||'qwen3-vl:4b-instruct')+' and the configured style tie-break model — '+String(error)});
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

function lipSyncQaRequirement(rows:Requirement[],b:Blueprint){
 if(process.env.STUDIO_LIPSYNC_QA!=='1'||!b.shots.some(shot=>shot.dialogue)){return;}
 const python=process.env.STUDIO_RESEARCH_PYTHON||'python3';
 const probe=spawnSync(python,['-c','import cv2,numpy; assert hasattr(cv2,"CascadeClassifier")'],{stdio:'ignore'});
 rows.push({
  name:'Lip-sync envelope QA',
  state:!probe.error&&probe.status===0?'ready':'missing',
  action:!probe.error&&probe.status===0
   ?'Cheap OpenCV/audio-envelope screen runs before Vision QA. Scores below 0.20 force a fresh seed; 0.20–0.25 remains advisory. This is not phoneme-level sync.'
   : 'Install requirements-qa.txt in the STUDIO_RESEARCH_PYTHON environment. OpenCV 5 removed the CascadeClassifier API used by the conservative lip envelope proxy.'
 });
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
    lipSyncQaRequirement(rows,b);
    adapterQaRequirements(rows,b);
}

function styleReferenceRequirement(rows:Requirement[]){
 const status=styleReferenceStatus();
 if(!status.required&&!status.ready){return;}
 rows.push({
  name:'Locked reference style board',
  state:status.ready?'ready':'missing',
  category:'qa',
  action:status.ready
   ?`Ready: ${status.sourceCount} local reference films are represented as a checksum-locked style board plus separate generation samples. Vision enforces that visual family without copying source identities, titles or watermarks; expensive H3 Restyle is opt-in.`
   :status.error+' Run the style-pack builder with the approved nine local videos, then restart Studio.'
 });
}

function nativeSequenceAction(training:boolean,fastCount:number){
 if(training){return 'Character training is active, so native grouping is disabled to preserve the trained LoRA on every rendered shot.';}
 if(fastCount){
  const noun=fastCount===1?'group':'groups';
  return `${fastCount} stable H3 ${noun} routed to LTX native One Shot/Multi-shot for speed. Every split shot still receives strict QA and falls back to H3 on failure.`;
 }
 return 'Capability-advertised native groups will be split and gated as per-shot candidates.';
}

async function nativeSequenceRequirement(rows:Requirement[],b:Blueprint,ph:Phosphene){
    const candidates=nativeSequencePlan(b);
    if(!candidates.length){return;}
    try{
        const options=await oneShotOptions(ph);
        const optimized=(trainingEnabled()?[]:optimizeNativeSequencePlan(b,candidates,options,sequencePolicy(b)))
            .filter(group=>group.kind==='oneshot'||group.kind==='ltx-multishot');
        optimized.filter(group=>group.kind==='oneshot').forEach(group=>oneShotPayload(oneShotRequestFromPlan(b,group),options));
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
        rows.push({name:'Phosphene One Shot / Multi-shot',state:'ready',action:nativeSequenceAction(trainingEnabled(),fastCount)});
    }catch(error){
        const required=sequencePolicy(b)==='native';
        rows.push({name:'Phosphene One Shot / Multi-shot',state:required?'missing':'ready',action:required?String(error):'One Shot is not advertised; auto mode will use the approved-frame/per-shot fallback. '+String(error)});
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
    if(b.imageEngine==='flux3'||b.imageEngine==='h3image'){
        imageStatus=await ph.request('/image/engine_status',undefined,10000).catch(()=>undefined);
    }
    const rows=modelRequirements(b,info,status,imageStatus).filter(row=>checkIdle||row.name!=='Phosphene runtime / queue');
    productionPolicyRequirements(rows,b);
    await ollamaRequirements(rows,b);
    localQaRequirements(rows,b);
    styleReferenceRequirement(rows);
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
