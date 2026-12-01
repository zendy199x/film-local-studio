import type {Blueprint,Shot} from './contracts.ts';
import type {NativeSequenceGroup} from './sequence.ts';
import {nativeSequenceBeats,nativeSequencePrompt} from './sequence.ts';
import {Phosphene} from './phosphene.ts';
import {generationSize} from './cinematic.ts';
import {ff,verify,probe,duration,assertAudioCoverage} from './media.ts';
export type PreviousTake={picture:string;raw?:string;start:number;end:number};
export function nativeEligible(b:Blueprint,s:Shot,previous:PreviousTake|undefined){const p=b.shots[b.shots.findIndex(x=>x.id===s.id)-1];return !!(previous?.raw&&p&&s.cinematic?.transition==='continuous'&&s.engine==='h3'&&p.engine==='h3'&&!s.dialogue&&!p.dialogue&&!s.endKeyframe&&(s.soundMode??'native')==='native'&&(p.soundMode??'native')==='native'&&b.quality==='high'&&(!s.h3Speed||s.h3Speed==='best')&&(!p.h3Speed||p.h3Speed==='best')&&(process.env.STUDIO_H3_SPEED??'best')==='best'&&process.env.STUDIO_NATIVE_CONTINUATION==='1');}
export function extendPayload(s:Shot,path:string,prompt:string,seed:number,label:string){return {engine:'h3',mode:'extend',video_path:path,h3_extend_seconds:s.seconds,h3_quality:'high',h3_length:'10s',h3_continuity:'on',h3_flex:'0',h3_tristep:'0',h3_turbo:'0',h3_v13:'0',prompt,seed,label,no_music:'on',open_when_done:'off',upscale:'off'};}
export function continuationPrefix(source:string,dest:string,seconds:number){verify(source,'video',seconds);verify(source,'audio',seconds);ff(['-i',source,'-map','0:v:0','-map','0:a:0','-t',String(seconds),'-c:v','libx264','-crf','16','-pix_fmt','yuv420p','-c:a','aac',dest]);verify(dest,'video',seconds);assertAudioCoverage(dest,seconds);return duration(dest);}
// Only accept the documented append-style result; never guess which part is the new shot.
export function extractExtension(combined:string,dest:string,prefixSeconds:number,seconds:number){const d=duration(combined);if(Math.abs(d-prefixSeconds-seconds)>.18){throw new Error('H3 Extend returned unexpected duration; inspect combined clip, no automatic slicing');}if(!probe(combined).streams.some((stream:any)=>stream.codec_type==='video')){throw new Error('H3 Extend video missing');}ff(['-ss',String(prefixSeconds),'-i',combined,'-map','0:v:0','-map','0:a:0','-t',String(seconds),'-c:v','libx264','-crf','16','-pix_fmt','yuv420p','-c:a','aac',dest]);verify(dest,'video',seconds);assertAudioCoverage(dest,seconds);}
export type OneShotRequest={prompt:string;seconds:30|45|60|90|120;engine:'h3'|'ltx';quality:string;camera:string;beats:string[];image?:string};
function advertisedOneShotQuality(engine:any,quality:string){
 const qualities=Array.isArray(engine?.qualities)?engine.qualities:[];
 return qualities.some((value:any)=>value===quality||value?.key===quality);
}
export function oneShotPayload(x:OneShotRequest,options:any){if(!x||typeof x.prompt!=='string'||!x.prompt.trim()||x.prompt.length>12000||!['h3','ltx'].includes(x.engine)||![30,45,60,90,120].includes(x.seconds)||!Array.isArray(x.beats)||x.beats.length!==x.seconds/5||x.beats.some(b=>typeof b!=='string'||b.length>1500)||typeof x.camera!=='string'||x.camera.length>1000){throw new Error('Invalid One Shot request');}const engine=options?.engines?.[x.engine];if(!options?.seconds?.includes(x.seconds)||engine?.available!==true||!advertisedOneShotQuality(engine,x.quality)){throw new Error('One Shot engine/quality/duration not advertised by this installation');}return {prompt:x.prompt,seconds:x.seconds,engine:x.engine,quality:x.quality,camera:x.camera,beats:x.beats,handoff:'last',light_lock:'on',retake:'on',no_music:'on',upscale:'off'};}
export async function oneShotOptions(ph:Phosphene){return ph.request('/oneshot/options');}
export function oneShotRequestFromPlan(b:Blueprint,g:NativeSequenceGroup):OneShotRequest{
 if(g.kind!=='oneshot'||![30,45,60,90,120].includes(g.seconds)){throw new Error('Invalid native One Shot group');}
 const shots=g.shots.map(id=>b.shots.find(s=>s.id===id)!);
 return {
  prompt:nativeSequencePrompt(b,g),
  seconds:g.seconds as OneShotRequest['seconds'],
  engine:g.engine,
  quality:b.quality,
  camera:shots.map((s,i)=>`${i+1}) ${s.camera}, ${s.framing}`).join('; '),
  beats:nativeSequenceBeats(b,g)
 };
}
export function ltxMultiShotPayload(b:Blueprint,g:NativeSequenceGroup,image:string,prompt:string,randomSeed:number,label:string){
 if(g.kind!=='ltx-multishot'||g.engine!=='ltx'||![3,5,10].includes(g.seconds)){throw new Error('Invalid LTX native multi-shot group');}
 return {
  engine:'ltx',
  mode:'i2v',
  prompt,
  image,
  frames:Math.ceil(g.seconds*24/8)*8+1,
  frame_rate:24,
  ...generationSize(b),
  steps:8,
  quality:b.quality==='draft'?'quick':b.quality,
  seed:randomSeed,
  enhance:'false',
  upscale:'off',
  temporal_mode:'native',
  open_when_done:'off',
  no_music:'on',
  label
 };
}
export function extractNativeShot(combined:string,dest:string,start:number,seconds:number){
 const total=duration(combined);if(start<0||seconds<=0||start+seconds>total+.2){throw new Error('Native sequence segment is outside the rendered duration');}
 ff(['-ss',String(start),'-i',combined,'-map','0:v:0','-map','0:a:0','-t',String(seconds),'-c:v','libx264','-crf','16','-pix_fmt','yuv420p','-c:a','aac',dest]);
 verify(dest,'video',seconds);verify(dest,'audio',seconds);assertAudioCoverage(dest,seconds);
}
