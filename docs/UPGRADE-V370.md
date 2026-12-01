# Firm Local Studio v3.7.0 — Cinematic Continuation & Director Controls

## 1. Local production first

Apple Silicon M1 Max 64 GB; Phosphene Free is the primary image/video/voice/sound engine. Ollama is the local planning and sampled vision engine; ComfyUI / Wan is optional. No cloud video API is required. ChatGPT copy/paste remains an online authoring option, not a local inference engine. Node 24.16.0, pnpm >=10 <11.

Retain `.env` and `workspace` when updating. New pipeline fingerprints mean a new project ID for new production; old finished media is not deleted. Existing schemaVersion 1 Blueprints remain supported. New cinematic fields are optional; use a fresh copied prompt for new films. Do not overwrite your working `.env` without merging the new settings.

```bash
nvm use 24.16.0
pnpm install --frozen-lockfile
pnpm start
```

## 2. ChatGPT form

The original Painterly Cinematic style, character/world instructions, sound/music, dialogue and export controls remain. Three editable controls are added: camera and lens language, acting and physical motion, sequence and continuity. All are in the prompt, including deliberately blank values, and persist through the existing two-layer draft. The reset preset and full reset include them. Prompt preview still follows active resolution/FPS/permissions. The master prompt includes a typed `shot.cinematic` contract and an adapted JSON example. The preview shows how many shots have structured cinematic direction.

Each shot can carry timed action beats and audible events, lens, focus, acting and a transition. These are compiled into image, motion and audio prompts; lens and event timings are descriptive, not arbitrary runner flags or a guarantee of exact camera physics or sound synchronization. Existing single-speaker English dialogue contract and Vietnamese translations remain. All times are seconds relative to each shot.

## 3. Continuation

- `cut`: independent keyframe, canonical references, motivated boundary cut.
- `match-action`: prior frame as reference, new camera composition allowed; requires a matching continuity ledger.
- `continuous`: same engine, camera/framing/light, matching cast/wardrobe/location, previous `endFrame` exactly equals next `startFrame`. Exact approved last normalized frame is reused as anchor; no newly imagined first image. The current take must still pass QA. Continuous pairs are protected from automatic or explicit Wan routing to avoid a model change mid-action.

Default path is approved-frame I2V, NOT native latent/audio continuation. With `STUDIO_NATIVE_CONTINUATION=1` (experimental), eligible high-quality H3 Best, no-dialogue/native-audio continuous pairs can use the documented `/queue/add` `mode=extend` and `video_path`, after reading `/status.h3.extend===true`. The runner must accept the documented mode on Free. A missing capability uses the approved-frame path; a submitted/uncertain job never silently changes engine. Prefix and combined output durations are checked; only append-style output is accepted. The added segment is extracted and separately checked for audio coverage, picture quality and continuity. No real H3 Extend output has been tested in this Linux environment. If the runner produces a different layout, stop and inspect rather than guess. To revert, disable the option and use a new project ID.

## 4. Native One Shot (separate experimental CLI preview)

```bash
pnpm run studio native-options
pnpm run studio native-take examples/native-oneshot-30s.json ./native-preview.mp4 --confirmed
```

Inspect the reported supported engines, quality and durations. Modify the example if needed. Optional `image` field points to a real local starting image. Exactly one beat per 5 seconds; duration 30/45/60/90/120 seconds. The CLI checks `/oneshot/options`, submits `/oneshot`, records job ID to `<output>.job.json`, waits and validates actual media. It refuses an existing output or checkpoint so uncertain jobs cannot be silently duplicated. Native preview requires manual artistic review; it is not the mastered multilingual Studio film, and not integrated into the normal full film renderer. To inspect a blocked/uncertain job, open Phosphene Queue and the `.job.json`; choose a different output only after reconciliation. `native-options` and `native-take` require Phosphene/Hybrid. The API availability and quality are verified at run time, not inferred from documentation.

## 5. Memory and quality gates

Canonical references remain immutable within a production ID. Supplemental profile/body references are selected by framing for each cast member within an eight-image budget; required references are not discarded. `qa/world-state.json` records planned prop and wardrobe states even across cuts; `qa/approved-timeline.json` updates after each accepted shot. `exports/visual-memory.json` contains approved paths, engine and take, canonical IDs, planned world snapshots. It does not claim pixel-level observation of every world state.

`qa/<shot>-temporal-take<N>.json` reports strong internal changes from FFmpeg decoded frames on new structured cinematic shots. By default such candidates are rejected and retried, within the existing take budget; `STUDIO_TEMPORAL_CUT_QA=0` keeps the reports without rejecting. Sudden lighting changes/fast motion may false-positive; no claim of optical-flow or anatomical verification. Existing black/freeze/decode, sampled Ollama vision, boundary QA and audio gates are retained. Performance reports measure render + normalization elapsed time (may include checkpoint reuse); not a calibrated model benchmark or learned routing system.

`exports/audio-events.json` is an intended event timeline (each event explicitly `verified:false`). It directs the native AV and Add Sound prompts; it is not detected Foley or a measured synchronization report. Existing separate voice, scene, music and SFX mixing is retained, not seven independently generated stems. No mock video replaces actual AI output.

## 6. Research-to-implementation status

| Research | Implemented in v3.7 | Remaining |
|---|---|---|
| Seedance-style continuation | exact approved-frame anchor; optional H3 Extend; separate native One Shot CLI | true native multi-shot full film scheduler and multimodal reference beyond documented local workflows |
| Higgsfield-style directing | editable camera/acting/sequence fields, lens/focus/timed beats in prompts | actual numerical camera/pose/trajectory conditioning and timeline editor |
| Sora/ChatGPT world state | validated ledger, planned world snapshots, canonical references | learned observed state tracking and physical evaluator |
| Veo-style joint AV | existing H3/LTX AV and Qwen3-TTS + H3 Add Sound; timed sound cues; optional H3 Extend | independently verified Foley timing, music continuity, lip sync evaluator |
| Runway selective revisions | existing selective retake and checkpoint safeguards | spatially localized video editing |
| Wan/ComfyUI | existing local optional Wan 5B and image upscale | Wan Animate/S2V, SeedVR2 temporal upscale, MMAudio adapters |
| VBench-inspired QA | decoded abrupt-cut detector, existing sampled vision, technical and boundary gates | DINO embeddings, optical flow, motion physics, calibrated benchmark and adaptive router |

No proprietary Seedance, Higgsfield, Sora or Veo weights are included. Feature/quality parity is not established; Ollama alone cannot synthesize the film. The roadmap targets local capabilities rather than inventing API parameters. New experimental engines must pass hardware, license, memory and output tests on the M1 Max before becoming defaults.

Research references (official):
- https://phosphene.video/docs/api/ — queue/extend and One Shot contract, runtime flags.
- https://phosphene.video/docs/one-shot/ — supported duration, part structure and beats.
- https://docs.ltx.io/api-documentation/implementation-guides/prompting-guide/ — cinematic and audiovisual prompting.
- https://github.com/Vchitect/VBench — benchmark dimensions; not included as a runtime dependency.

