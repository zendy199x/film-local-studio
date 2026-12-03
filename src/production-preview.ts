import {createHash} from 'node:crypto';
import {existsSync,lstatSync,readFileSync,realpathSync} from 'node:fs';
import {isAbsolute,join,relative,resolve} from 'node:path';
import type {Blueprint} from './contracts.ts';

export type ProductionPreviewAsset={
 type:'image'|'video';
 url:string;
 bytes:number;
 updatedAt:string;
 variant:'anchor'|'end-anchor'|'raw'|'picture'|'review'|'final';
};
export type ProductionTakePreview={
 take:number;
 status:string;
 selected:boolean;
 current:boolean;
 engine?:string;
 speedLane?:string;
 speedReason?:string;
 error?:string;
 passed:boolean|null;
 renderMs:number|null;
 reviewMs:number|null;
 raw:ProductionPreviewAsset|null;
 picture:ProductionPreviewAsset|null;
 review:ProductionPreviewAsset|null;
};
export type ProductionShotPreview={
 id:string;
 index:number;
 start:number;
 end:number;
 seconds:number;
 action:string;
 framing:string;
 camera:string;
 engine:string;
 cast:string[];
 location:string;
 status:'planned'|'preparing'|'rendering'|'reviewing'|'candidate'|'needs-work'|'approved'|'blocked';
 current:boolean;
 anchor:ProductionPreviewAsset|null;
 endAnchor:ProductionPreviewAsset|null;
 takes:ProductionTakePreview[];
 selectedTake:number|null;
};
export type ProductionPreview={
 schemaVersion:1;
 project:string;
 folder:string;
 updatedAt:string|null;
 approvedShots:number;
 totalShots:number;
 seconds:number;
 signature:string;
 final:ProductionPreviewAsset|null;
 shots:ProductionShotPreview[];
};

function safeRegularFile(root:string,file:string){
 const absolute=resolve(file);
 const inside=relative(resolve(root),absolute);
 if(!inside||inside.startsWith('..')||isAbsolute(inside)||!existsSync(absolute)){return null;}
 const stat=lstatSync(absolute);
 if(stat.isSymbolicLink()||!stat.isFile()){return null;}
 const actual=realpathSync(absolute);
 const realInside=relative(realpathSync(root),actual);
 if(!realInside||realInside.startsWith('..')||isAbsolute(realInside)){return null;}
 return stat;
}

function asset(root:string,file:string,url:string,type:ProductionPreviewAsset['type'],variant:ProductionPreviewAsset['variant']){
 const stat=safeRegularFile(root,file);
 if(!stat){return null;}
 return {
  type,url,variant,
  bytes:stat.size,
  updatedAt:stat.mtime.toISOString()
 } satisfies ProductionPreviewAsset;
}

function readJsonReport(path:string){
 if(!existsSync(path)){return null;}
 try{return JSON.parse(readFileSync(path,'utf8'));}
 catch(error){return {parseError:String(error)};}
}

function stepIsCurrent(key:string,shot:string){
 return key===`still-${shot}`||
  key===`end-${shot}`||
  key===`continuous-anchor-${shot}`||
  key===`approved-${shot}`||
  key.includes(`-${shot}-take`);
}

function takeStatus(row:any,report:any,current:boolean){
 if(current&&['submitting','uploading','queued','running','reviewing','processing'].includes(row?.status)){return row.status;}
 if(report?.passed===true){return 'passed';}
 if(report?.passed===false){return 'needs-work';}
 return row?.status??'planned';
}

function takeError(row:any,report:any){
 if(typeof row?.error==='string'){return row.error;}
 if(typeof report?.parseError==='string'){return report.parseError;}
 return undefined;
}

function artifactUrl(folder:string,shot:string,artifact:string){
 return `/api/render-artifact/${encodeURIComponent(folder)}/${encodeURIComponent(shot)}/${artifact}`;
}

function previewText(value:string,limit:number){
 const text=value.trim();
 return text.length<=limit?text:text.slice(0,limit-3).trimEnd()+'...';
}

function buildTakePreview(
 base:string,
 folder:string,
 state:any,
 shot:string,
 take:number,
 selected:boolean,
 current:boolean
):ProductionTakePreview|null{
 const key=`video-${shot}-take${take}`;
 const row=state?.steps?.[key]??{};
 const report=readJsonReport(join(base,'qa',`${shot}-performance-take${take}.json`));
 const completed=row?.status==='done';
 const raw=completed
  ?asset(base,join(base,'shots',`${shot}-take${take}-raw.mp4`),artifactUrl(folder,shot,`take-${take}-raw`),'video','raw')
  :null;
 const picture=completed
  ?asset(base,join(base,'shots',`${shot}-take${take}-picture.mp4`),artifactUrl(folder,shot,`take-${take}-picture`),'video','picture')
  :null;
 let review:ProductionPreviewAsset|null=null;
 if(selected&&state?.steps?.[`review-ready-${shot}`]?.status==='done'){
  review=asset(base,join(base,'shots',`${shot}-review.mp4`),artifactUrl(folder,shot,'review'),'video','review');
 }
 if(!raw&&!picture&&!review&&!row?.status&&!report){return null;}
 return {
  take,
  status:takeStatus(row,report,current),
  selected,current,
  engine:typeof row?.engine==='string'?row.engine:undefined,
  speedLane:typeof row?.speedLane==='string'?row.speedLane:undefined,
  speedReason:typeof row?.speedReason==='string'?row.speedReason:undefined,
  error:takeError(row,report),
  passed:typeof report?.passed==='boolean'?report.passed:null,
  renderMs:Number.isFinite(Number(report?.renderAndNormalizeMs))?Number(report.renderAndNormalizeMs):null,
  reviewMs:Number.isFinite(Number(report?.reviewMs))?Number(report.reviewMs):null,
  raw,picture,review
 };
}

function shotPreviewStatus(
 approved:boolean,
 current:boolean,
 currentStep:string,
 state:any,
 takes:ProductionTakePreview[],
 anchor:ProductionPreviewAsset|null,
 endAnchor:ProductionPreviewAsset|null
):ProductionShotPreview['status']{
 if(approved){return 'approved';}
 if(current&&/(failed|rejected|blocked)/.test(String(state?.status??''))){return 'blocked';}
 if(current&&state?.runtime?.provider==='ollama'){return 'reviewing';}
 if(current&&currentStep.startsWith('video-')){return 'rendering';}
 if(current){return 'preparing';}
 if(takes.some(take=>take.passed===false)){return 'needs-work';}
 if(takes.some(take=>take.raw||take.picture)){return 'candidate';}
 if(anchor||endAnchor){return 'preparing';}
 return 'planned';
}

type ShotPreviewContext={base:string;folder:string;state:any;attempts:number;currentStep:string};
function buildShotPreview(
 context:ShotPreviewContext,
 shot:Blueprint['shots'][number],
 index:number,
 start:number
):ProductionShotPreview{
 const {base,folder,state,attempts,currentStep}=context;
 const approved=state?.steps?.['approved-'+shot.id]?.status==='done';
 const selectedTake=approved?Number(state.steps['approved-'+shot.id]?.take)||1:null;
 const current=stepIsCurrent(currentStep,shot.id);
 const anchor=asset(base,join(base,'shots',`${shot.id}-anchor.png`),artifactUrl(folder,shot.id,'anchor'),'image','anchor');
 const endAnchor=asset(base,join(base,'shots',`${shot.id}-end.png`),artifactUrl(folder,shot.id,'end-anchor'),'image','end-anchor');
 const takes:ProductionTakePreview[]=[];
 for(let number=1;number<=attempts;number++){
  const row=buildTakePreview(
   base,folder,state,shot.id,number,selectedTake===number,
   current&&currentStep===`video-${shot.id}-take${number}`
  );
  if(row){takes.push(row);}
 }
 return {
  id:shot.id,index,start,end:start+shot.seconds,seconds:shot.seconds,
  action:previewText(shot.action,280),
  framing:previewText(shot.framing,100),
  camera:previewText(shot.camera,100),
  engine:shot.engine,
  cast:shot.cast,location:shot.location,
  status:shotPreviewStatus(approved,current,currentStep,state,takes,anchor,endAnchor),
  current,anchor,endAnchor,takes,selectedTake
 };
}

function previewSignature(state:any,currentStep:string,final:ProductionPreviewAsset|null,shots:ProductionShotPreview[]){
 return createHash('sha256').update(JSON.stringify({
  status:state?.status??null,
  current:currentStep,
  phase:state?.phase??null,
  final:final?[final.bytes,final.updatedAt]:null,
  shots:shots.map(shot=>[
   shot.id,shot.status,shot.current,
   shot.anchor?[shot.anchor.bytes,shot.anchor.updatedAt]:null,
   shot.endAnchor?[shot.endAnchor.bytes,shot.endAnchor.updatedAt]:null,
   shot.takes.map(take=>[
    take.take,take.status,take.selected,take.passed,
    take.raw?[take.raw.bytes,take.raw.updatedAt]:null,
    take.picture?[take.picture.bytes,take.picture.updatedAt]:null,
    take.review?[take.review.bytes,take.review.updatedAt]:null
   ])
  ])
 })).digest('hex');
}

export function buildProductionPreview(
 workspace:string,
 folder:string,
 blueprint:Blueprint,
 state:any
):ProductionPreview{
 const root=resolve(workspace);
 const base=resolve(workspace,folder);
 const inside=relative(root,base);
 if(!inside||inside.startsWith('..')||isAbsolute(inside)){throw new Error('Invalid production preview project');}
 const attempts=Math.max(1,blueprint.review?.attempts??1);
 const currentStep=String(state?.runtime?.key??state?.current??'');
 let cursor=0;
 const shots=blueprint.shots.map((shot,index)=>{
  const start=cursor;
  cursor+=shot.seconds;
  return buildShotPreview({base,folder,state,attempts,currentStep},shot,index,start);
 });
 const final=state?.status==='done'
  ?asset(base,join(base,'exports','final.mp4'),`/media/${encodeURIComponent(folder)}/final.mp4`,'video','final')
  :null;
 const signature=previewSignature(state,currentStep,final,shots);
 return {
  schemaVersion:1,
  project:blueprint.id,
  folder,
  updatedAt:typeof state?.updatedAt==='string'?state.updatedAt:null,
  approvedShots:shots.filter(shot=>shot.status==='approved').length,
  totalShots:shots.length,
  seconds:cursor,
  signature,final,shots
 };
}

export function resolveProductionPreviewArtifact(
 workspace:string,
 folder:string,
 blueprint:Blueprint,
 state:any,
 shotId:string,
 artifact:string
){
 const base=resolve(workspace,folder);
 const root=resolve(workspace);
 const inside=relative(root,base);
 if(!inside||inside.startsWith('..')||isAbsolute(inside)||!existsSync(base)){
  throw new Error('Invalid preview project');
 }
 const shot=blueprint.shots.find(item=>item.id===shotId);
 if(!shot){throw new Error('Unknown preview shot');}
 let file:string;
 let type:'image/png'|'video/mp4';
 if(artifact==='anchor'){
  file=join(base,'shots',`${shot.id}-anchor.png`);type='image/png';
 }else if(artifact==='end-anchor'){
  file=join(base,'shots',`${shot.id}-end.png`);type='image/png';
 }else if(artifact==='review'){
  if(state?.steps?.[`review-ready-${shot.id}`]?.status!=='done'||state?.steps?.[`approved-${shot.id}`]?.status!=='done'){
   throw new Error('Reviewed shot preview is not ready');
  }
  file=join(base,'shots',`${shot.id}-review.mp4`);type='video/mp4';
 }else{
  const match=/^take-([1-3])-(raw|picture)$/.exec(artifact);
  if(!match||Number(match[1])>Math.max(1,blueprint.review?.attempts??1)){
   throw new Error('Invalid preview artifact');
  }
  const take=Number(match[1]);
  const step=state?.steps?.[`video-${shot.id}-take${take}`];
  if(!step){
   throw new Error('Preview take is not registered');
  }
  if(step.status!=='done'){throw new Error('Preview take output is not complete');}
  file=join(base,'shots',`${shot.id}-take${take}-${match[2]}.mp4`);
  type='video/mp4';
 }
 if(!safeRegularFile(base,file)){throw new Error('Preview artifact not ready');}
 return {file,type};
}
