"""Browser regression: draft restore from simulated workspace in fresh page, async UI feedback.
Requires Python Playwright + Chromium. HTTP provider responses are simulated.
"""
import asyncio, os, json
from pathlib import Path
from playwright.async_api import async_playwright
ROOT=Path(__file__).resolve().parents[1]
HTML=(ROOT/'src/dashboard.html').read_text()
BLUEPRINT=json.loads((ROOT/'examples/studio-demo.json').read_text())
BLUEPRINT.update(width=2160,height=3840,fps=120,quality='high',subtitles='both',mediaRoute='phosphene',upscaleMethod='lanczos',takeCount=3)
async def main():
    async with async_playwright() as p:
        disk=None
        async def open_page():
            browser=await p.chromium.launch(executable_path=os.environ.get('CHROMIUM_BIN','/usr/bin/chromium'),args=['--no-sandbox']);ctx=browser;page=await browser.new_page(viewport={'width':1440,'height':1000})
            errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
            mock="""<script>
            const store={};Object.defineProperty(window,'localStorage',{value:{getItem:k=>store[k]??null,setItem:(k,v)=>{store[k]=v;}}});window.testDisk=DISK_PLACEHOLDER;
            window.testState={blocked:false,unknown:false,invalid:false,clipboard:true};
            Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>{await new Promise(r=>setTimeout(r,350));if(!testState.clipboard)throw Error('denied');window.copied=text;}}});
            window.fetch=async(url,opts)=>{const path=url.split('?')[0],s=testState;const data=opts?.body?JSON.parse(opts.body):{};
              if(path==='/api/draft'){if(opts?.method==='POST'){testDisk=data.draft;return new Response(JSON.stringify({savedAt:testDisk.savedAt}),{status:200});}return new Response(JSON.stringify({draft:testDisk}),{status:200});}
              if(['/api/validate-blueprint','/api/preflight','/api/director-kit','/api/generate'].includes(path))await new Promise(r=>setTimeout(r,550));
              if(path==='/api/validate-blueprint'&&s.invalid)return new Response(JSON.stringify({error:'Blueprint: s002.dialogue.style invalid'}),{status:400});
              const preview={title:'Test film',seconds:60,shots:[{}],characters:[{}],locations:[{}],output:{width:2160,height:3840,fps:120,quality:'high'}};
              const requirements=[{name:'Hailuo H3',state:s.blocked?'missing':s.unknown?'unknown':'ready'}];
              const dataOut={'/api/capabilities':{provider:'hybrid',execution:{provider:'hybrid',comfy:false},interpolation:'repeat',mockUI:false},'/api/live-status':{connected:true,version:'5.0.99',edition:'free'},'/api/ollama-status':{ready:true},'/api/comfy-status':{ready:false},'/api/jobs':[],'/api/projects':[],'/api/validate-blueprint':preview,'/api/director-kit':{instructions:'Master instructions',example:{}},'/api/preflight':{checkedAt:new Date().toISOString(),requirements},'/api/generate':{submitted:false,blocked:true,checkedAt:new Date().toISOString(),requirements}}[path]||{};
              return new Response(JSON.stringify(dataOut),{status:200,headers:{'content-type':'application/json'}});
            };</script>"""
            mock=mock.replace('DISK_PLACEHOLDER',json.dumps(disk));await page.set_content(HTML.replace('<script>',mock+'<script>',1));await page.wait_for_function("!document.getElementById('executionProfile').disabled")
            return ctx,page,errors
        ctx,page,errors=await open_page()
        async def action(id,kind,title):
            b=page.locator('#'+id);await b.click();assert await b.is_disabled(),id;assert await b.get_attribute('aria-busy')=='true',id;assert await b.locator('.connection-spinner').count()==1,id
            await page.wait_for_function(f"document.getElementById('{id}').getAttribute('aria-busy')==='false'")
            assert await page.locator('#copyToast').get_attribute('data-kind')==kind,(id,await page.locator('#copyToastTitle').inner_text());assert title in await page.locator('#copyToastTitle').inner_text()
        await page.locator('#idea').fill('A story worth keeping')
        await page.locator('#visualStyle').fill('')
        await page.locator('#filmTitle').fill('A saved title')
        await page.locator('#duration').fill('75')
        await page.locator('#executionProfile').select_option('phosphene')
        await page.locator('[data-nav="blueprint"]').click()
        await page.locator('#blueprint').set_input_files({'name':'movie.json','mimeType':'application/json','buffer':json.dumps(BLUEPRINT).encode()})
        await page.wait_for_function("document.getElementById('copyToastTitle').textContent.includes('Đã import JSON')")
        await page.locator('#useJsonSettings').click()
        await page.wait_for_function("document.getElementById('copyToastTitle').textContent.includes('Đã áp dụng')")
        await action('validateBlueprint','success','Kiểm tra kịch bản thành công')
        await page.evaluate('testState.invalid=true');await action('validateBlueprint','error','Không hoàn tất thao tác');await page.evaluate('testState.invalid=false')
        await action('check','success','Kiểm tra model thành công')
        await page.evaluate('testState.blocked=true');await action('check','warning','chưa sẵn sàng');await page.evaluate('testState.blocked=false;testState.unknown=true');await action('refreshModels','warning','cần xác minh')
        await action('kit','success','Đã sao chép Master Prompt');await page.evaluate('testState.clipboard=false');await action('kit','warning','Chưa sao chép');assert await page.locator('#masterPromptFallback').is_visible()
        await page.locator('#blueprint').set_input_files({'name':'bad.json','mimeType':'application/json','buffer':b'{ broken'});await page.wait_for_function("document.getElementById('copyToastTitle').textContent.includes('Không import được')");assert json.loads(await page.locator('#paste').input_value())==BLUEPRINT
        await page.evaluate('testState.blocked=true');await action('import','warning','Chưa thể Generate');await page.evaluate('testState.blocked=false')
        await page.locator('#matchBrief').check();await page.locator('#autoRefreshModels').uncheck()
        await page.locator('[data-nav="review"]').click();await page.locator('#revComment').fill('Keep this note');await page.locator('#revPatch').fill('{"draft":true}')
        assert not errors,errors
        await page.wait_for_function("window.testDisk?.fields?.revPatch === '{\"draft\":true}'");disk=await page.evaluate('testDisk');await ctx.close()
        print('PASS: per-action spinner, success/error/warning, clipboard fallback and JSON import')
        ctx,page,errors=await open_page()
        assert await page.locator('#idea').input_value()=='A story worth keeping'
        assert await page.locator('#visualStyle').input_value()==''
        assert await page.locator('#filmTitle').input_value()=='A saved title'
        assert await page.locator('#duration').input_value()=='75'
        assert await page.locator('#executionProfile').input_value()=='phosphene'
        assert await page.locator('#size').input_value()=='2160x3840'
        assert await page.locator('#fps').input_value()=='120'
        assert await page.locator('#mediaRoute').input_value()=='phosphene'
        assert await page.locator('#upscaleMethod').input_value()=='lanczos'
        assert json.loads(await page.locator('#paste').input_value())==BLUEPRINT
        assert await page.locator('#matchBrief').is_checked()
        assert not await page.locator('#autoRefreshModels').is_checked()
        assert await page.locator('#revComment').input_value()=='Keep this note'
        assert await page.locator('#revPatch').input_value()=='{"draft":true}'
        assert await page.locator('#requirements').inner_text()==''
        print('PASS: restore from simulated disk in new browser, including blank style, provider, output, imported JSON, review notes, no stale readiness')
        await page.locator('#resetPreset').click();assert await page.locator('#visualStyle').input_value();assert await page.locator('#idea').input_value()=='A story worth keeping';assert await page.locator('#size').input_value()=='2160x3840'
        page.once('dialog',lambda d:d.dismiss());await page.locator('#resetDraft').click();assert await page.locator('#idea').input_value()=='A story worth keeping'
        page.once('dialog',lambda d:d.accept());await page.locator('#resetDraft').click();assert await page.locator('#idea').input_value()=='';assert await page.locator('#paste').input_value()=='';assert await page.locator('#size').input_value()=='2560x1440';assert await page.locator('#executionProfile').input_value()=='hybrid'
        await page.wait_for_function("window.testDisk?.fields?.idea === ''");disk=await page.evaluate('testDisk');await ctx.close();ctx,page,errors=await open_page();await page.wait_for_function("!document.getElementById('executionProfile').disabled");assert await page.locator('#idea').input_value()=='';assert await page.locator('#paste').input_value()=='';assert await page.locator('#fps').input_value()=='30'
        assert not errors,errors
        await ctx.close();print('PASS: preset reset preserves story/settings, full reset confirmation, defaults restored in fresh browser')
if __name__=='__main__': asyncio.run(main())
