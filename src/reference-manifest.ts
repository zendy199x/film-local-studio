import type {Blueprint,ReferenceAsset,Shot} from './contracts.ts';
import {existsSync} from 'node:fs';
import {resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';

export type ResolvedReference = ReferenceAsset & {path:string};
export type CompiledReferences = {
    stills:string[];
    firstFrame?:string;
    endFrame?:string;
    controls:ResolvedReference[];
    audio:ResolvedReference[];
};

const controlRoles = new Set(['motion','depth','pose','canny','segmentation']);

export function selectedReferences(b:Blueprint,s:Shot):ReferenceAsset[]{
    const ids=s.referenceIds??[];
    return ids.map(id=>{
        const asset=b.references?.find(x=>x.id===id);
        if(!asset){throw new Error(`Blueprint: ${s.id} references unknown asset ${id}`);}
        return asset;
    });
}

export function compileShotReferences(b:Blueprint,s:Shot,resolvePath:(file:string)=>string):CompiledReferences{
    const resolved=selectedReferences(b,s).map(x=>({...x,path:resolvePath(x.file)}));
    return {
        stills:resolved.filter(x=>x.kind==='image'&&!controlRoles.has(x.role)&&x.role!=='first_frame'&&x.role!=='end_frame').map(x=>x.path),
        firstFrame:resolved.find(x=>x.kind==='image'&&x.role==='first_frame')?.path,
        endFrame:resolved.find(x=>x.kind==='image'&&x.role==='end_frame')?.path,
        controls:resolved.filter(x=>x.kind==='video'||controlRoles.has(x.role)),
        audio:resolved.filter(x=>x.kind==='audio')
    };
}

export function referenceCapabilityIssues(b:Blueprint):{name:string;state:'missing';action:string}[]{
    const unsupported=new Map<string,ReferenceAsset[]>();
    const controlAdapter=process.env.STUDIO_CONTROL_ADAPTER;
    for(const s of b.shots){
        for(const ref of selectedReferences(b,s)){
            if((ref.kind==='video'||controlRoles.has(ref.role))&&controlAdapter&&existsSync(resolve(controlAdapter))){continue;}
            if(ref.kind==='audio'||ref.kind==='video'||controlRoles.has(ref.role)){
                const key=`${ref.role} reference (${ref.kind})`;
                unsupported.set(key,[...(unsupported.get(key)??[]),ref]);
            }
        }
    }
    return [...unsupported].map(([name,refs])=>({
        name,
        state:'missing' as const,
        action:`Studio preserves ${refs.map(x=>x.id).join(', ')} in the manifest, but the installed Phosphene API has no verified adapter for ${name}. Remove the reference from shot.referenceIds or configure a future adapter explicitly.`
    }));
}

export function referenceManifest(b:Blueprint,resolvePath:(file:string)=>string){
    return (b.references??[]).map(x=>{const path=resolvePath(x.file);return {...x,path,sha256:createHash('sha256').update(readFileSync(path)).digest('hex')};});
}

export function referenceRoles(b:Blueprint){
    return Object.fromEntries(b.shots.map(s=>[s.id,selectedReferences(b,s).map(x=>({id:x.id,kind:x.kind,role:x.role,rights:x.rights.basis}))]));
}
