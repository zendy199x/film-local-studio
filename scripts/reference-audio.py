#!/usr/bin/env python3
"""Offline measurement of mixed reference audio, not music separation or transcription."""
import argparse, concurrent.futures, hashlib, json, pathlib, re, subprocess
p=argparse.ArgumentParser(); p.add_argument('files',nargs='+'); p.add_argument('--output',required=True); a=p.parse_args()
seen=set(); files=[]
for f in a.files:
    h=hashlib.sha256(pathlib.Path(f).read_bytes()).hexdigest()
    if h not in seen: seen.add(h); files.append(f)
def analyze(f):
    r=subprocess.run(['ffmpeg','-hide_banner','-nostdin','-i',f,'-vn','-af','ebur128=peak=true,silencedetect=n=-45dB:d=0.5','-f','null','-'],capture_output=True,text=True,check=True)
    s=r.stderr; tail=s[s.rfind('Summary:'):]
    def val(pattern):
        m=re.search(pattern,tail); return float(m.group(1)) if m else None
    return {'file':pathlib.Path(f).name,'integratedLUFS':val(r'I:\s*(-?[\d.]+) LUFS'),'rangeLU':val(r'LRA:\s*(-?[\d.]+) LU'),'truePeakDbTP':val(r'Peak:\s*(-?[\d.]+) dBFS'),'detectedQuietSeconds':round(sum(map(float,re.findall(r'silence_duration: ([\d.]+)',s))),3)}
with concurrent.futures.ThreadPoolExecutor(max_workers=3) as pool: rows=list(pool.map(analyze,files))
pathlib.Path(a.output).write_text(json.dumps({'method':'mixed audio EBU R128; no music isolation, beat or semantic analysis','references':rows},indent=2)+'\n')
