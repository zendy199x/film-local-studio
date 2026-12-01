import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {createServer} from 'node:net';
import {mkdtempSync,rmSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as sleep} from 'node:timers/promises';

test('workspace draft persists across server restarts, preserves blank and invalid inputs, rejects stale writes',async()=>{
 const probe=createServer();probe.listen(0,'127.0.0.1');await once(probe,'listening');const port=probe.address().port;await new Promise(r=>probe.close(r));const url=`http://127.0.0.1:${port}`,dir=mkdtempSync(join(tmpdir(),'studio-draft-'));let child,closed;
 async function start(){child=spawn(process.execPath,['src/main.ts','dashboard'],{env:{...process.env,STUDIO_PORT:String(port),STUDIO_WORKSPACE:dir},stdio:'ignore'});closed=once(child,'close');for(let i=0;i<50;i++){try{const r=await fetch(url+'/api/draft');if(r.ok)return;}catch{}await sleep(100);}throw Error('Server did not start');}
 async function stop(){if(child){child.kill();await closed;child=null;}}
 const get=async()=>await(await fetch(url+'/api/draft')).json();
 const post=(draft,origin=url)=>fetch(url+'/api/draft',{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify({draft})});
 try{await start();assert.equal((await get()).draft,null);const d={version:1,savedAt:'2026-12-01T09:00:00.000Z',fields:{idea:'Saved story',visualStyle:'',paste:'{ incomplete',fps:'120',size:'2160x3840',matchBrief:true,executionProfile:'phosphene',consent:false}};assert.equal((await post(d)).status,200);assert.deepEqual((await get()).draft,d);assert.deepEqual(JSON.parse(readFileSync(join(dir,'.studio-draft.json'),'utf8')),d);assert.equal((await post(d,'https://example.com')).status,403);assert.equal((await post({...d,fields:{idea:42}})).status,400);await stop();await start();assert.deepEqual((await get()).draft,d);assert.equal((await post({...d,savedAt:'2026-11-30T09:00:00Z'})).status,409);const reset={...d,savedAt:'2026-12-01T09:01:00Z',fields:{idea:'',paste:'',fps:'30',matchBrief:false,executionProfile:'hybrid'}};assert.equal((await post({...reset,fields:{...reset.fields,requirements:[{state:'ready'}]}})).status,200);assert.deepEqual((await get()).draft,reset);assert.deepEqual(await(await fetch(url+'/api/jobs')).json(),[]);}
 finally{await stop();rmSync(dir,{recursive:true,force:true});}
});
