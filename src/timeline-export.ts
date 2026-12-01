import type {Blueprint} from './contracts.ts';
import {pathToFileURL} from 'node:url';

const xml=(value:unknown)=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&apos;');

export function framesTimecode(frame:number,fps:number){
    const whole=Math.max(0,Math.round(frame));
    const f=whole%fps,t=Math.floor(whole/fps),s=t%60,m=Math.floor(t/60)%60,h=Math.floor(t/3600);
    return [h,m,s,f].map((x,i)=>String(x).padStart(i===3&&fps>99?3:2,'0')).join(':');
}

export function buildEdl(b:Blueprint,timeline:any[]){
    const rows=['TITLE: '+b.title.replace(/\r?\n/g,' '),'FCM: NON-DROP FRAME',''];
    for(const [i,clip] of timeline.entries()){
        const inFrame=Math.round(Number(clip.start)*b.fps),outFrame=Math.round(Number(clip.end)*b.fps);
        rows.push(`${String(i+1).padStart(3,'0')}  AX       V     C        ${framesTimecode(0,b.fps)} ${framesTimecode(Math.round((Number(clip.end)-Number(clip.start))*b.fps),b.fps)} ${framesTimecode(inFrame,b.fps)} ${framesTimecode(outFrame,b.fps)}`);
        rows.push(`* FROM CLIP NAME: ${String(clip.picture).split('/').at(-1)}`);
        rows.push(`* STUDIO SHOT: ${clip.id}`);
        rows.push(`* PLANNED TRANSITION: ${clip.transition??'cut'}`);
        rows.push('');
    }
    return rows.join('\n');
}

export function buildFcpXml(b:Blueprint,timeline:any[],duration:number){
    const format=String(b.fps);
    const assets=timeline.map((clip,i)=>`    <asset id="r${i+2}" name="${xml(clip.id)}" uid="${xml(b.id+'-'+clip.id)}" start="0s" duration="${Math.round((clip.end-clip.start)*b.fps)}/${format}s" hasVideo="1" hasAudio="0" format="r1" audioSources="0" audioChannels="0">\n      <media-rep kind="original-media" src="${xml(pathToFileURL(String(clip.picture)).href)}"/>\n    </asset>`).join('\n');
    const clips=timeline.map((clip,i)=>{
        const start=Math.round(Number(clip.start)*b.fps),seconds=Number(clip.end)-Number(clip.start);
        const open=`ref="r${i+2}" name="${xml(clip.id)}" start="0s" duration="${Math.round(seconds*b.fps)}/${format}s" offset="${start}/${format}s"`;
        if(!clip.direction?.emotion){return `        <asset-clip ${open}/>`;}
        return `        <asset-clip ${open}>\n          <marker start="0s" duration="1/${format}s" value="${xml(`${clip.id}: ${clip.direction.emotion}`)}"/>\n          <marker start="${Math.max(0,Math.round(seconds*b.fps)-1)}/${format}s" duration="1/${format}s" value="${xml(`planned end ${clip.id}`)}"/>\n        </asset-clip>`;
    }).join('\n');
    return `<?xml version="1.0" encoding="UTF-8"?>\n<fcpxml version="1.11">\n  <resources>\n    <format id="r1" name="Studio${b.width}x${b.height}p${b.fps}" frameDuration="1/${format}s" width="${b.width}" height="${b.height}" colorSpace="1-1-1 (Rec. 709)"/>\n${assets}\n  </resources>\n  <library>\n    <event name="${xml(b.title)}">\n      <project name="${xml(b.id)}">\n        <sequence format="r1" duration="${Math.round(duration*b.fps)}/${format}s" tcStart="0s" tcFormat="NDF">\n          <spine>\n${clips}\n          </spine>\n        </sequence>\n      </project>\n    </event>\n  </library>\n</fcpxml>\n`;
}

export function buildTimelineNotes(timeline:any[]){
    return 'Shot,Start seconds,End seconds,Transition,Picture,Voice,Scene,Engine,Approved take\n'+timeline.map(x=>[
        x.id,x.start,x.end,x.transition??'cut',x.picture,x.voice,x.scene,x.engine,x.approvedTake
    ].map(v=>`"${String(v??'').replaceAll('"','""')}"`).join(',')).join('\n')+'\n';
}
