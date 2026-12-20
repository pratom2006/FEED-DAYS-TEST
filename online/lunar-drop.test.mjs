import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {CONFIG,createWorld} from './server.mjs';
import {storage} from './stable.mjs';

// Use the public walk/attack commands and the real reward transaction.
// Only the ordinary loot and unique-drop rolls consume this sequence.
function hunt(t,{full=false}={}){
  const dir=mkdtempSync(join(tmpdir(),'fd-lunar-drop-')),file=join(dir,'world.sqlite');
  const db=storage(file),sql=new DatabaseSync(file);
  t.after(()=>{sql.close();db.close();rmSync(dir,{recursive:true,force:true})});
  let now=Date.now(),seq=0,rolls=[],calls=0;
  const random=()=>rolls[calls++]??0;
  const world=createWorld(db.save,random,db.savePair,db.exchange,db);
  const names=['Lead','Killer','Far','Outsider'];
  const players=names.map(name=>{
    sql.prepare('INSERT INTO users(login) VALUES(?)').run(name);
    assert.ok(db.create(name,{slot:0,name,gender:'ชาย'}));
    const hero=db.load(name,0);
    Object.assign(hero.info.stats,{STR:600,VIT:240});
    hero.info.hp=1300;
    if(full&&name==='Lead'){
      hero.bag.slots=hero.bag.slots.map((_,i)=>({id:'fill'+i,name:'Potion',tier:1,heal:10}));
    }
    db.save(hero);
    return world.join(name,hero,'meadow');
  });
  const [lead,killer,far,outsider]=players;
  const saved=p=>db.load(names[players.indexOf(p)],0);
  const read=p=>world.state(p.token,now);
  const send=(p,cmd)=>world.input(p.token,{seq:++seq,...cmd},now);
  const tick=(ms=CONFIG.tickMs)=>world.tick(now+=ms);
  for(const p of [killer,far]){
    tick(900);
    send(lead,{social:{type:'meetInvite',peer:p.id,group:read(lead).social.party?.id??null}});
    send(p,{social:{type:'join',key:read(p).social.invite.key}});
  }
  function approach(near=[lead,killer,outsider]){
    send(lead,{hunt:{type:'mark',target:'boss',group:read(lead).social.party.id}});
    const target=read(lead).hunt.id;
    for(let i=0;i<150;i++){
      let ready=true;
      for(const p of near){
        const s=world.state(p.token,now,'0'),me=s.players.find(q=>q.id===p.id);
        const x=s.bossState[0]-me.x,y=s.bossState[1]-me.y,d=Math.hypot(x,y);
        if(d>60){send(p,{x:x/d,y:y/d});ready=false}
        else send(p,{});
      }
      if(ready)break;
      tick();
    }
    send(killer,{target});
    assert.equal(read(killer).targetInRange,true);
    assert.equal(read(killer).hunt.near,near.includes(lead)?2:1);
  }
  function respawn(){
    for(let i=0;i<6;i++){players.forEach(read);tick(10000)}
    assert.equal(read(lead).bossState[2],600);
  }
  function strike(p,values,cmd={}){
    rolls=values;calls=0;
    send(p,{attack:true,...cmd});
    assert.equal(calls,rolls.length,'unexpected number of loot rolls');
  }
  function check(owner){
    for(const p of players){
      const {lineage}=read(p);
      assert.equal(lineage.claimed??false,!!owner);
      assert.equal(lineage.scroll??false,p===owner);
      const {book}=saved(p).info;
      assert.equal(book?.lunarScroll??false,p===owner);
      assert.ok(!book?.known.lunar,'the drop still needs to be learned');
    }
  }
  return {lead,killer,far,outsider,read,send,tick,saved,sql,approach,respawn,strike,check};
}

test('a rolled egg and the unique scroll commit together, even when the scroll winner has a full bag',t=>{
  const {lead,killer,far,outsider,sql,read,saved,approach,strike,check}=hunt(t,{full:true});
  approach();
  const before=saved(lead).bag;
  // Egg chance, dragon, second egg recipient (Killer), then lunar chance
  // and second eligible recipient in killer-first order (Lead).
  const rolls=[.2,.99,.8,.049999,.5];
  sql.exec("CREATE TRIGGER fail BEFORE UPDATE ON heroes WHEN OLD.login='Lead' BEGIN SELECT RAISE(ABORT,'disk'); END");
  strike(killer,rolls);
  sql.exec('DROP TRIGGER fail');
  check();
  assert.equal(read(killer).hunt.hp,600);
  for(const p of [lead,killer]){
    assert.equal(read(p).progress.gold,0);
    assert.equal(saved(p).info.gold,0);
    assert.deepEqual(read(p).rewards,[]);
    assert.deepEqual(read(p).drops,[]);
  }
  assert.ok(!saved(killer).bag.slots.some(Boolean));
  strike(killer,rolls);
  check(lead);
  assert.deepEqual(saved(lead).bag,before);
  assert.deepEqual(saved(killer).bag.slots.filter(Boolean).map(i=>i.egg),['มังกร']);
  for(const p of [lead,killer]){
    const s=read(p);
    assert.equal(s.hunt.status,'won');
    assert.equal(s.rewards.length,1);
    assert.deepEqual([s.hunt.xp,s.hunt.gold,s.hunt.award.owner],[120,25,'Killer']);
    const {level,xp,gold}=saved(p).info;
    assert.deepEqual([level,xp,gold],[2,20,25]);
    assert.deepEqual(s.drops,[]);
  }
  for(const p of [far,outsider])assert.equal(saved(p).info.gold,0);
});

test('the 5% gate is strict, independent of an egg, and later deer kills cannot mint another scroll',t=>{
  const {lead,killer,read,saved,approach,respawn,strike,check}=hunt(t);
  approach();
  strike(killer,[.9,.05]);
  assert.equal(read(killer).hunt.status,'won');
  check();
  respawn();approach();
  strike(killer,[.9,0,.499999]);
  check(killer);
  assert.equal(read(killer).hunt.award,undefined);
  respawn();approach();
  strike(killer,[0,0,0]);
  check(killer);
  assert.equal(read(lead).hunt.status,'won');
  assert.equal(saved(lead).bag.slots[0].egg,'หมาป่า');
  assert.equal(saved(killer).info.gold,75);
});

test('a lone eligible hunter needs no recipient roll and keeps the normal ground drop',t=>{
  const {killer,approach,strike,check,read}=hunt(t);
  approach([killer]);
  strike(killer,[.2,.6,.01]);
  check(killer);
  const s=read(killer);
  assert.deepEqual([s.hunt.xp,s.hunt.gold],[240,50]);
  assert.deepEqual(s.drops.map(d=>d.name),['ไข่จิ้งจอก']);
});

test('ordinary meadow kills and the training boss never roll for the unique scroll',t=>{
  const {lead,read,send,tick,strike,check}=hunt(t);
  strike(lead,[.9],{target:1});
  assert.ok(read(lead).progress.gold>0);
  send(lead,{travel:'field'});
  for(let i=0;i<15;i++){send(lead,{x:1});tick()}
  for(let i=0;i<5;i++){
    assert.equal(read(lead).monster.boss,i===4);
    strike(lead,i===4?[0,.6]:[.9]);
    assert.equal(read(lead).monster.hp,0);
    tick(CONFIG.respawnMs);
  }
  assert.deepEqual(read(lead).drops.map(d=>d.name),['ไข่จิ้งจอก']);
  check();
});
