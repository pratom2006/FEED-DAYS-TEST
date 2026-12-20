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

test('a late arrival keeps compact motion in an older world slot alongside a 4.18 observer',()=>{
  const world=createWorld(),a=world.join('a'),b=world.join('b'),c=world.join('c');
  let now=Date.now(),indices;
  const compact=receiver(moves=>{indices=moves.filter((_,i)=>i%2===0)}),legacy=receiver();
  function poll(who,client){
    const params=new URLSearchParams('frame='+client.ack+'&dropDelta=1'+(client===compact?'&motionDelta=1':''));
    const packet=world.state(who.token,now,null,null,params);
    if(client===compact)assert.equal(typeof packet.move,'string');
    else assert.ok(Array.isArray(packet.move));
    return client.read(JSON.parse(JSON.stringify(packet))).players;
  }
  function compare(){
    const current=poll(b,compact),old=poll(c,legacy);
    assert.deepEqual(current,old);
    const full=world.state(b.token,now);
    for(const p of current){
      const raw=full.players.find(other=>other.id===p.id);
      assert.equal(p.x,Math.round(raw.x*8)/8);
      assert.equal(p.y,Math.round(raw.y*8)/8);
    }
  }
  world.input(a.token,{seq:1,travel:'town'},now);
  compare();
  world.input(a.token,{seq:2,travel:'field'},now+=100);
  compare();
  for(let i=0;i<80;i++){
    for(const who of [a,b,c])world.input(who.token,{seq:3+i,x:Math.cos(i/5),y:Math.sin(i/5)},now);
    now+=50;world.tick(now);
    compare();
    assert.deepEqual(indices,[2,0,1]);
  }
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

test('100 heroes enter the meadow in reverse order and both wire formats show identical crowds',()=>{
  const world=createWorld(()=>{},()=>.9),players=Array.from({length:100},(_,i)=>world.join('A'+i));
  const compact=receiver(),legacy=receiver();
  let now=Date.now(),bytes=0,reference=0;
  function poll(slot,client){
    const params=new URLSearchParams('frame='+client.ack+'&dropDelta=1'+(client===compact?'&motionDelta=1':''));
    const packet=world.state(players[slot].token,now,null,null,params);
    if(client===compact){
      assert.equal(typeof packet.move,'string');
      bytes+=Buffer.byteLength(JSON.stringify(packet.move));
    }else reference+=Buffer.byteLength(JSON.stringify(packet.move));
    return client.read(JSON.parse(JSON.stringify(packet))).players;
  }
  // Each group of five receives different roster indices than in the world map.
  for(let i=99;i>=0;i--){
    world.input(players[i].token,{seq:1,travel:'meadow'},now);
    if(i%5===0)assert.deepEqual(poll(99,compact),poll(98,legacy));
  }
  for(let i=1;i<=60;i++){
    for(const [j,hero] of players.entries()){
      world.input(hero.token,{seq:i+1,x:Math.cos(i/6+j),y:Math.sin(i/6+j)},now);
    }
    now+=50;world.tick(now);
    const view=poll(99,compact);
    assert.equal(view.length,100);
    assert.deepEqual(view,poll(98,legacy));
  }
  assert.ok(bytes<reference/2);
});
