import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {CONFIG,createWorld} from './server.mjs';
import {storage} from './stable.mjs';
import {receiver} from './public/wire.js';

const midnight=Date.parse('2026-12-21T00:00:00+07:00');
function setup(t,{learn=true}={}){
  t.mock.timers.enable({apis:['Date'],now:midnight-12000});
  const dir=mkdtempSync(join(tmpdir(),'fd-lineage-')),path=join(dir,'heroes.sqlite');
  let world,seq=0,db=storage(path);
  t.after(()=>{db.close();rmSync(dir,{recursive:true,force:true})});
  const accounts=[
    ['private_teacher',0,'Master'],['private_first',0,'First'],['private_next',0,'Next'],
    ['private_teacher',1,'Alt'],['private_outsider',0,'Outsider']
  ];
  const sql=new DatabaseSync(path);
  try{
    for(const login of new Set(accounts.map(a=>a[0])))sql.prepare('INSERT INTO users(login) VALUES(?)').run(login);
  }finally{sql.close()}
  for(const [login,slot,name] of accounts)assert.ok(db.create(login,{slot,name,gender:'หญิง'}));
  const saved=i=>db.load(accounts[i][0],accounts[i][1]);
  const owner=saved(0);
  assert.equal(db.saveRewards([owner],owner.id,Date.now()),true);
  assert.equal(saved(0).info.book.lunarScroll,true);

  const players=accounts.map(()=>({}));
  const [a,b,c,alt,outsider]=players;
  function connect(){
    world=createWorld(db.save,()=>.9,db.savePair,db.exchange,db);
    players.forEach((p,i)=>{
      const hero=saved(i);
      Object.assign(p,world.join(hero.name,hero,'town'));
    });
  }
  function restart(){
    db.close();db=storage(path);connect();
  }
  connect();
  const read=p=>world.state(p.token,Date.now());
  const lineage=p=>read(p).lineage;
  const lunar=p=>read(p).skills.known.find(s=>s.key==='lunar');
  function send(p,command){
    const packet={seq:++seq,...command};
    assert.ok(world.input(p.token,packet,Date.now()));
    return packet;
  }
  function tick(ms=CONFIG.tickMs){
    t.mock.timers.tick(ms);
    world.tick(Date.now());
  }
  const group=()=>read(a).social.party?.id??null;
  function invite(p){
    tick(1000);
    send(a,{social:{type:'meetInvite',peer:p.id,group:group()}});
    send(p,{social:{type:'join',key:read(p).social.invite.key}});
  }
  const act=(p,action,options)=>send(p,{skill:{type:'lineage',action,...options}});
  const offer=(p,from=a,party=group())=>act(from,'offer',{peer:p.id,group:party});
  function reconnect(i){
    const p=players[i],hero=saved(i);
    assert.ok(world.leave(p.token));
    Object.assign(p,world.join(hero.name,hero,'town'));
  }
  function request(p){
    offer(p);
    const incoming=lineage(p).incoming;
    assert.ok(incoming?.id);
    assert.equal(lineage(a).outgoing.id,incoming.id);
    return incoming.id;
  }
  function stream(p){
    const client=receiver();
    return (inspect)=>{
      const params=new URLSearchParams({frame:String(client.ack)});
      const packet=world.state(p.token,Date.now(),undefined,undefined,params);
      assert.doesNotMatch(JSON.stringify(packet),/private_|"login"/);
      inspect?.(packet);
      return client.read(packet);
    };
  }
  if(learn)act(a,'learn');
  return {a,b,c,alt,outsider,read,lineage,lunar,send,tick,group,invite,act,offer,request,saved,restart,reconnect,stream};
}

test('the protected scroll survives restart and grants its original exactly one lunar skill',t=>{
  const {a,b,lineage,lunar,act,read,saved,restart}=setup(t,{learn:false});
  assert.equal(lineage(a).scroll,true);
  assert.equal(lineage(b).claimed,true);
  assert.ok(!lineage(b).scroll);
  act(b,'learn',{peer:a.id,scroll:true});
  assert.equal(lunar(b),undefined);
  restart();
  assert.equal(lineage(a).scroll,true);
  act(a,'learn');
  assert.equal(lineage(a).role,'original');
  assert.ok(!lineage(a).scroll);
  assert.equal(lunar(a).amount,40);
  assert.equal(read(a).skills.bar.filter(k=>k==='lunar').length,1);
  act(a,'learn');
  assert.equal(lunar(a).xp,0);
  assert.ok(!saved(0).info.book.lunarScroll);
  restart();
  assert.equal(lineage(a).role,'original');
  assert.equal(lunar(a).amount,40);
  assert.equal(lunar(b),undefined);
});

test('only eligible town party members on another account are candidates and offers stay private',t=>{
  const {a,b,c,alt,outsider,invite,offer,request,act,lineage,read,tick,stream,lunar}=setup(t);
  invite(b);invite(c);invite(alt);
  const first=stream(b),other=stream(c);
  assert.equal(first().lineage.claimed,true);
  assert.equal(other().lineage.claimed,true);
  assert.deepEqual(lineage(a).candidates,[{id:b.id,name:'First'},{id:c.id,name:'Next'}]);
  for(const peer of [a,alt,outsider]){
    offer(peer);assert.ok(!lineage(a).outgoing);tick(1000);
  }
  offer(b,a,'old-group');assert.ok(!lineage(b).incoming);tick(1000);
  const id=request(b);
  assert.equal(first().lineage.incoming.name,'Master');
  assert.equal(lineage(a).outgoing.name,'First');
  assert.ok(!JSON.stringify(other()).includes(id));
  for(const p of [a,b,c,alt,outsider])assert.doesNotMatch(JSON.stringify(read(p)),/private_|"login"/);
  act(c,'accept',{id});
  act(a,'accept',{id});
  act(b,'accept',{id:'wrong'});
  tick(1000);offer(c);
  assert.equal(lineage(b).incoming.id,id);
  assert.ok(!lineage(c).incoming);
  assert.ok(!lineage(a).used);
  assert.equal(lunar(c),undefined);
  act(b,'accept',{id});
  const learned=first();
  assert.ok(!learned.lineage.incoming);
  assert.equal(learned.lineage.role,'heir');
  assert.equal(learned.lineage.master,'Master');
  assert.equal(learned.skills.known.find(s=>s.key==='lunar').amount,28);
});

test('declined and canceled offers cannot be accepted later and do not cost the day',t=>{
  const {a,b,invite,request,act,lineage,tick,lunar}=setup(t);
  invite(b);
  const decline=request(b);
  act(b,'decline',{id:decline});
  assert.ok(!lineage(a).outgoing&&!lineage(b).incoming);
  tick(1000);
  const cancel=request(b);
  assert.notEqual(cancel,decline);
  act(b,'accept',{id:decline});
  assert.equal(lineage(b).incoming.id,cancel);
  act(a,'cancel',{id:cancel});
  act(b,'accept',{id:cancel});
  assert.ok(!lineage(a).outgoing&&!lineage(b).incoming);
  assert.ok(!lineage(a).used);
  assert.equal(lunar(b),undefined);
  tick(1000);
  act(b,'accept',{id:request(b)});
  assert.equal(lineage(a).used,true);
});

test('the offer expires at 30 seconds without sending a timer update every frame',t=>{
  const {a,b,invite,request,act,lineage,tick,lunar,stream}=setup(t);
  invite(b);
  const id=request(b);
  const sync=stream(b);
  for(const ms of [10000,10000,9950]){
    tick(ms);
    assert.equal(lineage(a).outgoing.id,id);
    assert.equal(sync().lineage.incoming.id,id);
  }
  // The HUD rounds up to whole seconds. Expiration still uses the exact clock.
  tick(49);
  const frame=sync(packet=>assert.ok(!Object.hasOwn(packet.set,'lineage')));
  assert.equal(frame.lineage.incoming.remainingMs,1000);
  tick(1);
  act(b,'accept',{id});
  assert.ok(!lineage(a).outgoing&&!sync().lineage.incoming);
  assert.ok(!lineage(a).used);
  assert.equal(lunar(b),undefined);
});

test('rejoining the same party never restores an old teaching offer',t=>{
  const {a,b,invite,request,act,lineage,tick,lunar,send,group,reconnect}=setup(t);
  invite(b);
  const party=group(),id=request(b);
  send(b,{social:{type:'leave'}});
  invite(b);
  assert.equal(group(),party);
  act(b,'accept',{id});
  assert.equal(lunar(b),undefined);
  assert.ok(!lineage(a).used);
  tick(1000);
  const next=request(b);
  send(b,{travel:'field'});
  send(b,{travel:'town'});
  act(b,'accept',{id:next});
  assert.equal(lunar(b),undefined);
  assert.ok(!lineage(a).used);
  tick(1000);
  const pending=request(b);
  reconnect(1);invite(b);
  act(b,'accept',{id:pending});
  assert.equal(lunar(b),undefined);
  assert.ok(!lineage(a).used);
});

test('teaching includes exactly 250 units, and acceptance rechecks positions',t=>{
  const {a,b,invite,request,act,offer,lineage,tick,lunar,send,read}=setup(t);
  invite(b);
  // Town spawns start 52 units apart. Travel west 198 more units.
  for(let i=0;i<29;i++){send(b,{x:-1});tick()}
  send(b,{x:-1/3});tick();send(b,{});
  const x=p=>read(p).players.find(q=>q.id===p.id).x;
  assert.equal(x(a)-x(b),250);
  const id=request(b);
  send(b,{x:-1});tick();send(b,{});
  act(b,'accept',{id,x:x(a),y:616});
  assert.equal(lunar(b),undefined);
  assert.ok(!lineage(a).used);
  assert.ok(!lineage(a).candidates?.length);
  tick(1000);offer(b);
  assert.ok(!lineage(b).incoming);
});

test('daily limit survives a restart, resets at Thai midnight, and heirs cannot teach',t=>{
  const {a,b,c,invite,request,offer,act,lineage,tick,lunar,send,saved,restart}=setup(t);
  invite(b);invite(c);
  const id=request(b),packet=act(b,'accept',{id});
  send(b,packet);
  act(b,'accept',{id});
  assert.equal(lunar(b).xp,0);
  assert.equal(lineage(a).used,true);
  tick(1000);offer(c);
  assert.ok(!lineage(c).incoming);
  restart();invite(b);invite(c);
  assert.equal(lineage(b).role,'heir');
  assert.equal(lineage(b).master,'Master');
  assert.equal(lunar(b).amount,28);
  assert.equal(lineage(a).used,true);
  offer(c,b);
  assert.ok(!lineage(c).incoming);
  tick(midnight-Date.now()-1);
  assert.equal(lineage(a).used,true);
  tick(1);
  assert.ok(!lineage(a).used);
  offer(c,b);
  assert.ok(!lineage(c).incoming);
  act(b,'accept',{id});
  offer(b);
  assert.ok(!lineage(a).used&&!lineage(b).incoming);
  assert.equal(lunar(b).xp,0);
  tick(1000);
  act(c,'accept',{id:request(c)});
  assert.equal(lineage(a).used,true);
  assert.equal(lineage(c).role,'heir');
  assert.equal(saved(2).info.book.known.lunar.xp,0);
  assert.equal(lunar(a).amount,40);
});

test('a lesson counts on the day it is accepted, and its inherited cast persists separately',t=>{
  const {a,b,c,invite,request,offer,act,lineage,tick,lunar,send,restart,read}=setup(t);
  invite(b);invite(c);
  const id=request(b);
  tick(midnight-Date.now());
  act(b,'accept',{id,role:'original',master:'SomeoneElse'});
  assert.equal(lineage(a).used,true);
  assert.equal(lineage(b).master,'Master');
  tick(1000);offer(c);
  assert.ok(!lineage(c).incoming);
  send(b,{travel:'field'});
  send(b,{skill:{type:'cast',slot:0,key:'lunar',role:'original'}});
  assert.equal(read(b).monster.hp,32);
  restart();
  assert.equal(lunar(b).xp,1);
  assert.equal(lunar(b).wait,8);
  assert.equal(lunar(b).role,'heir');
  assert.equal(lunar(a).xp,0);
  assert.equal(lunar(a).wait,0);
  assert.equal(lunar(a).role,'original');
});
