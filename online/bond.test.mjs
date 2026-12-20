import test from 'node:test';
import assert from 'node:assert/strict';
import {bondView,bondReward,validBond} from './bond.mjs';
import {attributes,train} from './pets.mjs';
import {demoTeam,selectPet,RECOVERY,fight} from './stable.mjs';
import {startRest,restPet} from './care.mjs';

test('every milestone has one cumulative bonus, separate from gear, level and talent',()=>{
 const pet={level:3,str:2,vit:1,talent:'พลังชีวิต',gear:{weapon:{},armor:{}}};
 const base=attributes(pet);
 assert.deepEqual([base.maxHP,base.attack,base.defense],[49,12,2]);
 for(const [points,rank,name,hp,attack,next] of [
   [0,1,'เริ่มรู้จัก',0,0,5],[4,1,'เริ่มรู้จัก',0,0,5],[5,2,'คุ้นเคย',2,0,20],
   [19,2,'คุ้นเคย',2,0,20],[20,3,'ไว้ใจ',2,1,50],[49,3,'ไว้ใจ',2,1,50],
   [50,4,'สนิทสนม',5,1,100],[99,4,'สนิทสนม',5,1,100],[100,5,'คู่ใจ',5,2,null]
 ]){
   const animal={...pet,bond:points},view=bondView(animal),a=attributes(animal);
   assert.deepEqual([view.points,view.rank,view.name,view.maxHP,view.attack,view.next?.points??null],
     [points,rank,name,hp,attack,next]);
   assert.deepEqual(a,{...base,maxHP:base.maxHP+hp,attack:base.attack+attack});
 }
 for(const bond of [undefined,null,'5',-1,1.5,101,Infinity]){
   assert.equal(validBond(bond),false);
   assert.deepEqual(attributes({...pet,bond}),base);
 }
});

test('a boss at a level and bond boundary keeps full HP, no repeat bonus or gain beyond the cap',()=>{
 const team=demoTeam(),owner={team,active:team[0]};
 train(owner.active,true);
 const reward=bondReward(owner,5);
 assert.equal(owner.active.hp,32);
 assert.equal(owner.active.bond,undefined);
 Object.assign(owner,reward.changes);
 assert.equal(owner.active,owner.team[0]);
 assert.equal(owner.active.hp,34);
 assert.equal(owner.active.hp,attributes(owner.active).maxHP);
 assert.match(reward.promotion,/คุ้นเคย/);
 for(let i=0;i<19;i++)Object.assign(owner,bondReward(owner,5).changes);
 assert.deepEqual([owner.active.hp,owner.active.level,owner.active.bond],[37,2,100]);
 assert.equal(bondReward(owner,5),undefined);
 assert.equal(attributes(owner.active).maxHP,37);
});

test('a bonded mount keeps its bonus after the full recovery wait and rests using the increased max HP',()=>{
 const team=demoTeam(),horse=team[2],now=10000;
 const owner={team,active:horse,x:0,y:0,inputAt:now,nextHit:0};
 Object.assign(horse,{hp:4,bond:100});
 const enemy={x:0,y:0,hp:100};
 assert.ok(fight(owner,enemy,now));
 assert.equal(enemy.hp,92);
 assert.equal(owner.active,null);
 assert.equal(selectPet(owner,horse.id,now+RECOVERY-1),false);
 assert.ok(selectPet(owner,horse.id,now+RECOVERY));
 assert.deepEqual([owner.active.hp,owner.active.bond],[35,100]);
 owner.map='town';owner.active.hp=30;
 startRest(owner,now+RECOVERY);
 restPet(owner,now+RECOVERY+5000,()=>{});
 assert.equal(owner.active.hp,34);
 assert.equal(owner.active,owner.team[2]);
});
