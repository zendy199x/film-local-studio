#!/usr/bin/env python3
"""Offline diagnostic metrics. Neither optical flow nor global embeddings prove identity or physics."""
import argparse,json,os
os.environ['HF_HUB_OFFLINE']='1';os.environ['TRANSFORMERS_OFFLINE']='1'
p=argparse.ArgumentParser();p.add_argument('mode',choices=['motion','dino']);p.add_argument('--video');p.add_argument('--model');p.add_argument('--targets',nargs='+');p.add_argument('--refs',nargs='+');p.add_argument('--output',required=True);a=p.parse_args()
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
