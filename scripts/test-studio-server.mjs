import {spawn} from 'node:child_process';
import {mkdtempSync,rmSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as sleep} from 'node:timers/promises';
import assert from 'node:assert/strict';
const dir=mkdtempSync(join(tmpdir(),'film-studio-server-'));
const port=44177,base=`http://127.0.0.1:${port}`;
const child=spawn(process.execPath,['--env-file=.env','src/main.ts','dashboard'],{env:{...process.env,STUDIO_WORKSPACE:dir,STUDIO_PORT:String(port),STUDIO_ALLOW_MOCK_UI:"1"},stdio:['ignore','ignore','inherit']});
const post=(p,obj,origin=base)=>fetch(base+p,{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify(obj)});
async function waitForServer(attempt=0){try{if((await fetch(base)).ok){return;}}catch{}if(attempt>=60){throw new Error('Studio server did not start');}await sleep(250);return waitForServer(attempt+1);}
async function waitForJob(id,attempt=0){const job=(await(await fetch(base+'/api/jobs')).json()).find(item=>item.id===id);if(['done','blocked'].includes(job?.status)){return job;}if(attempt>=240){throw new Error('Studio job did not finish');}await sleep(500);return waitForJob(id,attempt+1);}
try{
 await waitForServer();
 const html=await (await fetch(base)).text();assert.match(html,/id="fps"/);assert.match(html,/id="subs"/);assert.match(html,/id="paste"/);assert.match(html,/id="duration"/);assert.match(html,/id="briefCharacters"/);assert.match(html,/id="useJsonSettings"/);
 const kit=await (await fetch(base+'/api/director-kit')).json();assert.ok(kit.instructions.includes('Production Blueprint'));assert.ok(kit.example.shots.length);
 assert.equal((await post('/api/demo',{},'https://example.org')).status,403);
 assert.equal((await post('/api/submit',{kind:'blueprint',blueprint:{}})).status,400);
 assert.equal((await post('/api/submit',{kind:'blueprint',blueprint:kit.example,settings:{fps:55}})).status,400);
 const prompt=await post('/api/chatgpt-prompt',{idea:'A new paper star film',settings:{fps:30},allowYue2:false});assert.equal(prompt.status,200);assert.match((await prompt.json()).prompt,/A new paper star film/);
 const repair=await post('/api/repair-prompt',{original:'{"schemaVersion":1,"id":"broken"}',error:'Blueprint: s014 invalid',idea:'A new paper star film',settings:{fps:30},allowYue2:false});assert.equal(repair.status,200);const repairedPrompt=(await repair.json()).prompt;assert.match(repairedPrompt,/STRICT OUTPUT CONTRACT/);assert.match(repairedPrompt,/Blueprint: s014 invalid/);assert.match(repairedPrompt,/ORIGINAL JSON/);
 const blueprint=JSON.parse(readFileSync('examples/studio-demo.json','utf8'));const preview=await post('/api/validate-blueprint',{blueprint});assert.equal(preview.status,200);assert.equal((await preview.json()).seconds,15);
 const brief={durationSeconds:15,dialogue:'english',usage:'personal',allowYue2:false,characters:'Mai',visualStyle:'Cinematic 3D'};
 const structured=await post('/api/chatgpt-prompt',{idea:'A paper star',settings:{fps:30},brief});assert.equal(structured.status,200);assert.match((await structured.json()).prompt,/Aim for approximately 15 seconds total/);
 assert.equal((await post('/api/validate-blueprint',{blueprint,brief})).status,200);
 const flexible=await post('/api/validate-blueprint',{blueprint,brief:{...brief,durationSeconds:60}});assert.equal(flexible.status,200);assert.deepEqual((await flexible.json()).duration,{target:60,min:48,max:72,actual:15,withinTarget:false});
 assert.equal((await post('/api/submit',{kind:'blueprint',blueprint,brief:{...brief,usage:'commercial'},mock:true})).status,400);
 assert.match(html,/id="duration"[^>]+value="60"/);assert.match(html,/id="resetPreset"/);
 const result=await post('/api/submit',{kind:'blueprint',blueprint,brief:{...brief,durationSeconds:60},mock:true});assert.equal(result.status,202,await result.clone().text());const j=await result.json();
 const job=await waitForJob(j.id);
 assert.equal(job?.status,'done',JSON.stringify(job));
 const folder='mock-paper-star-v2';const p=(await (await fetch(base+'/api/projects')).json()).find(x=>x.folder===folder);assert.equal(p.status,'done');assert.equal(p.totalShots,5);assert.ok(p.files.includes('vi.vtt'));
 const clip=await fetch(base+`/media/${folder}/final.mp4`,{headers:{range:'bytes=0-255'}});assert.equal(clip.status,206);assert.equal((await clip.arrayBuffer()).byteLength,256);
 const vtt=await fetch(base+`/media/${folder}/vi.vtt`);assert.match(vtt.headers.get('content-type'),/text\/vtt/);assert.match(await vtt.text(),/^WEBVTT/);
 const revised=await post('/api/revision',{folder,shot:'s001',comment:'Slow camera',action:'apply',proposal:{patch:{camera:'Slow dolly'}}});assert.equal(revised.status,200);const revision=(await revised.json()).blueprint;assert.equal(revision.shots[0].camera,'Slow dolly');assert.notEqual(revision.id,'paper-star-v2');assert.equal((await post('/api/revision',{folder,shot:'s001',comment:'change cast',action:'apply',proposal:{patch:{cast:[]}}})).status,400);assert.ok(p.files.includes('provenance.json'));assert.ok(p.files.includes('timeline.fcp.xml'));if(p.files.includes('bilingual.mp4'))assert.equal((await fetch(base+`/media/${folder}/bilingual.mp4`,{headers:{range:'bytes=0-255'}})).status,206);else{const published=JSON.parse(readFileSync(join(dir,folder,'exports','report.json'),'utf8'));assert.equal(published.burnedBilingualSubtitles,'not requested');assert.ok(p.files.includes('en.vtt')&&p.files.includes('vi.vtt'));}
 const previewClip=await fetch(base+`/api/shot-review/${folder}/s001`,{headers:{range:'bytes=0-255'}});assert.equal(previewClip.status,206);assert.equal((await previewClip.arrayBuffer()).byteLength,256);const qa=await (await fetch(base+`/api/film-review/${folder}`)).json();assert.equal(qa.frameGate.actual,450);assert.equal(qa.visualReview,'not run');assert.ok(qa.audioGate.every(x=>x.pass));const report=JSON.parse(readFileSync(join(dir,folder,'exports','report.json'),'utf8'));assert.equal(report.seconds,15);assert.equal(report.mock,true);assert.equal(report.outputSettings.fps,30);assert.equal(report.probe.streams.filter(x=>x.codec_type==='subtitle').length,2);assert.match(report.disclosure,/AI-generated/);assert.equal(report.provenanceSigned,false);
 console.log('PASS: dashboard, director kit, origin security, invalid settings rejection, complete fresh 15s server job, report, byte-range video playback and WebVTT.');
}finally{child.kill();await new Promise(r=>child.once('close',r));rmSync(dir,{recursive:true,force:true});}
