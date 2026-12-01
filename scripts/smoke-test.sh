#!/usr/bin/env bash
# Synthetic media only; never calls Phosphene or Ollama.
set -euo pipefail
cd "$(dirname "$0")/.."
D="$(mktemp -d)"
trap 'rm -rf "$D"' EXIT
export STUDIO_WORKSPACE="$D/workspace"
node --input-type=module - "$D" <<'JS'
import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
const dir=process.argv[2];const b=JSON.parse(readFileSync('examples/studio-demo.json','utf8'));
b.id='paper-star-audio-test';b.shots[0].soundMode='regenerate';b.shots[1].soundMode='silent';b.music={mode:'file',file:'score.wav'};
b.shots[0].cues=[{file:'foley.wav',at:0.4,gain:0.2,duration:0.5}];writeFileSync(join(dir,'test.json'),JSON.stringify(b,null,2));
JS
ffmpeg -v error -y -f lavfi -i sine=frequency=220:duration=4 "$D/score.wav"
ffmpeg -v error -y -f lavfi -i sine=frequency=100:duration=0.5 "$D/foley.wav"
pnpm test
pnpm run studio render "$D/test.json" --mock
pnpm run studio render "$D/test.json" --mock
pnpm run studio review-pack mock-paper-star-audio-test
node --input-type=module - "$STUDIO_WORKSPACE" <<'JS'
import {readFileSync} from 'node:fs';import assert from 'node:assert/strict';import {join} from 'node:path';
const base=join(process.argv[2],'mock-paper-star-audio-test');const r=JSON.parse(readFileSync(join(base,'exports/report.json'),'utf8'));const s=JSON.parse(readFileSync(join(base,'state.json'),'utf8'));assert.equal(r.mock,true);assert.equal(r.seconds,15);assert.equal(s.status,'done');assert.equal(s.steps['sound-s001-take1'].status,'done');assert.equal(s.steps['sound-approved-s001'].take,1);assert.equal(s.steps['approved-s001'].take,1);assert.equal(r.probe.streams.filter(x=>x.codec_type==='subtitle').length,2);assert.ok(Math.abs(r.loudness.integratedLUFS+14)<=2);assert.match(r.disclosure,/AI-generated/);assert.equal(s.files.includes('provenance.json'),true);console.log('Synthetic full pipeline, sound modes, resume and export PASS',r.loudness.integratedLUFS);
JS
