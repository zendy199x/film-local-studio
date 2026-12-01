import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { validate, dialogueStyles } from '../src/contracts.ts';
import { buildChatGPTPrompt } from '../src/chatgpt.ts';
const sample=()=>JSON.parse(readFileSync(new URL('../examples/studio-demo.json',import.meta.url),'utf8'));
const line=()=>({speaker:'mai',text:'I can do it.',translation:'Con làm được.',style:'warm',lead:.25});
function speaking(d:unknown){const b=sample();b.shots[1].dialogue=d;b.shots[1].soundMode='native';return b;}
test('dialogue error identifies invalid speaker, text, translation, style and lead in s002',()=>{for(const [key,value] of Object.entries({speaker:'ghost',text:' ',translation:'',style:'gentle',lead:'0.25'})){assert.throws(()=>validate(speaking({...line(),[key]:value})),new RegExp('s002\\.dialogue\\.'+key));}});
test('dialogue rejects missing fields and impossible lead',()=>{for(const key of ['speaker','text','translation','style','lead']){const d:Record<string,unknown>=line();delete d[key];assert.throws(()=>validate(speaking(d)),new RegExp('s002\\.dialogue\\.'+key));}assert.throws(()=>validate(speaking({...line(),lead:2.6})),/s002\.dialogue\.lead/);});
test('silent null and empty array normalize to omitted dialogue without changing input',()=>{for(const d of [null,[]]){const b=speaking(d);const result=validate(b);assert.equal(Object.hasOwn(result.shots[1],'dialogue'),false);assert.equal(Object.hasOwn(b.shots[1],'dialogue'),true);}});
test('single line array and uppercase preset normalize without losing text or translation',()=>{const d={...line(),style:' WARM '};const b=speaking([d]);assert.deepEqual(validate(b).shots[1].dialogue,line());assert.deepEqual(b.shots[1].dialogue,[d]);});
test('invalid arrays and false-like malformed dialogue are never treated as silence',()=>{for(const d of [[line(),line()],[null],false,0,'',{}])assert.throws(()=>validate(speaking(d)),/s002\.dialogue/);});
test('dialogue keeps timing constraints and rejects non-native sound mode',()=>{assert.throws(()=>validate(speaking({...line(),text:'one two three four five six seven eight nine ten eleven twelve'})),/dialogue too long/);const b=speaking(line());b.shots[1].soundMode='silent';assert.throws(()=>validate(b),/soundMode incompatible/);});
test('ChatGPT prompt lists every supported dialogue style and exact dialogue fields',()=>{const p=buildChatGPTPrompt('Test story',{fps:30,width:1280,height:720},false);for(const s of dialogueStyles)assert.ok(p.includes(s));assert.match(p,/Dialogue validation \(runtime contract\)/);assert.match(p,/translation \(nonempty Vietnamese translation/);assert.match(p,/numeric seconds/);});
