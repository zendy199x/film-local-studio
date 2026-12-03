import {createHash} from 'node:crypto';
import type {Blueprint} from './contracts.ts';
import type {OptimizedNativeSequenceGroup} from './sequence.ts';
import {filmReviewWindows,usedWardrobes} from './studio-supervisor.ts';
import {supplementalViewsForCharacter} from './visual-memory.ts';
import {trainingEnabled} from './advanced.ts';
import {styleReferencePolicy} from './style-references.ts';

export type RuntimePhase='prepare'|'voice'|'shots'|'master'|'filmReview'|'export';
export type RuntimeTaskStatus='pending'|'running'|'done'|'blocked'|'skipped';
export type RuntimeTask={
 id:string;
 phase:RuntimePhase;
 label:string;
 status:RuntimeTaskStatus;
 attempts:number;
 maximumAttempts?:number;
 startedAt?:string;
 updatedAt?:string;
 completedAt?:string;
};
export type RuntimePlan={
 schemaVersion:1;
 projectId:string;
 exact:true;
 createdAt:string;
 fingerprint:string;
 tasks:RuntimeTask[];
};

export const runtimeTaskId={
 asset:(key:string)=>`prepare:${key}`,
 train:(character:string)=>`prepare:train:${character}`,
 voice:(shot:string)=>`voice:${shot}`,
 group:(group:string)=>`shots:native:${group}`,
 shot:(shot:string)=>`shots:approve:${shot}`,
 sound:(shot:string)=>`shots:sound:${shot}`,
 master:(key:string)=>`master:${key}`,
 review:(index:number)=>`filmReview:${index}`,
 export:()=>`export:publish`
};

function task(id:string,phase:RuntimePhase,label:string,maximumAttempts?:number):RuntimeTask{
 return {id,phase,label,status:'pending',attempts:0,...(maximumAttempts?{maximumAttempts}:{})};
}

type AddRuntimeTask=(item:RuntimeTask)=>void;
function addCharacterReferenceTasks(b:Blueprint,usedCharacters:Set<string>,mock:boolean,attempts:number,add:AddRuntimeTask){
 for(const character of b.characters.filter(item=>usedCharacters.has(item.id))){
  add(task(runtimeTaskId.asset(`character-${character.id}`),'prepare',`Canonical character reference: ${character.id}`,attempts));
  for(const view of b.continuity?supplementalViewsForCharacter(b,character.id):[]){
   if(view.startsWith('profile-')&&(mock||process.env.STUDIO_CHARACTER_VIEWS==='0')){continue;}
   add(task(runtimeTaskId.asset(`${view}-${character.id}`),'prepare',`${view.replace('-',' ')} reference: ${character.id}`,attempts));
  }
 }
}

function addWorldReferenceTasks(b:Blueprint,usedLocations:Set<string>,usedProps:Set<string>,attempts:number,add:AddRuntimeTask){
 for(const outfit of usedWardrobes(b)){
  add(task(runtimeTaskId.asset(outfit.key),'prepare',`Wardrobe ${outfit.wardrobe}: ${outfit.character}`,attempts));
 }
 for(const id of usedProps){
  add(task(runtimeTaskId.asset(`prop-${id}`),'prepare',`Prop reference: ${id}`,attempts));
 }
 for(const location of b.locations.filter(item=>usedLocations.has(item.id))){
  add(task(runtimeTaskId.asset(`location-${location.id}`),'prepare',`Location reference: ${location.id}`,attempts));
 }
}

function explicitShotReference(b:Blueprint,shot:Blueprint['shots'][number],role:'first_frame'|'end_frame'){
 const selected=new Set(shot.referenceIds??[]);
 return (b.references??[]).some(reference=>selected.has(reference.id)&&reference.role===role);
}

function addShotPreparationTasks(b:Blueprint,attempts:number,add:AddRuntimeTask){
 for(const shot of b.shots){
  const explicitFirst=explicitShotReference(b,shot,'first_frame');
  add(task(runtimeTaskId.asset(`${explicitFirst?'first':'still'}-${shot.id}`),'prepare',`Start composition: ${shot.id}`,attempts));
  if(shot.endKeyframe){
   const explicitEnd=explicitShotReference(b,shot,'end_frame');
   add(task(runtimeTaskId.asset(`${explicitEnd?'end-reference':'end'}-${shot.id}`),'prepare',`End composition: ${shot.id}`,attempts));
  }
  if(shot.dialogue){add(task(runtimeTaskId.voice(shot.id),'voice',`Expressive speech: ${shot.id}`,attempts));}
 }
}

function trainableCharacter(b:Blueprint,character:string){
 return b.shots.some(shot=>
  shot.engine==='ltx'&&!shot.dialogue&&shot.cast.length===1&&shot.cast[0]===character
 );
}

function addTrainingTasks(b:Blueprint,usedCharacters:Set<string>,add:AddRuntimeTask){
 if(trainingEnabled()){
  for(const character of b.characters.filter(item=>usedCharacters.has(item.id))){
   if(!trainableCharacter(b,character.id)){continue;}
   for(let index=0;index<15;index++){
    add(task(runtimeTaskId.asset(`dataset-${character.id}-${index}`),'prepare',`Character training view ${index+1}/15: ${character.id}`,1));
   }
   add(task(runtimeTaskId.train(character.id),'prepare',`Train character adapter: ${character.id}`,1));
  }
 }
}

function addRenderTasks(b:Blueprint,groups:OptimizedNativeSequenceGroup[],attempts:number,add:AddRuntimeTask){
 for(const group of groups){
  add(task(runtimeTaskId.group(group.id),'shots',`Native ${group.kind} render: ${group.shots.join(', ')}`,1));
 }
 for(const shot of b.shots){
  add(task(runtimeTaskId.shot(shot.id),'shots',`Render and approve shot: ${shot.id}`,attempts));
  if(shot.soundMode==='regenerate'){
   add(task(runtimeTaskId.sound(shot.id),'shots',`Generate synchronized scene sound: ${shot.id}`,attempts));
  }
 }
}

function addMasterTasks(b:Blueprint,mock:boolean,add:AddRuntimeTask){
 if(b.music.mode==='yue2'){add(task(runtimeTaskId.master('music'),'master','Generate full-film YuE2 soundtrack',1));}
 add(task(runtimeTaskId.master('assemble'),'master','Assemble picture and audio timeline',1));
 add(task(runtimeTaskId.master('mix'),'master','Dialogue-forward mix and loudness master',1));
 add(task(runtimeTaskId.master('decode'),'master','Decode and verify every final frame',1));
 add(task(runtimeTaskId.master('final-audio'),'master','Verify per-shot final audio coverage',1));
 if(!mock&&b.review?.mode==='vision'&&process.env.STUDIO_FILM_QA!=='0'){
  filmReviewWindows(b).forEach((window,index)=>add(task(runtimeTaskId.review(index),'filmReview',`Full-film continuity review: ${window.map(shot=>shot.id).join(', ')}`,1)));
 }
 add(task(runtimeTaskId.export(),'export','Publish master, report and provenance',1));
}

export function buildRuntimePlan(b:Blueprint,groups:OptimizedNativeSequenceGroup[],mock=false):RuntimePlan{
 const tasks:RuntimeTask[]=[];
 const taskIds=new Set<string>();
 const add:AddRuntimeTask=item=>{
  if(taskIds.has(item.id)){return;}
  taskIds.add(item.id);
  tasks.push(item);
 };
 const attempts=Math.max(1,b.review?.attempts??1);
 const usedCharacters=new Set(b.shots.flatMap(shot=>shot.cast));
 const usedLocations=new Set(b.shots.map(shot=>shot.location));
 const usedProps=new Set(b.shots.flatMap(shot=>[
  ...Object.keys(shot.direction?.propBefore??{}),
  ...Object.keys(shot.direction?.propAfter??{})
 ]));

 addCharacterReferenceTasks(b,usedCharacters,mock,attempts,add);
 addWorldReferenceTasks(b,usedLocations,usedProps,attempts,add);
 addShotPreparationTasks(b,attempts,add);
 addTrainingTasks(b,usedCharacters,add);
 addRenderTasks(b,groups,attempts,add);
 addMasterTasks(b,mock,add);

 const fingerprint=createHash('sha256').update(JSON.stringify({
  blueprint:b,
  groups,
  mock,
  filmQa:process.env.STUDIO_FILM_QA||'1',
  train:trainingEnabled(),
  styleReferences:styleReferencePolicy()
 })).digest('hex');
 return {schemaVersion:1,projectId:b.id,exact:true,createdAt:new Date().toISOString(),fingerprint,tasks};
}

export function updateRuntimeTask(plan:RuntimePlan|undefined,id:string,status:RuntimeTaskStatus,attempt?:number){
 const current=plan?.tasks.find(item=>item.id===id);
 if(!current){return false;}
 const now=new Date().toISOString();
 if(status==='running'&&attempt!==undefined){current.attempts=Math.max(current.attempts,attempt);}
 if(status==='running'&&!current.startedAt){current.startedAt=now;}
 current.status=status;
 current.updatedAt=now;
 if(status==='done'||status==='skipped'){current.completedAt=now;}
 if(status==='blocked'){delete current.completedAt;}
 return true;
}

export function runtimePlanSummary(plan:RuntimePlan|undefined,phase?:string,activeFraction?:number){
 const tasks=plan?.tasks??[];
 if(!tasks.length){return null;}
 const scoped=phase?tasks.filter(item=>item.phase===phase):tasks;
 const completed=scoped.filter(item=>item.status==='done'||item.status==='skipped').length;
 const activeRows=scoped.filter(item=>item.status==='running');
 const fraction=activeFraction===undefined?0:Math.max(0,Math.min(1,activeFraction));
 const activeTaskFraction=activeRows.length?fraction:0;
 const progress=scoped.length
  ?(completed+activeTaskFraction)/scoped.length
  :1;
 return {
  completed,
  active:activeRows.length>0,
  activeFraction:activeTaskFraction,
  total:scoped.length,
  attempts:scoped.reduce((sum,item)=>sum+item.attempts,0),
  fraction:Math.max(0,Math.min(1,progress))
 };
}
