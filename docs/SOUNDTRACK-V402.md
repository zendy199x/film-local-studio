# v4.0.2 — Continuous cinematic soundtrack

## Reference audio

Nine original user clips were measured offline using FFmpeg EBU R128 on their mixed audio tracks. Integrated loudness ranged from -14.4 to -14.1 LUFS; LRA ranged from 3.0 to 12.7 LU. One decoded track exceeded 0 dBTP. Quiet interval detection used -45 dB for at least 0.5 seconds. These measures cannot identify music, instruments, beat, speech, emotion or Foley separately. No listening-based or source-separation analysis was performed. No reference soundtrack is copied into Studio. See REFERENCE-AUDIO-METRICS.json.

## Implementation

- `scorePlan`: full-film timing, emotion, beat, dialogue flag and gain. `scorePrompt`: one original instrumental score with an evolving motif and emotional arc. Uses existing YuE2 music_style API field; timestamp guidance does not guarantee musical timing.
- `fitScore`: verify source decode and non-silence; static bounded gain; one continuous stereo 48 kHz PCM score; crossfade overlaps for short sources, bounded at 32 copies; trim and end fade; verify fitted coverage and audible signal. Crossfade is not beat matching; prefer a complete score of appropriate duration. Long scores are trimmed, not recomposed. No new music generated without user consent.
- `shapeMusic`: smoother gain ramps up to 1.2 seconds before cuts, applies even without continuity object. Existing sidechain dialogue ducking and two-pass master normalization retained (-14 LUFS, -1.5 dBTP target). The mix may still contain unwanted speech or score in native scene audio; not a source separator.
- `exports/soundtrack-plan.json` records planned cues and fitting diagnostics (not measured music synchronization). Existing audio/music.wav, music-shaped.wav and master.wav remain in project workspace.
- ChatGPT Director and the default Film Brief emphasize a continuous original score, emotional phrasing and purposeful silence. Enabling YuE2 generates `music.mode:"yue2"` for the selected project regardless of personal/commercial metadata, without a `nonCommercialAccepted` field or Studio rights-gate. Turning the soundtrack toggle off keeps intentional silence as `music.mode:"none"`. No local music path or fabricated fallback score is invented.
- Studio does not alter or bypass an installed provider/model's own runtime acceptance. It reports genuine provider requirements honestly while keeping its Blueprint, prompt and Commercial metadata unrestricted.

## Verification

130/130 tests passed on Linux Node 22.16.0 with experimental strip types; TypeScript strict check passed. New tests use synthetic tone/quiet audio solely as technical fixtures. No YuE2 inference, full listening review, browser interaction or M1 Max GPU test for this release. No claim of exact musical beat sync, independent Foley/ambience stems or commercial engine parity.

## References

- [Phosphene music API](https://phosphene.video/docs/music/)
- [FFmpeg filters](https://ffmpeg.org/ffmpeg-filters.html) (`acrossfade`, `sidechaincompress`, `loudnorm`)
