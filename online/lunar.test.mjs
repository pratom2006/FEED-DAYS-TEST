import test from 'node:test';
import assert from 'node:assert/strict';
import {fresh} from './progress.mjs';
import {bind,cast,learnLunar,scroll,skillView,study} from './skills.mjs';
import {emptyBag} from './loot.mjs';
import {makeGear} from './gear.mjs';
import {createWorld} from './server.mjs';

const command={type:'cast',slot:0,key:'lunar'};
const master='ครูจันทร์';
function caster(role){
  const info=learnLunar(fresh(),role,role==='heir'?master:undefined);
  return {id:'mage',info,map:'meadow',x:0,y:0,bag:emptyBag()};
}

test('lunar cannot be acquired or advanced from ordinary scrolls, including solo',()=>{
  for(const [online,count] of [[false,9],[true,18]]){
    const keys=new Set();
    for(let i=0;i<1000;i++)keys.add(scroll(()=>i/1000,online).skill);
    assert.equal(keys.size,count);
    assert.ok(!keys.has('lunar'));
  }
  assert.equal(study(fresh(),'lunar'),undefined);
  const {info}=caster('heir');
  assert.equal(study(info,'lunar'),undefined);
  assert.equal(learnLunar(info,'original'),undefined);
  assert.equal(learnLunar(info,'heir','Other'),undefined);
  assert.deepEqual(info.book.known.lunar,{level:1,xp:0,ready:0,role:'heir',master});
});

test('learning lunar preserves earlier records and auto-binds only in an empty slot',()=>{
  const keys=['spark','rush','leaf','wave','star','frost','quake','dew'];
  const full=keys.reduce((info,key)=>study(info,key).info,fresh());
  const learned=learnLunar(full,'original');
  assert.notEqual(learned,full);
  assert.deepEqual(learned.book.bar,keys);
  assert.deepEqual(learned.book.known.lunar,{level:1,xp:0,ready:0,role:'original'});
  assert.equal(full.book.known.lunar,undefined);
  assert.ok(bind(learned,{slot:7,key:'lunar'}));
  assert.ok(learned.book.known.dew);
  assert.equal(learned.book.bar.length,8);
  assert.deepEqual(full.book.bar,keys);
  bind(full,{slot:2,key:null});
  const heir=learnLunar(full,'heir',master);
  assert.equal(heir.book.bar[2],'lunar');
  assert.equal(full.book.bar[2],null);
});

test('invalid lineage never grants a usable spell, even when the client supplies a role',()=>{
  for(const args of [[],['owner'],['heir'],['heir','  '],['heir',{}],['original',master]])
    assert.equal(learnLunar(fresh(),...args),undefined);
  for(const broken of [null,{}, {role:'unknown'},{role:'heir'},{role:'original',level:0}]){
    const p=caster('original');
    p.info.book.known.lunar=broken&&{level:1,xp:0,ready:0,...broken};
    const view=skillView(p.info,0);
    assert.equal(view.bar[0],null);
    assert.deepEqual(view.known,[]);
    assert.equal(bind(p.info,{slot:1,key:'lunar'}),false);
    const enemy={hp:100,x:0,y:0};
    assert.ok(cast(p,enemy,{...command,role:'original'},0).error);
    assert.deepEqual([p.info.mp,enemy.hp],[40,100]);
  }
});

test('lunar cards and damage use the same role, INT and mastery with or without a weapon',()=>{
  for(const role of ['original','heir']){
    for(const [level,int,weapon,original,heir] of [[1,0,null,40,28],[3,9,0,55,38],[4,42,15,90,63]]){
      const p=caster(role),record=p.info.book.known.lunar;
      if(weapon!==null)p.bag.equipped.weapon=makeGear(weapon,1);
      p.info.stats.INT=int;
      record.level=level;
      const card=skillView(p.info,0).known[0];
      const amount=role==='original'?original:heir;
      assert.deepEqual([card.name,card.category,card.role,card.amount,card.range,card.radius,card.mp],
        ['จันทราถล่ม','เวท',role,amount,230,135,14]);
      assert.equal(card.weapon,undefined);
      assert.ok(!('master' in card)&&!JSON.stringify(card).includes(master));
      if(level===1)assert.equal(card.cooldown,8000);
      else assert.ok(card.cooldown<8000);
      const enemy={hp:500,x:230.01,y:0};
      assert.ok(cast(p,enemy,command,0).error);
      assert.deepEqual([p.info.mp,record.ready,record.xp],[40,0,0]);
      enemy.x=230;
      const result=cast(p,enemy,{...command,role:'original',power:9999},0);
      assert.deepEqual([result.amount,result.power,result.radius,enemy.hp],[amount,amount,135,500-amount]);
      assert.deepEqual([p.info.mp,record.ready,record.xp],[26,card.cooldown,1]);
    }
  }
});

test('heir mastery and cooldown survive rebinding and run independently of other skills',()=>{
  const p=caster('heir'),enemy={hp:500,x:1,y:1};
  p.info=study(p.info,'spark').info;
  const record=p.info.book.known.lunar;
  record.xp=9;
  assert.equal(cast(p,enemy,command,1).amount,28);
  assert.deepEqual(record,{role:'heir',master,level:2,xp:0,ready:8001});
  assert.equal(cast(p,enemy,{slot:1,key:'spark'},2).amount,16);
  assert.ok(bind(p.info,{slot:7,key:'lunar'}));
  assert.ok(cast(p,enemy,{...command,slot:7},8000).error);
  assert.equal(cast(p,enemy,{...command,slot:7},8001).amount,30);
  assert.equal(record.xp,1);
  assert.equal(p.info.book.known.spark.xp,1);
  assert.equal(p.info.mp,6);
});

test('the server applies inherited damage to each nearby monster and spends MP only once',()=>{
  const w=createWorld(),now=Date.now();
  const {token}=w.join('Mage',caster('heir'),'meadow');
  const input={seq:1,target:1,skill:{...command,radius:9999,role:'original'}};
  w.input(token,input,now);
  w.input(token,input,now);
  const state=w.state(token,now);
  assert.deepEqual(state.herd.slice(0,4).map(row=>row[4]),[32,32,32,80]);
  assert.equal(state.progress.mp,26);
  assert.deepEqual(state.fx.map(row=>row[4]),[28,28,28]);
  assert.equal(state.skills.known[0].xp,1);
  assert.ok(!JSON.stringify(state.skills).includes(master));
});
