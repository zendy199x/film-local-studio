# Verification report — v2.3

Tested in Linux with Node 22.16.0 (experimental type stripping) and FFmpeg. Target is macOS Apple Silicon with Node >=22.18.0. No live Phosphene GPU inference was performed.

## Verified in this release

- 25/25 automated Node tests passed (`npm test`).
- TypeScript strict noEmit check passed with installed Node type declarations; dashboard JavaScript passed node --check.
- `npm run test:exports`: 16/16 actual one-second MP4 FPS/subtitle combinations passed (24/30/60/120 FPS × none/EN/VI/both), including video and audio decoding, expected FPS, duration, frame count and 48kHz stereo, language metadata. 1080p landscape, 720p portrait and 1080p portrait normalization also passed; 720p landscape is covered by the matrix.
- Fresh HTTP Studio test (`npm run test:server`): director kit, settings controls, foreign-origin rejection, invalid settings rejection, 15s end-to-end demo, project status, HTTP byte-range playback and WebVTT response all passed.
- 15s A Paper Star animatic exported through current pipeline, including final gates: 1280×720, 30fps, 450 frames, AAC stereo 48kHz, English and Vietnamese selectable subtitles and SRT/WebVTT sidecars. Integrated -15.3 LUFS, true peak -1.4 dBTP. This is original 2D mock media, not live AI cinematic footage.
- Additional smoke script completed its first synthetic render including Add Sound simulation and Foley; the subsequent resume invocation was terminated by the execution timeout. Full resume smoke verification was not completed in this release run. Do not interpret it as a pass; rerun `bash scripts/smoke-test.sh` on the target machine.

## Not verified / scope limits

Actual Phosphene v5.0.99 inference on M1 Max; actual model packs and API responses; Ollama/Whisper real inference; all artistic continuity, movement and lip-sync; performance at 60/120fps on the Mac. FPS conversion duplicates/drops frames; it does not interpolate motion. 1080p is resizing. Both subtitle languages are two selectable tracks, not simultaneous burned captions. Advanced add-ons listed as manual in MODEL-MATRIX.md are not automated. Technical gates reduce risk but cannot guarantee flawless storytelling or media. Review the actual AI film before distribution.

## Historical v2.1 report (not new v2.3 tests)

# Verification report — v2.1

Actual verification in Linux container, Node v22.16.0 with experimental type stripping and FFmpeg. Recommended Mac runtime Node >=22.18.0. Node type declarations used for compiler check were available in a global development install, not a runtime requirement.

- 19/19 Node tests passed: contract, ID and reference validation, licensing, time formatting, mock HTTP API, wardrobe and prop continuity, beat order, Vision response validation, WER, audio coverage, silent audio rejection, no-dialogue regeneration rules, duplicate cast.
- TypeScript strict noEmit check passed with global Node type declarations.
- Dashboard JavaScript parsed with `node --check`.
- Local HTTP smoke passed: GET dashboard, jobs, projects; foreign origin POST rejected (403); invalid Blueprint rejected (400).
- All four shipped example Blueprints passed runtime validation.
- Mock 5-shot, 15-second film with regenerated scene sound, intentional silent scene, speech, local music and timed Foley exported successfully. Re-run reused checkpoints and selected takes; review-pack produced JSON.
- Output: 1280x720, 30 fps, video and audio each 15.000 seconds; two subtitle streams; integrated -13.9 LUFS, LRA 7.0 LU, true peak -9.8 dBTP. Synthetic tones and test patterns only, not artistic evaluation. Output A/V decode and final gates passed.
- `scripts/smoke-test.sh` reproduces the synthetic media and checkpoint tests (temporary workspace removed on exit).

Not verified: actual Phosphene v5.0.99 runner on Apple Silicon; image backend and speech output shapes on installed build; H3 v2a/acoustic accuracy; Ollama director/vision inference and Whisper inference; appearance and voice consistency; motion and semantic lip-sync; actual long-film performance. Technical checks cannot prove human-level artistic or continuity quality. Review actual renders. The system intentionally blocks unsupported or failed cases rather than claiming a finished film.
