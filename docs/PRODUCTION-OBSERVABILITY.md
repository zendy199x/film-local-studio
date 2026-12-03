# Production observability and live output review

Last reviewed: 2026-12-03

This document records the ideas evaluated from
[`Blizaine/Maestro`](https://github.com/Blizaine/Maestro) and
[`bkingfilm/lapian-notes`](https://github.com/bkingfilm/lapian-notes), and the
parts implemented in Firm Local Studio.

## Research findings

### Maestro

Useful operational ideas:

- a shot card can expose its anchor, every take, QA state and selected take;
- an intermediate preview must be labelled approximate or temporary;
- the generation queue and the completed-output gallery are different
  surfaces;
- stale, rejected and accepted outputs should have explicit states;
- retry actions should preserve accepted work and operate on a fingerprinted
  shot or take;
- reconnecting to a running job must show the saved state, not replay a new
  generation.

Maestro's licence is the WanGP Non-Commercial Evaluation License 1.1, not an
OSI licence. The project is not a source of commercial copyable Studio code,
strings or styling. Only abstract workflow ideas were adapted.

Relevant public evidence:

- `ui/src/components/MainContent/GenerationPreview.tsx`
- `ui/src/components/DirectorDashboard/DirectorDashboard.tsx`
- `ui/src/stores/useStore.ts`
- `app/services/job_lifecycle.py`
- `docs/Generation-preview.md`

### Lapian Notes

Useful information-architecture ideas:

- a film-level strip with one card per shot;
- a selected-item inspector with the media at the top;
- previous/next navigation;
- per-item completeness and diagnostics;
- a preview-before-apply step for AI output;
- explicit stalled/not-running states;
- a compact status line with honest timestamps.

Lapian Notes is MIT-licensed, but this Studio implementation still uses the
repository as product and flow research, not as copied code or styling.

Relevant public evidence:

- `src/components/FrameTimeline.tsx`
- `src/components/InspectorPanel.tsx`
- `src/components/WorkflowGuide.tsx`
- `src/hooks/useVideoPlayback.ts`
- `src/lib/aiImport.ts`

## Implemented in Studio

The Production queue now includes a shot-level live output area:

- planned shot cards before generation begins;
- anchor images as soon as reference composition exists;
- raw and normalized video candidates as soon as their renamed files are
  complete;
- one selected inspector for the active, latest or approved shot;
- take controls with selected, passed and needs-work states;
- render/QA durations and speed lane when recorded by the pipeline;
- a reviewed take only after `approved-*` and `review-ready-*` are both done;
- a direct handoff to Review & Retake for approved shots;
- the final master only after publication is complete.

Preview data is returned by `/api/jobs` as `productionPreview`. The browser
does not receive local filesystem paths. Media URLs go through:

```text
/api/render-artifact/<project-folder>/<shot>/<artifact>
```

Allowed artifacts are generated from an exact allowlist:

- `anchor`
- `end-anchor`
- `take-1-raw` through `take-3-raw`
- `take-1-picture` through `take-3-picture`
- `review`

Range requests are supported for MP4 seeking. Review files are unavailable
until the checkpoint marks the shot approved and its review preview ready.
The endpoint rejects unknown shots/artifacts and unsafe, symlinked or missing
files.

## Quality and browser semantics

- Candidate video is labelled temporary until QA accepts it.
- Only one selected MP4 is loaded with metadata. The filmstrip uses images or
  lightweight placeholders.
- Autoplay is not used. This avoids mobile autoplay and remote-browser
  surprises.
- Hosted UI requests include the existing pairing token in the media URL.
- The preview region preserves its selected shot and take when queue cards are
  rebuilt by status changes.
- The output does not claim to be the final commercial master until export
  and full technical gates complete.

## Deliberately not adopted

- No unsupported live denoising stream. Phosphene's Studio status currently
  does not provide a verified stable frame-preview contract.
- No code, CSS, prompt text or UI strings copied from Maestro.
- No browser-only persistence copied from Lapian Notes. Studio keeps the
  authoritative checkpoint and media on local disk.
- No silent enum coercion copied from Lapian's analysis import. Blueprint
  enums remain strict.
- No timeline-emotion claims are fabricated. Planned intent and measured QA
  stay separate.

## Next UX extensions

Priority follow-ups:

1. Add a compact audio/QA lane to the filmstrip once measured metrics exist.
2. Add stale markers when an upstream anchor or policy changes.
3. Add a fingerprint-gated single-shot retake action from the inspector.
4. Add an explicit "new revision from this take" flow instead of rebuilding
   the full project.
5. Calibrate any completeness meter against real checkpoint states rather
   than synthetic percentages.
