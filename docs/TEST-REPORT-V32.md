# v3.2 — QHD export verification

## Changes
- 2560×1440 and 1440×2560 accepted by dashboard, output settings and Blueprint validation; shared allowed-size definition.
- Both ChatGPT director documents updated; prompt test covers both orientations.
- Native inference sizing, High CRF 16, AAC 320k, cinematic preset, flexible 60-second target, provider and existing ENV unchanged.

## Verified in Linux (Node 22.16.0, FFmpeg 7.1.5)
- `NODE_OPTIONS=--experimental-strip-types node --test tests/*.test.ts tests/*.test.mjs`: 60/60 pass.
- `NODE_OPTIONS=--experimental-strip-types STUDIO_INTERPOLATION=repeat node scripts/test-export-matrix.ts`: 16 baseline FPS/subtitle combinations, 5 additional resolution checks and 2 QHD High 30fps checks with soft subtitles and simultaneous burned ASS, decoded audio/video, duration, dimensions and frame count all pass.
- The additional tests use synthetic one-second media only; not cinematic samples.
- 2K 60/120fps settings are accepted by validation; actual 2K 60/120fps export was not separately tested in this run. Existing 720p FPS matrix covers 60/120fps.
- No new native 2K generation or neural super-resolution; normal export uses Lanczos resize/pad. Existing interpolation adapters unchanged.
- Node 24.16.0, pnpm 10.26.2, macOS and real Phosphene/Ollama inference not exercised here. No Seedance quality equivalence claim.
