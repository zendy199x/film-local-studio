# Firm Local Studio

Local-first cinematic production on Apple Silicon. The v4.1 reference-commercial
profile primarily uses Phosphene plus Ollama, with ComfyUI/Wan as an optional
sidecar.

The current quality target is original painterly cinematic 3D / illustrated 2.5D:
sculptural characters, matte tactile materials, motivated warm/cool light,
consistent identity and world state, cinematic motion, action-synchronized sound
and a complete narrative.

## Current machine profile

The dashboard and preflight read the running Mac's chip, CPU count, GPU core
count and RAM directly from Node/macOS and `system_profiler`. Legacy ENV values
are fallback-only on systems where GPU-core detection is unavailable. This
machine is currently detected as:

- Apple M1 Max.
- 10 CPU cores.
- 32 GPU cores.
- 64 GB unified memory.
- macOS with H3 Full (bf16), MiniMax-H3-Image, FLUX 3 Q8 and LTX-2.5 Q8.
- Sequential GPU jobs; `auto` preserves High quality while avoiding unnecessary
  Best renders. Stable 3/5/10-second groups can use LTX native Multi-shot and
  compatible 30–120-second groups can use LTX One Shot. Other H3 non-dialogue
  shots use the installed High 3-step Fast adapter for take 1; any failed take
  escalates to High Best/v1.3. Dialogue and keyframes stay on Best.
- Studio never launches parallel Phosphene/Ollama GPU jobs on this single
  unified-memory device. Safe concurrency is limited to loopback uploads,
  CPU-side FFmpeg work and other non-GPU preparation. Native One Shot groups
  are preferred where they can replace many separate GPU starts.

High production uses:

- 2560x1440 delivery by default.
- 30 fps by default.
- H3 adaptive Fast → Best/v1.3 fallback for action and performance; dialogue,
  endpoint keyframes and continuous H3 chains start on Best/v1.3.
- LTX-2.5 for compatible dialogue and character-led work.
- Up to three attempts within the Blueprint budget, with early exit only when
  one candidate passes every strict gate and all Vision dimensions are at least
  0.98.
- Live H3 ETA sourced from the running Phosphene tier table, clearly separated
  from unreported LTX/image/audio/QA/upscale work.
- A live shot filmstrip in Production shows anchors, raw/normalized takes and
  QA-approved clips as soon as their files are complete. Temporary takes are
  clearly labelled and are never treated as the final master.
- Duplicate immutable-Blueprint submissions are blocked; existing paused jobs
  are resumed instead of queueing another copy.
- 1024x576 generation guards, followed by capability-selected 1080p or x2 finishing.
- True optical 24/30-to-60 FPS interpolation by default; repeat-frame output is
  no longer the normal High deliverable.
- A 2K/4K label that describes delivery size, not native model resolution.
- A local nine-source style-only pack built from approved reference videos. It
  keeps the review board plus separate checksum-locked samples for generation.
  FLUX 3 uses one designated sample for canonical characters; H3 Image handles
  location/prop/anchor bases. Vision enforces the rendering family while source
  identities, stories and visible marks are not reused. H3 Restyle is opt-in
  because its measured extra cost did not improve validated candidates.
- An immutable persisted runtime plan for exact completed/total logical tasks;
  render retries are tracked separately as attempts.
- Cheap lip/audience-sync proxy QA before the expensive Vision pass, plus
  motion, picture, audio, boundary and full-film continuity gates.

Shots with more canonical references than Phosphene's eight-input API limit are
packed as seven direct references plus one row-major contact sheet. Studio
preserves all canonical identities/props rather than rejecting the screenplay.

## Commercial-use boundary

The default Film Brief is now `commercial`. A commercial Blueprint must use
models, references, voices and music that the operator has the right to use.

- YuE2 is enabled by default when the soundtrack toggle is on, for both
  personal and commercial metadata. Studio does not add a separate
  `nonCommercialAccepted` gate.
- Explicit local music files remain supported; intentional silence remains
  available by disabling the soundtrack.
- Review the current H3/LTX terms in Phosphene before commercial distribution.
- Pro Phosphene add-ons are not required.
- No visible watermark or UI overlay is added to the final image.
- AI provenance metadata and a sidecar are retained; Studio does not remove,
  suppress or disguise required model disclosures.

Installed model/runtime status is verified directly. Studio does not collect or
infer region or revenue, and “Free edition” does not remove the underlying model
terms. Licence review remains the operator's responsibility rather than a
runtime preflight form.

This is a technical workflow guard, not legal advice. Review each installed
model's current licence before publication.

## Install

```sh
nvm use 24.16.0
pnpm install --frozen-lockfile
pnpm start
```

Install the calibrated local structured Vision model:

```sh
ollama pull qwen3-vl:4b-instruct
```

The dashboard opens on `http://127.0.0.1:4177`. Merge new values from
[`.env.example`](.env.example) into the local `.env`.

## Deploy the dashboard while keeping compute local

Vercel or another HTTPS host serves only the dashboard. Phosphene, Ollama,
FFmpeg, project files and exports continue to run on the Mac:

```sh
pnpm run build:web
# Deploy dist/ with the included vercel.json, or upload dist/ to another HTTPS host.
```

Set the deployed URL once in the local `.env`:

```dotenv
STUDIO_WEB_URL=https://your-studio.vercel.app
```

Then run `pnpm start`. Studio opens the hosted page with an ephemeral pairing
fragment, and the browser saves the 256-bit local bridge token for future
visits. The fragment is removed from the address bar and is never sent to the
host. Later, opening the same domain automatically reconnects while the local
Studio process is running.

The browser and local bridge must run on the same Mac. Opening the hosted page
on a phone cannot use that phone's or the Mac's loopback address. Chrome/Edge
should show a Local Network permission prompt; approve it. The token grants
full Studio API rights, so keep the paired browser profile private. Public
visitors without the token can load the UI but cannot read or change local
jobs, media or project files.

See [Remote deployment](docs/REMOTE-DEPLOY.md) for Vercel headers, generic-host
settings, token rotation and troubleshooting.

For optical-flow diagnostics, create the local Python environment once:

```sh
python3 -m venv .venv-qa
.venv-qa/bin/pip install opencv-python-headless numpy
```

## Workflow

1. Enter only the film idea in the Film Brief.
2. Copy the generated director prompt into ChatGPT, or use the local Ollama director.
3. Paste the complete Blueprint into Generate Video.
4. Review the agent plan and fresh Phosphene/Ollama preflight.
5. Generate, inspect the shot QA, and selectively retake only affected shots.
6. Publish the final MP4 with subtitles, stems, QA reports, provenance and timeline.

## v4.1 capabilities

- Structured Ollama JSON planning, revision and Vision QA.
- Ordered contact-sheet handling for multi-image Ollama review.
- Native LTX multi-shot planning and Phosphene One Shot scheduling.
- Capability-selected H3 Extend and approved-frame continuation.
- Role-tagged reference manifest with rights checks and explicit anchors.
- H3/Phosphene finish selection:
  - LTX-2.5 Pixel Spatial x2 when advertised.
  - 1080p Phosphene fallback otherwise.
- Audio-visual QA, action-signal diagnostics and -14 LUFS mastering.
- High cinematic takes are reviewed on 9 chronological frames for transient
  anatomy, duplicate-object, identity, morph, texture, prop and style failures.
- Severe local optical-flow residual spikes force a targeted retake instead of
  passing as a merely acceptable take.
- Continuous joins use exact decoded boundary frames both during take review
  and on the assembled master; final film QA samples 3 ordered frames per shot.
- Realtime production log with separate current-task and whole-job elapsed clocks,
  current provider progress, cumulative task count and a non-regressing total
  pipeline percentage. Retrying a provider attempt never resets the logical
  task clock.
- Runtime clocks, task start, current task and pipeline high-water are persisted
  in queue state so browser reloads and Studio dashboard restarts do not restart
  displayed runtime.
- Canonical still references stop when one candidate passes every dimension at
  the excellence floor; lower-scoring candidates still receive the full
  retry/comparison budget. Body/profile views are generated only when real shot
  coverage requests them, and Phosphene uploads are reused across retries.
- A video take stops after one candidate passes audio, motion, temporal,
  continuity and boundary gates and scores at least 0.98 in every Vision
  dimension. Any weaker candidate keeps the full 3-take quality budget and is
  compared with the next takes.
- Shot anchors stream just before that shot instead of generating every anchor
  before the first video. Video rendering still keeps the configured accepted
  take count and strict visual, motion, continuity and audio gates.
- The provider poll interval is 2 seconds instead of 15 seconds, progress is
  logged only at meaningful 10% buckets, and repeated worker wait lines are
  compacted with start/end timestamps; raw technical logs remain available.
- If Phosphene is occupied or reconnecting, Studio stays in `WAITING_EXTERNAL` and automatically resumes when the provider is idle; owned queued jobs re-attach by ID.
- Pause/cancel sends an owned-job stop to Phosphene and aborts active Ollama/ComfyUI work; approved checkpoints remain resumable.
- The GPU lock stores the owning PID, process-start marker and random lease token. Resume waits when the PID is alive, never starts a duplicate worker, and removes a lock left by a dead process. A second `pnpm start` exits without starting a hidden queue pump, while old jobs blocked only by lock handoff are retried safely and boundedly.
- Delete project/job actions cancel owned provider work, then permanently remove queue/archive records, checkpoint, Blueprint, media, subtitles, audio, exports and provider-owned output files identified by Studio. Project cards do not have a hide-only action. The “Open folder” button reveals the exact local project directory.
- Blocked, interrupted, paused and cancelled jobs always retain a visible permanent-delete action, even if their resume compatibility is unavailable.
- C2PA-ready provenance sidecar and optional local signer.
- FCPXML, EDL, CSV and JSON timeline handoff.

## Reference-derived defaults

Seven 53–154 second references were measured locally. Their common grammar is
used without reusing characters, scenes, logos, frames or soundtracks:

- Action/comedy: median planning target around 2 seconds.
- Narrative montage: 2–4 seconds.
- Emotional drama: 3–7+ seconds and longer reaction holds.
- Fantasy/spatial reveal: 3–7+ seconds when geometry, silhouette or light
  transformation needs room to read.
- Coverage grammar: wide geography, medium action, decisive insert and
  expressive reaction close-up, ending with a visual echo where motivated.
- Mixed reference audio: approximately -14.1 LUFS.
- Action LRA: approximately 3–6 LU.
- Story/montage LRA: approximately 6–10 LU.
- Emotional/dramatic LRA: approximately 10–13 LU.
- Studio targets -14 LUFS and a true peak no higher than -1.5 dBTP in the encoded master.
- The active editable `visualStyle` remains authoritative. Clearing or replacing
  it changes the ChatGPT and render direction without restoring this preset.

## Validation

```sh
pnpm test
pnpm run typecheck
pnpm run test:server
pnpm run test:smoke
```

Live Phosphene quality depends on the installed pack, machine thermal/memory
state, and the operator's final artistic review. The software does not claim
closed-model parity or native 2K/4K generation merely because delivery is 2K/4K.

## Documentation

- [Upgrade guide](docs/UPGRADE-V410.md)
- [Vietnamese guide](README-VI.md)
- [Graphify and Archify setup](README-VI.md#khảo-sát-kiến-trúc-với-codex)
- [Reference-derived profile](docs/REFERENCE-STUDY-V401.md)
- [Art direction](docs/ART-DIRECTION-V35.md)
- [Model matrix](docs/MODEL-MATRIX.md)
- [Advanced configuration](docs/ADVANCED.md)
- [ChatGPT director](docs/CHATGPT-DIRECTOR.md)
- [ComfyUI setup](docs/COMFYUI.md)
