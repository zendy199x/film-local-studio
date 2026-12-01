import {existsSync,renameSync} from 'node:fs';
import * as media from './media.ts';
/** Composite a locally generated replacement only inside a static grayscale mask.
 * This is not tracking or generative inpainting; preserve original outside the mask and original audio. */
export function spatialPreview(source:string,replacement:string,mask:string,output:string){
 if(existsSync(output)||existsSync(output+'.pending.mp4')){throw new Error('Output already exists');}
 const seconds=media.duration(source);const v=media.probe(source).streams.find((s:any)=>s.codec_type==='video');const r=media.probe(replacement).streams.find((s:any)=>s.codec_type==='video');if(!v||!r||v.width!==r.width||v.height!==r.height||v.avg_frame_rate!==r.avg_frame_rate||Math.abs(media.duration(replacement)-seconds)>.08){throw new Error('Replacement must match source dimensions, rate and duration');}
 const m=media.probe(mask).streams.find((s:any)=>s.codec_type==='video');if(!m||m.width!==v.width||m.height!==v.height){throw new Error('Mask must match source dimensions');}
 const pending=output+'.pending.mp4';media.ff(['-i',source,'-i',replacement,'-loop','1','-framerate',v.avg_frame_rate,'-i',mask,'-filter_complex_threads','1','-filter_complex','[0:v]format=yuv444p[a];[1:v]format=yuv444p[b];[2:v]format=gray[m];[a][b][m]maskedmerge,format=yuv420p[v]','-map','[v]','-map','0:a?','-t',String(seconds),'-c:v','libx264','-crf','16','-c:a','copy',pending]);media.verify(pending,'video',seconds);if(media.has(source,'audio')){media.assertAudioCoverage(pending,seconds);}if(Math.abs(media.duration(pending)-seconds)>.15){throw new Error('Spatial preview duration mismatch');}renameSync(pending,output);return {output,seconds,status:'review-required',note:'Static mask composite; source audio preserved. Re-encoding can alter pixels slightly. Not generative tracking or approved final film.'};
}
