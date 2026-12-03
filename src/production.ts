import {imagePreset,imageReferenceLimit} from './flux-image.ts';
import {fitScore,scorePlan,scorePrompt} from './soundtrack.ts';
import {continuousBoundary,sameClipBoundary,pacingReport} from './reference-quality.ts';
import {researchPolicy,researchDiagnostics,motionDiagnostics,motionGateRepair,lipSyncDiagnostics,localMediaTool,localControlTool,preferredRoute,recordRoute, type RouteSample} from './research-runtime.ts';
import {revisitReferences,filmReviewWindows,decodedFrameGate,productionManifest,usedWardrobes,wardrobeAssetKey,masterSoundGate} from './studio-supervisor.ts';
import type {ApprovedShot} from './studio-supervisor.ts';
import {referencePacking,referenceSet,supplementalViewsForCharacter,worldSnapshots} from './visual-memory.ts';
import {temporalReview} from './temporal-review.ts';
import {nativeEligible,extendPayload,continuationPrefix,extractExtension,oneShotOptions,oneShotPayload,oneShotRequestFromPlan,ltxMultiShotPayload,extractNativeShot} from './native-sequence.ts';
import type {PreviousTake} from './native-sequence.ts';
import {eventTimeline,soundDirection} from './cinematic-plan.ts';
import {sequencePlan,boundaryEnabled,boundaryRepair,continuationPrompt,nativeSequencePlan,nativeSequencePrompt,sequenceCoverage,sequencePolicy,optimizeNativeSequencePlan, type OptimizedNativeSequenceGroup} from './sequence.ts';
import {compileShotReferences,referenceManifest,referenceRoles} from './reference-manifest.ts';
import {lockedArtDirection,crossShotDirection} from './art-direction.ts';
import {ComfyUI,enabled,usesWan,wanGraph,upscaleGraph,comfyConfig,aiUpscale} from './comfyui.ts';
import {reusePlan,copyCheckpoint} from './reuse.ts';
import {isExcellentJudgment,qualityPolicy,rankAccepted,takeSelectionComplete} from './take-selection.ts';
import type {Candidate} from './take-selection.ts';
import type {Judgment} from './vision.ts';
import {cinematicEnabled,generationSize,guardCinematic,cinematicMotionExpected,assertNativeQuality} from './cinematic.ts';
import {applyProvider,allowLive,provider,motionMethod,trainingEnabled,triggerFor,uploadTraining,trainedAdapter,h3Speed,resolveH3Speed,phonemeGate} from './advanced.ts';
import {videoEncoding,languages,subtitleMux,assertSubtitles,srtToVtt,bilingualAss,burnedSubtitleRequested} from './output.ts';
import {fileURLToPath} from 'node:url';
import {inspectRequirements,blockingRequirement} from './preflight.ts';
import { mkdirSync, existsSync, readFileSync, writeFileSync, renameSync, copyFileSync, unlinkSync, statfsSync, statSync, realpathSync } from 'node:fs';
import { join, resolve, dirname, extname, relative, isAbsolute } from 'node:path';
import { createHash } from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import { validate, aspect, shotPrompts } from './contracts.ts';
import type { Blueprint, Shot } from './contracts.ts';
import { Phosphene, ApiError, findDirectImageResult, isTransientPhospheneError, phospheneResultFiles, type DirectImageRequest } from './phosphene.ts';
import * as media from './media.ts';
import {review,sampleVideo,visionContactSheet} from './vision.ts';
import {checkSpeech,audioEventPresence} from './audio-review.ts';
import {aiDisclosure,buildProvenanceManifest,embedAIDisclosure,signProvenance,sha256File} from './provenance.ts';
import {buildEdl,buildFcpXml,buildTimelineNotes} from './timeline-export.ts';
import {checkpointControl,ProductionControlRequested,sleepWithProductionControl} from './job-control.ts';
import {finishPolicy,type PhospheneFinish} from './phosphene-finish.ts';
import {hardwareProfile} from './hardware-profile.ts';
import {localH3ImageConfig,localH3ImageEnabled,localH3RestyleConfig,localH3RestyleEnabled,runLocalH3Image,runLocalH3Restyle} from './h3-image-local.ts';
import {REFERENCE_PROFILE_ID} from './reference-profile.ts';
import {buildRuntimePlan,runtimeTaskId,updateRuntimeTask,type RuntimeTaskStatus} from './runtime-plan.ts';
import {requireStyleReferenceBoard,styleReferenceGenerationInstruction,styleReferenceGenerationPaths,styleReferencePaths,styleReferencePolicy,styleReferenceReviewInstruction} from './style-references.ts';
export {locked} from './studio-lock.ts';
export const root = () => resolve(process.env.STUDIO_WORKSPACE || join(process.cwd(), 'workspace'));
export const atomic = (p: string, v: unknown) => { writeFileSync(p + '.tmp', JSON.stringify(v, null, 2)); renameSync(p + '.tmp', p); };
const hash = (v: unknown) => createHash('sha256').update(JSON.stringify(v)).digest('hex');
const PIPELINE_VERSION='4.1.0';
const CHECKPOINT_FINGERPRINT_VERSION=3;
const stableProviderWaitReason=(reason:string)=>{
 const marker=reason.lastIndexOf(' · ');
 if(marker<0){return reason.trim();}
 const suffix=reason.slice(marker+3);
 const percent=suffix.indexOf('%');
 if(percent>0&&percent<=3){
  let numeric=true;
  for(const character of suffix.slice(0,percent)){
   if(character<'0'||character>'9'){numeric=false;break;}
  }
  if(numeric){return reason.slice(0,marker).trim();}
 }
 return reason.trim();
};
const productionEvent=(message:string)=>console.log(`[${new Date().toISOString()}] ${message}`);
export const staleReferenceStep=(row:any)=>row?.status==='stale'||typeof row?.staleReason==='string';
export function isRecoverableDirectImageStep(key:string,row:any){
 const directKey=/^(?:character-|body-|profile-|prop-|location-|dataset-|still-|end-|costume-)/.test(key);
 return Boolean(directKey&&(!row?.jobId)&&['submitting','rejected','waiting_external'].includes(row?.status));
}
const pipelinePolicy=()=>({version:PIPELINE_VERSION+'-reference-commercial',referenceProfile:REFERENCE_PROFILE_ID,styleReferences:styleReferencePolicy(),hardware:hardwareProfile(),phospheneFinish:process.env.STUDIO_PHOSPHENE_FINISH||'auto',research:researchPolicy(),filmQA:process.env.STUDIO_FILM_QA||'1',temporalCutQA:process.env.STUDIO_TEMPORAL_CUT_QA||'1',nativeContinuation:process.env.STUDIO_NATIVE_CONTINUATION||'0',nativeSequence:process.env.STUDIO_NATIVE_SEQUENCE||'auto',controlAdapter:process.env.STUDIO_CONTROL_ADAPTER||'',audioEventQA:process.env.STUDIO_AUDIO_EVENT_QA||'0',comfy:enabled(),autoAI:process.env.STUDIO_AUTO_AI_UPSCALE==='1',comfyConfig:comfyConfig(),crossShot:process.env.STUDIO_CROSS_SHOT_QA!=='0',characterViews:process.env.STUDIO_CHARACTER_VIEWS!=='0'?'on-demand':'off',stillEarlyExit:true,videoEarlyExit:true,streamShotAnchors:true,uploadReuse:true,vision:process.env.STUDIO_VISION_MODEL||'qwen3-vl:4b-instruct',visionStyleTieBreak:process.env.STUDIO_VISION_STYLE_TIEBREAK||'qwen3-vl:4b-instruct',imageEngine:process.env.STUDIO_IMAGE_ENGINE||'blueprint',characterImageEngine:process.env.STUDIO_CHARACTER_IMAGE_ENGINE||'flux3',h3ImageLowMem:localH3ImageEnabled(),h3Restyle:localH3RestyleEnabled(),h3RestyleAdaptive:process.env.STUDIO_H3_RESTYLE_ADAPTIVE==='1',h3RestyleScale:process.env.STUDIO_H3_RESTYLE_SCALE||'1',speed:process.env.STUDIO_H3_SPEED||'best',h3TurboV13:process.env.STUDIO_H3_TURBO_V13||'auto',provider:provider(),interpolation:motionMethod(),train:trainingEnabled(),cinematic:cinematicEnabled(),takes:process.env.STUDIO_CINEMATIC_TAKES||'3',floor:process.env.STUDIO_CINEMATIC_SCORE_FLOOR||'0.82',whisper:process.env.STUDIO_WHISPER_MODEL||'',rife:process.env.STUDIO_RIFE_MODEL||'',phoneme:process.env.STUDIO_PHONEME_QA||'0',evaluator:process.env.STUDIO_PHONEME_EVALUATOR||'',maxViseme:process.env.STUDIO_MAX_VISEME_ERROR_MS||'120',provenanceSigner:process.env.STUDIO_PROVENANCE_SIGNER||'',burnedSubtitles:process.env.STUDIO_REQUIRE_BURNED_SUBTITLES||'0'});
function checkpointPolicy(b:Blueprint,mock:boolean){
 return {
  pipelineVersion:PIPELINE_VERSION,
  newPolicy:pipelinePolicy(),
  takePolicy:qualityPolicy(b,mock),
  cinematic:cinematicEnabled(),
  visionModel:process.env.STUDIO_VISION_MODEL||'qwen3-vl:4b-instruct',
  whisperModel:process.env.STUDIO_WHISPER_MODEL||'',
  rifeModel:process.env.STUDIO_RIFE_MODEL||'',
  evaluator:process.env.STUDIO_PHONEME_EVALUATOR||'',
  maxViseme:process.env.STUDIO_MAX_VISEME_ERROR_MS||'120',
  provider:mock?'mock':provider(),
  interpolation:motionMethod(),
  train:trainingEnabled(),
  speed:process.env.STUDIO_H3_SPEED||'best',
  phoneme:process.env.STUDIO_PHONEME_QA||'0',
  provenance:process.env.STUDIO_PROVENANCE_SIGNER||''
 };
}
function resolveInput(sourceDir:string,path:string){
 const resolved=resolve(sourceDir,path);
 const rel=relative(sourceDir,resolved);
 if(isAbsolute(path)||rel.startsWith('..')||isAbsolute(rel)){throw new Error('Use a relative media path inside the blueprint directory');}
 if(!existsSync(resolved)){throw new Error('Missing local input: '+path);}
 const actual=realpathSync(resolved);
 const actualRel=relative(realpathSync(sourceDir),actual);
 if(actualRel.startsWith('..')||isAbsolute(actualRel)){throw new Error('Input symlink escapes blueprint directory');}
 if(!statSync(actual).isFile()){throw new Error('Local input must be a file: '+path);}
 return actual;
}
function checkpointInputs(b:Blueprint,sourceDir:string){
 const digests=new Map<string,string>();
 function digest(file:string){
  const path=resolveInput(sourceDir,file);
  let sha256=digests.get(path);
  if(sha256===undefined){
   sha256=sha256File(path);
   digests.set(path,sha256);
  }
  return sha256;
 }
 const references=(b.references??[]).map(ref=>[ref.id,digest(ref.file)]);
 const audioFiles=new Set(b.shots.flatMap(shot=>(shot.cues??[]).map(cue=>cue.file)));
 if(b.music.mode==='file'){audioFiles.add(b.music.file!);}
 const audioInputs=[...audioFiles].map(file=>({file,sha256:digest(file)}));
 return {references,audioInputs,blueprintFingerprint:hash([b,references])};
}
function checkpointIdentity(b:Blueprint,mock:boolean,inputs:ReturnType<typeof checkpointInputs>){
 const policy=checkpointPolicy(b,mock);
 const parts=[b,inputs.references,policy];
 // Keep version-2 checkpoints without local audio compatible under the same policy.
 const fingerprint=hash(inputs.audioInputs.length?[...parts,inputs.audioInputs]:parts);
 return {
  fingerprint,
  policyFingerprint:hash(policy)
 };
}
function checkpointInputMismatch(state:any,inputs:ReturnType<typeof checkpointInputs>){
 if(inputs.audioInputs.length){
  if(!Array.isArray(state.audioInputs)){
   return 'Checkpoint has no saved local audio digests. Use a new project ID to render with these audio inputs.';
  }
  const changed=inputs.audioInputs.find((audio,index)=>!isDeepStrictEqual(state.audioInputs[index],audio));
  if(changed){
   return 'Local audio input changed: '+changed.file+'. Restore the original file or use a new project ID.';
  }
 }
 if(inputs.references.length&&state.blueprintFingerprint!==undefined&&state.blueprintFingerprint!==inputs.blueprintFingerprint){
  return 'Checkpoint Blueprint or reference content changed. Restore the original files or use a new project ID.';
 }
 return null;
}
const contentFingerprint = (b:Blueprint) => { const {fps,width,height,quality,subtitles,...story}=b; return hash(story); };
const seed = (s: string) => Number.parseInt(hash(s).slice(0, 7), 16);
const read = (p: string) => JSON.parse(readFileSync(p, 'utf8'));
function characterImageKey(key:string){
 return /^(?:character-|body-|profile-|wardrobe-|costume-|dataset-)/.test(key);
}
function stillImageEngine(key:string,configured:Blueprint['imageEngine']):Blueprint['imageEngine']{
 const override=process.env.STUDIO_CHARACTER_IMAGE_ENGINE?.trim();
 if(override&&!['h3image','flux3'].includes(override)){
  throw new Error('STUDIO_CHARACTER_IMAGE_ENGINE must be h3image or flux3.');
 }
 if(characterImageKey(key)&&configured==='h3image'){
  return (override as 'h3image'|'flux3'|undefined)||'flux3';
 }
 return configured;
}
function stillStyleReferences(key:string,engine:Blueprint['imageEngine']){
 const paths=styleReferenceGenerationPaths(9);
 if(engine==='flux3'&&characterImageKey(key)){
  return paths.length>1?[paths[1]]:paths.slice(0,1);
 }
 return [];
}
function imageStructuralLead(key:string){
 if(characterImageKey(key)){
  return 'CONTENT CONTRACT: exactly one original human character, exactly one face, one complete continuous body or intended crop, neutral isolated staging, no extra person, duplicate, lineup, collage, contact sheet, panel grid, repeated pose or text. ';
 }
 if(key.startsWith('location-')){
  return 'CONTENT CONTRACT: exactly zero people, human figures or character silhouettes; exactly one continuous empty location establishing view, fixed geography, no lineup, collage, contact sheet, panel grid, repeated view or text. ';
 }
 if(key.startsWith('prop-')){
  return 'CONTENT CONTRACT: exactly one isolated copy of the requested prop, blank initial state, zero people, zero unrelated object, no handwriting, no readable text, no logo, no duplicate, collage, contact sheet or repeated panel. ';
 }
 return 'CONTENT CONTRACT: one coherent cinematic frame or continuous action, no duplicated subjects, lineup, collage, contact sheet, panel grid or unintended text. ';
}
function compactH3Style(style:string){
 const first=/^[\s\S]*?[.!?](?:\s|$)/.exec(style)?.[0]?.trim();
 return first&&first.length<=420?first:style.trim().slice(0,320);
}
function compactH3Prompt(key:string,description:string,style:string,repair:string){
 const withoutPolicy=description
  .replace(/FILM-WIDE ART DIRECTION \(locked;[\s\S]*?never reinterpret the selected style or copy reference identities\./g,'')
  .replace(/The style-only reference board[\s\S]*?Do not demand that any source character, face, object or location appear in the candidate\./g,'')
  .replace(/\s+/g,' ')
  .trim();
 return imageStructuralLead(key)+
  `VISUAL MEDIUM: ${compactH3Style(style)} Painterly matte sculptural animated-film 3D, tactile materials, dimensional cinematic light, mature restrained shapes. `+
  `SUBJECT AND COMPOSITION: ${withoutPolicy} `+
  (repair.trim()||'NO REPAIR APPLIED.');
}
function visiblePropDescription(description:string){
 const narrativeTerms=['handwritten','writing','text','confession','message'];
 return description
  .split('.')
  .map(sentence=>sentence.trim())
  .filter(sentence=>sentence.length>0&&!narrativeTerms.some(term=>sentence.toLowerCase().includes(term)))
  .join('. ')
  .replace(/\s+/g,' ')
  .trim();
}
function checkpointBlueprint(file:string,mock:boolean){
 return validate(mock?read(file):applyProvider(validate(read(file))));
}
function productionDirectory(b:Blueprint,mock:boolean){
 return join(root(),(mock?'mock-':'')+b.id);
}
function outputDimensions(b:Blueprint){
 return `${b.width}×${b.height}`;
}
function unsafeCheckpointReason(state:any){
 const uncertain=Object.entries(state.steps??{}).filter(([name,step]:[string,any])=>{
  if(step?.status==='submitting'){return !isRecoverableDirectImageStep(name,step);}
  return step?.status==='queued'&&!step?.jobId;
 }).map(([name])=>name);
 if(uncertain.length){return 'Reconcile pending Phosphene steps before resume: '+uncertain.join(', ');}
 const missing=Object.entries(state.steps??{}).filter(([,step]:[string,any])=>step?.status==='done'&&typeof step?.path==='string'&&!existsSync(step.path)).map(([name])=>name);
 if(missing.length){return 'Checkpoint output missing: '+missing.join(', ')+'. Restore the files or use a new project ID.';}
 return null;
}
function checkpointBaseReason(state:any,persisted:Blueprint,b:Blueprint,mock:boolean){
 if(state.mock!==mock||state.id!==b.id){return 'Checkpoint owner or mock/live mode does not match this job.';}
 const configuredImageEngine=process.env.STUDIO_IMAGE_ENGINE?.trim();
 const providerImageOverride=Boolean(configuredImageEngine&&b.imageEngine===configuredImageEngine&&persisted.imageEngine!==b.imageEngine);
 const normalizedPersisted=providerImageOverride?{...persisted,imageEngine:b.imageEngine}:persisted;
 if(!isDeepStrictEqual(normalizedPersisted,b)){return `This job uses ${outputDimensions(b)}, but the saved checkpoint uses ${outputDimensions(persisted)} or different Blueprint content. Select the matching Resume job or use a new project ID.`;}
 return unsafeCheckpointReason(state);
}
function checkpointPolicySummary(state:any,identity:ReturnType<typeof checkpointIdentity>){
 const policyMismatch=state.fingerprint!==identity.fingerprint;
 const stopped=['blocked','interrupted','paused','cancelled'].includes(state.status);
 const knownPolicyVersion=state.fingerprintVersion===undefined||state.fingerprintVersion<=CHECKPOINT_FINGERPRINT_VERSION;
 const legacyPolicy=state.fingerprintVersion===undefined||state.fingerprintVersion===1;
 const migrationRequired=policyMismatch&&knownPolicyVersion&&stopped;
 return {policyMismatch,stopped,knownPolicyVersion,legacyPolicy,migrationRequired};
}
function checkpointPolicyPreview(summary:ReturnType<typeof checkpointPolicySummary>){
 if(summary.migrationRequired){
  return {compatible:true,migrationRequired:true,reason:'Blueprint and local inputs match. Resume is required to confirm the runtime policy migration.'};
 }
 const reason=summary.policyMismatch
  ?'Runtime policy differs; stop the production before confirmed Resume.'
  :'Checkpoint Blueprint matches; runtime policy is checked on Resume.';
 return {compatible:true,migrationRequired:false,reason};
}
function checkpointPolicyIssue(
 summary:ReturnType<typeof checkpointPolicySummary>,
 inputs:ReturnType<typeof checkpointInputs>,
 state:any
){
 if(!summary.policyMismatch){return null;}
 if(!summary.knownPolicyVersion){return {compatible:false,migrationRequired:false,reason:'Checkpoint policy version is newer than this Studio. Update Studio before resuming.'};}
 if(!summary.stopped){return {compatible:false,migrationRequired:false,reason:'Runtime policy migration is only allowed from a stopped/resumable production checkpoint.'};}
 if(inputs.references.length&&state.blueprintFingerprint===undefined){
  return {compatible:false,migrationRequired:false,reason:'Checkpoint has no saved reference fingerprint. Use a new project ID to render with these references.'};
 }
 return null;
}
function checkpointPolicyFinalReason(summary:ReturnType<typeof checkpointPolicySummary>){
 if(!summary.migrationRequired){return 'Checkpoint Blueprint and policy already match.';}
 return summary.legacyPolicy
  ?'Confirmed legacy policy migration is required; Blueprint content is unchanged.'
  :'Confirmed runtime policy migration is required; Blueprint and local inputs are unchanged.';
}
function checkpointPolicyCompatibility(
 state:any,
 inputs:ReturnType<typeof checkpointInputs>,
 identity:ReturnType<typeof checkpointIdentity>,
 checkPolicy:boolean
){
 const summary=checkpointPolicySummary(state,identity);
 const migrationRequired=summary.migrationRequired;
 if(!checkPolicy){
  return checkpointPolicyPreview(summary);
 }
 const issue=checkpointPolicyIssue(summary,inputs,state);
 if(issue){return issue;}
 if(summary.policyMismatch&&!migrationRequired){
  return {compatible:false,migrationRequired:false,reason:'This checkpoint uses a different runtime policy. Keep immutable checkpoints and create a new project ID.'};
 }
 return {
  compatible:true,
  migrationRequired,
  reason:checkpointPolicyFinalReason(summary)
 };
}
export function checkpointResumeCompatibility(file:string,mock=false,checkPolicy=true){
 return checkpointCompatibility(checkpointBlueprint(file,mock),dirname(resolve(file)),mock,checkPolicy);
}
function checkpointCompatibility(
 b:Blueprint,sourceDir:string,mock:boolean,checkPolicy:boolean,
 current?:{inputs:ReturnType<typeof checkpointInputs>;identity:ReturnType<typeof checkpointIdentity>}
){
 const dir=productionDirectory(b,mock);
 const statePath=join(dir,'state.json');
 const persistedPath=join(dir,'blueprint.json');
 if(!existsSync(statePath)&&!existsSync(persistedPath)){
  return {compatible:true,migrationRequired:false,reason:'Production has not started; no checkpoint migration is needed.'};
 }
 if(!existsSync(statePath)||!existsSync(persistedPath)){
  return {compatible:false,migrationRequired:false,reason:'No existing checkpoint found for this production.'};
 }
 const state=read(statePath),persisted=validate(read(persistedPath));
 const baseReason=checkpointBaseReason(state,persisted,b,mock);
 if(baseReason){return {compatible:false,migrationRequired:false,reason:baseReason};}
 let inputs:ReturnType<typeof checkpointInputs>;
 try{inputs=current?.inputs??checkpointInputs(b,sourceDir);}
 catch(error){return {compatible:false,migrationRequired:false,reason:String(error)};}
 const inputMismatch=checkpointInputMismatch(state,inputs);
 if(inputMismatch){return {compatible:false,migrationRequired:false,reason:inputMismatch};}
 const identity=current?.identity??checkpointIdentity(b,mock,inputs);
 return checkpointPolicyCompatibility(state,inputs,identity,checkPolicy);
}
export class Production {
    b: Blueprint;
    dir: string;
    state: any;
    statePath: string;
    ph: Phosphene | null = null;
    mock: boolean;
    sourceDir: string;
    nativeGroups:OptimizedNativeSequenceGroup[]=[];
    nativeOptions:any=null;
    phospheneStatus:any=null;
    constructor(file: string, mock = false) {
        this.b=checkpointBlueprint(file,mock);
        this.mock=mock;
        this.sourceDir=dirname(resolve(file));
        this.dir=productionDirectory(this.b,mock);
        mkdirSync(this.dir,{recursive:true});
        for(const directory of ['assets','shots','audio','exports','qa']){mkdirSync(join(this.dir,directory),{recursive:true});}
        this.statePath=join(this.dir,'state.json');
        const inputs=checkpointInputs(this.b,this.sourceDir);
        const identity=checkpointIdentity(this.b,mock,inputs);
        const hasCheckpoint=existsSync(this.statePath);
        this.state=hasCheckpoint?read(this.statePath):{
            id:this.b.id,
            title:this.b.title,
            mock,
            fingerprint:identity.fingerprint,
            steps:{},
            status:'new'
        };
        const inputMismatch=hasCheckpoint&&checkpointInputMismatch(this.state,inputs);
        if(inputMismatch){throw new Error(inputMismatch);}
        if(this.state.fingerprint!==identity.fingerprint){
            const compatibility=checkpointCompatibility(this.b,this.sourceDir,mock,true,{inputs,identity});
            if(!compatibility.compatible||!compatibility.migrationRequired||process.env.STUDIO_ALLOW_CHECKPOINT_POLICY_MIGRATION!=='1'){
                throw new Error(compatibility.compatible?compatibility.reason+' Resume from Studio to confirm a policy-only migration.':'Blueprint changed. '+compatibility.reason);
            }
            this.state.checkpointMigrations=[
                ...(this.state.checkpointMigrations??[]),
                {
                    from:this.state.fingerprint,
                    to:identity.fingerprint,
                    migratedAt:new Date().toISOString(),
                    reason:compatibility.reason
                }
            ];
        }
        this.state.fingerprint=identity.fingerprint;
        this.state.blueprintFingerprint=inputs.blueprintFingerprint;
        this.state.audioInputs=inputs.audioInputs;
        this.state.policyFingerprint=identity.policyFingerprint;
        this.state.fingerprintVersion=CHECKPOINT_FINGERPRINT_VERSION;
        const styleReference=requireStyleReferenceBoard();
        if(hasCheckpoint&&styleReference.ready){
            this.invalidateStyleDependentCheckpoint(styleReference.fingerprint);
        }
        this.state.styleReferenceFingerprint=styleReference.fingerprint;
        atomic(join(this.dir,'blueprint.json'),this.b);
        this.state.reusePolicy=hash(pipelinePolicy());
        this.save();
    }
    invalidateStyleDependentCheckpoint(fingerprint:string){
        if(this.state.styleReferenceFingerprint===fingerprint){return;}
        if(this.state.status==='done'){
            throw new Error('The reference style pack changed after final export. Create a new project/revision ID for this visual policy change.');
        }
        const stale=/^(?:reuse-still-|character-|body-|profile-|costume-|wardrobe-|prop-|location-|dataset-|still-|end-|video-|extend-|native-sequence-|approved-|review-ready-|cross-|film-review-|final-)/;
        const changed=Object.keys(this.state.steps??{}).filter(key=>stale.test(key));
        this.state.styleReferenceMigrations=[
            ...(this.state.styleReferenceMigrations??[]),
            {from:this.state.styleReferenceFingerprint??null,to:fingerprint,at:new Date().toISOString(),invalidated:changed.length}
        ];
        for(const key of changed){
            this.state.steps[key]={...this.state.steps[key],status:'stale',previousStatus:this.state.steps[key]?.status,staleReason:'Reference style pack changed; regenerate through the approved visual board.'};
        }
        delete this.state.output;
        delete this.state.outputSha256;
        delete this.state.runtime;
        this.state.status='interrupted';
    }
    save() { this.state.updatedAt = new Date().toISOString(); atomic(this.statePath, this.state); }
    controlCheckpoint(){checkpointControl(process.env.STUDIO_CONTROL_FILE);}
    step(key: string, patch: any) {
        const previous=this.state.steps[key];
        const nextPatch=patch.status==='submitting'&&staleReferenceStep(previous)
            ?{...patch,taskStartedAt:new Date().toISOString()}
            :patch;
        this.state.steps[key] = { ...previous, ...nextPatch };
        if(patch.status==='done'){
            delete this.state.steps[key].staleReason;
            delete this.state.steps[key].previousStatus;
        }
        this.state.current = key;
        if(this.state.runtime?.key===key&&['done','failed','rejected','cancelled','interrupted'].includes(patch.status)){
            delete this.state.runtime;
        }
        this.save();
        if(patch.status){productionEvent(`${key}: ${patch.status}`);}
    }
    initializeRuntimePlan(){
        const plan=buildRuntimePlan(this.b,this.nativeGroups,this.mock);
        const existing=this.state.runtimePlan;
        if(existing?.fingerprint===plan.fingerprint){
            atomic(this.path('runtime-plan.json'),existing);
            return;
        }
        this.state.runtimePlan=plan;
        atomic(this.path('runtime-plan.json'),plan);
        this.save();
    }
    markRuntimeTask(id:string,status:RuntimeTaskStatus,attempt?:number){
        if(!updateRuntimeTask(this.state.runtimePlan,id,status,attempt)){return;}
        atomic(this.path('runtime-plan.json'),this.state.runtimePlan);
        this.save();
    }
    setRuntime(provider:string,key:string,phase:string){
        this.controlCheckpoint();
        const previous=this.state.steps[key]?.taskStartedAt;
        const inherited=this.state.runtime?.key===key
            ?this.state.runtime.taskStartedAt??this.state.runtime.startedAt
            :undefined;
        const taskStartedAt=previous??inherited??new Date().toISOString();
        this.state.steps[key]={...this.state.steps[key],taskStartedAt};
        this.state.runtime={provider,key,phase,startedAt:new Date().toISOString(),taskStartedAt};
        this.state.current=key;
        this.save();
    }
    clearRuntime(key:string){
        if(this.state.runtime?.key===key){delete this.state.runtime;this.save();}
    }
    markExternalWait(provider:string,reason:string,status:any=null){
        const previous=this.state.waitingFor;
        if(previous?.provider===provider&&stableProviderWaitReason(String(previous.reason||''))===stableProviderWaitReason(reason)){
            return false;
        }
        this.state.status='waiting_external';
        this.state.waitingFor={
            provider,
            reason,
            since:previous?.since??new Date().toISOString(),
            updatedAt:new Date().toISOString(),
            providerStatus:status
                ?{
                    running:Boolean(status.running||status.current),
                    queued:Array.isArray(status.queue)?status.queue.length:0,
                    gpuBusy:Boolean(status.gpu?.busy),
                    paused:Boolean(status.paused),
                    holder:status.gpu?.holder??null
                }
                :null
        };
        this.state.runtime={
            provider,
            key:this.state.current,
            phase:reason,
            startedAt:this.state.runtime?.startedAt??new Date().toISOString(),
            taskStartedAt:this.state.runtime?.taskStartedAt??this.state.steps?.[this.state.current]?.taskStartedAt,
            waitingExternal:true
        };
        this.save();
        return true;
    }
    async waitForPhosphene(){
        const wasWaiting=this.state.status==='waiting_external';
        const status=await this.ph!.waitForIdle(snapshot=>{
            if(this.markExternalWait('phosphene',snapshot.reason,snapshot.status)){
                productionEvent(`Waiting external: ${snapshot.reason}`);
            }
        });
        if(wasWaiting||this.state.status==='waiting_external'){
            this.state.status='running';
            delete this.state.waitingFor;
            delete this.state.runtime;
            this.save();
        }
        return status;
    }
    finishExternalWait(){
        if(this.state.status!=='waiting_external'){return;}
        this.state.status='running';
        delete this.state.waitingFor;
        delete this.state.runtime;
        this.save();
    }
    providerReattachWait(key:string,snapshot:{reason:string;status:any;error?:string}){
        const row=this.state.steps[key];
        if(row){this.step(key,{status:'waiting_external',error:snapshot.error});}
        if(this.markExternalWait('phosphene',snapshot.reason,snapshot.status)){
            productionEvent(`Waiting external: ${snapshot.reason}`);
        }
    }
    interruptCurrentStep(control:ProductionControlRequested){
        const key=this.state.current;
        const row=key?this.state.steps[key]:null;
        delete this.state.runtime;
        if(!row||!['submitting','uploading','queued','running','reviewing','processing'].includes(row.status)){return;}
        this.state.steps[key]={
            ...row,
            status:'interrupted',
            previousJobId:row.jobId,
            interruptedAt:new Date().toISOString(),
            interruptedBy:control.action
        };
        delete this.state.steps[key].jobId;
    }
    path(rel: string) { return join(this.dir, rel); }
    async series<T>(items:readonly T[],worker:(item:T,index:number)=>Promise<void>|void,index=0):Promise<void>{
        if(index>=items.length){return;}
        await worker(items[index],index);
        return this.series(items,worker,index+1);
    }
    input(p: string) {
        return resolveInput(this.sourceDir,p);
    }
    preflightDisk(){
        media.run('ffmpeg',['-version']);
        media.run('ffprobe',['-version']);
        const available=statfsSync(this.dir).bavail*statfsSync(this.dir).bsize;
        if(available<(this.mock?1:10)*1024**3){throw new Error('Insufficient free workspace disk (10 GB live minimum; models need additional space)');}
    }
    verifyReferenceInputs(){
        for(const reference of this.b.references??[]){
            const path=this.input(reference.file);
            media.verify(path,reference.kind==='image'?'video':reference.kind);
        }
    }
    assertPhospheneCapabilities(status:any){
        if(this.b.shots.some(shot=>shot.endKeyframe)&&status.h3?.keyframes!==true){throw new Error('H3 keyframes not advertised by the installed runner');}
        if(this.b.shots.some(shot=>shot.soundMode==='regenerate')&&status.h3?.video_to_audio!==true){throw new Error('H3 Add Sound is not advertised by the installed runner');}
        if(this.b.shots.some(shot=>shot.engine==='h3')){for(const shot of this.b.shots.filter(item=>item.engine==='h3')){h3Speed(shot,status);}}
        if(this.b.shots.some(shot=>shot.dialogue&&shot.engine==='h3')&&status.h3?.audio_drive!==true){throw new Error('H3 audio-drive not advertised. Update H3 or use LTX for dialogue.');}
        if(this.b.imageEngine==='auto'||this.b.continuity&&this.b.imageEngine==='mflux'){throw new Error('Live requires explicit local flux3 or h3image backend (mflux only with a reference-capable configured family).');}
    }
    async livePreflight(){
        allowLive();
        guardCinematic(this.b);
        this.verifyReferenceInputs();
        this.ph = await Phosphene.discover();
        console.log('Phosphene', this.ph.url, this.ph.info.version);
        await this.configureNativeSequences();
        const requirements=await inspectRequirements(this.b,this.ph); atomic(this.path('qa/preflight.json'),requirements); console.log(JSON.stringify(requirements,null,2)); if(requirements.some(blockingRequirement)){throw new Error('Model preflight blocked: '+requirements.filter(blockingRequirement).map(r=>r.name+': '+r.action).join(' | '));}
        for(const engine of new Set(this.b.shots.map(shot=>shot.engine))){
            if(this.ph.info.engines?.[engine]?.available===false){throw new Error('Install model '+engine+' in Phosphene');}
        }
        if(this.b.shots.some(shot=>shot.dialogue)&&this.ph.info.engines?.speech?.available===false){throw new Error('Install Qwen3-TTS');}
        if(this.b.music.mode==='yue2'&&this.ph.info.engines?.music?.available===false){throw new Error('Install YuE2');}
        const status = await this.ph.status();
        this.phospheneStatus=status;
        this.assertPhospheneCapabilities(status);
    }
    async preflight(){
        this.preflightDisk();
        if(!this.mock){await this.livePreflight();}
    }
    trainingCompatibleGroups(groups:OptimizedNativeSequenceGroup[],mode:string){
        if(!trainingEnabled()){return groups;}
        if(mode==='native'&&groups.length){
            throw new Error('Native grouping cannot bypass active character LoRA policy; disable character training or use auto/per-shot rendering.');
        }
        return [];
    }
    async oneShotSupportedGroups(groups:OptimizedNativeSequenceGroup[],mode:string){
        const needsOptions=groups.some(group=>group.kind==='oneshot'||group.kind==='ltx-multishot'&&group.engine==='h3');
        if(!needsOptions){return groups;}
        try{
            this.nativeOptions=await oneShotOptions(this.ph!);
            for(const group of groups.filter(item=>item.kind==='oneshot')){
                oneShotPayload(oneShotRequestFromPlan(this.b,group),this.nativeOptions);
            }
            return groups;
        }catch(error){
            if(mode==='native'){throw new Error('Requested native One Shot is not available: '+String(error));}
            this.nativeOptions=null;
            return groups.filter(group=>group.kind!=='oneshot'&&!(group.kind==='ltx-multishot'&&group.engine==='h3'));
        }
    }
    validateOptimizedOneShotGroups(){
        for(const group of this.nativeGroups.filter(item=>item.kind==='oneshot')){
            oneShotPayload(oneShotRequestFromPlan(this.b,group),this.nativeOptions);
        }
    }
    async configureNativeSequences(){
        const candidates=nativeSequencePlan(this.b),mode=sequencePolicy(this.b);
        if(mode==='native'&&!candidates.length){throw new Error('Native sequence requested, but no contiguous compatible group matches 2–4-shot LTX 3/5/10s or One Shot 30/45/60/90/120s.');}
        const supported=await this.oneShotSupportedGroups(this.trainingCompatibleGroups(candidates,mode),mode);
        this.nativeGroups=trainingEnabled()
            ?supported
            :optimizeNativeSequencePlan(this.b,supported,this.nativeOptions,mode);
        this.validateOptimizedOneShotGroups();
        atomic(this.path('qa/native-sequences.json'),{requestedMode:mode,candidates,supported:this.nativeGroups,options:this.nativeOptions,coverage:sequenceCoverage(this.b,this.nativeGroups),note:this.nativeGroups.length?'Native candidates are split into per-shot QA takes. LTX-routed stable groups fall back to the original H3 per-shot route if strict QA fails.':'Per-shot fallback.'});
    }
    finishFor(s:Shot):PhospheneFinish{
        return finishPolicy(this.b,s,this.phospheneStatus??{});
    }
    reuseParent(){if(!this.b.revisionOf||this.mock||trainingEnabled()||aiUpscale(this.b)||process.env.STUDIO_SEEDVR2_BIN||process.env.STUDIO_SELECTIVE_RETAKE==='0'||Object.keys(this.state.steps).length){return;}const parentDir=join(root(),this.b.revisionOf);if(!existsSync(join(parentDir,'state.json'))){throw new Error('Revision parent not found');}const parent=validate(read(join(parentDir,'blueprint.json'))),old=read(join(parentDir,'state.json'));const plan=reusePlan(parent,this.b);if(!plan||!(old.status==='done'||old.status==='blocked'&&parent.shots.every(s=>old.steps['approved-'+s.id]?.status==='done')&&existsSync(join(parentDir,'qa','film-supervisor.json')))||old.mock||old.reusePolicy!==this.state.reusePolicy){console.log('Revision: full render (parent policy or blueprint differs)');return;}const copied=copyCheckpoint(parentDir,this.dir,old.steps,parent,plan);this.state.steps=copied;this.state.reuse={parent:parent.id,...plan};this.save();console.log('Selective revision: '+JSON.stringify(this.state.reuse));}
    async comfyJob(key:string,dest:string,graph:()=>Promise<import('./comfyui.ts').ComfyGraph>,node='12',kind:'video'|'image'='video',min=0){const c=new ComfyUI();let row=this.state.steps[key];if(row?.status==='done'){media.verify(dest,'video',min);this.controlCheckpoint();return;}if(row?.status==='submitting'||row?.status==='failed'){throw new Error('Reconcile ComfyUI job '+key+' before retrying');}await this.waitForPhosphene();let id=row?.jobId;if(!id){await c.idle();const g=await graph();const errors=await c.inspect(g);if(errors.length){throw new Error(errors.join('; '));}this.step(key,{status:'submitting',engine:'comfyui'});id=await c.submit(g);this.step(key,{status:'queued',jobId:id,engine:'comfyui'});}const file=await c.wait(id,node,kind==='image'?/\.png$/i:/\.(mp4|webm|mov)$/i);await c.download(file,dest);media.verify(dest,'video',min);await c.unload();this.step(key,{status:'done',path:dest,engine:'comfyui'});this.controlCheckpoint();}
    async upscalePicture(raw:string,s:Shot,attempt:number){
        if(!this.mock&&process.env.STUDIO_SEEDVR2_BIN){
            const dest=this.path(`shots/${s.id}-take${attempt}-temporal-upscale.mp4`);
            if(!existsSync(dest)){
                await this.waitForPhosphene();
                const input=this.path(`shots/${s.id}-take${attempt}-restore-input.mp4`);
                media.ff(['-i',raw,'-an','-t',String(s.seconds),'-c:v','libx264','-crf','16',input]);
                localMediaTool('SEEDVR2',input,dest,s.seconds,'Preserve original painterly materials and identity');
            }
            return dest;
        }
        if(this.mock||!aiUpscale(this.b)){return raw;}
        const dir=this.path(`shots/upscale-${s.id}-${attempt}`);
        mkdirSync(dir,{recursive:true});
        media.ff(['-i',raw,'-an','-t',String(s.seconds),'-threads','1',join(dir,'in-%06d.png')]);
        const fps=media.probe(raw).streams.find((x:any)=>x.codec_type==='video').avg_frame_rate;
        const [numerator,denominator]=fps.split('/').map(Number);
        const count=Math.ceil(s.seconds*numerator/denominator);
        await this.series(Array.from({length:count},(_,offset)=>offset+1),async frame=>{
            const index=String(frame).padStart(6,'0');
            const input=join(dir,'in-'+index+'.png');
            const output=join(dir,'out-'+index+'.png');
            if(!existsSync(input)){throw new Error('Missing input frame for AI upscale');}
            await this.comfyJob(`upscale-${s.id}-${attempt}-${frame}`,output,async()=>upscaleGraph(await new ComfyUI().upload(input)),'4','image');
        });
        const dest=this.path(`shots/${s.id}-take${attempt}-upscale.mp4`);
        media.ff(['-framerate',fps,'-i',join(dir,'out-%06d.png'),'-frames:v',String(count),'-c:v','libx264','-crf','16','-pix_fmt','yuv420p',dest]);
        media.verify(dest,'video',s.seconds);
        return dest;
    }
    assertJobState(key:string,dest:string,row:any){
        if(row?.status==='done'&&!existsSync(dest)){throw new Error('Checkpoint output missing: '+key+'; restore file or recover explicitly');}
        if(row&&['failed','rejected'].includes(row.status)){throw new Error('Blocked job '+key+'; recover explicitly');}
        if(row?.status==='submitting'){throw new Error(`Uncertain submission ${key}. Reconcile with Phosphene, then use recover command.`);}
    }
    async submitJob(key:string,submit:()=>Promise<any>,existingId?:string):Promise<string>{
        if(existingId){return existingId;}
        await this.waitForPhosphene();
        this.step(key,{status:'submitting',submittedAt:new Date().toISOString()});
        try{
            const result=await submit();
            const id=result.id||result.job_id;
            if(typeof id!=='string'){throw new TypeError('No job id');}
            this.step(key,{status:'queued',jobId:id});
            return id;
        }catch(error){
            if(error instanceof ApiError&&[429,502,503].includes(error.status)){
                this.step(key,{status:'waiting_external',jobId:null,error:String(error)});
                this.markExternalWait('phosphene','Phosphene bận hoặc queue tạm thời từ chối submit; Studio sẽ tự thử lại khi idle.',null);
                await sleepWithProductionControl(1000);
                return this.submitJob(key,submit);
            }
            if(error instanceof ApiError&&error.status>=400&&error.status<500){this.step(key,{status:'rejected',jobId:null,error:String(error)});}
            throw error;
        }
    }
    async waitForJob(key:string,id:string,retryable:boolean){
        let result=await this.ph!.wait(id,snapshot=>this.providerReattachWait(key,snapshot));
        this.finishExternalWait();
        const retryAllowed=retryable&&!/(licen[cs]e|install|missing|memory|oom|pro.required|disk|space)/i.test(String(result.error||''));
        if(['failed','error'].includes(result.status)&&retryAllowed&&(this.state.steps[key]?.retries||0)<1){
            await this.waitForPhosphene();
            this.step(key,{status:'submitting',retries:1});
            const retry=await this.ph!.form('/queue/retry',{id});
            if(!retry.id){throw new TypeError('Retry response missing id; reconcile manually');}
            this.step(key,{status:'queued',jobId:retry.id});
            result=await this.ph!.wait(retry.id,snapshot=>this.providerReattachWait(key,snapshot));
            this.finishExternalWait();
        }
        return result;
    }
    providerPathsWith(key:string,paths:string[]){
        const current=Array.isArray(this.state.steps[key]?.providerPaths)?this.state.steps[key].providerPaths:[];
        return [...new Set([...current,...paths].filter((path):path is string=>typeof path==='string'))];
    }
    async trackProviderUpload(key:string,file:string,kind:'image'|'audio'){
        const source=resolve(file);
        const sha256=sha256File(source);
        const uploads=Array.isArray(this.state.steps[key]?.providerUploads)?this.state.steps[key].providerUploads:[];
        const cached=uploads.find((upload:any)=>upload?.source===source&&upload?.sha256===sha256&&upload?.kind===kind&&typeof upload?.path==='string');
        if(cached&&(!isAbsolute(cached.path)||existsSync(cached.path))){
            return cached.path as string;
        }
        const path=await this.ph!.upload(file,kind);
        const providerUploads=[
            ...uploads.filter((upload:any)=>upload?.source!==source||upload?.kind!==kind),
            {source,sha256,kind,path,uploadedAt:new Date().toISOString()}
        ];
        this.step(key,{providerPaths:this.providerPathsWith(key,[path]),providerUploads});
        return path;
    }
    async job(key: string, dest: string, submit: () => Promise<any>, mockFn: () => void, kind: 'audio' | 'video', min = 0, retryable=true) {
        const row=this.state.steps[key];
        this.assertJobState(key,dest,row);
        if(row?.status==='done'&&existsSync(dest)){
            media.verify(dest,kind,min);
            return dest;
        }
        if(this.mock){
        mockFn();
        media.verify(dest, kind, min);
        this.step(key, { status: 'done', path: dest });
        return dest;
        }
        const id=await this.submitJob(key,submit,row?.jobId);
        const result=await this.waitForJob(key,id,retryable);
        if(result.status!=='done'){
            this.step(key,{status:'failed',error:result.error||result.status});
            throw new Error(`${key}: ${result.error||result.status}. Recover explicitly before retrying.`);
        }
        await this.ph!.copyResult(result,dest);
        media.verify(dest,kind,min);
        this.step(key,{status:'done',path:dest,providerPaths:this.providerPathsWith(key,phospheneResultFiles(result))});
        this.controlCheckpoint();
        return dest;
    }
    imageOutputPath(result:any){
        const paths=[result.path,result.png_path,result.output_path,result.image_path,...(Array.isArray(result)?result:[]),...(Array.isArray(result.candidates)?result.candidates:[]),...(Array.isArray(result.paths)?result.paths:[]),...(Array.isArray(result.images)?result.images:[]),...(Array.isArray(result.outputs)?result.outputs:[]),...(Array.isArray(result.results)?result.results:[])];
        return paths.map(value=>typeof value==='string'?value:value?.png_path||value?.path||value?.output_path).find(value=>typeof value==='string'&&/\.(png|jpg|jpeg|webp)$/i.test(value));
    }
    async publishStillResult(key:string,dest:string,sourcePath:string){
        const original=dest+'.source'+extname(sourcePath);
        await this.ph!.copyPath(sourcePath,original);
        media.ff(['-i',original,'-frames:v','1','-threads','1',dest]);
        this.step(key,{providerPaths:this.providerPathsWith(key,[sourcePath])});
    }
    async attachCompletedDirectImage(key:string,dest:string,request:DirectImageRequest){
        const row=findDirectImageResult(await this.ph!.libraryImages(),request);
        if(!row){return false;}
        await this.publishStillResult(key,dest,row.png_path);
        return true;
    }
    async generateLocalH3Still(key:string,dest:string,prompt:string,refs:string[],ratio:string){
        const config=localH3ImageConfig(this.ph?.info);
        const base=dest.replace(/\.png$/,'-h3-base.png');
        const seedValue=seed(this.b.id+key);
        const regenerate=staleReferenceStep(this.state.steps[key])||['rejected','failed'].includes(this.state.steps[key]?.status);
        this.step(key,{status:'submitting',engine:'h3-image-lowmem',direct:true,error:undefined});
        try{
            if(!regenerate&&existsSync(dest)){media.verify(dest,'video');return;}
            if(regenerate){
                if(existsSync(base)){unlinkSync(base);}
                if(existsSync(base+'.metrics.json')){unlinkSync(base+'.metrics.json');}
                if(existsSync(dest)){unlinkSync(dest);}
            }
            if(regenerate||!existsSync(base)){
                this.setRuntime('phosphene',key,'H3 Image 1 MP · streamed low-memory base');
                await runLocalH3Image(config,prompt,base,ratio,refs,seedValue,line=>{
                    if(line.startsWith('step ')){this.setRuntime('phosphene',key,'H3 Image · '+line);}
                });
            }
            copyFileSync(base,dest);
        }finally{
            this.clearRuntime(key);
        }
    }
    async generateStillAttempt(
        key:string,
        dest:string,
        prompt:string,
        bounded:string[],
        ratio:string
    ):Promise<void>{
        await this.waitForPhosphene();
        const imageEngine=stillImageEngine(key,this.b.imageEngine);
        if(imageEngine==='h3image'&&localH3ImageEnabled()){
            return this.generateLocalH3Still(key,dest,prompt,bounded,ratio);
        }
        const uploaded=await Promise.all(bounded.map(reference=>this.trackProviderUpload(key,reference,'image')));
        const seedValue=seed(this.b.id+key);
        const fingerprint=hash([prompt,ratio,imagePreset(imageEngine),seedValue,uploaded]);
        const prior=this.state.steps[key]?.directImageRequest;
        if(prior?.fingerprint===fingerprint){
            const request:DirectImageRequest={
                prompt,
                refs:uploaded,
                engine:String(imagePreset(imageEngine)),
                aspect:ratio,
                seed:seedValue,
                submittedAt:Number(prior.submittedAt)
            };
            if(await this.attachCompletedDirectImage(key,dest,request)){return;}
        }
        const submittedAt=Date.now();
        const request:DirectImageRequest={
            prompt,
            refs:uploaded,
            engine:String(imagePreset(imageEngine)),
            aspect:ratio,
            seed:seedValue,
            submittedAt
        };
        this.step(key,{
            status:'submitting',
            engine:'phosphene-image',
            direct:true,
            error:undefined,
            directImageRequest:{fingerprint,...request}
        });
        this.setRuntime('phosphene',key,'Generating image references');
        try{
            const result=await this.ph!.request('/image/generate',{prompt,n:1,engine_override:request.engine,aspect:ratio,refs:uploaded,seed:request.seed},3600000);
            const sourcePath=this.imageOutputPath(result);
            if(!sourcePath){throw new TypeError('Unexpected image response: '+JSON.stringify(result).slice(0,1000));}
            await this.publishStillResult(key,dest,sourcePath);
        }catch(error){
            if(isTransientPhospheneError(error)){
                this.step(key,{status:'waiting_external',engine:'phosphene-image',direct:true,error:String(error)});
                this.clearRuntime(key);
                await this.waitForPhosphene();
                if(await this.attachCompletedDirectImage(key,dest,request)){return;}
                return this.generateStillAttempt(key,dest,prompt,bounded,ratio);
            }
            if(error instanceof ApiError&&error.status>=400&&error.status<500){this.step(key,{status:'rejected',error:String(error)});}
            throw error;
        }finally{
            this.clearRuntime(key);
        }
    }
    async generateStill(key:string,dest:string,prompt:string,refs:string[],ratio:string){
        const packed=referencePacking(refs,imageReferenceLimit(stillImageEngine(key,this.b.imageEngine)));
        const overflow=packed.overflow;
        const board=overflow.length>1?visionContactSheet(overflow):null;
        const bounded=board?[...packed.direct,board.images[0]]:packed.direct;
        const referencePrompt=board
            ?prompt+` The final reference is one row-major contact sheet containing ${overflow.length} overflow canonical references in their original order; preserve every visible identity, wardrobe, prop and location cue from its tiles.`
            :prompt;
        try{
            await this.generateStillAttempt(key,dest,referencePrompt,bounded,ratio);
        }finally{
            board?.cleanup();
        }
    }
    async still(key: string, dest: string, prompt: string, refs: string[], ratio: string) {
        const row=this.state.steps[key];
        if(row?.status==='done'&&!staleReferenceStep(row)&&!existsSync(dest)){throw new Error('Checkpoint image missing: '+key+'; restore file or retake project');}
        if(row?.status==='done'&&!staleReferenceStep(row)&&existsSync(dest)){media.verify(dest,'video');return dest;}
        if(isRecoverableDirectImageStep(key,row)){
            this.step(key,{status:'waiting_external',engine:'phosphene-image',direct:true,error:row.error});
        }else if(row&&['rejected','failed'].includes(row.status)){throw new Error('Blocked image '+key+'; recover explicitly');}
        else if(row?.status==='submitting'){throw new Error(`Uncertain image ${key}. Check Phosphene before recover.`);}
        if(this.mock){
        media.mockImage(dest);
        }else{
            await this.generateStill(key,dest,prompt,refs,ratio);
        }
        media.verify(dest,'video');
        if(key.startsWith('dataset-')){this.markRuntimeTask(runtimeTaskId.asset(key),'done');}
        this.step(key,{status:'done',path:dest});
        this.controlCheckpoint();
        return dest;
    }
    refs(s:Shot) { const generated=[...s.cast.map(c => {const w=s.direction?.wardrobeIds?.[c];return this.path(w&&w!==this.b.continuity?.profiles[c]?.initial?`assets/${wardrobeAssetKey(c,w)}.png`:`assets/character-${c}.png`);}), this.path(`assets/location-${s.location}.png`), ...Object.keys(s.direction?.propBefore||{}).map(id=>this.path(`assets/prop-${id}.png`))];const external=compileShotReferences(this.b,s,file=>this.input(file)).stills;return [...new Set([...generated,...external])]; }
    async gate(key:string, targets:string[], refs:string[], description:string, context:string[]=[]) {
        if(this.mock || this.b.review?.mode!=='vision') {return {pass:true,repair:''};}
        await this.waitForPhosphene();
        const styleRefs=styleReferencePaths();
        const effectiveContext=[...new Set([...styleRefs,...context])];
        description=lockedArtDirection(this.b.style)+(styleRefs.length?'\n'+styleReferenceReviewInstruction():'')+'\n'+description;
        const threshold=qualityPolicy(this.b,this.mock).threshold;
        const configuredStyleFloor=Number(process.env.STUDIO_STYLE_SCORE_FLOOR||.92);
        const minimumStyle=Number.isFinite(configuredStyleFloor)?configuredStyleFloor:.92;
        let styleThreshold=threshold;
        if(styleRefs.length){styleThreshold=Math.max(threshold,minimumStyle);}
        let assetKind:'character'|'location'|'prop'|'shot'='shot';
        if(key.includes('location-')){assetKind='location';}
        else if(key.includes('prop-')){assetKind='prop';}
        else if(characterImageKey(key)){assetKind='character';}
        const file=this.path(`qa/${key}.json`);
        const fingerprint=hash(['vision-gate-v3',description,threshold,styleThreshold,assetKind,process.env.STUDIO_VISION_MODEL||'qwen3-vl:4b-instruct',process.env.STUDIO_VISION_STYLE_TIEBREAK||'',effectiveContext.length,refs.length,...[...refs,...effectiveContext,...targets].map(p=>createHash('sha256').update(readFileSync(p)).digest('hex'))]);
        if(existsSync(file)){const cached=read(file);if(cached.fingerprint===fingerprint){return cached;}}
        this.setRuntime('ollama',key,'Vision QA and continuity review');
        try{
            const q=await review(targets,refs,description,threshold,file,effectiveContext,{styleThreshold,styleContextCount:styleRefs.length,assetKind});
            atomic(file,{...q,fingerprint,minimumStyleScore:styleThreshold});
            return q;
        }finally{
            this.clearRuntime(key);
        }
    }
    cachedStillSelection(key:string,dest:string){
        const cachedSelection=this.path(`qa/${key}-selection.json`);
        if(!existsSync(dest)||!existsSync(cachedSelection)){return false;}
        const selection=read(cachedSelection);
        const selected=selection?.selected;
        const row=selected?this.state.steps[`${key}-take${selected}`]:null;
        if(row?.status!=='done'||staleReferenceStep(row)||typeof row.path!=='string'||!existsSync(row.path)){return false;}
        media.verify(dest,'video');
        return true;
    }
    async stillCandidate(key:string,dest:string,desc:string,refs:string[],ratio:string,take:number,repair:string){
        const step=`${key}-take${take}`;
        const path=dest.replace(/\.png$/,`-take${take}.png`);
        const imageEngine=stillImageEngine(key,this.b.imageEngine);
        const styleRefs=stillStyleReferences(key,imageEngine);
        const generationRefs=[...new Set([...styleRefs,...refs])];
        let generationPrompt=imageStructuralLead(key)+desc+' '+repair;
        if(imageEngine==='h3image'){
            generationPrompt=compactH3Prompt(key,desc,this.b.style,repair);
        }else if(styleRefs.length){
            generationPrompt=imageStructuralLead(key)+styleReferenceGenerationInstruction()+'\n'+desc+' '+repair;
        }
        await this.still(step,path,generationPrompt,generationRefs,ratio);
        const context:string[]=[];
        let judgment=await this.gate(step,[path],refs,desc,context);
        const restyleEligible=stillImageEngine(key,this.b.imageEngine)==='h3image'&&localH3ImageEnabled()&&localH3RestyleEnabled()&&Boolean(process.env.STUDIO_H3_RESTYLE_ADAPTIVE==='1');
        if(restyleEligible&&'styleOnlyFailure' in judgment&&judgment.styleOnlyFailure){
            const base=path.replace(/\.png$/,'-h3-base.png');
            if(!existsSync(base)){throw new Error('Missing H3 base required for adaptive Restyle: '+step);}
            const restyle=localH3RestyleConfig(this.ph?.info);
            if(existsSync(path)){unlinkSync(path);}
            this.step(step,{status:'submitting',engine:'h3-image-restyle',direct:true,error:undefined});
            this.setRuntime('phosphene',step,'Adaptive H3 Restyle · content already passed');
            try{
                const restylePrompt=`Premium painterly matte sculptural animated feature-film still. Preserve the exact identity, anatomy, silhouette, wardrobe, props, pose, geography and lighting from the content image. Change only the rendering finish: tactile matte materials, subtle painted color blocks, dimensional cinematic light and controlled expressive 3D proportions. ${desc} No photoreal skin, glossy plastic, toy caricature, oversized head, flat illustration, duplicate subject, collage, text or watermark.`;
                await runLocalH3Restyle(restyle,restylePrompt,base,path,seed(this.b.id+step),line=>{
                    if(line.startsWith('restyle:')){this.setRuntime('phosphene',step,line);}
                    else if(line.startsWith('step ')){this.setRuntime('phosphene',step,'Adaptive H3 Restyle · '+line);}
                });
                this.step(step,{status:'done',path,error:undefined});
            }finally{
                this.clearRuntime(step);
            }
            judgment=await this.gate(step,[path],refs,desc,context);
        }
        return {
            take,
            value:path,
            judgment:'identity' in judgment?judgment as Judgment:undefined,
            pass:judgment.pass,
            repair:judgment.repair
        };
    }
    async selectedStill(key:string,dest:string,desc:string,refs:string[],ratio:string){
        const reusable=this.state.steps['reuse-still-'+key];
        if(reusable?.status==='done'&&!staleReferenceStep(reusable)){
            media.verify(dest,'video');
            this.markRuntimeTask(runtimeTaskId.asset(key),'done');
            return dest;
        }
        if(this.cachedStillSelection(key,dest)){
            this.markRuntimeTask(runtimeTaskId.asset(key),'done');
            return dest;
        }
        const policy=qualityPolicy(this.b,this.mock), candidates:Candidate<string>[]=[];
        let repair='';
        let excellence=false;
        for(let i=1;i<=policy.attempts;i++){
            this.markRuntimeTask(runtimeTaskId.asset(key),'running',i);
            const candidate=await this.stillCandidate(key,dest,desc,refs,ratio,i,repair);
            if(candidate.pass){
                candidates.push({take:candidate.take,value:candidate.value,judgment:candidate.judgment});
                excellence=isExcellentJudgment(candidate.judgment);
                if(takeSelectionComplete(candidates,policy.target)){break;}
                repair='';
            }
            else {repair='Correction: '+candidate.repair;}
        }
        const best=rankAccepted(candidates);
        atomic(this.path(`qa/${key}-selection.json`),{policy,earlyExit:excellence,selected:best?.take??null,accepted:candidates.map(c=>({take:c.take,judgment:c.judgment??null})),note:'Sampled model judgments are heuristic, not an artistic guarantee. Perfect-pass references stop early because additional accepted takes cannot improve the selected dimensions.'});
        if(!best){
            this.markRuntimeTask(runtimeTaskId.asset(key),'blocked');
            throw new Error('No acceptable reference or keyframe: '+key);
        }
        copyFileSync(best.value,dest);
        this.markRuntimeTask(runtimeTaskId.asset(key),'done');
        return dest;
    }
    async characterAssets(character:Blueprint['characters'][number]){
        const portrait=this.path(`assets/character-${character.id}.png`);
        const refs=(this.b.references??[]).filter(reference=>reference.kind==='image'&&['character','style'].includes(reference.role)&&(!reference.character||reference.character===character.id)).map(reference=>this.input(reference.file));
        const initialWardrobe=this.b.continuity?.profiles[character.id]?.wardrobes[this.b.continuity.profiles[character.id].initial]??'';
        const description=`Canonical full-body character reference: exactly one isolated person, head to toe, centered neutral three-quarter stance, readable face, normal adult anatomy and mature restrained proportions. ${character.description}. Wardrobe: ${initialWardrobe}. Neutral uncluttered studio background, controlled warm-cool cinematic key/fill, tactile matte materials, grounded contact shadow. ${lockedArtDirection(this.b.style)}. Exactly one person, no duplicate, lineup, multiple view, collage or text.`;
        await this.selectedStill('character-'+character.id,portrait,description,refs,'9:16');
        const body=this.path(`assets/body-${character.id}.png`);
        if(!existsSync(body)){copyFileSync(portrait,body);}
        this.step('body-'+character.id,{status:'done',path:body,derivedFrom:'character-'+character.id});
        this.markRuntimeTask(runtimeTaskId.asset('body-'+character.id),'done');
        if(!this.b.continuity){return;}
        const views=supplementalViewsForCharacter(this.b,character.id);
        if(this.mock||process.env.STUDIO_CHARACTER_VIEWS==='0'){return;}
        await this.series(views.filter(view=>view.startsWith('profile-')),async view=>{
            const side=view.replace('profile-','');
            const key=view+'-'+character.id;
            const references=[portrait,...(existsSync(body)?[body]:[])];
            await this.selectedStill(key,this.path('assets/'+key+'.png'),`Canonical ${side} profile head and shoulders of exactly the SAME original character. ${character.description}. Preserve facial structure, hair silhouette and identity. ${lockedArtDirection(this.b.style)}. Neutral background, no text.`,references,'1:1');
        });
    }
    async outfitAsset(outfit:ReturnType<typeof usedWardrobes>[number]){
        const character=this.b.characters.find(item=>item.id===outfit.character)!;
        const description=`Same original character identity, face, hair, body proportions and painterly material. Intentional wardrobe change ONLY: ${outfit.description}. ${character.description}. Full-body neutral pose, preserve identity but replace the outfit in the reference. ${lockedArtDirection(this.b.style)}. No text.`;
        await this.selectedStill(outfit.key,this.path(`assets/${outfit.key}.png`),description,[this.path(`assets/character-${character.id}.png`)],'9:16');
    }
    async assets(){
        await this.series(this.b.characters,character=>this.characterAssets(character));
        await this.series(usedWardrobes(this.b),outfit=>this.outfitAsset(outfit));
        await this.series(Object.entries(this.b.continuity?.props??{}),async ([id,prop])=>{
            await this.selectedStill('prop-'+id,this.path(`assets/prop-${id}.png`),`Canonical initial-state prop reference on a neutral background. Exactly one isolated object: ${prop.initial}. Preserve this visible geometry and color: ${visiblePropDescription(prop.description)}. Show the blank initial state only. ${lockedArtDirection(this.b.style)}. One object only, no person, handwriting, readable text, logo, duplicate or collage.`,[],'1:1');
        });
        await this.series(this.b.locations,async location=>{
            const refs=(this.b.references??[]).filter(reference=>reference.kind==='image'&&['location','style'].includes(reference.role)&&(!reference.location||reference.location===location.id)).map(reference=>this.input(reference.file));
            await this.selectedStill('location-'+location.id,this.path(`assets/location-${location.id}.png`),`One continuous empty establishing shot with fixed geography. Exactly zero people or human silhouettes. ${location.description}. ${lockedArtDirection(this.b.style)}. One coherent location only, no lineup, repeated view, collage, character sheet or readable text.`,refs,aspect(this.b));
        });
    }
    async ensureShotAssets(shot:Shot){
        const characters=this.b.characters.filter(character=>shot.cast.includes(character.id));
        await this.series(characters,character=>this.characterAssets(character));
        const outfits=usedWardrobes(this.b);
        await this.series(characters,async character=>{
            const wardrobe=shot.direction?.wardrobeIds?.[character.id];
            if(!wardrobe||wardrobe===this.b.continuity?.profiles[character.id]?.initial){return;}
            const outfit=outfits.find(item=>item.character===character.id&&item.wardrobe===wardrobe);
            if(outfit){await this.outfitAsset(outfit);}
        });
        const location=this.b.locations.find(item=>item.id===shot.location);
        if(location){
            const refs=(this.b.references??[]).filter(reference=>reference.kind==='image'&&['location','style'].includes(reference.role)&&(!reference.location||reference.location===location.id)).map(reference=>this.input(reference.file));
            await this.selectedStill('location-'+location.id,this.path(`assets/location-${location.id}.png`),`One continuous empty establishing shot with fixed geography. Exactly zero people or human silhouettes. ${location.description}. ${lockedArtDirection(this.b.style)}. One coherent location only, no lineup, repeated view, collage, character sheet or readable text.`,refs,aspect(this.b));
        }
        const propIds=new Set([...Object.keys(shot.direction?.propBefore??{}),...Object.keys(shot.direction?.propAfter??{})]);
        await this.series([...propIds],async id=>{
            const prop=this.b.continuity?.props?.[id];
            if(prop){await this.selectedStill('prop-'+id,this.path(`assets/prop-${id}.png`),`Canonical initial-state prop reference on a neutral background. Exactly one isolated object: ${prop.initial}. Preserve this visible geometry and color: ${visiblePropDescription(prop.description)}. Show the blank initial state only. ${lockedArtDirection(this.b.style)}. One object only, no person, handwriting, readable text, logo, duplicate or collage.`,[],'1:1');}
        });
    }
    async createTrainingDataset(character:Blueprint['characters'][number],key:string){
        await this.waitForPhosphene();
        const images:string[]=[];
        const portrait=this.path(`assets/character-${character.id}.png`);
        const body=this.path(`assets/body-${character.id}.png`);
        const views=['front headshot','left profile','right profile','left three-quarter','right three-quarter','medium front','full body front','full body side','full body back','seated front','standing three-quarter','neutral close-up','gentle smile close-up','concerned medium shot','relaxed full body'];
        await this.series(views,async (view,index)=>{
            const imageKey=`dataset-${character.id}-${index}`;
            const path=this.path(`assets/${imageKey}.png`);
            const description=`Single original character, ${view}, exactly same face and costume, ${character.description}, ${lockedArtDirection(this.b.style)}, neutral studio background, no text.`;
            await this.still(imageKey,path,description,[portrait,...(existsSync(body)?[body]:[])],'1:1');
            const judgment=await this.gate(imageKey,[path],[portrait],description);
            if(!judgment.pass){throw new Error('Training image rejected: '+imageKey);}
            images.push(path);
        });
        if(this.b.review?.mode!=='vision'&&process.env.STUDIO_ACCEPT_UNREVIEWED_TRAINING!=='1'){throw new Error('Auto training requires Vision QA or explicit STUDIO_ACCEPT_UNREVIEWED_TRAINING=1 after checking images.');}
        this.step(key,{status:'uploading'});
        const dataset=await uploadTraining(this.ph!,images,(datasetId,count)=>this.step(key,{status:'uploading',datasetId,count}));
        return {dataset,imageCount:images.length};
    }
    trainingState(key:string){
        const row=this.state.steps[key];
        if(row?.status==='submitting'||row?.status==='uploading'){throw new Error('Uncertain training submission; reconcile in Phosphene before recover: '+key);}
        if(row?.status==='failed'||row?.status==='rejected'){throw new Error('Training blocked: '+key);}
        return row;
    }
    async trainCharacter(character:Blueprint['characters'][number]){
        const key='train-'+character.id;
        const trigger=triggerFor(this.b.id,character.id);
        let row=this.state.steps[key];
        if(row?.status==='done'){
            trainedAdapter(await this.ph!.request('/characters'),trigger);
            this.markRuntimeTask(runtimeTaskId.train(character.id),'done');
            return;
        }
        this.markRuntimeTask(runtimeTaskId.train(character.id),'running',1);
        await this.characterAssets(character);
        row=this.trainingState(key);
        if(!row?.jobId){
            const dataset=await this.createTrainingDataset(character,key);
            this.step(key,{status:'submitting',datasetId:dataset.dataset});
            const result=await this.ph!.form('/train/start',{train_job_id:dataset.dataset,trigger,preset:'high',image_count:dataset.imageCount,train_type:'character'});
            if(typeof result.id!=='string'){throw new TypeError('Training response missing id');}
            this.step(key,{status:'queued',jobId:result.id});
            row=this.state.steps[key];
        }
        const result=await this.ph!.wait(row.jobId);
        if(result.status!=='done'){
            this.step(key,{status:'failed',error:result.error||result.status});
            throw new Error('Training not approved: '+character.id);
        }
        const adapter=trainedAdapter(await this.ph!.request('/characters'),trigger);
        this.step(key,{status:'done',adapter,jobId:row.jobId});
        this.markRuntimeTask(runtimeTaskId.train(character.id),'done');
    }
    async trainCharacters(){
        if(this.mock||!trainingEnabled()){return;}
        const eligible=this.b.characters.filter(character=>this.b.shots.some(shot=>shot.engine==='ltx'&&!shot.dialogue&&shot.cast.length===1&&shot.cast[0]===character.id));
        await this.series(eligible,character=>this.trainCharacter(character));
    }
    async anchor(s:Shot, extra:string[]=[]){
        const compiled=compileShotReferences(this.b,s,file=>this.input(file));
        if(compiled.firstFrame){const dest=this.path(`shots/${s.id}-anchor.png`);return this.explicitAnchor('first-'+s.id,dest,compiled.firstFrame,shotPrompts(this.b,s).still,[...this.refs(s),...extra]);}
        const p=shotPrompts(this.b,s),refs=referenceSet(this.b,s,this.refs(s),extra,rel=>this.path(rel));
        return this.selectedStill('still-'+s.id,this.path(`shots/${s.id}-anchor.png`),p.still,refs,aspect(this.b));
    }
    async endAnchor(s:Shot){
        if(!s.endKeyframe){return;}
        const start=this.path(`shots/${s.id}-anchor.png`), dest=this.path(`shots/${s.id}-end.png`);
        const explicit=compileShotReferences(this.b,s,file=>this.input(file)).endFrame;
        if(explicit){return this.explicitAnchor('end-reference-'+s.id,dest,explicit,`End composition for ${s.id}: ${s.direction?.endFrame}.`,[...this.refs(s),start]);}
        const refs=referenceSet(this.b,s,this.refs(s),[start],rel=>this.path(rel));
        const desc=`End composition for the SAME shot, same cast, outfits, location, light and camera axis. ${s.direction!.endFrame}. Prop states at end: ${JSON.stringify(s.direction!.propAfter)}. ${lockedArtDirection(this.b.style)}. ${s.framing}. No text.`;
        return this.selectedStill('end-'+s.id,dest,desc,refs,aspect(this.b));
    }
    async explicitAnchor(key:string,dest:string,source:string,description:string,refs:string[]){
        if(this.state.steps[key]?.status==='done'){
            media.verify(dest,'video');
            this.markRuntimeTask(runtimeTaskId.asset(key),'done');
            return dest;
        }
        this.markRuntimeTask(runtimeTaskId.asset(key),'running',1);
        media.ff(['-i',source,'-frames:v','1','-threads','1',dest]);media.verify(dest,'video');
        const q=await this.gate(key,[dest],refs,description);
        if(!q.pass){throw new Error('Explicit reference anchor failed QA: '+q.repair);}
        this.step(key,{status:'done',path:dest,source});
        this.markRuntimeTask(runtimeTaskId.asset(key),'done');
        this.controlCheckpoint();
        return dest;
    }
    mockFixture(name:string){const p=fileURLToPath(new URL('../fixtures/paper-star/'+name,import.meta.url));return this.mock&&this.b.id==='paper-star-animatic'&&contentFingerprint(this.b)===contentFingerprint(validate(read(fileURLToPath(new URL('../examples/animatic-15s.json',import.meta.url)))))&&existsSync(p)?p:null;}
    async voice(s:Shot){
        const target=this.path(`shots/${s.id}-voice.wav`);if(!s.dialogue){media.silence(target,s.seconds);return {path:target,length:0};}
        const d=s.dialogue,c=this.b.characters.find(c=>c.id===d.speaker)!;const max=this.b.review?.attempts||1;
        for(let i=1;i<=max;i++){
            this.markRuntimeTask(runtimeTaskId.voice(s.id),'running',i);
            const raw=this.path(`shots/${s.id}-speech-take${i}.wav`);
            await this.job(`speech-${s.id}-take${i}`,raw,()=>this.ph!.request('/speech/generate',{text:d.text,voice:c.voice,style:d.style,language:'english',seed:seed(c.id+i),wait:false}),()=>{const fixture=this.mockFixture('voice.wav');if(fixture&&d.text==='We can fix it.'){copyFileSync(fixture,raw);}else {media.mockVoice(raw,Math.min(1,s.seconds-d.lead-.15));}},'audio');
            const length=media.duration(raw);if(length+d.lead>s.seconds-.08){console.log('Voice exceeds slot, trying alternate take');continue;}
            media.padVoice(raw,target,s.seconds,d.lead);
            if(!this.mock&&this.b.review?.speech){const q=checkSpeech(target,this.path(`qa/${s.id}-speech-take${i}`),d.text,d.lead,s.seconds);if(!q.pass){continue;}}
            this.markRuntimeTask(runtimeTaskId.voice(s.id),'done');
            return {path:target,length};
        }
        this.markRuntimeTask(runtimeTaskId.voice(s.id),'blocked');
        throw new Error(`${s.id}: no speech take fits the line and timing`);
    }
    routeRegistry(s:Shot){return join(root(),'route-'+hash([s.engine,s.framing,s.camera,this.b.style,this.b.quality,comfyConfig(),this.b.width,this.b.height,process.env.STUDIO_VISION_MODEL]).slice(0,24)+'.json');}
    routePreference(s:Shot){const p=this.routeRegistry(s);return preferredRoute(existsSync(p)?read(p) as RouteSample[]:[]);}
    renderLength(seconds:number){
        if(seconds<=3){return 3;}
        if(seconds<=5){return 5;}
        return 10;
    }
    renderControlledTake(key:string,raw:string,s:Shot,voice:string,renderPrompt:string,control:any){
        if(this.state.steps[key]?.status==='done'){
            media.verify(raw,'video',s.seconds);
            return;
        }
        this.step(key,{status:'running',engine:'control-adapter',control:control.id});
        try{
            localControlTool({image:this.path(`shots/${s.id}-anchor.png`),control:control.path,role:control.role,output:raw,seconds:s.seconds,prompt:renderPrompt,width:this.b.width,height:this.b.height,fps:24,audio:s.dialogue?voice:undefined});
            this.step(key,{status:'done',path:raw,engine:'control-adapter',control:control.id});
            this.controlCheckpoint();
        }catch(error){
            this.step(key,{status:'failed',error:String(error)});
            throw error;
        }
    }
    async renderExtendedTake(key:string,raw:string,s:Shot,attempt:number,renderPrompt:string,previous?:PreviousTake){
        const prefix=this.path(`shots/${s.id}-extend-prefix.mp4`);
        const combined=this.path(`shots/${s.id}-take${attempt}-combined.mp4`);
        if(!previous?.raw){throw new Error('Missing approved native continuation source');}
        const prefixSeconds=continuationPrefix(previous.raw,prefix,previous.end-previous.start);
        const finish=this.finishFor(s);
        const payload={...extendPayload(s,prefix,renderPrompt,seed(this.b.id+s.id+attempt),this.b.id+'-'+s.id+'-extend-'+attempt),upscale:finish.mode,...(finish.method?{upscale_method:finish.method}:{})};
        await this.job('extend-'+s.id+'-take'+attempt,combined,()=>this.ph!.form('/queue/add',payload),()=>{throw new Error('Native Extend cannot mock');},'video',prefixSeconds+s.seconds);
        extractExtension(combined,raw,prefixSeconds,s.seconds);
        this.step(key,{status:'done',path:raw,engine:'h3-extend'});
    }
    async renderPhospheneTake(key:string,raw:string,s:Shot,voice:string,attempt:number,renderLength:number,renderPrompt:string){
        await this.job(key,raw,async()=>{
            const anchor=await this.trackProviderUpload(key,this.path(`shots/${s.id}-anchor.png`),'image');
            let audio:string|undefined;
            if(s.dialogue){
                const padded=this.path(`shots/${s.id}-drive.wav`);
                media.audioTrack(voice,padded,renderLength,1,.01);
                audio=await this.trackProviderUpload(key,padded,'audio');
            }
            const finish=this.finishFor(s);
            const form:any={engine:s.engine,mode:s.dialogue?'a2v':'i2v',prompt:renderPrompt,image:anchor,audio,frames:Math.ceil(renderLength*24/8)*8+1,frame_rate:24,...generationSize(this.b),steps:8,quality:this.b.quality==='draft'?'quick':this.b.quality,h3_quality:this.b.quality,h3_length:renderLength+'s',seed:seed(this.b.id+s.id+attempt),enhance:'false',upscale:finish.mode,...(finish.method?{upscale_method:finish.method}:{}),temporal_mode:'native',open_when_done:'off',label:`${this.b.id}-${s.id}-take${attempt}`,a2v_scene_sound:s.dialogue&&s.engine==='ltx'?'on':'off',a2v_scene_prompt:soundDirection(s)+'; no speech, no music',no_music:'on'};
            if(s.engine==='h3'){
                const speed=resolveH3Speed(s,this.phospheneStatus,attempt);
                this.step(key,{engine:s.engine,speedLane:speed.lane,speedAdaptive:speed.adaptive,speedReason:speed.reason});
                Object.assign(form,h3Speed(s,this.phospheneStatus,attempt));
            }
            if(s.endKeyframe){form.mode='keyframe';form.start_image=anchor;form.end_image=await this.trackProviderUpload(key,this.path(`shots/${s.id}-end.png`),'image');delete form.image;}
            if(s.engine==='ltx'&&!s.dialogue&&s.cast.length===1&&trainingEnabled()){
                const adapter=trainedAdapter(await this.ph!.request('/characters'),triggerFor(this.b.id,s.cast[0]));
                form.loras=[{path:adapter.path,strength:1}];
                form.prompt=adapter.trigger+' '+form.prompt;
                form.quality='high';
            }
            return this.ph!.form('/queue/add',form);
        },()=>{
            const fixture=this.mockFixture(s.id+'.mp4');
            if(fixture&&renderLength===3){copyFileSync(fixture,raw);return;}
            media.mockVideo(raw,renderLength);
        },'video',s.seconds);
    }
    adaptiveWanAttempt(s:Shot,attempt:number,controlled:boolean,routeKey:string){
        const adaptive=!this.mock&&process.env.STUDIO_ADAPTIVE_ROUTING==='1'&&(this.b.mediaRoute??'auto')==='auto'&&!controlled&&!usesWan(this.b,s,1)&&usesWan(this.b,s,2)&&this.state.steps[routeKey].preferred==='wan';
        if(!adaptive){return usesWan(this.b,s,attempt);}
        return usesWan(this.b,s,attempt%2===0?attempt-1:attempt+1);
    }
    async videoTake(s: Shot, voice: string, attempt:number, repair:string,previous?:PreviousTake) {
        const raw=this.path(`shots/${s.id}-take${attempt}-raw.mp4`);
        const renderLength=this.renderLength(s.seconds);
        const p=shotPrompts(this.b,s),key='video-'+s.id+'-take'+attempt;
        const routeKey='route-preference-'+s.id;
        if(!this.state.steps[routeKey]){this.step(routeKey,{status:'done',preferred:this.routePreference(s)});}
        const controls=compileShotReferences(this.b,s,file=>this.input(file)).controls;
        if(controls.length>1){throw new Error(`${s.id}: one motion/control reference per take is supported`);}
        const controlled=controls[0];
        const wan=!this.mock&&!controlled&&this.adaptiveWanAttempt(s,attempt,Boolean(controlled),routeKey);
        const native=!this.mock&&!controlled&&!this.state.steps[key]&&nativeEligible(this.b,s,previous)&&((await this.ph!.status()).h3?.extend===true);
        const renderPrompt=continuationPrompt(s)+p.motion+' '+repair;
        if(controlled){
            this.renderControlledTake(key,raw,s,voice,renderPrompt,controlled);
        }else if(native||this.state.steps['extend-'+s.id+'-take'+attempt]){
            await this.renderExtendedTake(key,raw,s,attempt,renderPrompt,previous);
        }else if(wan){
            await this.comfyJob(key,raw,async()=>wanGraph(this.b,await new ComfyUI().upload(this.path(`shots/${s.id}-anchor.png`)),renderPrompt,renderLength,seed(this.b.id+s.id+attempt)),'12','video',s.seconds);
        }else{
            await this.renderPhospheneTake(key,raw,s,voice,attempt,renderLength,renderPrompt);
        }
        if(!this.mock&&!controlled){assertNativeQuality(this.b,media.probe(raw).streams.find((x:any)=>x.codec_type==='video')||{});}
        const out=this.path(`shots/${s.id}-take${attempt}-picture.mp4`);
        media.normalVideo(await this.upscalePicture(raw,s,attempt),out,this.b,s,this.mock?'repeat':undefined);
        return {raw,out};
    }
    async boundary(s:Shot,out:string,previous:{picture:string;start:number;end:number}|undefined,attempt:number){
        if(previous&&!this.mock&&s.cinematic?.transition==='continuous'){
            const d=continuousBoundary(previous.picture,out,Math.round((previous.end-previous.start)*this.b.fps));
            atomic(this.path(`qa/${s.id}-boundary-pixels-${attempt}.json`),d);
            if(d.suspectedJump&&process.env.STUDIO_STRICT_BOUNDARY_PIXELS!=='0'){return {pass:false,repair:'Preserve the exact approved starting composition and lighting; avoid abrupt reset at the continuous boundary.'};}
        }
        if(!previous||!boundaryEnabled(this.mock,this.b.review?.mode==='vision',true)){return {pass:true,repair:''};}
        const prior=this.b.shots[this.b.shots.findIndex(x=>x.id===s.id)-1];
        const tail=this.path(`qa/${s.id}-prev-tail-${attempt}.jpg`),head=this.path(`qa/${s.id}-current-head-${attempt}.jpg`);
        media.ff(['-ss',String(Math.max(0,previous.end-previous.start-.15)),'-i',previous.picture,'-frames:v','1','-vf','scale=640:-2','-threads','1',tail]);
        media.ff(['-ss','0.10','-i',out,'-frames:v','1','-vf','scale=640:-2','-threads','1',head]);
        return this.gate(`cross-${s.id}-take${attempt}`,[head],this.refs(s),crossShotDirection(prior,s,!!s.direction?.matchPrevious),[tail]);
    }
    async renderNativeGroup(group:OptimizedNativeSequenceGroup,combined:string,anchor:string){
        const first=this.b.shots.find(shot=>shot.id===group.shots[0])!;
        return this.job('native-sequence-'+group.id,combined,async()=>{
            const image=await this.trackProviderUpload('native-sequence-'+group.id,anchor,'image');
            if(group.kind==='oneshot'){
                const payload=oneShotPayload(oneShotRequestFromPlan(this.b,group),this.nativeOptions);
                Object.assign(payload,{image});
                return this.ph!.request('/oneshot',payload);
            }
            const finish=this.finishFor(first);
            const payload={...ltxMultiShotPayload(this.b,group,image,nativeSequencePrompt(this.b,group),seed(this.b.id+group.id),`${this.b.id}-${group.id}`),upscale:finish.mode,...(finish.method?{upscale_method:finish.method}:{})};
            return this.ph!.form('/queue/add',payload);
        },()=>{throw new Error('Native sequences cannot be substituted with mock media.');},'video',group.seconds,false);
    }
    async splitNativeGroup(group:OptimizedNativeSequenceGroup,combined:string){
        let start=0;
        const parts:{shot:string;start:number;end:number;path:string}[]=[];
        await this.series(group.shots,id=>{
            const shot=this.b.shots.find(item=>item.id===id)!;
            if(this.state.steps['approved-'+id]?.status!=='done'){
                const raw=this.path(`shots/${id}-take1-raw.mp4`);
                const row=this.state.steps['video-'+id+'-take1'];
                if(row?.status==='done'){
                    media.verify(raw,'video',shot.seconds);
                    media.verify(raw,'audio',shot.seconds);
                }else{
                    extractNativeShot(combined,raw,start,shot.seconds);
                    this.step('video-'+id+'-take1',{status:'done',path:raw,engine:group.kind==='oneshot'?'phosphene-oneshot':'ltx-native-multishot',sequence:group.id});
                }
                parts.push({shot:id,start,end:start+shot.seconds,path:raw});
            }
            start+=shot.seconds;
        });
        atomic(this.path(`qa/${group.id}-split.json`),{group,combined,parts,audioCoverage:'verified',artisticReview:'candidate segments only'});
    }
    async prepareNativeSequences(){
        await this.series(this.nativeGroups,async group=>{
            this.markRuntimeTask(runtimeTaskId.group(group.id),'running',1);
            try{
                const first=this.b.shots.find(shot=>shot.id===group.shots[0])!;
                await this.prepareShotAnchors(first);
                const combined=this.path(`shots/${group.id}-combined.mp4`);
                await this.renderNativeGroup(group,combined,this.path(`shots/${first.id}-anchor.png`));
                media.verify(combined,'audio',group.seconds);
                media.assertAudioCoverage(combined,group.seconds);
                await this.splitNativeGroup(group,combined);
                this.markRuntimeTask(runtimeTaskId.group(group.id),'done');
            }catch(error){
                this.markRuntimeTask(runtimeTaskId.group(group.id),'blocked');
                throw error;
            }
        });
    }
    async priorVisualMemory(s:Shot,history:ApprovedShot[]){
        if(this.mock||this.b.review?.mode!=='vision'){return [];}
        const memory:string[]=[];
        await this.series(revisitReferences(this.b,s,history),reference=>{
            const path=this.path(`qa/${s.id}-revisit-${reference.id}.jpg`);
            media.ff(['-ss',String((reference.end-reference.start)/2),'-i',reference.picture,'-frames:v','1','-vf','scale=640:-2','-threads','1',path]);
            memory.push(path);
        });
        return memory;
    }
    async reusedVideo(s:Shot,previous?:PreviousTake){
        const approved=this.state.steps['approved-'+s.id];
        if(approved?.status!=='done'){return null;}
        const raw=this.path(`shots/${s.id}-take${approved.take}-raw.mp4`);
        const out=this.path(`shots/${s.id}-take${approved.take}-picture.mp4`);
        media.verify(raw,'video',s.seconds);
        media.verify(out,'video',s.seconds);
        const boundary=await this.boundary(s,out,previous,approved.take);
        if(!boundary.pass){throw new Error('Reused take failed boundary QA: '+s.id+'; create a revision.');}
        this.markRuntimeTask(runtimeTaskId.shot(s.id),'done');
        return {raw,out};
    }
    audioCandidateRepair(s:Shot,result:{raw:string;out:string},take:number){
        const required=!!s.dialogue||(s.soundMode??'native')==='native';
        if(!required){return '';}
        try{
            media.verify(result.raw,'audio',s.seconds);
            const sound=media.soundReview(result.raw,s.seconds);
            atomic(this.path(`qa/${s.id}-candidate-audio-${take}.json`),sound);
            return sound.pass?'':'Supply audible synchronized sound; avoid silence.';
        }catch(error){
            atomic(this.path(`qa/${s.id}-candidate-audio-${take}.json`),{pass:false,error:String(error)});
            return 'Preserve required audio throughout the shot.';
        }
    }
    technicalCandidateRepair(s:Shot,result:{raw:string;out:string},take:number){
        const technical=media.pictureReview(result.out,s.seconds,!this.mock&&cinematicMotionExpected(s));
        atomic(this.path(`qa/${s.id}-technical-take${take}.json`),technical);
        if(!technical.pass){return 'Avoid black frames, missing picture or unintended frozen motion.';}
        if(!this.mock){
            const motion=motionDiagnostics(result.out,this.path(`qa/${s.id}-take${take}`));
            if(motion&&!motion.pass&&process.env.STUDIO_STRICT_MOTION_QA!=='0'){
                return motionGateRepair(motion);
            }
        }
        if(this.mock||!s.cinematic){return '';}
        const temporal=temporalReview(result.out,s.seconds);
        atomic(this.path(`qa/${s.id}-temporal-take${take}.json`),temporal);
        if(!temporal.pass&&process.env.STUDIO_TEMPORAL_CUT_QA!=='0'){return 'Keep one uninterrupted shot; remove abrupt changes or invented internal cuts at '+temporal.suspectedCuts.join(', ')+' seconds.';}
        return '';
    }
    async visualCandidateReview(s:Shot,result:{raw:string;out:string},take:number,memory:string[]){
        const refs=[...this.refs(s),this.path(`shots/${s.id}-anchor.png`)];
        const targets=this.mock||this.b.review?.mode!=='vision'?[]:sampleVideo(result.out,this.path(`qa/${s.id}-take${take}`),s.seconds);
        if(!this.mock){researchDiagnostics(result.out,targets,refs,this.path(`qa/${s.id}-take${take}`),false);}
        const styleAnchor=this.path(`assets/character-${this.b.characters[0].id}.png`);
        const styleContext=[...(!this.mock&&existsSync(styleAnchor)&&!refs.includes(styleAnchor)?[styleAnchor]:[]),...memory];
        const memoryInstruction=memory.length?' Earlier approved non-adjacent shots are context for recurring identity, same wardrobe and location geography; allow explicitly planned changes.':'';
        return this.gate(`video-${s.id}-take${take}`,targets,refs,shotPrompts(this.b,s).motion+memoryInstruction,styleContext);
    }
    speechCandidateRepair(s:Shot,result:{raw:string;out:string},voice:string,take:number){
        if(this.mock||!s.dialogue){return '';}
        if(this.b.review?.speech){
            if(!media.has(result.raw,'audio')){return 'Preserve supplied spoken audio.';}
            const speech=checkSpeech(result.raw,this.path(`qa/${s.id}-video-speech-take${take}`),s.dialogue.text,s.dialogue.lead,s.seconds);
            if(!speech.pass){return 'Keep supplied spoken audio exactly, without additional speech.';}
        }
        if(process.env.STUDIO_PHONEME_QA==='1'){
            const sync=phonemeGate(result.raw,voice,s.dialogue.text,this.path(`qa/${s.id}-phoneme-take${take}.json`),s.seconds);
            if(!sync.pass){return 'Make mouth shapes follow the supplied spoken audio.';}
        }
        const lipSync=lipSyncDiagnostics(result.raw,this.path(`qa/${s.id}-take${take}`));
        if(lipSync?.blocking){
            return 'Re-render a fresh seed with the same supplied line and one well-lit visible speaker; mouth motion must follow the speech envelope, especially at the opening and final word.';
        }
        return '';
    }
    recordCandidateRoute(s:Shot,take:number,pass:boolean,elapsed:number){
        if(this.mock||this.b.review?.mode!=='vision'||process.env.STUDIO_ADAPTIVE_ROUTING!=='1'||!usesWan(this.b,s,2)){return;}
        const engine=this.state.steps['video-'+s.id+'-take'+take]?.engine==='comfyui'?'wan':'phosphene';
        recordRoute(this.routeRegistry(s),{engine,pass,ms:elapsed});
    }
    async reviewVideoCandidate(s:Shot,voice:string,take:number,result:{raw:string;out:string},previous:PreviousTake|undefined,memory:string[],started:number){
        const audioRepair=this.audioCandidateRepair(s,result,take);
        if(audioRepair){return {pass:false,repair:audioRepair,judgment:undefined};}
        const technicalRepair=this.technicalCandidateRepair(s,result,take);
        if(technicalRepair){return {pass:false,repair:technicalRepair,judgment:undefined};}
        const speechRepair=this.speechCandidateRepair(s,result,voice,take);
        if(speechRepair){return {pass:false,repair:speechRepair,judgment:undefined};}
        const judgment=await this.visualCandidateReview(s,result,take,memory);
        if(!judgment.pass){
            this.recordCandidateRoute(s,take,false,Date.now()-started);
            return {pass:false,repair:'Correction: '+judgment.repair,judgment};
        }
        const boundary=await this.boundary(s,result.out,previous,take);
        this.recordCandidateRoute(s,take,boundary.pass,Date.now()-started);
        if(!boundary.pass){return {pass:false,repair:boundaryRepair(boundary.repair),judgment};}
        return {pass:true,repair:'',judgment};
    }
    async video(s:Shot,voice:string,previous?:PreviousTake,history:ApprovedShot[]=[]){
        const memory=await this.priorVisualMemory(s,history);
        const reused=await this.reusedVideo(s,previous);
        if(reused){return reused;}
        let repair='';
        const policy=qualityPolicy(this.b,this.mock);
        const candidates:Candidate<{raw:string;out:string}>[]=[];
        let excellence=false;
        const takes=Array.from({length:policy.attempts},(_,index)=>index+1);
        await this.series(takes,async take=>{
            if(takeSelectionComplete(candidates,policy.target)){return;}
            this.markRuntimeTask(runtimeTaskId.shot(s.id),'running',take);
            const started=Date.now();
            const result=await this.videoTake(s,voice,take,repair,previous);
            const reviewStarted=Date.now();
            const metrics={
                engine:this.state.steps['video-'+s.id+'-take'+take]?.engine||s.engine,
                speedLane:this.state.steps['video-'+s.id+'-take'+take]?.speedLane??null,
                speedReason:this.state.steps['video-'+s.id+'-take'+take]?.speedReason??null,
                renderAndNormalizeMs:reviewStarted-started,
                shot:s.id,take,frameSize:[this.b.width,this.b.height],mock:this.mock
            };
            const metricsPath=this.path(`qa/${s.id}-performance-take${take}.json`);
            atomic(metricsPath,metrics);
            const review=await this.reviewVideoCandidate(s,voice,take,result,previous,memory,started);
            atomic(metricsPath,{...metrics,reviewMs:Date.now()-reviewStarted,passed:review.pass});
            if(review.pass){
                const judgment='identity' in review.judgment!?review.judgment as Judgment:undefined;
                candidates.push({take,value:result,judgment});
                excellence=isExcellentJudgment(judgment);
                repair='';
                return;
            }
            repair=review.repair;
        });
        const best=rankAccepted(candidates);
        atomic(this.path(`qa/${s.id}-video-selection.json`),{policy,earlyExit:excellence,selected:best?.take??null,accepted:candidates.map(candidate=>({take:candidate.take,judgment:candidate.judgment??null})),note:'Visual model scores are sampled heuristics; all technical/audio/motion/boundary gates still pass before an excellent video candidate can stop extra takes.'});
        if(!best){
            this.markRuntimeTask(runtimeTaskId.shot(s.id),'blocked');
            throw new Error(`${s.id}: no acceptable video take; inspect qa/`);
        }
        this.step('approved-'+s.id,{status:'done',path:best.value.out,take:best.take});
        this.markRuntimeTask(runtimeTaskId.shot(s.id),'done');
        return best.value;
    }
    async generateRegeneratedSound(s:Shot,raw:string,scenePath:string){
        const soundInput=this.path(`shots/${s.id}-sound-input.mp4`);
        media.ff(['-i',raw,'-an','-t',String(s.seconds),'-c:v','libx264','-crf','16','-pix_fmt','yuv420p',soundInput]);
        const budget=this.mock?1:qualityPolicy(this.b,this.mock).attempts;
        let accepted=false;
        await this.series(Array.from({length:budget},(_,index)=>index+1),async attempt=>{
            if(accepted){return;}
            this.markRuntimeTask(runtimeTaskId.sound(s.id),'running',attempt);
            const customAudio=!this.mock&&!!process.env.STUDIO_MMAUDIO_BIN;
            const soundVideo=this.path(`shots/${s.id}-sound-take${attempt}.${customAudio?'wav':'mp4'}`);
            if(customAudio){
                await this.waitForPhosphene();
                if(!existsSync(soundVideo)){localMediaTool('MMAUDIO',soundInput,soundVideo,s.seconds,soundDirection(s)+'; no speech, no music');}
            }else{
                await this.job(`sound-${s.id}-take${attempt}`,soundVideo,()=>this.ph!.form('/queue/add',{engine:'h3',mode:'v2a',video_path:soundInput,prompt:soundDirection(s)+'; no speech, no music'+(attempt>1?'; audible natural action-synchronized effects and consistent room tone. Avoid unintended silence.':''),label:this.b.id+'-'+s.id+'-sound-'+attempt,no_music:'on'}),()=>media.mockVideo(soundVideo,s.seconds),'video',s.seconds);
            }
            try{
                media.verify(soundVideo,'audio',s.seconds);
                media.assertAudioCoverage(soundVideo,s.seconds);
                const result=media.soundReview(soundVideo,s.seconds);
                atomic(this.path(`qa/${s.id}-sound-take${attempt}.json`),result);
                if(!result.pass){return;}
                media.audioTrack(soundVideo,scenePath,s.seconds);
                accepted=true;
                this.step('sound-approved-'+s.id,{status:'done',take:attempt,path:soundVideo});
                this.markRuntimeTask(runtimeTaskId.sound(s.id),'done');
            }catch(error){
                atomic(this.path(`qa/${s.id}-sound-take${attempt}.json`),{pass:false,error:String(error)});
            }
        });
        if(!accepted){
            this.markRuntimeTask(runtimeTaskId.sound(s.id),'blocked');
            throw new Error(s.id+' no acceptable generated sound take; video retained, inspect qa/');
        }
    }
    async generateSceneSound(s:Shot,raw:string,finalVoice:string){
        const scenePath=this.path(`shots/${s.id}-scene.wav`);
        if(s.dialogue||s.soundMode==='silent'){
            media.silence(scenePath,s.seconds);
        }else if(s.soundMode==='regenerate'){
            await this.generateRegeneratedSound(s,raw,scenePath);
        }else{
            media.assertAudioCoverage(raw,s.seconds);
            media.audioTrack(raw,scenePath,s.seconds);
        }
        const check=media.soundReview(s.dialogue?finalVoice:scenePath,s.seconds,!s.dialogue&&s.soundMode==='silent');
        atomic(this.path(`qa/${s.id}-sound.json`),check);
        if(!check.pass){throw new Error(s.id+' generated sound is silent; inspect sound take and retake or choose intentional silence');}
        return scenePath;
    }
    createReviewPreview(s:Shot,out:string,finalVoice:string,scenePath:string){
        const preview=this.path(`shots/${s.id}-review.mp4`);
        const pending=this.path(`shots/${s.id}-review.pending.mp4`);
        media.ff(['-i',out,'-i',s.dialogue?finalVoice:scenePath,'-map','0:v:0','-map','1:a:0','-t',String(s.seconds),'-c:v','copy','-c:a','aac','-movflags','+faststart',pending]);
        media.verify(pending,'video',s.seconds);
        media.verify(pending,'audio',s.seconds);
        renameSync(pending,preview);
        this.step('review-ready-'+s.id,{status:'done',path:preview});
        if(s.cinematic?.audioEvents.length){
            const events=audioEventPresence(preview,s.cinematic.audioEvents,s.seconds);
            atomic(this.path(`qa/${s.id}-audio-events.json`),events);
            if(process.env.STUDIO_AUDIO_EVENT_QA==='1'&&!events.pass){throw new Error(`${s.id}: no audio signal near planned event windows; inspect qa/${s.id}-audio-events.json`);}
        }
    }
    prepareContinuationAnchor(s:Shot,previous:PreviousTake|undefined){
        if(!s.direction?.matchPrevious||!previous){return [];}
        const frame=this.path(`shots/${s.id}-continuity.png`);
        const frameNumber=Math.round((previous.end-previous.start)*this.b.fps)-1;
        const selectFilter=String.raw`select=eq(n\,${frameNumber})`;
        media.ff(['-i',previous.picture,'-vf',selectFilter,'-frames:v','1','-threads','1',frame]);
        media.verify(frame,'video');
        return [frame];
    }
    async prepareLinkedAnchor(s:Shot,extra:string[]){
        if(!s.direction?.matchPrevious){return;}
        if(s.cinematic?.transition==='continuous'&&extra.length){
            const destination=this.path(`shots/${s.id}-anchor.png`);
            copyFileSync(extra[0],destination);
            const judgment=await this.gate('continuous-anchor-'+s.id,[destination],this.refs(s),shotPrompts(this.b,s).still);
            if(!judgment.pass){throw new Error('Continuation anchor failed QA: '+s.id);}
            this.markRuntimeTask(runtimeTaskId.asset(`still-${s.id}`),'done');
        }else{
            await this.anchor(s,extra);
        }
        await this.endAnchor(s);
    }
    async prepareShotAnchors(s:Shot,extra:string[]=[]){
        await this.ensureShotAssets(s);
        if(!s.direction?.matchPrevious){
            await this.anchor(s,extra);
            await this.endAnchor(s);
            return;
        }
        await this.prepareLinkedAnchor(s,extra);
    }
    async produceShot(s:Shot,voice:{path:string;length:number},previous:PreviousTake|undefined,timeline:ApprovedShot[],cursor:number){
        const extra=this.prepareContinuationAnchor(s,previous);
        await this.prepareShotAnchors(s,extra);
        const {raw,out}=await this.video(s,voice.path,previous,timeline);
        let finalVoice=voice.path;
        if(s.dialogue){media.assertAudioCoverage(raw,s.seconds);}
        if(!this.mock&&s.dialogue&&media.has(raw,'audio')){
            finalVoice=this.path(`shots/${s.id}-voice-with-bed.wav`);
            media.assertAudioCoverage(raw,s.seconds);
            media.audioTrack(raw,finalVoice,s.seconds,1,.015);
        }
        const scene=await this.generateSceneSound(s,raw,finalVoice);
        this.createReviewPreview(s,out,finalVoice,scene);
        const subtitles:string[]=[];
        const translations:string[]=[];
        if(s.dialogue){
            const range=`${media.srtTime(cursor+s.dialogue.lead)} --> ${media.srtTime(cursor+s.dialogue.lead+voice.length)}`;
            subtitles.push(`${range}\n${s.dialogue.text}`);
            translations.push(`${range}\n${s.dialogue.translation}`);
        }
        const cues=(s.cues??[]).map(cue=>({...cue,at:cursor+cue.at,file:this.input(cue.file)}));
        const engineUsed=this.state.steps['video-'+s.id+'-take'+this.state.steps['approved-'+s.id]?.take]?.engine||s.engine;
        const rendered=media.probe(raw).streams.filter((stream:any)=>stream.codec_type==='video').map((stream:any)=>({width:stream.width,height:stream.height,fps:stream.avg_frame_rate}))[0];
        const finish=engineUsed==='comfyui'||engineUsed==='control-adapter'?{label:'sidecar-native output'}:this.finishFor(s);
        const timelineEntry={
            id:s.id,start:cursor,end:cursor+s.seconds,picture:out,raw,voice:finalVoice,scene,
            dialogue:s.dialogue??null,direction:s.direction??null,transition:s.cinematic?.transition??'cut',soundMode:s.soundMode??'native',
            approvedTake:this.state.steps['approved-'+s.id]?.take,approvedSoundTake:this.state.steps['sound-approved-'+s.id]?.take??null,
            engine:engineUsed,nativeVideo:{...generationSize(this.b),fps:'24/1',source:'generation contract, not post-finish probe'},
            renderedVideo:rendered,finish:finish.label
        };
        return {out,finalVoice,scene,subtitles,translations,cues,timelineEntry};
    }
    async produceTimeline(voices:Map<string,{path:string;length:number}>){
        let cursor=0;
        const pictures:string[]=[];
        const dialogue:string[]=[];
        const ambience:string[]=[];
        const cues:media.Cue[]=[];
        const subtitles:string[]=[];
        const translations:string[]=[];
        const timeline:any[]=[];
        await this.series(this.b.shots,async shot=>{
            const result=await this.produceShot(shot,voices.get(shot.id)!,timeline.at(-1),timeline,cursor);
            pictures.push(result.out);
            dialogue.push(result.finalVoice);
            ambience.push(result.scene);
            cues.push(...result.cues);
            if(result.subtitles.length){
                subtitles.push(`${subtitles.length+1}\n${result.subtitles.join('\n')}\n`);
                translations.push(`${translations.length+1}\n${result.translations.join('\n')}\n`);
            }
            timeline.push(result.timelineEntry as ApprovedShot);
            cursor+=shot.seconds;
            atomic(this.path('qa/approved-timeline.json'),timeline);
            this.controlCheckpoint();
        });
        return {cursor,pictures,dialogue,ambience,cues,subtitles,translations,timeline};
    }
    async prepareProduction(){
        await this.preflight();
        this.initializeRuntimePlan();
        if(this.b.music.mode==='file'){this.input(this.b.music.file!);}
        this.b.shots.forEach(shot=>shot.cues?.forEach(cue=>this.input(cue.file)));
        this.reuseParent();
        atomic(this.path('qa/sequence-plan.json'),sequencePlan(this.b));
        atomic(this.path('qa/world-state.json'),worldSnapshots(this.b));
        atomic(this.path('qa/studio-plan.json'),productionManifest(this.b));
        atomic(this.path('qa/reference-manifest.json'),{assets:referenceManifest(this.b,file=>this.input(file)),shots:referenceRoles(this.b)});
        await this.trainCharacters();
        await this.prepareNativeSequences();
        this.controlCheckpoint();
    }
    async voiceMap(){
        const voices=new Map<string,{path:string;length:number}>();
        await this.series(this.b.shots,async shot=>{voices.set(shot.id,await this.voice(shot));});
        return voices;
    }
    async prepareMusic(directory:string,cursor:number){
        let music=join(directory,'music.wav');
        if(this.b.music.mode==='none'){
            media.silence(music,cursor);
            return music;
        }
        const raw=this.b.music.mode==='file'?this.input(this.b.music.file!):join(directory,'music-raw.wav');
        if(this.b.music.mode==='yue2'){
            this.markRuntimeTask(runtimeTaskId.master('music'),'running',1);
            await this.job('music',raw,()=>this.ph!.form('/queue/add',{mode:'music',engine:'music',music_style:scorePrompt(this.b),music_instrumental:'on',music_max_seconds:Math.ceil(cursor),music_title:this.b.title,seed:seed(this.b.id)}),()=>media.mockVoice(raw,cursor),'audio');
            this.markRuntimeTask(runtimeTaskId.master('music'),'done');
        }
        const fit=fitScore(raw,music,cursor);
        atomic(this.path('qa/soundtrack.json'),{mode:this.b.music.mode,plan:scorePlan(this.b),fit,note:'Crossfades and gain envelope are deterministic; musical beat alignment and emotional impact require listening.'});
        const shaped=join(directory,'music-shaped.wav');
        media.shapeMusic(music,shaped,this.b.shots);
        music=shaped;
        return music;
    }
    writeSubtitleFiles(subtitles:string[],translations:string[]){
        const languagesUsed=languages(this.b.subtitles);
        for(const language of languagesUsed){
            const content=(language==='en'?subtitles:translations).join('\n');
            if(!content){continue;}
            writeFileSync(this.path('exports/'+language+'.srt'),content);
            writeFileSync(this.path('exports/'+language+'.vtt'),srtToVtt(content));
        }
        return languagesUsed;
    }
    async assembleMaster(produced:any){
        this.markRuntimeTask(runtimeTaskId.master('assemble'),'running',1);
        const audioDirectory=this.path('audio');
        const picture=media.concat(produced.pictures,this.path('exports/picture.mp4'));
        const voice=media.concat(produced.dialogue,join(audioDirectory,'dialogue.wav'));
        const scene=media.concat(produced.ambience,join(audioDirectory,'scene.wav'));
        const music=await this.prepareMusic(audioDirectory,produced.cursor);
        const sfx=media.cueBus(produced.cues,join(audioDirectory,'sfx.wav'),produced.cursor);
        this.markRuntimeTask(runtimeTaskId.master('assemble'),'done');
        this.markRuntimeTask(runtimeTaskId.master('mix'),'running',1);
        const master=media.mix(audioDirectory,voice,scene,music,sfx,produced.cursor,this.b.audioProfile);
        this.markRuntimeTask(runtimeTaskId.master('mix'),'done');
        const languagesUsed=this.writeSubtitleFiles(produced.subtitles,produced.translations);
        const candidate=this.path('exports/final.pending.mp4');
        const subtitleArgs=subtitleMux(this.b.subtitles??'both',produced.subtitles.length>0,name=>this.path('exports/'+name));
        const audioBitrate=this.b.quality==='high'?'320k':'256k';
        media.ff(['-i',picture,'-i',master,...subtitleArgs,'-c:v','copy','-c:a','aac','-b:a',audioBitrate,'-t',String(produced.cursor),'-movflags','+faststart',candidate]);
        media.assertFinal(candidate,this.b,produced.cursor);
        assertSubtitles(media.probe(candidate).streams,this.b.subtitles??'both',produced.subtitles.length>0);
        const intentionalSilence=this.b.music.mode==='none'&&this.b.shots.every(shot=>!shot.dialogue&&shot.soundMode==='silent'&&!shot.cues?.length);
        const loudness=media.assertMaster(candidate,intentionalSilence);
        const frameGate=decodedFrameGate(candidate,Math.round(produced.cursor*this.b.fps));
        this.step('final-decode',{status:'done'});
        this.markRuntimeTask(runtimeTaskId.master('decode'),'done');
        return {candidate,intentionalSilence,loudness,frameGate,languagesUsed};
    }
    async reviewFinalFilm(candidate:string,frameGate:ReturnType<typeof decodedFrameGate>,timeline:any[]){
        const reviews:{shots:string[];pass:boolean;repair:string}[]=[];
        const useFilmQA=!this.mock&&this.b.review?.mode==='vision'&&process.env.STUDIO_FILM_QA!=='0';
        if(useFilmQA){
            const windows=filmReviewWindows(this.b);
            await this.series(windows,async (window,index)=>{
                this.markRuntimeTask(runtimeTaskId.review(index),'running',1);
                this.step('film-review-'+index,{status:'running'});
                const targets=window.flatMap(shot=>[.12,.5,.88].map((fraction,sample)=>{
                    const path=this.path(`qa/film-${index}-${shot.id}-${sample}.jpg`);
                    media.ff(['-ss',String(shot.start+shot.seconds*fraction),'-i',candidate,'-frames:v','1','-vf','scale=640:-2','-threads','1',path]);
                    return path;
                }));
                const refs=[...new Set(window.flatMap(shot=>this.refs(this.b.shots[shot.index])))].slice(0,8);
                const prompt='Review the actual assembled film. The candidate tiles are 3 ordered frames per shot (start/middle/end), in shot order: '+JSON.stringify(window.map(shot=>shot.id))+'. Check repeated identity, anatomy, object count, wardrobe, props, scenery, screen direction and style across time and across each adjacent cut. Reject transient extra limbs/fingers/objects, morphing, missing details, duplicate features, reset poses, sudden unexplained substitution, ghosting, internal-cut jumps and flicker. Intentional location changes and planned camera cuts are allowed. Still frames cannot prove audio sync or full motion physics.';
                const judgment=await this.gate('film-window-'+index,targets,refs,prompt);
                reviews.push({shots:window.map(shot=>shot.id),pass:judgment.pass,repair:judgment.repair});
                this.step('film-review-'+index,{status:judgment.pass?'done':'failed'});
                this.markRuntimeTask(runtimeTaskId.review(index),judgment.pass?'done':'blocked');
            });
        }
        const boundaryChecks=timeline.slice(1).map((current,index)=>{
            const previous=timeline[index];
            if(current.transition!=='continuous'||this.mock){return {shot:current.id,checked:false,pass:true,transition:current.transition};}
            const check=sameClipBoundary(
                candidate,
                Math.max(0,Math.round(previous.end*this.b.fps)-1),
                Math.round(current.start*this.b.fps)
            );
            return {shot:current.id,checked:true,transition:current.transition,...check,pass:!check.suspectedJump};
        });
        atomic(this.path('qa/final-boundaries.json'),boundaryChecks);
        const audioGate=masterSoundGate(candidate,this.b);
        this.step('final-audio',{status:audioGate.every(item=>item.pass)?'done':'failed'});
        this.markRuntimeTask(runtimeTaskId.master('final-audio'),audioGate.every(item=>item.pass)?'done':'blocked');
        const report={pacing:pacingReport(this.b),frameGate,audioGate,boundaries:boundaryChecks,visualReview:useFilmQA?'dense ordered windows: 3 frames per shot':'not run',windows:reviews,technicalPass:true,artisticApproval:'human review required',unverified:['exact lip sync unless external evaluator configured','event-level audio sync','full motion physics','audience emotional response']};
        atomic(this.path('qa/film-supervisor.json'),report);
        const silent=audioGate.filter(item=>!item.pass);
        if(silent.length){throw new Error('Final master silent where sound is required: '+silent.map(item=>item.shot).join(', '));}
        const failed=reviews.filter(review=>!review.pass);
        if(failed.length){throw new Error('Film-level sampled review failed: '+failed.map(review=>review.shots.join(', ')+': '+review.repair).join(' | ')+'; approved shots retained; use selective revision.');}
        const failedBoundaries=boundaryChecks.filter(check=>check.checked&&!check.pass);
        if(failedBoundaries.length&&process.env.STUDIO_STRICT_BOUNDARY_PIXELS!=='0'){
            throw new Error('Final continuous boundary failed for: '+failedBoundaries.map(check=>check.shot).join(', ')+'; preserve the exact previous end frame or create a selective revision.');
        }
        return report;
    }
    writeTimelineExports(produced:any){
        atomic(this.path('exports/timeline.json'),produced.timeline);
        writeFileSync(this.path('exports/timeline.edl'),buildEdl(this.b,produced.timeline));
        writeFileSync(this.path('exports/timeline.fcp.xml'),buildFcpXml(this.b,produced.timeline,produced.cursor));
        writeFileSync(this.path('exports/timeline.csv'),buildTimelineNotes(produced.timeline));
        atomic(this.path('exports/sequence-plan.json'),sequencePlan(this.b));
        atomic(this.path('exports/audio-events.json'),eventTimeline(this.b));
        atomic(this.path('exports/soundtrack-plan.json'),{mode:this.b.music.mode,cues:scorePlan(this.b),fit:this.b.music.mode==='none'?null:read(this.path('qa/soundtrack.json')).fit});
        atomic(this.path('exports/visual-memory.json'),{canonical:this.b.characters.map(character=>({id:character.id,portrait:`assets/character-${character.id}.png`,voice:character.voice})),shots:produced.timeline.map((shot:any)=>({id:shot.id,picture:shot.picture,engine:shot.engine,take:shot.approvedTake,direction:shot.direction})),world:worldSnapshots(this.b),note:'Approved sampled visual references, not proof of identity or physical correctness.'});
    }
    reportQualityDescription(){
        if(this.mock){return 'mock only';}
        if(this.b.review?.mode==='vision'){return 'sampled vision and technical validation; human review still needed for motion/audio/lip sync';}
        return 'technical validation only; artistic continuity and lip sync require review';
    }
    writeExportReport(produced:any,candidate:string,loudness:any,burned:{requested:boolean;filter:boolean}){
        const speechQA=!this.mock&&this.b.review?.speech?'ASR coarse timing only':'not run';
        let burnedBilingual='not requested';
        if(burned.requested){burnedBilingual=burned.filter?'rendered':'unavailable; selectable tracks retained';}
        atomic(this.path('exports/report.json'),{
            mock:this.mock,referenceProfile:REFERENCE_PROFILE_ID,referenceStyle:styleReferencePolicy(),hardware:hardwareProfile(),reuse:this.state.reuse??null,
            mediaRoute:this.b.mediaRoute??'auto',upscaleMethod:aiUpscale(this.b)?'ai':process.env.STUDIO_PHOSPHENE_FINISH||'auto',
            seconds:produced.cursor,shots:produced.timeline.length,takePolicy:qualityPolicy(this.b,this.mock),speechQA,burnedBilingualSubtitles:burnedBilingual,
            outputSettings:{encoding:videoEncoding(this.b.quality),fps:this.b.fps,width:this.b.width,height:this.b.height,subtitles:this.b.subtitles??'both',fpsMethod:motionMethod(),provider:this.mock?'mock':provider(),phonemeQA:!this.mock&&process.env.STUDIO_PHONEME_QA==='1'?'external evaluator':'not run'},
            probe:media.probe(candidate),loudness,quality:this.reportQualityDescription()
        });
    }
    renderBurnedBilingual(candidate:string,produced:any,intentionalSilence:boolean,burnFilter:boolean,burnRequired:boolean){
        const requested=burnedSubtitleRequested(this.b.subtitles??'both',produced.subtitles.length>0,burnRequired);
        if(requested&&burnRequired&&!burnFilter){throw new Error('Burned bilingual subtitles were required, but this FFmpeg build lacks the ass filter. Install an FFmpeg build with libass or disable STUDIO_REQUIRE_BURNED_SUBTITLES.');}
        if(requested&&!burnFilter){
            atomic(this.path('qa/subtitle-burn.json'),{requested:true,rendered:false,reason:'Installed FFmpeg has no ass filter. Selectable English/Vietnamese subtitle tracks and SRT/VTT files remain in the approved master.',strict:burnRequired});
        }
        if(requested&&burnFilter){
            const ass=this.path('exports/bilingual.ass');
            writeFileSync(ass,bilingualAss(produced.subtitles,produced.translations,this.b.width,this.b.height));
            const pending=this.path('exports/bilingual.pending.mp4');
            media.ff(['-i',candidate,'-vf','ass=filename=bilingual.ass','-map','0:v:0','-map','0:a:0',...videoEncoding(this.b.quality),'-c:a','copy','-movflags','+faststart',pending],this.path('exports'));
            media.assertFinal(pending,this.b,produced.cursor);
            const disclosed=this.path('exports/bilingual.disclosed.mp4');
            embedAIDisclosure(pending,disclosed);
            media.assertFinal(disclosed,this.b,produced.cursor);media.assertMaster(disclosed,intentionalSilence);decodedFrameGate(disclosed,Math.round(produced.cursor*this.b.fps));
            renameSync(disclosed,this.path('exports/bilingual.mp4'));
            unlinkSync(pending);
        }
        return requested&&burnFilter;
    }
    publishFinal(candidate:string,produced:any,intentionalSilence:boolean,final:string,timeline:any[],languagesUsed:string[],burnedRendered:boolean){
        this.markRuntimeTask(runtimeTaskId.export(),'running',1);
        const disclosed=this.path('exports/final.disclosed.mp4');
        embedAIDisclosure(candidate,disclosed);
        const claim=this.path('exports/provenance-claim.json');
        atomic(claim,{schemaVersion:1,disclosure:aiDisclosure,project:this.b.id,blueprintSha256:createHash('sha256').update(readFileSync(this.path('blueprint.json'))).digest('hex'),generatedAt:new Date().toISOString(),note:'Input claim for the configured local provenance signer; not a standalone signature.'});
        const signature=signProvenance(disclosed,claim,this.path('exports/final.signed.mp4'));
        renameSync(signature.path,final);
        if(existsSync(candidate)){unlinkSync(candidate);}
        if(signature.path!==disclosed&&existsSync(disclosed)){unlinkSync(disclosed);}
        media.assertFinal(final,this.b,produced.cursor);media.assertMaster(final,intentionalSilence);decodedFrameGate(final,Math.round(produced.cursor*this.b.fps));
        atomic(this.path('exports/report.json'),{...read(this.path('exports/report.json')),probe:media.probe(final),disclosure:aiDisclosure,provenanceSigned:signature.signed});
        const mediaFiles=[{path:final,label:'master'},...(existsSync(this.path('exports/bilingual.mp4'))?[{path:this.path('exports/bilingual.mp4'),label:'bilingual subtitle derivative'}]:[])];
        const provenance=buildProvenanceManifest(this.b,mediaFiles,{state:this.state,timeline,pipelineVersion:PIPELINE_VERSION,blueprintPath:this.path('blueprint.json'),projectDir:this.dir,sourceDir:this.sourceDir,signed:signature.signed,signerNote:signature.action});
        const masterMedia=provenance.media.find(mediaFile=>mediaFile.label==='master');
        if(!masterMedia){throw new Error('Final master missing from provenance manifest');}
        this.markRuntimeTask(runtimeTaskId.export(),'done');
        this.state.outputSha256=masterMedia.sha256;
        atomic(this.path('exports/provenance.json'),provenance);
        this.state.files=['film-supervisor.json','studio-plan.json','final.mp4','report.json','provenance.json','provenance-claim.json','timeline.json','timeline.edl','timeline.fcp.xml','timeline.csv','sequence-plan.json','audio-events.json','soundtrack-plan.json','visual-memory.json',...languagesUsed.filter(()=>produced.subtitles.length>0).flatMap(language=>[language+'.srt',language+'.vtt'])];
        if(burnedRendered){this.state.files.push('bilingual.mp4','bilingual.ass');}
        return final;
    }
    private async timePhase<T>(phase:string,work:()=>T|Promise<T>){
        const started=performance.now();
        this.state.phase=phase;
        this.save();
        this.controlCheckpoint();
        try{return await work();}
        finally{this.state.phaseTimingsMs[phase]=Math.round(performance.now()-started);this.save();}
    }
    async execute(){
     try{
        this.state.status='running';
        this.state.totalShots=this.b.shots.length;
        delete this.state.error;
        delete this.state.control;
        delete this.state.runtime;
        delete this.state.waitingFor;
        delete this.state.output;
        delete this.state.outputSha256;
        this.state.phaseTimingsMs={};
        this.save();
        this.controlCheckpoint();
        await this.timePhase('prepare',()=>this.prepareProduction());
        const voices=await this.timePhase('voice',()=>this.voiceMap());
        const produced=await this.timePhase('shots',()=>this.produceTimeline(voices));
        const assembled=await this.timePhase('master',()=>this.assembleMaster(produced));
        const filmReport=await this.timePhase('filmReview',()=>this.reviewFinalFilm(assembled.candidate,assembled.frameGate,produced.timeline));
        const final=await this.timePhase('export',()=>{
            atomic(this.path('exports/film-supervisor.json'),filmReport);
            atomic(this.path('exports/studio-plan.json'),productionManifest(this.b));
            this.writeTimelineExports(produced);
            const burnRequired=process.env.STUDIO_REQUIRE_BURNED_SUBTITLES==='1';
            const burnRequested=burnedSubtitleRequested(this.b.subtitles??'both',produced.subtitles.length>0,burnRequired);
            const burnFilter=burnRequested&&media.ffmpegHasFilter('ass');
            this.writeExportReport(produced,assembled.candidate,assembled.loudness,{requested:burnRequested,filter:burnFilter});
            const burnedRendered=this.renderBurnedBilingual(assembled.candidate,produced,assembled.intentionalSilence,burnFilter,burnRequired);
            return this.publishFinal(assembled.candidate,produced,assembled.intentionalSilence,this.path('exports/final.mp4'),produced.timeline,assembled.languagesUsed,burnedRendered);
        });
        this.state.status='done';
        delete this.state.error;
        this.state.output=final;
        this.save();
        return final;
    }
    catch (e) {
        if(e instanceof ProductionControlRequested){
            this.state.status=e.action==='cancel'?'cancelled':'paused';
            this.state.control=e.control;
            this.interruptCurrentStep(e);
            this.state.error=`Production ${e.action} requested; active ${e.control.action==='cancel'?'cancelled':'paused'} model work can be resumed from the saved checkpoint.`;
            atomic(this.path('qa/control.json'),{...e.control,status:this.state.status,step:this.state.current});
            this.save();
            throw e;
        }
        if(isTransientPhospheneError(e)){
            this.markExternalWait('phosphene','Phosphene tạm thời bận hoặc mất kết nối. Studio đang giữ checkpoint và sẽ tự tiếp tục.',null);
            this.state.error=String(e);
            atomic(this.path('qa/provider-wait.json'),{provider:'phosphene',step:this.state.current,error:String(e),timestamp:new Date().toISOString()});
            this.save();
            throw e;
        }
        this.state.status = 'blocked';
        this.state.error = String(e);
        delete this.state.output;
        atomic(this.path('qa/blocked.json'),{project:this.b.id,step:this.state.current,error:String(e),timestamp:new Date().toISOString()});
        this.save();
        throw e;
    } }
}
