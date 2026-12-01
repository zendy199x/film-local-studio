import type {Blueprint} from './contracts.ts';
export const OUTPUT_SIZES = [[1280,720],[1920,1080],[2560,1440],[3840,2160],[720,1280],[1080,1920],[1440,2560],[2160,3840]] as const;
export function isOutputSize(width:unknown,height:unknown):boolean{return OUTPUT_SIZES.some(([w,h])=>w===width&&h===height);}
export type SubtitleMode='none'|'en'|'vi'|'both';
export type OutputSettings={fps:24|30|60|120;width:number;height:number;subtitles:SubtitleMode;quality:'draft'|'standard'|'high';mediaRoute?:NonNullable<Blueprint['mediaRoute']>;upscaleMethod?:NonNullable<Blueprint['upscaleMethod']>;takeCount?:NonNullable<Blueprint['takeCount']>};
export function outputSettings(input:any):OutputSettings{
 const s={fps:30,width:2560,height:1440,subtitles:'both',quality:'high',mediaRoute:'auto',upscaleMethod:'auto',takeCount:3,...input};
 if(![24,30,60,120].includes(s.fps)||!isOutputSize(s.width,s.height)||!['none','en','vi','both'].includes(s.subtitles)||!['draft','standard','high'].includes(s.quality)){throw new Error('Invalid output settings');}
 if(s.mediaRoute!==undefined&&!['auto','phosphene','wan','multi'].includes(s.mediaRoute)||s.upscaleMethod!==undefined&&!['lanczos','ai','auto'].includes(s.upscaleMethod)){throw new Error('Invalid media route or upscale method');}
 if(s.takeCount!==undefined&&![1,2,3].includes(s.takeCount)){throw new Error('Invalid take count');}
 return {...(s.takeCount!==undefined?{takeCount:s.takeCount}:{}),...(s.mediaRoute!==undefined?{mediaRoute:s.mediaRoute}:{}),...(s.upscaleMethod!==undefined?{upscaleMethod:s.upscaleMethod}:{}),fps:s.fps,width:s.width,height:s.height,subtitles:s.subtitles,quality:s.quality};
}
export function languages(mode:SubtitleMode='both'):('en'|'vi')[]{
 if(mode==='both'){return ['en','vi'];}
 if(mode==='none'){return [];}
 return [mode];
}
export function applyOutput(b:Blueprint,settings:unknown):Blueprint{return {...b,...outputSettings(settings)};}
export function subtitleMux(mode:SubtitleMode,hasDialogue:boolean,path:(s:string)=>string){const langs=hasDialogue?languages(mode):[];return [...langs.flatMap(l=>['-i',path(l+'.srt')]),'-map','0:v:0','-map','1:a:0',...langs.flatMap((l,i)=>['-map',`${i+2}:0`]),...(langs.length?['-c:s','mov_text',...langs.flatMap((l,i)=>[`-metadata:s:s:${i}`,`language=${l==='en'?'eng':'vie'}`,`-disposition:s:${i}`,i===0?'default':'0'])]:[])];}
export function assertSubtitles(streams:any[],mode:SubtitleMode,hasDialogue:boolean){const expected=hasDialogue?languages(mode).map(l=>l==='en'?'eng':'vie'):[];const actual=streams.filter(s=>s.codec_type==='subtitle').map(s=>s.tags?.language);if(JSON.stringify(expected)!==JSON.stringify(actual)){throw new Error('Subtitle track selection mismatch');}}
export function burnedSubtitleRequested(mode:SubtitleMode,hasDialogue:boolean,required:boolean){return required&&mode==='both'&&hasDialogue;}

export function srtToVtt(srt:string){return "WEBVTT\n\n"+srt.replace(/^(\d{2}:\d{2}:\d{2}),(\d{3}) --> (\d{2}:\d{2}:\d{2}),(\d{3})$/gm,"$1.$2 --> $3.$4");}

// ASS provides deterministic simultaneous bilingual styling; SRT remains selectable separately.
export function bilingualAss(en:string[],vi:string[],width:number,height:number){
 const time=(s:string)=>s.replace(/^(\d\d):(\d\d):(\d\d),(\d\d)\d$/,(_,h,m,sec,cs)=>`${Number(h)}:${m}:${sec}.${cs}`);
 const safe=(s:string)=>s.replace(/[{}\\]/g,' ').replace(/\r?\n/g,String.raw`\N`);
 const size=Math.round(height*.038), margin=Math.round(height*.055);
 const events=(rows:string[],style:string)=>rows.map(row=>{const [,range,...lines]=row.trim().split('\n');const [start,end]=range.split(' --> ');return `Dialogue: 0,${time(start)},${time(end)},${style},,0,0,0,,${safe(lines.join('\n'))}`;});
 return `[Script Info]\nScriptType: v4.00+\nPlayResX: ${width}\nPlayResY: ${height}\nWrapStyle: 0\nScaledBorderAndShadow: yes\n[V4+ Styles]\nFormat: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding\nStyle: English,Arial,${size},&H00FFFFFF,&H00FFFFFF,&H00101010,&H80000000,0,0,0,0,100,100,0,0,1,2,1,2,40,40,${margin+size*2},1\nStyle: Vietnamese,Arial,${size},&H0066DFFF,&H0066DFFF,&H00101010,&H80000000,0,0,0,0,100,100,0,0,1,2,1,2,40,40,${margin},1\n[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n${[...events(en,'English'),...events(vi,'Vietnamese')].join('\n')}\n`;
}

// Higher-quality delivery encoding, not a claim of enhanced native AI detail.
export function videoEncoding(quality:Blueprint['quality']):string[]{
 let preset='fast';
 let crf='18';
 if(quality==='high'){preset='medium';crf='16';}
 if(quality==='draft'){crf='22';}
 return ['-c:v','libx264','-preset',preset,'-crf',crf];
}
