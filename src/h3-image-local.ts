import {spawn} from 'node:child_process';
import {existsSync,readdirSync,statSync} from 'node:fs';
import {homedir,totalmem} from 'node:os';
import {dirname,join} from 'node:path';
import {productionControlSignal} from './job-control.ts';

export type LocalH3ImageConfig={
 python:string;
 engineRoot:string;
 script:string;
 modelRoot:string;
 textDir:string;
 textConfig:string;
 megapixels:number;
 budgetGb:number;
};
export type LocalH3RestyleConfig={
 python:string;
 engineRoot:string;
 script:string;
 dit:string;
 textDir:string;
 textConfig:string;
 decoder:string;
 lora:string;
 scale:number;
 steps:number;
 megapixels:number;
};

export function localH3ImageEnabled(){
 return process.env.STUDIO_H3_IMAGE_LOWMEM==='1';
}
export function localH3RestyleEnabled(){
 return process.env.STUDIO_H3_RESTYLE==='1';
}
export function isH3ImageAspect(value:string){
 return ['1:1','16:9','9:16','4:3','3:4','21:9'].includes(value);
}

type PhospheneH3Location=string|{
 root?:string;
 version?:string;
 agents?:{cli?:string;python?:string};
};

function h3Executable(root:string){
 return join(root,'minimax-h3-mlx','.venv','bin','python3.11');
}

function validH3AppRoot(root:string){
 return existsSync(h3Executable(root))&&
  existsSync(join(root,'minimax-h3-mlx','scripts','generate_h3_image.py'));
}

function phospheneAppRoot(location?:PhospheneH3Location){
 const explicit=typeof location==='string'?location.trim():'';
 if(explicit){return explicit;}
 const details=typeof location==='string'?undefined:location;
 if(details?.root?.trim()){return details.root;}
 const cli=details?.agents?.cli?.trim();
 if(cli){
  const candidate=dirname(dirname(cli));
  if(validH3AppRoot(candidate)){return candidate;}
 }
 const apps=join(homedir(),'Library','Application Support','Phosphene','app');
 const exact=details?.version?.trim()?join(apps,'v'+details.version):null;
 if(exact&&validH3AppRoot(exact)){return exact;}
 if(existsSync(apps)){
  const versions=readdirSync(apps,{withFileTypes:true})
   .filter(entry=>entry.isDirectory()&&/^v\d+\.\d+\.\d+$/.test(entry.name))
   .map(entry=>entry.name)
   .sort((left,right)=>right.localeCompare(left,undefined,{numeric:true}));
  const installed=versions.map(version=>join(apps,version)).find(validH3AppRoot);
  if(installed){return installed;}
 }
 return exact??join(apps,'v5.0.108');
}

export function localH3ImageConfig(phospheneLocation?:PhospheneH3Location):LocalH3ImageConfig{
 if(!localH3ImageEnabled()){throw new Error('Set STUDIO_H3_IMAGE_LOWMEM=1 to enable the safe streamed H3 Image runner.');}
 const appRoot=phospheneAppRoot(phospheneLocation);
 const engineRoot=process.env.STUDIO_H3_IMAGE_ENGINE_ROOT?.trim()||join(
  appRoot,
  'minimax-h3-mlx'
 );
 const modelBase=process.env.STUDIO_H3_IMAGE_MODEL_BASE?.trim()||join(
  homedir(),'Library','Application Support','Phosphene','models','hailuo-h3','models'
 );
 const megapixels=Number(process.env.STUDIO_H3_IMAGE_MEGAPIXELS||1);
 const budgetGb=Number(process.env.STUDIO_H3_IMAGE_MEMORY_BUDGET_GB||12);
 if(!Number.isFinite(megapixels)||megapixels<.5||megapixels>4){
  throw new Error('STUDIO_H3_IMAGE_MEGAPIXELS must be between 0.5 and 4.');
 }
 if(!Number.isFinite(budgetGb)||budgetGb<6||budgetGb>32){
  throw new Error('STUDIO_H3_IMAGE_MEMORY_BUDGET_GB must be between 6 and 32.');
 }
 const config:LocalH3ImageConfig={
  python:process.env.STUDIO_H3_IMAGE_PYTHON?.trim()||join(engineRoot,'.venv','bin','python3.11'),
  engineRoot,
  script:join(engineRoot,'scripts','generate_h3_image.py'),
  modelRoot:process.env.STUDIO_H3_IMAGE_MODEL_ROOT?.trim()||join(modelBase,'minimax-h3-image'),
  textDir:process.env.STUDIO_H3_IMAGE_TEXT_DIR?.trim()||join(modelBase,'ddalcu-q8'),
  textConfig:process.env.STUDIO_H3_IMAGE_TEXT_CONFIG?.trim()||join(modelBase,'upstream-meta','FL2VA','text_encoder','config.json'),
  megapixels,
  budgetGb
 };
 const required=[
  [config.python,'H3 Image Python'],
  [config.script,'H3 Image runner'],
  [config.modelRoot,'H3 Image weights'],
  [config.textDir,'H3 text encoder'],
  [config.textConfig,'H3 text configuration']
 ] as const;
 for(const [path,label] of required){
  if(!existsSync(path)){throw new Error(`${label} is missing: ${path}`);}
 }
 return config;
}

export function localH3RestyleConfig(phospheneLocation?:PhospheneH3Location):LocalH3RestyleConfig{
 if(!localH3RestyleEnabled()){throw new Error('Set STUDIO_H3_RESTYLE=1 to enable the local H3 Restyle canonical-quality pass.');}
 if(totalmem()/1024**3<58){throw new Error('H3 Restyle needs a 64 GB Apple Silicon Mac; measured peak is 41.9 GB and the desktop must remain responsive.');}
 const appRoot=phospheneAppRoot(phospheneLocation);
 const engineRoot=process.env.STUDIO_H3_IMAGE_ENGINE_ROOT?.trim()||join(appRoot,'minimax-h3-mlx');
 const modelBase=process.env.STUDIO_H3_IMAGE_MODEL_BASE?.trim()||join(
  homedir(),'Library','Application Support','Phosphene','models','hailuo-h3','models'
 );
 const scale=Number(process.env.STUDIO_H3_RESTYLE_SCALE||1);
 if(!Number.isFinite(scale)||scale<.8||scale>1.3){throw new Error('STUDIO_H3_RESTYLE_SCALE must be between 0.8 and 1.3.');}
 const config:LocalH3RestyleConfig={
  python:process.env.STUDIO_H3_IMAGE_PYTHON?.trim()||join(engineRoot,'.venv','bin','python3.11'),
  engineRoot,
  script:process.env.STUDIO_H3_RESTYLE_SCRIPT?.trim()||join(appRoot,'scripts','h3_restyle.py'),
  dit:process.env.STUDIO_H3_RESTYLE_DIT?.trim()||join(modelBase,'deepbeep-pruned-bf16','MiniMax-H3-FL2VA-pruned_bf16.safetensors'),
  textDir:process.env.STUDIO_H3_IMAGE_TEXT_DIR?.trim()||join(modelBase,'ddalcu-q8'),
  textConfig:process.env.STUDIO_H3_IMAGE_TEXT_CONFIG?.trim()||join(modelBase,'upstream-meta','FL2VA','text_encoder','config.json'),
  decoder:process.env.STUDIO_H3_RESTYLE_DECODER?.trim()||join(modelBase,'p-h3-image','vae'),
  lora:process.env.STUDIO_H3_RESTYLE_LORA?.trim()||join(modelBase,'restyle','h3-lora-image-restyle.safetensors'),
  scale,
  steps:16,
  megapixels:1
 };
 const required=[
  [config.python,'H3 Restyle Python'],
  [config.script,'H3 Restyle runner'],
  [config.dit,'H3 BF16 DiT'],
  [config.textDir,'H3 text encoder'],
  [config.textConfig,'H3 text configuration'],
  [config.decoder,'P-H3 image decoder'],
  [config.lora,'H3 Restyle adapter']
 ] as const;
 for(const [path,label] of required){
  if(!existsSync(path)){throw new Error(`${label} is missing: ${path}`);}
 }
 return config;
}

function runH3Python(
 config:Pick<LocalH3ImageConfig,'python'|'engineRoot'>,
 args:string[],
 output:string,
 label:string,
 onProgress:(line:string)=>void
){
 return new Promise<void>((resolve,reject)=>{
  const operation=productionControlSignal(30*60_000);
  const child=spawn(config.python,args,{cwd:config.engineRoot,env:process.env,stdio:['ignore','pipe','pipe']});
  let settled=false;
  let outputTail='';
  const finish=(error?:Error)=>{
   if(settled){return;}
   settled=true;
   operation.dispose();
   if(error){reject(error);}else{resolve();}
  };
  const lineBuffer:{stdout:string;stderr:string}={stdout:'',stderr:''};
  const consume=(kind:'stdout'|'stderr',chunk:Buffer)=>{
   lineBuffer[kind]+=chunk.toString();
   const lines=lineBuffer[kind].split(/\r?\n/);
   lineBuffer[kind]=lines.pop()||'';
   for(const line of lines){
    if(!line.trim()){continue;}
    outputTail=(outputTail+'\n'+line).slice(-12_000);
    if(kind==='stdout'&&(line.startsWith('memory setting:')||line.startsWith('restyle:')||line.trim().startsWith('step ')||line.startsWith('memory: lowmem'))){
     onProgress(line.trim());
    }
   }
  };
  child.stdout.on('data',(chunk:Buffer)=>consume('stdout',chunk));
  child.stderr.on('data',(chunk:Buffer)=>consume('stderr',chunk));
  operation.signal.addEventListener('abort',()=>child.kill('SIGTERM'),{once:true});
  child.once('error',finish);
  child.once('close',code=>{
   const interrupted=operation.controlError()||operation.signal.reason;
   if(interrupted){finish(interrupted as Error);return;}
   if(code!==0){finish(new Error(`${label} exited ${code}: ${outputTail.trim()}`));return;}
   if(!existsSync(output)){finish(new Error(`${label} completed without an output image.`));return;}
   finish();
  });
 });
}

export function runLocalH3Image(
 config:LocalH3ImageConfig,
 prompt:string,
 output:string,
 aspect:string,
 refs:string[],
 seed:number,
 onProgress:(line:string)=>void
){
 if(!isH3ImageAspect(aspect)){throw new Error('Invalid H3 Image aspect ratio.');}
 for(const reference of refs){
  if(!existsSync(reference)||!statSync(reference).isFile()){throw new Error('Missing H3 Image reference: '+reference);}
 }
 const metrics=output+'.metrics.json';
 const args=[
  config.script,prompt,'-o',output,
  '--root',config.modelRoot,
  '--text-dir',config.textDir,
  '--text-config',config.textConfig,
  '--aspect',aspect,
  '--mp',String(config.megapixels),
  '--seed',String(seed),
  '--memory','lowmem',
  '--budget-gb',String(config.budgetGb),
  '--metrics',metrics,
  ...refs.flatMap(reference=>['--reference',reference])
 ];
 return runH3Python(config,args,output,'MiniMax-H3-Image low-memory runner',onProgress);
}

export function runLocalH3Restyle(
 config:LocalH3RestyleConfig,
 prompt:string,
 content:string,
 output:string,
 seed:number,
 onProgress:(line:string)=>void
){
 if(!existsSync(content)||!statSync(content).isFile()){throw new Error('Missing H3 Restyle content image: '+content);}
 const metrics=output+'.metrics.json';
 const args=[
  config.script,prompt,'-o',output,
  '--content',content,
  '--engine-root',config.engineRoot,
  '--dit',config.dit,
  '--text-dir',config.textDir,
  '--text-config',config.textConfig,
  '--decoder',config.decoder,
  '--lora',config.lora,
  '--lora-scale',String(config.scale),
  '--steps',String(config.steps),
  '--mp',String(config.megapixels),
  '--seed',String(seed),
  '--metrics',metrics
 ];
 return runH3Python(config,args,output,'H3 Restyle runner',onProgress);
}
