import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorld} from './server.mjs';
import {demoTeam,RECOVERY} from './stable.mjs';
import {receiver} from './public/wire.js';

const rename=(petId,nickname,previous='')=>({skill:{type:'petName',petId,nickname,previous}});
function scene(save){
  const team=demoTeam(),world=createWorld(save,()=>.9);
  const owner=world.join('Owner',{team});
  let now=Date.now(),seq=0;
  const send=cmd=>world.input(owner.token,{seq:++seq,...cmd},now);
  const read=(who=owner)=>world.state(who.token,now);
  const frame=(who,ack)=>world.state(who.token,now,'0',undefined,new URLSearchParams({frame:String(ack)}));
  const tick=ms=>{now+=ms;world.tick(now)};
  return {owner,world,send,read,frame,tick,team,now};
}

test('any owned companion can be named by ID without summoning it or shortening recovery',()=>{
  const {send,read,team,now}=scene();
  const [wolf,other,horse]=team;
  Object.assign(other,{name:wolf.name,hp:0,readyAt:now+RECOVERY});
  const before=read();
  send(rename(other.id,'  ปุย   ขาว  '));
  send(rename(horse.id,'สายลม 2'));
  send({pet:other.id});
  const named=read();
  assert.equal(named.companion,null);
  assert.deepEqual(named.team,[before.team[0],{...before.team[1],nickname:'ปุย ขาว'},
    {...before.team[2],nickname:'สายลม 2'}]);
  assert.equal(named.team[1].wait,600);
  assert.deepEqual(named.progress,before.progress);
  assert.deepEqual(named.bag,before.bag);
  assert.equal(named.bagVersion,before.bagVersion);
  send({pet:horse.id});
  assert.equal(read().companion.key,'horse');
  send(rename(horse.id,null,'สายลม 2'));
  const reset=read();
  assert.equal(reset.team[2].nickname,undefined);
  assert.equal(reset.team[2].name,'ม้า');
  assert.equal(reset.team[1].nickname,'ปุย ขาว');
  assert.equal(reset.companion.petId,horse.id);
});

test('foreign IDs, invalid values, replays and stale edits cannot overwrite a name',()=>{
  const writes=[];
  const {send,read,world,team:[wolf]}=scene(p=>writes.push(p.operation));
  const peer=world.join('Peer'),foreign=read(peer).team[0].id;
  for(const id of [foreign,null,undefined,{},[wolf.id]])send(rename(id,'ดาว'));
  for(const value of ['', '   ',undefined,false,1,{},['ฟ้า'],'<b>','x\ny','A'.repeat(17)])send(rename(wolf.id,value));
  send({skill:{type:'petName',petId:wolf.id,nickname:'ดาว'}});
  assert.deepEqual(writes,[]);
  send(rename(wolf.id,'ดาว'));
  send(rename(wolf.id,'ดาว'));
  send(rename(wolf.id,' ดาว ','ดาว'));
  send({...rename(wolf.id,'แสง','ดาว'),seq:1});
  send(rename(wolf.id,'แสง',''));
  send(rename(wolf.id,null,'แสง'));
  send({skill:{type:'petName',petId:wolf.id,nickname:null}});
  assert.equal(read().team[0].nickname,'ดาว');
  assert.equal(read(peer).team[0].nickname,undefined);
  assert.deepEqual(writes,['petName']);
  send(rename(wolf.id,'แสง','ดาว'));
  assert.equal(read().team[0].nickname,'แสง');
});

test('a failed save leaves the old active name intact until an explicit retry',()=>{
  let fail=true;
  const {send,read,team:[wolf]}=scene(p=>{
    if(p.operation==='petName'&&fail)throw Error('disk');
  });
  wolf.nickname='Snow';
  send({pet:wolf.id});
  const before=read(),edit=rename(wolf.id,'Rain','Snow');
  send(edit);
  assert.deepEqual(read().team,before.team);
  assert.deepEqual(read().companion,before.companion);
  fail=false;
  send(edit);
  assert.equal(read().team[0].nickname,'Rain');
  send({pet:null});send({pet:wolf.id});
  assert.equal(read().team[0].nickname,'Rain');
});

test('renaming between attacks preserves species, skill, stats, cooldowns and active identity',()=>{
  const {send,read,tick,team:[wolf,second],now}=scene();
  Object.assign(wolf,{autoSkill:true,skillUses:3,bond:20,autoPotion:30,potionReady:now+5000});
  second.name=wolf.name;
  send({x:1});
  for(let i=0;i<8;i++)tick(50);
  send({pet:wolf.id});tick(0);
  const cast=read();
  assert.equal(cast.companion.wait,8);
  send(rename(wolf.id,'หมอก'));
  send(rename(second.id,'ลม'));
  const named=read();
  assert.deepEqual(named.companion,cast.companion);
  assert.deepEqual(named.team[0],{...cast.team[0],nickname:'หมอก'});
  assert.deepEqual(named.team[1],{...cast.team[1],nickname:'ลม'});
  tick(50);
  assert.equal(read().monster.hp,cast.monster.hp);
  tick(1150);send({});tick(0);
  const next=read();
  assert.equal(next.monster.hp,cast.monster.hp-cast.team[0].attack);
  assert.equal(next.team[0].hp,cast.team[0].hp-5);
  assert.equal(next.team[0].nickname,'หมอก');
  assert.equal(next.companion.key,'wolf');
});

test('only the owner receives the team rename delta and a fresh baseline repairs a lost edit',()=>{
  const {owner,world,send,read,frame,team:[wolf]}=scene();
  const peer=world.join('Peer'),client=receiver(),observer=receiver();
  send({pet:wolf.id});
  client.read(frame(owner,0));observer.read(frame(peer,0));
  send(rename(wolf.id,'Polar Bear'));
  const lost=frame(owner,client.ack);
  assert.equal(lost.set.team[0].nickname,'Polar Bear');
  assert.equal(lost.meta,undefined);
  assert.equal(lost.once.bag,undefined);
  const delta=frame(peer,observer.ack);
  assert.equal(delta.meta,undefined);
  assert.equal(observer.read(delta).players.find(p=>p.id===owner.id).pet,'หมาป่า');
  for(const packet of [delta,frame(peer,0),read(peer)]){
    assert.ok(!JSON.stringify(packet).includes('Polar Bear'));
  }
  const repaired=frame(owner,client.ack);
  assert.equal(repaired.base,0);
  assert.equal(client.read(repaired).team[0].nickname,'Polar Bear');
  assert.equal(frame(owner,client.ack).set.team,undefined);
});
