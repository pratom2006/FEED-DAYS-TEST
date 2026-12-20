import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {randomUUID} from 'node:crypto';
import {createServer} from './server.mjs';
import {receiver} from './public/wire.js';

test('sync timing is opt-in, numeric only, and keeps the same acknowledged stream',async t=>{
  const access={invite:randomUUID(),origin:'https://game.example.test'};
  const server=createServer(':memory:',undefined,access);
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>server[Symbol.asyncDispose]());
  const root='http://127.0.0.1:'+server.address().port;
  async function request(path,body,status=200,timed=false){
    const headers={origin:access.origin,'content-type':'application/json'};
    const res=await fetch(root+path,{method:body===undefined?'GET':'POST',headers,body:JSON.stringify(body)});
    assert.equal(res.status,status,path);
    const timing=res.headers.get('server-timing');
    if(timed)assert.match(timing,/^app;dur=\d+\.\d{2}$/);
    else assert.equal(timing,null,path);
    return res.json();
  }
  await request('/health?timing=1');
  await request('/api/sync?timing=1',[],400);
  await request('/api/sync?timing=1',{token:'missing',seq:0},401);
  const {session}=await request('/api/register?timing=1',{
    login:'walker',password:'test-only',invite:access.invite
  });
  await request('/api/create?timing=1',{session,name:'Walker',slot:0,gender:'หญิง'});
  const {token,id}=await request('/api/enter?timing=1',{session,slot:0});
  const client=receiver();
  let seq=0;
  for(const flag of ['&timing=1','','&timing=0','&timing=true','&timing=1']){
    const path='/api/sync?frame='+client.ack+'&motionDelta=1&herdDelta=1&dropDelta=1'+flag;
    const packet=await request(path,{token,seq:++seq,x:1},200,flag==='&timing=1');
    assert.equal(packet.base,client.ack);
    assert.ok(!Object.hasOwn(packet,'timing'));
    assert.equal(client.read(packet).self,id);
  }
  await request('/api/walk?timing=1',{token,seq,pulse:1,x:1});
  await request('/api/input?timing=1',{token,seq:++seq});
  await request('/api/leave?timing=1',{token});
  await request('/api/sync?timing=1',{token,seq:++seq},401);
});

test('a timed sync serializes one response and a failed one emits no timing',async t=>{
  let token,calls=0;
  const server=createServer(':memory:',world=>{
    token=world.join('Walker').token;
    world.state=()=>({toJSON(){
      if(++calls>1)throw Error('Invalid state');
      return {ok:true};
    }});
  });
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>server[Symbol.asyncDispose]());
  const sync=seq=>fetch('http://127.0.0.1:'+server.address().port+'/api/sync?timing=1',{
    method:'POST',body:JSON.stringify({token,seq})
  });
  const first=await sync(1);
  assert.equal(calls,1);
  assert.match(first.headers.get('server-timing'),/^app;dur=\d+\.\d{2}$/);
  assert.deepEqual(await first.json(),{ok:true});
  const failed=await sync(2);
  assert.equal(failed.status,400);
  assert.equal(failed.headers.get('server-timing'),null);
  assert.deepEqual(await failed.json(),{error:'invalid request'});
});
