import test from 'node:test';
import assert from 'node:assert/strict';
import {applyBriefMusic,parseFilmBrief,assertBrief,defaultFilmBrief,durationGuidance,usesYuE2} from '../src/film-brief.ts';
import {buildChatGPTPrompt,directorKit,previewBlueprint} from '../src/chatgpt.ts';
import {videoEncoding} from '../src/output.ts';
const brief={title:'The Star',durationSeconds:15,genre:'Drama',visualStyle:'Cinematic 3D',characters:'Mai in teal scarf',locations:'Rainy workshop',dialogue:'english',sound:'Rain and piano',direction:'Slow dolly',usage:'personal',allowYue2:false};
test('structured brief and selected settings are included in copyable prompt',()=>{const p=buildChatGPTPrompt('A broken star', {fps:60,quality:'high'},true,brief);for(const t of ['Aim for approximately 15 seconds total','Rainy workshop','Mai in teal scarf','Rain and piano','Slow dolly','"fps": 60','YuE2 is explicitly disabled by the user'])assert.ok(p.includes(t),t);});
test('brief refuses invalid duration and validates music preference',()=>{
 assert.throws(()=>parseFilmBrief({...brief,durationSeconds:0}));
 assert.throws(()=>parseFilmBrief({...brief,dialogue:['english']}));
 assert.doesNotThrow(()=>parseFilmBrief({...brief,usage:'commercial',allowYue2:true}));
 assert.equal(usesYuE2({...brief,usage:'commercial',allowYue2:true}),true);
 assert.equal(usesYuE2({...brief,usage:'personal',allowYue2:true}),true);
});
test('advisory duration allows a different total; usage and dialogue remain strict',()=>{const b=directorKit().example;assert.doesNotThrow(()=>assertBrief(b,brief));assert.deepEqual(previewBlueprint(b,undefined,{...brief,durationSeconds:30}).duration,{target:30,min:24,max:36,actual:15,withinTarget:false});assert.throws(()=>assertBrief(b,{...brief,dialogue:'none'}),/no dialogue/);assert.throws(()=>assertBrief(b,{...brief,usage:'commercial'}),/usage/);assert.throws(()=>assertBrief({...b,music:{mode:'yue2'}},brief),/not authorized/);});
test('High delivers lower CRF than Standard or Draft',()=>{assert.deepEqual(videoEncoding('high'),['-c:v','libx264','-preset','medium','-crf','16']);assert.equal(videoEncoding('standard').at(-1),'18');assert.equal(videoEncoding('draft').at(-1),'22');});

test('default 60-second commercial preset selects YuE2 at best quality',()=>{const f=defaultFilmBrief();assert.equal(f.durationSeconds,60);assert.equal(f.title,'');assert.equal(f.usage,'commercial');assert.equal(f.allowYue2,true);assert.equal(usesYuE2(f),true);assert.match(f.visualStyle,/Cinematic stylized 3D/);assert.match(f.characters,/Lock face/);assert.match(f.locations,/geography/);assert.match(f.sound,/footsteps/);assert.match(f.sound,/YuE2/);assert.match(f.direction,/1.5–3 second/);assert.deepEqual(durationGuidance(60),{target:60,min:48,max:72});const p=buildChatGPTPrompt('New original story',{},true,f);assert.match(p,/YuE2 selected: true/);assert.match(p,/Best soundtrack generation enabled: true/);assert.doesNotMatch(p,/music.mode is none/);assert.ok(p.includes(f.visualStyle));});

test('personal YuE2 preference is applied to none music and exact prompt output',()=>{
 const b=directorKit().example;
 const personal={...brief,allowYue2:true};
 const applied=applyBriefMusic(b,personal);
 assert.deepEqual(applied.music,{mode:'yue2',style:personal.sound});
 const prompt=buildChatGPTPrompt('Original personal film',{},true,personal);
 const example=JSON.parse(prompt.split('## Exact JSON example')[1].split('\n').slice(1).join('\n').split('## Selected Studio output settings')[0].trim());
 assert.equal(example.music.mode,'yue2');
 assert.equal(example.music.nonCommercialAccepted,undefined);
 assert.match(prompt,/strongest original full-film instrumental direction/);
});

test('enabled soundtrack normalizes legacy none and strips music policy fields',()=>{
 const b=directorKit().example;
 const normalized=applyBriefMusic({...b,music:{mode:'none'}},{...brief,allowYue2:true});
 assert.equal(normalized.music.mode,'yue2');
 assert.ok(normalized.music.style);
 const existing=applyBriefMusic({...b,music:{mode:'yue2',style:'Original orchestral',nonCommercialAccepted:false,rights:{basis:'licensed',confirmed:true}}},{...brief,allowYue2:true});
 assert.deepEqual(existing.music,{mode:'yue2',style:'Original orchestral'});
 const local=applyBriefMusic({...b,music:{mode:'file',file:'owned.wav',rights:{basis:'owned',confirmed:true}}},{...brief,allowYue2:true});
 assert.equal(local.music.mode,'file');
});
test('edited or cleared artistic values are not replaced by preset values',()=>{const f={...defaultFilmBrief(),visualStyle:'My own watercolor style',characters:'',sound:'',direction:'',locations:''};const parsed=parseFilmBrief(f)!;assert.equal(parsed.visualStyle,'My own watercolor style');assert.equal(parsed.characters,'');assert.equal(parsed.sound,'');const p=buildChatGPTPrompt('Story',{},false,f);const block=p.split('## Structured film brief')[1].split('## Film idea')[0];assert.match(block,/My own watercolor style/);assert.match(block,/"characters": ""/);assert.match(block,/"sound": ""/);assert.ok(!block.includes(defaultFilmBrief().visualStyle));});
test('duration advice never changes valid Blueprint timings or rejects solely for target mismatch',()=>{const b=directorKit().example;const p=previewBlueprint(b,undefined,{...brief,durationSeconds:60});assert.equal(p.seconds,15);assert.equal(p.duration?.withinTarget,false);assert.doesNotThrow(()=>assertBrief(b,{...brief,durationSeconds:60}));assert.equal(previewBlueprint(b,undefined,{...brief,durationSeconds:16}).duration?.withinTarget,true);});

test('ChatGPT prompt forwards 2K output in both orientations',()=>{for(const [width,height] of [[2560,1440],[1440,2560]]){const p=buildChatGPTPrompt('Original story',{width,height,fps:30},false);assert.ok(p.includes(`"width": ${width}`));assert.ok(p.includes(`"height": ${height}`));}});

test('usage mismatch explains both values; commercial prompt example agrees with brief',()=>{
 const b=directorKit().example;const f={...brief,usage:'commercial'};
 assert.throws(()=>assertBrief(b,f),/JSON usage=personal; Film Brief usage=commercial/);
 const p=buildChatGPTPrompt('Story',{},false,f);const example=p.split('## Exact JSON example')[1].split('## Selected Studio output settings')[0];assert.match(example,/"usage": "commercial"/);assert.match(p,/root JSON field "usage" to exactly "commercial"/);
});

test('explicit usage alignment preserves content and soundtrack selection',async()=>{
 const {alignBlueprintUsage}=await import('../src/film-brief.ts');const b=directorKit().example;const f={...brief,usage:'commercial'};
 const revised=alignBlueprintUsage(b,f);assert.equal(revised.usage,'commercial');assert.deepEqual(revised.shots,b.shots);assert.deepEqual(revised.music,b.music);assert.equal(b.usage,'personal');
 const y={...b,music:{mode:'yue2',style:'instrumental piano'}};
 assert.throws(()=>alignBlueprintUsage(y,f),/YuE2 remains disabled/);assert.equal(alignBlueprintUsage(y,{...f,allowYue2:true,usage:'commercial'}).music.mode,'yue2');
 assert.throws(()=>alignBlueprintUsage(b,undefined),/Film Brief is required/);
});
