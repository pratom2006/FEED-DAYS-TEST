import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {CONFIG,createWorld,createServer} from './server.mjs';
import {receiver} from './public/wire.js';

const step=CONFIG.speed*CONFIG.tickMs/1000;
const right={x:1,y:0};
const destination={id:7,map:'field',x:800,y:310};
function setup(){
  const world=createWorld(),{token}=world.join('A'),start=Date.now();
  const state=ms=>world.state(token,start+ms);
  const me=ms=>state(ms).players[0];
  const input=(ms,seq,cmd)=>world.input(token,{seq,...cmd},start+ms);
  const pulse=(ms,seq,n,cmd={})=>world.walk(token,{seq,pulse:n,...cmd},start+ms);
  const tick=ms=>world.tick(start+ms);
  return {world,token,start,state,me,input,pulse,tick};
}

test('two delayed movement renewals keep walking through a 680 ms sync gap, then expire',()=>{
  const {me,input,pulse,tick}=setup();
  const x=me(0).x;
  input(0,0,right);
  for(let ms=50;ms<=1050;ms+=50){
    if(ms===300||ms===600)assert.equal(pulse(ms,0,ms/300,right),true);
    tick(ms);
    assert.equal(me(ms).x,x+step*ms/50);
  }
  tick(1100);
  assert.equal(me(1100).x,x+step*21);
  assert.equal(me(1100).moving,false);
});

test('stale, repeated, future and malformed pulses never extend an expired walk',()=>{
  const {world,token,start,me,input,pulse,tick}=setup();
  const x=me(0).x;
  assert.equal(world.walk('invalid',{seq:0,pulse:1,...right},start),false);
  input(0,0,{});
  pulse(100,0,1,right);
  tick(150);
  assert.equal(me(150).moving,false);
  input(200,1,right);
  pulse(500,1,1,right);
  pulse(550,1,1,{x:-1,y:0});
  pulse(600,1,3,{x:-1,y:0});
  pulse(650,2,2,{x:-1,y:0});
  pulse(700,0,0);
  pulse(750,1,2,{x:NaN,y:1});
  pulse(800,1,2,{x:1,y:'1'});
  tick(950);
  assert.equal(me(950).x,x+step);
  // The next tick hasn't zeroed the velocity yet. Arrival itself must check age.
  pulse(951,1,2,right);
  tick(1000);
  assert.equal(me(1000).moving,false);
  assert.equal(me(1000).x,x+step);
  world.leave(token);
  assert.equal(pulse(1050,1,2,right),false);
});

test('a live walk cannot be extended by a renewal over 750 ms after the original sync',()=>{
  const {me,input,pulse,tick}=setup();
  input(0,0,right);
  pulse(400,0,1,right);
  pulse(751,0,2,right);
  tick(850);
  assert.equal(me(850).moving,true);
  tick(900);
  assert.equal(me(900).moving,false);
});

test('turns are normalized and ordered without moving until a tick or consuming game actions',()=>{
  const {me,state,input,pulse,tick}=setup();
  const before=me(0);
  input(0,1,right);
  pulse(200,1,1,{x:-1,y:1,travel:'town',pet:state(200).team[0].id,
    inventory:{type:'auto',version:0,enabled:true},attack:true});
  pulse(250,1,1,{x:-1,y:1});
  pulse(500,1,2,{x:1,y:-1});
  pulse(510,1,1,{x:-1,y:0});
  pulse(520,1,2,{x:0,y:1});
  assert.equal(me(520).x,before.x);
  assert.equal(state(520).world.map,'field');
  assert.equal(me(520).pet,null);
  assert.equal(state(520).bag.auto,false);
  tick(550);
  const after=me(550);
  assert.ok(Math.abs(Math.hypot(after.x-before.x,after.y-before.y)-step)<1e-8);
  assert.deepEqual([after.dx,after.dy],[.707,-.707]);
  input(560,2,{travel:'town'});
  pulse(580,1,2,right);
  tick(600);
  assert.equal(state(600).world.map,'town');
  assert.equal(me(600).moving,false);
});

test('a stop beats pending walking even when it overtakes sync, without discarding its action',()=>{
  const {me,state,input,pulse,tick}=setup();
  input(0,0,right);
  tick(50);
  const x=me(50).x;
  pulse(70,1,0);
  pulse(80,0,1,right);
  tick(100);
  assert.equal(me(100).x,x);
  const cmd={...right,inventory:{type:'auto',enabled:true,version:0}};
  input(120,1,cmd);
  pulse(130,1,1,right);
  input(140,1,cmd);
  tick(150);
  assert.equal(me(150).x,x);
  assert.equal(state(150).bag.auto,true);
  assert.equal(state(150).bagVersion,1);
  input(180,2,right);
  pulse(190,1,0);
  tick(200);
  assert.equal(me(200).x,x+step);
  pulse(220,2,0);
  pulse(230,2,2,right);
  tick(250);
  assert.equal(me(250).moving,false);
  assert.equal(me(250).x,x+step);
});

test('only the current route ID renews a tap walk and neither a stopped nor a completed path restarts',()=>{
  const {state,me,input,pulse,tick}=setup();
  input(0,1,{destination});
  pulse(300,1,1,{route:6});
  pulse(400,1,2,right);
  tick(500);
  assert.equal(state(500).walking,null);
  input(550,2,{destination:{...destination,id:8}});
  pulse(850,2,1,{route:8});
  tick(1050);
  assert.equal(state(1050).walking,8);
  pulse(1100,2,0);
  pulse(1150,2,2,{route:8});
  tick(1200);
  assert.equal(state(1200).walking,null);
  const end=me(1200).x+3;
  input(1250,3,{destination:{...destination,x:end,id:9}});
  tick(1300);
  pulse(1350,3,1,right);
  tick(1400);
  assert.equal(me(1400).x,end);
  assert.equal(me(1400).moving,false);
});

test('movement renewal does not refresh pet combat when its owner first reaches range after 450 ms',()=>{
  const {state,me,input,pulse,tick}=setup();
  const pet=state(0).team[0].id;
  input(0,0,{x:.8,pet});
  for(let ms=50;ms<=500;ms+=50){
    if(ms===300)pulse(ms,0,1,{x:.8,y:0});
    tick(ms);
  }
  const hero=me(500),monster=state(500).monster;
  assert.ok(hero.moving&&Math.hypot(monster.x-hero.x,monster.y-hero.y)<=95);
  assert.equal(monster.hp,CONFIG.monsterHP);
  input(520,1,{});
  tick(550);
  assert.ok(state(550).monster.hp<monster.hp);
});

test('status effects still block or slow turns sent while sync is pending',()=>{
  for(const status of ['root','stun','slow']){
    const {world,start,me,state,input,pulse,tick}=setup();
    const friend=world.join('B');
    input(0,0,{social:{type:'meetInvite',peer:friend.id,group:null}});
    const key=world.state(friend.token,start).social.invite.key;
    world.input(friend.token,{seq:0,social:{type:'join',key}},start);
    const group=state(0).social.party.id;
    input(0,1,{skill:{type:'practice',group,enabled:true}});
    input(0,2,{...right,skill:{type:'drill',group,status}});
    assert.ok(state(0).progress.ailments[status]);
    const before=me(0);
    pulse(300,2,1,{x:0,y:1});
    tick(500);
    assert.equal(me(500).x,before.x);
    assert.equal(me(500).y,before.y+(status==='slow'?step/2:0));
  }
});

test('walk HTTP endpoint requires the session and origin, returns only an acknowledgement and leaves sync frames intact',async t=>{
  const origin='https://test.example';
  let token;
  const server=createServer(':memory:',world=>{token=world.join('A').token},{origin});
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>server[Symbol.asyncDispose]());
  const post=(route,body,headers={})=>fetch('http://127.0.0.1:'+server.address().port+'/api/'+route,{
    method:'POST',headers:{origin,'content-type':'application/json',...headers},body:JSON.stringify(body)
  });
  const stop={token,seq:1,pulse:0};
  assert.equal((await post('walk',{...stop,token:'wrong'})).status,401);
  assert.equal((await post('walk',stop,{origin:'https://other.example'})).status,403);
  assert.equal((await post('walk',stop,{'content-type':'text/plain'})).status,415);
  const wire=receiver();
  const first=await (await post('sync?frame=0',{token,seq:0,...right})).json();
  assert.equal(wire.read(first).players[0].moving,true);
  const response=await post('walk',stop);
  assert.equal(response.status,200);
  assert.deepEqual(await response.json(),{ok:true});
  const next=await (await post('sync?frame='+first.frame,{token,seq:1,...right})).json();
  assert.equal(next.base,first.frame);
  assert.equal(next.frame,first.frame+1);
  assert.equal(wire.read(next).players[0].moving,false);
  await post('leave',{token});
  assert.equal((await post('walk',stop)).status,401);
});

test('interrupted tap can be confirmed by a newer sync, never by a late pulse or after cancellation',()=>{
  const {state,input,pulse,tick}=setup();
  input(0,1,{destination});
  tick(50);tick(500);
  assert.equal(state(500).walking,null);
  pulse(600,1,2,{route:destination.id});
  assert.equal(state(600).walking,null);
  input(680,2,{destination});
  assert.equal(state(680).walking,destination.id);
  pulse(700,2,0);
  input(720,3,{destination});
  assert.equal(state(720).walking,null);
});
