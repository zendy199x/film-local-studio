import {departmentInstructions} from './studio-supervisor.ts';
import {cinematicContract} from './cinematic-plan.ts';
import {continuityContract} from './continuity.ts';
import {readFileSync,writeFileSync} from 'node:fs';
import {ollama} from './vision.ts';
import {validate} from './contracts.ts';
import {blueprintSchema} from './ollama-schemas.ts';
import {ProductionControlRequested} from './job-control.ts';

function soundtrackInstruction(allowYue2:boolean){
 if(allowYue2){
  return '\nYuE2 is explicitly enabled. Return music exactly as {"mode":"yue2","style":"<best-in-class original continuous instrumental score direction>"}. Keep the requested root usage unchanged and never downgrade the score because of usage metadata.';
 }
 return '\nYuE2 is disabled by the user. Return music.mode none; do not invent another music source.';
}

function normalizePlanMusic(result:any,allowYue2:boolean){
 if(!allowYue2){
  if(result.music?.mode==='yue2'){result.music={mode:'none'};}
  return;
 }
 result.music={
  mode:'yue2',
  style:typeof result.music?.style==='string'&&result.music.style.trim()
   ?result.music.style
   :'Best-in-class original continuous cinematic instrumental soundtrack with one evolving motif, no vocals'
 };
}

async function planAttempt(prompt:string,idea:string,correction:string,allowYue2:boolean){
 const result=await ollama(
  prompt+'\nExact JSON example:\n'+readFileSync(new URL('../examples/studio-demo.json',import.meta.url),'utf8')+'\nUser idea:\n'+idea+'\n'+correction,
  [],
  process.env.STUDIO_DIRECTOR_MODEL||'qwen2.5:14b',
  blueprintSchema as unknown as Record<string,unknown>
 );
 normalizePlanMusic(result,allowYue2);
 result.review={mode:'vision',attempts:3,threshold:.75,speech:!!process.env.STUDIO_WHISPER_MODEL};
 const blueprint=validate(result);
 if(!blueprint.continuity){throw new Error('continuity required');}
 return blueprint;
}

export async function planIdea(idea:string,out:string,allowYue2=false){
 const prompt=[
  readFileSync(new URL('../docs/CHATGPT-DIRECTOR.md',import.meta.url),'utf8'),
  continuityContract,
  cinematicContract,
  departmentInstructions,
  soundtrackInstruction(allowYue2)
 ].join('\n\n');
 let correction='';
 for(let index=0;index<3;index++){
  try{
   const blueprint=await planAttempt(prompt,idea,correction,allowYue2);
   writeFileSync(out,JSON.stringify(blueprint,null,2));
   return blueprint;
  }catch(error){
   if(error instanceof ProductionControlRequested){throw error;}
   correction='Previous plan invalid: '+String(error)+'; regenerate entire valid document.';
  }
 }
 throw new Error('Director failed validation after three attempts. Use ChatGPT blueprint instead.');
}
