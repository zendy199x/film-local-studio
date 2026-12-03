# Reference-informed production — v4.1

## Nine-current-reference profile

The nine MP4s supplied for the current profile were measured locally. All are
1276x720 at 30 fps with 44.1 kHz stereo AAC. Scene-change counts use an FFmpeg
scene threshold of 0.32 and are not exact manual edit lists.

| Reference | Seconds | Candidate segments | Median segment | LUFS | LRA | True peak |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 0fa6 | 30.07 | 7 | 4.10 s | -14.2 | 5.7 LU | -0.7 dBFS |
| 157a | 100.20 | 36 | 2.12 s | -14.2 | 5.4 LU | +1.2 dBFS |
| 1bf9 | 30.07 | 10 | 2.90 s | -14.4 | 6.2 LU | -0.7 dBFS |
| 29b6 | 56.67 | 23 | 2.07 s | -14.2 | 4.6 LU | 0.0 dBFS |
| 2b0a | 58.20 | 33 | 1.87 s | -14.1 | 3.0 LU | -0.4 dBFS |
| 5d51 | 54.33 | 9 | 3.73 s | -14.1 | 3.6 LU | -1.4 dBFS |
| 57c3 | 153.57 | 35 | 3.97 s | -14.1 | 12.6 LU | -0.6 dBFS |
| 66e5 | 53.13 | 3* | 17.93 s* | -14.1 | 12.0 LU | -0.6 dBFS |
| 9b0e | 97.33 | 28 | 2.42 s | -14.1 | 6.3 LU | -0.8 dBFS |

`*` The 66e5 scene detector missed or merged subtle editorial changes in its
restrained, long-form scenes. The metric is a continuity characteristic, not a
manual shot count.

### Production consequences

- Action/comedy planning starts at 1.5–3 second shots.
- Narrative montage starts at 2–4 seconds.
- Emotional drama keeps 3–7+ second holds.
- Fantasy transformation uses 3–7+ seconds when geography, silhouette or light
  changes need to remain readable.
- The master target is -14 LUFS.
- The Studio peak ceiling is -1.5 dBTP, deliberately safer than reference files
  with 0 dBFS or positive sample peak and with headroom for AAC delivery.
- Action uses roughly 3–6 LU, story/montage roughly 6–10 LU and drama roughly
  10–13 LU of loudness range.
- A generated YuE2 score may carry one motif across cuts. The soundtrack
  toggle selects the best local lane without personal/commercial metadata
  lowering creative quality.

The 64 GB M1 Max profile additionally prefers H3 Full bf16, H3 Turbo 1.3 when
advertised, LTX-2.5 Q8, FLUX 3 Q8, one GPU job at a time, automatic Phosphene
spatial finishing when advertised, and three accepted takes inside the
Blueprint attempt budget.

No source frame, story, character, logo or soundtrack is copied into new output.

## Previous observations

The original local clips available in the conversation were deduplicated by
SHA-256 and inspected across 24 evenly spaced frames each, with full-frame
FFmpeg scene scoring and approximately 6 fps optical-flow sampling. The nine
current files are all 1276×720 at 30 fps. The analysis does not establish exact
audio sync, source model identity or artistic equivalence. No reference
imagery or soundtrack is embedded in the distribution.

## Visual observations

- 0fa6: intimate conversation, warm interiors, eye lines, facial reactions.
- 157a: boxing training, hand/prop inserts, effort and reaction.
- 1bf9: close facial expressions contrasted with open landscape.
- 29b6: street action and comedy, dramatic perspective, visual punchlines.
- 2b0a: colorful street movement, strong silhouettes, energetic composition.
- 57c3: rural spaces, dog and human interactions, recurring red accessory.
- 5d51: night-time drama and fantastical lighting.
- 66e5: office, transit and quiet emotional interaction with a dog.
- 9b0e: work/journey montage, warm/cool contrast, emotional payoff.

Across the nine current files, the reusable grammar stays consistent while the
palette changes: establish geography, alternate medium action with precise
contact/object inserts and reaction close-ups, preserve identity and prop
contact, let physical action resolve, and finish on a readable emotional
reaction or wide visual echo. Brighter action uses saturated warm material and
more motion. Night/fantasy uses lower luminance with controlled highlights.
Restrained drama uses cooler or desaturated negative space and longer holds.
These are lighting and coverage lessons, not instructions to switch rendering
style shot by shot.

See REFERENCE-METRICS.json for measured suspected cut timestamps (FFmpeg scene
threshold 0.32). These can miss cuts or flag flashes and are not a ground truth
edit list. Audio track presence is measured, not dialogue or soundtrack
content.

## Implementation

- The default Film Brief receives nine-reference visual, pacing and sound
  direction. A saved draft that exactly matches the previous default is
  migrated once; edited or cleared creative fields are preserved.
- The master prompt receives reference-informed staging, reaction,
  genre-sensitive pacing and chronological motion guidance. The active
  `visualStyle` remains authoritative, so changing or clearing it changes the
  generated prompt instead of forcing the old preset back in.
- Vision review asks about readable silhouette, emotional reaction, hands, eye lines and motivated staging.
- Exact decoded last/first frame RGB difference for continuous boundaries only, saved to qa/*-boundary-pixels-*.json. Optional STUDIO_STRICT_BOUNDARY_PIXELS=1 rejects difference > 0.30 in existing candidate retry loop. Default 0 is diagnostic; threshold is uncalibrated and is not an identity metric.
- Film supervisor includes pacing report (planned duration, median shot, brief/held shots and continuation count).
- Offline reference analyzer: `python3 scripts/reference-study.py /path/to/reference1.mp4 /path/to/reference2.mp4 --output /path/to/metrics.json` (Python standard library, FFmpeg/ffprobe).

## Research sources

- [LTX prompting guide](https://docs.ltx.io/open-source-model/usage-guides/prompting-guide/) — motion, continuous take and multi-shot guidance; no new native multi-shot API added.
- [VBench 2.0](https://github.com/Vchitect/VBench/blob/master/VBench-2.0/README.md) — separate quality dimensions; this release is not VBench integration or a benchmark score.

## Verification

The automated suite, strict TypeScript, server integration and synthetic full
pipeline are rerun after each profile change. No live AI render or complete
cinematic equivalence test is substituted for these measurements.
