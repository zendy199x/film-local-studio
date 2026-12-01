"""Original 2D storyboard fixture; not AI generation. Optional: Pillow, numpy, ffmpeg, espeak."""
from PIL import Image, ImageDraw, ImageFilter
import numpy as np, math, subprocess, pathlib, wave
P=pathlib.Path(__file__).resolve().parents[1]/'fixtures/paper-star';P.mkdir(parents=True,exist_ok=True)
W,H=640,360; SR=48000; rng=np.random.default_rng(74)
Y,X=np.mgrid[0:H,0:W];light=np.exp(-((X-100)**2+(Y-100)**2)/35000);base=np.uint8(np.stack([30+80*light,38+50*light,54+15*light],axis=2))
def star(d,x,y,r,broken=False):
 pts=[(x+math.cos(-math.pi/2+i*math.pi/5)*r*(1 if i%2==0 else .43),y+math.sin(-math.pi/2+i*math.pi/5)*r*(.58 if broken else 1)*(1 if i%2==0 else .43)) for i in range(10)]
 d.polygon(pts,fill='#dfb35f' if broken else '#ffdd86',outline='#ffedb0',width=2);d.line((x-r*.42,y,x+r*.42,y-3),fill='#a17949',width=2)
def person(d,x,y,s,old=False,smile=False):
 def b(a,b,c,e):return tuple(int(v) for v in (x+a*s,y+b*s,x+c*s,y+e*s))
 skin='#d2a07a' if old else '#c98d68';coat='#775541' if old else '#bb956d';hair='#c9c5b8' if old else '#25222c'
 d.rounded_rectangle(b(-48,32,48,142),radius=int(20*s),fill=coat,outline='#372e32',width=2);d.ellipse(b(-38,-42,38,43),fill=skin,outline='#69443f',width=2);d.pieslice(b(-43,-49,43,30),180,360,fill=hair)
 if not old:
  for k in range(6):d.ellipse(b(-43+k*12,-48+4*(k%2),-24+k*12,-19),fill=hair)
  d.rounded_rectangle(b(-29,34,30,53),radius=7,fill='#327e83');d.polygon([(x+7*s,y+48*s),(x+24*s,y+49*s),(x+17*s,y+101*s),(x+3*s,y+89*s)],fill='#327e83')
 else:d.arc(b(-29,8,29,39),0,180,fill='#d7c9af',width=5)
 for k in [-15,15]:d.ellipse(b(k-4,-4,k+4,4),fill='#24212b');d.ellipse(b(k-2,-3,k,-1),fill='#eee0d1')
 if smile:d.arc(b(-12,13,12,29),0,180,fill='#673b39',width=2)
 else:d.line(b(-9,21,9,20),fill='#673b39',width=2)
def frame(i,t):
 im=Image.fromarray(base.copy());d=ImageDraw.Draw(im)
 d.rectangle((370,22,605,205),fill='#273c57',outline='#715a4b',width=8)
 for x in [447,526]:d.line((x,25,x,202),fill='#635551',width=5)
 d.line((374,111,601,111),fill='#635551',width=5)
 for j in range(22):
  x=380+(j*53)%216;y=31+(j*37+t*34)%167;d.line((x,y,x-6,y+14),fill='#68849a',width=1)
 for yy in [148,202]:
  d.rectangle((30,yy,210,yy+7),fill='#815a42')
  for j in range(3):star(d,60+j*56,yy-16,12+j*2)
 d.rectangle((0,272,640,360),fill='#3b2d2b');d.rectangle((0,264,640,279),fill='#82573d');d.line((109,79,109,244),fill='#b28864',width=6);d.polygon([(65,84),(153,84),(139,42),(80,42)],fill='#d2a063');d.ellipse((75,78,143,90),fill='#ffe4a1')
 if i==0:person(d,235+20*t,133,1);star(d,240+20*t,228,22,True)
 elif i in (1,3):
  d.rectangle((0,140,640,360),fill='#795139');d.line((0,186,640,186),fill='#a07850',width=3);d.line((0,296,640,296),fill='#a07850',width=3);d.rounded_rectangle((100,175,270,215),radius=18,fill='#c98d68');d.rectangle((0,167,140,228),fill='#bb956d')
  if i==3:d.rounded_rectangle((365,190,560,230),radius=18,fill='#d2a07a');d.rectangle((520,184,640,239),fill='#775541')
  star(d,320,225,67,i==1 or t<1.45)
 elif i==2:
  person(d,205,171,1.7);person(d,465,155,1.55,True,True)
  if .25<t<1.45:d.ellipse((455,183,475,190+5*abs(math.sin(t*21))),fill='#673b39')
 else:
  person(d,325,130,1.7,False,True);star(d,319,270,40);g=Image.new('RGBA',(W,H));ImageDraw.Draw(g).ellipse((259,212,379,330),fill=(255,207,99,100));im=Image.alpha_composite(im.convert('RGBA'),g.filter(ImageFilter.GaussianBlur(24))).convert('RGB')
 z=1.02+.035*(t/3 if i!=4 else 1-t/3);cw,ch=int(W/z),int(H/z);im=im.crop(((W-cw)//2,(H-ch)//2,(W+cw)//2,(H+ch)//2)).resize((W,H),Image.Resampling.BICUBIC);d=ImageDraw.Draw(im);d.rectangle((0,0,W,16),fill='#0c0e14');d.rectangle((0,H-17,W,H),fill='#0c0e14');d.text((10,3),'ANIMATIC / MOCK - A PAPER STAR',fill='#c1b7a4');return im

def wav(path,a):
 with wave.open(str(path),'wb') as f:f.setnchannels(1);f.setsampwidth(2);f.setframerate(SR);f.writeframes(np.int16(np.clip(a,-.98,.98)*32767).tobytes())
for i in range(5):
 t=np.arange(3*SR)/SR;bed=np.convolve(rng.normal(0,1,len(t)),np.ones(30)/30,mode='same')*.035+.006*np.sin(2*np.pi*95*t)
 for at,f in ([(.6,330),(1.5,115)] if i==0 else [(.8,230)] if i==1 else [(1.3,280),(1.65,390)] if i==3 else [(1.2,660)] if i==4 else []):
  u=np.maximum(t-at,0);bed+=(t>=at)*np.exp(-u*10)*.12*np.sin(2*np.pi*f*u)
 p=P/f's00{i+1}-scene.wav';wav(p,bed)
 cmd=['ffmpeg','-v','error','-y','-f','rawvideo','-pix_fmt','rgb24','-s',f'{W}x{H}','-r','24','-i','-','-i',str(p),'-c:v','libx264','-preset','fast','-crf','19','-pix_fmt','yuv420p','-c:a','aac','-t','3',str(P/f's00{i+1}.mp4')];proc=subprocess.Popen(cmd,stdin=subprocess.PIPE)
 for n in range(72):proc.stdin.write(frame(i,n/24).tobytes())
 proc.stdin.close();assert proc.wait()==0;p.unlink()
T=np.arange(15*SR)/SR;a=np.zeros_like(T)
for i,f in enumerate([261.63,329.63,392,349.23,293.66,392,440,523.25,392,329.63]):
 u=T-i*1.4;v=np.maximum(u,0);a+=(u>=0)*(1-np.exp(-v*14))*np.exp(-v*1.4)*(.10*np.sin(2*np.pi*f*v)+.028*np.sin(4*np.pi*f*v))
wav(P/'score.wav',a)
subprocess.run(['espeak','-s','155','-p','35','-w',str(P/'voice.wav'),'We can fix it.'],check=True)

# Keep the blueprint's relative licensed music fixture in sync.
import shutil
score=P.parents[1]/'examples'/'assets'/'score.wav';score.parent.mkdir(parents=True,exist_ok=True);shutil.copyfile(P/'score.wav',score)
