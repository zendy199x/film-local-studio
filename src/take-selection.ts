import type {Blueprint} from './contracts.ts';
import type {Judgment} from './vision.ts';
export function qualityPolicy(b:Pick<Blueprint,'quality'|'review'|'takeCount'>, mock=false){
 const configured=Number(b.takeCount??process.env.STUDIO_CINEMATIC_TAKES??3);
 const floor=Number(process.env.STUDIO_CINEMATIC_SCORE_FLOOR??.82);
 if(!Number.isInteger(configured)||configured<1||configured>3){throw new Error('STUDIO_CINEMATIC_TAKES must be 1..3');}
 if(!Number.isFinite(floor)||floor<.5||floor>1){throw new Error('STUDIO_CINEMATIC_SCORE_FLOOR must be 0.5..1');}
 const active=!mock&&process.env.STUDIO_CINEMATIC_GUARD==='1'&&b.quality==='high'&&b.review?.mode==='vision';
 const attempts=b.review?.attempts??1;
 return {attempts, target:active?Math.min(configured,attempts):1, threshold:Math.max(b.review?.threshold??.75,active?floor:0), active};
}
export type Candidate<T>={take:number;value:T;judgment?:Judgment};
export const REFERENCE_EXCELLENCE_FLOOR=0.98;
export function isExcellentJudgment(judgment:Judgment|undefined,floor=REFERENCE_EXCELLENCE_FLOOR){
 if(!judgment?.pass||judgment.defects.length){return false;}
 return [judgment.identity,judgment.style,judgment.composition,judgment.continuity]
  .every(score=>score>=floor);
}
export function takeSelectionComplete<T>(candidates:Candidate<T>[],target:number){
 return candidates.length>=target||candidates.some(candidate=>isExcellentJudgment(candidate.judgment));
}
const scores=(j:Judgment)=>[j.identity,j.style,j.composition,j.continuity];
export function rankAccepted<T>(candidates:Candidate<T>[]):Candidate<T>|undefined {
 const valid=candidates.filter(x=>!x.judgment||x.judgment.pass&&x.judgment.defects.length===0);
 return [...valid].sort((a,b)=>{
  const aa=a.judgment?scores(a.judgment):[0],bb=b.judgment?scores(b.judgment):[0];
  return Math.min(...bb)-Math.min(...aa)||bb.reduce((x,y)=>x+y,0)/bb.length-aa.reduce((x,y)=>x+y,0)/aa.length||a.take-b.take;
 })[0];
}
