import {validate, dialogueContract} from './contracts.ts';
import type {Blueprint} from './contracts.ts';
import {ollama} from './vision.ts';
import {revisionProposalSchema} from './ollama-schemas.ts';
export const editable=['framing','camera','action','lighting','sound','soundMode','dialogue','direction','referenceIds','endKeyframe','motionExpected','cinematic'] as const;
export function revisionPrompt(b:Blueprint,shotId:string,comment:string){
    if(!b.shots.some(shot=>shot.id===shotId)){throw new Error('Unknown shot');}
    if(typeof comment!=='string'||!comment.trim()||comment.length>4000){throw new Error('Comment required (1–4000 characters)');}
    return `You are a film editor. Return only a JSON object with a patch object containing changes to the selected shot. Allowed fields: ${editable.join(', ')}. For music gain update direction.musicGain, preserving all other direction fields. For dialogue preserve speaker identity, provide English text and Vietnamese translation, fit duration. Preserve cast, wardrobe, location, shot duration, story beats, prop state and style; do not change other shots. Use soundMode regenerate only for non-dialogue shots. If the request needs changes elsewhere, explain in a note and return an empty patch. Never invent file paths. ${dialogueContract}\nFull blueprint: ${JSON.stringify(b)}\nSelected shot: ${shotId}\nUser feedback: ${comment}`;
}
export function applyRevision(b:Blueprint,shotId:string,proposal:any,newId:string){
    const patch=proposal?.patch;
    if(!patch||typeof patch!=='object'||Array.isArray(patch)||!Object.keys(patch).length){throw new Error('Nonempty patch required');}
    const changedFields=Object.keys(patch);
    if(changedFields.some(key=>!editable.includes(key as typeof editable[number]))){throw new Error('Patch contains locked fields');}
    const index=b.shots.findIndex(shot=>shot.id===shotId);
    if(index<0){throw new Error('Unknown shot');}
    const old=b.shots[index];
    const next={...old,...patch};
    if(Object.hasOwn(patch,'direction')){
        if(!patch.direction||typeof patch.direction!=='object'){throw new Error('Direction cannot be removed');}
        const locked=['beat','wardrobeIds','propBefore','propAfter','propTransitions','matchPrevious','wardrobeChangeReason'] as const;
        for(const key of locked){
            const oldValue=(old.direction as Record<string,unknown>|undefined)?.[key];
            if(JSON.stringify(oldValue)!==JSON.stringify(patch.direction[key])){throw new Error('Locked continuity field: '+key);}
        }
    }
    if(next.dialogue&&old.dialogue&&next.dialogue.speaker!==old.dialogue.speaker){throw new Error('Speaker identity locked');}
    const shots=b.shots.map((shot,shotIndex)=>shotIndex===index?next:shot);
    return validate({...b,id:newId,revisionOf:b.id,revision:{parent:b.id,shot:shotId,changedFields,instruction:proposal.note||undefined},shots});
}
export async function proposeRevision(b:Blueprint,shotId:string,comment:string){return ollama(revisionPrompt(b,shotId,comment),[],process.env.STUDIO_DIRECTOR_MODEL||'qwen2.5:14b',revisionProposalSchema as unknown as Record<string,unknown>);}
