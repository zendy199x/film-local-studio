import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {createServer} from 'node:net';
import {mkdtempSync,readFileSync,rmSync,statSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as sleep} from 'node:timers/promises';

const hostedOrigin='https://studio.example.com';

async function serverPort(){
 const probe=createServer();
 probe.listen(0,'127.0.0.1');
 await once(probe,'listening');
 const address=probe.address();
 assert.ok(address&&typeof address!=='string');
 await new Promise(resolve=>probe.close(resolve));
 return address.port;
}

async function waitForServer(base){
 for(let attempt=0;attempt<60;attempt++){
  try{
   if((await fetch(base+'/api/capabilities')).ok)return;
  }catch{}
  await sleep(100);
 }
 throw new Error('Remote bridge server did not start');
}

test('hosted dashboard bridge requires a token and supports local-network CORS',async()=>{
 const work=mkdtempSync(join(tmpdir(),'studio-remote-bridge-'));
 const port=await serverPort();
 const base=`http://127.0.0.1:${port}`;
 const webUrl='https://studio.example.com/film-studio';
 const child=spawn(process.execPath,['src/main.ts','dashboard'],{
  env:{
   ...process.env,
   STUDIO_PORT:String(port),
   STUDIO_WORKSPACE:work,
   STUDIO_ALLOW_MOCK_UI:'1',
   STUDIO_PROVIDER:'hybrid',
   STUDIO_WEB_URL:webUrl,
   PHOSPHENE_URL:'http://127.0.0.1:1'
  },
  stdio:'ignore'
 });
 const closed=once(child,'close');
 try{
  await waitForServer(base);
  const pairingResponse=await fetch(base+'/api/bridge-config');
  assert.equal(pairingResponse.status,200);
  const pairing=await pairingResponse.json();
  assert.equal(pairing.baseUrl,base);
  assert.match(pairing.token,/^[A-Za-z0-9_-]{43,}$/);
  assert.equal(new URL(pairing.launchUrl).origin,hostedOrigin);
  const fragment=new URL(pairing.launchUrl).hash.slice('#studio_pair='.length);
  const decoded=JSON.parse(Buffer.from(fragment,'base64url').toString('utf8'));
  assert.deepEqual(decoded,{version:1,baseUrl:base,token:pairing.token});
  const tokenFile=join(work,'.studio-remote-token');
  assert.equal(readFileSync(tokenFile,'utf8').trim(),pairing.token);
  assert.equal(statSync(tokenFile).mode&0o777,0o600);

  const preflight=await fetch(base+'/api/capabilities?studio_token='+encodeURIComponent(pairing.token),{
   method:'OPTIONS',
   headers:{
    origin:hostedOrigin,
    'access-control-request-method':'GET',
    'access-control-request-headers':'x-studio-token',
    'access-control-request-private-network':'true'
   }
  });
  assert.equal(preflight.status,204);
  assert.equal(preflight.headers.get('access-control-allow-origin'),hostedOrigin);
  assert.equal(preflight.headers.get('access-control-allow-private-network'),'true');
  assert.match(preflight.headers.get('access-control-allow-headers')??'',/X-Studio-Token/);

  const unauthenticated=await fetch(base+'/api/capabilities',{headers:{origin:hostedOrigin}});
  assert.equal(unauthenticated.status,403);
  assert.equal(unauthenticated.headers.get('access-control-allow-origin'),null);
  const invalid=await fetch(base+'/api/capabilities',{headers:{origin:hostedOrigin,'x-studio-token':'invalid-token'}});
  assert.equal(invalid.status,403);

  const authenticated=await fetch(base+'/api/capabilities',{headers:{origin:hostedOrigin,'x-studio-token':pairing.token}});
  assert.equal(authenticated.status,200);
  assert.equal(authenticated.headers.get('access-control-allow-origin'),hostedOrigin);
  assert.match(authenticated.headers.get('cross-origin-resource-policy')??'',/cross-origin/);

  const queryToken=await fetch(base+'/api/capabilities?studio_token='+encodeURIComponent(pairing.token),{headers:{origin:hostedOrigin}});
  assert.equal(queryToken.status,200);
  const protectedPairing=await fetch(base+'/api/bridge-config',{headers:{origin:hostedOrigin,'x-studio-token':pairing.token}});
  assert.equal(protectedPairing.status,403);

  const post=await fetch(base+'/api/chatgpt-prompt',{
   method:'POST',
   headers:{origin:hostedOrigin,'content-type':'application/json','x-studio-token':pairing.token},
   body:JSON.stringify({idea:'A hosted local production',settings:{fps:30},allowYue2:true})
  });
  assert.equal(post.status,200);
  assert.match((await post.json()).prompt,/A hosted local production/);

  const insecureOrigin=await fetch(base+'/api/capabilities',{headers:{origin:'http://studio.example.com','x-studio-token':pairing.token}});
  assert.equal(insecureOrigin.status,403);
 }finally{
  child.kill();
  await closed;
  rmSync(work,{recursive:true,force:true});
 }
});

test('Vercel build is static and contains hosted bridge controls',()=>{
 const dashboard=readFileSync(new URL('../src/dashboard.html',import.meta.url),'utf8');
 const vercel=JSON.parse(readFileSync(new URL('../vercel.json',import.meta.url),'utf8'));
 const pkg=JSON.parse(readFileSync(new URL('../package.json',import.meta.url),'utf8'));
 assert.match(dashboard,/id="bridgePanel"/);
 assert.match(dashboard,/studio_pair/);
 assert.match(dashboard,/x-studio-token/);
 assert.match(dashboard,/studio_token/);
 assert.equal(vercel.outputDirectory,'dist');
 assert.equal(vercel.buildCommand,'pnpm run build:web');
 assert.equal(pkg.scripts['build:web'],'node scripts/build-web.mjs');
 const security=(vercel.headers[0].headers||[]).find(header=>header.key==='Content-Security-Policy')?.value;
 assert.match(security,/http:\/\/127\.0\.0\.1:\*/);
 const permissions=(vercel.headers[0].headers||[]).find(header=>header.key==='Permissions-Policy')?.value;
 assert.match(permissions,/local-network-access/);
});
