import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createWorld} from './server.mjs';
import {demoTeam,storage,RECOVERY} from './stable.mjs';
import {fresh} from './progress.mjs';
import {emptyBag} from './loot.mjs';
import {potion,petPotion} from './commerce.mjs';
import {recent} from './ledger.mjs';
import {receiver} from './public/wire.js';

function supplies(){
  const bag=emptyBag();
  // Distinct legacy variants exercise independent slot selection; canonical
  // NPC bottles are covered by stack-items.test.mjs.
  for(let i=0;i<3;i++)bag.slots[i]={...petPotion,id:'pet'+i,batch:'variant'+i};
  bag.slots[3]={...potion,id:'owner'};
  return bag;
}
function session({save,hero,now=Date.now(),map='field'}={}){
  if(!hero){
    const team=demoTeam();
    team[0].hp=3;team[2].hp=26;
    hero={team,bag:supplies(),info:{...fresh(),gold:8,hp:50}};
  }
  const world=createWorld(save),owner=world.join('Owner',hero,map);
  let seq=0;
  const read=()=>world.state(owner.token,now);
  const send=cmd=>world.input(owner.token,{seq:++seq,...cmd},now);
  const [wolf,fox,horse]=hero.team.map(c=>c.id);
  return {world,owner,read,send,wolf,fox,horse,advance:ms=>now+=ms,
    frame:(who,ack=0,version)=>world.state(who.token,now,version,undefined,new URLSearchParams('frame='+ack))};
}
const care=(petId,threshold)=>({skill:{type:'petCare',petId,threshold}});
const dose=(petId,from=0,version=0,extra={})=>({inventory:{type:'petPotion',petId,from,id:'pet'+from,version,...extra}});
function snapshot({team,companion,bag,bagVersion,progress}){
  return {team,companion,bag,bagVersion,progress};
}

test('town vendor sells a separate pet potion, neither potion can heal the wrong recipient',()=>{
  const {send,read,wolf}=session({map:'town'});
  send({pet:wolf});
  const quote=read().shop.stock.find(q=>q.sku==='petPotion');
  assert.equal(quote.price,8);
  assert.equal(quote.item.name,'ยาฟื้น HP สัตว์');
  assert.equal(quote.item.petHeal,20);
  const buy={inventory:{type:'buy',sku:quote.sku,price:8,version:0}};
  send(buy);send(buy);
  const bought=read(),{id,...item}=bought.bag.slots[4];
  assert.ok(id);
  assert.deepEqual(item,quote.item);
  assert.equal(bought.progress.gold,0);
  assert.equal(bought.bagVersion,1);
  send({inventory:{type:'use',from:4,id,version:1}});
  send(dose(wolf,3,1,{id:'owner',petHeal:20}));
  assert.deepEqual(snapshot(read()),snapshot(bought));
  send(dose(wolf,4,1,{id,petHeal:9999}));
  const s=read();
  assert.deepEqual([s.team[0].hp,s.progress.hp,s.bagVersion],[23,50,2]);
  assert.equal(s.bag.slots[4],null);
  assert.deepEqual(s.bag.slots.slice(0,4),bought.bag.slots.slice(0,4));
});

test('manual care checks the active animal, item identity and inventory revision before use',()=>{
  const {send,read,wolf,fox,horse}=session();
  const initial=snapshot(read());
  send(dose(wolf));
  assert.deepEqual(snapshot(read()),initial);
  send({pet:fox});
  send(dose(fox)); // full HP
  send({pet:horse});
  send(dose(wolf)); // delayed after switching
  send({pet:wolf});
  const before=snapshot(read());
  assert.deepEqual(before.bag,initial.bag);
  assert.deepEqual(before.team.map(p=>p.hp),[3,30,26]);
  for(const extra of [{version:1},{version:'0'},{version:undefined},{from:'0'},{from:1},{from:80},
    {id:'missing'},{petId:horse},{petId:undefined},{hp:30}])send(dose(wolf,0,0,extra));
  assert.deepEqual(snapshot(read()),before);
  send(dose(wolf));
  assert.equal(read().team[0].hp,23);
});

test('manual care caps at current max HP and the 5 s cooldown follows each pet through switches',()=>{
  const {send,read,wolf,horse,advance}=session();
  send({pet:wolf});send(dose(wolf));
  assert.equal(read().companion.potionWait,5);
  send({pet:horse});
  assert.equal(read().companion.potionWait,0);
  send(dose(horse,1,1));
  assert.deepEqual(read().team.map(p=>p.hp),[23,30,30]);
  send({pet:null});send({pet:wolf});
  advance(4999);
  send(dose(wolf,2,2));
  assert.equal(read().companion.potionWait,1);
  assert.equal(read().bagVersion,2);
  advance(1);
  send(dose(wolf,2,1)); // old revision, even though ID and slot match
  assert.equal(read().companion.potionWait,0);
  assert.equal(read().team[0].hp,23);
  send(dose(wolf,2,2));
  assert.deepEqual([read().team[0].hp,read().bagVersion,read().bag.slots[2]],[30,3,null]);
});

test('potions cannot revive an animal or bypass the ten-minute recovery period',()=>{
  const now=Date.now(),team=demoTeam();
  Object.assign(team[0],{hp:0,readyAt:now+RECOVERY});
  const {send,read,wolf,advance}=session({now,hero:{team,bag:supplies()}});
  send({pet:wolf});send(dose(wolf));
  assert.deepEqual([read().team[0].wait,read().team[0].hp,read().companion],[600,0,null]);
  advance(RECOVERY-1);
  send({pet:wolf});send(dose(wolf));
  assert.equal(read().team[0].wait,1);
  assert.equal(read().bagVersion,0);
  advance(1);send({pet:wolf});
  assert.ok(read().team[0].active);
  assert.equal(read().team[0].hp,30);
});

test('a listed pet potion remains reserved and can be used once withdrawn',()=>{
  const {send,read,wolf}=session({map:'town'});
  send({pet:wolf});
  send({stall:{type:'list',from:0,itemId:'pet0',price:6,version:0}});
  const listed=read(),{key}=listed.market.stores[0].items[0];
  send(dose(wolf));
  assert.deepEqual(snapshot(read()),snapshot(listed));
  assert.deepEqual(read().market,listed.market);
  send({stall:{type:'remove',key}});
  send(dose(wolf));
  assert.deepEqual([read().team[0].hp,read().bag.slots[0]],[23,null]);
});

test('an open trade protects the offer and other bottles until the trade ends',()=>{
  const now=Date.now(),{world,send,read,wolf}=session({now,map:'town'});
  const peer=world.join('Other',undefined,'town');
  send({pet:wolf});
  send({trade:{type:'invite',peer:peer.id}});
  const {id,revision}=read().trade;
  world.input(peer.token,{seq:1,trade:{type:'accept',id,revision}},now);
  send({trade:{type:'toggle',id,revision:read().trade.revision,version:0,from:0,itemId:'pet0'}});
  const before=read();
  assert.equal(before.trade.mine.items[0].item.id,'pet0');
  send(dose(wolf));send(dose(wolf,1));
  assert.deepEqual(snapshot(read()),snapshot(before));
  assert.deepEqual(read().trade,before.trade);
  assert.deepEqual(world.state(peer.token,now).trade.theirs,before.trade.mine);
  send({trade:{type:'cancel',id}});
  send(dose(wolf));
  assert.deepEqual([read().team[0].hp,read().bag.slots[0]],[23,null]);
});

test('threshold defaults off and only accepts 10% steps up to 90% for the selected pet',()=>{
  let writes=0;
  const {world,send,read,wolf,horse}=session({save:()=>writes++});
  const peer=world.join('Other'),foreign=world.state(peer.token).team[0].id;
  send(care(wolf,60));
  send({pet:wolf});
  assert.equal(read().companion.autoPotion,0);
  send(care(wolf,40));
  for(const bad of [-10,1,15,30.5,100,'60',null,true,[10],{},undefined])send(care(wolf,bad));
  for(const id of [horse,foreign,undefined])send(care(id,90));
  assert.equal(read().companion.autoPotion,40);
  assert.equal(writes,2);
  send({pet:horse});
  send(care(wolf,90));
  assert.equal(read().companion.autoPotion,0);
  for(const n of [10,20,30,40,50,60,70,80,90,0]){
    send(care(horse,n));
    assert.equal(read().companion.autoPotion,n);
  }
  send({pet:wolf});
  assert.equal(read().companion.autoPotion,40);
  assert.equal(read().bagVersion,0);
});

test('care updates reach only the owner and countdown deltas do not repeat inventory or team',()=>{
  const {world,owner,send,frame,wolf,advance}=session({map:'town'});
  const peer=world.join('Other',undefined,'town'),client=receiver();
  send({pet:wolf});
  client.read(frame(owner));
  const other=frame(peer);
  send(care(wolf,30));
  assert.equal(client.read(frame(owner,client.ack,'0')).companion.autoPotion,30);
  send(dose(wolf));
  const used=client.read(frame(owner,client.ack,'0'));
  assert.equal(used.companion.potionWait,5);
  assert.equal(used.bag.slots[0],null);
  assert.equal(used.team[0].hp,23);
  advance(1000);
  const delta=frame(owner,client.ack,'1');
  assert.deepEqual(delta.set.companion,{potionWait:4,restWait:4});
  assert.equal(delta.set.team,undefined);
  assert.equal(delta.once.bag,undefined);
  assert.equal(client.read(delta).companion.autoPotion,30);
  const publicFrame=frame(peer,other.frame,'0');
  assert.equal(publicFrame.set.companion,undefined);
  assert.ok(!JSON.stringify(publicFrame).includes(wolf));
});

test('failed care writes preserve preferences, HP, bag and cooldown, then allow a clean retry',()=>{
  const failures=[];
  let fail=true;
  const {send,read,wolf}=session({save:p=>{
    if(fail&&p.operation){failures.push(p.operation);throw Error('disk')}
  }});
  send({pet:wolf});
  const initial=snapshot(read());
  send(care(wolf,50));send(dose(wolf));
  assert.deepEqual(failures,['petCare','petPotion']);
  assert.deepEqual(snapshot(read()),initial);
  fail=false;
  send({pet:null});send({pet:wolf});
  assert.deepEqual(snapshot(read()),initial);
  send(care(wolf,50));send(dose(wolf));
  const s=read();
  assert.deepEqual([s.companion.autoPotion,s.companion.potionWait,s.team[0].hp,s.bagVersion],[50,5,23,1]);
});

test('SQLite restart preserves care per animal and one recorded bottle loss, including remaining cooldown',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'fd-care-')),path=join(dir,'world.sqlite');
  let db=storage(path);
  t.after(()=>{db.close();rmSync(dir,{recursive:true,force:true})});
  await db.auth({login:'owner',password:'test-only'},true);
  db.create('owner',{name:'Owner',gender:'ชาย',slot:0});
  const hero=db.load('owner',0),now=Date.now();
  hero.team[0].hp=4;
  hero.team[1].name=hero.team[0].name;
  hero.bag=supplies();
  const {send,wolf,fox}=session({hero,save:db.save,now});
  send({pet:fox});send(care(fox,20));
  send({pet:wolf});send(care(wolf,70));
  send(dose(wolf));send(dose(wolf));
  db.close();db=storage(path);
  const rescued=db.load('owner',0);
  assert.equal(rescued.team[0].potionReady,now+5000);
  assert.equal(rescued.bag.slots[0],null);
  const rows=recent(path,hero.id).economy.filter(r=>r.action==='petPotion');
  assert.equal(rows.length,1);
  assert.deepEqual(rows[0].changes.map(c=>[c.id,c.from.where,c.to]),[['pet0','bag/0',undefined]]);
  const back=session({hero:rescued,save:db.save,now:now+3000});
  back.send({pet:fox});
  assert.equal(back.read().companion.autoPotion,20);
  back.send({pet:wolf});back.send(dose(wolf,1));
  const s=back.read();
  assert.deepEqual([s.companion.autoPotion,s.companion.potionWait,s.team[0].hp,s.bagVersion],[70,2,24,0]);
});
