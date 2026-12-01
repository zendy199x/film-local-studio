import {randomUUID} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {closeSync,existsSync,lstatSync,mkdirSync,openSync,readFileSync,renameSync,unlinkSync,writeFileSync} from 'node:fs';
import {dirname,join,resolve} from 'node:path';

export type StudioLockRecord={
 version:1;
 pid:number;
 token:string;
 purpose:string;
 acquiredAt:string;
 processStart?:string;
};

export type StudioLockLease={
 path:string;
 token:string;
 purpose:string;
 acquiredAt:string;
 pid:number;
};

export class StudioLockActiveError extends Error {
 code='STUDIO_LOCK_ACTIVE';
 lock:StudioLockRecord|null;
 path:string;
 constructor(path:string,lock:StudioLockRecord|null){
  super(lock?.pid
   ?`Studio is already working in process ${lock.pid}. Wait for that worker to finish; duplicate Resume was not started.`
   :'Studio lock is being initialized by another process. Wait a moment and retry.');
  this.path=path;
  this.lock=lock;
 }
}

function defaultWorkspace(){
 return resolve(process.env.STUDIO_WORKSPACE||join(process.cwd(),'workspace'));
}

export function studioLockPath(workspace=defaultWorkspace()){
 return join(workspace,'.gpu.lock');
}

function processStartMarker(pid:number){
 const binary=['/bin/ps','/usr/bin/ps'].find(path=>existsSync(path));
 if(!binary){return null;}
 const result=spawnSync(binary,['-o','lstart=','-p',String(pid)],{encoding:'utf8'});
 if(result.error||result.status!==0){return null;}
 const marker=result.stdout.trim();
 return marker||null;
}

function processAlive(pid:number,expectedStart?:string){
 if(!Number.isInteger(pid)||pid<=0){return false;}
 try{
  process.kill(pid,0);
  if(expectedStart){
   const currentStart=processStartMarker(pid);
   if(currentStart){return currentStart===expectedStart;}
  }
  return true;
 }catch(error){
  return (error as NodeJS.ErrnoException).code==='EPERM';
 }
}

function parseLock(path:string):StudioLockRecord|null{
 if(!existsSync(path)){return null;}
 const raw=readFileSync(path,'utf8').trim();
 if(!raw){return null;}
 try{
  const value=JSON.parse(raw);
  if(value?.version===1&&Number.isInteger(value.pid)&&typeof value.token==='string'){
   return {
    version:1,
    pid:value.pid,
    token:value.token,
    purpose:typeof value.purpose==='string'?value.purpose:'Studio worker',
    acquiredAt:typeof value.acquiredAt==='string'?value.acquiredAt:new Date(lstatSync(path).mtimeMs).toISOString(),
    processStart:typeof value.processStart==='string'?value.processStart:undefined
   };
  }
 }catch{}
 const legacyPid=Number(raw);
 if(Number.isInteger(legacyPid)&&legacyPid>0){
  return {
   version:1,
   pid:legacyPid,
   token:'legacy-'+legacyPid,
   purpose:'Legacy Studio worker',
   acquiredAt:new Date(lstatSync(path).mtimeMs).toISOString()
  };
 }
 return null;
}

export function studioLockStatus(path=studioLockPath()){
 if(!existsSync(path)){return {exists:false,active:false,stale:false,record:null as StudioLockRecord|null};}
 const record=parseLock(path);
 if(record){
  const active=processAlive(record.pid,record.processStart);
  return {exists:true,active,stale:!active,record};
 }
 const age=Date.now()-lstatSync(path).mtimeMs;
 return {exists:true,active:age<1500,stale:age>=1500,record:null as StudioLockRecord|null};
}

function removeStaleLock(path:string,expected:StudioLockRecord|null){
 const status=studioLockStatus(path);
 if(!status.exists){return true;}
 if(status.active||!status.stale){return false;}
 if(expected?.token&&status.record?.token!==expected.token){return false;}
 try{
  unlinkSync(path);
  return true;
 }catch(error){
  return (error as NodeJS.ErrnoException).code==='ENOENT';
 }
}

function writeLock(path:string,record:StudioLockRecord,replace=false){
 const serialized=JSON.stringify(record);
 if(!replace){
  const descriptor=openSync(path,'wx',0o600);
  try{
   writeFileSync(descriptor,serialized);
  }finally{
   closeSync(descriptor);
  }
  return;
 }
 const temp=path+'.'+record.token+'.'+randomUUID()+'.tmp';
 writeFileSync(temp,serialized,{flag:'wx',mode:0o600});
 try{
  renameSync(temp,path);
 }catch(error){
  try{unlinkSync(temp);}catch{}
  throw error;
 }
}

export function acquireStudioLock(path=studioLockPath(),purpose='Studio GPU worker'){
 mkdirSync(dirname(path),{recursive:true});
 for(let attempt=0;attempt<4;attempt++){
  const lease:StudioLockLease={
   path,
   token:randomUUID(),
   purpose,
   acquiredAt:new Date().toISOString(),
   pid:process.pid
  };
  const record:StudioLockRecord={
   version:1,
   pid:lease.pid,
   token:lease.token,
   purpose:lease.purpose,
   acquiredAt:lease.acquiredAt,
   processStart:processStartMarker(lease.pid)??undefined
  };
  try{
   writeLock(path,record);
   return lease;
  }catch(error){
   if((error as NodeJS.ErrnoException).code!=='EEXIST'){throw error;}
   const status=studioLockStatus(path);
   if(status.active){throw new StudioLockActiveError(path,status.record);}
   if(!removeStaleLock(path,status.record)){throw new StudioLockActiveError(path,status.record);}
  }
 }
 throw new StudioLockActiveError(path,studioLockStatus(path).record);
}

export function transferStudioLock(lease:StudioLockLease,pid:number){
 const current=parseLock(lease.path);
 if(current?.token!==lease.token){
  throw new Error('Studio lock ownership changed before worker transfer');
 }
 const record={...current,pid,processStart:processStartMarker(pid)??undefined};
 writeLock(lease.path,record,true);
 lease.pid=pid;
 return lease;
}

export function releaseStudioLock(lease:StudioLockLease){
 const current=parseLock(lease.path);
 if(current?.token!==lease.token){return false;}
 unlinkSync(lease.path);
 return true;
}

function inheritedLockIsValid(path:string,token:string){
 const current=parseLock(path);
 if(current?.token!==token){
  throw new Error(`Studio lock inheritance is invalid: ${path}. Restart Studio.`);
 }
 if(!processAlive(current.pid,current.processStart)){
  throw new Error(`Studio lock owner is no longer running: ${current.pid}. Restart the queued production.`);
 }
 return true;
}

export async function locked<T>(fn:()=>Promise<T>){
 const inheritedToken=process.env.STUDIO_LOCK_TOKEN?.trim();
 const path=studioLockPath();
 if(inheritedToken){
  inheritedLockIsValid(path,inheritedToken);
  return fn();
 }
 const lease=acquireStudioLock(path);
 try{
  return await fn();
 }finally{
  releaseStudioLock(lease);
 }
}
