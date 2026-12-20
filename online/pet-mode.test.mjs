import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createWorld} from './server.mjs';
import {storage} from './stable.mjs';
import {fresh} from './progress.mjs';
import {emptyBag} from './loot.mjs';
import {receiver} from './public/wire.js';
import {createSolo,slotKey} from '../play/solo.js';

const mode=(petId,mode)=>({skill:{type:'petMode',petId,mode}});
function field({hero,save,random=()=>.5}={}){
  const world=createWorld(save,random),owner=world.join('Owner',hero);
  let now=Date.now(),seq=0;
  const read=(p=owner)=>world.state(p.token,now);
  const frame=(p,ack=0)=>world.state(p.token,now,undefined,undefined,new URLSearchParams('frame='+ack));
  const send=(cmd,p=owner)=>world.input(p.token,{seq:++seq,...cmd},now);
  function step(ms,cmd={}){
    now+=ms;send(cmd);world.tick(now);
    return read();
  }
  function approach(){
    for(let i=0;i<22;i++)step(50,{x:1});
    send({});
  }
  const [wolf,fox,horse]=read().team.map(c=>c.id);
  return {world,owner,read,frame,send,step,approach,wolf,fox,horse};
}

test('old pets default to auto and only the active pet can receive a valid mode',()=>{
  let writes=0;
  const {world,read,send,wolf,fox}=field({save:()=>writes++});
  const peer=world.join('Peer'),foreign=read(peer).team[0].id;
  send(mode(wolf,'guard'));
  assert.equal(writes,0);
  send({pet:wolf});
  const initial=read();
  assert.equal(initial.companion.mode,'auto');
  for(const bad of ['attack','GUARD','constructor','__proto__',1,false,null,{},['guard'],undefined])
    send(mode(wolf,bad));
  for(const id of [fox,foreign,null,undefined])send(mode(id,'assist'));
  assert.deepEqual(read().companion,initial.companion);
  assert.equal(writes,1);
  send(mode(wolf,'guard'));
  send({...mode(wolf,'gather'),seq:1}); // delayed input
  assert.equal(read().companion.mode,'guard');
  send({pet:fox});
  send(mode(wolf,'assist')); // stale control after switching pets
  assert.equal(read().companion.mode,'auto');
  send({pet:wolf});
  assert.equal(read().companion.mode,'guard');
  assert.equal(read().bagVersion,initial.bagVersion);
});

test('mode changes are sent only to the owner and a lost update is repaired in the next frame',()=>{
  const {world,owner,frame,send,wolf}=field();
  const peer=world.join('Peer'),client=receiver();
  send({pet:wolf});
  assert.equal(client.read(frame(owner)).companion.mode,'auto');
  const base=frame(peer);
  send(mode(wolf,'assist'));
  const delta=frame(owner,client.ack);
  assert.equal(delta.set.companion.mode,'assist');
  assert.ok(!Object.hasOwn(delta.set,'team'));
  const other=frame(peer,base.frame);
  assert.ok(!Object.hasOwn(other.set,'companion'));
  assert.ok(!JSON.stringify(other).includes(wolf));
  const repair=frame(owner,client.ack);
  assert.equal(repair.base,0);
  assert.equal(client.read(repair).companion.mode,'assist');
});

test('failed mode save preserves the live and recalled pet and a later retry succeeds',()=>{
  let fail=false;
  const {send,read,horse}=field({save:()=>{if(fail)throw Error('disk')}});
  send({pet:horse});
  send(mode(horse,'guard'));
  const before=read();
  assert.equal(before.companion.mode,'guard');
  fail=true;
  send(mode(horse,'gather'));
  assert.deepEqual(read().companion,before.companion);
  fail=false;
  send({pet:null});send({pet:horse});
  assert.equal(read().companion.mode,'guard');
  send(mode(horse,'gather'));
  assert.equal(read().companion.mode,'gather');
});

test('gather suspends combat and skill progress while the original deadline keeps running',()=>{
  const {approach,wolf,send,step}=field();
  approach();send({pet:wolf});
  const cast=step(0,{skill:{type:'petAuto',petId:wolf,enabled:true}});
  assert.deepEqual([cast.monster.hp,cast.companion.wait,cast.companion.xp],[48,8,1]);
  const waiting=step(2000,mode(wolf,'gather'));
  assert.deepEqual([waiting.companion.mode,waiting.companion.enabled,waiting.companion.wait],['gather',true,6]);
  // A delayed toggle from the previous mode cannot overwrite a paused preference.
  const idle=step(6000,{skill:{type:'petAuto',petId:wolf,enabled:false}});
  assert.equal(idle.companion.enabled,true);
  assert.deepEqual(idle.monster,cast.monster);
  assert.deepEqual(idle.team,cast.team);
  assert.deepEqual([idle.companion.wait,idle.companion.xp,idle.fx.length],[0,1,0]);
  const resumed=step(50,mode(wolf,'auto'));
  assert.deepEqual([resumed.monster.hp,resumed.companion.wait,resumed.companion.xp],[36,8,2]);
});

test('gather respects the existing tier filter, player auto pickup and both settings off',()=>{
  for(const [auto,petMin,tiers] of [[false,2,[2]],[false,0,[]],[true,5,[1,2]]]){
    const info=fresh(),bag={...emptyBag(),auto,petMin},rolls=[0,0,0,.95];
    info.stats.STR=50;
    const {approach,send,step,read,wolf}=field({hero:{id:'A',info,bag},random:()=>rolls.shift()});
    approach();send({pet:wolf});send(mode(wolf,'gather'));
    assert.equal(read().companion.mode,'gather');
    // Two one-shot player kills leave a common jelly and a tier-two crystal.
    step(0,{attack:true});
    step(5000);
    step(700,{attack:true});
    const state=step(700);
    assert.deepEqual(state.bag.slots.filter(Boolean).map(i=>i.tier),tiers);
    assert.equal(state.drops.length,2-tiers.length);
    assert.deepEqual([state.bag.auto,state.bag.petMin],[auto,petMin]);
    assert.equal(state.companion.xp,0);
  }
});

test('gather waits for another player’s drop to unlock and stops on recall',()=>{
  const info=fresh();info.stats.STR=50;
  const {world,approach,send,step,read,wolf}=field({
    hero:{id:'A',bag:{...emptyBag(),petMin:1}},random:()=>0
  });
  approach();
  const other=world.join('Hunter',{id:'B',info});
  for(let i=0;i<22;i++){
    send({x:1},other);
    step(50);
  }
  send({attack:true},other);
  send({pet:wolf});send(mode(wolf,'gather'));
  const protectedDrop=step(50).drops[0];
  assert.ok(protectedDrop.locked);
  send({pet:null});
  const open=step(61000);
  assert.equal(open.drops[0].near,true);
  assert.equal(open.bag.slots[0],null);
  const collected=step(50,{pet:wolf});
  assert.equal(collected.companion.mode,'gather');
  assert.equal(collected.bag.slots[0].id,protectedDrop.id);
  assert.equal(read(other).drops.length,0);
});

test('SQLite restart preserves individual choices even for two pets of the same species',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'fd-mode-')),path=join(dir,'test.sqlite');
  let db=storage(path);
  t.after(()=>{db.close();rmSync(dir,{recursive:true,force:true})});
  await db.auth({login:'owner',password:'test-only'},true);
  db.create('owner',{name:'Owner',gender:'ชาย',slot:0});
  const hero=db.load('owner',0);
  hero.team[1].name=hero.team[0].name;
  const {send,wolf,fox,horse}=field({hero,save:db.save});
  const choices=[[wolf,'assist'],[fox,'guard'],[horse,'gather']];
  for(const [pet,value] of choices){
    send({pet});send(mode(pet,value));
  }
  db.close();db=storage(path);
  const saved=db.load('owner',0);
  assert.deepEqual(saved.team.map(p=>[p.id,p.mode]),choices);
  const next=field({hero:saved,save:db.save});
  assert.equal(next.read().companion,null);
  for(const [pet,value] of choices){
    next.send({pet});
    assert.equal(next.read().companion.mode,value);
  }
});

test('solo resumes the saved behavior without auto-summoning or mixing settings',()=>{
  const data=new Map(),store={getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v)};
  function start(){
    const solo=createSolo(store),client=receiver();
    let seq=0;
    const sync=(cmd={})=>client.read(solo.sync('?frame='+client.ack,{token:solo.token,seq:++seq,...cmd}));
    return {solo,sync};
  }
  const a=start(),initial=a.sync(),wolf=initial.team[0].id;
  assert.equal(a.sync({pet:wolf}).companion.mode,'auto');
  assert.equal(a.sync(mode(wolf,'gather')).companion.mode,'gather');
  a.solo.close();
  assert.equal(JSON.parse(data.get(slotKey)).hero.team[0].mode,'gather');
  const b=start(),back=b.sync();
  assert.equal(back.self,initial.self);
  assert.equal(back.companion,null);
  assert.equal(b.sync({pet:wolf}).companion.mode,'gather');
  assert.equal(b.sync({pet:initial.team[1].id}).companion.mode,'auto');
  b.solo.close();
});
