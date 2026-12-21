import {test} from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {serverConfig} from './access.mjs';
import {createServer} from './server.mjs';

const origin='https://private.example.test';
const invite=randomUUID();
const hosted={NODE_ENV:'production',FD_TEST_INVITE:invite,PUBLIC_ORIGIN:origin};
const postData={login:'traveller',password:'testing-only'};
async function launch(path=':memory:',access=serverConfig(hosted).access){
 const server=createServer(path,undefined,access);
 server.listen(0,'127.0.0.1');
 await once(server,'listening');
 const base='http://127.0.0.1:'+server.address().port;
 const get=route=>fetch(base+route);
 const post=(route,body,headers={})=>fetch(base+'/api/'+route,{
   method:'POST',headers:{'content-type':'application/json',origin,...headers},body:JSON.stringify(body)
 });
 const close=async()=>{
   if(!server.listening)return;
   server.close();
   await once(server,'close');
 };
 return {get,post,close};
}
test('public binding requires a private invite, HTTPS origin, and a database on /data',()=>{
 assert.deepEqual(serverConfig({}),{host:'127.0.0.1',port:3000,path:'feed-days.sqlite'});
 for(const env of [{NODE_ENV:'production'},{RAILWAY_ENVIRONMENT_ID:'test'},{HOST:'0.0.0.0'},
                   {...hosted,FD_TEST_INVITE:'short'}])assert.throws(()=>serverConfig(env),/FD_TEST_INVITE/);
 for(const value of ['','*','http://example.test','https://example.test/game','https://login@example.test']){
   assert.throws(()=>serverConfig({...hosted,PUBLIC_ORIGIN:value}),/PUBLIC_ORIGIN/);
 }
 for(const value of [':memory:','/data/../elsewhere.sqlite','local.sqlite']){
   assert.throws(()=>serverConfig({...hosted,DB_PATH:value}),/DB_PATH/);
 }
 assert.deepEqual(serverConfig({...hosted,PORT:'8083',PUBLIC_ORIGIN:origin+'/'}),{
   host:'0.0.0.0',port:8083,path:'/data/feed-days.sqlite',access:{invite,origin}
 });
});
test('health and the lobby report no secrets and the server only allows public assets',async t=>{
 const {get,close}=await launch();t.after(close);
 const health=await get('/health');
 assert.deepEqual(await health.json(),{ok:true,version:'4.66.0',mode:'test'});
 assert.equal(health.headers.get('cache-control'),'no-store');
 const page=await get('/');
 assert.equal(page.headers.get('x-frame-options'),'DENY');
 assert.equal(page.headers.get('x-content-type-options'),'nosniff');
 const html=await page.text();
 assert.ok(!html.includes(invite));
 const nonce=page.headers.get('content-security-policy').match(/'nonce-([^']+)'/)[1];
 assert.ok(html.includes('<script nonce="'+nonce+'"'));
 assert.equal((await get('/access.mjs')).status,404);
 assert.equal((await get('/feed-days.sqlite')).status,404);
 const dev=await launch(':memory:',null);t.after(dev.close);
 assert.equal((await (await dev.get('/health')).json()).mode,'local');
});
test('private registration checks only the configured origin, JSON and invite. Login needs no invitation',async t=>{
 const {post,close}=await launch();t.after(close);
 const form={...postData,invite};
 const wrong=await post('register',form,{origin:'https://other.example.test'});
 assert.equal(wrong.status,403);
 assert.equal((await wrong.json()).error,'origin');
 assert.equal((await post('register',form,{'content-type':'text/plain'})).status,415);
 for(const key of [undefined,123,randomUUID()]){
   const denied=await post('register',{...postData,invite:key});
   assert.equal(denied.status,403);
   assert.deepEqual(await denied.json(),{error:'invite'});
 }
 const registered=await post('register',form);
 assert.equal(registered.status,200);
 assert.deepEqual(Object.keys(await registered.json()).sort(),['heroes','session']);
 const login=await post('login',postData);
 assert.equal(login.status,200);
});
test('simultaneous signups cannot exceed twelve users after restart. Existing players can log in when full',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'private-fd-'));
 t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const path=join(dir,'game.sqlite');
 const service=await launch(path);t.after(service.close);
 const register=(s,i)=>s.post('register',{...postData,login:'user'+i,invite});
 for(let i=0;i<11;i++)assert.equal((await register(service,i)).status,200);
 await service.close();
 const next=await launch(path);t.after(next.close);
 const pending=await Promise.all([register(next,11),register(next,12)]);
 assert.deepEqual(pending.map(r=>r.status).sort(),[200,503]);
 assert.deepEqual(await pending.find(r=>r.status===503).json(),{error:'capacity'});
 assert.equal((await next.post('login',{...postData,login:'user0'})).status,200);
});
test('private login throttling does not trust forwarded addresses',async t=>{
 const {post,close}=await launch();t.after(close);
 for(let i=0;i<9;i++){
   const r=await post('register',postData,{'x-forwarded-for':'192.0.2.'+i});
   assert.equal(r.status,i===8?429:403);
 }
});
