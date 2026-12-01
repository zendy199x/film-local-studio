# Reference-driven cinematic quality / v2.8

Reviewed 8 newly attached files (`*(3).mp4`) with ffprobe and six sampled positions per file. All headers report 1276×720 at 30 FPS and 44.1 kHz audio. `57c3(3)` failed decoding at later sampled positions (partial file / invalid NAL). Only available frames were used; no claim about the unavailable ending. The review is of sampled images and container metadata, not a complete listening or motion analysis. No original assets are reused for production.

| Reference | Header duration | Observed visual technique |
| --- | ---: | --- |
| 157a | 100.33 s | Gym, warm high windows, consistent boy and coach, distinct scale, wide/medium/object insert and reaction. |
| 1bf9 | 30.18 s | Child and armored knight, metallic/cape materials, contrasting scale, reverse angles, wide landscape payoff. |
| 29b6 | 56.79 s | Urban pursuit, recurring red shirt and cap, directional movement, donut prop and reaction. |
| 2b0a | 58.33 s | Sunny chase/comedy, recurring skateboard and street geography, physical anticipation and response. |
| 57c3 | 153.69 s (header only) | Readable early frames: human/dog, rural stone textures, muted landscape. Later samples unavailable. |
| 5d51 | 54.42 s | Cool nocturnal palette, red car/rose/ring motif, warm luminous fantasy reveal. |
| 66e5 | 53.26 s | Cold office/bus shelter, recurring silhouette and restrained negative space, dog reunion. |
| 9b0e | 97.45 s | Repeated protagonist, montage of different jobs and wardrobe, object insert, warm intimate payoff. |

## Operational interpretation

- Story/visual bible before shots: stable identifiers, character/wardrobe, geography, prop states, screen direction and emotional intent.
- Generate multiple reference candidates and reject mismatches before locking canon. In High Hybrid select up to 2 accepted candidates within a maximum of 3 tries. Rank the weakest of identity/style/composition/continuity first, then mean; any blocking defect rejects the take. Keep report and original candidates. This is a heuristic, not calibrated artistic or identity accuracy.
- High H3 Best with reference-conditioned start frame, optional end frame, plausible acting and one deliberate camera move. Use LTX High for dialogue if supported. 30 FPS output is recommended; native frames and export are not equivalent.
- Native dialogue/scene audio must be present, cover the shot and be audible before take acceptance. For non-dialogue H3 v2a sound generation, validate regenerated sound separately. Preserve audio from actual a2v clip in final edit; avoid doubled dialogue. Whisper optional for speech/timing, not exact lip sync. YuE2 is selected for the highest-quality soundtrack regardless of personal/commercial metadata; operator-provided music files remain available through the CLI without a Studio rights-gate. Provider/runtime model acceptance remains separate and is reported honestly. Loudness target -14 LUFS is the existing studio policy, not a fresh measurement from these uploads.
- Export no mock by default, validate media, subtitles and A/V duration. Use human review of full scene and soundtrack before publication. No automatic claim of parity with Seedance or the reference authors' workflow. Actual model/runner needs verification on Mac.
