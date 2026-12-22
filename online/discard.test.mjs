import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createWorld} from './server.mjs';
import {createLoot,emptyBag} from './loot.mjs';
import {duplicateGroups} from './commerce.mjs';
import {petGear} from './pets.mjs';
import {makeGear} from './gear.mjs';
import {storage,demoTeam} from './stable.mjs';
import {fresh} from './progress.mjs';
import {recent} from './ledger.mjs';
import {backup} from './backup.mjs';
import {restoreCheck} from './restore-check.mjs';
import {createSolo,slotKey} from '../play/solo.js';

const fang=id=>({...petGear(.01),id});
function full(){
 const bag=emptyBag();
 bag.slots=Array.from({length:80},(_,i)=>fang('b'+i));
 bag.vault=Array.from({length:80},(_,i)=>fang('v'+i));
 bag.equipped.weapon={...makeGear(0,2),id:'equipped'};
 bag.job={id:'incubating',name:'หมาป่า',duration:600,ready:Date.now()+600000};
 const team=demoTeam();
 for(const pet of team)pet.gear={weapon:fang('worn'+pet.id)};
 return {id:'a',map:'town',bagVersion:0,bag,team,info:{...fresh(),gold:248}};
}
const discard={type:'discard',source:'bag',from:1,id:'b1',keepId:'v2',version:0,confirm:true};

test('duplicate picker is only sent for two full stores and compares actual item attributes',()=>{
 const p=full(),loot=createLoot(()=>{}),{slots,vault}=p.bag;
 assert.equal(loot.view(p,0,'0').shop,undefined);
 assert.equal(loot.view(p,0).shop.duplicates[0].length,160);
 slots[0]=null;
 assert.equal(loot.view(p,0).shop.duplicates,undefined);
 slots[0]=fang('b0');vault.pop();
 assert.equal(loot.view(p,0).shop.duplicates,undefined);
 vault.push(fang('v79'));
 slots[1]={...makeGear(3,1),id:'b1'};
 vault[2]=JSON.parse(JSON.stringify({...slots[1],id:'v2'}));
 assert.ok(duplicateGroups(slots,vault).some(g=>g.includes(1)&&g.includes(82)));
 const sword={...makeGear(0,3),plus:8,stars:2,affixes:[{stat:'atk',value:3}]};
 slots[1]={...sword,id:'b1'};
 const reversed=Object.fromEntries(Object.entries(sword).reverse());
 vault[2]={id:'v2',...reversed};
 const matches=()=>duplicateGroups(slots,vault).some(g=>g.includes(1)&&g.includes(82));
 assert.ok(matches());
 for(const change of [{tier:4},{atk:99},{plus:9},{stars:1},{special:'boss'},{affixes:[{stat:'def',value:3}]},
   {unique:true},{locked:true},{favorite:true}]){
   vault[2]={...sword,id:'v2',...change};
   assert.equal(matches(),false);
   assert.match(loot.action(p,discard,0),/ของซ้ำ/);
 }
 p.bag.equipped.weapon={...sword,id:'other'};
 assert.equal(duplicateGroups(slots,vault).some(g=>g.includes(1)),false);
 vault[2]={...sword,id:'b1'};
 assert.equal(duplicateGroups(slots,vault),undefined);
 assert.equal(p.bagVersion,0);
});

test('discard requires the current slot, source, explicit confirmation and a different surviving copy',()=>{
 const p=full(),original=structuredClone(p),loot=createLoot(()=>assert.fail('unexpected save'));
 for(const change of [{confirm:false},{confirm:1},{confirm:'true'},{confirm:undefined},{version:1},{version:undefined},
   {from:0},{from:'1'},{from:-1},{from:80},{id:'equipped'},{id:'v1'},{source:'gear'},{source:'vault'},
   {source:undefined},{keepId:'b1'},{keepId:undefined},{keepId:p.team[0].gear.weapon.id},{keepId:'incubating'}])
   loot.action(p,{...discard,...change},0);
 assert.deepEqual(p,original);
 for(const open of ['slots','vault']){
   const a=full();
   if(open==='slots')a.bag.slots[3]=null;else a.bag.vault.pop();
   assert.match(loot.action(a,discard,0),/ต้อง|เต็ม/);
 }
 const inField=full();
 inField.map='field';
 assert.match(loot.action(inField,{...discard,source:'vault',id:'v1'},0),/เมือง/);
 const saves=[];
 const game=createLoot(p=>saves.push(p));
 game.action(inField,discard,0);
 assert.equal(saves.length,1);
 assert.equal(inField.bag.slots[1],null);
 assert.deepEqual(inField.bag.vault,original.bag.vault);
});

test('a stall reservation on either copy and a pending direct trade block discards',()=>{
 const hero=full();
 hero.bag.slots[1]={...makeGear(0,1),id:'b1'};
 hero.bag.slots[2]={...makeGear(0,1),id:'b2'};
 const world=createWorld(()=>{},Math.random,()=>{});
 const a=world.join('A',hero,'town').token;
 const b=world.join('B',{id:'b'},'town').token;
 let seq=0;
 const input=command=>world.input(a,{seq:++seq,...command});
 const check=()=>{
   const state=world.state(a);
   assert.equal(state.bagVersion,0);
   assert.equal(state.bag.slots[1].id,'b1');
   assert.equal(state.bag.slots[2].id,'b2');
 };
 const inventory={...discard,keepId:'b2'};
 for(const from of [1,2]){
   input({stall:{type:'list',from,itemId:'b'+from,version:0,price:25}});
   assert.equal(world.state(a).market.stores.length,1);
   input({inventory});check();
   input({stall:{type:'close'}});
 }
 input({trade:{type:'invite',peer:'b'}});
 assert.equal(world.state(b).trade.phase,'incoming');
 input({inventory});check();
 assert.equal(world.state(a).trade.phase,'waiting');
});

for(const source of ['bag','vault'])test(source+' discard survives backup and replay, failed saves leave everything intact',t=>{
 const dir=mkdtempSync(join(tmpdir(),'fd-discard-')),path=join(dir,'test.sqlite');
 const db=storage(path),sql=new DatabaseSync(path);
 t.after(()=>{sql.close();db.close();rmSync(dir,{recursive:true,force:true})});
 sql.exec("INSERT INTO users(login) VALUES ('demo')");
 db.create('demo',{slot:0,name:'พลอย',gender:'หญิง'});
 const hero=db.load('demo',0),{bag,team,info}=full();
 db.save({...hero,bag,info,team});
 const w=createWorld(db.save,Math.random,db.savePair,db.exchange,db);
 const token=w.join(hero.name,db.load('demo',0),'town').token;
 const inventory={...discard,source,id:source==='bag'?'b1':'v1'};
 sql.exec("CREATE TRIGGER fail BEFORE INSERT ON economy_log WHEN NEW.action='discard' BEGIN SELECT RAISE(IGNORE); END");
 w.input(token,{seq:1,inventory});
 assert.equal(w.state(token).bagVersion,0);
 assert.deepEqual(db.load('demo',0).bag,bag);
 sql.exec('DROP TRIGGER fail');
 w.input(token,{seq:2,inventory});w.input(token,{seq:2,inventory});w.input(token,{seq:3,inventory});
 assert.equal(w.state(token).bagVersion,1);
 if(source==='bag')bag.slots[1]=null;
 else bag.vault.splice(1,1);
 const entries=recent(path).economy.filter(e=>e.action==='discard');
 assert.equal(entries.length,1);
 assert.deepEqual(entries[0].changes.filter(delta=>!delta.to).map(delta=>delta.id),[inventory.id]);
 const restored=restoreCheck(backup(path).target,join(dir,'isolated'));
 assert.equal(restored.economy.walletGold,248);
 assert.equal(restored.economy.items,164);
 const copy=storage(restored.target);
 try{
   const result=copy.load('demo',0);
   assert.deepEqual(result.bag,bag);
   assert.deepEqual(result.team,team);
   assert.equal(result.info.gold,248);
 }finally{copy.close()}
});

test('solo respects cancel, saves just one discard and keeps a newer save in another tab',()=>{
 const files=new Map(),store={getItem:k=>files.get(k)??null,setItem:(k,v)=>files.set(k,v)};
 createSolo(store).close();
 const seeded=JSON.parse(files.get(slotKey));
 seeded.hero.bag=full().bag;
 const raw=JSON.stringify(seeded);
 files.set(slotKey,raw);
 const solo=createSolo(store),other=createSolo(store);
 const send=(s,seq,inventory)=>s.sync('?frame=0',{token:s.token,seq,inventory});
 send(solo,1,{...discard,confirm:false});
 assert.equal(files.get(slotKey),raw);
 send(solo,2,discard);
 const data=JSON.parse(files.get(slotKey));
 assert.equal(data.hero.bag.slots[1],null);
 assert.equal(data.hero.bag.vault.length,80);
 send(other,1,{...discard,from:4,id:'b4'});
 assert.deepEqual(JSON.parse(files.get(slotKey)),data);
 solo.close();other.close();
});

test('the discard journal rejects changing Gold, deleting two items or silently removing the wrong item',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'fd-discard-check-')),db=storage(join(dir,'game.sqlite'));
 t.after(()=>{db.close();rmSync(dir,{recursive:true,force:true})});
 await db.auth({login:'test',password:'test-only'},true);
 db.create('test',{slot:0,name:'พลอย',gender:'หญิง'});
 const hero=db.load('test',0);
 hero.bag=full().bag;
 db.save(hero);
 for(const mutation of [p=>p.info.gold++,p=>p.bag.slots[2]=null,p=>p.discardId='b3',p=>p.bag.equipped.weapon.plus=4]){
   const p=structuredClone(hero);
   p.operation='discard';p.discardId='b1';p.bag.slots[1]=null;
   mutation(p);
   assert.throws(()=>db.save(p),/discard/i);
   assert.deepEqual(db.load('test',0).bag,hero.bag);
 }
});
