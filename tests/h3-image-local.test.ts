import assert from 'node:assert/strict';
import test from 'node:test';
import {mkdirSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir,totalmem} from 'node:os';
import {dirname,join} from 'node:path';
import {isH3ImageAspect,localH3ImageConfig,localH3RestyleConfig} from '../src/h3-image-local.ts';

function restoreEnvironment(values:Record<string,string|undefined>){
 return ()=>{
  for(const [key,value] of Object.entries(values)){
   if(value===undefined){delete process.env[key];}
   else{process.env[key]=value;}
  }
 };
}

test('local H3 image and restyle runners require verified installed paths',()=>{
 const root=mkdtempSync(join(tmpdir(),'studio-h3-image-'));
 const engine=join(root,'engine');
 const models=join(root,'models');
 const paths=[
  join(engine,'.venv','bin','python3.11'),
  join(engine,'scripts','generate_h3_image.py'),
  join(root,'scripts','h3_restyle.py'),
  join(models,'deepbeep-pruned-bf16','MiniMax-H3-FL2VA-pruned_bf16.safetensors'),
  join(models,'upstream-meta','FL2VA','text_encoder','config.json'),
  join(models,'p-h3-image','vae','config.json'),
  join(models,'restyle','h3-lora-image-restyle.safetensors')
 ];
 for(const path of paths){
  mkdirSync(dirname(path),{recursive:true});
  writeFileSync(path,path.endsWith('.json')?'{}':'fixture');
 }
 mkdirSync(join(models,'minimax-h3-image'),{recursive:true});
 mkdirSync(join(models,'ddalcu-q8'),{recursive:true});
 const keys=[
  'STUDIO_H3_IMAGE_LOWMEM','STUDIO_H3_RESTYLE','STUDIO_H3_IMAGE_ENGINE_ROOT',
  'STUDIO_H3_IMAGE_MODEL_BASE','STUDIO_H3_IMAGE_PYTHON','STUDIO_H3_IMAGE_TEXT_DIR',
  'STUDIO_H3_IMAGE_TEXT_CONFIG','STUDIO_H3_RESTYLE_SCRIPT','STUDIO_H3_RESTYLE_DIT',
  'STUDIO_H3_RESTYLE_DECODER','STUDIO_H3_RESTYLE_LORA','STUDIO_H3_RESTYLE_SCALE'
 ];
 const previous=Object.fromEntries(keys.map(key=>[key,process.env[key]]));
 const restore=restoreEnvironment(previous);
 try{
  process.env.STUDIO_H3_IMAGE_LOWMEM='1';
  process.env.STUDIO_H3_RESTYLE='1';
  process.env.STUDIO_H3_IMAGE_ENGINE_ROOT=engine;
  process.env.STUDIO_H3_IMAGE_MODEL_BASE=models;
  process.env.STUDIO_H3_IMAGE_PYTHON=paths[0];
  process.env.STUDIO_H3_IMAGE_TEXT_DIR=join(models,'ddalcu-q8');
  process.env.STUDIO_H3_IMAGE_TEXT_CONFIG=paths[4];
  process.env.STUDIO_H3_RESTYLE_SCRIPT=paths[2];
  process.env.STUDIO_H3_RESTYLE_DIT=paths[3];
  process.env.STUDIO_H3_RESTYLE_DECODER=join(models,'p-h3-image','vae');
  process.env.STUDIO_H3_RESTYLE_LORA=paths[6];
  process.env.STUDIO_H3_RESTYLE_SCALE='1';
  assert.equal(localH3ImageConfig(root).megapixels,1);
  const discoveredRoot=mkdtempSync(join(root,'app-v'));
  const discoveredEngine=join(discoveredRoot,'minimax-h3-mlx');
  mkdirSync(join(discoveredEngine,'.venv','bin'),{recursive:true});
  mkdirSync(join(discoveredEngine,'scripts'),{recursive:true});
  writeFileSync(join(discoveredEngine,'.venv','bin','python3.11'),'fixture');
  writeFileSync(join(discoveredEngine,'scripts','generate_h3_image.py'),'fixture');
  process.env.STUDIO_H3_IMAGE_ENGINE_ROOT='';
  const discovered=localH3ImageConfig({agents:{cli:join(discoveredRoot,'agents','phosphene_cli.py')}});
  assert.equal(discovered.engineRoot,discoveredEngine);
  assert.equal(isH3ImageAspect('16:9'),true);
  assert.equal(isH3ImageAspect('1920:1080'),false);
  if(totalmem()/1024**3>=58){assert.equal(localH3RestyleConfig(root).scale,1);}
 }finally{
  restore();
  rmSync(root,{recursive:true,force:true});
 }
});
