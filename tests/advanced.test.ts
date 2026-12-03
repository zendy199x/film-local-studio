import {test} from 'node:test';import assert from 'node:assert/strict';import {readFileSync,mkdtempSync,rmSync} from 'node:fs';import {join} from 'node:path';import {tmpdir} from 'node:os';
import {provider,applyProvider,allowLive,allowOllama,h3Speed,resolveH3Speed,triggerFor,trainedAdapter,validatePhonemes,uploadTraining,motionMethod} from '../src/advanced.ts';
import {validate} from '../src/contracts.ts';import {modelRequirements} from '../src/preflight.ts';import {ff,pictureReview} from '../src/media.ts';import type {Phosphene} from '../src/phosphene.ts';
const sample=()=>JSON.parse(readFileSync(new URL('../examples/studio-demo.json',import.meta.url),'utf8'));
function env(k:string,v:string,fn:()=>void){const old=process.env[k];try{process.env[k]=v;fn();}finally{if(old===undefined)delete process.env[k];else process.env[k]=old;}}
test('provider modes explicitly gate unavailable generation or local planning',()=>{env('STUDIO_PROVIDER','ollama',()=>{assert.equal(provider(),'ollama');assert.throws(allowLive,/planning/);allowOllama();});env('STUDIO_PROVIDER','phosphene',()=>{assert.equal(applyProvider(validate(sample())).review?.mode,'technical');assert.throws(allowOllama,/paste/);allowLive();});env('STUDIO_PROVIDER','invalid',()=>assert.throws(provider));});
test('motion methods validated',()=>{env('STUDIO_INTERPOLATION','optical',()=>assert.equal(motionMethod(),'optical'));env('STUDIO_INTERPOLATION','fake',()=>assert.throws(motionMethod));});
test('H3 speed refuses draft for dialogue',()=>{const b=validate(sample());env('STUDIO_H3_SPEED','flex',()=>{assert.throws(()=>h3Speed(b.shots.find(s=>s.dialogue)!));});});
test('keyframe option validated and capability detected',()=>{const b=sample();const s=b.shots[0];s.engine='h3';s.seconds=3;s.endKeyframe=true;delete s.dialogue;validate(b);assert.equal(modelRequirements(b,{},{}).find(r=>r.name==='H3 Keyframes')?.state,'missing');assert.equal(modelRequirements(b,{},{h3:{keyframes:true}}).find(r=>r.name==='H3 Keyframes')?.state,'ready');s.seconds=2;assert.throws(()=>validate(b),/endKeyframe/);});
test('LoRA token deterministic letters only and weak adapter rejected',()=>{const t=triggerFor('p','a');assert.match(t,/^[a-z]+trn$/);assert.equal(t,triggerFor('p','a'));assert.notEqual(t,triggerFor('p','b'));assert.throws(()=>trainedAdapter({characters:[{id:t,face_lora_path:'/local/test',adapter_verdict:'weak'}]},t));assert.equal(trainedAdapter({characters:[{id:t,face_lora_path:'/local/test',adapter_verdict:'ok'}]},t).path,'/local/test');});
test('phoneme gate rejects timing error, low confidence and invalid report',()=>{env('STUDIO_MAX_VISEME_ERROR_MS','120',()=>{const x={schemaVersion:1,method:'phoneme-viseme',pass:true,phones:[{phone:'a',start:.2,end:.4,visemeStart:.22,confidence:.9}]};assert.equal(validatePhonemes(x,1).pass,true);x.phones[0].visemeStart=.5;assert.equal(validatePhonemes(x,1).pass,false);x.phones[0].visemeStart=.21;x.phones[0].confidence=.5;assert.equal(validatePhonemes(x,1).pass,false);assert.throws(()=>validatePhonemes({...x,phones:[]},1));});});
test('dataset count guard before network',async()=>{await assert.rejects(uploadTraining({} as Phosphene,[],()=>{}),/15–500/);});
test('freeze QA rejects static video only for explicit moving shot',()=>{const dir=mkdtempSync(join(tmpdir(),'film-motion-'));try{const path=join(dir,'f.mp4');ff(['-f','lavfi','-i','color=c=red:s=160x96:r=24','-t','2','-c:v','libx264',path]);assert.equal(pictureReview(path,2,false).pass,true);assert.equal(pictureReview(path,2,true).pass,false);}finally{rmSync(dir,{recursive:true,force:true});}});
test('H3 Best explicitly disables accelerated sampler options',()=>{const b=validate(sample());const s={...b.shots[0],h3Speed:'best' as const};const flags=h3Speed(s);assert.equal(flags.h3_flex,'0');assert.equal(flags.h3_tristep,'0');assert.equal(flags.h3_turbo,'0');assert.equal(flags.h3_v13,'0');});
test('H3 Best uses installed 1.3 adapter only when explicitly advertised',()=>{const b=validate(sample());const s={...b.shots[0],h3Speed:'best' as const};const old=process.env.STUDIO_H3_TURBO_V13;process.env.STUDIO_H3_TURBO_V13='auto';try{assert.equal(h3Speed(s,{h3:{v13:{available:true}}}).h3_v13,'1');assert.equal(h3Speed(s,{h3:{v13:{available:false}}}).h3_v13,'0');}finally{if(old===undefined)delete process.env.STUDIO_H3_TURBO_V13;else process.env.STUDIO_H3_TURBO_V13=old;}});
test('adaptive H3 uses Fast once then escalates failed takes to Best v1.3',()=>{
 const b=validate(sample());
 const shot={...b.shots.find(s=>!s.dialogue)!};
 const oldSpeed=process.env.STUDIO_H3_SPEED,oldV13=process.env.STUDIO_H3_TURBO_V13;
 process.env.STUDIO_H3_SPEED='auto';
 process.env.STUDIO_H3_TURBO_V13='auto';
 try{
  const status={h3:{tristep:{available:true,supported:true},v13:{available:true}}};
  assert.equal(resolveH3Speed(shot,status,1).lane,'tristep');
  const first=h3Speed(shot,status,1);
  assert.equal(first.h3_tristep,'1');
  assert.equal(first.h3_v13,'0');
  const fallback=resolveH3Speed(shot,status,2);
  assert.equal(fallback.lane,'best');
  assert.equal(fallback.h3_v13,'1');
 }finally{
  if(oldSpeed===undefined)delete process.env.STUDIO_H3_SPEED;else process.env.STUDIO_H3_SPEED=oldSpeed;
  if(oldV13===undefined)delete process.env.STUDIO_H3_TURBO_V13;else process.env.STUDIO_H3_TURBO_V13=oldV13;
 }
});
