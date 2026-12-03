import type {Blueprint} from './contracts.ts';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {existsSync,openSync,readSync,closeSync,statSync} from 'node:fs';
import {resolve,relative,isAbsolute,join} from 'node:path';
import {assertMediaStructure,ff,verify,probe} from './media.ts';
import {styleReferencePolicy} from './style-references.ts';

export const aiDisclosure='AI-generated and AI-assisted media. Created locally with Firm Local Studio; human review and intended-use checks remain required.';

export function sha256File(path:string){
    const hash=createHash('sha256'),fd=openSync(path,'r'),buffer=Buffer.allocUnsafe(1024*1024);
    try{let bytes:number;do{bytes=readSync(fd,buffer,0,buffer.length,null);if(bytes){hash.update(buffer.subarray(0,bytes));}}while(bytes>0);return hash.digest('hex');}
    finally{closeSync(fd);}
}

type ComplianceRequirement={
    name:string;
    state:'ready'|'missing'|'unknown';
    action:string;
    category:'compliance';
    displayStatus?:string;
};

export function complianceRequirements(b:Blueprint){
    const rows:ComplianceRequirement[]=[];
    if((b.references??[]).length){
        rows.push({
            name:'Reference rights and consent',
            state:b.references!.every(reference=>reference.rights.confirmed)?'ready':'missing',
            category:'compliance',
            displayStatus:b.references!.every(reference=>reference.rights.confirmed)?'Đã khai báo':'Thiếu xác nhận',
            action:'Every reference must have an explicitly confirmed ownership/licence basis; likeness and voice references require the subject consent required by local law and licence terms.'
        });
    }
    return rows;
}

export function licenceLedger(b:Blueprint){
    const rows=[];
    if(b.shots.some(s=>s.engine==='ltx')){rows.push({component:'LTX-2.x',role:'video',status:'installed through Phosphene; operator responsibility',notes:'Studio verifies runtime readiness only. Review the current Phosphene/model terms before commercial distribution; Studio does not collect revenue declarations.'});}
    if(b.shots.some(s=>s.engine==='h3')){rows.push({component:'MiniMax H3',role:'video/audio',status:'installed through Phosphene; operator responsibility',notes:'Phosphene reports a MiniMax H3 Community License. Studio does not collect or infer the operator region.'});}
    if(b.imageEngine==='h3image'){rows.push({component:'MiniMax-H3-Image',role:'canonical stills',status:'installed through Phosphene; operator responsibility',notes:'The local 1 MP streamed edit is a MiniMax-H3-Image Community License derivative input to the production pipeline.'});}
    if(b.imageEngine==='h3image'&&process.env.STUDIO_H3_RESTYLE==='1'){rows.push({component:'H3 Restyle adapter',role:'style transformation',status:'Apache-2.0 adapter on MiniMax H3',notes:'The pinned LoRA remains subject to the underlying MiniMax H3 Community License and is recorded even though no visible watermark is added.'});}
    if(b.music.mode==='yue2'){rows.push({component:'YuE2',role:'music',status:'enabled',notes:'Generated locally. Studio records the selected model and leaves source-model distribution terms as operator responsibility.'});}
    if(b.music.mode==='file'){rows.push({component:'Local music',role:'music',status:'operator-provided',notes:'Studio records the selected local source without turning music metadata into a render blocker.',rights:b.music.rights??null});}
    if(b.shots.some(s=>s.engine==='ltx')&&process.env.STUDIO_AUTO_LORA==='1'){rows.push({component:'LTX character LoRA',role:'identity',status:'derivative work',notes:'The LoRA is a derivative; distribution and commercial-entity terms require review.',consentRequired:true});}
    return rows;
}

export function embedAIDisclosure(input:string,output:string){
    assertMediaStructure(input,'video');
    ff(['-i',input,'-map','0','-c','copy','-metadata','comment='+aiDisclosure,'-metadata','description='+aiDisclosure,'-movflags','+faststart',output]);
    const inspected=assertMediaStructure(output,'video');
    if(inspected.format?.tags?.comment!==aiDisclosure){throw new Error('AI disclosure metadata missing after lossless remux');}
    return output;
}

export function signProvenance(input:string,claim:string,output:string){
    const configured=process.env.STUDIO_PROVENANCE_SIGNER;
    if(!configured){return {signed:false,path:input,action:'No signer configured; disclosure metadata and provenance sidecar were retained.'};}
    const bin=resolve(configured);
    if(!existsSync(bin)){throw new Error('Provenance signer does not exist: '+bin);}
    if(existsSync(output)){throw new Error('Provenance signer output exists; inspect and reconcile before retrying: '+output);}
    const r=spawnSync(bin,['--input',resolve(input),'--manifest',resolve(claim),'--output',resolve(output)],{encoding:'utf8',timeout:1800000,maxBuffer:4*1024*1024});
    if(r.error||r.status!==0){throw new Error('Provenance signer failed: '+String(r.error??r.stderr).slice(-3000));}
    verify(output,'video');
    if(probe(output).format?.tags?.comment!==aiDisclosure){throw new Error('Provenance signer stripped the required AI disclosure metadata');}
    return {signed:true,path:output,action:'Signed by the configured local C2PA/provenance adapter.'};
}

export function buildProvenanceManifest(b:Blueprint,files:{path:string;label:string}[],context:{state:any;timeline:any[];pipelineVersion:string;blueprintPath:string;projectDir:string;sourceDir:string;signed:boolean;signerNote:string}){
    const output=files.filter(x=>existsSync(x.path)).map(x=>({label:x.label,file:relative(context.projectDir,x.path),sha256:sha256File(x.path),bytes:statSync(x.path).size,...(x.label==='master'?{probe:probe(x.path)}:{})}));
    const references=(b.references??[]).map(ref=>({...ref,sha256:sha256File(join(context.sourceDir,ref.file)),sourcePath:ref.file}));
    return {
        schemaVersion:1,
        kind:'Firm Local Studio provenance sidecar',
        standard:'C2PA-ready project manifest; not a C2PA assertion unless embeddedSigning.signed=true',
        generatedAt:new Date().toISOString(),
        disclosure:aiDisclosure,
        project:{id:b.id,title:b.title,usage:b.usage,revisionOf:b.revisionOf??null,revision:b.revision??null},
        creator:{tool:'Firm Local Studio',pipeline:context.pipelineVersion,node:process.version},
        blueprint:{file:relative(context.projectDir,context.blueprintPath),sha256:sha256File(context.blueprintPath)},
        media:output,
        shots:context.timeline.map((x:any)=>({id:x.id,start:x.start,end:x.end,engine:x.engine,take:x.approvedTake,nativeGeneration:x.nativeVideo??null,renderedSource:x.renderedVideo??null,finish:x.finish??null,rawFile:relative(context.projectDir,x.raw),pictureFile:relative(context.projectDir,x.picture),dialogue:!!x.dialogue,sceneSound:x.soundMode,continuity:x.direction??null})),
        references,
        licences:licenceLedger(b),
        referenceStyle:styleReferencePolicy(),
        compliance:{aiDisclosureAccepted:true},
        transformations:{interpolation:process.env.STUDIO_INTERPOLATION||'optical',imageEngine:b.imageEngine,h3ImageLowMemory:process.env.STUDIO_H3_IMAGE_LOWMEM==='1',h3Restyle:process.env.STUDIO_H3_RESTYLE==='1',phospheneFinish:process.env.STUDIO_PHOSPHENE_FINISH||'auto',aiUpscale:process.env.STUDIO_AUTO_AI_UPSCALE==='1'||b.upscaleMethod==='ai'||b.upscaleMethod==='auto'||(process.env.STUDIO_PHOSPHENE_FINISH??'auto')!=='off',seedvr2:!!process.env.STUDIO_SEEDVR2_BIN,outputIsNative:false},
        embeddedSigning:{signed:context.signed,adapter:process.env.STUDIO_PROVENANCE_SIGNER?'configured':'not configured',note:context.signerNote},
        checkpoints:{fingerprint:context.state.fingerprint,steps:Object.keys(context.state.steps).sort((a,b)=>a.localeCompare(b))},
        caveat:'This sidecar records Studio inputs and outputs. It is not independent proof of source authenticity, human authorship, identity consent or artistic correctness.'
    };
}

export function ensureProjectRelative(projectDir:string,path:string){
    const rel=relative(resolve(projectDir),resolve(path));
    if(rel.startsWith('..')||isAbsolute(rel)){throw new Error('Provenance output escapes project');}
    return rel;
}
