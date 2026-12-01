# Firm Local Studio: Codex Handoff

Last verified: 2026-12-03

This document is the implementation handoff for continuing work on
`local-film-studio`. Read this file before changing runtime, queue, Blueprint,
quality, audio or dashboard behavior.

## 1. Mission

Build a local-first cinematic production studio on the user's Mac:

- primary stack: Phosphene for media plus Ollama for planning and Vision QA;
- optional sidecar: ComfyUI/Wan;
- target machine: Apple M1 Max, 64 GB unified memory, 10 CPU cores,
  32 GPU cores;
- default output: 2560x1440, 30 fps, High, up to three takes with excellence
  early-exit;
- film direction: original painterly cinematic stylized 3D / illustrated 2.5D;
- no visible Studio-added AI watermark, logo, caption or overlay;
- retain provenance and AI metadata. Do not remove or disguise an upstream
  model disclosure or a provider-required watermark;
- realtime queue with logs, provider progress, current-task elapsed time,
  whole-job elapsed time, completed tasks, total planned tasks and pipeline
  percentage;
- one GPU production at a time on the M1 unified-memory device; never run
  Phosphene and Ollama GPU work concurrently just to create false parallelism;
- parallelize only safe loopback uploads and CPU/FFmpeg work, and use native
  One Shot grouping to replace multiple GPU starts;
- permanent project deletion and safe Pause, Cancel, Resume and retake.

The goal is reference-informed craft, not a claim of exact parity with closed
models such as Seedance, Veo or Higgsfield.

### Measured bottleneck on the current Mac

The installed Phosphene 5.0.x status reports these High H3 estimates:

- 3 seconds: 48.83 minutes per take;
- 5 seconds: 101.05 minutes per take;
- 10 seconds: 202.10 minutes per take.

H3 v1.3 Turbo is installed and requested for compatible Best/High mode. It
does not justify skipping quality QA.

Phosphene One Shot advertises 30, 45, 60, 90 and 120 seconds. LTX One Shot
reports 12.38 minutes per 10-second High part in the current installation.
H3 One Shot does not publish a trustworthy duration ETA, so never synthesize
one. Read the live provider task ETA while it runs.

The biggest safe speedup is therefore fewer model starts:

1. group compatible non-dialogue shots into One Shot;
2. stop reference/video attempts after a fully passing 0.98 candidate;
3. keep three attempts as the maximum for weaker candidates;
4. preserve one-GPU serialization on Apple Silicon.

Do not solve the problem by running H3 and Ollama simultaneously. They share
the same unified-memory GPU resource and can make both jobs slower while
increasing memory pressure and thermal load.

## 2. First task for the next Codex session

### P0: runtime continuity across reload and restart

The user's required behavior is:

1. Reload the browser page.
2. The running job remains attached to the same worker.
3. Current-task elapsed time continues upward.
4. Whole-job elapsed time continues upward.
5. Completed task count and total task count do not reset.
6. Total pipeline percentage never moves backward for the same job.
7. Restart only the Studio HTTP/dashboard process while the worker and
   `.gpu.lock` still belong to a live PID: all values above are reconstructed
   from disk and continue from the prior values.
8. Resume after Pause, Cancel, lock recovery or temporary provider blocking
   does not start the logical job clock or logical task clock at zero.

### Implemented durability

The dashboard polls `/api/jobs` every second and does not own the source clock.
Queue records now persist:

- `firstStartedAt`
- `lastRunStartedAt`
- `lastRunEndedAt`
- `currentTaskKey`
- `currentTaskStartedAt`
- `progressHighWaterPct`
- `runtimePersistenceVersion`

Production checkpoints also persist task timestamps:

- `Production.setRuntime()` stores
  `state.runtime.taskStartedAt`
- the same task row stores `steps[currentStep].taskStartedAt`

`runQueueJob()` keeps `job.startedAt` equal to `firstStartedAt`; a later Resume
uses `lastRunStartedAt` for the attempt instead of resetting the logical clock.

The server restart test now verifies that elapsed clocks, task counts and
pipeline high-water survive a server restart while a live GPU lock remains.

### Remaining work

Keep the authoritative time in the local workspace, not browser `localStorage`.
For the next phase, complete an immutable logical task plan so the total is
exact rather than derived from current Blueprint dimensions.

Current queue fields in `.studio-jobs/<job-id>/job.json`:

```json
{
  "runtimePersistenceVersion": 1,
  "firstStartedAt": "ISO timestamp",
  "lastRunStartedAt": "ISO timestamp or omitted",
  "lastRunEndedAt": "ISO timestamp or omitted",
  "currentTaskKey": "logical task key or omitted",
  "currentTaskStartedAt": "ISO timestamp or omitted",
  "progressHighWaterPct": 0,
  "runtimePersistenceVersion": 1
}
```

Current per-step field in `workspace/<project>/state.json`:

```json
{
  "taskStartedAt": "ISO timestamp"
}
```

Recommended next-step fields:

```json
{
  "taskCompletedAt": "ISO timestamp or omitted",
  "logicalTaskId": "stable task-plan id or omitted"
}
```

Required semantics:

- `firstStartedAt` is set once and never reset by Resume or a worker retry.
- `lastRunStartedAt` may reset for each actual worker attempt.
- `currentTaskStartedAt` follows one logical task. Provider retries on the same
  task do not reset it.
- `attemptStartedAt` may be used separately if the UI needs provider-attempt
  elapsed time.
- `job.startedAt` is kept equal to `firstStartedAt` for compatibility.
- `progressHighWaterPct` is monotonic for the job and is initialized from disk
  on every server start.
- If legacy state lacks a durable timestamp, migrate once from the best
  available persisted value:
  `state.runtime.taskStartedAt`, `steps[key].taskStartedAt`,
  `steps[key].submittedAt`, `state.updatedAt`, or `job.startedAt`.
  Never use `new Date()` as the source of truth during recovery.
- If no trustworthy timestamp exists, show an unavailable state instead of
  pretending elapsed time is zero.

### Persistence test matrix

Current tests cover task retry stability, the monotonic pipeline high-water and
server restart. Keep adding:

1. Unit: logical task retry keeps the same `taskStartedAt`.
2. Unit: provider percent can drop from 69% to 5% without decreasing pipeline
   percentage.
3. HTTP: call `/api/jobs`, reload a new browser context, call `/api/jobs`
   again and verify elapsed times are monotonic.
4. Server restart: start a temporary server, read runtime, close it, start a
   new server against the same workspace and live lock, then read runtime.
   Verify elapsed times, completed/total tasks and pipeline progress do not
   reset.
5. Legacy state: old checkpoint with no new fields recovers without starting
   at zero.
6. Resume: queued worker attempt gets a new `lastRunStartedAt`, while
   `firstStartedAt` and the logical current-task time remain unchanged.

Do not implement this only in browser code. Browser reload is easy; server
restart and external worker survival are the real durability cases.

## 3. Total task count is still estimated

The UI displays:

```text
6/200 task đã xong · đang task 7 · 3% ước tính tổng pipeline
```

`src/job-runtime.ts` builds totals from Blueprint dimensions:

- selected still/reference tasks;
- character, body and profile references;
- wardrobe, props and locations;
- one logical task per shot plus an expanding retry count when take 1 is not
  excellent;
- voice jobs;
- regenerated sound;
- music/master;
- film review windows;
- export.

This is useful but still an estimate because:

- provider retries are dynamic;
- model QA may add a retake;
- native sequence support can regroup shots;
- engine routing can change.

The current optimization already removes redundant reference takes and only
generates shot-specific body/profile views, but the total remains an estimate.
The correct next model is an immutable logical task plan:

1. Build a plan after Blueprint validation and preflight.
2. Persist it in the queue job or project state.
3. Give each logical task a stable ID, phase and display label.
4. Record `pending`, `running`, `done`, `blocked`, `skipped` and retry count.
5. Count attempts separately from logical tasks.
6. Display exact logical task progress and expose attempts as a secondary
   value.
7. If planning is incomplete, keep the `ước tính` label. Do not present a
   heuristic as exact.

Suggested file:

```text
workspace/<project>/runtime-plan.json
```

Suggested shape:

```json
{
  "schemaVersion": 1,
  "projectId": "project-id",
  "createdAt": "ISO timestamp",
  "tasks": [
    {
      "id": "prepare-character-elias",
      "phase": "prepare",
      "label": "Character reference: Elias",
      "status": "pending",
      "attempts": 0
    }
  ]
}
```

## 4. Source-of-truth order

When documentation disagrees with implementation, use this order:

1. strict tests;
2. current TypeScript and HTML source;
3. `README-VI.md`;
4. `src/film-preset.json`;
5. current behavior reports;
6. historical `docs/TEST-REPORT-*`, then historical upgrade docs;
7. old `README.md` wording only after verifying it against code.

Current music policy:

- `README.md`, `README-VI.md`, `docs/SOUNDTRACK-V402.md` and the default Film
  Brief use YuE2 for commercial or personal metadata when the soundtrack
  toggle is enabled.
- Do not reintroduce the old licence gate or
  `music.nonCommercialAccepted`.

## 5. Runtime architecture

### Startup

```text
scripts/start.mjs
  -> load .env
  -> startupConfig()
  -> checkDependencies()
  -> startStudioServer()
  -> bind 127.0.0.1:4177
  -> start queue pump only after successful HTTP listen
  -> readiness checks for Ollama and Phosphene
```

`src/main.ts` is the CLI entry. It dispatches:

- `dashboard`
- `plan`
- `idea`
- `preflight`
- `render`
- `retake`
- `recover`
- `watch`
- `review-pack`
- native-take and spatial-preview helpers

### Dashboard to production

```text
Film Brief in dashboard
  -> POST /api/chatgpt-prompt
  -> user pastes Blueprint JSON
  -> POST /api/preflight or /api/agent-plan
  -> POST /api/generate
  -> queue job in workspace/.studio-jobs/<id>
  -> server starts child:
       node src/main.ts render <production.json>
  -> Production class
       -> Phosphene
       -> Ollama Vision
       -> FFmpeg
       -> optional ComfyUI/Wan
  -> checkpoint files and final exports
```

The dashboard remains a static/local frontend:

- local: served directly by the Studio server;
- hosted: Vercel/static host serves `dist/`;
- compute remains on the Mac;
- pairing token is in the URL fragment only, then browser storage;
- local API requires loopback origin or authorized remote bridge token.

### Important HTTP endpoints

Blueprint and planning:

- `POST /api/chatgpt-prompt`
- `POST /api/repair-prompt`
- `POST /api/agent-plan`
- `POST /api/validate-blueprint`
- `POST /api/preflight`
- `POST /api/generate`
- `POST /api/revision`
- `GET /api/director-kit`

Queue and project control:

- `GET /api/jobs`
- `GET /api/projects`
- `POST /api/resume`
- `POST /api/control`
- `POST /api/jobs/delete`
- `POST /api/jobs/archive`
- `POST /api/projects/delete`
- `POST /api/projects/open-folder`

Supporting endpoints:

- `GET /api/capabilities`
- `GET /api/live-status`
- `GET /api/ollama-status`
- `GET /api/comfy-status`
- `GET /api/log/<job-id>`
- `GET /api/job-blueprint/<job-id>`
- `GET /api/film-review/<project-id>`
- `GET /api/shot-review/<project-id>/<shot-id>`
- `GET /media/<project-id>/<file>`

Before changing an API route, inspect its consumers in
`src/dashboard.html`, tests and any documented CLI/client surface.

## 6. Workspace persistence

Default workspace:

```text
workspace/
```

Queue records:

```text
workspace/.studio-jobs/<job-id>/job.json
workspace/.studio-jobs/<job-id>/production.json
workspace/.studio-jobs/<job-id>/studio.log
workspace/.studio-jobs/<job-id>/control.json
```

Archived queue records:

```text
workspace/.studio-jobs-archive/<job-id>/
```

Projects:

```text
workspace/<project-id>/
  blueprint.json
  state.json
  assets/
  shots/
  audio/
  qa/
  exports/
  archive/
```

Mock projects use:

```text
workspace/mock-<project-id>/
```

Other durable files:

```text
workspace/.studio-draft.json
workspace/.gpu.lock
workspace/.studio-remote-token
```

Authority rules:

- `job.json` owns queue lifecycle, control request and project/job linkage.
- project `state.json` owns completed steps, checkpoint state, provider IDs
  and current production phase.
- `studio.log` is output text, not runtime state.
- Phosphene `/status` is a live overlay, not durable project truth.
- browser storage caches pairing and draft, but must never be the only
  persistence for runtime clocks or progress.

## 7. Job and GPU safety

### GPU lock

`src/studio-lock.ts` stores:

- PID;
- process-start marker;
- random lease token;
- purpose;
- acquired timestamp.

The worker inherits and returns the same token. A live PID lock must never be
removed manually. Stale PID or corrupt old locks are recovered safely.

`scripts/start.mjs` prevents a second start from creating another queue pump
when the HTTP port is already bound.

If `STUDIO_AUTOSTART_APPS=1`, the server also requests a macOS relaunch for
Phosphene or Ollama after an actual connection failure. Relaunches are
cooldown-protected and are not triggered merely because a provider is busy,
queued or restarting through its advertised status.

### State names

Queue statuses:

- `queued`
- `running`
- `waiting_external`
- `done`
- `blocked`
- `interrupted`
- `paused`
- `cancelled`

Do not collapse `blocked` and `waiting_external`.

- A genuine production error is `blocked`.
- Temporary external GPU/provider contention is `waiting_external`.
- A dead worker with saved progress becomes `interrupted`.
- A lock-handoff-only error is retried in bounded form.

### Cancel, pause, resume and delete

- Pause/Cancel sends control to owned provider work.
- Resume reconciles checkpoint and lock first.
- Delete is destructive and permanent.
- Delete cancels active provider work, then removes queue/archive records,
  Blueprint, checkpoint, media, audio, subtitles, exports and known owned
  Phosphene output files.
- Shared project folders are not deleted if unrelated queue jobs still use
  them.
- External reference files and unrelated model weights are never deleted.
- Hiding project cards is no longer supported. The UI has Delete and Open
  Folder.

## 8. Current creative profile: seven-reference v2

Primary files:

- `src/reference-profile.ts`
- `src/film-preset.json`
- `src/reference-quality.ts`
- `docs/REFERENCE-STUDY-V401.md`
- `docs/REFERENCE-METRICS.json`
- `docs/REFERENCE-AUDIO-METRICS.json`

Profile ID:

```text
reference-commercial-m1max64-v2
```

Seven local references:

```text
157a, 29b6, 2b0a, 5d51, 57c3, 66e5, 9b0e
```

Common container:

- 1276x720;
- 30 fps;
- AAC stereo 44.1 kHz.

Measured craft targets:

- action/comedy: approximately 1.5–3 seconds per beat, median near 2 seconds;
- story/montage: 2–4 seconds;
- intimate drama: 3–7+ seconds;
- fantasy/spatial reveal: 3–7+ seconds when geometry, silhouette or light
  needs time to read;
- wide geography to medium action to contact/object insert to reaction
  close-up, with a final visual echo when motivated;
- no reference character, plot, frame, logo or soundtrack is copied.

Visual direction:

- sculptural faces and readable silhouettes;
- matte tactile cloth, paper, wood, skin and metal;
- clear foreground/midground/background composition;
- grounded contact shadows and motivated practical lighting;
- story-led palette, not a forced fixed LUT;
- consistent identity, wardrobe, prop state, screen direction and physical
  contact.

Audio targets:

- integrated master: approximately -14 LUFS;
- encoded true peak: no higher than -1.5 dBTP;
- action/comedy LRA: approximately 3–6 LU;
- story/montage LRA: approximately 6–10 LU;
- drama LRA: approximately 10–13 LU;
- 48 kHz stereo final audio;
- YuE2 enabled by default when the soundtrack toggle is on;
- one evolving instrumental motif, dialogue-forward mix and action-linked
  Foley.

The active `Film Brief visualStyle` is authoritative. If the user edits or
clears that field, generation must follow the new value. Do not restore the
default seven-reference style implicitly.

### Production speed optimizations already implemented

These save time without changing the model quality, QA threshold or strict
gate set:

- reference stills stop immediately when a candidate passes every Vision
  dimension at the excellence floor (0.98); lower-scoring candidates continue
  through the full retry/comparison budget;
- video takes stop immediately only when one candidate passes the full
  audio/motion/temporal/continuity/boundary gate and every Vision dimension is
  at least 0.98. A lower score still uses the configured accepted-take
  policy and compares all required takes. The task estimate expands only when
  a retry is actually needed;
- full-body and profile references are generated only when an actual shot's
  framing/camera requests that supplemental view;
- provider uploads are keyed by local source path and SHA-256 and reused on
  transient retries;
- One Shot capability validation accepts Phosphene's real quality objects
  (`{key: "high", ...}`), not only string quality arrays. This fixes a
  previous failure that silently fell back to many H3 per-shot jobs;
- stable compatible H3 Blueprint groups can route to LTX One Shot High in Auto
  mode, while action-heavy or explicitly motion-sensitive groups remain H3;
- split shots still receive full strict QA. Any LTX route failure falls back to
  the original H3 per-shot route;
- shot anchors are streamed immediately before their shot, instead of
  generating every anchor before the first video;
- Phosphene polling defaults to two seconds and is capped away from the old
  15-second idle delay;
- provider progress logs only change at meaningful 10% buckets;
- repeated provider wait lines are compacted with start/end timestamps in the
  UI, with raw logs still available.

On the locally saved 14–18 shot Blueprints, the previous estimated plan was
189–221 tasks. The optimized estimate is 81–105 tasks, a reduction of roughly
52–57%. Treat this as a planning reduction, not a guaranteed wall-clock
percentage; provider throughput, retries and installed weights still vary.

## 9. Blueprint and prompt behavior

Primary files:

- `src/contracts.ts`
- `src/chatgpt.ts`
- `src/film-brief.ts`
- `src/film-preset.json`
- `docs/CHATGPT-DIRECTOR.md`

Rules:

- ChatGPT returns one fenced JSON object and no commentary.
- Blueprint `schemaVersion` is 1.
- Valid shot durations are 3, 5 or 10 seconds for the current model runtime.
- IDs are lowercase and stable.
- Continuity ledger is mandatory.
- Dialogue has exact English, Vietnamese, speaker, style and lead fields.
- High + Vision uses the selected take count and score floor.
- `music.mode:"yue2"` is enabled independent of personal/commercial metadata.
- An explicitly disabled soundtrack remains intentional `music.mode:"none"`.
- Explicit local `music.mode:"file"` remains a local file source.
- User-edited or blank creative fields are not silently replaced.

Browser draft migration uses fingerprints. It updates only a known untouched
legacy preset. If even one artistic field was customized, do not overwrite it.

## 10. Quality gates

Main files:

- `src/vision.ts`
- `src/reference-quality.ts`
- `src/research-runtime.ts`
- `scripts/research-qa.py`
- `src/temporal-review.ts`
- `src/studio-supervisor.ts`
- `src/media.ts`
- `src/production.ts`

Implemented guards:

- nine chronological candidate frames for High review;
- reject extra/missing limbs, fingers, faces, props or objects;
- reject morphing, duplicated features, flicker, texture crawling, ghosting,
  text, logo and object-count jumps;
- optical-flow residual QA in the local `.venv-qa`;
- exact decoded boundary check for continuous joins;
- three ordered frame samples per shot in final-film review;
- A/V duration, stream and frame-count checks;
- loudness and true-peak checks;
- no mock replacement in the production UI.

Be careful with false claims:

- still-frame Vision QA does not prove full motion physics;
- optical flow is technical diagnostics, not semantic correctness;
- audio event detection is signal presence, not exact semantic sync;
- sampled QA is not a substitute for human review.

## 11. File map

### Core orchestration

- `src/main.ts`: CLI command dispatch and lock-wrapped execution.
- `scripts/start.mjs`: one-command startup, environment, readiness and browser.
- `src/server.ts`: HTTP API, queue, project control, provider polling,
  hosted bridge and permanent deletion.
- `src/production.ts`: complete production pipeline and checkpoints.
- `src/studio-lock.ts`: PID/process-start/token lock implementation.
- `src/job-runtime.ts`: live progress, task count and ETA model.

### Blueprint and prompt

- `src/contracts.ts`: Blueprint validation and contracts.
- `src/film-brief.ts`: editable Film Brief semantics.
- `src/film-preset.json`: default cinematic profile.
- `src/chatgpt.ts`: strict ChatGPT prompt, copyable JSON contract and repair.
- `src/director.ts`: local Ollama planning.
- `src/ollama-schemas.ts`: structured model output schemas.

### Providers and execution

- `src/phosphene.ts`: Phosphene discovery, submit, wait, download and cancel.
- `src/vision.ts`: Ollama Vision and contact-sheet review.
- `src/comfyui.ts`: optional ComfyUI/Wan adapter.
- `src/execution-profile.ts`: request-local provider stack.
- `src/preflight.ts`: real model/capability readiness.
- `src/advanced.ts`: H3/LTX/LoRA and provider routing policy.
- `src/phosphene-finish.ts`: capability-selected upscaling/finish.

### Quality and exports

- `src/media.ts`: FFmpeg, validation, loudness and subtitles.
- `src/soundtrack.ts`: score planning and score fitting.
- `src/timeline-export.ts`: JSON, CSV, EDL and FCPXML.
- `src/provenance.ts`: disclosure, hashes and C2PA-ready sidecar.
- `src/reference-manifest.ts`: reference roles and anchors.
- `src/continuity.ts`: wardrobe, prop and story-state ledger.

### Frontend and deployment

- `src/dashboard.html`: complete vanilla HTML/CSS/JS dashboard.
- `scripts/build-web.mjs`: builds static `dist/`.
- `vercel.json`: hosted dashboard headers.
- `docs/REMOTE-DEPLOY.md`: local bridge deployment.

### Tests

- `tests/v41-local-parity.test.ts`: broad integration and queue/runtime cases.
- `tests/studio-lock.test.mjs`: live/stale lock behavior.
- `tests/remote-bridge.test.mjs`: token, CORS and hosted static build.
- `tests/art-direction.test.ts`: preset and UI synchronization.
- `tests/film-brief.test.ts`: editable brief and YuE2 normalization.
- provider, QA, output, continuity and sequence tests cover the remaining
  focused areas.

## 12. Complexity hotspots

Approach these carefully:

1. `src/production.ts`: checkpoint state and every production phase share one
   object. Small changes can invalidate Resume compatibility.
2. `src/server.ts`: queue persistence, active worker, external provider and
   deletion logic overlap.
3. `src/job-runtime.ts`: provider state, checkpoint state and persistent
   timing must be merged without faking values.
4. `src/dashboard.html`: one large vanilla document; state, polling, drafts
   and modal actions are coupled.
5. `src/contracts.ts`: Blueprint compatibility and exact prompt contracts.
6. `src/production-estimate.ts`: H3-only ETA with explicit uncovered work.
7. `src/studio-lock.ts`: PID reuse and lock ownership safety.

Do not perform broad refactors in these files while a live render is running.
Make narrow changes and run focused tests before full tests.

## 13. Environment and commands

Required:

- Node 24.16.0, from `.nvmrc`;
- pnpm 10.x;
- macOS arm64;
- FFmpeg/FFprobe;
- local Phosphene;
- local Ollama models;
- optional `.venv-qa` for OpenCV motion diagnostics.

Setup:

```sh
nvm use 24.16.0
pnpm install --frozen-lockfile
pnpm start
```

Dashboard:

```text
http://127.0.0.1:4177
```

Validation:

```sh
pnpm run typecheck
pnpm test
pnpm run test:server
pnpm run test:smoke
pnpm run build:web
```

Last full validation before this handoff:

- 192/192 tests passing;
- TypeScript strict check passing;
- hosted dashboard build passing;
- VS Code Problems: 0.

## 14. Non-negotiable guardrails

Do not:

- reset or delete the user's `workspace/`;
- remove `.gpu.lock` while its recorded PID is genuinely alive;
- run two queue workers for the same workspace;
- use browser state as the only runtime clock;
- treat provider percentage as whole-pipeline percentage;
- set fake total ETA for image, Ollama, LTX or local QA when the provider does
  not publish it;
- turn `waiting_external` into a terminal failure solely because a manual
  provider job is busy;
- hide a project instead of permanently deleting it;
- silently delete external references or unrelated model weights;
- restore an old Film Brief preset over explicit user edits;
- reintroduce commercial/personal music downgrade logic;
- add visible AI watermark or text overlay;
- claim exact semantic lip sync, physical correctness, closed-model parity or
  native 2K generation without verification.

## 15. Recommended Codex work order

1. Fix durable runtime continuity in Section 2.
2. Add an immutable logical runtime plan so completed/total tasks are exact
   rather than estimated.
3. Add browser/server-restart integration tests.
4. Update UI labels once values are durable and exact.
5. Reconcile the stale YuE2 paragraph in `README.md`.
6. Run targeted tests, full tests, typecheck, web build and Problems.
7. Verify the live browser after a real page reload and a controlled server
   restart.
8. Do not interrupt an active production worker while performing those
   checks.

## 16. Fast triage questions

When the user reports a runtime issue, inspect in this order:

1. Does `.gpu.lock` point to a live PID with matching process-start marker?
2. What is the queue `job.status`?
3. What is the project `state.status`, `state.phase` and `state.current`?
4. Does the active step contain a persistent provider `jobId`?
5. Does `state.runtime` and the active step contain `taskStartedAt`?
6. Is `job.firstStartedAt` present? If not, use compatible migration, then
   never let it reset.
7. Is Phosphene's current/queue/history row owned by this job?
8. Is the displayed provider percent being confused with pipeline percent?
9. Is the UI reading a fresh `/api/jobs` value every second?
10. Did a server restart lose only display metadata, or did the worker itself
    stop?

This distinction is the central reliability principle of the project:
the worker, provider and dashboard must be able to reconnect through durable
queue/checkpoint state without treating a page reload as a new production.
