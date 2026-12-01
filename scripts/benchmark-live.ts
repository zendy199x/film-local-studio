import {randomUUID} from 'node:crypto';
import {copyFileSync,existsSync,mkdirSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import {applyProvider,provider} from '../src/advanced.ts';
import {validate} from '../src/contracts.ts';
import {hardwareProfile} from '../src/hardware-profile.ts';
import {run} from '../src/media.ts';
import {blockingRequirement,livePreflight} from '../src/preflight.ts';
import {atomic,locked,Production,root} from '../src/production.ts';

type TakeMetrics={
    engine:string;
    take:number;
    renderAndNormalizeMs:number;
    reviewMs?:number;
    passed?:boolean;
};

function readJson(path:string){
    return existsSync(path)?JSON.parse(readFileSync(path,'utf8')):null;
}

const args=process.argv.slice(2);
if(args.length>1||args.length===1&&args[0]!=='--preflight'){
    throw new Error('Usage: pnpm run benchmark:live [--preflight]');
}
const preflightOnly=args[0]==='--preflight';
const started=performance.now();
const startedAt=new Date().toISOString();
const id='paper-star-benchmark-'+randomUUID().slice(0,8);
const work=root();
const runDir=join(work,'benchmarks',id);
const projectDir=join(work,id);
mkdirSync(runDir,{recursive:true});
const source=new URL('../examples/cinematic-live-15s.json',import.meta.url);
const score=new URL('../examples/assets/score.wav',import.meta.url);
copyFileSync(score,join(runDir,'score.wav'));
const blueprint=validate({
    ...JSON.parse(readFileSync(source,'utf8')),
    id,width:2560,height:1440,fps:30,quality:'high',subtitles:'both',takeCount:1,
    mediaRoute:'phosphene',
    music:{mode:'file',file:'score.wav'}
});
const blueprintPath=join(runDir,'blueprint.json');
const reportPath=join(runDir,'report.json');
atomic(blueprintPath,blueprint);
console.log('Benchmark report:',reportPath);

let preflight:Awaited<ReturnType<typeof livePreflight>>|null=null;
let final:string|null=null;
let error:string|null=null;
let ffmpeg:string|null=null;
try{
    if(provider()!=='hybrid'){
        throw new Error('Run the benchmark with STUDIO_PROVIDER=hybrid for Phosphene media and Ollama Vision QA.');
    }
    ffmpeg=run('ffmpeg',['-version']).split('\n')[0];
    preflight=await livePreflight(applyProvider(blueprint));
    const blockers=preflight.requirements.filter(blockingRequirement).map(row=>row.name);
    if(existsSync(join(work,'.gpu.lock'))){
        blockers.push('Studio workspace GPU lock');
    }
    if(blockers.length||preflight.compliancePending.length){
        throw new Error('Live preflight blocked: '+[...blockers,...preflight.compliancePending].join(', '));
    }
    if(!preflightOnly){
        final=await locked(()=>new Production(blueprintPath,false).execute());
    }
}catch(cause){
    error=cause instanceof Error?cause.message:String(cause);
    console.error(error);
    process.exitCode=1;
}finally{
    const state=readJson(join(projectDir,'state.json'));
    const shots=blueprint.shots.map(shot=>{
        const takes:TakeMetrics[]=[];
        for(let take=1;take<=(blueprint.review?.attempts??1);take++){
            const metrics=readJson(join(projectDir,'qa',`${shot.id}-performance-take${take}.json`));
            if(metrics){takes.push(metrics);}
        }
        return {
            shot:shot.id,engine:shot.engine,selectedTake:state?.steps?.['approved-'+shot.id]?.take??null,
            retries:Math.max(0,takes.length-1),firstTakePassed:takes[0]?.take===1?takes[0].passed??null:null,takes
        };
    });
    const firstTakes=shots.filter(shot=>shot.firstTakePassed!==null);
    const exported=final?readJson(join(projectDir,'exports','report.json')):null;
    atomic(reportPath,{
        schemaVersion:1,project:id,status:error?'blocked':final?'done':'ready',preflightOnly,error,
        startedAt,elapsedMs:Math.round(performance.now()-started),
        hardware:hardwareProfile(),node:process.version,ffmpeg,preflight,
        output:{width:blueprint.width,height:blueprint.height,fps:blueprint.fps,quality:blueprint.quality,
            seconds:blueprint.shots.reduce((sum,shot)=>sum+shot.seconds,0),final,loudness:exported?.loudness??null},
        phaseTimingsMs:state?.phaseTimingsMs??{},
        firstPass:{passed:firstTakes.filter(shot=>shot.firstTakePassed).length,reviewed:firstTakes.length},
        retries:shots.reduce((total,shot)=>total+shot.retries,0),shots,
        artisticReview:final?'pending':'awaiting final render'
    });
}
