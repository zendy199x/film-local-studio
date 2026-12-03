import {createHash} from 'node:crypto';
import {copyFileSync,existsSync,lstatSync,mkdirSync,mkdtempSync,readFileSync,renameSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {basename,join,resolve} from 'node:path';
import {ff,probe} from '../src/media.ts';

function digest(path:string){
 return createHash('sha256').update(readFileSync(path)).digest('hex');
}
function usage():never{
 throw new Error('Usage: node scripts/build-style-reference-pack.ts --output <dir> <video1.mp4> ... [--samples 3]');
}
function parseArgs(){
 const args=process.argv.slice(2);
 const outputIndex=args.indexOf('--output');
 if(outputIndex<0||!args[outputIndex+1]){usage();}
 const output=resolve(args[outputIndex+1]);
 const samplesIndex=args.indexOf('--samples');
 const samples=samplesIndex>=0?Number(args[samplesIndex+1]):3;
 if(![1,2,3].includes(samples)){throw new Error('Samples per source must be 1, 2 or 3.');}
 const excluded=new Set([outputIndex,outputIndex+1,...(samplesIndex>=0?[samplesIndex,samplesIndex+1]:[])]);
 const sources=args.filter((_,index)=>!excluded.has(index)).map(value=>resolve(value));
 if(!sources.length||sources.some(file=>!existsSync(file))){usage();}
 return {output,samples,sources};
}
function safeSource(file:string){
 const stat=lstatSync(file);
 if(stat.isSymbolicLink()||!stat.isFile()){throw new Error('Style source must be a regular local file: '+file);}
 const inspected=probe(file);
 if(!inspected.streams.some((stream:any)=>stream.codec_type==='video')){throw new Error('Missing video stream: '+file);}
 const duration=Number(inspected.format.duration);
 if(!Number.isFinite(duration)||duration<1){throw new Error('Invalid style source duration: '+file);}
 return duration;
}
function sampleTimes(duration:number,count:number){
 if(count===1){return [duration*.45];}
 if(count===2){return [duration*.28,duration*.68];}
 return [duration*.16,duration*.5,duration*.78];
}
const {output,samples,sources}=parseArgs();
mkdirSync(output,{recursive:true});
const temp=mkdtempSync(join(tmpdir(),'studio-style-pack-'));
const manifestSources:{file:string;sha256:string;durationSeconds:number;sampleSeconds:number[]}[]=[];
const sampleFiles:{file:string;sha256:string;sourceSha256:string;sampleSeconds:number}[]=[];
let frame=0;
try{
 for(const source of sources.sort((left,right)=>basename(left).localeCompare(basename(right)))){
  const duration=safeSource(source);
  const times=sampleTimes(duration,samples);
  for(const at of times){
   const name=String(frame++).padStart(3,'0')+'.jpg';
   ff([
    '-ss',at.toFixed(3),'-i',source,'-frames:v','1',
    '-vf','crop=iw*0.82:ih*0.68,scale=480:270:force_original_aspect_ratio=decrease,pad=480:270:(ow-iw)/2:(oh-ih)/2,gblur=sigma=0.22',
    '-q:v','2',join(temp,name)
   ]);
   sampleFiles.push({
    file:'style-samples/'+name,
    sha256:digest(join(temp,name)),
    sourceSha256:digest(source),
    sampleSeconds:at
   });
  }
  manifestSources.push({
   file:basename(source),
   sha256:digest(source),
   durationSeconds:Math.round(duration*1000)/1000,
   sampleSeconds:times.map(value=>Math.round(value*1000)/1000)
  });
 }
 const columns=Math.min(7,Math.max(2,Math.ceil(Math.sqrt(frame*16/9))));
 const rows=Math.ceil(frame/columns);
 const board=join(output,'style-reference-board.pending.jpg');
 ff([
  '-framerate','1','-i',join(temp,'%03d.jpg'),
  '-vf',`tile=${columns}x${rows}:padding=4:margin=4:color=0x111319`,
  '-frames:v','1','-q:v','2',board
 ]);
 const final=join(output,'style-reference-board.jpg');
 renameSync(board,final);
 const sampleDirectory=join(output,'style-samples');
 rmSync(sampleDirectory,{recursive:true,force:true});
 mkdirSync(sampleDirectory,{recursive:true});
 for(const sample of sampleFiles){
  copyFileSync(join(temp,basename(sample.file)),join(output,sample.file));
 }
 const boardStream=probe(final).streams.find((stream:any)=>stream.codec_type==='video');
 const manifest={
  schemaVersion:1,
  id:'reference-commercial-style-board-v1',
  createdAt:new Date().toISOString(),
  board:basename(final),
  boardSha256:digest(final),
  width:Number(boardStream?.width)||columns*480,
  height:Number(boardStream?.height)||rows*270,
  sources:manifestSources,
  samples:sampleFiles,
  note:'Operator-supplied local film references. Use as a style-only visual grammar; never reproduce source identity, story, object, logo, watermark or soundtrack.'
 };
 const manifestPath=join(output,'manifest.json');
 writeFileSync(manifestPath+'.tmp',JSON.stringify(manifest,null,2));
 renameSync(manifestPath+'.tmp',manifestPath);
 console.log(JSON.stringify({output,board:final,manifest:manifestPath,frames:frame,sources:manifestSources.length,samples:sampleFiles.length},null,2));
}finally{
 rmSync(temp,{recursive:true,force:true});
}
