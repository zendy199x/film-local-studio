import {readFileSync} from 'node:fs';
import {validate} from './contracts.ts';
import type {Blueprint} from './contracts.ts';
export type FilmBrief={narrativeIntent?:string;editingIntent?:string;audienceIntent?:string;performance?:string;cameraLanguage?:string;continuityIntent?:string;title:string;durationSeconds:number;genre:string;visualStyle:string;characters:string;locations:string;dialogue:'english'|'none';sound:string;direction:string;usage:'personal'|'commercial';allowYue2:boolean};
export function defaultFilmBrief():FilmBrief {return JSON.parse(readFileSync(new URL('./film-preset.json',import.meta.url),'utf8')) as FilmBrief;}
export function parseFilmBrief(value:unknown):FilmBrief|undefined{
 if(value===undefined||value===null){return undefined;}
 if(typeof value!=='object'||Array.isArray(value)){throw new TypeError('Invalid film brief');}
 const v=value as Record<string,unknown>;
 const field=(k:string,max=3000)=>{const x=v[k]??'';if(typeof x!=='string'||x.length>max){throw new Error('Invalid brief field: '+k);}return x.trim();};
 const d=v.durationSeconds;if(typeof d!=='number'||!Number.isInteger(d)||d<3||d>300){throw new Error('Film duration must be a whole number from 3 to 300 seconds');}
 if((v.dialogue!=='english'&&v.dialogue!=='none')||(v.usage!=='personal'&&v.usage!=='commercial')){throw new Error('Invalid brief dialogue or usage');}
 if(typeof v.allowYue2!=='boolean'){throw new TypeError('YuE2 preference must be boolean');}
 return {narrativeIntent:field('narrativeIntent'),editingIntent:field('editingIntent'),audienceIntent:field('audienceIntent'),performance:field('performance'),cameraLanguage:field('cameraLanguage'),continuityIntent:field('continuityIntent'),title:field('title',150),durationSeconds:d,genre:field('genre',150),visualStyle:field('visualStyle'),characters:field('characters'),locations:field('locations'),dialogue:v.dialogue as FilmBrief['dialogue'],sound:field('sound'),direction:field('direction'),usage:v.usage as FilmBrief['usage'],allowYue2:v.allowYue2};
}
export function assertBrief(b:Blueprint,value:unknown){const f=parseFilmBrief(value);if(!f){return;}
 if(b.usage!==f.usage){throw new Error(`Blueprint: usage mismatch — JSON usage=${b.usage}; Film Brief usage=${f.usage}. Choose the actual intended use before continuing.`);}
 if(f.dialogue==='none'&&b.shots.some(s=>s.dialogue)){throw new Error('Blueprint: Film brief requests no dialogue');}
 if(b.music.mode==='yue2'&&!f.allowYue2){throw new Error('Blueprint: YuE2 is not authorized by the film brief');}
}

// Creative duration is advisory; technical shot/frame and total limits remain in validate().
export function durationGuidance(target:number){return {target,min:Math.max(3,Math.floor(target*.8)),max:Math.ceil(target*1.2)};}
export function briefDuration(b:Blueprint,value:unknown){const f=parseFilmBrief(value);if(!f){return undefined;}const actual=b.shots.reduce((a,s)=>a+Math.round(s.seconds*b.fps),0)/b.fps;const range=durationGuidance(f.durationSeconds);return {...range,actual,withinTarget:actual>=range.min&&actual<=range.max};}

// Explicit user action only. Preserve creative content while changing the metadata.
export function alignBlueprintUsage(input:unknown,value:unknown):Blueprint {
 const f=parseFilmBrief(value);if(!f){throw new Error('Blueprint: Film Brief is required to align usage');}
 const b=validate(structuredClone(input));
 if(b.music.mode==='yue2'&&!f.allowYue2){throw new Error('Blueprint: Cannot align usage while YuE2 remains disabled in the Film Brief. Enable the soundtrack toggle or revise music explicitly.');}
 const candidate=validate({...b,usage:f.usage});assertBrief(candidate,f);return candidate;
}

// Nonblank editable Film Brief style is authoritative at browser import. Blank delegates to JSON.
export function applyBriefStyle(b:Blueprint,value:unknown):Blueprint {
 const f=parseFilmBrief(value);return f?.visualStyle?{...b,style:f.visualStyle}:b;
}

export function applyBriefMusic(b:Blueprint,value:unknown,allowYue2Override?:boolean):Blueprint {
 const f=parseFilmBrief(value);
 const useYue2=allowYue2Override??f?.allowYue2===true;
 if(!useYue2||b.music.mode==='file'){return b;}
 const style=typeof b.music.style==='string'&&b.music.style.trim()
  ?b.music.style.trim()
  :f?.sound.trim()||'Best-in-class original continuous cinematic instrumental soundtrack, one evolving motif, no vocals, dialogue-forward mix';
 return {
  ...b,
  music:{mode:'yue2',style}
 };
}

export function usesYuE2(value:unknown){
 const f=parseFilmBrief(value);
 return Boolean(f?.allowYue2);
}
