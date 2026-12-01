import type {Blueprint} from './contracts.ts';
import {nativeSequencePlan,sequencePolicy} from './sequence.ts';
import {referenceCapabilityIssues,referenceRoles} from './reference-manifest.ts';
import {complianceRequirements} from './provenance.ts';

export function buildAgentPlan(b:Blueprint){
    const native=nativeSequencePlan(b);
    const approvals=[
        ...(sequencePolicy(b)==='native'&&!native.length?[{kind:'capability',name:'Native sequence',action:'No contiguous shot set matches the documented 3/5/10-second LTX or 30/45/60/90/120-second One Shot contract. Revise timing or use auto/per-shot.',blocking:true}]:[]),
        ...referenceCapabilityIssues(b).map(x=>({kind:'capability',name:x.name,action:x.action,blocking:true})),
        ...complianceRequirements(b).filter(x=>x.state!=='ready').map(x=>({kind:'compliance',name:x.name,action:x.action,blocking:true})),
        ...(!b.continuity?[{kind:'quality',name:'Continuity ledger',action:'Add a global continuity ledger and per-shot direction before live production.',blocking:true}]:[]),
        ...(b.review?.mode!=='vision'?[{kind:'quality',name:'Vision QA',action:'Technical-only production was selected; artistic QA requires local Ollama Vision.',blocking:false}]:[])
    ];
    const seconds=b.shots.reduce((n,s)=>n+s.seconds,0);
    const nativeShots=new Set(native.flatMap(g=>g.shots));
    return {
        schemaVersion:1,
        project:{id:b.id,title:b.title,usage:b.usage,seconds,shots:b.shots.length,quality:b.quality,output:[b.width,b.height,b.fps]},
        sequence:{policy:sequencePolicy(b),nativeGroups:native,nativeShots:nativeShots.size,perShotFallback:b.shots.length-nativeShots.size},
        references:referenceRoles(b),
        productionStages:[
            'capability preflight',
            'canonical identity/location/prop assets',
            'explicit anchor validation',
            'LTX One Shot for stable compatible groups; strict H3 fallback; otherwise per-shot generation',
            'per-shot motion/audio/vision QA and take selection',
            'sound mix, subtitles and mastering gates',
            'human review, optional selective revision and publish',
            'AI disclosure, provenance and timeline handoff'
        ],
        estimate:{
            unit:'local GPU work units',
            minimumModelJobs:native.length+(b.shots.length-nativeShots.size),
            stillJobs:b.characters.length+b.locations.length+b.shots.length,
            voiceJobs:b.shots.filter(s=>s.dialogue).length,
            frames:Math.round(seconds*b.fps),
            note:'Planning estimate only. It is not a time or price quote; Phosphene throughput depends on installed weights, Apple Silicon model, memory pressure, retries and native availability.'
        },
        approvals,
        readyForSubmission:!approvals.some(x=>x.blocking),
        note:'No cloud generation or external approval service is contacted. Generate still performs fresh preflight before enqueueing.'
    };
}
