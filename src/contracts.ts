import {validateCinematicPlan,cinematicDirection,soundDirection} from './cinematic-plan.ts';
import type {CinematicPlan} from './cinematic-plan.ts';
import {lockedArtDirection} from './art-direction.ts';
import {isOutputSize} from './output.ts';
import {cinematicEnabled,cinematicStill,cinematicMotion} from './cinematic.ts';
import {checkContinuity, continuityPrompt} from './continuity.ts';
import type {Continuity, Direction} from './continuity.ts';
export type Character = {
    id: string;
    description: string;
    voice: string;
};
export type Location = {
    id: string;
    description: string;
};
export type ReferenceKind = 'image' | 'video' | 'audio';
export type ReferenceRole = 'character' | 'wardrobe' | 'location' | 'prop' | 'style' | 'first_frame' | 'end_frame' | 'motion' | 'depth' | 'pose' | 'canny' | 'segmentation' | 'voice' | 'audio';
export type ReferenceAsset = {
    id: string;
    kind: ReferenceKind;
    role: ReferenceRole;
    description: string;
    file: string;
    character?: string;
    location?: string;
    wardrobe?: string;
    rights: {
        basis: 'owned' | 'licensed' | 'public-domain' | 'generated';
        confirmed: boolean;
        source?: string;
    };
};
export const audioProfiles=['action','drama','balanced'] as const;
export type AudioProfile=typeof audioProfiles[number];
export type Shot = {
    cinematic?: CinematicPlan;
    referenceIds?: string[];
    endKeyframe?: boolean; // H3 non-dialogue only
    motionExpected?: boolean; // reject extended freeze when explicitly moving
    h3Speed?: 'auto'|'best'|'flex'|'tristep'|'turbo';
    direction?: Direction;
    soundMode?: 'native' | 'regenerate' | 'silent';
    id: string;
    seconds: number;
    cast: string[];
    location: string;
    wardrobe: string;
    framing: string;
    camera: string;
    action: string;
    lighting: string;
    sound: string;
    engine: 'h3' | 'ltx';
    dialogue?: {
        speaker: string;
        text: string;
        translation: string;
        style: string;
        lead: number;
    };
    cues?: {
        file: string;
        at: number;
        gain: number;
        duration: number;
    }[];
};
export type Blueprint = {
    schemaVersion: 1;
    mediaRoute?: 'auto'|'phosphene'|'wan'|'multi';
    upscaleMethod?: 'lanczos'|'ai'|'auto';
    takeCount?: 1|2|3;
    revisionOf?: string;
    revision?: {
        parent: string;
        shot?: string;
        changedFields?: string[];
        instruction?: string;
    };
    sequence?: {
        mode: 'auto' | 'native' | 'per-shot';
        maxShots?: 2 | 3 | 4;
    };
    references?: ReferenceAsset[];
    compliance?: {
        region?: string;
        annualRevenue?: 'under-10m-usd' | '10m-usd-or-more' | 'unknown';
        aiDisclosureAccepted?: boolean;
        licenceReviewAccepted?: boolean;
    };
    continuity?: Continuity;
    audioProfile?: AudioProfile;
    review?: { mode: 'technical' | 'vision'; attempts: number; threshold: number; speech?: boolean };
    id: string;
    title: string;
    style: string;
    fps: 24 | 30 | 60 | 120;
    subtitles?: 'none' | 'en' | 'vi' | 'both';
    width: number;
    height: number;
    imageEngine: 'flux3' | 'h3image' | 'mflux' | 'auto';
    quality: 'draft' | 'standard' | 'high';
    usage: 'personal' | 'commercial';
    characters: Character[];
    locations: Location[];
    shots: Shot[];
    music: {
        mode: 'none' | 'file' | 'yue2';
        file?: string;
        style?: string;
        nonCommercialAccepted?: boolean;
        rights?: {
            basis: 'owned' | 'licensed';
            confirmed: boolean;
            source?: string;
        };
    };
};
export const characterVoices=['ryan', 'aiden', 'serena', 'vivian', 'uncle_fu', 'dylan', 'eric', 'ono_anna', 'sohee'] as const;
const voices = new Set<string>(characterVoices);
export const dialogueStyles = ['natural', 'warm', 'excited', 'deadpan', 'dramatic', 'whisper', 'sad', 'angry'] as const;
export const dialogueContract = `Dialogue contract: omit dialogue for a silent shot. Otherwise dialogue is ONE object with all five keys: speaker (exact ID in that shot's cast), text (nonempty English line), translation (nonempty Vietnamese translation even when subtitles are off), style (one of ${dialogueStyles.join(', ')}), lead (numeric seconds, 0 through shot.seconds minus 0.5). Select the delivery style to express direction.emotion, not a generic neutral reading, and leave a quiet facial-reaction beat around the line. No emotion aliases, no multiple speakers per shot. At most 3.5 words per remaining second, preferably 2–2.5. Use soundMode native and do not enable endKeyframe for speaking shots.`;
export const referenceContract = `Optional root references are a role-tagged multimodal manifest, maximum 50 assets. Each asset has id, kind (image/video/audio), role (character, wardrobe, location, prop, style, first_frame, end_frame, motion, depth, pose, canny, segmentation, voice, audio), description, relative file path, and rights.basis/confirmed copied from operator-supplied metadata. A shot selects assets through referenceIds. Image roles are compiled into reference-conditioned still generation; first_frame/end_frame become explicit anchors. Video/audio control assets remain local and are only submitted through an explicitly configured compatible adapter, never guessed or uploaded to an unsupported API. Do not invent references or source metadata.`;
export const sequenceContract = `Optional root sequence controls native chaining: {"mode":"auto","maxShots":4}. auto uses a capability-checked local strategy and safely falls back to per-shot generation; native blocks rather than silently falls back when the requested native strategy is unavailable; per-shot disables native grouping. Native groups are still split into per-shot candidates and pass the same vision, motion, audio and boundary gates.`;
function normalizeDialogue(s: any) {
    // Only normalize unambiguous representations; never invent speech, speaker, translation or timing.
    if(s.dialogue===undefined) {return s;}
    const raw=s.dialogue;
    if(raw===null || (Array.isArray(raw)&&raw.length===0)){const {dialogue: _,...rest}=s;return rest;}
    const d=Array.isArray(raw)&&raw.length===1?raw[0]:raw;
    if(!d||typeof d!=='object'||Array.isArray(d)){return {...s,dialogue:d};}
    return {...s,dialogue:{...d,style:typeof d.style==='string'?d.style.trim().toLowerCase():d.style}};
}
function req(ok: unknown, msg: string): asserts ok { if (!ok)
    {throw new Error('Blueprint: ' + msg);} }
const id = (x: unknown) => typeof x === 'string' && /^[a-z0-9][a-z0-9_-]{0,63}$/.test(x);
const text = (x: unknown) => typeof x === 'string' && x.trim().length > 0 && x.length < 6000;
const num = (x: unknown, min: number, max: number) => typeof x === 'number' && Number.isFinite(x) && x >= min && x <= max;
const relativeFile = (x: unknown) => typeof x === 'string' && x.trim().length > 0 && x.length < 1000 && !x.startsWith('/') && !x.includes('\\') && !x.split('/').includes('..');
const imageRoles = new Set<ReferenceRole>(['character','wardrobe','location','prop','style','first_frame','end_frame','depth','pose','canny','segmentation']);
const referenceRoles = new Set<ReferenceRole>(['character','wardrobe','location','prop','style','first_frame','end_frame','motion','depth','pose','canny','segmentation','voice','audio']);

function validateRootOptions(b:any){
    req(b.mediaRoute===undefined||['auto','phosphene','wan','multi'].includes(b.mediaRoute),'invalid media route');
    req(b.upscaleMethod===undefined||['lanczos','ai','auto'].includes(b.upscaleMethod),'invalid upscale method');
    req(b.takeCount===undefined||[1,2,3].includes(b.takeCount),'invalid take count');
    req(b.revisionOf===undefined||id(b.revisionOf)&&b.revisionOf!==b.id,'invalid revision parent');
    req([24, 30, 60, 120].includes(b.fps) && isOutputSize(b.width,b.height), 'unsupported output size/fps');
    req(b.subtitles===undefined || ['none','en','vi','both'].includes(b.subtitles), 'invalid subtitle mode');
    req(['flux3', 'h3image', 'mflux', 'auto'].includes(b.imageEngine) && ['draft', 'standard', 'high'].includes(b.quality) && ['personal', 'commercial'].includes(b.usage), 'invalid engine, quality or usage');
}

function validateRevision(b:any){
    if(b.revision!==undefined){
        req(b.revision&&typeof b.revision==='object'&&!Array.isArray(b.revision)&&id(b.revision.parent)&&b.revision.parent!==b.id,'invalid revision lineage');
        if(b.revision.shot!==undefined){req(id(b.revision.shot),'invalid revision lineage shot');}
        if(b.revision.changedFields!==undefined){req(Array.isArray(b.revision.changedFields)&&b.revision.changedFields.every((x:any)=>text(x)&&x.length<=80),'invalid revision changed fields');}
        if(b.revision.instruction!==undefined){req(text(b.revision.instruction)&&b.revision.instruction.length<=4000,'invalid revision instruction');}
    }
}

function validateSequenceOption(b:any){
    if(b.sequence!==undefined){req(b.sequence&&typeof b.sequence==='object'&&!Array.isArray(b.sequence)&&['auto','native','per-shot'].includes(b.sequence.mode)&&(b.sequence.maxShots===undefined||[2,3,4].includes(b.sequence.maxShots)),'invalid sequence mode');}
}

function validateCompliance(b:any){
    if(b.compliance!==undefined){
        req(b.compliance&&typeof b.compliance==='object'&&!Array.isArray(b.compliance),'invalid compliance');
        if(b.compliance.region!==undefined){req(typeof b.compliance.region==='string'&&/^[A-Z]{2}$/.test(b.compliance.region),'compliance region must be ISO 3166-1 alpha-2 uppercase');}
        if(b.compliance.annualRevenue!==undefined){req(['under-10m-usd','10m-usd-or-more','unknown'].includes(b.compliance.annualRevenue),'invalid annual revenue band');}
        for(const k of ['aiDisclosureAccepted','licenceReviewAccepted'] as const){if(b.compliance[k]!==undefined){req(typeof b.compliance[k]==='boolean','invalid '+k);}}
    }
}

function validateCollections(b:any){
    for (const [key, arr] of [['characters', b.characters], ['locations', b.locations], ['shots', b.shots]] as const) {
        req(Array.isArray(arr) && arr.length > 0 && arr.length <= 100, key + ' length 1..100');
        req(arr.every(x => x && id(x.id)), key + ' ids');
        req(new Set(arr.map(x => x.id)).size === arr.length, key + ' duplicate id');
    }
    for (const character of b.characters){
        req(text(character.description),`character ${character.id} description is required and must be nonblank`);
        req(typeof character.voice==='string'&&voices.has(character.voice),`character ${character.id} voice is required and must be exactly one of: ${characterVoices.join(', ')}`);
        const extra=Object.keys(character).filter(key=>!['id','description','voice'].includes(key));
        req(!extra.length,`character ${character.id} has unsupported fields: ${extra.join(', ')}`);
    }
    for (const location of b.locations){req(text(location.description), 'location description: ' + location.id);}
}

function validateReferenceAsset(b:any,r:any){
    req(['image','video','audio'].includes(r.kind)&&referenceRoles.has(r.role),r.id+' kind/role');
    req(text(r.description)&&relativeFile(r.file),r.id+' description/file must be a relative local path');
    req(r.rights&&typeof r.rights==='object'&&!Array.isArray(r.rights)&&['owned','licensed','public-domain','generated'].includes(r.rights.basis)&&r.rights.confirmed===true&&(r.rights.source===undefined||text(r.rights.source)),r.id+' rights must be explicitly confirmed');
    req((r.kind==='audio')===['voice','audio'].includes(r.role),r.id+' audio kind/role mismatch');
    req(r.kind!=='video'||['motion','depth','pose','canny','segmentation'].includes(r.role),r.id+' invalid video role');
    req(r.kind!=='image'||imageRoles.has(r.role),r.id+' invalid image role');
    if(r.character!==undefined){req(b.characters.some((character:any)=>character.id===r.character),r.id+' unknown character');}
    if(r.location!==undefined){req(b.locations.some((location:any)=>location.id===r.location),r.id+' unknown location');}
    if(r.role==='wardrobe'){req(r.kind==='image'&&typeof r.character==='string'&&typeof r.wardrobe==='string',r.id+' wardrobe requires character and wardrobe');}
    if(r.role==='voice'){req(typeof r.character==='string',r.id+' voice requires character');}
}

function validateReferences(b:any){
    if(b.references!==undefined){
        req(Array.isArray(b.references)&&b.references.length<=50,'references max 50');
        req(b.references.every((r:any)=>r&&id(r.id)),'reference ids');
        req(new Set(b.references.map((r:any)=>r.id)).size===b.references.length,'duplicate reference id');
        for(const reference of b.references){validateReferenceAsset(b,reference);}
        for(const c of b.characters){for(const r of b.references.filter((r:any)=>r.role==='wardrobe'&&r.character===c.id)){
            req(!!b.continuity?.profiles?.[c.id]?.wardrobes?.[r.wardrobe],r.id+' unknown wardrobe for '+c.id);
        }}
    }
}

function validateShotReferences(b:any,s:Shot){
    if(s.referenceIds===undefined){return;}
    req(Array.isArray(s.referenceIds)&&s.referenceIds.length<=12&&new Set(s.referenceIds).size===s.referenceIds.length&&s.referenceIds.every(referenceId=>typeof referenceId==='string'&&(b.references??[]).some((reference:any)=>reference.id===referenceId)),s.id+' referenceIds');
    const references=s.referenceIds.map(referenceId=>(b.references??[]).find((reference:any)=>reference.id===referenceId));
    req(references.filter((reference:any)=>reference.role==='first_frame').length<=1,s.id+' has multiple first_frame references');
    req(references.filter((reference:any)=>reference.role==='end_frame').length<=1,s.id+' has multiple end_frame references');
    req(!references.some((reference:any)=>reference.role==='end_frame')||s.endKeyframe===true,s.id+' end_frame reference requires endKeyframe');
    const stillCount=references.filter((reference:any)=>reference.kind==='image').length;
    req(stillCount+s.cast.length+1+Object.keys(s.direction?.propBefore??{}).length<=24,s.id+' requires too many canonical references; simplify cast/props to 24 or fewer');
}

function validateDialogue(b:any,s:Shot){
    if(s.dialogue===undefined){return;}
    const dialogue=s.dialogue;
    const at=s.id+'.dialogue';
    req(dialogue&&typeof dialogue==='object'&&!Array.isArray(dialogue),at+' must be one object (one visible speaker per shot); omit for no speech');
    req(typeof dialogue.speaker==='string'&&s.cast.includes(dialogue.speaker),at+'.speaker must be an exact character ID in this shot cast: '+(s.cast.join(', ')||'(empty cast)'));
    req(text(dialogue.text),at+'.text must contain the spoken English line (nonempty string)');
    req(text(dialogue.translation),at+'.translation must contain the Vietnamese translation (nonempty string, even when subtitles are off)');
    req(dialogueStyles.includes(dialogue.style as typeof dialogueStyles[number]),at+'.style must be one of: '+dialogueStyles.join(', '));
    req(num(dialogue.lead,0,s.seconds-.5),at+'.lead must be a number in seconds between 0 and '+(s.seconds-.5));
    req(dialogue.text.trim().split(/\s+/).length<=(s.seconds-dialogue.lead)*3.5,at+'.text dialogue too long for the available speaking time; shorten the line or adjust shot timing and continuity');
}

function validateCues(s:Shot){
    if(s.cues===undefined){return;}
    req(Array.isArray(s.cues)&&s.cues.length<=10,s.id+' cues');
    for(const cue of s.cues){
        req(text(cue.file)&&num(cue.at,0,s.seconds)&&num(cue.gain,0,1)&&num(cue.duration,.05,s.seconds-cue.at),s.id+' bad cue');
    }
}

function validateShotOptions(s:Shot){
    if(s.endKeyframe!==undefined){req(typeof s.endKeyframe==='boolean'&&(!s.endKeyframe||(s.engine==='h3'&&!s.dialogue&&[3,5,10].includes(s.seconds)&&!!s.direction?.endFrame&&(!s.h3Speed||['auto','best'].includes(s.h3Speed)))),s.id+' endKeyframe requires H3 Best-compatible policy, 3/5/10 seconds, endFrame and no dialogue');}
    if(s.motionExpected!==undefined){req(typeof s.motionExpected==='boolean',s.id+' motionExpected must be boolean');}
    if(s.h3Speed!==undefined){req(s.engine==='h3'&&['auto','best','flex','tristep','turbo'].includes(s.h3Speed)&&(!s.dialogue||['auto','best'].includes(s.h3Speed)),s.id+' H3 speed incompatible');}
    if(s.soundMode!==undefined){req(['native','regenerate','silent'].includes(s.soundMode)&&(!s.dialogue||s.soundMode==='native'),s.id+' soundMode incompatible with dialogue');}
}

function validateShot(b:any,s:Shot){
        req(num(s.seconds, 1, 10) && Math.abs(s.seconds * b.fps - Math.round(s.seconds * b.fps)) < 1e-6, s.id + ' duration 1..10, frame aligned');
        req(Array.isArray(s.cast)&&new Set(s.cast).size===s.cast.length&&s.cast.every(character=>b.characters.some((item:any)=>item.id===character)),s.id+' unknown cast');
        req(b.locations.some((location:any)=>location.id===s.location),s.id+' unknown location');
        for(const key of ['wardrobe','framing','camera','action','lighting','sound'] as const){req(text(s[key]),s.id+' missing '+key);}
        req(['h3', 'ltx'].includes(s.engine), s.id + ' engine');
        validateShotReferences(b,s);
        validateShotOptions(s);
        validateDialogue(b,s);
        validateCues(s);
}

function validateMusic(b:any){
    req(b.shots.reduce((n: number, s: Shot) => n + s.seconds, 0) <= 600, 'max 600s');
    req(b.music && ['none', 'file', 'yue2'].includes(b.music.mode), 'music mode');
    if (b.music.mode === 'file'){req(text(b.music.file), 'music file');}
    if (b.music.mode === 'yue2'){req(text(b.music.style), 'YuE2 requires a nonblank original music style');}
}

function validateReviewAndAudio(b:any){
    if(b.audioProfile!==undefined){
        req(audioProfiles.includes(b.audioProfile as AudioProfile),'audioProfile must be exactly one of: '+audioProfiles.join(', '));
    }
    if(b.review){req(['technical','vision'].includes(b.review.mode)&&Number.isInteger(b.review.attempts)&&num(b.review.attempts,1,3)&&num(b.review.threshold,0.5,1)&&(b.review.speech===undefined||typeof b.review.speech==='boolean'),'review config');}
}

function validateShotCinematic(b:any,shot:Shot){
    validateCinematicPlan(shot);
    if(shot.cinematic&&shot.cinematic.transition!=='cut'){req(!!b.continuity,shot.id+' cinematic continuation requires continuity ledger');}
    if(!b.continuity||!shot.cinematic){return;}
    const matchReference=shot.direction?.matchPrevious&&shot.cinematic.transition!=='continuous'?1:0;
    const references=shot.cast.length+1+Object.keys(shot.direction?.propBefore??{}).length+(shot.endKeyframe?1:matchReference);
    req(references<=24,shot.id+' exceeds 24 canonical references; simplify cast/props');
}

function validateContinuousShot(b:any,index:number,shot:Shot){
    if(shot.cinematic?.transition!=='continuous'){return;}
    const previous=b.shots[index-1];
    req(!!b.continuity&&!!previous&&previous.engine===shot.engine&&previous.camera===shot.camera&&previous.framing===shot.framing&&previous.lighting===shot.lighting&&previous.direction?.endFrame===shot.direction?.startFrame,shot.id+' continuous requires same engine/camera/framing/lighting and exact prior endFrame');
}

function validateCinematicRelations(b:any){
    for(const shot of b.shots){validateShotCinematic(b,shot);}
    for(const [index,shot] of b.shots.entries()){validateContinuousShot(b,index,shot);}
}

export function validate(raw: any): Blueprint {
    req(raw?.schemaVersion===1&&id(raw.id)&&text(raw.title)&&text(raw.style),'schemaVersion=1, id, title, style required');
    validateRootOptions(raw);
    validateRevision(raw);
    validateSequenceOption(raw);
    validateCompliance(raw);
    validateCollections(raw);
    validateReferences(raw);
    const b:any={...raw,shots:raw.shots.map(normalizeDialogue)};
    for(const shot of b.shots){validateShot(b,shot);}
    validateMusic(b);
    validateReviewAndAudio(b);
    validateCinematicRelations(b);
    checkContinuity(b);
    return b;
}
export const aspect = (b: Blueprint) => b.width > b.height ? '16:9' : '9:16';
export function shotPrompts(b: Blueprint, s: Shot) {
    const people=s.cast.map(id=>b.characters.find(character=>character.id===id)!.description).join('; ');
    const place=b.locations.find(location=>location.id===s.location)!.description;
    const wardrobe=s.direction?'use exact wardrobe below':s.wardrobe;
    const cinematicStillText=cinematicEnabled()?cinematicStill:'';
    const artifactGuard='Keep exact anatomy and object count throughout: no extra or missing limbs, fingers, ears, tails, eyes, teeth, accessories, props, people or background objects. No face/body swapping, elastic morphing, duplicated features, detached contact, impossible joints, melting surfaces, texture crawling, flicker, ghosting, random text or accidental watermarks.';
    const invariants=[lockedArtDirection(b.style),`Location: ${place}.`,`Cast: ${people||'no people'}.`,`Wardrobe: ${wardrobe}.`,continuityPrompt(b,s),`Lighting: ${s.lighting}.`,'Preserve identity, costume and geography. No logos, captions or watermarks.',artifactGuard,cinematicStillText].filter(Boolean).join(' ');
    const lens=s.cinematic?`Equivalent lens ${s.cinematic.lensMm}mm, focus ${s.cinematic.focus}.`:'';
    const mouth=s.dialogue?'The visible speaker starts with naturally closed lips, face clearly readable; listener does not speak.':'';
    const still=[`${s.framing}.`,lens,'Starting composition, before movement:',s.direction?.startFrame||s.action+'.',invariants,mouth].filter(Boolean).join(' ');
    const dialogueDirection=s.dialogue?'Only the specified speaker moves their lips to the supplied audio; other people listen.':'No spoken words.';
    const motionEnhancement=cinematicEnabled()?cinematicMotion:'';
    const motion=[`${s.action}.`,`End on: ${s.direction?.endFrame||'natural reaction'}.`,`Final prop states: ${JSON.stringify(s.direction?.propAfter||{})}.`,`Camera: ${s.camera}; ${s.framing}.`,invariants,`Sound: ${soundDirection(s)}.`,cinematicDirection(s),dialogueDirection,'No music. One continuous shot, no internal cuts, no frame reset, no sudden costume/prop/location substitution. Maintain one physically coherent pose and silhouette trajectory from start to end.',motionEnhancement].filter(Boolean).join(' ');
    return {still,motion};
}
