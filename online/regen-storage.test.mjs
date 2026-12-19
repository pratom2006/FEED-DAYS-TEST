import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createWorld} from './server.mjs';
import {study} from './skills.mjs';
import {storage} from './stable.mjs';

function squad(t,last=[70,20]){
  const dir=mkdtempSync(join(tmpdir(),'fd-regen-')),file=join(dir,'party.sqlite');
  let db=storage(file),world,players,group,now=Date.now(),seq=0;
  const sql=new DatabaseSync(file);
  t.after(()=>{sql.close();db.close();rmSync(dir,{recursive:true,force:true})});
  sql.exec("INSERT INTO users(login) VALUES('team')");
  const keys=['renew','spring'];
  const start=[[40,40],[50,10],last];
  const saved=()=>start.map((_,i)=>db.load('team',i));
  start.forEach(([hp,mp],slot)=>{
    db.create('team',{slot,name:'Regen'+slot,gender:'หญิง'});
    const hero=db.load('team',slot);
    Object.assign(hero.info,{hp,mp});
    if(slot===0)for(const key of keys)hero.info=study(hero.info,key).info;
    db.save(hero);
  });
  const read=p=>world.state(p.token,now);
  const send=(p,cmd)=>world.input(p.token,{seq:++seq,...cmd},now);
  function connect(){
    world=createWorld(db.save,Math.random,db.savePair,db.exchange,db);
    players=saved().map(hero=>world.join(hero.name,hero,'meadow'));
    for(const p of players)read(p);
    const [a,...friends]=players;
    for(const friend of friends){
      now+=900;
      send(a,{social:{type:'meetInvite',group:read(a).social.party?.id??null,peer:friend.id}});
      send(friend,{social:{type:'join',key:read(friend).social.invite.key}});
    }
    group=read(a).social.party.id;
    send(a,{target:1});
    send(a,{hunt:{type:'mark',group,target:1}});
    assert.equal(read(a).hunt.near,3);
  }
  connect();
  function restart(){
    for(const p of players)world.leave(p.token);
    db.close();
    db=storage(file);
    connect();
  }
  function check(expected){
    assert.deepEqual(players.map(p=>{const {hp,mp}=read(p).progress;return [hp,mp]}),expected);
    assert.deepEqual(saved().map(({info})=>[info.hp,info.mp]),expected);
  }
  const cast=key=>{
    send(players[0],{skill:{type:'cast',group,key,slot:keys.indexOf(key)}});
    return now;
  };
  return {sql,cast,restart,check,view:()=>read(players[0]),tick:()=>world.tick(now+=2000),
    records:()=>saved().map(hero=>hero.info)};
}

test('SQLite restores capped HP and MP, mastery and cooldowns without resuming a partial spell',t=>{
  const {cast,tick,check,view,records,restart}=squad(t,[98,39]);
  const at=cast('renew');
  cast('spring');
  check([[40,16],[50,10],[98,39]]);
  tick();
  check([[45,16],[55,12],[100,40]]);
  assert.deepEqual(view().hunt.support[0],[7,3,0]);
  tick();
  const partial=[[50,16],[60,14],[100,40]];
  check(partial);
  assert.deepEqual(view().hunt.support[0],[12,5,0]);
  const committed=records();
  for(const key of ['renew','spring']){
    const skill=committed[0].book.known[key];
    assert.equal(skill.ready,at+20000);
    assert.equal(skill.xp,1);
  }
  restart();
  check(partial);
  assert.ok(view().skills.known.every(card=>card.wait>0));
  for(const v of view().partyVitals)assert.ok(!v.renew&&!v.spring);
  cast('renew');cast('spring');
  for(let i=0;i<4;i++)tick();
  check(partial);
  assert.deepEqual(records(),committed);
  assert.equal(view().hunt.support,undefined);
});

test('a rejected SQLite cast cannot leave a free timer, spend MP or start a cooldown',t=>{
  const {sql,cast,tick,check,view,records}=squad(t);
  const original=records();
  sql.exec("CREATE TRIGGER fail BEFORE UPDATE ON heroes WHEN OLD.slot=0 BEGIN SELECT RAISE(ABORT,'disk'); END");
  cast('renew');
  sql.exec('DROP TRIGGER fail');
  tick();
  check([[40,40],[50,10],[70,20]]);
  assert.deepEqual(records(),original);
  assert.equal(view().hunt.support,undefined);
  assert.equal(view().skills.known.find(s=>s.key==='renew').wait,0);
  cast('renew');
  tick();
  check([[45,28],[55,10],[75,20]]);
  assert.equal(records()[0].book.known.renew.xp,1);
});

for(const key of ['renew','spring']){
  test('SQLite abort rolls back every recipient of a '+key+' pulse and stops future pulses',t=>{
    const {sql,cast,tick,check,view,records}=squad(t);
    cast(key);
    tick();
    const first=key==='renew'?[[45,28],[55,10],[75,20]]:[[40,28],[50,12],[70,22]];
    const credit=key==='renew'?[10,0,0]:[0,4,0];
    check(first);
    assert.deepEqual(view().hunt.support[0],credit);
    const committed=records();
    // Fail on the last teammate, after SQLite has already updated an earlier row.
    sql.exec("CREATE TRIGGER fail BEFORE UPDATE ON heroes WHEN OLD.slot=2 BEGIN SELECT RAISE(ABORT,'disk'); END");
    tick();
    sql.exec('DROP TRIGGER fail');
    check(first);
    assert.deepEqual(view().hunt.support[0],credit);
    for(const v of view().partyVitals)assert.ok(!v[key]);
    for(let i=0;i<4;i++)tick();
    check(first);
    assert.deepEqual(view().hunt.support[0],credit);
    assert.deepEqual(records(),committed);
  });
}
