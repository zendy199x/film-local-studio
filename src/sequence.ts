import type {Blueprint,Shot} from './contracts.ts';
import {selectedReferences} from './reference-manifest.ts';
export type NativeSequenceKind='ltx-multishot'|'oneshot';
export type NativeSequenceGroup={id:string;kind:NativeSequenceKind;engine:'h3'|'ltx';quality:Blueprint['quality'];location:string;start:number;end:number;seconds:number;shots:string[]};
export type OptimizedNativeSequenceGroup=NativeSequenceGroup&{
 requestedEngine?:'h3'|'ltx';
 routeReason?:string;
};
/** Planning groups, not a claim of native multi-shot inference. */
export function sequencePlan(b:Pick<Blueprint,'shots'>){
 const groups:{id:string;location:string;start:number;end:number;shots:string[]}[]=[];let cursor=0;
 for(const shot of b.shots){
  let group=groups.at(-1);
  if(group?.location!==shot.location){
   group={id:`seq-${groups.length+1}`,location:shot.location,start:cursor,end:cursor,shots:[]};
   groups.push(group);
  }
  group.shots.push(shot.id);
  cursor+=shot.seconds;
  group.end=cursor;
 }
 return groups;
}
function compatible(a:Shot,b:Shot,blueprint:Blueprint){
 const noUnsupported=(s:Shot)=>selectedReferences(blueprint,s).every(r=>r.kind==='image'&&!['first_frame','end_frame','depth','pose','canny','segmentation','motion'].includes(r.role));
 const nativeSound=(s:Shot)=>(s.soundMode??'native')==='native';
 return a.engine===b.engine&&a.location===b.location&&JSON.stringify(a.cast)===JSON.stringify(b.cast)&&JSON.stringify(a.direction?.wardrobeIds)===JSON.stringify(b.direction?.wardrobeIds)&&!a.direction?.matchPrevious&&!b.direction?.matchPrevious&&!a.dialogue&&!b.dialogue&&nativeSound(a)&&nativeSound(b)&&!a.endKeyframe&&!b.endKeyframe&&noUnsupported(a)&&noUnsupported(b);
}
export function sequencePolicy(b:Blueprint){
 if(process.env.STUDIO_NATIVE_SEQUENCE==='0'){return 'per-shot' as const;}
 if(process.env.STUDIO_NATIVE_SEQUENCE==='native'){return 'native' as const;}
 return b.sequence?.mode??'auto';
}
const oneShotDurations=new Set([30,45,60,90,120]);
const ltxDurations=new Set([3,5,10]);
type SequenceCandidate={shots:Shot[];kind:NativeSequenceKind};
function compatibleGroup(b:Blueprint,index:number,count:number){
    const candidate=b.shots.slice(index,index+count);
    return candidate.length===count&&candidate.every((shot,i)=>i===0||compatible(candidate[0],shot,b))?candidate:null;
}
function findOneShotGroup(b:Blueprint,index:number):SequenceCandidate|null{
    for(let count=Math.min(100,b.shots.length-index);count>=2;count--){
        const candidate=compatibleGroup(b,index,count);
        if(candidate&&oneShotDurations.has(candidate.reduce((total,shot)=>total+shot.seconds,0))){
            return {shots:candidate,kind:'oneshot'};
        }
    }
    return null;
}
function findLtxGroup(b:Blueprint,index:number,allowH3=false):SequenceCandidate|null{
    const maxShots=b.sequence?.maxShots??4;
    for(let count=Math.min(maxShots,b.shots.length-index);count>=2;count--){
        const candidate=compatibleGroup(b,index,count);
        if(!candidate||candidate.some(shot=>shot.engine!=='ltx')&&!allowH3){continue;}
        if(ltxDurations.has(candidate.reduce((total,shot)=>total+shot.seconds,0))){
            return {shots:candidate,kind:'ltx-multishot'};
        }
    }
    return null;
}
function groupAt(b:Blueprint,index:number,allowH3=false){
    return findOneShotGroup(b,index)??findLtxGroup(b,index,allowH3);
}
const complexMotionPattern=/\b(run|jump|leap|chase|fight|punch|kick|crash|explosion|rapid|fast|spin|dance|swim|drive|crowd|stunt)\b/i;
function ltxFastGroupEligible(b:Blueprint,group:NativeSequenceGroup,options:any){
 if(group.shots.length<2||b.mediaRoute&&b.mediaRoute!=='auto'){return false;}
 const ltx=options?.engines?.ltx;
 const qualities=Array.isArray(ltx?.qualities)?ltx.qualities:[];
 if(ltx?.available!==true||!qualities.some((quality:any)=>quality===group.quality||quality?.key===group.quality)){return false;}
 return group.shots.every(id=>{
  const shot=b.shots.find(item=>item.id===id);
  if(!shot||shot.dialogue||shot.endKeyframe||shot.cast.length>2){return false;}
  const direction=[shot.action,shot.camera,shot.framing].join(' ');
  return !complexMotionPattern.test(direction)&&shot.motionExpected!==true&&shot.cinematic?.transition!=='continuous';
 });
}
export function ltxOneShotFastEligible(b:Blueprint,group:NativeSequenceGroup,options:any){
 if(group.kind!=='oneshot'||group.engine!=='h3'||group.seconds<30){return false;}
 return ltxFastGroupEligible(b,group,options);
}
export function ltxMultiShotFastEligible(b:Blueprint,group:NativeSequenceGroup,options:any){
 return group.kind==='ltx-multishot'&&group.engine==='h3'&&ltxDurations.has(group.seconds)
  &&ltxFastGroupEligible(b,group,options);
}
export function optimizeNativeSequencePlan(b:Blueprint,groups:NativeSequenceGroup[],options:any,mode=sequencePolicy(b)):OptimizedNativeSequenceGroup[]{
 if(mode!=='auto'||b.mediaRoute&&b.mediaRoute!=='auto'){return groups;}
 return groups.map(group=>{
  if(ltxMultiShotFastEligible(b,group,options)){
   return {
    ...group,
    requestedEngine:group.engine,
    engine:'ltx' as const,
    routeReason:'Phosphene LTX native multi-shot is faster for a stable 3/5/10-second group; split-shot strict QA falls back to H3 on failure.'
   };
  }
  if(!ltxOneShotFastEligible(b,group,options)){return group;}
  return {
   ...group,
   requestedEngine:group.engine,
   engine:'ltx' as const,
   routeReason:'Phosphene LTX One Shot High is faster for a stable compatible group; split-shot strict QA falls back to H3 on failure.'
  };
 });
}
/** Compiles deterministic contiguous candidates. Runtime capability checks can downgrade auto groups. */
export function nativeSequencePlan(b:Blueprint):NativeSequenceGroup[]{
 const mode=sequencePolicy(b);if(mode==='per-shot'){return [];}
 const rows:NativeSequenceGroup[]=[];
 let cursor=0,index=0;
 while(index<b.shots.length){
  const candidate=groupAt(b,index,mode==='auto');
  if(!candidate){
   cursor+=b.shots[index].seconds;
   index++;
   continue;
  }
  const seconds=candidate.shots.reduce((total,shot)=>total+shot.seconds,0);
  rows.push({id:`native-${rows.length+1}`,kind:candidate.kind,engine:candidate.shots[0].engine,quality:b.quality,location:candidate.shots[0].location,start:cursor,end:cursor+seconds,seconds,shots:candidate.shots.map(shot=>shot.id)});
  cursor+=seconds;
  index+=candidate.shots.length;
 }
 return rows;
}
function beatLine(start:number,end:number,index:number,shot:Shot){
    const timed=shot.cinematic?.beats.map(beat=>`${start+beat.at}s ${beat.action}`).join('; ')??'';
    return `Shot ${index+1}, ${start}-${end}s: ${shot.framing}; camera ${shot.camera}; ${shot.action}. Lighting: ${shot.lighting}. Sound: ${shot.sound}. ${timed} End on: ${shot.direction?.endFrame??'natural reaction'}.`;
}
export function nativeSequencePrompt(b:Blueprint,g:NativeSequenceGroup){
 const shots=g.shots.map(id=>b.shots.find(shot=>shot.id===id)!);
 const cuts=shots.map((shot,index)=>{
    const start=shots.slice(0,index).reduce((total,item)=>total+item.seconds,0);
    return beatLine(start,start+shot.seconds,index,shot);
 });
 const modeText=g.kind==='ltx-multishot'
    ? 'Create one coherent native multi-shot take with exactly the following motivated cuts.'
    : 'Create one coherent cinematic One Shot with the following timestamped story beats.';
 return `${b.style}. ${modeText} Preserve cast identity, wardrobe, location geography, lighting logic and prop state. ${cuts.join(' ')} No dialogue, subtitles, logos, captions, watermarks or invented music.`;
}
function latestBeat(shot:Shot,at:number){
    if(!shot.cinematic){return undefined;}
    return [...shot.cinematic.beats].reverse().find(beat=>beat.at<=at+0.001);
}
export function nativeSequenceBeats(b:Blueprint,g:NativeSequenceGroup){
 const shots=g.shots.map(id=>b.shots.find(s=>s.id===id)!);
 const starts:number[]=[];let at=0;for(const s of shots){starts.push(at);at+=s.seconds;}
 return Array.from({length:Math.round(g.seconds/5)},(_,index)=>{
  const point=index*5;
  let i=0;
  for(let n=starts.length-1;n>=0;n--){
   if(starts[n]<=point){i=n;break;}
  }
  const s=shots[Math.max(0,i)];
  const local=Math.max(0,point-starts[Math.max(0,i)]);
  const beat=latestBeat(s,local);
  return `${s.id}: ${beat?.action??s.action}; ${s.camera}; continue for the planned ${s.seconds}s shot.`;
 });
}
export function sequenceCoverage(b:Blueprint,groups:NativeSequenceGroup[]){
 const native=new Set(groups.flatMap(x=>x.shots));
 return b.shots.map(s=>({shot:s.id,mode:native.has(s.id)?'native-group':'per-shot',seconds:s.seconds}));
}
export function boundaryEnabled(mock:boolean,vision:boolean,hasPrevious:boolean){return !mock&&vision&&hasPrevious&&process.env.STUDIO_CROSS_SHOT_QA!=='0';}
export function boundaryRepair(reason:string){return 'Correct the current shot while preserving its intended cut, action and canonical identity. Adjacent-shot continuity defect: '+reason;}
export function continuationPrompt(s:Shot){
 if(!s.direction?.matchPrevious){return '';}
 if(s.cinematic?.transition==='match-action'){return 'Start on the approved preceding action after the intended camera cut; preserve screen direction, pose, momentum and prop contact. No additional internal cut or reset. ';}
 return 'Continue the approved preceding action with consistent screen direction, pose, momentum and prop contact. No invented cut or reset. ';
}
