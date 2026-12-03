import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {defaultFilmBrief,applyBriefStyle} from '../src/film-brief.ts';
import {directorKit,buildChatGPTPrompt,previewBlueprint} from '../src/chatgpt.ts';
import {shotPrompts} from '../src/contracts.ts';
import {lockedArtDirection,crossShotDirection} from '../src/art-direction.ts';
import {referenceProfile} from '../src/reference-profile.ts';

test('reference-derived default is real editable UI content and one minute',()=>{
 const f=defaultFilmBrief();assert.equal(f.durationSeconds,60);for(const term of ['Painterly','illustrated 2.5D','matte cloth/paper/wood','story-led palette','nine locally analyzed'])assert.ok(f.visualStyle.includes(term),term);
 const html=readFileSync(new URL('../src/dashboard.html',import.meta.url),'utf8');assert.ok(html.includes(f.visualStyle));assert.ok(html.includes('Art Direction Lock'));assert.match(html,/Preset 7-reference v2/);
 const mapping={genre:'genre',visualStyle:'visualStyle',briefCharacters:'characters',briefLocations:'locations',briefSound:'sound',briefDirection:'direction',cameraLanguage:'cameraLanguage',performance:'performance',continuityIntent:'continuityIntent',narrativeIntent:'narrativeIntent',editingIntent:'editingIntent',audienceIntent:'audienceIntent'};
 for(const [id,key] of Object.entries(mapping)){
  const value=new RegExp(`<textarea[\\s\\S]*?id="${id}"[\\s\\S]*?>([\\s\\S]*?)<\\/textarea\\s*>`).exec(html)?.[1].trim();
  assert.equal(value,f[key as keyof typeof f],id);
 }
});
test('nonblank Film Brief style controls preview and render prompt without altering story',()=>{
 const f=defaultFilmBrief(),b={...directorKit().example,usage:f.usage},next=applyBriefStyle(b,f);assert.equal(next.style,f.visualStyle);assert.deepEqual(next.shots,b.shots);assert.deepEqual(next.characters,b.characters);assert.equal(previewBlueprint(b,undefined,f).style,f.visualStyle);for(const p of Object.values(shotPrompts(next,next.shots[0])))assert.ok(p.includes(lockedArtDirection(f.visualStyle)));
});
test('custom or cleared style remains user controlled',()=>{
 const b=directorKit().example,f=defaultFilmBrief(),custom={...f,visualStyle:'Original watercolor on paper'};assert.equal(applyBriefStyle(b,custom).style,custom.visualStyle);assert.equal(applyBriefStyle(b,{...f,visualStyle:''}).style,b.style);assert.equal(applyBriefStyle(b,undefined),b);assert.match(buildChatGPTPrompt('A story',{},false,custom),/Copy visualStyle verbatim to root style/);assert.match(buildChatGPTPrompt('A story',{},false,{...f,visualStyle:''}),/do not restore the preset/);
 assert.doesNotMatch(buildChatGPTPrompt('A story',{},false,custom),new RegExp(f.visualStyle.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')));
 assert.equal(referenceProfile.references.sourceSet.length,9);
 for(const reference of ['0fa6','1bf9','5d51'] as const){assert.ok(referenceProfile.references.sourceSet.includes(reference));}
});
test('cross-location review checks artistic coherence without demanding identical scenery',()=>{
 const prev={location:'room',action:'Waits'},next={location:'park',action:'Walks'};assert.match(crossShotDirection(prev,next,false),/location change is intentional/);assert.match(crossShotDirection(prev,next,false),/do not demand the same geography/);assert.match(crossShotDirection(prev,{...next,location:'room'},false),/prop and wardrobe states/);assert.match(crossShotDirection(prev,next,false),/material treatment/);
});
