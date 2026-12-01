import { existsSync, copyFileSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { startupConfig, checkDependencies, readiness } from '../src/startup.mjs';
process.chdir(fileURLToPath(new URL('../',import.meta.url)));
try {
  const target=readFileSync('.nvmrc','utf8').trim();
  if(process.version!=='v'+target)throw new Error(`Use nvm use ${target} (current ${process.version})`);
  if(!existsSync('.env'))copyFileSync('.env.example','.env');
  process.loadEnvFile('.env');
  const config=startupConfig();checkDependencies();
  const {startStudioServer}=await import('../src/server.ts');
  const {Phosphene}=await import('../src/phosphene.ts');
  const server=startStudioServer();
  try{
    await once(server,'listening');
  }catch(error){
    if(error?.code==='EADDRINUSE'){
      throw new Error(`Studio đã chạy ở http://127.0.0.1:${config.port}. Không mở tiến trình thứ hai; dùng tab hiện tại hoặc dừng tiến trình cũ trước khi start lại.`);
    }
    throw error;
  }
  const url=`http://127.0.0.1:${config.port}`;
  console.log(`\nStudio ${url} · ${config.provider} · AI thật mặc định.\n`);
  let browserUrl=url;
  if(config.webUrl){
    const response=await fetch(url+'/api/bridge-config',{signal:AbortSignal.timeout(5000)});
    if(!response.ok)throw new Error('Cannot create hosted Studio pairing link');
    const pairing=await response.json();
    browserUrl=pairing.launchUrl;
    console.log(`Hosted Studio ${config.webUrl} · pairing token stays in the URL fragment and this browser, never on the host.`);
  }
  if(process.platform==='darwin'&&config.openBrowser){
    const child=spawn('/usr/bin/open',[browserUrl],{stdio:'ignore'});
    child.on('error',console.warn);
    child.unref();
  }
  // Stop the HTTP listener. Avoid stopping the terminal during a render; a signal may also interrupt a worker.
  let stopping=false;
  const stop=()=>{
    if(stopping)return;
    stopping=true;
    console.log('Stopping Studio HTTP server. Phosphene/Ollama remain open; reconcile any active job before restarting.');
    server.close();
  };
  process.once('SIGINT',stop);process.once('SIGTERM',stop);
  const checks=await readiness(config,()=>Phosphene.discover());
  if(Object.values(checks).some(x=>x.state!=='ready'))console.warn('Studio is open, but some services/models are not ready. Follow the above messages and run Model Preflight before rendering. No mock fallback.');
  else console.log('Services responding. Paste ChatGPT Blueprint and run Model Preflight to verify the specific media packs.');
} catch(e){console.error('[Studio start] '+String(e));process.exitCode=1;}
