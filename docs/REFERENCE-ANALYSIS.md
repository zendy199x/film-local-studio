# Reference-derived film profile
Source: user-supplied Instagram MP4 (9b0e). Measured 1276×720, 30fps, 97.333s video, AAC stereo 44.1 kHz, 97.451s audio. FFmpeg ebur128: -14.1 LUFS integrated, LRA 6.3 LU, true peak -0.8 dBTP. Frame scene threshold 0.30 yielded 30 changes; not exact manual shot count. Contact sheet sampled every four seconds: delivery worker, elevator close-up and overhead, traffic, restaurant service, mascot work, night labor, saved cash, ring insert and hospital proposal. Stylized painterly 3D-like animation with recurring character identity and changing wardrobe, warm/cool light, expressive faces, montage, insert shots, restrained reaction at ending. Audio tracks could not be separated or semantic timing fully verified from final mixed MP4. Exact generator or workflow unknown.

Production design target: original 90–100s stories, approximately 30 short shots, 16:9, 30fps, visual storytelling and clear reaction holds, fixed character/location references, wardrobe by scene, one movement per shot, voice before animation. Technical mix target -14 LUFS integrated, -1.5 dBTP pre-AAC for headroom (not a guarantee after encoding). No use of the supplied video's actual frames or soundtrack as generated assets. `cinematic-97s.json` is an original story and proposed shot pacing, not a reproduction of the reference. The prompt and audio mixer are design decisions inspired by the observations; no claim of equivalence to the reference.

## Four additional references (v2.1)

Measured using ffprobe, FFmpeg ebur128 true-peak, and scene-change filter with downscale 320px and threshold 0.35. Eight uniformly spaced stills inspected per source. No source soundtrack separation, no speech transcription, no inference of exact original generation tools. Cut candidates are approximate: camera movement may be detected as cuts and subtle cuts missed.

| Source suffix | Seconds | FPS | Pixels | I LUFS | LRA LU | True peak dBTP | Candidate cuts |
|---|---:|---:|---|---:|---:|---:|---:|
| 0fa6 | 30.18 | 30 | 1276x720 | -14.2 | 5.7 | -0.7 | 4 |
| 1bf9 | 30.18 | 30 | 1276x720 | -14.4 | 6.2 | -0.7 | 9 |
| 5d51 | 54.42 | 30 | 1276x720 | -14.1 | 3.6 | -1.4 | 8 |
| 29b6 | 56.79 | 30 | 1276x720 | -14.2 | 4.6 | 0.0 | 20 |

0fa6: consistent couple and apartment, repeated eyelines, warm practical light against blue exterior, phone insert and reaction; use single speaker and readable mouth start.
1bf9: knight and child, silver armor, blue cloak, warm sky; alternate close-ups and wide shots, physical gestures communicate emotion. Hold emotional moments rather than cutting too rapidly.
5d51: moonlit grass, red car, red ring box, blue clothing and warm fantasy climax. Track prop state and lighting shift as deliberate story events, not continuity errors.
29b6: stylized action pursuit, white-haired character and red-shirt character, repeated directional movement across streets and bridge, shoe/cat insert and final reaction. Use clear screen direction, short shots, action/reaction cuts.

Implementation consequences: persistent wardrobe/prop/beat ledger, reference images, same-location continuation frames, sampled QA, separate picture lock and sound pass, gain envelopes and final loudness gates. Long emotional references from earlier analysis have broader LRA than action examples. Do not flatten every film to identical dynamics. Target -14 LUFS, not the source with peak 0.0; preserve headroom. Reference material is used only for analysis; no original media distributed in the ZIP. `reference-metrics-new.json` contains raw measurements.

## v2.4 reference review
Nine re-uploaded MP4s were inspected at 10%, 35%, 60%, 90% of their duration. `reference-metrics-v24.json` records source durations, dimensions and rates. The anniversary dialogue (0fa6) uses reaction/insert shots, knight film (1bf9) uses contrasting scale and gestures, boxing film (157a) uses action montage, 29b6/2b0a use consistent costume and spatial action, 57c3 and 66e5 use repeated visual motifs and restrained drama, 5d51 uses ring inserts and lighting as payoff, 9b0e uses purposeful wardrobe changes and work montage. These are sample-frame observations, not verified original production methods. No original media is bundled or reused in new films. Audio design rules derive from the earlier reference metrics and general production practice, not separated stems or exact action-by-action audio alignment.
