import {test} from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import {validate,shotPrompts} from '../src/contracts.ts';import {parseJudgment} from '../src/vision.ts';
const sample=()=>JSON.parse(readFileSync(new URL('../examples/studio-demo.json',import.meta.url),'utf8'));
test('continuity ledger valid and prompt includes exact wardrobe and prop',()=>{const b=validate(sample());assert.match(shotPrompts(b,b.shots[0]).still,/Tan jacket/);assert.match(shotPrompts(b,b.shots[0]).still,/crushed/)});
test('impossible prop state rejected',()=>{const b=sample();b.shots[1].direction.propBefore.star='repaired';assert.throws(()=>validate(b),/prop mismatch/)});
test('unexplained wardrobe change rejected',()=>{const b=sample();b.continuity.profiles.mai.wardrobes.other='Blue coat';b.shots[1].direction.wardrobeIds.mai='other';assert.throws(()=>validate(b),/unexplained wardrobe/)});
test('invalid beat order rejected',()=>{const b=sample();b.shots[0].direction.beat='payoff';assert.throws(()=>validate(b),/beat order/)});
test('vision rejects high mean with identity below threshold',()=>{const r=parseJudgment({pass:true,identity:.5,style:1,composition:1,continuity:1,defects:[],repair:'correct face'},.75);assert.equal(r.pass,false)});
test('vision rejects defect despite perfect scores',()=>{assert.equal(parseJudgment({pass:true,identity:1,style:1,composition:1,continuity:1,defects:['extra limb'],repair:'fix limb'},.75).pass,false)});
test('vision rejects malformed response',()=>assert.throws(()=>parseJudgment({pass:true},.75)));
