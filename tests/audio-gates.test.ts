import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync,rmSync } from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {wordError} from '../src/audio-review.ts';
import {assertAudioCoverage,assertMaster,measureLoudness,mix,mockVoice,silence,ff,shapeMusic,assertFinal} from '../src/media.ts';
import {validate} from '../src/contracts.ts';
import {readFileSync} from 'node:fs';
const example=()=>JSON.parse(readFileSync(new URL('../examples/studio-demo.json',import.meta.url),'utf8'));
const transient = 'aevalsrc=0.19*sin(2*PI*440*t)+if(between(t\\,2\\,2.02)\\,0.67*sin(2*PI*440*t)\\,0):s=48000:d=6:c=stereo';
test('speech WER measures missing and extra words',()=>{assert.equal(wordError('Hello my friend','hello my friend!'),0);assert.equal(wordError('hello my friend','hello friend'),1/3);assert.equal(wordError('hello','hello again'),1);});
test('audio coverage rejects a short audio stream even with a longer video',()=>{const d=mkdtempSync(join(tmpdir(),'film-'));try{const f=join(d,'short.mp4');ff(['-f','lavfi','-i','color=s=128x96:r=24:d=2','-f','lavfi','-i','sine=d=0.5','-c:v','libx264','-c:a','aac',f]);assert.throws(()=>assertAudioCoverage(f,2),/coverage/);assert.doesNotThrow(()=>assertAudioCoverage(f,.4));}finally{rmSync(d,{recursive:true,force:true})}});
test('master rejects silent tracks unless explicitly intentional',()=>{const d=mkdtempSync(join(tmpdir(),'film-'));try{const f=join(d,'silent.wav');silence(f,2);assert.throws(()=>assertMaster(f),/silent/);assert.doesNotThrow(()=>assertMaster(f,true));}finally{rmSync(d,{recursive:true,force:true})}});
test('master rejects an AAC export whose decoded true peak exceeds -1.5 dBTP', (t) => {
    const dir = mkdtempSync(join(tmpdir(), 'film-peak-'));
    t.after(() => rmSync(dir, { recursive: true, force: true }));
    const mp4 = join(dir, 'master.mp4');
    ff(['-f', 'lavfi', '-i', 'color=s=64x64:r=24:d=6', '-f', 'lavfi', '-i', transient,
        '-c:v', 'libx264', '-c:a', 'aac', '-b:a', '320k', mp4]);
    const measured = measureLoudness(mp4);
    assert.ok(measured.integratedLUFS !== null && Math.abs(measured.integratedLUFS + 14) <= 2);
    assert.ok(measured.truePeakDbTP !== null && measured.truePeakDbTP > -1.5);
    assert.throws(() => assertMaster(mp4), /true peak exceeds -1\.5 dBTP/);
});
test('mix leaves true-peak headroom for AAC encoding while targeting -14 LUFS', (t) => {
    const dir = mkdtempSync(join(tmpdir(), 'film-mix-'));
    t.after(() => rmSync(dir, { recursive: true, force: true }));
    const voice = join(dir, 'voice.wav');
    const silent = silence(join(dir, 'silent.wav'), 6);
    ff(['-f', 'lavfi', '-i', transient, '-c:a', 'pcm_s24le', voice]);
    const master = mix(dir, voice, silent, silent, silent, 6);
    const pcmPeak = measureLoudness(master).truePeakDbTP;
    assert.ok(pcmPeak !== null && pcmPeak <= -1.9, `PCM true peak was ${pcmPeak} dBTP`);

    const mp4 = join(dir, 'master.mp4');
    ff(['-f', 'lavfi', '-i', 'color=s=64x64:r=24:d=6', '-i', master,
        '-c:v', 'libx264', '-c:a', 'aac', '-b:a', '320k', mp4]);
    const { integratedLUFS } = assertMaster(mp4);
    assert.ok(integratedLUFS !== null && Math.abs(integratedLUFS + 14) <= 0.5);
});
test('no-dialogue regeneration valid but dialogue regeneration rejected',()=>{const b=example();b.shots[0].soundMode='regenerate';assert.doesNotThrow(()=>validate(b));b.shots.find((x:any)=>x.dialogue).soundMode='regenerate';assert.throws(()=>validate(b),/soundMode/)});
test('duplicate cast identifiers rejected',()=>{const b=example();b.shots[0].cast.push(b.shots[0].cast[0]);assert.throws(()=>validate(b),/cast/)});
test('sound review rejects effectively silent generated scene',async()=>{const {soundReview}=await import('../src/media.ts');const d=mkdtempSync(join(tmpdir(),'film-'));try{const f=join(d,'silent.wav'),v=join(d,'voice.wav');silence(f,1);mockVoice(v,1);assert.equal(soundReview(f,1).pass,false);assert.equal(soundReview(f,1,true).pass,true);assert.equal(soundReview(v,1).pass,true);}finally{rmSync(d,{recursive:true,force:true})}});
