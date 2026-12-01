import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {validate} from '../src/contracts.ts';
import {directorKit,buildChatGPTPrompt} from '../src/chatgpt.ts';
import {applyRevision} from '../src/revision.ts';
const sample=()=>JSON.parse(readFileSync(new URL('../examples/studio-demo.json',import.meta.url),'utf8'));
test('continuity reports multiple prop errors with last state source and actual value without mutating input',()=>{
 const b=sample();b.shots[1].direction.propBefore.star='wrong one';b.shots[2].direction.propBefore.star='wrong two';const copy=structuredClone(b);
 assert.throws(()=>validate(b),(e:Error)=>e.message.includes('s002 prop mismatch star')&&e.message.includes('s003 prop mismatch star')&&e.message.includes('s001.propAfter')&&e.message.includes('received "wrong one"'));assert.deepEqual(b,copy);
});
function bridge(){const b=sample();const d=b.shots[1].direction;delete d.matchPrevious;d.propBefore.star='creased on table';d.propTransitions={star:{from:b.shots[0].direction.propAfter.star,to:d.propBefore.star,reason:'Mai sets the star on the table between the two shots.'}};return b;}
test('explicit offscreen transition is valid and persists through validation',()=>{const b=bridge();assert.deepEqual(validate(b).shots[1].direction?.propTransitions,b.shots[1].direction.propTransitions);});
test('invalid transitions are rejected: stale state, incorrect target, no reason, continuous shot, unknown prop, first shot',()=>{
 for(const mutate of [(d:any)=>d.propTransitions.star.from='stale',(d:any)=>d.propTransitions.star.to='different',(d:any)=>d.propTransitions.star.reason=' ',(d:any)=>d.matchPrevious=true,(d:any)=>d.propTransitions.unknown=d.propTransitions.star,(d:any)=>delete d.propAfter.star]){const b=bridge();mutate(b.shots[1].direction);assert.throws(()=>validate(b),/invalid prop transition/);}
 const b=sample();b.shots[0].direction.propTransitions={star:{from:'crushed',to:'fixed',reason:'Before first shot'}};assert.throws(()=>validate(b),/invalid prop transition/);
});
test('continuity transitions are protected from revision patches',()=>{const b=validate(bridge());const s=b.shots[1];assert.throws(()=>applyRevision(b,s.id,{patch:{direction:{...s.direction,propTransitions:{}}}},'revision-test'),/Locked continuity field: propTransitions/);});
test('ChatGPT kit and live prompt share explicit ledger rules',()=>{for(const p of [directorKit().instructions,buildChatGPTPrompt('test',{},false)]){assert.match(p,/VERBATIM COPY/);assert.match(p,/propTransitions/);assert.match(p,/wardrobeChangeReason as an OBJECT/);assert.match(p,/simulate the ledger/);}});
test('dashboard routes continuity errors into repair panel',()=>{const html=readFileSync(new URL('../src/dashboard.html',import.meta.url),'utf8');assert.match(html,/msg\.startsWith\(["']Continuity:["']\)/);assert.match(html,/Fix ALL reported errors at once/);});
