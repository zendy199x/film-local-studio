import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { Phosphene, ApiError, findDirectImageResult } from '../src/phosphene.ts';
test('loopback discovery, form encoding, polling, licence refusal', async () => {
    let body = '';
    const server = createServer(async (req, res) => { res.setHeader('content-type', 'application/json'); if (req.url === '/agents/info') {
        res.end(JSON.stringify({ app: 'phosphene', version: 'test' }));
        return;
    } if (req.url === '/status') {
        res.end(JSON.stringify({ current: null, queue: [], history: [{ id: 'j-1', status: 'done', output_path: '/tmp/clip.mp4' }] }));
        return;
    } if (req.url === '/queue/add') {
        for await (const part of req)
            body += part;
        res.end(JSON.stringify({ ok: true, id: 'j-1' }));
        return;
    } res.statusCode = 451; res.end(JSON.stringify({ ok: false, error: 'licence required' })); });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const old = process.env.PHOSPHENE_URL;
    process.env.PHOSPHENE_URL = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    try {
        const p = await Phosphene.discover();
        assert.equal(p.info.version, 'test');
        const r = await p.form('/queue/add', { prompt: 'one + two', engine: 'h3', h3_length: '5s' });
        assert.equal(r.id, 'j-1');
        assert.equal(new URLSearchParams(body).get('prompt'), 'one + two');
        assert.equal((await p.wait(r.id)).status, 'done');
        await assert.rejects(() => p.form('/restricted', {}), (e: unknown) => e instanceof ApiError && e.status === 451);
    }
    finally {
        if (old === undefined)
            delete process.env.PHOSPHENE_URL;
        else
            process.env.PHOSPHENE_URL = old;
        server.closeAllConnections();
        server.close();
    }
});

test('waitForIdle observes an external Phosphene job and returns when GPU is idle',async()=>{
    let polls=0;
    const reasons:string[]=[];
    const server=createServer((req,res)=>{
        res.setHeader('content-type','application/json');
        if(req.url!=='/status'){res.statusCode=404;res.end('{}');return;}
        polls++;
        const busy=polls<3;
        res.end(JSON.stringify(busy
            ?{running:true,current:{id:'manual-job',status:'running',progress:{pct:polls*20,phase_label:'Denoising'}},queue:[],gpu:{busy:true,holder:'queue',outside_queue:false}}
            :{running:false,current:null,queue:[],history:[],gpu:{busy:false}}));
    });
    server.listen(0,'127.0.0.1');await once(server,'listening');
    try{
        const client=new Phosphene('http://127.0.0.1:'+(server.address() as AddressInfo).port,{app:'phosphene'});
        const status=await client.waitForIdle(snapshot=>reasons.push(snapshot.reason),10);
        assert.equal(status.current,null);
        assert.ok(polls>=3);
        assert.ok(reasons.some(reason=>reason.includes('manual-job')));
    }finally{
        server.closeAllConnections();
        await new Promise<void>(resolve=>server.close(()=>resolve()));
    }
});

test('direct image recovery matches only the exact completed request',()=>{
    const request={
        prompt:'same locked prompt',
        seed:71,
        engine:'flux3_distilled_q8',
        aspect:'1:1',
        refs:['/upload/style.jpg','/upload/identity.jpg'],
        submittedAt:Date.parse('2026-12-04T01:00:00Z')
    };
    const recent={
        png_path:'/library/exact.png',
        prompt:request.prompt,
        seed:request.seed,
        engine:'flux3',
        refs:[...request.refs].reverse(),
        generated_at:request.submittedAt/1000+5
    };
    assert.equal(findDirectImageResult([recent],request)?.png_path,'/library/exact.png');
    assert.equal(findDirectImageResult([{...recent,generated_at:request.submittedAt/1000-10}],request),null);
    assert.equal(findDirectImageResult([{...recent,prompt:'different'}],request),null);
    assert.equal(findDirectImageResult([{...recent,refs:['/upload/style.jpg']}],request),null);
});
