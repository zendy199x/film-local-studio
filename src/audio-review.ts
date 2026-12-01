import {existsSync,readFileSync,writeFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {ff,run} from './media.ts';
export function wordError(expected:string,actual:string){const tokenize=(s:string)=>s.toLowerCase().replace(/[’']/g,'').match(/[\p{L}\p{N}]+/gu)||[];const a=tokenize(expected),b=tokenize(actual);let row=Array.from({length:b.length+1},(_,i)=>i);for(let i=1;i<=a.length;i++){const next=[i];for(let j=1;j<=b.length;j++){next[j]=Math.min(row[j]+1,next[j-1]+1,row[j-1]+Number(a[i-1]!==b[j-1]));}row=next}return row[b.length]/Math.max(1,a.length)}
export function checkSpeech(src:string,prefix:string,expected:string,lead:number,seconds:number){const model=process.env.STUDIO_WHISPER_MODEL;if(!model||!existsSync(model)){throw new Error('STUDIO_WHISPER_MODEL must point to a local whisper.cpp model');}const wave=prefix+'.wav';ff(['-i',src,'-vn','-t',String(seconds),'-ac','1','-ar','16000','-c:a','pcm_s16le',wave]);run(process.env.STUDIO_WHISPER_BIN||'whisper-cli',['-m',model,'-f',wave,'-l','en','-oj','-of',prefix]);const raw=JSON.parse(readFileSync(prefix+'.json','utf8'));if(!Array.isArray(raw.transcription)){throw new Error('Unexpected whisper JSON');}const segments=raw.transcription.filter((s:any)=>typeof s.text==='string'&&s.text.trim());const text=segments.map((s:any)=>s.text).join(' ').trim();const error=wordError(expected,text);const start=Number(segments[0]?.offsets?.from)/1000,end=Number(segments.at(-1)?.offsets?.to)/1000;const pass=error<=.25&&Number.isFinite(start)&&Number.isFinite(end)&&start>=Math.max(0,lead-.35)&&start<=lead+.9&&end<=seconds+.1;const report={pass,error,expected,text,start,end,limits:'ASR word error and coarse speech timing only; not phoneme-level lip sync'};writeFileSync(prefix+'.review.json',JSON.stringify(report,null,2));return report;}

export function audioEventPresence(file:string,events:{at:number;description:string}[],seconds:number,tolerance=.35){
 const rows=events.map(event=>{
  const start=Math.max(0,event.at-tolerance),duration=Math.max(.1,Math.min(seconds-start,tolerance*2));
  const r=spawnSync('ffmpeg',['-hide_banner','-nostdin','-xerror','-ss',String(start),'-i',file,'-vn','-t',String(duration),'-af','volumedetect','-f','null','-'],{encoding:'utf8',maxBuffer:2*1024*1024});
  if(r.error||r.status!==0){throw new Error('Audio event review failed: '+String(r.error??r.stderr));}
  const m=r.stderr.match(/max_volume:\s*(-?[\d.]+) dB/),peak=m?Number(m[1]):null;
  return {at:event.at,description:event.description,window:[start,start+duration],peakDbFS:peak,audible:peak!==null&&peak>-55,verified:false};
 });
 return {pass:rows.every(x=>x.audible),events:rows,toleranceSeconds:tolerance,note:'Checks only whether an audio signal is present near the planned timestamp. It does not identify the event or prove semantic synchronization.'};
}
