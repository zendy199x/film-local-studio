import {test} from 'node:test';
import assert from 'node:assert/strict';
import {chmodSync,existsSync,mkdirSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {validate} from '../src/contracts.ts';
import {nativeSequencePlan,nativeSequenceBeats,optimizeNativeSequencePlan} from '../src/sequence.ts';
import {oneShotPayload,oneShotRequestFromPlan} from '../src/native-sequence.ts';
import {compileShotReferences,referenceCapabilityIssues} from '../src/reference-manifest.ts';
import {visionContactSheet} from '../src/vision.ts';
import {captureFfmpeg,mockImage,mockVideo,probe} from '../src/media.ts';
import {aiDisclosure,buildProvenanceManifest,embedAIDisclosure,complianceRequirements} from '../src/provenance.ts';
import {buildAgentPlan} from '../src/agent-plan.ts';
import {buildEdl,buildFcpXml,framesTimecode} from '../src/timeline-export.ts';
import {ProductionControlRequested,checkpointControl} from '../src/job-control.ts';
import {audioEventPresence} from '../src/audio-review.ts';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {createServer} from 'node:net';
import {createServer as createHttpServer} from 'node:http';
import {setTimeout as sleep} from 'node:timers/promises';
import {cpus,totalmem} from 'node:os';
import {finishPolicy,finishRequirement,spatialUpscalerReady} from '../src/phosphene-finish.ts';
import {hardwareProfile,hardwareRequirement} from '../src/hardware-profile.ts';
import {readiness} from '../src/preflight.ts';
import {Production,checkpointResumeCompatibility} from '../src/production.ts';
import {withExecution} from '../src/execution-profile.ts';
import {estimateProduction,formatDuration} from '../src/production-estimate.ts';
import {referencePacking} from '../src/visual-memory.ts';
import {Phosphene} from '../src/phosphene.ts';
import {ollama} from '../src/vision.ts';
import {jobRuntime} from '../src/job-runtime.ts';
import {chatGPTProjectId} from '../src/chatgpt.ts';
import {acquireStudioLock,releaseStudioLock} from '../src/studio-lock.ts';

const sample=()=>JSON.parse(readFileSync(new URL('../examples/studio-demo.json',import.meta.url),'utf8'));

test('native sequence compiler groups exact LTX 5/10s takes and builds five-second One Shot beats',()=>{
    const b=validate(sample());
    b.shots=[0,1].map((i)=>({...structuredClone(b.shots[0]),id:'ltx-'+i,seconds:5,engine:'ltx' as const,dialogue:undefined,soundMode:'native' as const,endKeyframe:false}));
    b.continuity=undefined;
    const groups=nativeSequencePlan(b);
    assert.equal(groups.length,1);
    assert.equal(groups[0].kind,'ltx-multishot');
    assert.deepEqual(groups[0].shots,['ltx-0','ltx-1']);

    const h3=structuredClone(b);
    h3.shots=[0,1].map(i=>({...structuredClone(h3.shots[0]),id:'h3-'+i,seconds:5,engine:'h3' as const,dialogue:undefined,soundMode:'native' as const,endKeyframe:false,cinematic:undefined,motionExpected:false,action:'Observe the room and react quietly'}));
    const short=nativeSequencePlan(h3);
    assert.equal(short[0].kind,'ltx-multishot');
    assert.equal(short[0].engine,'h3');
    const shortOptions={seconds:[30],engines:{ltx:{available:true,qualities:[{key:h3.quality}]}}};
    const shortOptimized=optimizeNativeSequencePlan(h3,short,shortOptions,'auto');
    assert.equal(shortOptimized[0].engine,'ltx');
    assert.equal(shortOptimized[0].requestedEngine,'h3');
    assert.match(shortOptimized[0].routeReason||'',/native multi-shot/);

    b.shots=[0,1,2].map(i=>({...structuredClone(b.shots[0]),id:'one-'+i,seconds:10,engine:'h3' as const,dialogue:undefined,soundMode:'native' as const,endKeyframe:false,cinematic:undefined}));
    b.quality='high';
    const one=nativeSequencePlan(b);
    assert.equal(one[0].kind,'oneshot');
    assert.equal(one[0].seconds,30);
    assert.equal(nativeSequenceBeats(b,one[0]).length,6);
    const options={
        seconds:[30,45,60,90,120],
        engines:{
            h3:{available:true,qualities:[{key:'standard'},{key:'high'}]},
            ltx:{available:true,qualities:[{key:'standard',eta_min:11.36},{key:'high',eta_min:12.38}]}
        }
    };
    assert.equal(oneShotPayload(oneShotRequestFromPlan(b,one[0]),options).quality,'high');
    const optimized=optimizeNativeSequencePlan(b,one,options,'auto');
    assert.equal(optimized[0].requestedEngine,'h3');
    assert.equal(optimized[0].engine,'ltx');
    assert.match(optimized[0].routeReason||'',/LTX One Shot High/);
    const action=structuredClone(b);
    action.shots.forEach(shot=>{shot.action='Run and jump during a fast fight chase';shot.motionExpected=true;});
    const actionGroup=nativeSequencePlan(action);
    assert.equal(optimizeNativeSequencePlan(action,actionGroup,options,'auto')[0].engine,'h3');
});

test('role-tagged reference manifest validates local rights and compiles explicit anchors',()=>{
    const b=sample();
    b.references=[{id:'first',kind:'image',role:'first_frame',description:'Approved first frame',file:'references/first.png',rights:{basis:'owned',confirmed:true}}];
    b.shots[0].referenceIds=['first'];
    const valid=validate(b);
    const compiled=compileShotReferences(valid,valid.shots[0],file=>join('/project',file));
    assert.equal(compiled.firstFrame,'/project/references/first.png');
    assert.deepEqual(referenceCapabilityIssues(valid),[]);
    const broken=structuredClone(b);broken.references[0].file='/outside.png';
    assert.throws(()=>validate(broken),/relative local path/);
    const denied=structuredClone(b);denied.references[0].rights.confirmed=false;
    assert.throws(()=>validate(denied),/explicitly confirmed/);
    const many=structuredClone(b);many.shots[0].referenceIds=['first','first'];
    assert.throws(()=>validate(many),/referenceIds/);
    const overflow=structuredClone(b);
    overflow.references=Array.from({length:7},(_,index)=>({id:'style-'+index,kind:'image' as const,role:'style' as const,description:'Canonical visual reference',file:`references/style-${index}.png`,rights:{basis:'owned' as const,confirmed:true}}));
    overflow.shots[0].referenceIds=overflow.references.map((reference:{id:string})=>reference.id);
    const accepted=validate(overflow);
    assert.equal(accepted.shots[0].referenceIds?.length,7);
    assert.deepEqual(referencePacking(Array.from({length:9},(_,index)=>String(index))),{direct:['0','1','2','3','4','5','6'],overflow:['7','8']});
});

test('vision images collapse to one row-major contact sheet and clean up after use',()=>{
    const dir=mkdtempSync(join(tmpdir(),'studio-board-'));
    try{
        const a=join(dir,'a.png'),z=join(dir,'z.png');
        mockImage(a);mockImage(z);
        const board=visionContactSheet([a,z]);
        assert.equal(board.count,2);assert.equal(board.images.length,1);assert.equal(existsSync(board.images[0]),true);
        board.cleanup();assert.equal(existsSync(board.images[0]),false);
    }finally{rmSync(dir,{recursive:true,force:true});}
});

test('provenance signs metadata boundary, hashes final and emits editable timeline handoff',()=>{
    const dir=mkdtempSync(join(tmpdir(),'studio-provenance-'));
    try{
        const source=join(dir,'source.mp4'),final=join(dir,'final.mp4'),blueprint=join(dir,'blueprint.json');
        mockVideo(source,1);writeFileSync(blueprint,JSON.stringify(validate(sample())));
        const packetHash=(file:string)=>captureFfmpeg(['-hide_banner','-loglevel','error','-i',file,'-map','0:v:0','-c:v','copy','-f','streamhash','-hash','sha256','-']).stdout.trim();
        const sourceVideoHash=packetHash(source);
        embedAIDisclosure(source,final);
        assert.equal(probe(final).format.tags.comment,aiDisclosure);
        assert.equal(packetHash(final),sourceVideoHash);
        const b=validate(sample());
        const timeline=b.shots.map((s,i)=>({id:s.id,start:i,end:i+1,endTime:i+1,picture:join(dir,s.id+'.mp4'),raw:join(dir,s.id+'-raw.mp4'),voice:join(dir,'voice.wav'),scene:join(dir,'scene.wav'),engine:s.engine,approvedTake:1,direction:s.direction,transition:'cut',nativeVideo:{width:640,height:360,fps:'24/1'},dialogue:s.dialogue??null,soundMode:'native'}));
        const manifest=buildProvenanceManifest(b,[{path:final,label:'master'}],{state:{fingerprint:'test',steps:{}},timeline,pipelineVersion:'4.1-test',blueprintPath:blueprint,projectDir:dir,sourceDir:dir,signed:false,signerNote:'test'});
        assert.equal(manifest.media[0].sha256.length,64);assert.equal(manifest.embeddedSigning.signed,false);
        assert.match(buildEdl(b,timeline),/STUDIO SHOT: s001/);
        assert.match(buildFcpXml(b,timeline,5),/<fcpxml version="1.11">/);
        assert.equal(framesTimecode(1800,30),'00:01:00:00');
    }finally{rmSync(dir,{recursive:true,force:true});}
});

test('agent plan reports native work and explicit approvals without contacting cloud',()=>{
    const b=validate(sample());
    b.shots=[0,1].map(i=>({...structuredClone(b.shots[0]),id:'agent-'+i,seconds:5,engine:'ltx' as const,dialogue:undefined,soundMode:'native' as const}));
    b.continuity=undefined;
    const plan=buildAgentPlan(b);
    assert.equal(plan.sequence.nativeGroups[0].kind,'ltx-multishot');
    assert.equal(plan.estimate.minimumModelJobs,1);
    assert.equal(typeof plan.readyForSubmission,'boolean');
    const requiredBlueprint=validate(sample());requiredBlueprint.sequence={mode:'native'};
    const required=buildAgentPlan(requiredBlueprint);
    assert.equal(required.approvals.some(x=>x.name==='Native sequence'),true);
});

test('safe control checkpoints distinguish pause and cancellation requests',()=>{
    const dir=mkdtempSync(join(tmpdir(),'studio-control-'));
    try{
        const file=join(dir,'control.json');
        writeFileSync(file,JSON.stringify({action:'pause',requestedAt:new Date().toISOString()}));
        assert.throws(()=>checkpointControl(file),error=>error instanceof ProductionControlRequested&&error.action==='pause');
    }finally{rmSync(dir,{recursive:true,force:true});}
});

test('audio event review detects local signal but does not claim semantic identification',()=>{
    const dir=mkdtempSync(join(tmpdir(),'studio-audio-events-')),file=join(dir,'signal.mp4');
    try{
        mockVideo(file,1);
        const result=audioEventPresence(file,[{at:.5,description:'test tone'}],1);
        assert.equal(result.pass,true);assert.equal(result.events[0].verified,false);assert.match(result.note,/does not identify/);
    }finally{rmSync(dir,{recursive:true,force:true});}
});

test('commercial defaults do not turn installed model licences into runtime declarations',()=>{
    const b=validate(sample());b.compliance={region:'US',annualRevenue:'under-10m-usd',aiDisclosureAccepted:false};
    const rows=complianceRequirements(b);
    assert.equal(rows.some(x=>x.name==='MiniMax H3 region/licence'),false);
    assert.equal(rows.some(x=>x.name==='LTX-2.x licence review'),false);
    assert.equal(rows.some(x=>x.name==='AI-generation disclosure'),false);
    assert.equal(readiness(rows).blocked,false);
    assert.equal(readiness(rows).compliancePending.length,0);
});

test('Phosphene finish automatically uses the installed Pixel Spatial lane and otherwise falls back honestly',()=>{
    const b=validate(sample());b.quality='high';const shot=b.shots[0];
    const old=process.env.STUDIO_PHOSPHENE_FINISH;
    process.env.STUDIO_PHOSPHENE_FINISH='auto';
    try{
        assert.equal(spatialUpscalerReady({h3:{tiers:[]}}),false);
        assert.deepEqual(finishPolicy(b,shot,{h3:{tiers:[]}}).mode,'fit_1080p');
        assert.deepEqual(finishPolicy(b,shot,{h3:{tiers:[{quality:'fast_hd',available:true}]}}).mode,'ltx_x2');
        process.env.STUDIO_PHOSPHENE_FINISH='ltx_x2';
        assert.equal(finishRequirement({h3:{tiers:[]}}).state,'missing');
    }finally{if(old===undefined)delete process.env.STUDIO_PHOSPHENE_FINISH;else process.env.STUDIO_PHOSPHENE_FINISH=old;}
});

test('hardware profile comes from the actual machine and never invents a GPU core count',()=>{
    const profile=hardwareProfile(),requirement=hardwareRequirement();
    assert.equal(profile.cpuCores,cpus().length);
    assert.equal(profile.unifiedMemoryGB,Math.round(totalmem()/1024**3));
    assert.ok(profile.unifiedMemoryGB>0);
    assert.ok(profile.gpuCores===null||profile.gpuCores>0);
    assert.equal(requirement.category,'hardware');
    assert.ok(requirement.name.includes(profile.chip));
    if(profile.platform==='darwin'&&profile.arch==='arm64'){
        assert.equal(profile.source,'macos-system-profiler');
        assert.ok(profile.gpuCores!==null);
        if(profile.chip.includes('Apple M1 Max')){
            assert.equal(profile.gpuCores,32);
            assert.match(requirement.name,/Apple M1 Max.*64 GB.*10 CPU.*32 GPU/);
        }
    }
});

test('confirmed resume migrates a policy-only fingerprint with unchanged Blueprint',()=>{
    const work=mkdtempSync(join(tmpdir(),'checkpoint-migration-'));
    const previous={
        workspace:process.env.STUDIO_WORKSPACE,
        finish:process.env.STUDIO_PHOSPHENE_FINISH,
        migration:process.env.STUDIO_ALLOW_CHECKPOINT_POLICY_MIGRATION
    };
    process.env.STUDIO_WORKSPACE=work;
    process.env.STUDIO_PHOSPHENE_FINISH='off';
    delete process.env.STUDIO_ALLOW_CHECKPOINT_POLICY_MIGRATION;
    try{
        const file=join(work,'production.json');
        const blueprint=validate(sample());
        writeFileSync(file,JSON.stringify(blueprint));
        withExecution({provider:'hybrid',comfy:false},()=>new Production(file,false));
        const statePath=join(work,blueprint.id,'state.json');
        const legacy=JSON.parse(readFileSync(statePath,'utf8'));
        legacy.fingerprintVersion=2;
        delete legacy.audioInputs;
        writeFileSync(statePath,JSON.stringify(legacy));
        const versionTwo=withExecution({provider:'hybrid',comfy:false},()=>checkpointResumeCompatibility(file,false));
        assert.equal(versionTwo.compatible,true);
        assert.equal(versionTwo.migrationRequired,false);
        const upgraded=withExecution({provider:'hybrid',comfy:false},()=>new Production(file,false));
        assert.equal(upgraded.state.fingerprint,legacy.fingerprint);
        assert.equal(upgraded.state.fingerprintVersion,3);

        legacy.status='paused';
        delete legacy.fingerprintVersion;
        delete legacy.blueprintFingerprint;
        delete legacy.policyFingerprint;
        writeFileSync(statePath,JSON.stringify(legacy));
        process.env.STUDIO_PHOSPHENE_FINISH='fit_1080p';
        const compatibility=withExecution({provider:'hybrid',comfy:false},()=>checkpointResumeCompatibility(file,false));
        assert.equal(compatibility.compatible,true);
        assert.equal(compatibility.migrationRequired,true);
        assert.throws(()=>withExecution({provider:'hybrid',comfy:false},()=>new Production(file,false)),/policy-only migration/i);
        process.env.STUDIO_ALLOW_CHECKPOINT_POLICY_MIGRATION='1';
        withExecution({provider:'hybrid',comfy:false},()=>new Production(file,false));
        const migrated=JSON.parse(readFileSync(statePath,'utf8'));
        assert.equal(migrated.fingerprintVersion,3);
        assert.equal(migrated.checkpointMigrations.length,1);
        assert.equal(migrated.status,'paused');
        const versionThree={...migrated,status:'paused',fingerprint:'old-policy-fingerprint',policyFingerprint:'old-policy'};
        writeFileSync(statePath,JSON.stringify(versionThree));
        const policyOnly=withExecution({provider:'hybrid',comfy:false},()=>checkpointResumeCompatibility(file,false));
        assert.equal(policyOnly.compatible,true);
        assert.equal(policyOnly.migrationRequired,true);
        assert.match(policyOnly.reason,/runtime policy migration/i);
        withExecution({provider:'hybrid',comfy:false},()=>new Production(file,false));
        const policyMigrated=JSON.parse(readFileSync(statePath,'utf8'));
        assert.equal(policyMigrated.checkpointMigrations.length,2);
        const changedFile=join(work,'changed.json');
        writeFileSync(changedFile,JSON.stringify({...blueprint,width:1920,height:1080}));
        const changed=withExecution({provider:'hybrid',comfy:false},()=>checkpointResumeCompatibility(changedFile,false));
        assert.equal(changed.compatible,false);
        assert.match(changed.reason,/1920|1280|Blueprint content/);
    }finally{
        if(previous.workspace===undefined)delete process.env.STUDIO_WORKSPACE;else process.env.STUDIO_WORKSPACE=previous.workspace;
        if(previous.finish===undefined)delete process.env.STUDIO_PHOSPHENE_FINISH;else process.env.STUDIO_PHOSPHENE_FINISH=previous.finish;
        if(previous.migration===undefined)delete process.env.STUDIO_ALLOW_CHECKPOINT_POLICY_MIGRATION;else process.env.STUDIO_ALLOW_CHECKPOINT_POLICY_MIGRATION=previous.migration;
        rmSync(work,{recursive:true,force:true});
    }
});

test('runtime clocks, task counts and summarized logs survive a Studio server restart',async()=>{
    const probe=createServer();probe.listen(0,'127.0.0.1');await once(probe,'listening');
    const address=probe.address();assert.ok(address&&typeof address!=='string');await new Promise<void>(resolve=>probe.close(()=>resolve()));
    const work=mkdtempSync(join(tmpdir(),'studio-runtime-persistence-')),url='http://127.0.0.1:'+address.port;
    const id='e3e3e3e3-e3e3-4e3e-8e3e-e3e3e3e3e3e3',folder='runtime-persistence-project';
    const queue=join(work,'.studio-jobs',id),project=join(work,folder);
    mkdirSync(queue,{recursive:true});mkdirSync(project,{recursive:true});
    const blueprint=sample();blueprint.id=folder;
    const firstStartedAt=new Date(Date.now()-180_000).toISOString();
    const taskStartedAt=new Date(Date.now()-95_000).toISOString();
    const job={
        id,kind:'blueprint',status:'running',createdAt:firstStartedAt,startedAt:firstStartedAt,
        firstStartedAt,lastRunStartedAt:new Date(Date.now()-60_000).toISOString(),
        currentTaskKey:'profile-left-elias-take1',currentTaskStartedAt:taskStartedAt,
        progressHighWaterPct:12.5,project:folder,mock:false,planOnly:false,
        execution:{provider:'hybrid',comfy:false}
    };
    writeFileSync(join(queue,'production.json'),JSON.stringify(blueprint,null,2));
    writeFileSync(join(queue,'job.json'),JSON.stringify(job,null,2));
    writeFileSync(join(queue,'studio.log'),[
        'profile-left-elias-take1: submitting',
        ...Array.from({length:28},(_,index)=> `[${new Date(Date.now()-28000+index*1000).toISOString()}] Waiting external: Phosphene đang dùng GPU cho image`),
        'Error: provider wait remained active',
        '    at ignoredStackFrame (file:///tmp/worker.ts:1:1)'
    ].join('\n'));
    writeFileSync(join(project,'blueprint.json'),JSON.stringify(blueprint,null,2));
    writeFileSync(join(project,'state.json'),JSON.stringify({
        id:folder,title:blueprint.title,mock:false,status:'running',phase:'prepare',
        current:'profile-left-elias-take1',totalShots:blueprint.shots.length,
        runtime:{provider:'phosphene',key:'profile-left-elias-take1',phase:'Generating image references',startedAt:taskStartedAt,taskStartedAt},
        steps:{'profile-left-elias-take1':{status:'submitting',engine:'phosphene-image',direct:true,taskStartedAt}}
    },null,2));
    const lock=acquireStudioLock(join(work,'.gpu.lock'),'Runtime persistence test');
    let child:any;
    const spawnServer=()=>spawn(process.execPath,['src/main.ts','dashboard'],{
        env:{...process.env,STUDIO_PORT:String(address.port),STUDIO_WORKSPACE:work,STUDIO_ALLOW_MOCK_UI:'1',PHOSPHENE_URL:'http://127.0.0.1:1'},
        stdio:'ignore'
    });
    const waitForApi=async()=>{
        for(let index=0;index<60;index++){
            try{
                const response=await fetch(url+'/api/jobs');
                if(response.ok){return (await response.json()).find((item:any)=>item.id===id);}
            }catch{}
            await sleep(50);
        }
        throw new Error('runtime persistence server did not start');
    };
    try{
        child=spawnServer();
        const first=await waitForApi();
        assert.equal(first.firstStartedAt,firstStartedAt);
        assert.equal(first.currentTaskStartedAt,taskStartedAt);
        assert.ok((first.runtime.eta.taskElapsedSeconds??0)>=94);
        assert.ok((first.runtime.eta.jobElapsedSeconds??0)>=179);
        assert.ok(first.runtime.progress.pct>=12.5);
        assert.doesNotMatch(first.log,/at ignoredStackFrame/);
        assert.match(first.log,/lặp 28 lần/);
        assert.match(first.log,/\[\d\d:\d\d:\d\d–\d\d:\d\d:\d\d\]/);
        assert.equal(first.rawLogAvailable,true);
        const raw=await(await fetch(url+'/api/log/'+id)).json();
        assert.match(raw.log,/at ignoredStackFrame/);
        child.kill();
        await once(child,'close');
        await sleep(1100);
        child=spawnServer();
        const second=await waitForApi();
        assert.equal(second.firstStartedAt,firstStartedAt);
        assert.equal(second.currentTaskStartedAt,taskStartedAt);
        assert.ok(second.runtime.eta.taskElapsedSeconds>=first.runtime.eta.taskElapsedSeconds);
        assert.ok(second.runtime.eta.jobElapsedSeconds>=first.runtime.eta.jobElapsedSeconds);
        assert.ok(second.runtime.progress.pct>=first.runtime.progress.pct);
        assert.deepEqual(second.runtime.tasks,first.runtime.tasks);
    }finally{
        if(child&&!child.killed){child.kill();await once(child,'close').catch(()=>undefined);}
        releaseStudioLock(lock);
        rmSync(work,{recursive:true,force:true});
    }
});

test('resume requires the original soundtrack and Foley contents for local audio',()=>{
    const work=mkdtempSync(join(tmpdir(),'checkpoint-audio-'));
    const previous=process.env.STUDIO_WORKSPACE;
    process.env.STUDIO_WORKSPACE=join(work,'workspace');
    try{
        const file=join(work,'production.json');
        const score=join(work,'music','score.wav');
        const foley=join(work,'foley.wav');
        const blueprint=sample();
        blueprint.music={mode:'file',file:'music/score.wav'};
        blueprint.shots[0].cues=[{file:'foley.wav',at:.1,gain:.5,duration:.2}];
        mkdirSync(join(work,'music'));
        writeFileSync(score,'original score');
        writeFileSync(foley,'original Foley');
        writeFileSync(file,JSON.stringify(blueprint));

        const production=new Production(file,true);
        const savedState=readFileSync(production.statePath,'utf8');
        assert.equal(checkpointResumeCompatibility(file,true).compatible,true);
        assert.equal(new Production(file,true).state.fingerprint,production.state.fingerprint);

        writeFileSync(score,'replaced score');
        const changedScore=checkpointResumeCompatibility(file,true);
        assert.equal(changedScore.compatible,false);
        assert.match(changedScore.reason,/music\/score\.wav/);
        assert.throws(()=>new Production(file,true),/music\/score\.wav/);

        writeFileSync(score,'original score');
        writeFileSync(foley,'replaced Foley');
        const changedFoley=checkpointResumeCompatibility(file,true,false);
        assert.equal(changedFoley.compatible,false);
        assert.match(changedFoley.reason,/foley\.wav/);
        assert.throws(()=>new Production(file,true),/foley\.wav/);
        assert.equal(JSON.parse(readFileSync(production.statePath,'utf8')).fingerprint,production.state.fingerprint);

        rmSync(foley);
        const missingFoley=checkpointResumeCompatibility(file,true);
        assert.equal(missingFoley.compatible,false);
        assert.match(missingFoley.reason,/Missing local input: foley\.wav/);
        writeFileSync(foley,'original Foley');
        const legacy=JSON.parse(savedState);
        legacy.fingerprintVersion=2;
        delete legacy.audioInputs;
        writeFileSync(production.statePath,JSON.stringify(legacy));
        const unverifiable=checkpointResumeCompatibility(file,true);
        assert.equal(unverifiable.compatible,false);
        assert.match(unverifiable.reason,/no saved (local )?audio/i);
        assert.throws(()=>new Production(file,true),/no saved (local )?audio/i);
    }finally{
        if(previous===undefined)delete process.env.STUDIO_WORKSPACE;else process.env.STUDIO_WORKSPACE=previous;
        rmSync(work,{recursive:true,force:true});
    }
});

test('live ETA uses Phosphene tier ranges and exposes uncovered work honestly',()=>{
    const b=validate(sample());
    b.quality='high';
    b.takeCount=3;
    b.review={mode:'vision',attempts:3,threshold:.82};
    const old={guard:process.env.STUDIO_CINEMATIC_GUARD,floor:process.env.STUDIO_CINEMATIC_SCORE_FLOOR,speed:process.env.STUDIO_H3_SPEED};
    process.env.STUDIO_CINEMATIC_GUARD='1';
    process.env.STUDIO_CINEMATIC_SCORE_FLOOR='0.82';
    process.env.STUDIO_H3_SPEED='best';
    try{
        const estimate=estimateProduction(b,{h3:{tiers:[{quality:'high',seconds:3,eta_min:48.5,available:true,dense:false}]}});
        assert.ok(estimate);
        const h3Shots=b.shots.filter(shot=>shot.engine==='h3').length;
        assert.equal(estimate.h3VideoJobs,h3Shots);
        assert.equal(estimate.h3VideoJobsMaximum,h3Shots*3);
        assert.equal(estimate.h3VideoMinutes,h3Shots*48.5);
        assert.equal(estimate.h3VideoMinutesMaximum,h3Shots*3*48.5);
        assert.equal(estimate.coveredH3Shots.length,h3Shots);
        assert.equal(estimate.uncoveredShots.length,b.shots.length-h3Shots);
        assert.match(estimate.note,/fast path|additional/i);
        assert.equal(formatDuration(0.1),'1 phút');
        assert.equal(formatDuration(61),'1 giờ 1 phút');
        assert.equal(estimateProduction(b,{h3:{tiers:[]}}),null);
    }finally{
        if(old.guard===undefined)delete process.env.STUDIO_CINEMATIC_GUARD;else process.env.STUDIO_CINEMATIC_GUARD=old.guard;
        if(old.floor===undefined)delete process.env.STUDIO_CINEMATIC_SCORE_FLOOR;else process.env.STUDIO_CINEMATIC_SCORE_FLOOR=old.floor;
        if(old.speed===undefined)delete process.env.STUDIO_H3_SPEED;else process.env.STUDIO_H3_SPEED=old.speed;
    }
});

test('adaptive H3 ETA includes one High Fast take and Best v1.3 escalation budget',()=>{
    const b=validate(sample());
    b.quality='high';
    b.sequence={mode:'per-shot'};
    b.takeCount=3;
    b.review={mode:'vision',attempts:3,threshold:.82};
    b.shots=[{...structuredClone(b.shots[0]),id:'adaptive',engine:'h3',seconds:5,dialogue:undefined,soundMode:'native',endKeyframe:false,cinematic:undefined}];
    const old={guard:process.env.STUDIO_CINEMATIC_GUARD,floor:process.env.STUDIO_CINEMATIC_SCORE_FLOOR,speed:process.env.STUDIO_H3_SPEED,v13:process.env.STUDIO_H3_TURBO_V13};
    process.env.STUDIO_CINEMATIC_GUARD='1';
    process.env.STUDIO_CINEMATIC_SCORE_FLOOR='0.82';
    process.env.STUDIO_H3_SPEED='auto';
    process.env.STUDIO_H3_TURBO_V13='auto';
    try{
        const estimate=estimateProduction(b,{
            h3:{
                tristep:{available:true,supported:true},
                v13:{available:true},
                tiers:[{quality:'high',seconds:5,eta_min:101.05,tristep_min_i2v:27,v13_min:43.5,available:true,dense:false}]
            }
        });
        assert.ok(estimate);
        assert.equal(estimate.h3VideoMinutes,27);
        assert.equal(estimate.h3VideoMinutesMaximum,114);
        assert.equal(estimate.speed,'tristep');
        assert.equal(estimate.h3VideoJobs,1);
        assert.equal(estimate.h3VideoJobsMaximum,3);
    }finally{
        if(old.guard===undefined)delete process.env.STUDIO_CINEMATIC_GUARD;else process.env.STUDIO_CINEMATIC_GUARD=old.guard;
        if(old.floor===undefined)delete process.env.STUDIO_CINEMATIC_SCORE_FLOOR;else process.env.STUDIO_CINEMATIC_SCORE_FLOOR=old.floor;
        if(old.speed===undefined)delete process.env.STUDIO_H3_SPEED;else process.env.STUDIO_H3_SPEED=old.speed;
        if(old.v13===undefined)delete process.env.STUDIO_H3_TURBO_V13;else process.env.STUDIO_H3_TURBO_V13=old.v13;
    }
});

test('dashboard defaults to the measured commercial quality profile without a visible AI overlay',()=>{
    const html=readFileSync(new URL('../src/dashboard.html',import.meta.url),'utf8');
    assert.match(html,/<option value="commercial" selected>/);
    assert.match(html,/<option value="3" selected>\s*Tối đa 3 take/);
    assert.match(html,/Dừng sớm khi đạt 0\.98/);
    assert.match(html,/tối đa \$\{job\.settings\.takeCount \|\| 1\} take/);
    assert.doesNotMatch(html,/id="complianceRegion"/);
    assert.match(html,/queueAutomaticModelCheck/);
    assert.match(html,/id="appDialog"/);
    assert.doesNotMatch(html,/\bconfirm\(/);
    assert.doesNotMatch(html,/id="aiDisclosure"/);
    assert.doesNotMatch(html,/id="licenceReviewAccepted"/);
    assert.match(html,/preflightEstimate/);
    assert.match(html,/id="jobSearch"/);
    assert.match(html,/id="archiveFinished"/);
    assert.match(html,/data-job-filter="attention"/);
    assert.match(html,/Copy JSON/);
    assert.match(html,/output không có watermark\/overlay hiển\s+thị/);
    assert.match(html,/luôn giữ metadata\/provenance AI/);
    assert.match(html,/Apple M1 Max|hardwareLabel/);
    assert.match(html,/waiting_external/);
    assert.match(html,/Pause & dừng model/);
    assert.match(html,/queue-runtime/);
    assert.match(html,/queue-job-log/);
    assert.match(html,/percent\.textContent = "LIVE"/);
    assert.match(html,/bar\.removeAttribute\("value"\)/);
    assert.match(html,/taskElapsedSeconds/);
    assert.match(html,/jobElapsedSeconds/);
    assert.match(html,/task hiện tại đã chạy/);
    assert.match(html,/tổng job đã chạy/);
    assert.match(html,/Tổng toàn bộ task/);
    assert.match(html,/pipeline-progress/);
    assert.match(html,/runtimeTaskLabel/);
    assert.match(html,/NHẬT KÝ TÓM TẮT/);
    assert.match(html,/Copy raw log/);
    assert.match(html,/Nhật ký production đã tóm tắt/);
    assert.match(html,/referencePresetMigrationKey/);
    assert.match(html,/legacyReferencePresetFingerprints/);
    assert.match(html,/844481538/);
    assert.match(html,/163078968/);
    assert.match(html,/677582359/);
    assert.match(html,/Preset 7-reference v2/);
    assert.match(html,/ETA task chưa được provider công bố/);
    assert.match(html,/job\.canDelete \|\|[\s\S]*"interrupted"/);
    assert.match(html,/progress\.live\s*\?\s*runtime\.observedAt/);
    assert.match(html,/<input id="consent" type="checkbox" checked/);
    assert.doesNotMatch(html,/\$\("consent"\)\.disabled = commercial/);
    assert.match(html,/YuE2 đang bật: mọi project dùng soundtrack xuyên suốt chất lượng tốt nhất/);
    assert.match(html,/b\.music = \{\s*mode: "yue2"/);
    assert.match(html,/Xóa data sau khi dừng/);
    assert.match(html,/Mở thư mục/);
    assert.match(html,/api\/projects\/open-folder/);
    assert.match(html,/Xóa project & data/);
    assert.match(html,/Không có ẩn, không có thùng rác/);
    assert.doesNotMatch(html,/hiddenCheckpointDetails|Ẩn checkpoint|Hiện lại|projects\/visibility/);
    assert.match(html,/Xóa job & data/);
    assert.match(html,/Xóa vĩnh viễn job và dữ liệu/);
    assert.match(html,/generateWithProjectFork/);
    assert.match(html,/checkpoint-blueprint-mismatch/);
    assert.doesNotMatch(html,/Tạo project mới & tiếp tục/);
    assert.match(html,/projectRecovery/);
    assert.match(html,/Checkpoint cũ được giữ nguyên/);
    assert.match(html,/applyProjectFork\(conflict\)/);
    assert.match(html,/visibleRows = rows\.filter\(/);
    assert.doesNotMatch(html,/Existing project checkpoint/);
    assert.match(html,/setInterval\(refresh, 1000\)/);
    assert.doesNotMatch(html,/showJobLog\(card, job, log\)/);
    assert.doesNotMatch(html,/job\.canDelete && !job\.control/);
});

test('dashboard live log preserves reader scroll during polling and card rebuilds',()=>{
    const html=readFileSync(new URL('../src/dashboard.html',import.meta.url),'utf8');
    assert.match(html,/overflow-anchor:\s*none/);
    assert.match(html,/restoreJobLogScroll/);
    assert.match(html,/logText\.startsWith\(previous\)/);
    assert.match(html,/captureJobLogView\(current\)/);
    assert.doesNotMatch(html,/output\.textContent\s*=\s*logText/);
    assert.doesNotMatch(html,/target\.append\(current\)/);
});

test('HTTP control can pause a queued production and resume it explicitly',async()=>{
    const probe=createServer();probe.listen(0,'127.0.0.1');await once(probe,'listening');
    const address=probe.address();assert.ok(address&&typeof address!=='string');await new Promise<void>(r=>probe.close(()=>r()));
    const work=mkdtempSync(join(tmpdir(),'studio-http-control-')),url='http://127.0.0.1:'+address.port;
    const child=spawn(process.execPath,['src/main.ts','dashboard'],{env:{...process.env,STUDIO_PORT:String(address.port),STUDIO_WORKSPACE:work,STUDIO_ALLOW_MOCK_UI:'1',PHOSPHENE_URL:'http://127.0.0.1:1'},stdio:'ignore'});
    const closed=once(child,'close');
    try{
        for(let i=0;i<40;i++){try{if((await fetch(url+'/api/capabilities')).ok)break;}catch{}await sleep(50);}
        const post=(path:string,body:unknown)=>fetch(url+path,{method:'POST',headers:{origin:url,'content-type':'application/json'},body:JSON.stringify(body)});
        const created=await post('/api/submit',{kind:'blueprint',blueprint:sample(),mock:true});
        assert.equal(created.status,202);const job=await created.json();
        assert.equal((await post('/api/control',{id:job.id,action:'pause',reason:'test'})).status,200);
        const paused=(await(await fetch(url+'/api/jobs')).json()).find((x:any)=>x.id===job.id);
        assert.equal(paused.status,'paused');
        const resumed=await post('/api/resume',{id:job.id,confirmed:true});assert.equal(resumed.status,202);
    }finally{child.kill();await closed;rmSync(work,{recursive:true,force:true});}
});

test('Resume waits for an active Studio lock without blocking and blocked jobs stay deletable',async()=>{
    const probe=createServer();probe.listen(0,'127.0.0.1');await once(probe,'listening');
    const address=probe.address();assert.ok(address&&typeof address!=='string');await new Promise<void>(resolve=>probe.close(()=>resolve()));
    const work=mkdtempSync(join(tmpdir(),'studio-resume-lock-')),url='http://127.0.0.1:'+address.port;
    const id='e1e1e1e1-e1e1-4e1e-8e1e-e1e1e1e1e1e1';
    const blueprint=sample();blueprint.id='resume-lock-project';
    const queue=join(work,'.studio-jobs',id);
    mkdirSync(queue,{recursive:true});
    writeFileSync(join(queue,'production.json'),JSON.stringify(blueprint,null,2));
    writeFileSync(join(queue,'job.json'),JSON.stringify({
        id,
        kind:'blueprint',
        status:'blocked',
        createdAt:new Date().toISOString(),
        project:blueprint.id,
        mock:true,
        planOnly:false,
        execution:{provider:'hybrid',comfy:false},
        error:'Previous attempt ended'
    },null,2));
    const lease=acquireStudioLock(join(work,'.gpu.lock'),'Other active Studio process');
    const child=spawn(process.execPath,['src/main.ts','dashboard'],{
        env:{...process.env,STUDIO_PORT:String(address.port),STUDIO_WORKSPACE:work,STUDIO_ALLOW_MOCK_UI:'1',PHOSPHENE_URL:'http://127.0.0.1:1'},
        stdio:'ignore'
    });
    const closed=once(child,'close');
    let lockReleased=false;
    try{
        for(let index=0;index<40;index++){try{if((await fetch(url+'/api/capabilities')).ok){break;}}catch{}await sleep(50);}
        const post=(path:string,body:unknown)=>fetch(url+path,{method:'POST',headers:{origin:url,'content-type':'application/json'},body:JSON.stringify(body)});
        let rows=await(await fetch(url+'/api/jobs')).json();
        assert.equal(rows.find((row:any)=>row.id===id)?.canDelete,true);
        assert.equal((await post('/api/resume',{id,confirmed:true})).status,202);
        await sleep(2200);
        rows=await(await fetch(url+'/api/jobs')).json();
        assert.equal(rows.find((row:any)=>row.id===id)?.status,'queued');
        assert.equal(rows.find((row:any)=>row.id===id)?.error,undefined);
        releaseStudioLock(lease);lockReleased=true;
        for(let index=0;index<600;index++){
            const row=(await(await fetch(url+'/api/jobs')).json()).find((item:any)=>item.id===id);
            if(row?.status==='done'){break;}
            await sleep(50);
        }
        rows=await(await fetch(url+'/api/jobs')).json();
        assert.equal(rows.find((row:any)=>row.id===id)?.status,'done');
        assert.equal(existsSync(join(work,'.gpu.lock')),false);
    }finally{
        if(!lockReleased){releaseStudioLock(lease);}
        child.kill();
        await closed;
        rmSync(work,{recursive:true,force:true});
    }
});

test('a running row is not interrupted before a released legacy worker lock settles',async()=>{
    const probe=createServer();probe.listen(0,'127.0.0.1');await once(probe,'listening');
    const address=probe.address();assert.ok(address&&typeof address!=='string');await new Promise<void>(resolve=>probe.close(()=>resolve()));
    const work=mkdtempSync(join(tmpdir(),'studio-orphan-grace-')),url='http://127.0.0.1:'+address.port;
    const id='b2b2b2b2-b2b2-4b2b-8b2b-b2b2b2b2b2b2';
    const queue=join(work,'.studio-jobs',id);
    mkdirSync(queue,{recursive:true});
    const blueprint=sample();blueprint.id='orphan-grace-project';
    writeFileSync(join(queue,'production.json'),JSON.stringify(blueprint,null,2));
    writeFileSync(join(queue,'job.json'),JSON.stringify({id,kind:'blueprint',status:'running',createdAt:new Date().toISOString(),project:blueprint.id,mock:true,planOnly:false,execution:{provider:'hybrid',comfy:false}},null,2));
    const lease=acquireStudioLock(join(work,'.gpu.lock'),'Legacy active worker');
    const child=spawn(process.execPath,['src/main.ts','dashboard'],{env:{...process.env,STUDIO_PORT:String(address.port),STUDIO_WORKSPACE:work,STUDIO_ALLOW_MOCK_UI:'1',PHOSPHENE_URL:'http://127.0.0.1:1'},stdio:'ignore'});
    const closed=once(child,'close');
    let lockReleased=false;
    try{
        for(let index=0;index<40;index++){try{if((await fetch(url+'/api/capabilities')).ok){break;}}catch{}await sleep(50);}
        assert.equal((await(await fetch(url+'/api/jobs')).json()).find((row:any)=>row.id===id)?.status,'running');
        releaseStudioLock(lease);lockReleased=true;
        await sleep(1200);
        assert.equal((await(await fetch(url+'/api/jobs')).json()).find((row:any)=>row.id===id)?.status,'running');
        await sleep(3400);
        const row=(await(await fetch(url+'/api/jobs')).json()).find((item:any)=>item.id===id);
        assert.equal(row.status,'interrupted');
        assert.match(row.error,/Worker process exited/);
    }finally{
        if(!lockReleased){releaseStudioLock(lease);}
        child.kill();
        await closed;
        rmSync(work,{recursive:true,force:true});
    }
});

test('blocked job deletion remains available and permanently removes data',async()=>{
    const probe=createServer();probe.listen(0,'127.0.0.1');await once(probe,'listening');
    const address=probe.address();assert.ok(address&&typeof address!=='string');await new Promise<void>(resolve=>probe.close(()=>resolve()));
    const work=mkdtempSync(join(tmpdir(),'studio-blocked-delete-')),url='http://127.0.0.1:'+address.port;
    const id='f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1',folder='blocked-delete-project';
    const queue=join(work,'.studio-jobs',id),project=join(work,'mock-'+folder);
    mkdirSync(queue,{recursive:true});mkdirSync(project,{recursive:true});
    const blueprint=sample();blueprint.id=folder;
    writeFileSync(join(queue,'production.json'),JSON.stringify(blueprint,null,2));
    writeFileSync(join(queue,'job.json'),JSON.stringify({id,kind:'blueprint',status:'blocked',createdAt:new Date().toISOString(),project:folder,mock:true,planOnly:false,execution:{provider:'hybrid',comfy:false},deleteAfterStop:true,error:'Old stale deletion flag'},null,2));
    writeFileSync(join(project,'state.json'),JSON.stringify({id:folder,title:'Blocked deletion',status:'blocked',steps:{},totalShots:blueprint.shots.length},null,2));
    writeFileSync(join(project,'keep.txt'),'remove me');
    const lease=acquireStudioLock(join(work,'.gpu.lock'),'Existing worker lock');
    const child=spawn(process.execPath,['src/main.ts','dashboard'],{env:{...process.env,STUDIO_PORT:String(address.port),STUDIO_WORKSPACE:work,STUDIO_ALLOW_MOCK_UI:'1',PHOSPHENE_URL:'http://127.0.0.1:1'},stdio:'ignore'});
    const closed=once(child,'close');
    let lockReleased=false;
    try{
        for(let index=0;index<40;index++){try{if((await fetch(url+'/api/capabilities')).ok){break;}}catch{}await sleep(50);}
        const row=(await(await fetch(url+'/api/jobs')).json()).find((item:any)=>item.id===id);
        assert.equal(row.canDelete,true);
        const deleted=await fetch(url+'/api/jobs/delete',{method:'POST',headers:{origin:url,'content-type':'application/json'},body:JSON.stringify({ids:[id],confirmed:true})});
        assert.equal(deleted.status,202);
        assert.equal(existsSync(queue),true);
        assert.equal(existsSync(project),true);
        releaseStudioLock(lease);lockReleased=true;
        for(let index=0;index<80;index++){
            if(!existsSync(queue)&&!existsSync(project)){break;}
            await sleep(50);
        }
        assert.equal(existsSync(queue),false);
        assert.equal(existsSync(project),false);
    }finally{
        if(!lockReleased){releaseStudioLock(lease);}
        child.kill();
        await closed;
        rmSync(work,{recursive:true,force:true});
    }
});

test('a second Studio start cannot pump queued work before binding its HTTP port',async()=>{
    const occupied=createHttpServer();
    occupied.listen(0,'127.0.0.1');
    await once(occupied,'listening');
    const address=occupied.address();
    assert.ok(address&&typeof address!=='string');
    const work=mkdtempSync(join(tmpdir(),'studio-port-conflict-'));
    const id='c2c2c2c2-c2c2-4c2c-8c2c-c2c2c2c2c2c2';
    const queue=join(work,'.studio-jobs',id);
    mkdirSync(queue,{recursive:true});
    const blueprint=sample();
    writeFileSync(join(queue,'production.json'),JSON.stringify(blueprint,null,2));
    writeFileSync(join(queue,'job.json'),JSON.stringify({
        id,
        kind:'blueprint',
        status:'queued',
        createdAt:new Date().toISOString(),
        project:blueprint.id,
        mock:true,
        planOnly:false,
        execution:{provider:'hybrid',comfy:false}
    },null,2));
    const source=`
        import {existsSync,readFileSync} from 'node:fs';
        import {join} from 'node:path';
        import {startStudioServer} from './src/server.ts';
        const server=startStudioServer();
        let bindError=null;
        server.on('error',error=>{bindError=error.code||String(error);});
        setTimeout(()=>{
            const job=JSON.parse(readFileSync(join(process.env.STUDIO_WORKSPACE,'.studio-jobs',${JSON.stringify(id)},'job.json'),'utf8'));
            process.stdout.write(JSON.stringify({bindError,status:job.status,lock:existsSync(join(process.env.STUDIO_WORKSPACE,'.gpu.lock'))}));
            process.exit(0);
        },2200);
    `;
    const child=spawn(process.execPath,['--input-type=module','-e',source],{
        cwd:process.cwd(),
        env:{...process.env,STUDIO_PORT:String(address.port),STUDIO_WORKSPACE:work,STUDIO_ALLOW_MOCK_UI:'1'},
        stdio:['ignore','pipe','pipe']
    });
    let stdout='',stderr='';
    child.stdout.on('data',chunk=>{stdout+=String(chunk);});
    child.stderr.on('data',chunk=>{stderr+=String(chunk);});
    const closed=once(child,'close');
    try{
        const [code]=await closed;
        assert.equal(code,0,stderr);
        assert.deepEqual(JSON.parse(stdout.trim()),{
            bindError:'EADDRINUSE',
            status:'queued',
            lock:false
        });
    }finally{
        occupied.close();
        await once(occupied,'close');
        rmSync(work,{recursive:true,force:true});
    }
});

test('startup auto-recovers a blocked job caused only by a stale Studio lock handoff',async()=>{
    const probe=createServer();probe.listen(0,'127.0.0.1');await once(probe,'listening');
    const address=probe.address();assert.ok(address&&typeof address!=='string');await new Promise<void>(resolve=>probe.close(()=>resolve()));
    const work=mkdtempSync(join(tmpdir(),'studio-lock-recovery-'));
    const id='b2b2b2b2-b2b2-4b2b-8b2b-b2b2b2b2b2b2';
    const queue=join(work,'.studio-jobs',id);
    mkdirSync(queue,{recursive:true});
    writeFileSync(join(queue,'production.json'),JSON.stringify(sample(),null,2));
    writeFileSync(join(queue,'job.json'),JSON.stringify({
        id,
        kind:'idea',
        status:'blocked',
        createdAt:new Date().toISOString(),
        planOnly:true,
        error:'Error: Worker exit 1: Error: Studio lock exists: /tmp/stale/.gpu.lock. If crashed, confirm no other Studio process before removing it.; see studio.log',
        lockRecoveryAttempts:0,
        execution:{provider:'hybrid',comfy:false}
    },null,2));
    const url='http://127.0.0.1:'+address.port;
    const child=spawn(process.execPath,['src/main.ts','dashboard'],{
        cwd:process.cwd(),
        env:{...process.env,STUDIO_PORT:String(address.port),STUDIO_WORKSPACE:work,PHOSPHENE_URL:'http://127.0.0.1:1'},
        stdio:'ignore'
    });
    const closed=once(child,'close');
    try{
        let job:any;
        for(let index=0;index<60;index++){
            try{
                job=(await(await fetch(url+'/api/jobs')).json()).find((item:any)=>item.id===id);
                if(job?.status==='done'){break;}
            }catch{}
            await sleep(100);
        }
        assert.equal(job?.status,'done');
        assert.equal(job?.lockRecoveryAttempts,undefined);
        assert.equal(existsSync(join(work,'.gpu.lock')),false);
    }finally{
        child.kill();
        await closed;
        rmSync(work,{recursive:true,force:true});
    }
});

test('checkpoint projects open their folders and delete all project data permanently',async()=>{
    const probe=createServer();probe.listen(0,'127.0.0.1');await once(probe,'listening');
    const address=probe.address();assert.ok(address&&typeof address!=='string');await new Promise<void>(resolve=>probe.close(()=>resolve()));
    const work=mkdtempSync(join(tmpdir(),'studio-project-delete-')),url='http://127.0.0.1:'+address.port;
    const folder='mock-direct-delete-project',project=join(work,folder),openedFile=join(work,'opened-folder.txt');
    mkdirSync(project,{recursive:true});
    const state={id:folder,title:'Permanent delete project',status:'blocked',totalShots:1,current:'still-s001-take1',steps:{}};
    writeFileSync(join(project,'state.json'),JSON.stringify(state,null,2));
    writeFileSync(join(project,'output.mp4'),'remove me');
    writeFileSync(join(work,'.studio-hidden-projects.json'),JSON.stringify({folders:[folder]}));
    const archivedId='d1d1d1d1-d1d1-4d1d-8d1d-d1d1d1d1d1d1',archive=join(work,'.studio-jobs-archive',archivedId);
    mkdirSync(archive,{recursive:true});
    writeFileSync(join(archive,'job.json'),JSON.stringify({id:archivedId,kind:'blueprint',status:'done',createdAt:new Date().toISOString(),project:'direct-delete-project',mock:true,execution:{provider:'hybrid',comfy:false}},null,2));
    const opener=join(work,'folder-opener.sh');
    writeFileSync(opener,'#!/bin/sh\nprintf "%s" "$1" > "$STUDIO_OPENED_FOLDER_FILE"\n');
    chmodSync(opener,0o755);
    const child=spawn(process.execPath,['src/main.ts','dashboard'],{
        env:{...process.env,STUDIO_PORT:String(address.port),STUDIO_WORKSPACE:work,STUDIO_ALLOW_MOCK_UI:'1',PHOSPHENE_URL:'http://127.0.0.1:1',STUDIO_FOLDER_OPENER:opener,STUDIO_OPENED_FOLDER_FILE:openedFile},
        stdio:'ignore'
    });
    const closed=once(child,'close');
    try{
        for(let index=0;index<40;index++){try{if((await fetch(url+'/api/capabilities')).ok){break;}}catch{}await sleep(50);}
        const post=(path:string,body:unknown)=>fetch(url+path,{method:'POST',headers:{origin:url,'content-type':'application/json'},body:JSON.stringify(body)});
        const projects=await(await fetch(url+'/api/projects')).json();
        assert.equal(projects.find((item:any)=>item.folder===folder)?.hidden,undefined);
        assert.equal(existsSync(join(work,'.studio-hidden-projects.json')),false);
        const opened=await post('/api/projects/open-folder',{folder});
        assert.equal(opened.status,200);
        assert.equal(readFileSync(openedFile,'utf8'),project);
        assert.equal((await post('/api/projects/delete',{folder})).status,400);
        assert.equal(existsSync(project),true);
        const deleted=await post('/api/projects/delete',{folder,confirmed:true});
        assert.equal(deleted.status,200);
        assert.deepEqual((await deleted.json()).deletedProjects,[folder]);
        assert.equal(existsSync(project),false);
        assert.equal(existsSync(archive),false);
        assert.equal((await post('/api/projects/open-folder',{folder:'../'})).status,400);
    }finally{
        child.kill();
        await closed;
        rmSync(work,{recursive:true,force:true});
    }
});

test('checkpoint mismatch returns a safe fork ID instead of overwriting the saved Blueprint',async()=>{
    const probe=createServer();probe.listen(0,'127.0.0.1');await once(probe,'listening');
    const address=probe.address();assert.ok(address&&typeof address!=='string');await new Promise<void>(resolve=>probe.close(()=>resolve()));
    const work=mkdtempSync(join(tmpdir(),'studio-checkpoint-fork-')),url='http://127.0.0.1:'+address.port;
    const original=sample();
    original.id='film-checkpoint-fork';
    original.title='Saved film';
    original.width=1920;
    original.height=1080;
    const project=join(work,original.id);
    mkdirSync(project,{recursive:true});
    writeFileSync(join(project,'blueprint.json'),JSON.stringify(original,null,2));
    writeFileSync(join(project,'state.json'),JSON.stringify({id:original.id,title:original.title,status:'blocked',steps:{},totalShots:original.shots.length,current:null},null,2));
    const submitted=structuredClone(original);
    submitted.title='A new film from ChatGPT';
    const child=spawn(process.execPath,['src/main.ts','dashboard'],{
        env:{...process.env,STUDIO_PORT:String(address.port),STUDIO_WORKSPACE:work,STUDIO_ALLOW_MOCK_UI:'1',PHOSPHENE_URL:'http://127.0.0.1:1'},
        stdio:'ignore'
    });
    const closed=once(child,'close');
    try{
        for(let index=0;index<40;index++){try{if((await fetch(url+'/api/capabilities')).ok){break;}}catch{}await sleep(50);}
        const response=await fetch(url+'/api/preflight',{
            method:'POST',
            headers:{origin:url,'content-type':'application/json'},
            body:JSON.stringify({
                blueprint:submitted,
                settings:{width:2560,height:1440,fps:30,subtitles:'both',quality:'high',takeCount:3,mediaRoute:'auto',upscaleMethod:'auto'},
                execution:{provider:'hybrid',comfy:false}
            })
        });
        assert.equal(response.status,200);
        const result=await response.json();
        const conflict=result.requirements.find((item:any)=>item.code==='checkpoint-blueprint-mismatch');
        assert.ok(conflict);
        assert.equal(conflict.existingProjectId,original.id);
        assert.notEqual(conflict.suggestedProjectId,original.id);
        assert.match(conflict.suggestedProjectId,/^[a-z0-9][a-z0-9_-]{0,63}$/);
        assert.deepEqual(conflict.savedOutput,{width:1920,height:1080,fps:30,quality:original.quality,title:'Saved film'});
        assert.equal(conflict.submittedOutput.width,2560);
        assert.equal(conflict.submittedOutput.height,1440);
        assert.equal(conflict.submittedOutput.title,'A new film from ChatGPT');
        assert.deepEqual(JSON.parse(readFileSync(join(project,'blueprint.json'),'utf8')),original);
        const idea='One reusable premium cinematic idea';
        const promptSettings={width:2560,height:1440,fps:30};
        const occupiedId=chatGPTProjectId(idea,promptSettings,undefined,true);
        const occupiedProject=join(work,occupiedId);
        mkdirSync(occupiedProject,{recursive:true});
        const occupiedBlueprint=structuredClone(original);
        occupiedBlueprint.id=occupiedId;
        writeFileSync(join(occupiedProject,'blueprint.json'),JSON.stringify(occupiedBlueprint,null,2));
        const promptResponse=await fetch(url+'/api/chatgpt-prompt',{
            method:'POST',
            headers:{origin:url,'content-type':'application/json'},
            body:JSON.stringify({idea,settings:promptSettings,allowYue2:true})
        });
        assert.equal(promptResponse.status,200);
        const generated=await promptResponse.json();
        assert.notEqual(generated.projectId,occupiedId);
        assert.match(generated.prompt,new RegExp(`Root id MUST be exactly "${generated.projectId}"`));
        assert.doesNotMatch(generated.prompt,/REPAIR MODE is explicit/);
    }finally{
        child.kill();
        await closed;
        rmSync(work,{recursive:true,force:true});
    }
});

test('terminal jobs are permanently deleted with queue and project data',async()=>{
    const probe=createServer();probe.listen(0,'127.0.0.1');await once(probe,'listening');
    const address=probe.address();assert.ok(address&&typeof address!=='string');await new Promise<void>(resolve=>probe.close(()=>resolve()));
    const work=mkdtempSync(join(tmpdir(),'studio-job-archive-')),url='http://127.0.0.1:'+address.port;
    const child=spawn(process.execPath,['src/main.ts','dashboard'],{env:{...process.env,STUDIO_PORT:String(address.port),STUDIO_WORKSPACE:work,STUDIO_ALLOW_MOCK_UI:'1',PHOSPHENE_URL:'http://127.0.0.1:1'},stdio:'ignore'});
    const closed=once(child,'close');
    try{
        for(let index=0;index<40;index++){try{if((await fetch(url+'/api/capabilities')).ok){break;}}catch{}await sleep(50);}
        const post=(path:string,body:unknown)=>fetch(url+path,{method:'POST',headers:{origin:url,'content-type':'application/json'},body:JSON.stringify(body)});
        const blueprint=sample();blueprint.id='archive-job-test';
        const created=await post('/api/submit',{kind:'blueprint',blueprint,mock:true});
        assert.equal(created.status,202);const job=await created.json();
        const copied=await fetch(url+'/api/job-blueprint/'+job.id);
        assert.equal(copied.status,200);assert.equal((await copied.json()).blueprint.id,'archive-job-test');
        const project=join(work,'mock-'+blueprint.id);
        mkdirSync(project,{recursive:true});
        writeFileSync(join(project,'keep.txt'),'kept');
        let running=false;
        for(let index=0;index<70;index++){
            const row=(await(await fetch(url+'/api/jobs')).json()).find((item:any)=>item.id===job.id);
            if(row?.status==='running'){running=true;break;}
            if(!row||row?.status==='done'){break;}
            await sleep(50);
        }
        assert.equal(running,true);
        const deleted=await post('/api/jobs/delete',{ids:[job.id],confirmed:true});
        assert.equal(deleted.status,202);
        for(let index=0;index<160;index++){
            const jobs=await(await fetch(url+'/api/jobs')).json();
            if(!jobs.some((item:any)=>item.id===job.id)){break;}
            await sleep(50);
        }
        assert.deepEqual(await(await fetch(url+'/api/jobs')).json(),[]);
        assert.equal(existsSync(join(work,'.studio-jobs',job.id)),false);
        assert.equal(existsSync(join(work,'.studio-jobs-archive',job.id)),false);
        assert.equal(existsSync(project),false);
    }finally{
        child.kill();
        await closed;
        rmSync(work,{recursive:true,force:true});
    }
});

test('delete refuses a project folder still shared by another queue job',async()=>{
    const probe=createServer();probe.listen(0,'127.0.0.1');await once(probe,'listening');
    const address=probe.address();assert.ok(address&&typeof address!=='string');await new Promise<void>(resolve=>probe.close(()=>resolve()));
    const work=mkdtempSync(join(tmpdir(),'studio-delete-shared-')),url='http://127.0.0.1:'+address.port;
    const folder='shared-delete-project',project=join(work,folder);
    mkdirSync(project,{recursive:true});mkdirSync(join(work,'.studio-jobs'),{recursive:true});
    const state={id:folder,title:'Shared',status:'cancelled',steps:{},totalShots:1};
    writeFileSync(join(project,'state.json'),JSON.stringify(state,null,2));
    writeFileSync(join(project,'keep.txt'),'retained');
    const blueprint=sample();blueprint.id=folder;
    const ids=['a0a0a0a0-a0a0-4a0a-8a0a-a0a0a0a0a0a0','b0b0b0b0-b0b0-4b0b-8b0b-b0b0b0b0b0b0'];
    for(const id of ids){
        const directory=join(work,'.studio-jobs',id);
        mkdirSync(directory,{recursive:true});
        writeFileSync(join(directory,'production.json'),JSON.stringify(blueprint,null,2));
        writeFileSync(join(directory,'job.json'),JSON.stringify({id,kind:'blueprint',status:'cancelled',createdAt:new Date().toISOString(),project:folder,mock:false,planOnly:false,execution:{provider:'hybrid',comfy:false}},null,2));
    }
    const child=spawn(process.execPath,['src/main.ts','dashboard'],{
        env:{...process.env,STUDIO_PORT:String(address.port),STUDIO_WORKSPACE:work,STUDIO_ALLOW_MOCK_UI:'1',PHOSPHENE_URL:'http://127.0.0.1:1'},
        stdio:'ignore'
    });
    const closed=once(child,'close');
    try{
        for(let index=0;index<40;index++){try{if((await fetch(url+'/api/capabilities')).ok){break;}}catch{}await sleep(50);}
        const response=await fetch(url+'/api/jobs/delete',{
            method:'POST',
            headers:{origin:url,'content-type':'application/json'},
            body:JSON.stringify({ids:[ids[0]],confirmed:true})
        });
        assert.equal(response.status,400);
        assert.match((await response.json()).error,/Project shared-delete-project.*job/);
        assert.equal(existsSync(join(project,'keep.txt')),true);
        assert.equal((await(await fetch(url+'/api/jobs')).json()).length,2);
    }finally{
        child.kill();
        await closed;
        rmSync(work,{recursive:true,force:true});
    }
});

test('delete removes owned Phosphene originals as well as Studio project data',async()=>{
    const providerRoot=mkdtempSync(join(tmpdir(),'studio-provider-delete-')),outputs=join(providerRoot,'outputs'),uploads=join(providerRoot,'uploads');
    mkdirSync(outputs,{recursive:true});mkdirSync(uploads,{recursive:true});
    const output=join(outputs,'owned-clip.mp4'),sidecar=output+'.json';
    const upload=join(uploads,'owned-reference.png');
    writeFileSync(output,'provider output');writeFileSync(sidecar,'provider sidecar');
    writeFileSync(upload,'provider upload');
    const provider=createHttpServer(async(req,res)=>{
        res.setHeader('content-type','application/json');
        if(req.url==='/agents/info'){res.end(JSON.stringify({app:'phosphene',version:'test',outputs_dir:outputs,engines:{}}));return;}
        if(req.url==='/status'){res.end(JSON.stringify({running:false,current:null,queue:[],history:[{id:'j-owned-delete',status:'done',output_path:output,raw_path:output}],gpu:{busy:false}}));return;}
        res.end(JSON.stringify({ok:true}));
    });
    provider.listen(0,'127.0.0.1');await once(provider,'listening');
    const providerAddress=provider.address();assert.ok(providerAddress&&typeof providerAddress!=='string');
    const probe=createServer();probe.listen(0,'127.0.0.1');await once(probe,'listening');
    const studioAddress=probe.address();assert.ok(studioAddress&&typeof studioAddress!=='string');await new Promise<void>(resolve=>probe.close(()=>resolve()));
    const work=mkdtempSync(join(tmpdir(),'studio-provider-project-delete-')),url='http://127.0.0.1:'+studioAddress.port;
    const id='c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0',folder='provider-delete-project';
    const project=join(work,folder),queue=join(work,'.studio-jobs',id);
    mkdirSync(project,{recursive:true});mkdirSync(queue,{recursive:true});
    const blueprint=sample();blueprint.id=folder;
    const state={id:folder,title:'Provider delete',status:'cancelled',steps:{'video-s001-take1':{status:'done',jobId:'j-owned-delete',providerPaths:[output,upload],path:join(project,'shots','s001.mp4')}},totalShots:blueprint.shots.length};
    writeFileSync(join(project,'blueprint.json'),JSON.stringify(blueprint,null,2));
    writeFileSync(join(project,'state.json'),JSON.stringify(state,null,2));
    writeFileSync(join(queue,'production.json'),JSON.stringify(blueprint,null,2));
    writeFileSync(join(queue,'job.json'),JSON.stringify({id,kind:'blueprint',status:'cancelled',createdAt:new Date().toISOString(),project:folder,mock:false,planOnly:false,execution:{provider:'hybrid',comfy:false}},null,2));
    const child=spawn(process.execPath,['src/main.ts','dashboard'],{
        env:{...process.env,STUDIO_PORT:String(studioAddress.port),STUDIO_WORKSPACE:work,STUDIO_ALLOW_MOCK_UI:'1',PHOSPHENE_URL:'http://127.0.0.1:'+providerAddress.port},
        stdio:'ignore'
    });
    const closed=once(child,'close');
    try{
        for(let index=0;index<40;index++){try{if((await fetch(url+'/api/capabilities')).ok){break;}}catch{}await sleep(50);}
        const response=await fetch(url+'/api/jobs/delete',{
            method:'POST',
            headers:{origin:url,'content-type':'application/json'},
            body:JSON.stringify({ids:[id],confirmed:true})
        });
        assert.equal(response.status,200);
        const result=await response.json();
        assert.deepEqual(result.deletedJobs,[id]);
        assert.deepEqual(result.deletedProjects,[folder]);
        assert.ok(result.deletedProviderFiles.includes(output));
        assert.ok(result.deletedProviderFiles.includes(sidecar));
        assert.ok(result.deletedProviderFiles.includes(upload));
        assert.equal(existsSync(output),false);
        assert.equal(existsSync(sidecar),false);
        assert.equal(existsSync(upload),false);
        assert.equal(existsSync(project),false);
        assert.equal(existsSync(queue),false);
    }finally{
        child.kill();
        await closed;
        provider.closeAllConnections();
        await new Promise<void>(resolve=>provider.close(()=>resolve()));
        rmSync(work,{recursive:true,force:true});
        rmSync(providerRoot,{recursive:true,force:true});
    }
});

test('live production runtime exposes provider progress, checkpoint percent and remaining ETA',()=>{
    const blueprint=validate(sample());
    blueprint.quality='high';
    const state={
        status:'running',
        phase:'shots',
        current:'video-s001-take1',
        updatedAt:new Date().toISOString(),
        steps:{'video-s001-take1':{status:'queued',jobId:'j-live'}}
    };
    const status={
        current:{id:'j-live',status:'running',params:{label:'demo-s001-take1'},progress:{pct:42,phase:'denoise',phase_label:'Denoising · step 5 / 10',remaining_sec:120,elapsed_sec:80}},
        queue:[],
        history:[],
        log:[],
        h3:{tiers:blueprint.shots.filter(shot=>shot.engine==='h3').map(shot=>({quality:'high',seconds:shot.seconds,eta_min:48.5,available:true,dense:false}))}
    };
    const runtime=jobRuntime(blueprint,state,status,{startedAt:new Date(Date.now()-300_000).toISOString(),taskStartedAt:new Date(Date.now()-80_000).toISOString()});
    assert.equal(runtime.provider?.pct,42);
    assert.equal(runtime.eta.taskSeconds,120);
    assert.ok((runtime.eta.taskElapsedSeconds??0)>=79);
    assert.ok((runtime.eta.jobElapsedSeconds??0)>=299);
    assert.ok((runtime.tasks.total??0)>0);
    assert.equal(runtime.tasks.currentIndex,1);
    assert.ok(runtime.progress.pct>=25&&runtime.progress.pct<88);
    assert.ok(runtime.eta.totalSeconds!==null);
    assert.ok((runtime.eta.totalSecondsMaximum??0)>=(runtime.eta.totalSeconds??0));
    assert.match(runtime.progress.label,/Denoising/);
});

test('direct image runtime uses live Phosphene progress and hides unrelated pipeline ETA',()=>{
    const blueprint=validate(sample());
    const startedAt=new Date(Date.now()-17_000).toISOString();
    const state={
        status:'running',
        phase:'prepare',
        current:'body-elias-take1',
        updatedAt:new Date().toISOString(),
        runtime:{provider:'phosphene',key:'body-elias-take1',phase:'Generating image references',startedAt},
        steps:{'body-elias-take1':{status:'submitting',engine:'phosphene-image',direct:true}}
    };
    const status={
        current:{id:'direct-image-1',status:'running',progress:{pct:37,phase_label:'Image sampling · step 12 / 32',remaining_sec:73,elapsed_sec:17}},
        queue:[],
        history:[],
        log:['Image sampling · 37%'],
        gpu:{busy:true,outside_queue:true,holder:'Image Studio'}
    };
    const runtime=jobRuntime(blueprint,state,status);
    assert.equal(runtime.provider?.pct,37);
    assert.equal(runtime.provider?.source,'provider-progress');
    assert.equal(runtime.progress.taskPct,37);
    assert.equal(runtime.eta.taskSeconds,73);
    assert.equal(runtime.eta.taskElapsedSeconds,17);
    assert.equal(runtime.eta.totalSeconds,null);
    assert.equal(runtime.progress.live,true);
    assert.match(runtime.progress.label,/Image sampling/);
});

test('direct image task elapsed survives provider retries without resetting while the task key is unchanged',()=>{
    const blueprint=validate(sample());
    const taskStartedAt=new Date(Date.now()-145_000).toISOString();
    const state={
        status:'running',
        phase:'prepare',
        current:'character-elias-take1',
        updatedAt:new Date().toISOString(),
        runtime:{provider:'phosphene',key:'character-elias-take1',phase:'Generating image references',startedAt:new Date(Date.now()-17_000).toISOString(),taskStartedAt},
        steps:{'character-elias-take1':{status:'submitting',engine:'phosphene-image',direct:true,taskStartedAt}}
    };
    const status={
        current:{id:'direct-retry',status:'running',progress:{pct:12,phase_label:'Image sampling · retry',elapsed_sec:17}},
        queue:[],
        history:[],
        log:[],
        gpu:{busy:true,outside_queue:true,holder:'Image Studio'}
    };
    const runtime=jobRuntime(blueprint,state,status,{
        startedAt:new Date(Date.now()-900_000).toISOString(),
        taskStartedAt
    });
    assert.ok((runtime.eta.taskElapsedSeconds??0)>=144);
    assert.ok((runtime.eta.jobElapsedSeconds??0)>=899);
    assert.equal(runtime.tasks.completed,0);
    assert.equal(runtime.tasks.currentIndex,1);
});

test('provider uploads are reused while the local input digest is unchanged',async()=>{
    const work=mkdtempSync(join(tmpdir(),'studio-upload-cache-'));
    const previous=process.env.STUDIO_WORKSPACE;
    process.env.STUDIO_WORKSPACE=work;
    try{
        const file=join(work,'production.json'),source=join(work,'reference.png');
        const blueprint=validate(sample());
        writeFileSync(file,JSON.stringify(blueprint));
        writeFileSync(source,'first image bytes');
        const production=withExecution({provider:'hybrid',comfy:false},()=>new Production(file,false));
        let uploads=0;
        production.ph={
            upload:async()=>{
                uploads++;
                const path=join(work,`provider-upload-${uploads}.png`);
                writeFileSync(path,`provider ${uploads}`);
                return path;
            }
        } as any;
        const first=await production.trackProviderUpload('profile-elias',source,'image');
        const second=await production.trackProviderUpload('profile-elias',source,'image');
        assert.equal(second,first);
        assert.equal(uploads,1);
        writeFileSync(source,'changed image bytes');
        const changed=await production.trackProviderUpload('profile-elias',source,'image');
        assert.notEqual(changed,first);
        assert.equal(uploads,2);
    }finally{
        if(previous===undefined)delete process.env.STUDIO_WORKSPACE;else process.env.STUDIO_WORKSPACE=previous;
        rmSync(work,{recursive:true,force:true});
    }
});

test('aggregate preparation progress advances cumulatively instead of resetting per image task',()=>{
    const blueprint=validate(sample());
    const keys=['character-elias-take1','body-elias-take1','profile-left-elias-take1'];
    const state:any={
        status:'running',
        phase:'prepare',
        current:keys[2],
        updatedAt:new Date().toISOString(),
        runtime:{provider:'phosphene',key:keys[2],phase:'Generating image references',startedAt:new Date().toISOString()},
        steps:Object.fromEntries(keys.map((key,index)=>[key,{status:index<2?'done':'submitting',engine:'phosphene-image',direct:true}]))
    };
    const status={
        current:{id:'direct-image',status:'running',progress:{pct:90,phase_label:'Image sampling'}},
        queue:[],
        history:[],
        log:[],
        gpu:{busy:true,outside_queue:true}
    };
    const before=jobRuntime(blueprint,state,status);
    state.steps[keys[2]].status='done';
    state.current='profile-right-elias-take1';
    state.runtime.key=state.current;
    state.steps[state.current]={status:'submitting',engine:'phosphene-image',direct:true};
    status.current.progress.pct=5;
    const after=jobRuntime(blueprint,state,status);
    assert.ok(after.progress.pct>=before.progress.pct);
    assert.equal(before.tasks.completed,2);
    assert.equal(after.tasks.completed,3);
    assert.equal(after.tasks.total,before.tasks.total);
});

test('direct image runtime stays realtime even without provider percentage',()=>{
    const blueprint=validate(sample());
    const startedAt=new Date(Date.now()-8_000).toISOString();
    const state={
        status:'running',
        phase:'prepare',
        current:'character-elias-take1',
        updatedAt:new Date().toISOString(),
        runtime:{provider:'phosphene',key:'character-elias-take1',phase:'Generating image references',startedAt},
        steps:{'character-elias-take1':{status:'submitting',engine:'phosphene-image',direct:true}}
    };
    const status={current:null,queue:[],history:[],log:[],gpu:{busy:true,outside_queue:true,holder:'Image Studio'}};
    const runtime=jobRuntime(blueprint,state,status);
    assert.equal(runtime.provider?.pct,null);
    assert.equal(runtime.progress.taskPct,null);
    assert.equal(runtime.eta.totalSeconds,null);
    assert.equal(runtime.progress.source,'realtime-task');
    assert.ok((runtime.eta.taskElapsedSeconds??0)>=7);
    assert.match(runtime.eta.summary,/Realtime task/);
});

test('Phosphene cancellation targets the owned current or queued job only',async()=>{
    const hits:string[]=[];
    let mode:'current'|'queued'='current';
    const server=createHttpServer(async(req,res)=>{
        hits.push(req.method+' '+req.url);
        for await(const _ of req){}
        res.setHeader('content-type','application/json');
        if(req.url==='/status'){
            const job={id:'j-owned',status:mode==='current'?'running':'queued'};
            res.end(JSON.stringify(mode==='current'?{current:job,queue:[],history:[],gpu:{busy:true}}:{current:null,queue:[job],history:[],gpu:{busy:false}}));
            return;
        }
        res.end(JSON.stringify({ok:true,removed:true}));
    });
    server.listen(0,'127.0.0.1');await once(server,'listening');
    const address=server.address();assert.ok(address&&typeof address!=='string');
    try{
        const client=new Phosphene('http://127.0.0.1:'+address.port,{app:'phosphene'});
        assert.equal((await client.cancel('j-owned')).cancelled,true);
        mode='queued';
        assert.equal((await client.cancel('j-owned')).cancelled,true);
        assert.ok(hits.includes('POST /stop?id=j-owned'));
        assert.ok(hits.includes('POST /queue/remove'));
    }finally{
        await new Promise<void>(resolve=>server.close(()=>resolve()));
    }
});

test('Ollama request aborts within realtime control window',async()=>{
    const server=createHttpServer(async(req,res)=>{
        if(req.url==='/api/tags'){
            res.setHeader('content-type','application/json');
            res.end(JSON.stringify({models:[{name:'qwen3-vl:4b-instruct',size:1}]}));
            return;
        }
        await sleep(800);
        if(!res.writableEnded)res.end(JSON.stringify({message:{content:'{}'}}));
    });
    server.listen(0,'127.0.0.1');await once(server,'listening');
    const address=server.address();assert.ok(address&&typeof address!=='string');
    const dir=mkdtempSync(join(tmpdir(),'studio-ollama-control-'));
    const previous={url:process.env.STUDIO_OLLAMA_URL,control:process.env.STUDIO_CONTROL_FILE};
    process.env.STUDIO_OLLAMA_URL='http://127.0.0.1:'+address.port;
    process.env.STUDIO_CONTROL_FILE=join(dir,'control.json');
    try{
        const started=Date.now();
        const pending=ollama('test realtime abort');
        await sleep(100);
        writeFileSync(process.env.STUDIO_CONTROL_FILE,JSON.stringify({action:'cancel',requestedAt:new Date().toISOString()}));
        await assert.rejects(pending,error=>error instanceof ProductionControlRequested);
        assert.ok(Date.now()-started<1000);
    }finally{
        if(previous.url===undefined)delete process.env.STUDIO_OLLAMA_URL;else process.env.STUDIO_OLLAMA_URL=previous.url;
        if(previous.control===undefined)delete process.env.STUDIO_CONTROL_FILE;else process.env.STUDIO_CONTROL_FILE=previous.control;
        await new Promise<void>(resolve=>server.close(()=>resolve()));
        rmSync(dir,{recursive:true,force:true});
    }
});

test('blocked direct-image checkpoints remain resumable and auto recover after external Phosphene goes idle',async()=>{
    const probe=createServer();probe.listen(0,'127.0.0.1');await once(probe,'listening');
    const probeAddress=probe.address();assert.ok(probeAddress&&typeof probeAddress!=='string');await new Promise<void>(resolve=>probe.close(()=>resolve()));
    const providerHits:string[]=[];
    let externalBusy=true;
    const provider=createHttpServer(async(req,res)=>{
        providerHits.push(req.method+' '+req.url);
        for await(const _ of req){}
        res.setHeader('content-type','application/json');
        if(req.url==='/agents/info'){
            res.end(JSON.stringify({app:'phosphene',version:'test',engines:{}}));
            return;
        }
        if(req.url==='/status'){
            res.end(JSON.stringify(externalBusy
                ?{running:true,current:{id:'manual-video-test',status:'running',progress:{pct:61,phase_label:'Denoising manual test'}},queue:[],history:[],gpu:{busy:true,holder:'queue',outside_queue:false}}
                :{running:false,current:null,queue:[],history:[],gpu:{busy:false,holder:null,outside_queue:false}}));
            return;
        }
        res.end(JSON.stringify({ok:true}));
    });
    provider.listen(0,'127.0.0.1');await once(provider,'listening');
    const providerAddress=provider.address();assert.ok(providerAddress&&typeof providerAddress!=='string');
    const work=mkdtempSync(join(tmpdir(),'studio-auto-recover-')),url='http://127.0.0.1:'+probeAddress.port;
    const queueId='b0b1b0b1-b0b1-4b0b-8b0b-b0b1b0b1b0b1';
    const blueprint=sample();blueprint.id='auto-provider-recovery';
    const previousWorkspace=process.env.STUDIO_WORKSPACE;
    process.env.STUDIO_WORKSPACE=work;
    try{
        const source=join(work,'source.json');
        writeFileSync(source,JSON.stringify(blueprint));
        const production=withExecution({provider:'hybrid',comfy:false},()=>new Production(source,true));
        const state=JSON.parse(readFileSync(production.statePath,'utf8'));
        state.status='blocked';
        state.current='character-mai-take1';
        state.steps['character-mai-take1']={status:'submitting'};
        state.error='TypeError: fetch failed';
        writeFileSync(production.statePath,JSON.stringify(state,null,2));
        assert.equal(checkpointResumeCompatibility(source,true).compatible,true);
        const directory=join(work,'.studio-jobs',queueId);
        mkdirSync(directory,{recursive:true});
        writeFileSync(join(directory,'production.json'),JSON.stringify(blueprint));
        writeFileSync(join(directory,'job.json'),JSON.stringify({
            id:queueId,
            kind:'blueprint',
            status:'blocked',
            createdAt:new Date().toISOString(),
            project:blueprint.id,
            mock:true,
            planOnly:false,
            execution:{provider:'hybrid',comfy:false},
            error:'Error: Worker exit 1: TypeError: fetch failed'
        },null,2));
    }finally{
        if(previousWorkspace===undefined)delete process.env.STUDIO_WORKSPACE;else process.env.STUDIO_WORKSPACE=previousWorkspace;
    }

    const child=spawn(process.execPath,['src/main.ts','dashboard'],{
        env:{
            ...process.env,
            STUDIO_PORT:String(probeAddress.port),
            STUDIO_WORKSPACE:work,
            STUDIO_ALLOW_MOCK_UI:'1',
            PHOSPHENE_URL:'http://127.0.0.1:'+providerAddress.port
        },
        stdio:'ignore'
    });
    const closed=once(child,'close');
    try{
        for(let index=0;index<80;index++){try{if((await fetch(url+'/api/capabilities')).ok){break;}}catch{}await sleep(50);}
        let waiting:any;
        for(let index=0;index<100;index++){
            waiting=(await(await fetch(url+'/api/jobs')).json()).find((job:any)=>job.id===queueId);
            if(waiting?.status==='waiting_external'&&/manual-video-test/.test(waiting.waitingFor?.reason||'')){break;}
            await sleep(50);
        }
        assert.equal(waiting?.status,'waiting_external');
        assert.match(waiting?.waitingFor?.reason,/manual-video-test/);
        externalBusy=false;
        let recovered:any;
        for(let index=0;index<600;index++){
            recovered=(await(await fetch(url+'/api/jobs')).json()).find((job:any)=>job.id===queueId);
            if(recovered?.status==='done'){break;}
            await sleep(100);
        }
        assert.equal(recovered?.status,'done');
        const recoveredState=JSON.parse(readFileSync(join(work,'mock-'+blueprint.id,'state.json'),'utf8'));
        assert.equal(recoveredState.status,'done');
        assert.ok(recoveredState.autoRecoveries?.length>=1);
        assert.equal(recoveredState.steps['character-mai-take1'].status,'done');
        assert.equal(providerHits.some(hit=>hit.includes('/stop')),false);
    }finally{
        child.kill();
        await closed;
        provider.closeAllConnections();
        await new Promise<void>(resolve=>provider.close(()=>resolve()));
        rmSync(work,{recursive:true,force:true});
    }
});
