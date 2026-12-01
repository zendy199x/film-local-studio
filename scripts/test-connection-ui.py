"""Optional Chromium UI regression test. Requires Python Playwright and Chromium.
Run: python3 scripts/test-connection-ui.py (set CHROMIUM_BIN if needed).
API responses are simulated; no GPU inference is performed.
"""
import asyncio, os
from pathlib import Path
from playwright.async_api import async_playwright

async def main():
    html = (Path(__file__).resolve().parents[1] / 'src/dashboard.html').read_text()
    async with async_playwright() as p:
        browser = await p.chromium.launch(executable_path=os.environ.get('CHROMIUM_BIN','/usr/bin/chromium'), args=['--no-sandbox'])
        page = await browser.new_page(viewport={'width':1440,'height':1000})
        errors = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        mock = """<script>
        window.testState={ollama:true,comfy:false,phosphene:true,busy:false,network:false};
        window.fetch=async (url,opts)=>{const path=url.split('?')[0],s=window.testState;
          if(['/api/live-status','/api/ollama-status','/api/comfy-status'].includes(path))await new Promise(r=>setTimeout(r,500));
          if(path==='/api/live-status'&&s.network)throw Error('Network failure');
          const data={'/api/capabilities':{provider:'hybrid',execution:{provider:'hybrid',comfy:false},interpolation:'repeat',mockUI:false},'/api/live-status':{connected:s.phosphene,version:'5.0.99',edition:'free',downloading:s.busy},'/api/ollama-status':{ready:s.ollama,message:'Ollama unavailable'},'/api/comfy-status':{ready:s.comfy,enabled:false,message:'ComfyUI online'},'/api/jobs':[],'/api/projects':[]}[path]||{};
          return new Response(JSON.stringify(data),{status:200,headers:{'content-type':'application/json'}});
        };
        </script>"""
        await page.set_content(html.replace('<script>',mock+'<script>',1))
        await page.wait_for_function("document.getElementById('live').textContent.includes('5.0.99') && document.getElementById('ollamaStatus').textContent === 'Sẵn sàng' && document.getElementById('sidebarComfy').textContent.includes('tùy chọn')")
        async def check(kind, title, detail=None, screenshot=None):
            btn=page.locator('#connection')
            await btn.click()
            assert await btn.is_disabled()
            assert await btn.get_attribute('aria-busy')=='true'
            assert await page.locator('#connectionIcon').get_attribute('class')=='connection-spinner'
            if screenshot:
                await page.screenshot(path=screenshot)
            await page.wait_for_function("document.getElementById('connection').getAttribute('aria-busy')==='false'")
            assert await btn.is_enabled()
            assert await page.locator('#copyToast').get_attribute('data-kind')==kind
            assert title in await page.locator('#copyToastTitle').inner_text()
            if detail: assert detail in await page.locator('#copyToastDetail').inner_text()
            assert await page.locator('#connectionResult').get_attribute('data-kind')==kind
        await check('success','Kiểm tra kết nối thành công','không bắt buộc',os.environ.get('STUDIO_LOADING_SCREENSHOT'))
        if os.environ.get('STUDIO_SUCCESS_SCREENSHOT'): await page.screenshot(path=os.environ['STUDIO_SUCCESS_SCREENSHOT'])
        print('PASS: loading spinner, disabled button, success with optional ComfyUI offline')
        await page.evaluate('testState.ollama=false')
        await check('error','chưa thành công','Ollama')
        print('PASS: required Ollama offline')
        await page.evaluate('testState.ollama=true;testState.busy=true')
        await check('success','thành công','đang tải model')
        print('PASS: connected but downloading is not model readiness')
        await page.evaluate('testState.busy=false;testState.network=true')
        await check('error','chưa thành công','Phosphene')
        print('PASS: network failure clears spinner and stale status')
        await page.evaluate('testState.network=false')
        await page.locator('#executionProfile').select_option('hybrid-wan')
        await check('error','chưa thành công','ComfyUI / Wan')
        await page.evaluate('testState.comfy=true')
        await check('success','thành công')
        print('PASS: ComfyUI required in Wan profile, recovery')
        assert not errors,errors
        await browser.close()

if __name__=='__main__': asyncio.run(main())
