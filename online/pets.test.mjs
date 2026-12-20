import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createLoot,emptyBag} from './loot.mjs';
import {createWorld} from './server.mjs';
import {storage,demoTeam,selectPet,fight} from './stable.mjs';
import {egg,petGear,attributes,train} from './pets.mjs';
import {normalizePetName} from './public/petnames.js';

test('nicknames count Thai clusters, normalize spaces and accents, and reject invisible or invalid input',()=>{
 const thai='กุ้ง'.repeat(8);
 assert.equal(normalizePetName(thai),thai);
 assert.equal(normalizePetName(thai+'ก'),null);
 assert.equal(normalizePetName('  ปุกปุย   Cafe\u0301 ๙  '),'ปุกปุย Café ๙');
 for(const value of [null,7,{},['ABC'],'','  ','\u0e49','ม้า \u0e49','หมา\u200bป่า','ม้า\u202e',
   'a\u00a0b','a\ufe0f','น้อง\n','\tแมว','<img>','a'.repeat(17),' '.repeat(150)+'a','ก'+'\u0e49'.repeat(5)]){
   assert.equal(normalizePetName(value),null,JSON.stringify(value));
 }
});

test('four shared slime kills spawn the boss and only its drop is an egg',()=>{
 const w=createWorld(()=>{},()=>0),a=w.join('A');
 let now=Date.now(),seq=0;
 for(let i=0;i<22;i++){
   w.input(a.token,{seq:seq++,x:1},now);
   now+=50;w.tick(now);
 }
 for(let i=0;i<5;i++){
   const m=w.state(a.token,now).monster;
   assert.equal(m.boss,i===4);
   assert.equal(m.hp,i===4?180:60);
   for(let j=0;j<m.hp/10;j++){
     now+=600;w.input(a.token,{seq:seq++,attack:true},now);
   }
   w.input(a.token,{seq:seq++,inventory:{type:'take'}},now);
   const s=w.state(a.token,now);
   assert.equal(!!s.bag.slots[i].egg,i===4);
   now+=5000;w.tick(now);
 }
 assert.equal(w.state(a.token,now).monster.boss,false);
});
test('timed egg survives inventory changes and SQLite restart; claim exactly once',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'pets-')),path=join(dir,'test.sqlite');
 let db=storage(path);
 t.after(()=>{db.close();rmSync(dir,{recursive:true})});
 await db.auth({login:'owner',password:'test-only'},true);
 db.create('owner',{name:'Hero',gender:'ชาย',slot:0});
 const hero=db.load('owner',0);
 hero.bag.slots[0]={id:'egg',...egg(.95)};
 hero.bag.slots[1]={id:'egg2',...egg(.1)};
 assert.equal(egg(.1).minutes,10);
 let w=createWorld(db.save,()=>.5),a=w.join('A',hero);
 const now=Date.now(),ready=now+1800000;
 const send=(seq,inventory,at)=>w.input(a.token,{seq,inventory},at);
 send(0,{type:'incubate',version:0,from:0,id:'egg',minutes:0},now);
 send(1,{type:'incubate',version:1,from:1,id:'egg2'},now);
 assert.equal(w.state(a.token,now).hatch.wait,1800);
 assert.equal(w.state(a.token,now).hatch.duration,1800);
 send(2,{type:'sort',version:1},now);
 db.close();db=storage(path);w=createWorld(db.save,()=>.5);a=w.join('A',db.load('owner',0));
 const claim={type:'claim',version:0,id:'egg'};
 send(0,claim,ready-1);assert.equal(w.state(a.token,ready-1).team.length,3);
 send(1,claim,ready);send(2,{...claim,version:1},ready+1);
 const p=db.load('owner',0);
 assert.equal(p.team.length,4);assert.equal(p.team[3].name,'มังกร');
 assert.ok(p.team[3].talent&&p.team[3].tier&&p.team[3].baseAttack);
 assert.equal(p.bag.job,undefined);assert.equal(p.bag.slots[0].id,'egg2');
});
test('pet equipment, progression, invalid owners and full bag protection',()=>{
 const p={bag:emptyBag(),team:demoTeam(),bagVersion:0};
 const id=p.team[0].id;
 selectPet(p,id,0);
 const l=createLoot(()=>{});
 const send=cmd=>l.action(p,{petId:id,version:p.bagVersion,...cmd},0);
 for(const [from,r] of [.015,.03,.045].entries()){
   p.bag.slots[from]={id:String(from),...petGear(r)};
   send({type:'petEquip',from,id:String(from),petId:'other'});
   assert.ok(p.bag.slots[from]);
   send({type:'petEquip',from,id:String(from)});
 }
 assert.equal(p.active,p.team[0]);
 const m={x:0,y:0,hp:60};Object.assign(p,{x:0,y:0,nextHit:0,inputAt:0});
 fight(p,m,0);assert.equal(m.hp,51);assert.equal(p.active.hp,27);assert.equal(p.nextHit,1000);
 train(p.active,true);assert.equal(p.active.level,2);
 send({type:'petStat',stat:'vit'});send({type:'petStat',stat:'str'});send({type:'petStat',stat:'str'});
 assert.equal(attributes(p.active).maxHP,37);assert.equal(attributes(p.active).attack,10);
 p.bag.slots.fill({id:'busy'});
 assert.match(send({type:'petRemove',slot:'weapon'}),/เต็ม/);
 p.bag.slots[79]=null;send({type:'petRemove',slot:'weapon'});
 assert.equal(p.bag.slots[79].id,'0');assert.equal(attributes(p.active).attack,7);
});
test('pet filter only collects matching loot with an active pet',()=>{
 const p={map:'field',x:20,y:20,id:'p',bag:emptyBag(),bagVersion:0,team:demoTeam()};
 const rolls=[0,0,0,.92];
 const l=createLoot(()=>{},()=>rolls.shift());
 l.drop(p,p,0);l.drop(p,p,0);
 l.action(p,{type:'filter',min:2,version:0},1);
 const cmd={type:'take',byPet:true};
 l.action(p,cmd,2);assert.equal(p.bag.slots[0],null);
 selectPet(p,p.team[0].id,3);l.action(p,cmd,3);
 assert.equal(p.bag.slots[0].tier,2);assert.equal(l.view(p,4).drops.length,1);
});
