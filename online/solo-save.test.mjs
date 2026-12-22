import test from 'node:test';
import assert from 'node:assert/strict';
import {createSolo,slotKey} from '../play/solo.js';
import {receiver} from './public/wire.js';

const legacy='feed_days_realm_v01';
const archived='{"accounts":{"classic":{"heroes":[{"level":25}]}}}';
function memory(raw=null){
 const data=new Map([[legacy,archived]]);
 if(raw!==null)data.set(slotKey,raw);
 return {
  data,read:[],written:[],
  getItem(k){this.read.push(k);return data.get(k)??null},
  setItem(k,v){this.written.push(k);data.set(k,String(v))}
 };
}
function untouched(store){
 assert.equal(store.data.get(legacy),archived);
 assert.ok(store.read.every(k=>k===slotKey));
 assert.ok(store.written.every(k=>k===slotKey));
}
function play(store){
 const warnings=[],solo=createSolo(store,s=>warnings.push(s)),start=Date.now();
 const wire=receiver();
 let seq=0;
 function sync(cmd={},ms=0){
  const packet=solo.sync('?frame='+wire.ack,{token:solo.token,seq:++seq,...cmd},start+ms);
  return wire.read(packet);
 }
 function equip(item,ms=0){
  const state=sync({},ms);
  const from=state.bag.slots.findIndex(x=>x?.weapon===item);
  assert.ok(from>=0);
  return sync({inventory:{type:'equip',from,id:state.bag.slots[from].id,version:state.bagVersion}},ms);
 }
 return {solo,sync,equip,warnings,tick:ms=>solo.tick(start+ms)};
}

test('solo creates an isolated hero and resumes the same gear, pets and combat progress',()=>{
 const store=memory(),a=play(store);
 assert.notEqual(slotKey,legacy);
 assert.equal(store.written.length,1);
 const first=a.sync(),initial=JSON.parse(store.data.get(slotKey)).hero;
 assert.equal(first.self,initial.id);
 assert.equal(first.bag.equipped.weapon.weapon,'sword');
 assert.equal(first.world.map,'meadow');
 assert.equal(initial.bag.slots.length,80);
 assert.equal(initial.team.length,3);
 assert.equal(first.skills.bar.length,8);
 const bow=a.equip('bow').bag.equipped.weapon;
 assert.equal(bow.weapon,'bow');
 let after;
 for(let i=0;i<4;i++){
  const ms=100+i*850;
  const firing=a.sync({target:1,attack:true,pet:undefined},ms);
  assert.ok(firing.players[0].shot);
  a.tick(ms+350);
  after=a.sync({},ms+350);
 }
 assert.ok(after.progress.xp>first.progress.xp);
 assert.ok(after.progress.gold>first.progress.gold);
 assert.ok(after.progress.hp<first.progress.hp);
 const persisted=store.data.get(slotKey);
 assert.ok(!persisted.includes(a.solo.token));
 assert.deepEqual(a.warnings,[]);
 a.solo.close();
 assert.throws(()=>a.sync(),/401/);
 const b=play(store),resumed=b.sync();
 assert.notEqual(b.solo.token,a.solo.token);
 assert.equal(resumed.self,first.self);
 assert.equal(resumed.bag.equipped.weapon.id,bow.id);
 assert.deepEqual(resumed.progress,after.progress);
 assert.deepEqual(resumed.team,after.team);
 assert.deepEqual(resumed.skills,after.skills);
 assert.equal(store.data.get(slotKey),persisted);
 assert.deepEqual(b.warnings,[]);
 untouched(store);b.solo.close();
});

test('storage read and quota failures leave a playable temporary character without overwriting the last save',()=>{
 for(const blocked of [null,{getItem(){throw Error('Storage denied')}}]){
  const a=play(blocked);
  assert.equal(a.warnings.length,1);
  assert.equal(a.equip('bow').players[0].weapon,'bow');
  assert.equal(a.solo.label,'เซฟชั่วคราว');
  a.solo.close();
 }
 const store=memory(),a=play(store),before=store.data.get(slotKey);
 const write=store.setItem;
 store.setItem=()=>{throw Error('Quota exceeded')};
 assert.equal(a.equip('bow').players[0].weapon,'bow');
 assert.equal(a.warnings.length,1);
 store.setItem=write;
 a.equip('staff');
 assert.equal(store.data.get(slotKey),before);
 const b=play(store);
 assert.equal(b.sync().players[0].weapon,'sword');
 untouched(store);a.solo.close();b.solo.close();
});

test('malformed, incomplete and unsupported solo saves are preserved byte for byte',()=>{
 const seed=memory();
 play(seed).solo.close();
 const saved=JSON.parse(seed.data.get(slotKey));
 const future=JSON.stringify({...saved,schema:3});
 const online=structuredClone(saved);
 online.hero.info.book.known.lunar={role:'original',level:1,xp:0,ready:0};
 const brokenBook=structuredClone(saved),brokenTeam=structuredClone(saved);
 brokenBook.hero.info.book.known=null;
 brokenTeam.hero.team[0]=null;
 const invalidPets=[...[-1,1.5,'3',null,Number.MAX_SAFE_INTEGER+1].map(skillUses=>({skillUses})),
   ...[null,0,1,'true',{},[]].map(favorite=>({favorite})),
   ...[null,42,'','   ','บ้าน  ฟ้า','a'.repeat(17),'น้อง🐴','อา\nชา'].map(nickname=>({nickname})),
   ...[-1,1.5,101,'5',null,false,{}].map(bond=>({bond})),
   ...[-1,1.5,15,100,'50',null].map(autoPotion=>({autoPotion})),
   ...[-1,123.5,'0',null].map(potionReady=>({potionReady})),
   ...['invalid','constructor',['guard'],null].map(mode=>({mode}))].map(values=>{
  const bad=structuredClone(saved);
  Object.assign(bad.hero.team[0],values);
  return JSON.stringify(bad);
 });
 saved.hero.bag.slots.pop();
 for(const raw of ['{','null','{}',future,JSON.stringify(online),JSON.stringify(saved),JSON.stringify(brokenBook),JSON.stringify(brokenTeam),...invalidPets]){
  const store=memory(raw),a=play(store);
  assert.equal(a.warnings.length,1);
  assert.equal(a.solo.label,'เซฟชั่วคราว');
  assert.equal(a.equip('bow').players[0].weapon,'bow');
  a.solo.close();
  assert.equal(store.data.get(slotKey),raw);
  assert.deepEqual(store.written,[]);
  untouched(store);
 }
});

test('legacy solo saves restore individual favorites and remove a star without changing pet progress',()=>{
 const store=memory();
 play(store).solo.close();
 const old=JSON.parse(store.data.get(slotKey)),[wolf,twin,horse]=old.hero.team;
 Object.assign(twin,{name:wolf.name,nickname:'หมอก',level:4,xp:20,bond:50,skillUses:9});
 Object.assign(horse,{nickname:'อาชา',mode:'guard',autoPotion:40,potionReady:Date.now()+5000});
 store.data.set(slotKey,JSON.stringify(old));
 const a=play(store);
 assert.deepEqual(a.sync().team.map(c=>c.favorite),[undefined,undefined,undefined]);
 const star=(pet,enabled)=>({skill:{type:'petFavorite',petId:pet.id,enabled}});
 a.sync(star(twin,true));
 a.sync(star(horse,true));
 a.solo.close();
 const b=play(store),restored=b.sync();
 assert.equal(restored.self,old.hero.id);
 assert.deepEqual(restored.team.filter(c=>c.favorite).map(c=>c.id),[twin.id,horse.id]);
 b.sync(star(twin,false));
 b.solo.close();
 horse.favorite=true;
 assert.deepEqual(JSON.parse(store.data.get(slotKey)),old);
 const c=play(store);
 assert.deepEqual(c.sync().team.map(p=>p.favorite),[undefined,undefined,true]);
 assert.deepEqual([...a.warnings,...b.warnings,...c.warnings],[]);
 untouched(store);c.solo.close();
});

test('pre-nickname solo saves keep the mount skill and per-pet progress after rename and reset',()=>{
 const store=memory();
 play(store).solo.close();
 const old=JSON.parse(store.data.get(slotKey)),[wolf,twin,horse]=old.hero.team;
 twin.name=wolf.name;
 Object.assign(horse,{bond:24,mode:'guard',skillUses:4,autoSkill:true,autoPotion:50});
 store.data.set(slotKey,JSON.stringify(old));
 const a=play(store);
 assert.equal(a.sync().self,old.hero.id);
 const nickname='เจ้าข้าวหอมน้อยสีทอง'; // 16 Thai graphemes, 20 code units.
 a.sync({skill:{type:'petName',petId:twin.id,previous:'',nickname:'  ข้าว   หอม  '}});
 a.sync({skill:{type:'petName',petId:horse.id,previous:'',nickname}});
 a.solo.close();
 const b=play(store),loaded=b.sync({pet:horse.id});
 assert.deepEqual(loaded.team.map(c=>c.nickname),[undefined,'ข้าว หอม',nickname]);
 assert.deepEqual([loaded.companion.key,loaded.companion.level,loaded.companion.bond.points],['horse',2,24]);
 b.sync({skill:{type:'petName',petId:horse.id,previous:nickname,nickname:null}});
 b.solo.close();
 twin.nickname='ข้าว หอม';
 assert.deepEqual(JSON.parse(store.data.get(slotKey)),old);
 const c=play(store);
 assert.deepEqual(c.sync().team.map(p=>p.nickname),[undefined,'ข้าว หอม',undefined]);
 assert.deepEqual([...a.warnings,...b.warnings,...c.warnings],[]);
 untouched(store);c.solo.close();
});

test('a pre-bond solo character can earn and resume a mount bond independently of the other pets',()=>{
 const store=memory();
 play(store).solo.close();
 const old=JSON.parse(store.data.get(slotKey));
 for(const pet of old.hero.team)delete pet.bond;
 store.data.set(slotKey,JSON.stringify(old));
 const a=play(store),first=a.sync();
 const horse=first.team[2].id;
 assert.equal(first.self,old.hero.id);
 assert.equal(a.sync({pet:horse}).companion.bond.points,0);
 a.equip('bow');
 let result;
 for(let i=0;i<4;i++){
  const ms=100+i*850;
  a.sync({target:1,attack:true},ms);a.tick(ms+350);
  result=a.sync({},ms+350);
  if(result.progress.xp>first.progress.xp)break;
 }
 assert.ok(result.progress.xp>first.progress.xp);
 assert.equal(result.companion.bond.points,1);
 assert.equal(JSON.parse(store.data.get(slotKey)).hero.team[2].bond,1);
 a.solo.close();
 const b=play(store);
 assert.equal(b.sync().companion,null);
 assert.equal(b.sync({pet:first.team[0].id}).companion.bond.points,0);
 assert.deepEqual(b.sync({pet:horse}).companion.bond,result.companion.bond);
 assert.deepEqual([...a.warnings,...b.warnings],[]);
 untouched(store);b.solo.close();
});

test('an old solo save can buy, auto-dose, rest in town and resume without spending twice',()=>{
 const store=memory(),a=play(store);
 const start=a.sync({travel:'town'}),pet=start.team[0].id;
 const bought=a.sync({inventory:{type:'buy',sku:'petPotion',price:8,version:start.bagVersion}},50);
 assert.equal(bought.progress.gold,start.progress.gold-8);
 assert.equal(bought.bag.slots.filter(i=>i?.petHeal).length,1);
 const summoned=a.sync({pet},100);
 assert.equal(summoned.companion.autoPotion,0);
 a.sync({skill:{type:'petCare',petId:pet,threshold:90}},150);
 a.sync({travel:'meadow'},200);
 a.sync({target:1},250);
 a.tick(300);
 const used=a.sync({},300);
 assert.equal(used.bag.slots.filter(i=>i?.petHeal).length,0);
 assert.deepEqual([used.team[0].hp,used.companion.autoPotion,used.companion.potionWait],[30,90,5]);
 a.sync({},1500);a.tick(1500);
 const returned=a.sync({travel:'town'},1550);
 assert.deepEqual([returned.team[0].hp,returned.companion.restWait],[25,5]);
 a.sync({},6550);a.tick(6550);
 assert.equal(a.sync({},6550).team[0].hp,28);
 const saved=JSON.parse(store.data.get(slotKey)).hero;
 assert.equal(saved.team[0].hp,28);
 assert.ok(saved.team[0].potionReady>0);
 assert.ok(!Object.hasOwn(saved.team[0],'restAt'));
 a.solo.close();
 const b=play(store),resumed=b.sync({pet},7000);
 assert.deepEqual(b.warnings,[]);
 assert.deepEqual([resumed.team[0].hp,resumed.companion.autoPotion,resumed.companion.potionWait],[28,90,0]);
 assert.ok(!resumed.bag.slots.some(i=>i?.petHeal));
 untouched(store);b.solo.close();
});

test('a stale tab switches to temporary play when a different tab has saved',()=>{
 const store=memory(),a=play(store),b=play(store);
 assert.equal(a.sync().self,b.sync().self);
 const first=a.equip('bow');
 const raw=store.data.get(slotKey);
 assert.equal(b.equip('staff').players[0].weapon,'staff');
 assert.equal(b.solo.label,'เซฟชั่วคราว');
 assert.equal(b.warnings.length,1);
 b.equip('spear');
 assert.equal(store.data.get(slotKey),raw);
 assert.deepEqual(a.warnings,[]);
 const c=play(store);
 assert.equal(c.sync().bag.equipped.weapon.id,first.bag.equipped.weapon.id);
 untouched(store);a.solo.close();b.solo.close();c.solo.close();
});

test('valid shop inventory, vault, skill cooldown and pet changes survive validation on resume',()=>{
 const store=memory(),a=play(store);
 const first=a.sync({travel:'town'});
 const bought=a.sync({inventory:{type:'buy',sku:'potion',price:10,version:first.bagVersion}},50);
 assert.equal(bought.progress.gold,first.progress.gold-10);
 const from=bought.bag.slots.findIndex(x=>x?.heal);
 assert.ok(from>=0);
 const id=bought.bag.slots[from].id;
 const deposited=a.sync({inventory:{type:'deposit',from,id,version:bought.bagVersion}},100);
 assert.equal(deposited.bag.vault[0].id,id);
 a.sync({travel:'meadow'},150);
 const pet=first.team[0].id;
 a.sync({pet,skill:{type:'cast',key:'spark',slot:0},target:1},200);
 a.tick(250);
 const after=a.sync({},300);
 assert.ok(after.team[0].hp<first.team[0].hp);
 assert.equal(after.progress.mp,first.progress.mp-6);
 assert.ok(after.skills.known.find(s=>s.key==='spark').wait>0);
 const saved=store.data.get(slotKey);
 a.solo.close();
 const b=play(store),loaded=b.sync();
 assert.deepEqual(b.warnings,[]);
 assert.equal(loaded.progress.mp,after.progress.mp);
 assert.equal(loaded.progress.gold,bought.progress.gold);
 assert.equal(loaded.team[0].hp,after.team[0].hp);
 assert.equal(loaded.bag.vault[0].id,id);
 assert.equal(store.data.get(slotKey),saved);
 untouched(store);b.solo.close();
});

test('solo trains the wolf skill and resumes its progress and cooldown without touching the eight slots',t=>{
 const now=Date.parse('2026-12-20T12:00:00+07:00');
 t.mock.timers.enable({apis:['Date'],now});
 const store=memory(),a=play(store),first=a.sync();
 const wolf=first.team[0].id;
 assert.equal(a.sync({pet:wolf}).companion.enabled,false);
 const active=a.sync({skill:{type:'petAuto',petId:wolf,enabled:true},target:1});
 assert.equal(active.companion.enabled,true);
 assert.deepEqual([active.companion.level,active.companion.xp,active.companion.goal],[1,0,3]);
 a.tick(50);
 const strike=a.sync({},50);
 assert.equal(strike.companion.wait,8);
 assert.equal(strike.companion.xp,1);
 assert.equal(JSON.parse(store.data.get(slotKey)).hero.team[0].skillUses,1);
 assert.ok(strike.fx.some(e=>e[5]==='fang'&&e[4]===12));
 assert.deepEqual(strike.skills.bar,first.skills.bar);
 assert.equal(strike.progress.mp,first.progress.mp);
 a.solo.close();
 t.mock.timers.tick(2050);
 const b=play(store);
 assert.equal(b.sync().companion,null);
 const rejoin=b.sync({pet:wolf});
 assert.equal(rejoin.companion.enabled,true);
 assert.equal(rejoin.companion.wait,6);
 assert.deepEqual([rejoin.companion.level,rejoin.companion.xp,rejoin.companion.goal],[1,1,3]);
 assert.equal(rejoin.team[0].hp,strike.team[0].hp);
 assert.deepEqual(b.warnings,[]);
 untouched(store);b.solo.close();
});
