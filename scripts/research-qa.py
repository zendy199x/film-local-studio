#!/usr/bin/env python3
"""Offline diagnostic metrics. Neither optical flow nor global embeddings prove identity or physics."""
import argparse,json,os
os.environ['HF_HUB_OFFLINE']='1';os.environ['TRANSFORMERS_OFFLINE']='1'
p=argparse.ArgumentParser();p.add_argument('mode',choices=['motion','dino','lipsync']);p.add_argument('--video');p.add_argument('--model');p.add_argument('--targets',nargs='+');p.add_argument('--refs',nargs='+');p.add_argument('--output',required=True);a=p.parse_args()
if a.mode=='motion':
 import cv2,numpy as np
 cap=cv2.VideoCapture(a.video);fps=cap.get(cv2.CAP_PROP_FPS);prev=None;rows=[];i=0;step=max(1,round(fps/12));
 if not cap.isOpened() or fps<=0: raise RuntimeError('Cannot read video')
 while True:
  ok,f=cap.read()
  if not ok: break
  if i%step==0:
   g=cv2.cvtColor(cv2.resize(f,(320,180)),cv2.COLOR_BGR2GRAY)
   if prev is not None:
    flow=cv2.calcOpticalFlowFarneback(prev,g,None,.5,3,15,3,5,1.2,0);mag=np.linalg.norm(flow,axis=2);v=np.median(flow.reshape(-1,2),axis=0);residual=np.linalg.norm(flow-v,axis=2);rows.append({'at':i/fps,'medianPx':float(np.median(mag)),'p95Px':float(np.percentile(mag,95)),'residualMedianPx':float(np.median(residual)),'residualP95Px':float(np.percentile(residual,95)),'frameDelta':float(np.mean(np.abs(g.astype(np.int16)-prev.astype(np.int16)))),'cameraProxy':v.tolist()})
   prev=g
  i+=1
 cap.release()
 if not rows: raise RuntimeError('Insufficient frames')
 residual=np.array([r['residualP95Px'] for r in rows]);baseline=float(np.median(residual));spikes=[r['at'] for r in rows if r['residualP95Px']>max(32,baseline*5)];severe=[r['at'] for r in rows if r['residualP95Px']>max(48,baseline*7)];blockingSpikes=severe or (spikes if len(spikes)>=2 else [])
 result={'method':'Farneback sampled at approximately 12 fps, 320x180, with camera-proxy residual','framesDecoded':i,'samples':rows,'baselineResidualP95Px':baseline,'motionSpikes':spikes,'severeMotionSpikes':severe,'blockingSpikes':blockingSpikes,'pass':not bool(blockingSpikes),'status':'pass' if not blockingSpikes else 'review','limits':'Conservative severe-motion gate; intentional cuts or very fast localized action can still need human review. No proof of anatomy or physical validity.'}
elif a.mode=='lipsync':
 import cv2,numpy as np,subprocess,shutil
 if not a.video: raise RuntimeError('Video required for lip-sync QA')
 ffmpeg=os.environ.get('STUDIO_FFMPEG_BIN') or shutil.which('ffmpeg') or '/opt/homebrew/bin/ffmpeg'
 cap=cv2.VideoCapture(a.video);fps=float(cap.get(cv2.CAP_PROP_FPS));opened=[]
 cascade=cv2.CascadeClassifier(cv2.data.haarcascades+'haarcascade_frontalface_default.xml')
 box=None;index=0
 if not cap.isOpened() or fps<=0: raise RuntimeError('Cannot read video')
 while True:
  ok,frame=cap.read()
  if not ok: break
  gray=cv2.cvtColor(frame,cv2.COLOR_BGR2GRAY)
  if box is None or index%max(1,round(fps))==0:
   faces=cascade.detectMultiScale(gray,1.1,5,minSize=(70,70))
   if len(faces): box=max(faces,key=lambda value:value[2]*value[3])
  if box is None:
   opened.append(np.nan)
  else:
   x,y,w,h=box
   mouth=gray[y+int(h*.62):y+h,x+int(w*.25):x+int(w*.75)]
   if mouth.size:
    threshold=float(np.median(mouth))-40
    opened.append(float((mouth<threshold).mean()))
   else: opened.append(np.nan)
  index+=1
 cap.release()
 audio=subprocess.run([ffmpeg,'-v','error','-i',a.video,'-vn','-ac','1','-ar','16000','-f','s16le','-'],capture_output=True,check=True).stdout
 pcm=np.frombuffer(audio,np.int16).astype(np.float32)/32768
 count=len(opened)
 samples=max(1,round(16000/fps))
 rms=np.array([float(np.sqrt(np.mean(pcm[i*samples:(i+1)*samples]**2)+1e-12)) for i in range(count)])
 values=np.asarray(opened,dtype=np.float64)
 finite=np.isfinite(values)
 if count<48 or finite.sum()<24:
  result={'method':'OpenCV mouth opening to audio RMS envelope correlation; 3-frame smoothing, +/-6 frame lag','pass':None,'blocking':False,'score':None,'lagFrames':None,'speechFrames':int(np.count_nonzero(rms>max(.02,float(np.percentile(rms,55))))),'limits':'No usable face or speech envelope; advisory only.'}
 else:
  values[~finite]=np.nanmean(values)
  kernel=np.ones(3,dtype=np.float64)/3
  mouth=np.convolve(values,kernel,'same')
  envelope=np.convolve(rms,kernel,'same')
  speech=envelope>max(.02,float(np.percentile(rms,55)))
  quiet=~speech&np.isfinite(values)
  best=(-9,-1.0)
  for lag in range(-6,7):
   lo=max(0,-lag);hi=min(count,count-lag)
   indices=np.arange(lo,hi);mask=speech[indices]
   if np.count_nonzero(mask)<24: continue
   x=mouth[indices[mask]+lag];y=envelope[indices[mask]]
   if x.std()>1e-6 and y.std()>1e-6:
    score=float(np.corrcoef(x,y)[0,1])
    if np.isfinite(score) and score>best[1]: best=(lag,score)
  score=best[1] if best[0]!=-9 else None
  minimum=float(os.environ.get('STUDIO_LIPSYNC_MIN_CORRELATION','.20'))
  opening=float(values[speech].mean()/max(float(values[quiet].mean()) if quiet.any() else 1e-6,1e-6))
  result={'method':'OpenCV mouth opening to audio RMS envelope correlation; 3-frame smoothing, +/-6 frame lag','pass':score is not None and score>=.25,'blocking':score is not None and score<minimum,'score':score,'lagFrames':best[0] if score is not None else None,'speechFrames':int(np.count_nonzero(speech)),'openingRatio':opening,'minimumBlockingCorrelation':minimum,'limits':'Envelope timing proxy only; it does not prove phoneme accuracy, speaker identity or perceptual sync.'}
else:
 import torch
 from transformers import AutoImageProcessor,AutoModel
 from PIL import Image
 if not a.model or not os.path.isdir(a.model) or not a.targets or not a.refs: raise RuntimeError('Local DINO model and image sets required')
 processor=AutoImageProcessor.from_pretrained(a.model,local_files_only=True,trust_remote_code=False);model=AutoModel.from_pretrained(a.model,local_files_only=True,trust_remote_code=False).eval()
 def emb(paths):
  with torch.inference_mode():
   x=processor(images=[Image.open(f).convert('RGB') for f in paths],return_tensors='pt');y=model(**x).last_hidden_state[:,0];return torch.nn.functional.normalize(y,dim=-1)
 scores=(emb(a.targets)@emb(a.refs).T).tolist();result={'method':'DINO global CLS cosine','targets':a.targets,'references':a.refs,'scores':scores,'status':'diagnostic','limits':'Global embeddings conflate pose, composition and identity; not a face or costume identity gate.'}
with open(a.output+'.tmp','w') as f:json.dump(result,f,indent=2,allow_nan=False)
os.replace(a.output+'.tmp',a.output)
