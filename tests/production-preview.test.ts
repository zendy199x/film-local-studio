import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {createServer} from 'node:net';
import {setTimeout as sleep} from 'node:timers/promises';
import {validate} from '../src/contracts.ts';
import {buildProductionPreview,resolveProductionPreviewArtifact} from '../src/production-preview.ts';

const sample=()=>validate(JSON.parse(readFileSync(new URL('../examples/studio-demo.json',import.meta.url),'utf8')));

function writePreviewFiles(work:string,folder:string){
 const project=join(work,folder);
 mkdirSync(join(project,'shots'),{recursive:true});
 mkdirSync(join(project,'qa'),{recursive:true});
 writeFileSync(join(project,'shots','s001-anchor.png'),'anchor');
 writeFileSync(join(project,'shots','s001-take1-raw.mp4'),'0123456789raw');
 writeFileSync(join(project,'shots','s001-take1-picture.mp4'),'0123456789picture');
 writeFileSync(join(project,'qa','s001-performance-take1.json'),JSON.stringify({
  shot:'s001',take:1,passed:false,renderAndNormalizeMs:32000,reviewMs:2000,speedLane:'tristep'
 }));
 return project;
}

test('production preview exposes unapproved candidates but requires QA before review media',()=>{
 const work=mkdtempSync(join(tmpdir(),'studio-preview-unit-'));
 const folder='preview-unit',project=writePreviewFiles(work,folder),blueprint=sample();
 blueprint.id=folder;
 writeFileSync(join(project,'blueprint.json'),JSON.stringify(blueprint,null,2));
 const state:any={
  id:folder,status:'running',phase:'shots',current:'video-s001-take1',
  steps:{
   'video-s001-take1':{
    status:'done',engine:'h3',speedLane:'tristep',
    speedReason:'adaptive take one',path:join(project,'shots','s001-take1-raw.mp4')
   }
  },
  updatedAt:new Date().toISOString()
 };
 try{
  const preview=buildProductionPreview(work,folder,blueprint,state);
  const shot=preview.shots[0];
  assert.equal(preview.totalShots,blueprint.shots.length);
  assert.equal(shot.current,true);
  assert.equal(shot.status,'rendering');
  assert.equal(shot.anchor?.variant,'anchor');
  assert.equal(shot.takes.length,1);
  assert.equal(shot.takes[0].selected,false);
  assert.equal(shot.takes[0].passed,false);
  assert.equal(shot.takes[0].speedLane,'tristep');
  assert.equal(shot.takes[0].picture?.variant,'picture');
  assert.equal(shot.takes[0].raw?.variant,'raw');
  assert.equal(shot.takes[0].review,null);
  assert.match(resolveProductionPreviewArtifact(work,folder,blueprint,state,'s001','take-1-picture').file,/s001-take1-picture\.mp4$/);
  assert.throws(()=>resolveProductionPreviewArtifact(work,folder,blueprint,state,'s001','review'),/not ready/);
  assert.throws(()=>resolveProductionPreviewArtifact(work,folder,blueprint,state,'s001','take-1-unknown'),/Invalid/);
  state.runtime={provider:'ollama',key:'video-s001-take1'};
  assert.equal(buildProductionPreview(work,folder,blueprint,state).shots[0].status,'reviewing');
  delete state.runtime;

  state.steps['approved-s001']={status:'done',take:1};
  state.steps['review-ready-s001']={status:'done'};
  writeFileSync(join(project,'shots','s001-review.mp4'),'review-media');
  const approved=buildProductionPreview(work,folder,blueprint,state);
  assert.equal(approved.approvedShots,1);
  assert.equal(approved.shots[0].status,'approved');
  assert.equal(approved.shots[0].takes[0].selected,true);
  assert.equal(approved.shots[0].takes[0].review?.variant,'review');
  assert.match(resolveProductionPreviewArtifact(work,folder,blueprint,state,'s001','review').file,/s001-review\.mp4$/);
  assert.notEqual(approved.signature,preview.signature);
 }finally{
  rmSync(work,{recursive:true,force:true});
 }
});

test('queued production can render a planned shot strip before its workspace exists',()=>{
 const work=mkdtempSync(join(tmpdir(),'studio-preview-planned-'));
 const blueprint=sample();
 blueprint.id='preview-planned';
 try{
  const preview=buildProductionPreview(work,'preview-planned',blueprint,{
   id:blueprint.id,status:'new',steps:{}
  });
  assert.equal(preview.shots.length,blueprint.shots.length);
  assert.ok(preview.shots.every(shot=>shot.status==='planned'));
  assert.ok(preview.shots.every(shot=>!shot.anchor&&!shot.takes.length));
 }finally{
  rmSync(work,{recursive:true,force:true});
 }
});

test('server serves lazy preview artifacts and only exposes reviewed clips after QA',async()=>{
 const probe=createServer();
 probe.listen(0,'127.0.0.1');
 await once(probe,'listening');
 const address=probe.address();
 assert.ok(address&&typeof address!=='string');
 const port=address.port;
 await new Promise<void>(resolve=>probe.close(()=>resolve()));
 const work=mkdtempSync(join(tmpdir(),'studio-preview-server-'));
 const folder='preview-server',project=writePreviewFiles(work,folder),blueprint=sample();
 blueprint.id=folder;
 const jobId='c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1';
 const queue=join(work,'.studio-jobs',jobId);
 mkdirSync(queue,{recursive:true});
 const state:any={
  id:folder,title:blueprint.title,status:'running',phase:'shots',current:'video-s001-take1',
  totalShots:blueprint.shots.length,
  steps:{
   'video-s001-take1':{status:'done',engine:'h3',speedLane:'tristep',path:join(project,'shots','s001-take1-raw.mp4')}
  },
  updatedAt:new Date().toISOString()
 };
 writeFileSync(join(project,'blueprint.json'),JSON.stringify(blueprint,null,2));
 writeFileSync(join(project,'state.json'),JSON.stringify(state,null,2));
 writeFileSync(join(queue,'production.json'),JSON.stringify(blueprint,null,2));
 writeFileSync(join(queue,'job.json'),JSON.stringify({
  id:jobId,kind:'blueprint',status:'queued',createdAt:new Date().toISOString(),
  updatedAt:new Date().toISOString(),project:folder,mock:false,planOnly:false,
  execution:{provider:'hybrid',comfy:false}
 },null,2));
 const child=spawn(process.execPath,['src/main.ts','dashboard'],{
  env:{
   ...process.env,STUDIO_PORT:String(port),STUDIO_WORKSPACE:work,
   STUDIO_ALLOW_MOCK_UI:'1',PHOSPHENE_URL:'http://127.0.0.1:1',
   STUDIO_OPEN_BROWSER:'0',STUDIO_AUTOSTART_APPS:'0'
  },
  stdio:'ignore'
 });
 const closed=once(child,'close');
 const url=`http://127.0.0.1:${port}`;
 try{
  for(let index=0;index<50;index++){
   try{if((await fetch(url+'/api/capabilities')).ok){break;}}
   catch{}
   await sleep(50);
  }
  const jobs=await(await fetch(url+'/api/jobs')).json();
  assert.equal(jobs.length,1);
  assert.equal(jobs[0].productionPreview.shots[0].takes[0].picture.variant,'picture');
  assert.equal(jobs[0].productionPreview.shots[0].takes[0].review,null);
  assert.equal(jobs[0].projectFolder,folder);
  assert.equal(jobs[0].projectPath,project);
  assert.equal(jobs[0].projectPathReady,true);

  const anchor=await fetch(url+`/api/render-artifact/${folder}/s001/anchor`);
  assert.equal(anchor.status,200);
  assert.equal(anchor.headers.get('content-type'),'image/png');
  assert.equal(await anchor.text(),'anchor');

  const video=await fetch(url+`/api/render-artifact/${folder}/s001/take-1-picture`,{headers:{range:'bytes=0-9'}});
  assert.equal(video.status,206);
  assert.match(video.headers.get('content-range')||'',/^bytes 0-9\//);
  assert.equal(video.headers.get('content-type'),'video/mp4');
  assert.equal(await video.text(),'0123456789');

  const notReady=await fetch(url+`/api/render-artifact/${folder}/s001/review`);
  assert.equal(notReady.status,404);
  assert.match((await notReady.json()).error,/not ready/);
  state.steps['approved-s001']={status:'done',take:1};
  state.steps['review-ready-s001']={status:'done'};
  writeFileSync(join(project,'shots','s001-review.mp4'),'reviewed-media');
  writeFileSync(join(project,'state.json'),JSON.stringify(state,null,2));
  const reviewed=await fetch(url+`/api/render-artifact/${folder}/s001/review`);
  assert.equal(reviewed.status,200);
  assert.equal(await reviewed.text(),'reviewed-media');
  const invalid=await fetch(url+`/api/render-artifact/${folder}/s001/take-4-picture`);
  assert.equal(invalid.status,404);
  assert.match((await invalid.json()).error,/Invalid preview artifact/);
 }finally{
  child.kill();
  await closed;
  rmSync(work,{recursive:true,force:true});
 }
});

test('dashboard renders the shot filmstrip, temporary-take warning and selection preservation',()=>{
 const html=readFileSync(new URL('../src/dashboard.html',import.meta.url),'utf8');
 assert.match(html,/Xem sản phẩm đang tạo/);
 assert.match(html,/queue-shot-strip/);
 assert.match(html,/Bản tạm: chưa được chấp nhận làm final/);
 assert.match(html,/Đã QA và là take được chọn/);
 assert.match(html,/restoreJobPreviewView/);
 assert.match(html,/preload = "metadata"/);
 assert.match(html,/Thông tin production đang dùng/);
 assert.match(html,/Shot .*chỉ đạo đầy đủ/);
 assert.match(html,/Blueprint tổng thể · style, output, music, QA/);
 assert.match(html,/loadProductionBlueprint/);
 assert.match(html,/Thông tin Blueprint đã đọc từ JSON/);
 assert.match(html,/queue-project-locator/);
 assert.match(html,/Mở thư mục/);
 assert.match(html,/Copy đường dẫn/);
 assert.match(html,/productionTaskSummary/);
 assert.ok(html.includes('Phân cảnh / shot'));
 assert.doesNotMatch(html,/filesystem|workspace path/);
});
