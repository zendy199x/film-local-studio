import type {Blueprint} from './contracts.ts';
import {resolveH3Speed, type H3SpeedLane} from './advanced.ts';
import {qualityPolicy} from './take-selection.ts';
import {nativeSequencePlan} from './sequence.ts';

export type ProductionEstimate={
 schemaVersion:1;
 source:'phosphene-status';
 h3VideoMinutes:number;
 h3VideoMinutesMaximum:number;
 h3VideoJobs:number;
 h3VideoJobsMaximum:number;
 coveredH3Shots:string[];
 uncoveredShots:{id:string;engine:string;reason:string}[];
 speed:'auto'|'best'|'flex'|'tristep'|'turbo'|'mixed';
 output:'range'|'estimate';
 note:string;
};

function selectTier(status:any,quality:Blueprint['quality'],seconds:number){
 const tiers=Array.isArray(status?.h3?.tiers)?status.h3.tiers:[];
 const available=tiers.filter((tier:any)=>
  tier?.available===true&&
  tier?.quality===quality&&
  Number(tier?.seconds)===seconds&&
  Number.isFinite(Number(tier?.eta_min))
 );
 return [...available].sort((left:any,right:any)=>{
  if(Boolean(left.dense)!==Boolean(right.dense)){return left.dense?1:-1;}
  return Number(left.eta_min)-Number(right.eta_min);
 })[0];
}

function laneMinutes(tier:any,lane:H3SpeedLane,v13:boolean,mode:'i2v'|'a2v'='i2v'){
 if(lane==='tristep'){
  return Number(mode==='i2v'?tier?.tristep_min_i2v??tier?.tristep_min:tier?.tristep_min);
 }
 if(lane==='flex'){return Number(tier?.flex_min);}
 if(lane==='turbo'){return Number(tier?.turbo_min);}
 if(v13&&Number.isFinite(Number(tier?.v13_min))){return Number(tier.v13_min);}
 return Number(tier?.eta_min);
}

function attemptMinutes(shot:Blueprint['shots'][number],tier:any,status:any,attempt:number){
 const resolved=resolveH3Speed(shot,status,attempt);
 const minutes=laneMinutes(tier,resolved.lane,resolved.h3_v13==='1',shot.dialogue?'a2v':'i2v');
 if(!Number.isFinite(minutes)||minutes<=0){
  return Number(tier?.eta_min);
 }
 return minutes;
}

export function formatDuration(minutes:number){
 const rounded=Math.max(1,Math.ceil(minutes));
 const hours=Math.floor(rounded/60);
 const remaining=rounded%60;
 if(!hours){return `${remaining} phút`;}
 if(remaining){return `${hours} giờ ${remaining} phút`;}
 return `${hours} giờ`;
}

export function estimateProduction(b:Blueprint,status:any):ProductionEstimate|null{
 const policy=qualityPolicy(b,false);
 let minutes=0;
 let minutesMaximum=0;
 let jobs=0;
 let jobsMaximum=0;
 const coveredH3Shots:string[]=[];
 const uncoveredShots:ProductionEstimate['uncoveredShots']=[];
 const groupedShots=new Set(nativeSequencePlan(b).flatMap(group=>group.shots));
 for(const shot of b.shots){
  if(groupedShots.has(shot.id)){
   uncoveredShots.push({id:shot.id,engine:shot.engine,reason:'Native grouped One Shot ETA is provider-task-local and is not safely converted into per-shot H3 minutes'});
   continue;
  }
  if(shot.engine!=='h3'){
   uncoveredShots.push({id:shot.id,engine:shot.engine,reason:'Phosphene status does not publish LTX ETA for this shot'});
   continue;
  }
  const tier=selectTier(status,b.quality,shot.seconds);
  if(!tier){
   uncoveredShots.push({id:shot.id,engine:shot.engine,reason:`No live ${b.quality} ${shot.seconds}s tier ETA is advertised`});
   continue;
  }
  coveredH3Shots.push(shot.id);
  jobs++;
  jobsMaximum+=policy.target;
  minutes+=attemptMinutes(shot,tier,status,1);
  for(let attempt=1;attempt<=policy.target;attempt++){
   minutesMaximum+=attemptMinutes(shot,tier,status,attempt);
  }
 }
 if(!coveredH3Shots.length){return null;}
 const configured=[...new Set(coveredH3Shots.map(id=>resolveH3Speed(b.shots.find(shot=>shot.id===id)!,status,1).lane))];
 const complete=uncoveredShots.length===0&&policy.target===1;
 return {
  schemaVersion:1,
  source:'phosphene-status',
  h3VideoMinutes:Math.round(minutes*100)/100,
  h3VideoMinutesMaximum:Math.round(minutesMaximum*100)/100,
  h3VideoJobs:jobs,
  h3VideoJobsMaximum:jobsMaximum,
  coveredH3Shots,
  uncoveredShots,
  speed:configured.length===1?configured[0]:'mixed',
  output:complete?'estimate':'range',
  note:complete
   ?'H3 video estimate uses the capability-advertised Phosphene lane for one accepted take. Image generation, LTX, V2A, vision QA, upscaling, mastering and retries are additional.'
   : 'H3 video estimate range: the fast path uses the adaptive High Fast take or Best fallback; the maximum uses the full configured take budget and escalates failed Fast takes to Best/v1.3. Non-H3 jobs, image generation, V2A, vision QA, upscaling, mastering and retries are additional.'
 };
}

function remainingH3TakeCounts(b:Blueprint,state:any,shot:Blueprint['shots'][number]){
 const target=qualityPolicy(b,false).target;
 const completed=Array.from({length:target},(_,index)=>state?.steps?.[`video-${shot.id}-take${index+1}`]?.status==='done').filter(Boolean).length;
 const maximum=Math.max(0,target-completed);
 return {minimum:maximum>0?1:0,maximum};
}

function activeProviderRow(state:any,status:any,shotId:string){
 const activeIds=new Set(
  Object.values(state?.steps??{})
   .filter((row:any)=>['submitting','queued','running','uploading'].includes(row?.status))
   .map((row:any)=>row?.jobId)
   .filter(Boolean)
 );
 return [status?.current,...(status?.queue??[]),...(status?.history??[])]
  .filter(Boolean)
  .find((row:any)=>activeIds.has(row.id)&&['queued','running','processing','starting'].includes(row.status)&&String(row.params?.label||'').includes(`-${shotId}-take`));
}

function remainingShotEstimate(b:Blueprint,status:any,state:any,shot:Blueprint['shots'][number]){
 if(state?.steps?.['approved-'+shot.id]?.status==='done'){return null;}
 if(shot.engine!=='h3'){
  return {minutes:0,minutesMaximum:0,jobs:0,jobsMaximum:0,covered:null,uncovered:{id:shot.id,engine:shot.engine,reason:'Phosphene status does not publish a remaining LTX ETA for this shot'}};
 }
 const tier=selectTier(status,b.quality,shot.seconds);
 if(!tier){
  return {minutes:0,minutesMaximum:0,jobs:0,jobsMaximum:0,covered:null,uncovered:{id:shot.id,engine:shot.engine,reason:`No live ${b.quality} ${shot.seconds}s tier ETA is advertised`}};
 }
 const counts=remainingH3TakeCounts(b,state,shot);
 let minutes=0,minutesMaximum=0;
 let futureJobs=counts.minimum,futureJobsMaximum=counts.maximum;
 const completed=Array.from({length:qualityPolicy(b,false).target},(_,index)=>state?.steps?.[`video-${shot.id}-take${index+1}`]?.status==='done').filter(Boolean).length;
 const active=activeProviderRow(state,status,shot.id);
 if(active?.progress?.remaining_sec!==undefined){
  minutes=Math.max(0,Number(active.progress.remaining_sec))/60;
  minutesMaximum=minutes;
  futureJobs=Math.max(0,futureJobs-1);
  futureJobsMaximum=Math.max(0,futureJobsMaximum-1);
 }
 for(let offset=0;offset<futureJobs;offset++){
  minutes+=attemptMinutes(shot,tier,status,completed+1+offset);
 }
 for(let offset=0;offset<futureJobsMaximum;offset++){
  minutesMaximum+=attemptMinutes(shot,tier,status,completed+1+offset);
 }
 return {minutes,minutesMaximum,jobs:counts.minimum,jobsMaximum:counts.maximum,covered:counts.maximum>0||active?shot.id:null,uncovered:null};
}

export function estimateRemainingProduction(b:Blueprint,status:any,state:any):ProductionEstimate|null{
 if(state?.status==='done'){return null;}
 let minutes=0;
 let minutesMaximum=0;
 let jobs=0;
 let jobsMaximum=0;
 const coveredH3Shots:string[]=[];
 const uncoveredShots:ProductionEstimate['uncoveredShots']=[];
 const groupedShots=new Set(nativeSequencePlan(b).flatMap(group=>group.shots));
 for(const shot of b.shots){
  if(groupedShots.has(shot.id)){
   uncoveredShots.push({id:shot.id,engine:shot.engine,reason:'Native grouped One Shot ETA is taken from the live provider task when available'});
   continue;
  }
  const remaining=remainingShotEstimate(b,status,state,shot);
  if(!remaining){continue;}
  minutes+=remaining.minutes;
  minutesMaximum+=remaining.minutesMaximum;
  jobs+=remaining.jobs;
  jobsMaximum+=remaining.jobsMaximum;
  if(remaining.covered){coveredH3Shots.push(remaining.covered);}
  if(remaining.uncovered){uncoveredShots.push(remaining.uncovered);}
 }
 if(!coveredH3Shots.length){return null;}
 const complete=uncoveredShots.length===0&&minutesMaximum===minutes;
 const configured=[...new Set(coveredH3Shots.map(id=>resolveH3Speed(b.shots.find(shot=>shot.id===id)!,status,1).lane))];
 return {
  schemaVersion:1,
  source:'phosphene-status',
  h3VideoMinutes:Math.round(minutes*100)/100,
  h3VideoMinutesMaximum:Math.round(minutesMaximum*100)/100,
  h3VideoJobs:jobs,
  h3VideoJobsMaximum:jobsMaximum,
  coveredH3Shots,
  uncoveredShots,
  speed:configured.length===1?configured[0]:'mixed',
  output:complete?'estimate':'range',
  note:complete
   ?'Remaining H3 video estimate uses the currently resolved adaptive lane. It excludes image generation, V2A, Vision QA, local processing, mastering and retries.'
   : 'Remaining H3 video range: fast path uses one excellent take per unfinished shot; maximum escalates failed Fast attempts to Best/v1.3 for the remaining configured budget. Uncovered engines and audio/QA/processing work are additional.'
 };
}
