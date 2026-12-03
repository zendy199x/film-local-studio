import type {Blueprint} from './contracts.ts';
import {estimateRemainingProduction,formatDuration} from './production-estimate.ts';
import {nativeSequencePlan} from './sequence.ts';
import {usedWardrobes} from './studio-supervisor.ts';
import {supplementalViewsForCharacter} from './visual-memory.ts';
import {runtimePlanSummary} from './runtime-plan.ts';

const liveSteps=new Set(['submitting','uploading','queued','running','reviewing','processing']);

export type ActiveProductionStep={key:string;row:Record<string,any>};

export function activeProductionStep(state:any):ActiveProductionStep|null{
 const entries=Object.entries(state?.steps??{}) as [string,Record<string,any>][];
 if(state?.runtime?.key){return {key:state.runtime.key,row:state.steps?.[state.runtime.key]??{}};}
 const current=state?.current;
 if(current&&liveSteps.has(state?.steps?.[current]?.status)){return {key:current,row:state.steps[current]};}
 const found=[...entries].reverse().find(([,row])=>liveSteps.has(row?.status));
 return found?{key:found[0],row:found[1]}:null;
}

function phaseFor(state:any,blueprint:Blueprint|undefined){
 if(typeof state?.phase==='string'){return state.phase;}
 const current=String(state?.current||'');
 if(current.startsWith('film-review-')){return 'filmReview';}
 if(current.startsWith('final-')){return 'master';}
 if(blueprint?.shots.some(shot=>current.includes(`-${shot.id}-`)||current.endsWith(`-${shot.id}`))){return 'shots';}
 if(current.startsWith('speech-')){return 'voice';}
 if(['character-','body-','profile-','prop-','location-'].some(prefix=>current.startsWith(prefix))){return 'prepare';}
 return state?.status==='done'?'export':'prepare';
}

function finiteNumber(value:unknown){
 if(value===null||value===undefined||value===''){return null;}
 const number=Number(value);
 return Number.isFinite(number)?number:null;
}

function elapsedSince(value:unknown){
 const started=typeof value==='string'?Date.parse(value):Number.NaN;
 if(!Number.isFinite(started)){return null;}
 return Math.max(0,Math.floor((Date.now()-started)/1000));
}

function elapsedBetween(value:unknown,endedAt:unknown){
 const started=typeof value==='string'?Date.parse(value):Number.NaN;
 if(!Number.isFinite(started)){return null;}
 const ended=typeof endedAt==='string'?Date.parse(endedAt):Date.now();
 if(!Number.isFinite(ended)){return null;}
 return Math.max(0,Math.floor((ended-started)/1000));
}

function providerPct(row:any){
 return finiteNumber(row?.progress?.pct)
  ??finiteNumber(row?.pct)
  ??finiteNumber(row?.progress_pct)
  ??finiteNumber(row?.percentage);
}

function providerRemaining(row:any){
 return finiteNumber(row?.progress?.remaining_sec)
  ??finiteNumber(row?.remaining_sec);
}

function providerElapsed(row:any,startedAt?:unknown){
 return finiteNumber(row?.progress?.elapsed_sec)
  ??finiteNumber(row?.elapsed_sec)
  ??elapsedSince(startedAt);
}

function providerPhase(row:any){
 return row?.progress?.phase_label
  ||row?.progress?.phase
  ||row?.phase_label
  ||row?.phase
  ||row?.status
  ||'Đang chờ worker';
}

function providerFromRow(row:any,startedAt?:unknown){
 const rowPct=providerPct(row);
 const elapsed=finiteNumber(row.progress?.elapsed_sec)??finiteNumber(row.elapsed_sec);
 return {
  name:'phosphene',
  id:row.id,
  status:row.status||'running',
  pct:rowPct,
  phase:providerPhase(row),
  remainingSeconds:providerRemaining(row),
  elapsedSeconds:providerElapsed(row,startedAt)??elapsed,
  source:rowPct===null?'provider-row':'provider-progress',
  observedAt:new Date().toISOString()
 };
}

function providerFromRuntime(runtime:any){
 if(!runtime?.provider){return null;}
 return {
  name:runtime.provider,
  id:runtime.id??null,
  status:'running',
  pct:finiteNumber(runtime.pct),
  phase:runtime.phase||'Đang xử lý',
  remainingSeconds:finiteNumber(runtime.remainingSeconds),
  elapsedSeconds:finiteNumber(runtime.elapsedSeconds)??elapsedSince(runtime.taskStartedAt??runtime.startedAt),
  source:'checkpoint-runtime',
  observedAt:new Date().toISOString()
 };
}

function providerFromPhospheneStatus(active:ActiveProductionStep|null,status:any){
 if(!active?.row||active.row.status==='done'){return null;}
 const current=status?.current;
 if(current&&(active.row.direct||!active.row.jobId)){
  return providerFromRow(current);
 }
 if(!status?.gpu?.busy){return null;}
 const latest=Array.isArray(status.log)?[...status.log].reverse().find((line:any)=>/\b\d{1,3}%/.test(String(line))):null;
 const parsed=latest?/(?:^|\s)(\d{1,3})%/.exec(String(latest)):null;
 const progress=status?.gpu?.progress??status?.progress??null;
 const progressPhase=progress?.phase_label
  ||progress?.phase
  ||progress?.progress?.phase_label
  ||progress?.progress?.phase;
 const logPhase=latest?String(latest).replace(/^\[[^\]]+]\s*/,''):null;
 return {
  name:'phosphene',
  id:null,
  status:'running',
  pct:providerPct(progress)??(parsed?Math.min(100,Number(parsed[1])):null),
  phase:progressPhase||logPhase||String(status.gpu.holder||'model'),
  remainingSeconds:providerRemaining(progress),
  elapsedSeconds:providerElapsed(progress),
  source:'phosphene-status',
  observedAt:new Date().toISOString()
 };
}

function mergeProvider(local:any,live:any){
 if(!local){return live;}
 if(!live){return local;}
 return {
  ...local,
  ...live,
  pct:live.pct??local.pct,
  phase:live.phase||local.phase,
  remainingSeconds:live.remainingSeconds??local.remainingSeconds,
  elapsedSeconds:live.elapsedSeconds??local.elapsedSeconds,
  source:live.source??local.source,
  observedAt:live.observedAt??local.observedAt
 };
}

function providerProgress(state:any,status:any){
 const active=activeProductionStep(state);
 const rows=[status?.current,...(status?.queue??[]),...(status?.history??[])].filter(Boolean);
 const row=active?.row?.jobId?rows.find((item:any)=>item?.id===active.row.jobId):null;
 const local=providerFromRuntime(state?.runtime);
 if(row){return mergeProvider(local,providerFromRow(row,active?.row?.submittedAt));}
 if(state?.runtime?.provider==='phosphene'){
  const merged=mergeProvider(local,providerFromPhospheneStatus(active,status));
  if(active?.row?.direct&&local?.elapsedSeconds!==null&&local?.elapsedSeconds!==undefined){
   merged.elapsedSeconds=local.elapsedSeconds;
  }
  return merged;
 }
 return local;
}

function explicitReferenceRole(blueprint:Blueprint,shot:Blueprint['shots'][number],role:'first_frame'|'end_frame'){
 const selected=new Set(shot.referenceIds??[]);
 return Boolean(blueprint.references?.some(reference=>
  selected.has(reference.id)&&reference.kind==='image'&&reference.role===role
 ));
}

function selectedStillUnits(blueprint:Blueprint,state:any){
 const continuity=blueprint.continuity;
 let units=blueprint.characters.length+blueprint.locations.length+Object.keys(continuity?.props??{}).length;
 units+=usedWardrobes(blueprint).length;
 if(continuity){units+=blueprint.characters.reduce((count,character)=>count+supplementalViewsForCharacter(blueprint,character.id).filter(view=>view==='body'||!state?.mock&&process.env.STUDIO_CHARACTER_VIEWS!=='0').length,0);}
 for(const shot of blueprint.shots){
  if(!shot.direction?.matchPrevious&&!explicitReferenceRole(blueprint,shot,'first_frame')){units++;}
  if(shot.endKeyframe&&!explicitReferenceRole(blueprint,shot,'end_frame')){units++;}
 }
 return units;
}

function plannedTaskTotals(blueprint:Blueprint,state:any){
 const groups=nativeSequencePlan(blueprint);
 const nativeShots=new Set(groups.flatMap(group=>group.shots));
 const regularShots=blueprint.shots.filter(shot=>!nativeShots.has(shot.id));
 const regeneratedSound=blueprint.shots.filter(shot=>shot.soundMode==='regenerate').length;
 const filmReview=blueprint.review?.mode==='vision'&&process.env.STUDIO_FILM_QA!=='0'
  ?Math.max(1,Math.ceil(blueprint.shots.length/4))
  :0;
 return {
  prepare:Math.max(1,selectedStillUnits(blueprint,state)+groups.length),
  voice:blueprint.shots.filter(shot=>shot.dialogue).length,
  shots:regularShots.length+regeneratedSound,
  master:(blueprint.music.mode==='yue2'?1:0)+1,
  filmReview:filmReview+1,
  export:1
 };
}

function taskPhase(key:string,row:any){
 if(/^(?:character-|body-|profile-|costume-|prop-|location-|still-|end-).+-take\d+$/.test(key)||
    key.startsWith('native-sequence-')||key.startsWith('dataset-')||key.startsWith('train-')){
  return 'prepare';
 }
 if(/^speech-.+-take\d+$/.test(key)){return 'voice';}
 if(/^video-.+-take\d+$/.test(key)&&!row?.sequence||/^sound-.+-take\d+$/.test(key)){return 'shots';}
 if(key==='music'||key==='final-decode'){return 'master';}
 if(/^film-review-\d+$/.test(key)||key==='final-audio'){return 'filmReview';}
 return null;
}

function estimatedTaskPhaseProgress(phase:string,blueprint:Blueprint|undefined,state:any,providerPct:number|null){
 const planned=blueprint?plannedTaskTotals(blueprint,state):null;
 if(!planned){return null;}
 const active=activeProductionStep(state);
 let completed=0,activeIndex=0;
 for(const [key,row] of Object.entries(state?.steps??{}) as [string,Record<string,any>][]){
  if(taskPhase(key,row)!==phase||row.status!=='done'){continue;}
  completed++;
 }
 if(phase==='export'&&state?.status==='done'){completed=1;}
 const activePhase=active?taskPhase(active.key,active.row):null;
 if(activePhase===phase&&active&&active.row.status!=='done'){
  const fraction=providerPct===null
   ?0.35
   :Math.max(0,Math.min(1,providerPct/100));
  activeIndex=fraction;
 }
 const target=planned[phase as keyof typeof planned]??0;
 const total=Math.max(target,completed+(activeIndex>0?1:0));
 const fraction=total>0?Math.max(0,Math.min(1,(completed+activeIndex)/total)):1;
 return {completed,active:activeIndex>0,activeFraction:activeIndex,total,fraction};
}

function taskPhaseProgress(phase:string,blueprint:Blueprint|undefined,state:any,providerPct:number|null){
 const exact=runtimePlanSummary(state?.runtimePlan,phase,providerPct===null?0:providerPct/100);
 return exact??estimatedTaskPhaseProgress(phase,blueprint,state,providerPct);
}

function fallbackCheckpointFraction(phase:string,state:any,blueprint:Blueprint|undefined,providerFraction:number){
 if(phase==='voice'&&blueprint){
  const expected=blueprint.shots.filter(shot=>shot.dialogue).length;
  const done=blueprint.shots.filter(shot=>state?.steps?.[`speech-${shot.id}-take1`]?.status==='done').length;
  return expected?done/expected:1;
 }
 if(phase==='shots'&&blueprint){
  const approved=blueprint.shots.filter(shot=>state?.steps?.['approved-'+shot.id]?.status==='done').length;
  return (approved+providerFraction*.75)/Math.max(1,blueprint.shots.length);
 }
 if(phase==='filmReview'){
  const reviews=Object.entries(state?.steps??{}).filter(([key])=>key.startsWith('film-review-'));
  return reviews.length?reviews.filter(([,row]:any)=>row?.status==='done').length/reviews.length:providerFraction;
 }
 if(phase==='master'){return state?.steps?.['final-decode']?.status==='done'?1:providerFraction;}
 if(phase==='export'){return state?.status==='done'?1:providerFraction;}
 return providerFraction;
}

function checkpointFraction(phase:string,state:any,blueprint:Blueprint|undefined,providerFraction:number){
 const tasks=taskPhaseProgress(phase,blueprint,state,providerFraction*100);
 return tasks?.fraction??fallbackCheckpointFraction(phase,state,blueprint,providerFraction);
}

function phaseProgress(phase:string,state:any,blueprint:Blueprint|undefined,providerPct:number|null){
 if(state?.status==='done'){return 100;}
 const providerFraction=providerPct===null?0:Math.max(0,Math.min(100,providerPct))/100;
 const ranges:Record<string,[number,number]>={prepare:[2,18],voice:[18,25],shots:[25,88],master:[88,94],filmReview:[94,97],export:[97,100]};
 const [start,end]=ranges[phase]??ranges.prepare;
 const fraction=checkpointFraction(phase,state,blueprint,providerFraction);
 return Math.round((start+(end-start)*Math.max(0,Math.min(1,fraction)))*10)/10;
}

function progressLabel(state:any,provider:any,current:ActiveProductionStep|null){
 if(state?.status==='done'){return 'Hoàn tất';}
 if(state?.status==='paused'){return 'Đã tạm dừng';}
 if(state?.status==='cancelled'){return 'Đã hủy';}
 if(state?.status==='waiting_external'){return state.waitingFor?.reason||provider?.phase||'Đang đợi provider local';}
 return provider?.phase||String(current?.row?.status||state?.status||'Đang chờ');
}

function activeModelLane(active:ActiveProductionStep|null){
 if(!active){return null;}
 const requested=String(active.row?.directImageRequest?.engine||'');
 const engine=requested||String(active.row?.engine||'');
 if(engine.startsWith('flux3')){return 'FLUX 3 Q8';}
 if(engine==='h3-image-lowmem'||engine.startsWith('h3image')){return 'MiniMax-H3-Image low-memory';}
 if(engine==='h3-image-restyle'||engine.startsWith('h3restyle')){return 'H3 Restyle adaptive';}
 if(engine==='p-h3-image'||engine.startsWith('ph3image')){return 'P-H3 Image';}
 if(engine==='ming-image'||engine.startsWith('ming')){return 'Ming Image';}
 return engine||null;
}

export function jobRuntime(
 blueprint:Blueprint|undefined,
 state:any,
 phospheneStatus:any,
 timing:{startedAt?:unknown;taskStartedAt?:unknown;endedAt?:unknown}={}
){
 const phase=phaseFor(state,blueprint);
 const provider=providerProgress(state,phospheneStatus);
 const estimate=blueprint?estimateRemainingProduction(blueprint,phospheneStatus,state):null;
 const progress=phaseProgress(phase,state,blueprint,provider?.pct??null);
 const current=activeProductionStep(state);
 const taskPhases=['prepare','voice','shots','master','filmReview','export'] as const;
 const taskProgress=taskPhases.map(name=>{
  const task=taskPhaseProgress(name,blueprint,state,provider?.pct??null);
  return {
   name,
   completed:task?.completed??0,
   active:task?.active??false,
   activeFraction:task?.activeFraction??0,
   total:task?.total??0
  };
 });
 const exact=runtimePlanSummary(state?.runtimePlan);
 const completedTasks=exact?.completed??taskProgress.reduce((sum,item)=>sum+(item.completed??0),0);
 const totalTasks=exact?.total??taskProgress.reduce((sum,item)=>sum+(item.total??0),0);
 const activeTask=exact
  ?{active:exact.active}
  :taskProgress.find(item=>item.active);
 const currentIsVideo=Boolean(current?.key&&/^(?:video-|extend-|native-sequence-)/.test(current.key));
 const showPipelineEstimate=phase==='shots'&&currentIsVideo;
 const totalSeconds=showPipelineEstimate&&estimate?Math.max(60,Math.round(estimate.h3VideoMinutes*60)):null;
 const totalSecondsMaximum=showPipelineEstimate&&estimate?Math.max(totalSeconds??60,Math.round(estimate.h3VideoMinutesMaximum*60)):null;
 const partial=estimate?.output!=='estimate'||(estimate?.uncoveredShots?.length??0)>0;
 const observedAt=provider?.observedAt??new Date().toISOString();
 let etaSummary='Chưa có task realtime đang chạy';
 if(provider){etaSummary='Realtime task đang chạy; provider chưa công bố đủ ETA';}
 if(totalSeconds&&totalSecondsMaximum&&totalSecondsMaximum>totalSeconds){
  etaSummary=`${formatDuration(totalSeconds/60)}–${formatDuration(totalSecondsMaximum/60)} H3 còn lại`;
 }else if(totalSeconds){etaSummary=`${formatDuration(totalSeconds/60)} H3 còn lại`;}
 return {
  phase,
  currentStep:current?.key??state?.current??null,
  modelLane:activeModelLane(current),
  progress:{pct:progress,label:progressLabel(state,provider,current),source:provider?.pct==null?'realtime-task':'provider',taskPct:provider?.pct??null,live:Boolean(provider)},
  tasks:{
   completed:completedTasks,
   total:totalTasks,
   currentIndex:activeTask?.active?completedTasks+1:completedTasks,
   currentStep:current?.key??null,
   estimated:!exact,
   attempts:exact?.attempts??undefined
  },
  eta:{
   taskSeconds:provider?.remainingSeconds??null,
   taskElapsedSeconds:provider
    ?elapsedBetween(timing.taskStartedAt,undefined)??provider.elapsedSeconds??null
    :null,
   jobElapsedSeconds:elapsedBetween(timing.startedAt,timing.endedAt),
   totalSeconds,
   totalSecondsMaximum,
   partial:partial||!estimate,
   live:Boolean(provider),
   summary:etaSummary
  },
  provider,
  observedAt,
  updatedAt:observedAt
 };
}

export function directPhospheneCancelAllowed(state:any,status:any){
 const active=activeProductionStep(state);
 return Boolean(
  active&&
  !active.row?.jobId&&
  ['submitting','uploading','running','reviewing'].includes(active.row?.status??'')&&
  status?.current===null&&
  status?.gpu?.busy===true&&
  status?.gpu?.outside_queue===true
 );
}
