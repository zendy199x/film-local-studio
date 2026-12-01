import type {Blueprint,Shot} from './contracts.ts';
import {existsSync} from 'node:fs';
/** Select supplemental canonical views without dropping required identity/prop/scene references. */
function supplementalView(framing:string){
    if(/left profile/i.test(framing)){return 'profile-left';}
    if(/right profile/i.test(framing)){return 'profile-right';}
    if(/wide|full.body|establishing/i.test(framing)){return 'body';}
    return null;
}
export function supplementalViewsForCharacter(b:Blueprint,character:string){
 const required=new Set<string>();
 for(const shot of b.shots){
  if(!shot.cast.includes(character)){continue;}
  const view=supplementalView(shot.framing+' '+shot.camera);
  if(view){required.add(view);}
 }
 return [...required].sort((left,right)=>left.localeCompare(right));
}
export function referenceSet(b:Blueprint,s:Shot,base:string[],extra:string[],path:(relative:string)=>string,exists=existsSync){
    const refs=[...new Set([...base,...extra])];
    const view=supplementalView(s.framing+' '+s.camera);
    if(!b.continuity||!view){return refs;}
    for(const id of s.cast){
        if(refs.length>=24){break;}
        const wardrobe=s.direction?.wardrobeIds?.[id];
        if(wardrobe&&wardrobe!==b.continuity.profiles[id]?.initial){continue;}
        const file=path(`assets/${view}-${id}.png`);
        if(exists(file)&&!refs.includes(file)){refs.push(file);}
    }
    return refs;
}
export function referencePacking(inputs:string[],limit=8){
    const refs=[...new Set(inputs)];
    if(limit<2||refs.length<=limit){return {direct:refs,overflow:[]};}
    return {direct:refs.slice(0,limit-1),overflow:refs.slice(limit-1)};
}
/** Planned world snapshots; actual pixels are independently checked by vision QA. */
export function worldSnapshots(b:Blueprint){const props=Object.fromEntries(Object.entries(b.continuity?.props??{}).map(([k,v])=>[k,v.initial]));const wardrobes=Object.fromEntries(Object.entries(b.continuity?.profiles??{}).map(([k,v])=>[k,v.initial]));return b.shots.map(s=>{const d=s.direction;Object.assign(props,d?.propBefore??{});Object.assign(wardrobes,d?.wardrobeIds??{});const before={props:{...props},wardrobes:{...wardrobes}};Object.assign(props,d?.propAfter??{});return {shot:s.id,location:s.location,cast:s.cast,before,after:{props:{...props},wardrobes:{...wardrobes}},startFrame:d?.startFrame??null,endFrame:d?.endFrame??null,emotion:d?.emotion??null,verified:false};});}
