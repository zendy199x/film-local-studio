import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {assertMediaStructure,ffmpegGlobalArgs,mockVideo} from '../src/media.ts';
import {burnedSubtitleRequested,videoEncoding} from '../src/output.ts';

test('FFmpeg uses automatic threading while High keeps the approved x264 quality profile',()=>{
 const constrainedThreads=new Set<string>(['-threads','-filter_threads','-filter_complex_threads']);
 assert.equal(ffmpegGlobalArgs.some(arg=>constrainedThreads.has(arg)),false);
 assert.deepEqual(videoEncoding('high'),['-c:v','libx264','-preset','medium','-crf','16']);
});

test('burned bilingual video is explicit while selectable subtitle tracks remain the default',()=>{
 assert.equal(burnedSubtitleRequested('both',true,false),false);
 assert.equal(burnedSubtitleRequested('both',true,true),true);
 assert.equal(burnedSubtitleRequested('en',true,true),false);
 assert.equal(burnedSubtitleRequested('both',false,true),false);
});

test('structural media validation rejects missing streams without doing a full decode',t=>{
 const dir=mkdtempSync(join(tmpdir(),'studio-export-structure-'));
 t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const file=join(dir,'clip.mp4');
 mockVideo(file,1);
 assert.equal(assertMediaStructure(file,'video',1).streams.some((stream:any)=>stream.codec_type==='video'),true);
 assert.throws(()=>assertMediaStructure(join(dir,'missing.mp4'),'video'),/Missing or invalid video/);
});
