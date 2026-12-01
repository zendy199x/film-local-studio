import {existsSync,mkdirSync,readFileSync,readdirSync,renameSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {setTimeout as sleep} from 'node:timers/promises';
import {
    addonMatrix,
    allowLive,
    allowOllama,
    applyProvider,
    motionMethod,
    provider
} from './advanced.ts';
import {validate} from './contracts.ts';
import {planIdea} from './director.ts';
import {duration,pictureReview,run,soundReview,verify} from './media.ts';
import {oneShotOptions,oneShotPayload} from './native-sequence.ts';
import {Phosphene} from './phosphene.ts';
import {inspectRequirements,readiness} from './preflight.ts';
import {Production,atomic,locked,root} from './production.ts';
import {startStudioServer} from './server.ts';
import {spatialPreview} from './spatial-edit.ts';

const argv=process.argv.slice(2);
const [command,file,key,...rest]=argv;
const args=new Set(argv);
const mock=args.has('--mock');
const projectIdPattern=/^[a-z0-9][a-z0-9_-]{0,63}$/;

function readJson(path:string){
    return JSON.parse(readFileSync(path,'utf8'));
}

function requiredFile(usage:string){
    if(!file){throw new TypeError(usage);}
    return file;
}

function confirmed(usage:string){
    if(!args.has('--confirmed')){throw new TypeError(usage);}
}

function validProjectId(value:string|undefined,usage:string){
    if(!value||!projectIdPattern.test(value)){throw new TypeError(usage);}
    return value;
}

async function render(path:string){
    return locked(async()=>{
        const production=new Production(path,mock);
        console.log(await production.execute());
    });
}

async function planCommand(){
    const input=requiredFile('idea <idea.txt> [output.json]');
    const output=key&&!key.startsWith('--')?key:'production.json';
    if(existsSync(output)){throw new Error('Output JSON already exists; choose a new path or render the existing one.');}
    await locked(async()=>{
        allowOllama();
        if(provider()==='hybrid'){
            const phosphene=await Phosphene.discover();
            await phosphene.idle();
        }
        await planIdea(readFileSync(input,'utf8'),output,args.has('--allow-yue2'));
    });
    if(command==='idea'){
        await render(output);
        return;
    }
    console.log(output);
}

async function preflightCommand(){
    if(provider()==='ollama'){
        console.log(JSON.stringify([{
            name:'Media engine',
            state:'missing',
            action:'Use hybrid or phosphene for live media. Ollama supports planning and mock.'
        }],null,2));
        process.exitCode=1;
        return;
    }
    const blueprint=applyProvider(validate(readJson(requiredFile('preflight <blueprint.json>'))));
    const phosphene=await Phosphene.discover();
    const requirements=await inspectRequirements(blueprint,phosphene);
    console.log(JSON.stringify(requirements,null,2));
    const status=readiness(requirements);
    if(status.blocked||status.compliancePending.length){process.exitCode=1;}
}

async function spatialPreviewCommand(){
    if(!file||!key||!rest[0]||!rest[1]){
        throw new TypeError('spatial-preview <source.mp4> <replacement.mp4> <mask.png> <output.mp4> --confirmed');
    }
    confirmed('spatial-preview requires --confirmed');
    await locked(()=>Promise.resolve(
        console.log(JSON.stringify(spatialPreview(file,key,rest[0],rest[1]),null,2))
    ));
}

async function nativeOptionsCommand(){
    allowLive();
    const phosphene=await Phosphene.discover();
    console.log(JSON.stringify(await oneShotOptions(phosphene),null,2));
}

function assertNativePaths(output:string){
    if(existsSync(output)||existsSync(output+'.job.json')||existsSync(output+'.pending.mp4')){
        throw new Error('Output/checkpoint exists; reconcile previous job before starting another');
    }
}

async function attachNativeImage(payload:any,request:any,phosphene:Phosphene){
    if(request.image===undefined){return;}
    if(typeof request.image!=='string'||!existsSync(request.image)){
        throw new TypeError('Provide existing local image');
    }
    Object.assign(payload,{image:await phosphene.upload(request.image,'image')});
}

function assertNativeResult(result:any){
    if(result.status!=='done'){throw new Error('Native take failed: '+result.error);}
}

function assertNativeMedia(path:string,seconds:number){
    verify(path,'video',seconds);
    verify(path,'audio',seconds);
    if(Math.abs(duration(path)-seconds)>.2){throw new Error('Native take duration mismatch');}
    const picture=pictureReview(path,seconds,false);
    const sound=soundReview(path,seconds);
    if(!picture.pass||!sound.pass){throw new Error('Native take failed media QA');}
    return {picture,sound};
}

async function nativeTakeCommand(){
    const requestFile=requiredFile('native-take <request.json> <output.mp4> --confirmed');
    if(!key){throw new TypeError('native-take requires output path');}
    confirmed('native-take requires --confirmed');
    assertNativePaths(key);
    await locked(async()=>{
        allowLive();
        const phosphene=await Phosphene.discover();
        await phosphene.idle();
        const request=readJson(requestFile);
        const payload=oneShotPayload(request,await oneShotOptions(phosphene));
        await attachNativeImage(payload,request,phosphene);
        atomic(key+'.job.json',{status:'submitting',payload});
        const submitted=await phosphene.request('/oneshot',payload);
        if(typeof submitted.id!=='string'){
            throw new TypeError('Uncertain native job; inspect Phosphene queue');
        }
        atomic(key+'.job.json',{status:'queued',id:submitted.id,payload});
        const result=await phosphene.wait(submitted.id);
        assertNativeResult(result);
        const pending=key+'.pending.mp4';
        await phosphene.copyResult(result,pending);
        const review=assertNativeMedia(pending,request.seconds);
        renameSync(pending,key);
        atomic(key+'.job.json',{
            status:'review-required',
            id:submitted.id,
            ...review,
            note:'Native sequence preview; not a final mastered film or verified artistic QA'
        });
        console.log(key);
    });
}

async function doctorCommand(){
    console.log(run('ffmpeg',['-version']).split('\n')[0]);
    console.log(JSON.stringify({
        provider:provider(),
        motion:motionMethod(),
        addons:addonMatrix
    },null,2));
    const {verifyOllamaModel}=await import('./vision.ts');
    if(provider()==='ollama'){
        console.log('Ollama-only: no Phosphene connection required for planning.');
        await verifyOllamaModel(process.env.STUDIO_DIRECTOR_MODEL||'qwen2.5:14b');
        return;
    }
    const phosphene=await Phosphene.discover();
    console.log(JSON.stringify({
        url:phosphene.url,
        info:phosphene.info,
        status:await phosphene.status()
    },null,2));
    if(provider()!=='hybrid'){return;}
    await verifyOllamaModel();
    console.log('Ollama Vision model available');
    try{
        await verifyOllamaModel(process.env.STUDIO_DIRECTOR_MODEL||'qwen2.5:14b');
        console.log('Ollama Director model available');
    }catch(error){
        console.warn('Optional local Director: '+String(error));
    }
}

function validateCommand(){
    const blueprint=validate(readJson(requiredFile('validate <blueprint.json>')));
    console.log(JSON.stringify({valid:true,id:blueprint.id}));
}

async function renderCommand(){
    await render(requiredFile('Provide blueprint JSON'));
}

function stepMatches(name:string,id:string){
    return name.split(/[-.]/).includes(id);
}

function archiveRetakeFiles(base:string,shotIds:string[],archive:string){
    for(const directory of ['shots','qa','exports','audio']){
        const destination=join(archive,directory);
        mkdirSync(destination,{recursive:true});
        for(const name of readdirSync(join(base,directory))){
            if(directory==='exports'||directory==='audio'||shotIds.some(id=>stepMatches(name,id))){
                renameSync(join(base,directory,name),join(destination,name));
            }
        }
    }
}

async function retakeCommand(){
    const project=validProjectId(file,'retake <project-id> <shot-id> --confirmed');
    if(!key){throw new TypeError('retake requires shot id');}
    confirmed('retake requires --confirmed');
    await locked(async()=>{
        const base=join(root(),project);
        const blueprint=validate(readJson(join(base,'blueprint.json')));
        const state=readJson(join(base,'state.json'));
        const phosphene=await Phosphene.discover();
        await phosphene.idle();
        const index=blueprint.shots.findIndex(shot=>shot.id===key);
        if(index<0){throw new Error('Unknown shot');}
        if(Object.values(state.steps).some((step:any)=>['submitting','queued'].includes(step.status))){
            throw new Error('Reconcile pending jobs first; recover or resume.');
        }
        const ids=blueprint.shots.slice(index).map(shot=>shot.id);
        const archive=join(base,'archive',String(Date.now()));
        mkdirSync(archive,{recursive:true});
        archiveRetakeFiles(base,ids,archive);
        for(const step of Object.keys(state.steps)){
            if(ids.some(id=>stepMatches(step,id))||step==='music'){delete state.steps[step];}
        }
        state.status='new';
        delete state.output;
        delete state.error;
        atomic(join(base,'state.json'),state);
        console.log('Archived affected takes to '+archive+'; run render again.');
    });
}

async function recoverCommand(){
    const project=validProjectId(file,'recover <project-id> <step> --confirmed');
    if(!key){throw new TypeError('recover requires step name');}
    confirmed('recover requires --confirmed');
    await locked(()=>{
        const path=join(root(),project,'state.json');
        const state=readJson(path);
        const step=state.steps[key];
        if(!step||!['submitting','failed','rejected','queued'].includes(step.status)){
            throw new Error('Only blocked steps can be recovered');
        }
        state.steps[key]={status:'recovered',previous:step};
        atomic(path,state);
        return Promise.resolve();
    });
}

async function renderInboxFile(inbox:string,name:string){
    const path=join(inbox,name);
    try{
        await render(path);
        renameSync(path,join(inbox,'done',Date.now()+'-'+name));
    }catch(error){
        console.error(error);
        renameSync(path,join(inbox,'blocked',Date.now()+'-'+name));
    }
}

async function renderInboxFiles(inbox:string,names:string[],index=0):Promise<void>{
    if(index>=names.length){return;}
    await renderInboxFile(inbox,names[index]);
    return renderInboxFiles(inbox,names,index+1);
}

async function watchLoop(inbox:string):Promise<void>{
    const names=readdirSync(inbox)
        .filter(name=>name.endsWith('.json'))
        .sort((left,right)=>left.localeCompare(right));
    await renderInboxFiles(inbox,names);
    await sleep(3000);
    return watchLoop(inbox);
}

async function watchCommand(){
    const inbox=resolve(process.env.STUDIO_INBOX||'inbox');
    mkdirSync(inbox,{recursive:true});
    for(const name of ['done','blocked']){mkdirSync(join(inbox,name),{recursive:true});}
    console.log('Watching '+inbox);
    await watchLoop(inbox);
}

function reviewPackCommand(){
    const project=validProjectId(file,'review-pack <project-id> [output.json]');
    const base=join(root(),project);
    const quality=join(base,'qa');
    const reports=existsSync(quality)
        ?readdirSync(quality)
            .filter(name=>name.endsWith('.json'))
            .sort((left,right)=>left.localeCompare(right))
            .map(name=>({name,data:readJson(join(quality,name))}))
        :[];
    const output=key||join(base,'review-pack.json');
    atomic(output,{
        instruction:'Review story continuity and cinematic quality, suggest corrected shot directions only; do not claim visual quality from reports alone. Use a new project id for any changed blueprint.',
        blueprint:readJson(join(base,'blueprint.json')),
        state:readJson(join(base,'state.json')),
        reports
    });
    console.log(output);
}

function dashboardCommand(){
    startStudioServer();
}

function usageCommand(){
    console.log('Commands: doctor | plan <idea.txt> [output.json] | idea <idea.txt> [output.json] | validate <json> | render <json> [--mock] | watch | dashboard | recover <project> <step> --confirmed | retake <project> <shot> --confirmed');
}

const commands:Record<string,()=>void|Promise<unknown>>={
    plan:planCommand,
    idea:planCommand,
    preflight:preflightCommand,
    'spatial-preview':spatialPreviewCommand,
    'native-options':nativeOptionsCommand,
    'native-take':nativeTakeCommand,
    doctor:doctorCommand,
    validate:validateCommand,
    render:renderCommand,
    retake:retakeCommand,
    recover:recoverCommand,
    watch:watchCommand,
    'review-pack':reviewPackCommand,
    dashboard:dashboardCommand
};

async function main(){
    const handler=command?commands[command]:undefined;
    if(!handler){usageCommand();return;}
    await handler();
}

try{
    await main();
}catch(error){
    console.error(error);
    process.exitCode=1;
}
