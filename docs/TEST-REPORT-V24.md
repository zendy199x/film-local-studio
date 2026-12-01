# v2.4 verification
- 28/28 Node tests passed, including scoped revision and ASS colors/timestamps.
- TypeScript strict check passed using installed global tsc and Node typings.
- Fresh HTTP end-to-end 15s mock passed, including bilingual playback range, revision patch application and rejection of cast changes, settings validation, and origin rejection.
- The 15-second A Paper Star mock was also rerun directly using existing checkpoints; both subtitle exports succeeded. Visual inspection of the 7-second frame confirms EN white, VI yellow, readable Vietnamese accents.
- Prior v2.3 export matrix results are historical; not rerun in full for v2.4.
- pnpm is declared and scripts migrated, but unavailable in this Linux sandbox: Corepack registry DNS failure. Underlying Node commands were tested directly. pnpm install/run on Mac not yet verified.
- Live Phosphene v5.0.99, local Ollama inference and Whisper remain untested on target hardware. Quality, motion, character consistency and sound are not guaranteed by technical tests. Revision rerenders the complete new project; no selective cache reuse. No paid features called.
- Public API checked: https://phosphene.video/docs/api/ and https://phosphene.video/docs/audio/ .
