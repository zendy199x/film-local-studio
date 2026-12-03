import {createHash} from 'node:crypto';
import {existsSync,lstatSync,readFileSync,realpathSync} from 'node:fs';
import {isAbsolute,join,relative,resolve} from 'node:path';

export type StyleReferenceManifest={
 schemaVersion:1;
 id:string;
 createdAt:string;
 board:string;
 boardSha256:string;
 width:number;
 height:number;
 sources:{file:string;sha256:string;durationSeconds:number;sampleSeconds:number[]}[];
 samples?:{file:string;sha256:string;sourceSha256:string;sampleSeconds:number}[];
 note:string;
};
export type StyleReferenceStatus={
 required:boolean;
 ready:boolean;
 fingerprint:string;
 sourceCount:number;
 board?:string;
 generationPaths?:string[];
 manifest?:string;
 error?:string;
};

function workspaceRoot(){
 return resolve(process.env.STUDIO_WORKSPACE||join(process.cwd(),'workspace'));
}
function packDirectory(){
 const configured=process.env.STUDIO_STYLE_PACK_DIR;
 if(!configured){return join(workspaceRoot(),'.studio-style-pack');}
 return isAbsolute(configured)?configured:resolve(process.cwd(),configured);
}
function sha256File(path:string){
 return createHash('sha256').update(readFileSync(path)).digest('hex');
}
function regularFileInside(root:string,path:string){
 if(!existsSync(path)){return false;}
 const stat=lstatSync(path);
 if(stat.isSymbolicLink()||!stat.isFile()){return false;}
 const inside=relative(resolve(root),resolve(path));
 return Boolean(inside)&&!inside.startsWith('..')&&!isAbsolute(inside);
}
function invalid(message:string):StyleReferenceStatus{
 return {
  required:process.env.STUDIO_REQUIRE_STYLE_REFERENCES==='1',
  ready:false,
  fingerprint:'missing',
  sourceCount:0,
  error:message
 };
}

export function styleReferenceStatus():StyleReferenceStatus{
 const directory=packDirectory();
 const manifestPath=join(directory,'manifest.json');
 if(!existsSync(manifestPath)){return invalid('Style reference manifest is missing. Build it from the approved local reference videos.');}
 let manifest:StyleReferenceManifest;
 try{
  manifest=JSON.parse(readFileSync(manifestPath,'utf8')) as StyleReferenceManifest;
 }catch(error){
  return invalid('Style reference manifest is invalid: '+String(error));
 }
 if(
  manifest.schemaVersion!==1||
  typeof manifest.id!=='string'||
  typeof manifest.board!=='string'||
  manifest.board.includes('/')||
  manifest.board.includes('\\')||
  typeof manifest.boardSha256!=='string'||
  !Array.isArray(manifest.sources)||
  manifest.sources.length<1
 ){
  return invalid('Style reference manifest does not satisfy schema version 1.');
 }
 const boardPath=join(directory,manifest.board);
 if(!regularFileInside(directory,boardPath)){
  return invalid('Style reference board is missing or resolves outside the pack directory.');
 }
 const actual=sha256File(boardPath);
 if(actual!==manifest.boardSha256){
  return invalid('Style reference board checksum changed. Rebuild the pack instead of guessing.');
 }
 const generationPaths:string[]=[];
 const samples=manifest.samples??[];
 const sourceHashes=new Set(manifest.sources.map(source=>source.sha256));
 for(const sample of samples){
  if(
   typeof sample.file!=='string'||
   !sample.file.startsWith('style-samples/')||
   typeof sample.sha256!=='string'||
   typeof sample.sourceSha256!=='string'||
   !sourceHashes.has(sample.sourceSha256)||
   !Number.isFinite(sample.sampleSeconds)
  ){
   return invalid('Style reference sample manifest is invalid. Rebuild the pack.');
  }
  const samplePath=join(directory,sample.file);
  if(!regularFileInside(directory,samplePath)||sha256File(samplePath)!==sample.sha256){
   return invalid('A style reference sample is missing or its checksum changed. Rebuild the pack.');
  }
  generationPaths.push(realpathSync(samplePath));
 }
 return {
  required:process.env.STUDIO_REQUIRE_STYLE_REFERENCES==='1',
  ready:true,
  fingerprint:createHash('sha256').update(JSON.stringify([
   manifest.id,
   actual,
   manifest.sources.map(source=>[source.sha256,source.sampleSeconds]),
   samples.map(sample=>[sample.sourceSha256,sample.file,sample.sha256,sample.sampleSeconds])
  ])).digest('hex'),
  sourceCount:manifest.sources.length,
  board:realpathSync(boardPath),
  generationPaths,
  manifest:realpathSync(manifestPath)
 };
}

export function requireStyleReferenceBoard(){
 const status=styleReferenceStatus();
 if(status.ready&&status.board){return status;}
 if(status.required){throw new Error(status.error||'Style reference pack is required but unavailable.');}
 return status;
}

export function styleReferencePolicy(){
 const status=styleReferenceStatus();
 return {
  required:status.required,
  ready:status.ready,
  fingerprint:status.fingerprint,
  sourceCount:status.sourceCount
 };
}

export function styleReferencePaths(){
 const status=styleReferenceStatus();
 return status.ready&&status.board?[status.board]:[];
}

export function styleReferenceGenerationPaths(limit=7){
 const status=styleReferenceStatus();
 if(!status.ready){return [];}
 const samples=(status.generationPaths??[]).slice(0,Math.max(0,limit));
 if(samples.length){return samples;}
 return status.board?[status.board]:[];
}

export function styleReferenceGenerationInstruction(){
 return 'The uploaded style-only references are separate original reference-film frames or, when one frame is supplied, one compact style board. Use only their shared rendering grammar: sculptural dimensional shapes, matte tactile cloth/skin/wood/metal, subtle brush or painted color blocks, motivated warm/cool practical lighting, coherent atmospheric depth, expressive but restrained mature proportions, and clean cinematic composition. Do not copy any reference character, face, pose, costume, object, location, camera move, title, watermark, subtitle, story beat or brand. Reinterpret that shared visual language for the original Blueprint subject and setting. Generate one coherent frame, never a reference collage, lineup, character sheet, repeated panel or multiple views. No photoreal skin, glossy plastic, toy-store CGI, generic dashboard-like 3D or text overlays.';
}

export function styleReferenceReviewInstruction(){
 return 'The style-only reference board is a mandatory visual-language reference, not an identity reference. Compare the candidate with the board for rendering medium, material finish, shape language, dimensional lighting and cinematic color separation. A glossy plastic/toy look, photorealistic skin, flat generic vector look, or unexplained medium change is a material mismatch even when anatomy and composition are otherwise acceptable. Do not demand that any source character, face, object or location appear in the candidate.';
}
