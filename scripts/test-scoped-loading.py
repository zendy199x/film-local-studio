from playwright.sync_api import sync_playwright
from pathlib import Path
import json
root=Path(__file__).resolve().parents[1]
rows=[{'name':'Hailuo H3','state':'ready','action':''},{'name':'LTX-2.5','state':'ready','action':''},{'name':'FLUX 3 [klein]','state':'ready','action':''},{'name':'Qwen3-TTS','state':'ready','action':''},{'name':'Model download','state':'waiting','action':'background','progress':45}]
with sync_playwright() as p:
 b=p.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox'])
 page=b.new_page(viewport={'width':1440,'height':1000});errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
 import base64
 data={'/api/capabilities':{'provider':'hybrid','execution':{'provider':'hybrid','comfy':False},'mockUI':False,'interpolation':'repeat'},'/api/draft':{'draft':None},'/api/live-status':{'connected':True,'version':'5.0.99','edition':'free'},'/api/ollama-status':{'ready':True},'/api/comfy-status':{'ready':False},'/api/jobs':[],'/api/projects':[],'/api/preflight':{'requirements':rows,'blocked':False,'unknown':[],'checkedAt':'2026-12-01T09:00:00Z'}}
 page.evaluate("""data=>{window.fetch=async (path,opts={})=>{if(path==='/api/preflight')await new Promise(r=>setTimeout(r,1100));return {ok:true,status:200,json:async()=>data[path]??{}}};let store={};Object.defineProperty(window,'localStorage',{value:{getItem:k=>store[k]??null,setItem:(k,v)=>{store[k]=String(v)},removeItem:k=>delete store[k]}})}""",data)
 html=(root/'src/dashboard.html').read_text()
 for name in ['emblem.png','favicon.png','thumbnail.png']:
  html=html.replace('/brand/'+name+'?v=357','data:image/png;base64,'+base64.b64encode((root/'public'/name).read_bytes()).decode())
 page.set_content(html);page.wait_for_function("!document.getElementById('executionProfile').disabled")
 page.locator('[data-nav="blueprint"]').click();page.locator('#paste').fill((root/'examples/studio-demo.json').read_text());page.locator('#refreshModels').click();page.wait_for_function("document.getElementById('modelCheckScope').getAttribute('aria-busy')==='true'")
 assert page.locator('#modelSkeleton').is_visible();assert page.locator('#renderOverlay').is_visible();page.screenshot(path='/tmp/Firm-Studio-3.5.7-Loading.png');page.wait_for_function("document.getElementById('modelCheckScope').getAttribute('aria-busy')==='false'")
 assert 'Sẵn sàng' in page.locator('#modelRefresh').inner_text();assert 'Tải nền' in page.locator('#requirements').inner_text();assert not page.locator('#modelSkeleton').is_visible()
 page.locator('#copyToastClose').click();page.screenshot(path='/tmp/Firm-Studio-3.5.7-Ready.png');height=page.locator('#modelCheckScope').bounding_box()['height'];header=page.locator('.top').bounding_box();page.evaluate("void refreshModels(true)");page.wait_for_function("document.getElementById('modelCheckScope').getAttribute('aria-busy')==='true'");assert page.locator('#requirements .requirement').count()==len(rows);assert not page.locator('#modelSkeleton').is_visible();assert abs(page.locator('#modelCheckScope').bounding_box()['height']-height)<1;assert page.locator('.top').bounding_box()==header;page.wait_for_function("document.getElementById('modelCheckScope').getAttribute('aria-busy')==='false'")
 assert page.locator('.brand-logo').evaluate('(x)=>x.complete && x.naturalWidth>0');assert not errors,errors
 print('PASS: scoped overlay, initial skeleton, retained rows and height on refresh, optional downloads, brand loaded, no JS errors')
 b.close()
