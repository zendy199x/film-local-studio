import { mkdtempSync,readFileSync,writeFileSync,rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { validate } from '../src/contracts.ts';
import { applyOutput, subtitleMux, assertSubtitles, bilingualAss, videoEncoding } from '../src/output.ts';
import { ff, ffmpegHasFilter, normalVideo, probe, verify, assertFinal } from '../src/media.ts';
const dir=mkdtempSync(join(tmpdir(),'studio-export-'));
try {
 const b=validate(JSON.parse(readFileSync(new URL('../examples/studio-demo.json',import.meta.url),'utf8')));
 const raw=join(dir,'raw.mp4'),audio=join(dir,'audio.wav');
 ff(['-f','lavfi','-i','testsrc2=s=320x180:r=24','-t','1','-c:v','libx264',raw]);
 ff(['-f','lavfi','-i','sine=frequency=440:sample_rate=48000','-t','1','-ac','2',audio]);
 for(const l of ['en','vi'])writeFileSync(join(dir,l+'.srt'),'1\n00:00:00,100 --> 00:00:00,900\n'+(l==='en'?'Hello':'Xin chào')+'\n');
 for(const fps of [24,30,60,120]){
  const config=validate(applyOutput(b,{fps}));const pic=join(dir,'picture.mp4');normalVideo(raw,pic,config,{...b.shots[0],seconds:1});
  for(const mode of ['none','en','vi','both'] as const){
   const dest=join(dir,'final.mp4');ff(['-i',pic,'-i',audio,...subtitleMux(mode,true,n=>join(dir,n)),'-c:v','copy','-c:a','aac','-t','1',dest]);
   assertFinal(dest,config,1);assertSubtitles(probe(dest).streams,mode,true);verify(dest,'video',1);verify(dest,'audio',1);console.log(`PASS ${fps} fps / ${mode}`);
  }
 }
 for(const [width,height] of [[1920,1080],[720,1280],[1080,1920],[2560,1440],[1440,2560]]){const cfg=validate(applyOutput(b,{width,height}));const pic=join(dir,'picture.mp4');normalVideo(raw,pic,cfg,{...b.shots[0],seconds:1});const v=probe(pic).streams[0];assert.equal(v.width,width);assert.equal(v.height,height);console.log(`PASS ${width}x${height}`);}
 // 2K delivery smoke checks, including simultaneous burned subtitles, audio and frame count.
 for(const [width,height] of [[2560,1440],[1440,2560],[3840,2160],[2160,3840]]){
  const cfg=validate(applyOutput(b,{width,height,fps:30,quality:'high',subtitles:'both'}));const pic=join(dir,'qhd-picture.mp4');normalVideo(raw,pic,cfg,{...b.shots[0],seconds:1});
  const dest=join(dir,'qhd-final.mp4');ff(['-i',pic,'-i',audio,...subtitleMux('both',true,n=>join(dir,n)),'-c:v','copy','-c:a','aac','-t','1',dest]);assertFinal(dest,cfg,1);assertSubtitles(probe(dest).streams,'both',true);verify(dest,'video',1);verify(dest,'audio',1);
  if(ffmpegHasFilter('ass')){writeFileSync(join(dir,'bilingual.ass'),bilingualAss([readFileSync(join(dir,'en.srt'),'utf8')],[readFileSync(join(dir,'vi.srt'),'utf8')],width,height));const burn=join(dir,'qhd-bilingual.mp4');ff(['-i',dest,'-map','0:v:0','-map','0:a:0','-vf','ass=filename=bilingual.ass',...videoEncoding(cfg.quality),'-c:a','copy',burn],dir);assertFinal(burn,cfg,1);verify(burn,'video',1);verify(burn,'audio',1);console.log(`PASS ${width}x${height} high / 30 fps / bilingual soft + burned`);}
  else{console.log(`PASS ${width}x${height} high / 30 fps / bilingual soft (burned derivative unavailable: no ass filter)`);}
 }
} finally {rmSync(dir,{recursive:true,force:true});}
