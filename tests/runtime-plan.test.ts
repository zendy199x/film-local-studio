import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {validate} from '../src/contracts.ts';
import {buildRuntimePlan,runtimePlanSummary,runtimeTaskId,updateRuntimeTask} from '../src/runtime-plan.ts';
import {jobRuntime} from '../src/job-runtime.ts';

const sample=()=>validate(JSON.parse(readFileSync(new URL('../examples/studio-demo.json',import.meta.url),'utf8')));

test('runtime plan is immutable and counts logical tasks separately from attempts',()=>{
 const blueprint=sample();
 const plan=buildRuntimePlan(blueprint,[],true);
 const first=plan.tasks[0];
 const count=plan.tasks.length;
 assert.equal(plan.exact,true);
 assert.equal(new Set(plan.tasks.map(item=>item.id)).size,count);
 assert.equal(updateRuntimeTask(plan,first.id,'running',1),true);
 assert.equal(updateRuntimeTask(plan,first.id,'done'),true);
 const summary=runtimePlanSummary(plan);
 assert.equal(summary?.completed,1);
 assert.equal(summary?.total,count);
 assert.equal(summary?.attempts,1);
 assert.equal(plan.tasks.length,count);
});

test('job runtime exposes exact persisted task progress instead of an estimate',()=>{
 const blueprint=sample();
 const plan=buildRuntimePlan(blueprint,[],true);
 updateRuntimeTask(plan,plan.tasks[0].id,'done');
 updateRuntimeTask(plan,plan.tasks[1].id,'running',2);
 const runtime=jobRuntime(blueprint,{
  status:'running',
  phase:'prepare',
  runtimePlan:plan,
  steps:{}
 },{current:null,queue:[],history:[]});
 assert.equal(runtime.tasks.estimated,false);
 assert.equal(runtime.tasks.total,plan.tasks.length);
 assert.equal(runtime.tasks.completed,1);
 assert.equal(runtime.tasks.currentIndex,2);
 assert.equal(runtime.tasks.attempts,2);
 assert.match(runtimeTaskId.shot(blueprint.shots[0].id),/^shots:approve:/);
});

test('job runtime exposes the real active image model lane',()=>{
 const blueprint=sample();
 const runtime=jobRuntime(blueprint,{
  status:'running',
  phase:'prepare',
  current:'location-one-take1',
  runtime:{key:'location-one-take1',provider:'phosphene',phase:'Generating image'},
  steps:{
   'location-one-take1':{
    status:'submitting',
    engine:'h3-image-lowmem',
    direct:true
   }
  }
 },{current:null,queue:[],history:[]});
 assert.equal(runtime.modelLane,'MiniMax-H3-Image low-memory');
});
