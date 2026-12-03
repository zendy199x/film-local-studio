import {usedWardrobes} from './studio-supervisor.ts';
import type {Blueprint} from './contracts.ts';
import {createHash} from 'node:crypto';
import {existsSync,copyFileSync,realpathSync} from 'node:fs';
import {join,relative,isAbsolute} from 'node:path';
const hash=(x:unknown)=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
export function reusePlan(parent:Blueprint,next:Blueprint){const {id:_,revisionOf:_r,revision:_revision,shots:a,...pa}=parent;const {id:_n,revisionOf:_nr,revision:_nextRevision,shots:b,...pb}=next;if(hash(pa)!==hash(pb)||a.length!==b.length||a.some((s,i)=>s.id!==b[i].id)){return null;}const changed=new Set<string>();for(let i=0;i<b.length;i++){if(hash(a[i])!==hash(b[i])||(i>0&&changed.has(b[i-1].id)&&b[i].direction?.matchPrevious)){changed.add(b[i].id);}}return {changed:[...changed],reused:b.filter(s=>!changed.has(s.id)).map(s=>s.id)};}
function reusableAssetKeys(parent:Blueprint){
 const characterViews=['character'];
 if(parent.continuity){characterViews.push('body');}
 if(parent.continuity&&process.env.STUDIO_CHARACTER_VIEWS!=='0'){characterViews.push('profile-left','profile-right');}
 return new Set([
  ...usedWardrobes(parent).map(wardrobe=>wardrobe.key),
  ...parent.characters.flatMap(character=>characterViews.map(view=>view+'-'+character.id)),
  ...parent.locations.map(location=>'location-'+location.id),
  ...Object.keys(parent.continuity?.props||{}).map(id=>'prop-'+id)
 ]);
}
function wantedCheckpointKeys(allowAsset:Set<string>,plan:NonNullable<ReturnType<typeof reusePlan>>,steps:Record<string,any>){
 const wanted=new Set<string>();
 for(const key of allowAsset){
  for(let take=1;take<=3;take++){wanted.add(`${key}-take${take}`);}
 }
 for(const id of plan.reused){
  wanted.add('approved-'+id);
  wanted.add('sound-'+id);
  wanted.add('sound-approved-'+id);
  for(let take=1;take<=3;take++){
   wanted.add(`sound-${id}-take${take}`);
   for(const prefix of ['video','speech','still','end']){wanted.add(`${prefix}-${id}-take${take}`);}
  }
 }
 if(steps.music?.status==='done'){wanted.add('music');}
 return wanted;
}
function copyReusableFile(source:string,dest:string,safeRoot:string,rel:string){
 if(!/^(assets|shots|audio)\/[a-zA-Z0-9_.-]+$/.test(rel)){throw new Error('Unsafe checkpoint path');}
 const path=join(source,rel);
 if(!existsSync(path)){throw new Error('Missing reusable file '+rel);}
 const actual=relative(safeRoot,realpathSync(path));
 if(actual.startsWith('..')||isAbsolute(actual)){throw new Error('Checkpoint escapes parent');}
 copyFileSync(path,join(dest,rel));
}
function copyApprovedRaw(key:string,row:any,copy:(rel:string)=>void){
 if(!key.startsWith('approved-')){return;}
 const id=key.slice(9);
 if(!Number.isInteger(row.take)||row.take<1||row.take>3){throw new Error('Invalid approved take');}
 copy(`shots/${id}-take${row.take}-raw.mp4`);
}
function copyWantedSteps(source:string,dest:string,steps:Record<string,any>,parent:Blueprint,wanted:Set<string>,copy:(rel:string)=>void){
 const copied:Record<string,any>={};
 for(const key of wanted){
  const row=steps[key];
  if(row?.status!=='done'||typeof row.path!=='string'){continue;}
  const rel=relative(source,row.path);
  copy(rel);
  copied[key]={...row,path:join(dest,rel),reusedFrom:parent.id};
  copyApprovedRaw(key,row,copy);
 }
 return copied;
}
function copyCanonicalReferences(parent:Blueprint,plan:NonNullable<ReturnType<typeof reusePlan>>,allowAsset:Set<string>,copy:(rel:string)=>void){
 const stills:string[]=[];
 for(const key of allowAsset){
  copy('assets/'+key+'.png');
  stills.push(key);
 }
 for(const id of plan.reused){
  copy(`shots/${id}-anchor.png`);
  stills.push('still-'+id);
  if(parent.shots.find(shot=>shot.id===id)?.endKeyframe){
   copy(`shots/${id}-end.png`);
   stills.push('end-'+id);
  }
 }
 return stills;
}
export function copyCheckpoint(source:string,dest:string,steps:Record<string,any>,parent:Blueprint,plan:NonNullable<ReturnType<typeof reusePlan>>){
 const safeRoot=realpathSync(source);
 const allowAsset=reusableAssetKeys(parent);
 const wanted=wantedCheckpointKeys(allowAsset,plan,steps);
 const copy=(rel:string)=>copyReusableFile(source,dest,safeRoot,rel);
 const copied=copyWantedSteps(source,dest,steps,parent,wanted,copy);
 const stills=copyCanonicalReferences(parent,plan,allowAsset,copy);
 for(const key of stills){copied['reuse-still-'+key]={status:'done',reusedFrom:parent.id};}
 return copied;
}
