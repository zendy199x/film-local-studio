import {createServer} from 'node:http';
import {once} from 'node:events';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {ollama} from '../src/vision.ts';

const schema={
 type:'object',
 additionalProperties:false,
 required:['ok'],
 properties:{ok:{type:'boolean'}}
} as const;

test('thinking-only Ollama output retries with Instruct without exposing reasoning',async()=>{
 const requests:any[]=[];
 const privateReasoning='PRIVATE_REASONING_MUST_NOT_REACH_LOGS';
 const server=createServer(async (request,response)=>{
  if(request.url==='/api/tags'){
   response.setHeader('content-type','application/json');
   response.end(JSON.stringify({models:[
    {name:'qwen3-vl:4b',size:1},
    {name:'qwen3-vl:4b-instruct',size:1}
   ]}));
   return;
  }
  if(request.url==='/api/chat'){
   let body='';
   for await(const chunk of request){body+=chunk.toString();}
   const payload=JSON.parse(body);
   requests.push(payload);
   response.setHeader('content-type','application/json');
   if(requests.length===1){
    response.end(JSON.stringify({message:{role:'assistant',content:'',thinking:privateReasoning}}));
   }else{
    response.end(JSON.stringify({message:{role:'assistant',content:'{"ok":true}'}}));
   }
   return;
  }
  response.statusCode=404;
  response.end();
 });
 server.listen(0,'127.0.0.1');
 await once(server,'listening');
 const address=server.address();
 assert.ok(address&&typeof address==='object');
 const previousUrl=process.env.STUDIO_OLLAMA_URL;
 const previousVision=process.env.STUDIO_VISION_MODEL;
 const previousWarn=console.warn;
 const warnings:string[]=[];
 process.env.STUDIO_OLLAMA_URL=`http://127.0.0.1:${address.port}`;
 process.env.STUDIO_VISION_MODEL='qwen3-vl:4b-instruct';
 console.warn=(...values:unknown[])=>warnings.push(values.map(String).join(' '));
 try{
  const result=await ollama(
   'Return a schema-valid result.',
   [],
   'qwen3-vl:4b',
   schema as unknown as Record<string,unknown>,
   false,
   {numCtx:1024,numPredict:32}
  );
  assert.deepEqual(result,{ok:true});
  assert.equal(requests.length,2);
  assert.equal(requests[0].model,'qwen3-vl:4b');
  assert.equal(requests[0].think,false);
  assert.equal(requests[1].model,'qwen3-vl:4b-instruct');
  assert.match(requests[1].messages[0].content,/Do not emit reasoning/);
  assert.doesNotMatch(warnings.join('\n'),new RegExp(privateReasoning));
 }finally{
  console.warn=previousWarn;
  if(previousUrl===undefined){delete process.env.STUDIO_OLLAMA_URL;}
  else{process.env.STUDIO_OLLAMA_URL=previousUrl;}
  if(previousVision===undefined){delete process.env.STUDIO_VISION_MODEL;}
  else{process.env.STUDIO_VISION_MODEL=previousVision;}
  await new Promise<void>((resolve,reject)=>server.close(error=>error?reject(error):resolve()));
 }
});
