export const REFERENCE_PROFILE_ID='reference-commercial-m1max64-v3';

export const referenceProfile={
    id:REFERENCE_PROFILE_ID,
    visual:{
        medium:'handcrafted painterly cinematic stylized 3D / illustrated 2.5D',
        character:'sculptural graphic planes, readable silhouettes, designed hair/fur clumps, restrained expressive exaggeration',
        surfaces:'matte tactile cloth, paper, wood, skin and metal; subtle brush texture; no glossy toy CGI',
        lighting:'motivated practical warm/cool contrast, coherent contact shadows and atmospheric depth',
        composition:'foreground/midground/background, stable screen axis, readable eye lines and action hierarchy',
        coverage:'wide geography setup, medium action, decisive object/contact insert, expressive reaction close-up, recurring visual motif and final wide payoff',
        grade:'story-led palette, not one fixed LUT: warm daylight, restrained cool negative space, low-key night and controlled saturated fantasy only when motivated',
        motion:'one readable camera intention per shot, chronological action, physical weight, anticipation/contact/follow-through and a held readable reaction'
    },
    narrative:{
        structure:'visual hook, desire and stakes, cause-and-effect escalation, turning point, earned emotional payoff and final visual echo',
        emotion:'quiet observation, expressive eyes and body language, meaningful negative space, purposeful silence and reaction time before the cut',
        continuity:'stable identity, wardrobe, prop state, geography, light logic, screen direction and physical contact across every angle and engine',
        originality:'adapt the visual grammar only; never copy source characters, stories, brands, frames, logos, captions, watermark or soundtrack'
    },
    pacing:{
        action:'1.5–3 second shots, median near 2 seconds; anticipation, contact and reaction remain readable',
        comedy:'clear setup, anticipation and punchline; fast inserts may sit below 2 seconds',
        story:'2–4 second shots with a reaction hold at emotional turns',
        drama:'3–7+ seconds; deliberate silence, longer facial and spatial holds',
        fantasy:'let difficult reveals, silhouettes and spatial transformation breathe for 3–7+ seconds when geography is changing',
        observedMedianSeconds:{actionComedy:1.87,urbanAction:2.07,storyMontage:2.42,drama:3.97,restrainedDrama:17.93},
        rule:'These are observed planning baselines, not hard clip limits. The story can use 3/5/10-second generated windows and trim/hold only after generation.'
    },
    audio:{
        integratedLUFS:-14.1,
        targetLUFS:-14,
        truePeakDbTP:-1.5,
        actionLraLU:[3,6] as const,
        storyLraLU:[6,10] as const,
        dramaLraLU:[10,13] as const,
        music:'one original generated motif with emotional variation, continuous across cuts, dialogue-forward and allowed to breathe in quiet transitions',
        foley:'material, contact, movement, room tone and distance cues synchronized to visible actions; no generic ambience bed or duplicated speech',
        perspective:'alternate intimate close detail with wider environmental sound and use motivated rises, drops and silence for story turns'
    },
    references:{
        sourceSet:['0fa6','157a','1bf9','29b6','2b0a','5d51','57c3','66e5','9b0e'],
        container:'1276x720, 30 fps, 44.1 kHz stereo AAC',
        measuredDurationsSeconds:{'0fa6':30.18,'157a':100.33,'1bf9':30.18,'29b6':56.79,'2b0a':58.33,'5d51':54.42,'57c3':153.69,'66e5':53.26,'9b0e':97.45},
        note:'Nine locally measured references guide original visual grammar, pacing and audio dynamics only. No source frame, identity, story, logo or soundtrack is reused.'
    }
} as const;

export const referenceProfileContract=`Reference-derived cinematic craft profile (${REFERENCE_PROFILE_ID}): the active Film Brief style is authoritative and must never be overridden by this reference grammar. Use ${referenceProfile.visual.coverage}. Keep ${referenceProfile.visual.motion}. Lighting and grade must be ${referenceProfile.visual.grade}. Build ${referenceProfile.narrative.structure}. Use ${referenceProfile.narrative.emotion}. Enforce ${referenceProfile.narrative.continuity}. ${referenceProfile.narrative.originality}. Genre pacing: action ${referenceProfile.pacing.action}; comedy ${referenceProfile.pacing.comedy}; story ${referenceProfile.pacing.story}; drama ${referenceProfile.pacing.drama}; fantasy ${referenceProfile.pacing.fantasy}. ${referenceProfile.pacing.rule} Audio master target ${referenceProfile.audio.targetLUFS} LUFS integrated (the nine measured references cluster near ${referenceProfile.audio.integratedLUFS} LUFS) and no higher than ${referenceProfile.audio.truePeakDbTP} dBTP after encoding; action LRA ${referenceProfile.audio.actionLraLU[0]}–${referenceProfile.audio.actionLraLU[1]} LU, story ${referenceProfile.audio.storyLraLU[0]}–${referenceProfile.audio.storyLraLU[1]} LU, drama ${referenceProfile.audio.dramaLraLU[0]}–${referenceProfile.audio.dramaLraLU[1]} LU. ${referenceProfile.audio.music}. ${referenceProfile.audio.foley}. ${referenceProfile.audio.perspective}. When YuE2 is enabled, use the best original full-film score for every usage metadata; never downgrade the soundtrack because of a personal/commercial label.`;
