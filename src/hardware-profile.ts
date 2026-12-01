import {spawnSync} from 'node:child_process';
import {arch,cpus,platform,totalmem} from 'node:os';

export type HardwareProfile={
    id:string;
    chip:string;
    platform:string;
    arch:string;
    cpuCores:number;
    gpuCores:number|null;
    unifiedMemoryGB:number;
    source:'macos-system-profiler'|'node-os-fallback';
};

let detectedGpu:{cores:number|null;model:string|null}|undefined;

function appleGpu(){
    if(detectedGpu!==undefined){return detectedGpu;}
    if(platform()!=='darwin'){
        detectedGpu={cores:null,model:null};
        return detectedGpu;
    }
    const result=spawnSync('/usr/sbin/system_profiler',['SPDisplaysDataType','-json'],{
        encoding:'utf8',
        timeout:15000,
        maxBuffer:2*1024*1024
    });
    if(result.error||result.status!==0){
        detectedGpu={cores:null,model:null};
        return detectedGpu;
    }
    try{
        const payload=JSON.parse(result.stdout) as {SPDisplaysDataType?:Record<string,unknown>[]};
        const gpu=(payload.SPDisplaysDataType??[]).find(row=>row.sppci_device_type==='spdisplays_gpu');
        const cores=Number(gpu?.sppci_cores);
        detectedGpu={
            cores:Number.isInteger(cores)&&cores>0?cores:null,
            model:typeof gpu?.sppci_model==='string'?gpu.sppci_model:null
        };
    }catch{
        detectedGpu={cores:null,model:null};
    }
    return detectedGpu;
}

export function hardwareProfile():HardwareProfile{
    const processors=cpus();
    const detected=platform()==='darwin'?appleGpu():null;
    const macDetected=Boolean(detected&&(detected.model!==null||detected.cores!==null));
    const fallbackGpu=process.env.STUDIO_GPU_CORES?Number(process.env.STUDIO_GPU_CORES):null;
    const chip=detected?.model||processors[0]?.model||process.env.STUDIO_HARDWARE_CHIP||'Detected system';
    const cpuCores=processors.length;
    const gpuCores=detected?.cores??(Number.isInteger(fallbackGpu)&&Number(fallbackGpu)>0?fallbackGpu:null);
    const unifiedMemoryGB=Math.round(totalmem()/1024**3);
    const slug=chip.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
    const autoId=`detected-${slug}-${unifiedMemoryGB}gb-${cpuCores}cpu-${gpuCores??'unknown'}gpu`;
    return {
        id:macDetected?autoId:(process.env.STUDIO_HARDWARE_PROFILE||autoId),
        chip,
        platform:platform(),
        arch:arch(),
        cpuCores,
        gpuCores,
        unifiedMemoryGB,
        source:macDetected?'macos-system-profiler':'node-os-fallback'
    };
}

export function hardwareRequirement(){
    const actual=hardwareProfile();
    const matches=actual.platform==='darwin'&&actual.arch==='arm64'&&actual.cpuCores>=10&&actual.unifiedMemoryGB>=60&&actual.gpuCores!==null&&actual.gpuCores>=24;
    const gpu=actual.gpuCores===null?'GPU chưa đọc được':`${actual.gpuCores} GPU`;
    return {
        name:`${actual.chip} · ${actual.unifiedMemoryGB} GB · ${actual.cpuCores} CPU · ${gpu}`,
        state:matches?'ready' as const:'unknown' as const,
        category:'hardware' as const,
        action:matches
            ?`Đã đọc trực tiếp từ macOS. Quality lane: H3 Full bf16, LTX-2.5 Q8, FLUX 3 Q8, một GPU job tại một thời điểm, finish 1080p/2K.`
            :`Dữ liệu máy: ${actual.arch}, ${actual.cpuCores} CPU cores, ${gpu}, ${actual.unifiedMemoryGB} GB RAM. Xác minh phần cứng trước High production.`
    };
}
