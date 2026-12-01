import {captureFfmpeg} from './media.ts';
/** Conservative abrupt-change detector; scene score is heuristic, not identity or optical flow. */
export function temporalReview(file:string,seconds:number){
 const hard=captureFfmpeg(['-hide_banner','-nostdin','-xerror','-i',file,'-an','-vf',"scale=320:-2,select='gt(scene,0.55)',showinfo",'-f','null','-'],8*1024*1024);
 if(hard.error||hard.status!==0){throw new Error('Temporal review failed: '+String(hard.error??hard.stderr.slice(-2000)));}
 const review=captureFfmpeg(['-hide_banner','-nostdin','-xerror','-i',file,'-an','-vf',"scale=320:-2,select='gt(scene,0.38)',showinfo",'-f','null','-'],8*1024*1024);
 if(review.error||review.status!==0){throw new Error('Temporal review diagnostics failed: '+String(review.error??review.stderr.slice(-2000)));}
 const parse=(stderr:string)=>[...stderr.matchAll(/pts_time:([\d.]+)/g)]
  .map(match=>Number(match[1]))
  .filter(time=>time>.15&&time<seconds-.15);
 const abrupt=parse(hard.stderr);
 const suspicious=parse(review.stderr);
 return {
  suspectedCuts:abrupt,
  suspiciousChanges:suspicious,
  threshold:.55,
  reviewThreshold:.38,
  pass:abrupt.length===0,
  note:'Heuristic: severe scene discontinuities reject; lower-confidence flashes and fast motion remain review diagnostics. No proof of physical correctness.'
 };
}
