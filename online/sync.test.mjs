import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createServer,createWorld} from './server.mjs';
import {receiver} from './public/wire.js';
import {actorViews} from './actors.mjs';

test('sync validates token and recovers a lost reply without repeating a stat purchase',async t=>{
  let world,db;
  const server=createServer(':memory:',(w,d)=>{world=w;db=d});
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>server.close());
  await db.auth({login:'tester',password:'test-only'},true);
  db.create('tester',{name:'Tester',slot:0,gender:'ชาย'});
  const hero=db.load('tester',0);
  hero.info.points=2;db.save(hero);
  const {token}=world.join(hero.name,hero);
  const client=receiver();
  const post=(body)=>fetch('http://127.0.0.1:'+server.address().port+'/api/sync?frame='+client.ack,
    {method:'POST',body:JSON.stringify(body)});
  assert.equal((await post({seq:0,token:'bad'})).status,401);
  const read=async cmd=>client.read(await (await post({token,...cmd})).json());
  const initial=await read({seq:1});
  assert.equal(initial.progress.points,2);
  const cmd={seq:2,spend:'STR'};
  await (await post({token,...cmd})).text();
  const repaired=await read(cmd);
  assert.equal(repaired.progress.points,1);
  assert.equal(repaired.progress.stats.STR,1);
  assert.equal(db.load('tester',0).info.stats.STR,1);
  assert.equal(db.load('tester',0).info.points,1);
  assert.equal((await read({seq:3,travel:'town'})).world.map,'town');
});

test('cached movement expires between ticks and never mutates a previous full response',()=>{
  const q={id:'a',name:'A',info:{level:1},bag:{},map:'field',x:2,y:3,dx:1,dy:0,vx:1,vy:0,swingUntil:100};
  const views=actorViews(new Map([['a',q]]));
  const full=views('field',90,false);
  const actor=views('field',90,true)[0];
  const first=actor.packed;
  assert.equal(views('field',99,true)[0],actor);
  assert.equal(views('field',100,true)[0].packed,first-16);
  q.x=5;q.active={name:'wolf'};q.bag.equipped={weapon:{weapon:'staff'}};
  const changed=views('field',101,true)[0];
  assert.equal(changed.weapon,'staff');
  assert.equal(changed.pet,'wolf');
  assert.equal(full[0].x,2);
  assert.equal(full[0].attacking,true);
  assert.ok(!('packed' in full[0]));
});

test('equal-size player replacement and map changes clear old roster entries',()=>{
  const w=createWorld(),a=w.join('a'),b=w.join('b'),c=receiver();
  const read=()=>c.read(w.state(a.token,Date.now(),null,null,new URLSearchParams('frame='+c.ack)));
  assert.equal(read().roster.length,2);
  w.leave(b.token);
  const d=w.join('d');
  assert.deepEqual(read().roster.map(x=>x.id),[a.id,d.id]);
  w.input(d.token,{seq:1,travel:'town'});
  assert.deepEqual(read().roster.map(x=>x.id),[a.id]);
});

test('lost kill frame and duplicate attack do not repeat EXP or Gold',()=>{
  const w=createWorld(()=>{},()=>1),a=w.join('A'),c=receiver();
  const now=Date.now();
  const packet=time=>w.state(a.token,time,null,null,new URLSearchParams('frame='+c.ack));
  c.read(packet(now));
  w.input(a.token,{seq:1,x:1},now);
  for(let i=1;i<=8;i++)w.tick(now+50*i);
  for(let seq=2;seq<=7;seq++)w.input(a.token,{seq,attack:true},now+seq*700);
  assert.equal(packet(now+5000).set.monster.hp,0);
  w.input(a.token,{seq:7,attack:true},now+6000);
  const repaired=packet(now+6000);
  assert.equal(repaired.base,0);
  const s=c.read(repaired);
  assert.equal(s.progress.gold,5);
  assert.equal(s.progress.xp,25);
});
