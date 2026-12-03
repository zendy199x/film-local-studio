import {videoEncoding} from './output.ts';
import {motionMethod,interpolateRife,type MotionMethod} from './advanced.ts';
import { spawnSync } from 'node:child_process';
import { writeFileSync, existsSync } from 'node:fs';
import { isAbsolute, join, resolve } from 'node:path';
import type { Blueprint, Shot } from './contracts.ts';
function trustedMediaTool(name:'ffmpeg'|'ffprobe'){
 const configured=name==='ffmpeg'?process.env.STUDIO_FFMPEG_BIN:process.env.STUDIO_FFPROBE_BIN;
 const candidates=[configured,...(process.platform==='darwin'?['/opt/homebrew/bin/'+name,'/usr/local/bin/'+name]:[]),'/usr/bin/'+name].filter((value):value is string=>Boolean(value));
 const found=candidates.find(value=>isAbsolute(value)&&existsSync(value));
 if(!found){throw new Error(`Missing ${name}; set ${name==='ffmpeg'?'STUDIO_FFMPEG_BIN':'STUDIO_FFPROBE_BIN'} to an absolute local path`);}
 return found;
}
const FFMPEG_BIN=trustedMediaTool('ffmpeg');
const FFPROBE_BIN=trustedMediaTool('ffprobe');
export function captureFfmpeg(args:string[],maxBuffer=32*1024*1024){
 return spawnSync(FFMPEG_BIN,args,{encoding:'utf8',maxBuffer});
}
export function captureFfmpegBytes(args:string[],maxBuffer=32*1024*1024){
 return spawnSync(FFMPEG_BIN,args,{maxBuffer});
}
export function run(cmd: string, args: string[], quiet = true, cwd?:string) { const r = spawnSync(cmd, args, { cwd, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 }); if (r.error || r.status !== 0)
    {throw new Error(`${cmd}: ${r.error || r.stderr?.slice(-4000)}`);} return r.stdout || ''; }
export const ffmpegGlobalArgs=['-hide_banner','-loglevel','error','-xerror','-nostdin','-y'] as const;
export function ff(args: string[], cwd?:string) { run(FFMPEG_BIN, [...ffmpegGlobalArgs, ...args],true,cwd); }
let ffmpegFilters:string|undefined;
export function ffmpegHasFilter(name:string){ffmpegFilters??=run(FFMPEG_BIN,['-hide_banner','-filters']);return ffmpegFilters.split(/\r?\n/).some(line=>line.trim().split(/\s+/).includes(name));}
export function probe(p: string) { return JSON.parse(run(FFPROBE_BIN, ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', p])); }
export const duration = (p: string) => Number(probe(p).format.duration);
export const has = (p: string, kind: string) => probe(p).streams.some((s: any) => s.codec_type === kind);
export function assertMediaStructure(p:string,kind:string,min=0){if(!existsSync(p)){throw new Error('Missing or invalid '+kind+': '+p);}const inspected=probe(p);if(!inspected.streams.some((s:any)=>s.codec_type===kind)){throw new Error('Missing or invalid '+kind+': '+p);}const seconds=Number(inspected.format.duration);
    if (min && seconds < min - .12)
    {throw new Error(`Media too short: ${p} (${seconds} < ${min})`);}return inspected;}
export function verify(p: string, kind: string, min = 0) { assertMediaStructure(p,kind,min);ff(['-i', p, '-map', kind === 'video' ? '0:v:0' : '0:a:0', '-f', 'null', '-']); return p; }
export function silence(dest: string, sec: number) { ff(['-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo', '-t', String(sec), '-c:a', 'pcm_s16le', dest]); return dest; }
export function padVoice(src: string, dest: string, sec: number, lead: number) { const d = duration(src); if (d + lead > sec - .08)
    {throw new Error(`Dialogue ${d.toFixed(2)}s + lead ${lead}s exceeds shot ${sec}s. Shorten line or extend shot.`);} ff(['-i', src, '-af', `aresample=48000,aformat=channel_layouts=stereo,adelay=${Math.round(lead * 1000)}:all=1,apad,atrim=duration=${sec}`, '-c:a', 'pcm_s16le', dest]); return d; }
export function audioTrack(src: string, dest: string, sec: number, gain = 1, fade = .045) { if (!has(src, 'audio'))
    {return silence(dest, sec);} ff(['-i', src, '-vn', '-af', `aresample=48000,aformat=channel_layouts=stereo,volume=${gain},apad,atrim=duration=${sec},afade=t=in:d=${fade},afade=t=out:st=${Math.max(0, sec - fade)}:d=${fade}`, '-c:a', 'pcm_s16le', dest]); return dest; }
export function normalVideo(src: string, dest: string, b: Blueprint, s: Shot, methodOverride?:MotionMethod) { verify(src, 'video', s.seconds); const method=methodOverride??motionMethod();if(method==='rife'){interpolateRife(src,dest,b,s);return;} const rate=method==='optical'?`tpad=stop_mode=clone:stop_duration=0.2,minterpolate=fps=${b.fps}:mi_mode=mci:mc_mode=aobmc:me_mode=bidir:vsbmc=1`:`fps=${b.fps}`; ff(['-i', src, '-an', '-vf', `scale=${b.width}:${b.height}:flags=lanczos:force_original_aspect_ratio=decrease:force_divisible_by=2,pad=${b.width}:${b.height}:(ow-iw)/2:(oh-ih)/2,setsar=1,${rate},format=yuv420p`, '-frames:v', String(Math.round(s.seconds * b.fps)), ...videoEncoding(b.quality), '-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709', dest]); verify(dest, 'video', s.seconds); }
export function concat(paths: string[], dest: string) {
 const list=dest+'.concat.txt';
 const entries=paths.map(path=>"file '"+resolve(path).replaceAll("'",String.raw`'\''`)+"'");
 writeFileSync(list,entries.join('\n'));
 ff(['-f','concat','-safe','0','-i',list,'-c','copy',dest]);
 return dest;
}
export type Cue = {
    file: string;
    at: number;
    duration: number;
    gain: number;
};
export function cueBus(cues: Cue[], dest: string, seconds: number) { if (!cues.length)
    {return silence(dest, seconds);} const inputs = cues.flatMap(c => ['-i', c.file]); const filters = cues.map((c, i) => `[${i}:a]aresample=48000,aformat=channel_layouts=stereo,atrim=duration=${c.duration},volume=${c.gain},afade=t=in:d=0.02,afade=t=out:st=${Math.max(0, c.duration - .04)}:d=0.04,adelay=${Math.round(c.at * 1000)}:all=1,apad,atrim=duration=${seconds}[c${i}]`); filters.push(cues.map((_, i) => `[c${i}]`).join('') + `amix=inputs=${cues.length}:normalize=0,alimiter=limit=0.9[out]`); ff([...inputs, '-filter_complex', filters.join(';'), '-map', '[out]', '-t', String(seconds), '-c:a', 'pcm_s16le', dest]); return dest; }
const MASTER_TARGET_LUFS = -14;
const MASTER_MAX_TRUE_PEAK_DBTP = -1.5;
const AAC_HEADROOM_DB = 0.5;

export function mix(dir: string, voice: string, scene: string, music: string, sfx: string, seconds: number, profile: Blueprint['audioProfile'] = 'balanced') {
    let lra=7;
    if(profile==='action'){lra=5;}
    else if(profile==='drama'){lra=12;}
    const premix = join(dir, 'premix.wav');
    const master = join(dir, 'master.wav');
    const filter = [
        '[0:a]asplit=3[v][duck1][duck2]',
        '[2:a]volume=0.25[m]',
        '[m][duck1]sidechaincompress=threshold=0.025:ratio=6:attack=15:release=350[md]',
        '[1:a]volume=0.70[amb]',
        '[amb][duck2]sidechaincompress=threshold=0.04:ratio=3:attack=15:release=250[ad]',
        '[v][ad][md][3:a]amix=inputs=4:normalize=0,alimiter=limit=0.9[out]',
    ].join(';');
    ff(['-i', voice, '-i', scene, '-i', music, '-i', sfx, '-filter_complex', filter,
        '-map', '[out]', '-t', String(seconds), '-c:a', 'pcm_s24le', premix]);

    const pcmPeakCeiling = MASTER_MAX_TRUE_PEAK_DBTP - AAC_HEADROOM_DB;
    const target = `loudnorm=I=${MASTER_TARGET_LUFS}:TP=${pcmPeakCeiling}:LRA=${lra}`;
    const pass = spawnSync(FFMPEG_BIN, ['-hide_banner', '-nostdin', '-i', premix,
        '-af', `${target}:print_format=json`, '-f', 'null', '-'], { encoding: 'utf8' });
    if (pass.status !== 0) { throw new Error(pass.stderr); }
    const match = /\{\s*"input_i"[\s\S]*?\}/.exec(pass.stderr);
    if (!match) { throw new Error('Loudness analysis missing'); }
    const m = JSON.parse(match[0]);
    writeFileSync(join(dir, 'loudness-input.json'), JSON.stringify(m, null, 2));
    if (!Number.isFinite(Number(m.input_i))) {
        ff(['-i', premix, '-c:a', 'pcm_s24le', master]);
        return master;
    }
    ff(['-i', premix, '-af',
        `${target}:measured_I=${m.input_i}:measured_TP=${m.input_tp}:measured_LRA=${m.input_lra}:measured_thresh=${m.input_thresh}:offset=${m.target_offset}:linear=true:print_format=summary`,
        '-ar', '48000', '-c:a', 'pcm_s24le', master]);
    return master;
}
export function srtTime(s: number) { let ms = Math.round(s * 1000); return [Math.floor(ms / 3600000), Math.floor(ms / 60000) % 60, Math.floor(ms / 1000) % 60].map(x => String(x).padStart(2, '0')).join(':') + ',' + String(ms % 1000).padStart(3, '0'); }
export function mockImage(dest: string) { ff(['-f', 'lavfi', '-i', 'color=c=0x37465b:s=640x360', '-frames:v', '1', '-threads', '1', dest]); }
export function mockVideo(dest: string, seconds: number) { ff(['-f', 'lavfi', '-i', 'testsrc2=s=640x360:r=24', '-f', 'lavfi', '-i', 'sine=frequency=150:sample_rate=48000', '-t', String(seconds), '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', dest]); }
export function mockVoice(dest: string, seconds: number) { ff(['-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=48000', '-t', String(seconds), '-c:a', 'pcm_s16le', dest]); }
export function measureLoudness(src: string) { const r = spawnSync(FFMPEG_BIN, ['-hide_banner', '-nostdin', '-xerror', '-i', src, '-vn', '-af', 'ebur128=peak=true', '-f', 'null', '-'], { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 }); if (r.status !== 0)
    {throw new Error(r.stderr);} const tail = r.stderr.slice(r.stderr.lastIndexOf('Summary:')); const get = (re: RegExp) => { const m = re.exec(tail); return m ? Number(m[1]) : null; }; return { integratedLUFS: get(/I:\s*(-?[\d.]+) LUFS/), rangeLU: get(/LRA:\s*(-?[\d.]+) LU/), truePeakDbTP: get(/Peak:\s*(-?[\d.]+) dBFS/), rawSummary: tail }; }

export function assertFinal(path:string,b:Blueprint,seconds:number){const p=probe(path),v=p.streams.find((s:any)=>s.codec_type==='video'),a=p.streams.find((s:any)=>s.codec_type==='audio');if(!v||!a||!Number.isFinite(Number(v.duration))||!Number.isFinite(Number(a.duration))||!Number.isFinite(Number(p.format.duration))||v.width!==b.width||v.height!==b.height||Math.abs(Number(p.format.duration)-seconds)>.12||Math.abs(Number(v.duration)-Number(a.duration))>.12){throw new Error('Final A/V duration or resolution mismatch');}const fps=String(v.avg_frame_rate).split('/').map(Number);if(!Number.isFinite(fps[0]/fps[1])||Math.abs(fps[0]/fps[1]-b.fps)>.01){throw new Error('Final FPS mismatch');}if(v.nb_frames&&Number(v.nb_frames)!==Math.round(seconds*b.fps)){throw new Error('Final frame count mismatch');}if(Number(a.sample_rate)!==48000||a.channels!==2){throw new Error('Final audio must be 48 kHz stereo');}if(Math.abs(Number(v.start_time??0))>.12||Math.abs(Number(a.start_time??0))>.12){throw new Error('Final A/V start mismatch');}}
export function shapeMusic(src:string,dest:string,shots:Shot[]){let cursor=0;const points=shots.map(s=>{const x={start:cursor,end:cursor+s.seconds,gain:s.direction?.musicGain??.6};cursor=x.end;return x});let expr=String(points.at(-1)?.gain??.6);for(let i=points.length-2;i>=0;i--){const p=points[i],next=points[i+1],ramp=Math.min(1.2,(p.end-p.start)/2),start=p.end-ramp;expr=`if(lt(t,${start}),${p.gain},if(lt(t,${p.end}),${p.gain}+(${next.gain}-${p.gain})*(t-${start})/${ramp},${expr}))`;}ff(['-i',src,'-af',`volume='${expr}':eval=frame`,'-c:a','pcm_s24le',dest]);return dest;}
export function pictureReview(path:string,seconds:number,motionExpected=false){
 const r=spawnSync(FFMPEG_BIN,['-hide_banner','-nostdin','-xerror','-i',path,'-an','-vf','blackdetect=d=0.25:pix_th=0.04:pic_th=0.98,freezedetect=n=-60dB:d=0.6','-f','null','-'],{encoding:'utf8',maxBuffer:4*1024*1024});
 if(r.error||r.status!==0){throw new Error('Picture review failed '+r.stderr);}
 const intervals=[...r.stderr.matchAll(/black_start:([\d.]+) black_end:([\d.]+) black_duration:([\d.]+)/g)].map(x=>({start:Number(x[1]),end:Number(x[2]),duration:Number(x[3])}));
 const freezeIntervals:{start:number;end:number;duration:number}[]=[];let pending:number|undefined;
 for(const m of r.stderr.matchAll(/lavfi\.freezedetect\.freeze_(start|end):\s*([\d.]+)/g)){const t=Number(m[2]);if(m[1]==='start'){pending=t;}else if(pending!==undefined){freezeIntervals.push({start:pending,end:t,duration:t-pending});pending=undefined;}}
 if(pending!==undefined){freezeIntervals.push({start:pending,end:seconds,duration:Math.max(0,seconds-pending)});}
 return {pass:intervals.reduce((n,x)=>n+x.duration,0)<=Math.min(.5,seconds*.2)&&(!motionExpected||!freezeIntervals.some(x=>x.duration>Math.max(.8,seconds*.4))),blackIntervals:intervals,freezeIntervals,motionExpected};
}

// Reject missing/short audio streams before padding; intentional silence is explicit.
export function assertAudioCoverage(path:string,seconds:number){const p=probe(path),a=p.streams.find((x:any)=>x.codec_type==='audio');if(!a){throw new Error('Missing audio stream: '+path);}const length=Number(a.duration??p.format.duration),start=Number(a.start_time??0);if(!Number.isFinite(length)||!Number.isFinite(start)||length<seconds-.15||Math.abs(start)>.15){throw new Error('Audio coverage mismatch: '+path);}}
export function assertMaster(path: string, allowSilence = false) {
    const loudness = measureLoudness(path);
    const { integratedLUFS, truePeakDbTP } = loudness;
    if (truePeakDbTP !== null && truePeakDbTP > MASTER_MAX_TRUE_PEAK_DBTP) {
        throw new Error(`Master true peak exceeds ${MASTER_MAX_TRUE_PEAK_DBTP} dBTP (measured ${truePeakDbTP} dBTP)`);
    }
    if (integratedLUFS === null || integratedLUFS <= -69) {
        if (!allowSilence) { throw new Error('Master is silent or loudness could not be measured'); }
        return loudness;
    }
    if (truePeakDbTP === null) { throw new Error('Master true peak could not be measured'); }
    if (Math.abs(integratedLUFS - MASTER_TARGET_LUFS) > 2) {
        throw new Error(`Master loudness outside ${MASTER_TARGET_LUFS} ±2 LUFS`);
    }
    return loudness;
}

// A track with duration but no audible samples is not a valid generated sound take.
export function soundReview(path:string,seconds:number,allowSilence=false){assertAudioCoverage(path,seconds);const r=spawnSync(FFMPEG_BIN,['-hide_banner','-nostdin','-i',path,'-vn','-t',String(seconds),'-af','volumedetect','-f','null','-'],{encoding:'utf8',maxBuffer:4*1024*1024});if(r.error||r.status!==0){throw new Error('Audio review failed: '+r.stderr);}const m=/max_volume:\s*(-?[\d.]+) dB/.exec(r.stderr);const peak=m?Number(m[1]):null;return {pass:allowSilence||(peak!==null&&peak>-70),peakDbFS:peak,seconds,allowSilence};}
