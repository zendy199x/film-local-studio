import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,rmSync,statSync,utimesSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {acquireStudioLock,releaseStudioLock,studioLockStatus,transferStudioLock,StudioLockActiveError} from '../src/studio-lock.ts';

test('Studio lock recovers dead and old invalid owners without touching live locks',()=>{
 const root=mkdtempSync(join(tmpdir(),'studio-lock-'));
 const path=join(root,'.gpu.lock');
 try{
  writeFileSync(path,JSON.stringify({
   version:1,
   pid:2147483647,
   token:'dead-worker',
   purpose:'Crashed worker',
   acquiredAt:new Date().toISOString()
  }),{mode:0o600});
  const recovered=acquireStudioLock(path,'Recovered worker');
  assert.equal(studioLockStatus(path).active,true);
  assert.equal(JSON.parse(readFileSync(path,'utf8')).token,recovered.token);
  assert.equal(statSync(path).mode&0o777,0o600);

  assert.throws(
   ()=>acquireStudioLock(path,'Duplicate worker'),
   error=>error instanceof StudioLockActiveError&&error.lock?.pid===process.pid
  );
  transferStudioLock(recovered,process.pid);
  assert.equal(studioLockStatus(path).record?.pid,process.pid);
  const mismatched=JSON.parse(readFileSync(path,'utf8'));
  mismatched.processStart='a different process start marker';
  writeFileSync(path,JSON.stringify(mismatched),{mode:0o600});
  assert.equal(studioLockStatus(path).stale,true);
  const reused=acquireStudioLock(path,'PID reuse recovery');
  assert.equal(releaseStudioLock(recovered),false);
  assert.equal(releaseStudioLock(reused),true);
  assert.equal(studioLockStatus(path).exists,false);

  const liveAgain=acquireStudioLock(path,'Final live owner');
  assert.equal(releaseStudioLock(liveAgain),true);
  assert.equal(studioLockStatus(path).exists,false);

  writeFileSync(path,'not-json',{mode:0o600});
  const stale=new Date(Date.now()-60_000);
  utimesSync(path,stale,stale);
  const repaired=acquireStudioLock(path,'Corrupt stale lock recovery');
  assert.equal(releaseStudioLock(repaired),true);
 }finally{
  rmSync(root,{recursive:true,force:true});
 }
});
