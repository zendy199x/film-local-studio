import test from 'node:test';
import assert from 'node:assert/strict';
import {buildChatGPTPrompt,buildChatGPTRepairPrompt,directorKit,previewBlueprint} from '../src/chatgpt.ts';
test('ChatGPT prompt contains actual brief, output settings and exact example',()=>{const p=buildChatGPTPrompt('Một chú chó tìm về nhà', {fps:60,width:720,height:1280,subtitles:'vi'},false);assert.match(p,/Một chú chó tìm về nhà/);assert.match(p,/"fps": 60/);assert.match(p,/"schemaVersion": 1/);assert.match(p,/YuE2 is explicitly disabled by the user/);assert.match(p,/Do not copy the example project ID/);});
test('ChatGPT prompt rejects empty brief and invalid settings',()=>{assert.throws(()=>buildChatGPTPrompt(' ',{},false));assert.throws(()=>buildChatGPTPrompt('test',{fps:55},false));});
test('ChatGPT prompt is a strict one-pass contract with a mandatory deterministic project ID',()=>{
 const prompt=buildChatGPTPrompt('A lantern keeper rescues a child',{width:2560,height:1440,fps:30,takeCount:3},false);
 const id=prompt.match(/Root id MUST be exactly "([^"]+)"/)?.[1];
 assert.ok(id);
 const example=JSON.parse(prompt.split('## Exact JSON example')[1].split('## Selected Studio output settings')[0].replace(/^[^\n]*\n/,'').trim());
 assert.equal(example.id,id);
 assert.match(prompt,/STRICT OUTPUT CONTRACT/);
 assert.match(prompt,/Return exactly one ```json code block/);
 assert.match(prompt,/3, 5 or 10/);
 assert.match(prompt,/24 canonical references/);
 assert.match(prompt,/"audioProfile": "balanced"/);
 assert.match(prompt,/audioProfile MUST be exactly "balanced"/);
 assert.match(prompt,/Never invent cinematic, immersive, expressive, surround, filmic/);
 assert.match(prompt,/ZERO-TOLERANCE CHARACTER STRUCTURE/);
 assert.match(prompt,/Do not return a two-key character object/);
 assert.match(prompt,/FINAL CHARACTER GATE/);
 assert.match(prompt,/animal or silent character/);
 assert.match(prompt,/"review": \{\n\s+"mode": "vision",\n\s+"attempts": 3,\n\s+"threshold": 0.82,\n\s+"speech": false/);
 assert.match(prompt,/JSON\.parse/);
 assert.match(prompt,/NEW GENERATION: never copy an ID from an earlier answer/);
 assert.match(prompt,/Output settings and root ID form one immutable project identity/);
 assert.match(prompt,/Never emit 1920×1080 when 2560×1440 is selected/);
 assert.match(prompt,/repeat the entire checklist|repeat the complete check|Do not stop after fixing only one error/);
 assert.doesNotMatch(prompt,/eight-image conditioning budget/);
});
test('repair prompt preserves invalid Blueprint and reuses the same strict current-settings contract',()=>{
 const original='```json\n{"schemaVersion":1,"id":"broken","characters":[{"id":"elias","description":"Elderly lamplighter"}]}\n```';
 const prompt=buildChatGPTRepairPrompt(original,'Blueprint: s014 invalid', 'Keep the approved story',{width:2560,height:1440,fps:30},false);
 assert.match(prompt,/REPAIR MODE/);
 assert.match(prompt,/# REPAIR MODE/);
 assert.match(prompt,/STRICT OUTPUT CONTRACT/);
 assert.match(prompt,/Blueprint: s014 invalid/);
 assert.ok(prompt.includes(original));
 assert.match(prompt,/Fix all errors in one pass/);
 assert.match(prompt,/REPAIR MODE is explicit: preserve the original JSON ID/);
 assert.match(prompt,/replace it with "balanced"/);
 assert.match(prompt,/Character voice audit from ORIGINAL JSON/);
 assert.match(prompt,/elias: voice=MISSING/);
 assert.match(prompt,/Root id MUST be exactly "broken"/);
 assert.doesNotMatch(prompt,/NEW GENERATION: never copy an ID from an earlier answer/);
});
test('prompt exposes the complete mandatory character voice enum next to the exact shape',()=>{
 const prompt=buildChatGPTPrompt('A silent dog follows a child',{takeCount:3},false);
 const contract=prompt.slice(0,prompt.indexOf('# ChatGPT Director'));
 for(const voice of ['ryan','aiden','serena','vivian','uncle_fu','dylan','eric','ono_anna','sohee']){
  assert.ok(contract.includes('"'+voice+'"'),voice);
 }
 assert.match(contract,/\{"id":"lowercase_id","description":"one complete canonical description","voice":"one exact allowed voice id"\}/);
});
test('pasted Blueprint preview preserves cast and story with output override',()=>{const {example}=directorKit();const p=previewBlueprint(example,{fps:60,subtitles:'vi'});assert.equal(p.seconds,15);assert.equal(p.shots.length,5);assert.equal(p.characters.length,2);assert.equal(p.continuity,true);assert.equal(p.output.fps,60);assert.equal(p.output.subtitles,'vi');assert.equal(p.shots[0].action,example.shots[0].action);assert.throws(()=>previewBlueprint({}));});

test('portrait 4K 120fps: header, example and selected settings agree',()=>{
 const s={width:2160,height:3840,fps:120,subtitles:'vi',quality:'standard',mediaRoute:'phosphene',upscaleMethod:'lanczos',takeCount:3};
 const f={title:'New film',durationSeconds:75,genre:'Drama',visualStyle:'Custom painterly',characters:'',locations:'',dialogue:'none',sound:'',direction:'',usage:'commercial',allowYue2:false};
 const p=buildChatGPTPrompt('New story',s,false,f);
 assert.match(p.split('\n')[2],/2160 × 3840 \(9:16\), 120 FPS/);
 assert.doesNotMatch(p,/If no settings are supplied|Default blueprint quality/);
 const sample=JSON.parse(p.split('## Exact JSON example')[1].split('\n').slice(1).join('\n').split('## Selected Studio output settings')[0].trim());
 for(const [k,v] of Object.entries(s))assert.equal(sample[k],v,k);
 assert.equal(sample.usage,'commercial');assert.equal(sample.style,'Custom painterly');
 assert.match(p,/No spoken dialogue; omit dialogue objects/);assert.match(p,/Aim for approximately 75 seconds total/);
});
test('default prompt matches 2K UI and subsequent changes use new settings',()=>{
 const a=buildChatGPTPrompt('First',{},false);assert.match(a,/Output: 2560 × 1440 \(16:9\), 30 FPS/);
 const b=buildChatGPTPrompt('Second',{width:1280,height:720,fps:24,subtitles:'none'},false);assert.match(b,/Output: 1280 × 720 \(16:9\), 24 FPS/);assert.match(b,/## Film idea\nSecond/);
});

test('commercial ChatGPT prompt keeps the highest-quality YuE2 soundtrack without policy downgrade fields',()=>{
 const f={title:'Commercial film',durationSeconds:30,genre:'Drama',visualStyle:'Premium painterly',characters:'',locations:'',dialogue:'english',sound:'Epic emotional score',direction:'High-end cinema',usage:'commercial',allowYue2:true};
 const p=buildChatGPTPrompt('Original commercial story',{},true,f);
 const example=JSON.parse(p.split('## Exact JSON example')[1].split('\n').slice(1).join('\n').split('## Selected Studio output settings')[0].trim());
 assert.equal(example.usage,'commercial');
 assert.equal(example.music.mode,'yue2');
 assert.equal(example.music.nonCommercialAccepted,undefined);
 assert.match(p,/Usage is metadata only/);
 assert.match(p,/This applies equally to personal and commercial metadata/);
 assert.doesNotMatch(p,/licen[cs]e|nonCommercialAccepted|non-commercial only/i);
 assert.doesNotMatch(p,/For commercial films never select YuE2/);
 assert.doesNotMatch(p,/music\.mode is none for this browser workflow/);
 assert.match(p,/Studio WILL generate this score and render it into the final film/);
 assert.match(p,/Never append soundtrack commentary, caveats, warnings or explanations/);
 assert.doesNotMatch(p,/soundtrack is only a creative direction|chưa được tích hợp|Creative direction only/i);
});

test('enabled YuE2 prompt forbids Commercial fallback note and never uses music none',()=>{
 const f={title:'Commercial score',durationSeconds:60,genre:'Drama',visualStyle:'Premium',characters:'',locations:'',dialogue:'english',sound:'Layered cinematic score',direction:'Emotional',usage:'commercial',allowYue2:true};
 const prompt=buildChatGPTPrompt('Full-score commercial story',{},true,f);
 const example=JSON.parse(prompt.split('## Exact JSON example')[1].split('\n').slice(1).join('\n').split('## Selected Studio output settings')[0].trim());
 assert.equal(example.music.mode,'yue2');
 assert.doesNotMatch(prompt,/music MUST be.*none/);
 assert.doesNotMatch(prompt,/commercial.*bản quyền|bản quyền.*commercial|giới hạn bản quyền|not integrated/i);
 assert.match(prompt,/no soundtrack commentary, caveat, warning or explanation/);
 assert.match(prompt,/Never append soundtrack commentary, caveats, warnings or explanations/);
 assert.doesNotMatch(prompt,/Lưu ý|Note:|chưa được tích hợp|not integrated|bản quyền|copyright restriction/i);
 assert.match(prompt,/Prefer contiguous native One Shot groups/);
 assert.match(prompt,/30, 45, 60, 90 or 120 seconds/);
 assert.deepEqual(example.sequence,{mode:'auto',maxShots:4});
});
