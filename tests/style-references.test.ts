import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtempSync,mkdirSync,readFileSync,realpathSync,rmSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {styleReferenceGenerationPaths,styleReferenceStatus,styleReferencePaths} from '../src/style-references.ts';
import {parseJudgment} from '../src/vision.ts';
import {canAutoRecoverDroppedWorker} from '../src/server.ts';
import {Production,staleReferenceStep} from '../src/production.ts';
import {withExecution} from '../src/execution-profile.ts';

function sha256(bytes:Buffer){
 return createHash('sha256').update(bytes).digest('hex');
}
function manifest(pack:string,boardBytes:Buffer=Buffer.from('style-board')){
 const board=join(pack,'style-reference-board.jpg');
 writeFileSync(board,boardBytes);
 const sampleDir=join(pack,'style-samples');
 mkdirSync(sampleDir,{recursive:true});
 const samples=Array.from({length:7},(_,index)=>{
  const bytes=Buffer.from(`style-sample-${index}`);
  const file=`style-samples/${String(index).padStart(3,'0')}.jpg`;
  writeFileSync(join(pack,file),bytes);
  return {file,sha256:sha256(bytes),sourceSha256:'0'.repeat(64),sampleSeconds:30};
 });
 writeFileSync(join(pack,'manifest.json'),JSON.stringify({
  schemaVersion:1,
  id:'test-style-board',
  createdAt:new Date().toISOString(),
  board:'style-reference-board.jpg',
  boardSha256:sha256(boardBytes),
  width:1920,
  height:540,
  sources:Array.from({length:7},(_,index)=>({
   file:`reference-${index}.mp4`,
   sha256:'0'.repeat(64),
   durationSeconds:60,
   sampleSeconds:[30]
  })),
  samples,
  note:'style only'
 },null,2));
}
function env(k:string,value:string|undefined){
 const before=process.env[k];
 if(value===undefined){delete process.env[k];}
 else{process.env[k]=value;}
 return ()=>{if(before===undefined)delete process.env[k];else process.env[k]=before;};
}

test('style pack requires a valid checksum and exposes one style-only board',()=>{
 const root=mkdtempSync(join(tmpdir(),'studio-style-pack-'));
 const pack=join(root,'pack');
 mkdirSync(pack,{recursive:true});
 const restores=[
  env('STUDIO_STYLE_PACK_DIR',pack),
  env('STUDIO_REQUIRE_STYLE_REFERENCES','1')
 ];
 try{
  manifest(pack);
  const status=styleReferenceStatus();
  assert.equal(status.ready,true);
  assert.equal(status.sourceCount,7);
  assert.deepEqual(styleReferencePaths(),[realpathSync(join(pack,'style-reference-board.jpg'))]);
  assert.equal(styleReferenceGenerationPaths(7).length,7);
  assert.equal(styleReferenceGenerationPaths(2).length,2);
  writeFileSync(join(pack,'style-reference-board.jpg'),'changed-without-manifest');
  assert.equal(styleReferenceStatus().ready,false);
  assert.match(styleReferenceStatus().error||'',/checksum changed/i);
 }finally{
  restores.reverse().forEach(restore=>restore());
  rmSync(root,{recursive:true,force:true});
 }
});

test('vision style floor rejects polished but wrong-medium output',()=>{
 const candidate={
  pass:true,
  identity:.98,
  style:.86,
  composition:.96,
  continuity:.97,
  defects:[],
  repair:'Use the locked painterly 3D material board'
 };
 assert.equal(parseJudgment(candidate,.82,.92).pass,false);
 const rejected=parseJudgment(candidate,.82,.92);
 assert.match(rejected.repair,/locked painterly|Rendering medium|shape language/i);
 assert.match(rejected.defects.join(' '),/style reference/);
 assert.equal(parseJudgment({...candidate,style:.93},.82,.92).pass,true);
});

test('dropped worker recovery is limited to real in-flight provider work',()=>{
 const direct={
  current:'body-elias-take1',
  status:'running',
  steps:{'body-elias-take1':{status:'submitting',direct:true}}
 };
 const queued={
  current:'video-s001-take1',
  status:'running',
  steps:{'video-s001-take1':{status:'running',jobId:'j-owned'}}
 };
 assert.equal(canAutoRecoverDroppedWorker('Error: Worker exit null; see studio.log',direct),true);
 assert.equal(canAutoRecoverDroppedWorker('Error: Worker exit null; see studio.log',queued),true);
 assert.equal(canAutoRecoverDroppedWorker('Error: Worker exit 1: No acceptable reference or keyframe',direct),false);
 assert.equal(canAutoRecoverDroppedWorker('Error: Worker exit null; see studio.log',{status:'blocked',steps:{}}),false);
});

test('new style fingerprint marks prior reference assets stale for regeneration',()=>{
 const root=mkdtempSync(join(tmpdir(),'studio-style-migration-'));
 const pack=join(root,'style-pack'),work=join(root,'workspace');
 mkdirSync(pack,{recursive:true});
 manifest(pack);
 const blueprint=JSON.parse(readFileSync(new URL('../examples/studio-demo.json',import.meta.url),'utf8'));
 const input=join(root,'blueprint.json');
 writeFileSync(input,JSON.stringify(blueprint,null,2));
 const restores=[
  env('STUDIO_WORKSPACE',work),
  env('STUDIO_STYLE_PACK_DIR',pack),
  env('STUDIO_REQUIRE_STYLE_REFERENCES','1')
 ];
 try{
  const production=withExecution({provider:'hybrid',comfy:false},()=>new Production(input,false));
  production.state.steps['character-mai-take1']={status:'done',path:join(work,blueprint.id,'assets','character-mai-take1.png')};
  production.state.styleReferenceFingerprint='old-style-pack';
  production.state.status='interrupted';
  production.save();
  const resumed=withExecution({provider:'hybrid',comfy:false},()=>new Production(input,false));
  assert.equal(resumed.state.steps['character-mai-take1'].status,'stale');
  assert.equal(resumed.state.steps['character-mai-take1'].previousStatus,'done');
  assert.match(resumed.state.steps['character-mai-take1'].staleReason,/Reference style pack changed/);
  resumed.state.steps['character-mai-take1'].status='done';
  assert.equal(staleReferenceStep(resumed.state.steps['character-mai-take1']),true);
  assert.notEqual(resumed.state.styleReferenceFingerprint,'old-style-pack');
 }finally{
  restores.reverse().forEach(restore=>restore());
  rmSync(root,{recursive:true,force:true});
 }
});
