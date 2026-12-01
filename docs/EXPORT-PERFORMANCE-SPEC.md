# Export Performance Specification

## Objective

Produce the validated `final.mp4` as quickly as possible on the target M1 Max
without lowering picture or audio quality and without weakening corruption,
duration, frame-count, subtitle, loudness, or provenance checks.

## Tech Stack

- Node.js 24.16.x and TypeScript 5.9.x.
- FFmpeg/FFprobe from the configured trusted local binaries.
- H.264 `libx264` delivery encoding. High remains `medium` / CRF 16.
- MP4 stream copy for concat, subtitle mux, disclosure metadata, and other
  container-only transformations.

## Commands

```sh
pnpm run test:exports
node --test tests/output.test.ts tests/studio-supervisor.test.ts tests/audio-gates.test.ts
pnpm run typecheck
pnpm test
pnpm run test:server
pnpm run build:web
```

## Project Structure

- `src/media.ts`: trusted FFmpeg execution, probing, decoding, and media gates.
- `src/output.ts`: export settings, subtitle mapping, and delivery encoding.
- `src/production.ts`: master assembly, final review, derivative export, publish.
- `src/provenance.ts`: disclosure remux, optional signer, and hashes.
- `tests/`: fast regression tests.
- `scripts/test-export-matrix.ts`: real FFmpeg export compatibility matrix.

## Code Style

Keep changes surgical and match the existing compact TypeScript style. Prefer
explicit stream maps and codecs, for example:

```ts
media.ff(['-i', picture, '-i', master, '-map', '0:v:0', '-map', '1:a:0',
  '-c:v', 'copy', '-c:a', 'aac', candidate]);
```

## Testing Strategy

- Unit-test pure export policy and encoding arguments first.
- Use real local FFmpeg for stream-copy identity, invalid-media, frame-count,
  audio, subtitle, resolution, and FPS integration checks.
- Record before/after wall time, but guard CI with deterministic scan counts and
  stream identity rather than flaky timing assertions.
- Run focused tests after every slice, then the full validation commands.

## Boundaries

- Always: preserve final resolution/FPS, Rec.709 tags, 48 kHz stereo, exact
  decoded frame count, subtitle metadata, -14 LUFS target, and -1.5 dBTP limit.
- Always: leave one full video decode and one full audio/loudness validation on
  every canonical final artifact after its last material transformation.
- Ask first: add dependencies, change the delivery codec, or enable a hardware
  encoder as the High default.
- Never: trade quality for speed, interrupt a live worker, remove provenance,
  skip QA, or overwrite a validated export during fallback.

## Success Criteria

1. High output remains `libx264 -preset medium -crf 16`.
2. Picture concat, soft-subtitle mux, and disclosure metadata use stream copy;
   the video packet stream remains identical across those steps.
3. FFmpeg uses automatic thread selection unless a call explicitly needs a
   deterministic/safe limit.
4. The canonical publish path performs no redundant full decode of the same
   unchanged artifact, while corrupt media and incorrect frame/audio metadata
   still fail.
5. A burned bilingual derivative is generated only when
   `STUDIO_REQUIRE_BURNED_SUBTITLES=1`; selectable EN/VI tracks remain in
   `final.mp4` otherwise.
6. The export matrix handles FFmpeg builds without libass instead of failing.
7. Focused tests, the full suite, typecheck, server test, smoke test, and web
   build pass, with an observed before/after benchmark recorded in the handoff.

## Open Questions

- Hardware VideoToolbox delivery encoding is intentionally out of scope because
  it changes rate control and cannot guarantee unchanged quality. It can be
  evaluated later as an explicit opt-in profile with objective quality metrics.

## Implementation Plan

- [ ] Task 1: make the real-FFmpeg matrix portable across builds with and
  without libass.
  - Acceptance: the no-libass path validates the canonical soft-subtitle
    master and reports the burned derivative as unavailable.
  - Verify: `pnpm run test:exports`.
- [ ] Task 2: remove the global two-thread ceiling and repeated successful-path
  probes without changing any codec or filter.
  - Acceptance: FFmpeg automatic threading is used and `verify()` probes once.
  - Verify: focused media/export tests and before/after encode timing.
- [ ] Task 3: make the lossless canonical export the default and the lossy
  burned derivative explicit.
  - Acceptance: default output contains selectable EN/VI tracks and does not
    re-encode video; setting `STUDIO_REQUIRE_BURNED_SUBTITLES=1` retains the
    existing burn-in behavior or fails clearly when libass is unavailable.
  - Verify: unit policy tests plus server/mock export integration.
- [ ] Task 4: remove redundant full decodes around lossless disclosure remuxes
  while preserving final structural, frame-count, and loudness gates.
  - Acceptance: one canonical post-remux full video gate and one audio/loudness
    gate remain; video packet identity is tested.
  - Verify: focused corruption/frame/audio/provenance tests, then full suite.
- [ ] Checkpoint: record benchmark, run all commands in Success Criteria, and
  review the final diff for quality or recovery regressions.
