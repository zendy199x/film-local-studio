import {departmentInstructions} from './studio-supervisor.ts';
import {cinematicContract} from './cinematic-plan.ts';
import {continuityContract} from './continuity.ts';
import {parseFilmBrief,assertBrief,defaultFilmBrief,durationGuidance,briefDuration,applyBriefStyle} from './film-brief.ts';
import {readFileSync} from 'node:fs';
import {validate, dialogueContract, referenceContract, sequenceContract} from './contracts.ts';
import {applyOutput, outputSettings} from './output.ts';
import type {Blueprint} from './contracts.ts';
import {referenceProfileContract} from './reference-profile.ts';
import {createHash} from 'node:crypto';

const promptProjectId=(idea:string,settings:unknown,brief:unknown)=>'film-'+createHash('sha256').update(JSON.stringify([idea.trim(),settings,brief])).digest('hex').slice(0,12);
const validProjectId=(value:unknown):value is string=>typeof value==='string'&&/^[a-z0-9][a-z0-9_-]{0,63}$/.test(value);

function strictOutputContract(projectId:string,settings:ReturnType<typeof outputSettings>,usage:Blueprint['usage'],repairMode=false,useYue2=false){
  const idReuseRule=repairMode
    ?'- REPAIR MODE is explicit: preserve the original JSON ID exactly because Studio requires this source Blueprint to retain its identity. The preserved ID must still equal the required ID above.'
    :'- NEW GENERATION: never copy an ID from an earlier answer, uploaded attachment, another Studio project or conversation memory. The required ID above belongs to this exact story and output configuration.';
  return [
    '## STRICT OUTPUT CONTRACT — HIGHEST PRIORITY',
    'The JSON is invalid unless every statement below is true. Do not answer until all checks pass.',
    `- Root id MUST be exactly "${projectId}". Do not copy the example project ID or reuse a readable title as the ID.`,
    idReuseRule,
    '- If a prior answer used a different title, story, cast, locations, output width/height or any other Blueprint content, that prior ID is forbidden here. Use the required ID above even when the stories are related.',
    '- Output settings and root ID form one immutable project identity. Change one of them without the other only when Repair mode is explicitly preserving an unchanged project.',
    `- Root output settings MUST be exactly ${JSON.stringify(settings)}. Do not leave any one of these fields out or substitute a different value.`,
    '- Treat output settings as immutable project identity: width, height, fps, quality, subtitles, takeCount, mediaRoute and upscaleMethod must match exactly before returning. Never emit 1920×1080 when 2560×1440 is selected, or vice versa.',
    `- Root usage MUST be exactly "${usage}".`,
    '- Usage is metadata only for this creative Blueprint. Never reduce quality, model ambition, dialogue, visual richness, sound design or musical scope because the usage value is personal or commercial.',
    '- Return exactly one ```json code block containing one valid JSON object, then stop. Do not add a heading, prose, comments, ellipsis, apology, patch, another code block or additional JSON. The code block gives the user ChatGPT’s one-click Copy button.',
    '- Root keys are schemaVersion, id, title, style, fps, subtitles, width, height, imageEngine, quality, usage, takeCount, mediaRoute, upscaleMethod, audioProfile, characters, locations, music, review, sequence, continuity, shots. Optional supported root keys may be added only for an actual supplied revision/reference workflow. Never invent a key or add a policy acknowledgement.',
    '- schemaVersion is numeric 1. All IDs are unique lowercase IDs matching [a-z0-9][a-z0-9_-]{0,63}; shot IDs are sequential s001, s002, ... in film order.',
    '- characters has 1..100 entries with exactly id, description, voice. voices are only ryan, aiden, serena, vivian, uncle_fu, dylan, eric, ono_anna, sohee. locations has 1..100 entries with id, description.',
    '- Required shot keys are id, seconds, cast, location, wardrobe, framing, camera, action, lighting, sound, engine, direction, cinematic. Optional supported keys are dialogue, soundMode, motionExpected, endKeyframe, h3Speed, referenceIds. Omit an optional key when unused; never write null.',
    '- Each shot seconds MUST be exactly 3, 5 or 10 for current Phosphene-compatible production. Do not use 4, 6, 7, 8 or 9 second shots. The total film is at most 600 seconds.',
    '- engine is exactly h3 or ltx. cast contains unique existing character IDs; location is one existing location ID. All six core text fields are nonempty and under 6000 characters.',
    '- Prefer contiguous native One Shot groups whenever 2 or more non-dialogue shots truly share engine, cast order, wardrobe and location and their exact total is 30, 45, 60, 90 or 120 seconds. Keep every shot as a separate ledger entry with exact 5-second beat timing; Studio renders the compatible group as one provider task and splits it back into shots for full QA.',
    '- direction MUST contain beat, purpose, emotion, screenDirection, wardrobeIds, propBefore, propAfter, startFrame, endFrame and, when used, wardrobeChangeReason, propTransitions, matchPrevious, musicGain. wardrobeIds/propBefore/propAfter are JSON objects, never arrays or prose.',
    '- Run the entire continuity ledger in order. For every character cast in a shot, wardrobeIds has one valid wardrobe key. For every prop shown in the scene, propBefore equals the exact prior propAfter/initial string and propAfter is present. Copy state strings verbatim.',
    '- cinematic MUST contain transition, lensMm, focus, acting, beats, audioEvents. transition is cut, match-action or continuous. lensMm is 14..200. beats has 1..8 ordered events strictly below seconds; audioEvents has 0..8 ordered events strictly below seconds.',
    '- cut requires matchPrevious absent/false. match-action or continuous requires matchPrevious true. continuous also requires the same engine, camera, framing, lighting and exact previous endFrame/current startFrame.',
    '- Dialogue, if present, is one object with exactly speaker, text, translation, style, lead. The speaker must be in cast, style must be an allowed exact lowercase style, lead is numeric and 0..(seconds-0.5), and the English line fits 3.5 words per remaining second.',
    '- A reference-heavy shot may use at most 24 canonical references internally. Studio packs more than eight into seven direct images plus one ordered contact sheet. Do not simplify away required cast/props merely to satisfy an obsolete 8-reference rule.',
    useYue2
      ? '- YuE2 is explicitly enabled. music MUST be exactly '+JSON.stringify({mode:'yue2',style:'<best-in-class original full-film instrumental direction>'})+'. Create one continuous original instrumental soundtrack with full dynamic range, cinematic themes, motivated transitions and a dialogue-forward mix. Studio WILL generate this score and render it into the final film. Do not add policy or acknowledgement fields to music.'
      : '- YuE2 is explicitly disabled by the user, so music.mode MUST be exactly none. This is a user toggle, not a commercial/personal policy.',
    '- Never append soundtrack commentary, caveats, warnings or explanations. Do not explain or defer music generation, and do not make Commercial/personal metadata into a creative restriction. Any such text makes the entire answer invalid. Return no text before or after the JSON.',
    '- JSON.parse the code-block contents internally before wrapping them. Then execute every root, shot, dialogue, reference, cinematic and continuity check above. If anything fails, regenerate and repeat the entire checklist; do not return the first failing draft.'
  ].join('\n');
}

export function directorKit() {
  return {
    instructions: readFileSync(new URL('../docs/CHATGPT-DIRECTOR.md',import.meta.url),'utf8')+'\n\n## Reference-derived production contract\n'+referenceProfileContract+'\n\n## Dialogue validation (runtime contract)\n'+dialogueContract+'\n\n## Continuity validation (runtime contract)\n'+continuityContract.replace('selected output settings and licensing','selected output settings')+'\n\n## Cinematic shot contract\n'+cinematicContract+'\n\n## Reference manifest contract\n'+referenceContract+'\n\n## Native sequence contract\n'+sequenceContract+'\n\n## Studio departments\n'+departmentInstructions
      .replace('respect actual duration, local engine limits and license','respect actual duration and selected local engine capabilities while maximizing creative quality')
      .replace('timing and licensing before returning JSON','timing and continuity before returning JSON'),
    example: validate(JSON.parse(readFileSync(new URL('../examples/studio-demo.json',import.meta.url),'utf8'))),
  };
}
export function chatGPTProjectId(idea:unknown,settings:unknown,brief:unknown,allowYue2:boolean){
  if(typeof idea!=='string'||!idea.trim()||idea.length>20000){throw new Error('Enter a film idea (1..20000 characters).');}
  const s=outputSettings({width:2560,height:1440,...(settings as object)});
  const f=parseFilmBrief(brief)??{...defaultFilmBrief(),allowYue2};
  return promptProjectId(idea,s,f);
}
export function buildChatGPTPrompt(idea: unknown, settings: unknown, allowYue2: boolean, brief?: unknown, requiredProjectId?: unknown, availableProjectId?: unknown) {
  if(typeof idea!=='string'||!idea.trim()||idea.length>20000){throw new Error('Enter a film idea (1..20000 characters).');}
  const kit=directorKit();
  const s=outputSettings({width:2560,height:1440,...(settings as object)});
  const f=parseFilmBrief(brief)??{...defaultFilmBrief(),allowYue2};
  allowYue2=f.allowYue2;
  const useYue2=allowYue2;
  const range=durationGuidance(f.durationSeconds);
  const repairMode=validProjectId(requiredProjectId);
  let projectId=promptProjectId(idea,s,f);
  if(repairMode)projectId=requiredProjectId;
  else if(validProjectId(availableProjectId))projectId=availableProjectId;
  const aspectRatio=s.width>s.height?'16:9':'9:16';
  const cinematicShots=kit.example.shots.map(shot=>{
    const transition:'match-action'|'cut'=shot.direction?.matchPrevious?'match-action':'cut';
    return {...shot,cinematic:{transition,lensMm:50,focus:'intended subject',acting:'natural restrained reaction',beats:[{at:0,action:shot.action}],audioEvents:[]}};
  });
  const music=useYue2
    ?{mode:'yue2' as const,style:f.sound.trim()||'Best-in-class original continuous cinematic instrumental soundtrack with one evolving motif, no vocals'}
    :kit.example.music;
  const example:Blueprint={...kit.example,id:projectId,shots:cinematicShots,music,sequence:{mode:'auto',maxShots:4},review:{mode:'vision',attempts:s.takeCount??3,threshold:.82,speech:false},...s,usage:f.usage,...(f.visualStyle?{style:f.visualStyle}:{})};
  const musicInstruction=useYue2
    ? 'YuE2 is enabled and is the actual production soundtrack engine. Set music.mode to yue2 and provide the strongest original full-film instrumental direction the story supports. This applies equally to personal and commercial metadata. Never downgrade, omit, replace or merely describe the score as a future option.'
    : 'YuE2 is disabled by the user. Keep music.mode none; do not invent a local music path or an alternative soundtrack source.';
  const styleInstruction=f.visualStyle
    ? 'Copy visualStyle verbatim to root style; do not dilute it into generic CGI or photorealism. Keep story-specific design details in character, location and shot fields. Studio uses the selected nonblank Film Brief style as the film-wide art direction at import.'
    : 'The visualStyle field is blank: choose one original consistent film-wide style in root style; do not restore the preset.';
  const dialogueInstruction=f.dialogue==='none'
    ? 'No spoken dialogue; omit dialogue objects.'
    : 'English dialogue only when motivated, with faithful Vietnamese translation.';
  const briefGuidance=[
    `Aim for approximately ${f.durationSeconds} seconds total (suggested ${range.min}–${range.max}s, not a hard limit).`,
    'Let story and natural dialogue determine the actual sum; do not pad, cut off the ending, or time-stretch shots to hit the target.',
    `Set the root JSON field "usage" to exactly "${f.usage}". This is mandatory; never infer or change the user-selected usage, even if the film idea mentions publication or monetization.`,
    'Never interpret usage as a creative quality limit. Plan the best possible picture, performance, dialogue, sound design and original score for the selected High configuration.',
    'The structured brief overrides generic defaults.',
    styleInstruction,
    dialogueInstruction
  ].join(' ');
  return [
    '## ACTIVE FILM CONFIGURATION — authoritative',
    'Use current selections, never historical defaults or example story content.',
    `Output: ${s.width} × ${s.height} (${aspectRatio}), ${s.fps} FPS, quality ${s.quality}, subtitles ${s.subtitles}.`,
    `Target: approximately ${f.durationSeconds} seconds (flexible). Usage metadata: ${f.usage}. Dialogue: ${f.dialogue}. YuE2 selected: ${allowYue2}. Best soundtrack generation enabled: ${useYue2}.`,
    `Root output fields must exactly match: ${JSON.stringify(s)}. Compose every shot for the selected aspect ratio. Export FPS is not native AI FPS.`,
    '',
    strictOutputContract(projectId,s,f.usage,repairMode,useYue2),
    '',
    kit.instructions,
    '',
    '## Exact JSON example (structure only; example story, dialogue and timing are illustrative; root ID and selected settings are already mandatory)',
    JSON.stringify(example,null,2),
    '',
    '## Selected Studio output settings',
    JSON.stringify(s,null,2),
    'Use these exact output settings and align each shot duration to the selected FPS.',
    musicInstruction,
    'Browser import uses generated local media. Do not invent asset paths or weaken the musical direction with fallback language.',
    '',
    '## Structured film brief (editable artistic direction; blank fields are left to the director; explicit creative changes override the default preset; preserve protected requirements)',
    JSON.stringify(f,null,2),
    briefGuidance,
    '## Film idea',
    idea.trim(),
    '',
    `Before returning, JSON.parse the draft contents and run the complete STRICT OUTPUT CONTRACT above. Root id MUST remain "${projectId}"${repairMode?' and preserve the ORIGINAL repair identity':''}. Verify exact output fields, usage, music, dialogue, reference limits and the full continuity ledger. Compare the parsed width/height/fps/quality/takeCount with the active configuration one by one. The final answer MUST be one complete schemaVersion 1 object inside a single \`\`\`json code block and nothing else—no soundtrack commentary, caveat, warning or explanation. Do not stop after fixing only one error.`
  ].join('\n');
}
export function buildChatGPTRepairPrompt(original:unknown,error:unknown,idea:unknown,settings:unknown,allowYue2:boolean,brief?:unknown){
  if(typeof original!=='string'||!original.trim()||original.length>2_000_000){throw new Error('Original Blueprint JSON is required for repair.');}
  if(typeof error!=='string'||!error.trim()||error.length>12000){throw new Error('Validation error is required for repair.');}
  let existingId:unknown;
  try{
    const value=JSON.parse(original);
    existingId=value?.id;
  }catch{}
  const base=buildChatGPTPrompt(
    typeof idea==='string'&&idea.trim()?idea:'Repair the supplied Blueprint without changing the approved story or visual direction.',
    settings,
    allowYue2,
    brief,
    existingId
  );
  return [
    '# REPAIR MODE — preserve the approved film',
    'Treat ORIGINAL JSON as the source of truth. Do not invent a new story, characters, IDs, locations, timing, dialogue or prop states.',
    'Make the minimum complete set of JSON changes needed to satisfy every reported validator rule and the STRICT OUTPUT CONTRACT. Fix all errors in one pass. Never delete valid props, dialogue or story beats merely to bypass validation.',
    'After editing, parse the entire result and rerun every strict check. Return exactly one fenced ```json code block and nothing else.',
    '',
    '## Reported validation error',
    error.trim(),
    '',
    '## Authoritative generation contract',
    base,
    '',
    '## ORIGINAL JSON — repair this document',
    original.trim()
  ].join('\n');
}
export function previewBlueprint(input: unknown, settings?: unknown, brief?: unknown) {
  const b:Blueprint=applyBriefStyle(validate(settings?applyOutput(input as Blueprint,settings):input),brief);
  assertBrief(b,brief);
  return {title:b.title,id:b.id,style:b.style,seconds:b.shots.reduce((a,s)=>a+Math.round(s.seconds*b.fps),0)/b.fps,duration:briefDuration(b,brief),characters:b.characters.map(c=>({id:c.id,description:c.description})),locations:b.locations.map(l=>({id:l.id,description:l.description})),shots:b.shots.map(s=>({id:s.id,seconds:s.seconds,engine:s.engine,framing:s.framing,action:s.action,dialogue:s.dialogue?.text??null,referenceIds:s.referenceIds??[],cinematic:s.cinematic??null})),continuity:!!b.continuity,review:b.review?.mode??'technical',music:b.music.mode,sequence:b.sequence??{mode:'auto',maxShots:4},referenceAssets:b.references?.length??0,compliance:b.compliance??{},output:{width:b.width,height:b.height,fps:b.fps,subtitles:b.subtitles??'both',quality:b.quality}};
}
