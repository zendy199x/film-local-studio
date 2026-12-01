// Only editable UI fields are stored. Drafts may contain incomplete/invalid screenplay JSON.
const textFields=['idea','filmTitle','duration','genre','visualStyle','briefCharacters','briefLocations','dialogue','briefSound','briefDirection','cameraLanguage','performance','continuityIntent','narrativeIntent','editingIntent','audienceIntent','usage','size','fps','subs','quality','mediaRoute','upscaleMethod','takeCount','executionProfile','paste','planId','revFolder','revComment','revPatch'] as const;
const boolFields=['consent','matchBrief','autoRefreshModels','planOnly'] as const;
export type StudioDraft={version:1;savedAt:string;fields:Record<string,string|boolean>};
export function validateDraft(input:unknown):StudioDraft{
 if(!input||typeof input!=='object'||Array.isArray(input)){throw new Error('Invalid draft');}
 const d=input as Record<string,unknown>;if(d.version!==1||typeof d.savedAt!=='string'||!Number.isFinite(Date.parse(d.savedAt))||!d.fields||typeof d.fields!=='object'||Array.isArray(d.fields)){throw new Error('Invalid draft version or timestamp');}
 const source=d.fields as Record<string,unknown>,fields:StudioDraft['fields']={};
 for(const key of textFields){if(Object.hasOwn(source,key)){if(typeof source[key]!=='string'){throw new TypeError('Invalid draft field: '+key);}fields[key]=source[key];}}
 for(const key of boolFields){if(Object.hasOwn(source,key)){if(typeof source[key]!=='boolean'){throw new TypeError('Invalid draft field: '+key);}fields[key]=source[key];}}
 return {version:1,savedAt:d.savedAt,fields};
}
