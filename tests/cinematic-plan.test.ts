import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {validate,shotPrompts} from '../src/contracts.ts';
import {eventTimeline,validateCinematicPlan,soundDirection} from '../src/cinematic-plan.ts';
import type {CinematicPlan} from '../src/cinematic-plan.ts';
import {buildChatGPTPrompt} from '../src/chatgpt.ts';
import {defaultFilmBrief} from '../src/film-brief.ts';
import {validateDraft} from '../src/draft.ts';
import {nativeEligible,extendPayload,oneShotPayload,continuationPrefix,extractExtension} from '../src/native-sequence.ts';
import {mockVideo,duration} from '../src/media.ts';
const blueprint=()=>validate(JSON.parse(readFileSync('examples/studio-demo.json','utf8')));
const plan:CinematicPlan={transition:'cut',lensMm:50,focus:'eyes',acting:'slow breath',beats:[{at:0,action:'looks down'}],audioEvents:[{at:.5,description:'cloth rustles'}]};
test('cinematic fields validated and included in real media prompts',()=>{const b=blueprint();const s={...b.shots[0],soundMode:'native' as const,cinematic:structuredClone(plan)};validateCinematicPlan(s);assert.match(shotPrompts(b,s).still,/50mm/);assert.match(shotPrompts(b,s).motion,/slow breath/);assert.match(soundDirection(s),/0.5s cloth rustles/);});
test('timed beats reject invalid times and silent sound conflicts',()=>{const s=blueprint().shots[0];assert.throws(()=>validateCinematicPlan({...s,cinematic:{...plan,beats:[{at:s.seconds,action:'late'}]}}),/timing/);assert.throws(()=>validateCinematicPlan({...s,soundMode:'silent',cinematic:plan}),/silence/);assert.throws(()=>validateCinematicPlan({...s,cinematic:{...plan,transition:'continuous'},direction:undefined}),/matchPrevious/);});
test('global audio events are offsets, never asserted verified',()=>{const b=blueprint();b.shots[0].cinematic=plan;b.shots[1].cinematic=plan;const e=eventTimeline(b);assert.equal(e[1].at,b.shots[0].seconds+.5);assert.equal(e[1].verified,false);});
test('new creative controls synchronize into ChatGPT prompt and drafts',()=>{const f={...defaultFilmBrief(),cameraLanguage:'Custom anamorphic',performance:'restrained acting',continuityIntent:''};const p=buildChatGPTPrompt('original idea',{width:2160,height:3840,fps:120},false,f);assert.match(p,/Custom anamorphic/);assert.match(p,/"continuityIntent": ""/);assert.match(p,/2160 × 3840/);assert.match(p,/"cinematic":/);assert.match(p,/Timed|timing/);const d={version:1,savedAt:new Date().toISOString(),fields:{cameraLanguage:'Custom',performance:'',continuityIntent:'a'}};assert.deepEqual(validateDraft(d),d);});
test('One Shot requires advertised mode, exact duration and beats',()=>{const x={prompt:'Original film',seconds:30 as const,engine:'h3' as const,quality:'high',camera:'slow pan',beats:['a','b','c','d','e','f']};const o={seconds:[30],engines:{h3:{available:true,qualities:['high']}}};assert.equal(oneShotPayload(x,o).light_lock,'on');assert.throws(()=>oneShotPayload({...x,beats:['a']},o),/Invalid/);assert.throws(()=>oneShotPayload(x,{}),/not advertised/);});
test('H3 native extend is opt-in and cannot silently replace dialogue',()=>{const b=blueprint(),old=process.env.STUDIO_NATIVE_CONTINUATION,speed=process.env.STUDIO_H3_SPEED;try{process.env.STUDIO_NATIVE_CONTINUATION='1';process.env.STUDIO_H3_SPEED='best';const a={...b.shots[0],id:'a',engine:'h3' as const,dialogue:undefined,h3Speed:'best' as const,soundMode:'native' as const};const c={...a,id:'b',cinematic:{...plan,transition:'continuous' as const}};b.shots=[a,c];b.quality='high';const prev={picture:'x',raw:'y',start:0,end:a.seconds};assert.equal(nativeEligible(b,c,prev),true);assert.equal(nativeEligible(b,{...c,dialogue:{speaker:'a',text:'x',translation:'x',style:'natural',lead:0}},prev),false);assert.equal(extendPayload(c,'/local.mp4','prompt',1,'label').mode,'extend');process.env.STUDIO_NATIVE_CONTINUATION='0';assert.equal(nativeEligible(b,c,prev),false);}finally{if(old===undefined)delete process.env.STUDIO_NATIVE_CONTINUATION;else process.env.STUDIO_NATIVE_CONTINUATION=old;if(speed===undefined)delete process.env.STUDIO_H3_SPEED;else process.env.STUDIO_H3_SPEED=speed;}});
test('native append slicing verifies actual video/audio and rejects ambiguous duration',()=>{const d=mkdtempSync(join(tmpdir(),'native-seq-'));try{const full=join(d,'full.mp4'),prefix=join(d,'prefix.mp4'),tail=join(d,'tail.mp4');mockVideo(full,4);const seconds=continuationPrefix(full,prefix,2);assert.ok(Math.abs(seconds-2)<.12);extractExtension(full,tail,seconds,2);assert.ok(Math.abs(duration(tail)-2)<.12);assert.throws(()=>extractExtension(full,tail,seconds,1),/unexpected duration/);}finally{rmSync(d,{recursive:true,force:true});}});
import {referenceSet,supplementalViewsForCharacter,worldSnapshots} from '../src/visual-memory.ts';
import {temporalReview} from '../src/temporal-review.ts';
import {ff} from '../src/media.ts';
import {sampleVideo} from '../src/vision.ts';
import {motionGateRepair} from '../src/research-runtime.ts';
test('reference retrieval preserves required assets and limits supplemental views',()=>{const b=blueprint();const s={...b.shots[0],framing:'wide establishing',cast:b.characters.map(c=>c.id)};const base=['identity','location','prop'];const r=referenceSet(b,s,base,['previous'],x=>x,()=>true);assert.deepEqual(r.slice(0,4),[...base,'previous']);const required=Array.from({length:9},(_,i)=>String(i));const many=referenceSet(b,s,required,[],x=>x,()=>true);assert.deepEqual(many.slice(0,required.length),required);assert.ok(many.length<=required.length+s.cast.length);assert.equal(new Set(many).size,many.length);});
test('supplemental body and profile generation is on-demand from real shot coverage',()=>{const b=blueprint();const character=b.characters[0].id;b.shots.forEach(shot=>{shot.cast=[];shot.framing='medium';shot.camera='static';});assert.deepEqual(supplementalViewsForCharacter(b,character),[]);b.shots[0].cast=[character];b.shots[0].framing='wide full body establishing';b.shots[1].cast=[character];b.shots[1].camera='left profile close-up';assert.deepEqual(supplementalViewsForCharacter(b,character),['body','profile-left']);});
test('world snapshots keep prop states over shots and do not claim visual verification',()=>{const b=blueprint();const rows=worldSnapshots(b);assert.equal(rows.length,b.shots.length);assert.equal(rows[0].verified,false);assert.deepEqual(rows.at(-1)?.cast,b.shots.at(-1)?.cast);});
test('temporal detector produces a real report from decoded media',()=>{const d=mkdtempSync(join(tmpdir(),'temporal-'));try{const p=join(d,'cut.mp4');ff(['-f','lavfi','-i','color=black:s=320x180:r=24:d=1','-f','lavfi','-i','color=white:s=320x180:r=24:d=1','-filter_complex','[0:v][1:v]concat=n=2:v=1:a=0','-c:v','libx264',p]);const r=temporalReview(p,2);assert.equal(r.pass,false);assert.ok(r.suspectedCuts.some(x=>Math.abs(x-1)<.1));}finally{rmSync(d,{recursive:true,force:true});}});
test('high cinematic review samples dense ordered frames and motion defects become blocking repairs',()=>{
 const old=process.env.STUDIO_CINEMATIC_GUARD;
 const d=mkdtempSync(join(tmpdir(),'film-dense-review-'));
 try{
  process.env.STUDIO_CINEMATIC_GUARD='1';
  const video=join(d,'clip.mp4');
  mockVideo(video,1);
  const frames=sampleVideo(video,join(d,'frame'),1);
  assert.equal(frames.length,9);
  assert.equal(new Set(frames).size,9);
  assert.match(motionGateRepair({pass:false,blockingSpikes:[.4,1.2]}),/morphing.*0\.4.*1\.2 seconds/);
  assert.equal(motionGateRepair({pass:true,blockingSpikes:[] }),'');
 }finally{
  if(old===undefined)delete process.env.STUDIO_CINEMATIC_GUARD;
  else process.env.STUDIO_CINEMATIC_GUARD=old;
  rmSync(d,{recursive:true,force:true});
 }
});
