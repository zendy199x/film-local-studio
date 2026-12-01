import {test} from 'node:test';
import assert from 'node:assert/strict';
import {outputSettings,languages,subtitleMux,assertSubtitles,applyOutput,srtToVtt} from '../src/output.ts';
import {validate} from '../src/contracts.ts';
import {readFileSync} from 'node:fs';
const b=validate(JSON.parse(readFileSync(new URL('../examples/studio-demo.json',import.meta.url),'utf8')));
test('output defaults and all frame rates',()=>{assert.equal(outputSettings({}).fps,30);for(const fps of [24,30,60,120])assert.equal(validate(applyOutput(b,{fps})).fps,fps);assert.throws(()=>outputSettings({fps:29}));});
test('subtitle choices and mux metadata',()=>{for(const mode of ['none','en','vi','both'] as const){const langs=languages(mode);const args=subtitleMux(mode,true,x=>x);assert.equal(args.filter(x=>x==='-i').length,langs.length);assertSubtitles(langs.map(l=>({codec_type:'subtitle',tags:{language:l==='en'?'eng':'vie'}})),mode,true);}assert.throws(()=>assertSubtitles([],'both',true));assertSubtitles([],'both',false);});
test('invalid export size and subtitle mode rejected',()=>{assert.throws(()=>outputSettings({width:123}));assert.throws(()=>validate({...b,subtitles:'xx'}));});

test('WebVTT captions preserve Vietnamese and convert timestamps',()=>{assert.equal(srtToVtt("1\n00:00:00,100 --> 00:00:01,200\nXin chào, bạn!\n"),"WEBVTT\n\n1\n00:00:00.100 --> 00:00:01.200\nXin chào, bạn!\n");});

test('2K QHD output works in both orientations and remains the M1 Max quality default',()=>{for(const [width,height] of [[2560,1440],[1440,2560]]){for(const fps of [24,30,60,120]){const cfg=validate(applyOutput(b,{width,height,fps}));assert.equal(cfg.width,width);assert.equal(cfg.height,height);assert.equal(cfg.fps,fps);}}const defaults=outputSettings({});assert.equal(defaults.width,2560);assert.equal(defaults.height,1440);assert.equal(defaults.takeCount,3);assert.equal(defaults.mediaRoute,'auto');assert.throws(()=>outputSettings({width:2560,height:1080}));assert.throws(()=>validate({...b,width:2560,height:1080}));});
