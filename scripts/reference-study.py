#!/usr/bin/env python3
"""Offline reference metrics; no model inference, no uploads, no copyrighted frames exported."""
import argparse, hashlib, json, pathlib, subprocess, re, statistics

def run(args):
    p=subprocess.run(args, capture_output=True,text=True,check=True);return p.stdout,p.stderr

def analyze(p):
    raw,_=run(['ffprobe','-v','error','-show_streams','-show_format','-of','json',str(p)])
    m=json.loads(raw); v=next(s for s in m['streams'] if s['codec_type']=='video'); a=next((s for s in m['streams'] if s['codec_type']=='audio'),None); duration=float(v.get('duration',m['format']['duration']))
    _,log=run(['ffmpeg','-hide_banner','-nostdin','-xerror','-i',str(p),'-an','-vf',"scale=320:-2,select='gt(scene,0.32)',showinfo",'-f','null','-'])
    cuts=[float(x) for x in re.findall(r'pts_time:([\d.]+)',log) if 0<float(x)<duration]; spans=[b-a for a,b in zip([0]+cuts,cuts+[duration])]
    return {'file':p.name,'duration':round(duration,3),'width':v['width'],'height':v['height'],'fps':v['avg_frame_rate'],'audio':bool(a),'suspectedCuts':cuts,'medianSegmentSeconds':round(statistics.median(spans),3),'segments':len(spans)}

def main():
    parser=argparse.ArgumentParser();parser.add_argument('videos',nargs='+',type=pathlib.Path);parser.add_argument('--output',required=True,type=pathlib.Path);args=parser.parse_args();seen=set();rows=[]
    for p in args.videos:
        digest=hashlib.sha256(p.read_bytes()).hexdigest()
        if digest in seen:continue
        seen.add(digest);rows.append(analyze(p))
    args.output.write_text(json.dumps({'method':'FFmpeg scene score > 0.32; suspected cuts, not exact editorial boundaries. Audio presence only; no semantic audio analysis.','references':rows},indent=2),encoding='utf-8')
if __name__=='__main__':main()
