# Firm Local Studio 4.1 — local workflow parity

## What changed

v4.1 keeps Phosphene as the primary media engine and Ollama as the planning/Vision engine. It adds the orchestration capabilities normally supplied by cloud video canvases:

1. role-tagged references and explicit rights;
2. deterministic native-sequence compilation;
3. structured Ollama responses and a multi-image contact-sheet guard;
4. provenance/licence records and AI disclosure;
5. FCPXML/EDL/CSV handoff;
6. realtime queue log, checkpoint progress and partial/complete ETA;
7. immediate owned-job cancellation across Phosphene, Ollama and ComfyUI;
8. safe resumable checkpoints plus deferred queue archiving after worker stop;
9. automatic blocked-to-waiting recovery when Phosphene is externally busy or reconnecting;
10. safe one-click project fork when ChatGPT reuses an ID owned by a different Blueprint;
11. local plan/estimate/approval API.

No proprietary Seedance, Veo, Aura or Higgsfield model weights are included. A 30-second One Shot is still chained local inference, not a single-pass model-equivalence claim.

## Install and validate

```sh
nvm use 24.16.0
pnpm install --frozen-lockfile
pnpm run typecheck
pnpm test
pnpm start
```

Merge the v4.1 values from `.env.example` into the local `.env`. The application never downloads a model or accepts a licence automatically.

## Native sequence policy

Set `sequence` in the Blueprint or use the environment override:

```json
{
  "sequence": {
    "mode": "auto",
    "maxShots": 4
  }
}
```

- `auto`: use compatible groups that the running Phosphene advertises; otherwise use per-shot fallback.
- `native`: stop if the requested native group is unavailable.
- `per-shot`: never compile a native group.
- `STUDIO_NATIVE_SEQUENCE=0|native|auto` overrides the Blueprint policy.

The compiler currently supports:

- 2–4 LTX shots in an exact 3/5/10-second total; no dialogue, end keyframe, control reference or external native LoRA;
- Phosphene One Shot at exact 30/45/60/90/120-second totals.

Compatibility requires the same engine, location, cast order and wardrobe state. The renderer always extracts ordinary shot candidates and runs the existing Vision, audio, motion, boundary and take-selection gates. Auto mode never presents an unsupported native route as a successful generation.

## Reference manifest

```json
{
  "references": [
    {
      "id": "hero-first-frame",
      "kind": "image",
      "role": "first_frame",
      "description": "Approved opening composition",
      "file": "references/hero-opening.png",
      "rights": {
        "basis": "owned",
        "confirmed": true,
        "source": "Original production still"
      }
    }
  ],
  "shots": [
    {
      "id": "opening",
      "referenceIds": ["hero-first-frame"]
    }
  ]
}
```

Supported direct-image roles are `character`, `wardrobe`, `location`, `prop`, `style`, `first_frame` and `end_frame`. `first_frame` and `end_frame` bypass keyframe invention and remain subject to QA.

Motion/control roles (`motion`, `depth`, `pose`, `canny`, `segmentation`) require `STUDIO_CONTROL_ADAPTER`. The trusted executable receives:

```text
--image <anchor>
--control <reference>
--role <motion|depth|pose|canny|segmentation>
--output <pending-mp4>
--seconds <number>
--prompt <prompt>
--width <pixels>
--height <pixels>
--fps <rate>
[--audio <drive-wav>]
```

It must produce a complete A/V MP4 at the requested duration. Pending output and each take remain resumable/inspectable. Audio-reference and voice-reference roles are intentionally blocked until a verified adapter exists.

Reference paths are relative to the Blueprint directory. Browser queue submission refuses local reference files; use the CLI for file-based Blueprints.

## Ollama

Ollama is not used to generate image/video/music. It is used for:

- schema-constrained Blueprint planning;
- schema-constrained revision patches;
- Vision QA;
- prompt rewriting and local plan estimates.

Multiple images are combined into a row-major JPEG contact sheet before the request. The prompt identifies the ordered tile count. This removes the silent partial-image risk without depending on an Ollama cloud model.

## Provenance and compliance

Every approved master is remuxed with an `AI-generated and AI-assisted` comment and description. `exports/provenance.json` records:

- Blueprint, media and final hashes;
- engine, take and source dimensions per shot;
- interpolation/upscale transformations;
- reference and licence ledger;
- disclosure/compliance settings;
- optional embedded-signature result.

This sidecar is **C2PA-ready metadata, not a cryptographic signature by itself**. To sign through a reviewed local tool, configure:

```sh
STUDIO_PROVENANCE_SIGNER=/absolute/path/to/adapter
```

The executable receives `--input`, `--manifest`, and `--output`. A failed signer blocks publication; Studio does not create a success-shaped unsigned fallback when signing is configured.

AI provenance and disclosure metadata are always enabled. Studio does not add a
visible watermark/overlay, and the operator does not need a checkbox to keep
this output policy active.

Runtime preflight now also blocks duplicate submissions for an immutable project.
Matching paused/blocked checkpoints point to their existing Resume job; a
changed Blueprint under the same ID is rejected. Phosphene's live H3 tier ETA
is reported separately from work for which no reliable ETA is advertised.
Reference-heavy shots are packed into seven direct references plus one
row-major contact sheet when the engine's eight-input limit would otherwise be
exceeded.

Review the actual installed Phosphene and model terms before commercial
distribution. Studio does not collect or infer region/revenue and does not turn
that review into a runtime preflight declaration.

## Timeline handoff

Completed projects now contain:

- `timeline.json`: canonical Studio timeline and stems;
- `timeline.fcp.xml`: FCPXML with shot assets and emotional markers;
- `timeline.edl`: editable picture-order baseline;
- `timeline.csv`: relinking and review table.

The EDL is a cut-level timeline. It does not claim title or transition fidelity across every NLE.

## Pause, cancel and resume

The dashboard calls `/api/control` with `pause` or `cancel`.

- A queued job stops immediately.
- A running Phosphene/ComfyUI job finishes and copies its checkpoint.
- The production process then stops at its next safe boundary.
- `cancel` means stop the request, not erase completed takes.
- Resume clears the control request and requires explicit confirmation after queue/lock reconciliation.
- Checkpoints record SHA-256 digests for local music and Foley. Resume requires
  the original bytes, including when a file has been replaced at the same path.
  Older checkpoints with local audio and no saved digests require a new project
  ID. Older checkpoints without local audio can Resume under their saved policy.

No running external job is killed or resubmitted without reconciliation.

## Agent plan API

POST `/api/agent-plan` with the same Blueprint/settings/brief payload as Generate:

```json
{
  "project": {"id": "film-id", "seconds": 60},
  "sequence": {"nativeGroups": []},
  "estimate": {"frames": 1800},
  "approvals": [],
  "readyForSubmission": true
}
```

The estimate counts work units, not elapsed minutes or a cloud price. `/api/generate` still performs fresh preflight.

## Remaining hard limits

- No native closed-model parity with Seedance/Veo.
- No 30-second 1080p/4K single-pass claim.
- No semantic guarantee for sound-event timing or lip sync.
- No bundled C2PA signing certificate.
- No guarantee that every optional CUDA/Metal sidecar runs on the installed Mac.
- 4K remains delivery resolution unless the active model or upscaler proves native detail.
