#!/usr/bin/env python3
"""Adapter for installed upstream CLIs; run offline after downloading weights separately."""
import argparse,os,subprocess,sys,tempfile
from pathlib import Path
p=argparse.ArgumentParser();p.add_argument('engine',choices=['mmaudio','seedvr2']);p.add_argument('--input',required=True);p.add_argument('--output',required=True);p.add_argument('--seconds',required=True);p.add_argument('--prompt',required=True);a=p.parse_args()
root=Path(os.environ['STUDIO_'+a.engine.upper()+'_ROOT']).expanduser().resolve();python=os.environ.get('STUDIO_'+a.engine.upper()+'_PYTHON',sys.executable);src=str(Path(a.input).resolve());out=str(Path(a.output).resolve());env=dict(os.environ,HF_HUB_OFFLINE='1',TRANSFORMERS_OFFLINE='1');
if a.engine=='mmaudio':
 with tempfile.TemporaryDirectory(prefix='firm-mmaudio-') as d:
  subprocess.run([python,str(root/'demo.py'),'--video',src,'--duration',a.seconds,'--prompt',a.prompt,'--output',d,'--full_precision','--skip_video_composite'],cwd=root,env=env,check=True)
  f=Path(d)/(Path(src).stem+'.flac')
  if not f.is_file():raise RuntimeError('MMAudio output missing')
  subprocess.run(['ffmpeg','-nostdin','-n','-i',str(f),'-c:a','pcm_s16le',out],check=True)
else:
 subprocess.run([python,str(root/'inference_cli.py'),src,'--output',out,'--output_format','mp4','--video_backend','ffmpeg','--resolution',os.environ.get('STUDIO_SEEDVR2_RESOLUTION','1080'),'--batch_size','5','--dit_model',os.environ['STUDIO_SEEDVR2_DIT_MODEL'],'--model_dir',os.environ['STUDIO_SEEDVR2_MODEL_DIR']],cwd=root,env=env,check=True)
if not Path(out).is_file():raise RuntimeError('Expected output missing')
