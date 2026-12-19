import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {CONFIG,createWorld} from './server.mjs';
import {fresh} from './progress.mjs';
import {study} from './skills.mjs';
import {storage} from './stable.mjs';

const spells=['mend','bloom','flow'];
function team(stats,{map='field',db}={}){
  let now=Date.now(),seq=0;
  const w=createWorld(db?.save,Math.random,db?.savePair,db?.exchange,db);
  const read=p=>w.state(p.token,now);
  function send(p,cmd){
    const packet={seq:++seq,...cmd};
    w.input(p.token,packet,now);
    return packet;
  }
  const tick=(dt=CONFIG.tickMs)=>w.tick(now+=dt);
  const members=stats.map(({hp=100,mp=40,int=0},i)=>{
    const name='Player'+i;
    if(db)db.create('party',{slot:i,name,gender:'หญิง'});
    const hero=db?.load('party',i)??{id:name,name};
    let info=fresh();
    info.hp=hp;info.mp=mp;info.stats.INT=int;
    if(!i)for(const key of spells)info=study(info,key).info;
    hero.info=info;
    if(db)db.save(hero);
    return w.join(name,hero,map);
  });
  const [caster]=members;
  function invite(peer){
    tick(900);
    send(caster,{social:{type:'meetInvite',group:read(caster).social.party?.id??null,peer:peer.id}});
    send(peer,{social:{type:'join',key:read(peer).social.invite.key}});
  }
  for(const member of members.slice(1))invite(member);
  const group=read(caster).social.party?.id;
  const cast=(key,ally,opts={})=>send(caster,{skill:{type:'cast',slot:spells.indexOf(key),key,group,ally:ally?.id,...opts}});
  const card=key=>read(caster).skills.known.find(s=>s.key===key);
  const resources=()=>members.map(p=>{const {hp,mp}=read(p).progress;return [hp,mp]});
  return {w,members,read,send,tick,invite,cast,card,resources};
}

test('mend heals only the selected ally, preserves enemy lock and checks cooldown on retries',()=>{
  const {members:[a,b,c],send,cast,card,read,resources,tick}=team([{hp:51,int:4},{hp:25},{hp:42}],{map:'meadow'});
  send(a,{target:1});
  const before=read(a);
  assert.equal(before.target,1);
  const packet=cast('mend',b);
  assert.deepEqual(resources(),[[51,34],[55,40],[42,40]]);
  assert.equal(read(a).target,1);
  assert.deepEqual(read(a).herd,before.herd);
  assert.equal(card('mend').xp,1);
  assert.ok(card('mend').wait>0);
  send(a,packet);
  cast('mend',c);
  assert.deepEqual(resources(),[[51,34],[55,40],[42,40]]);
  tick(card('mend').cooldown);
  send(a,packet);
  assert.deepEqual(resources(),[[51,34],[55,40],[42,40]]);
  cast('mend',c);
  assert.deepEqual(resources(),[[51,28],[55,40],[72,40]]);
  assert.equal(card('mend').xp,2);
});

test('bloom heals eligible teammates once, including the caster, and caps each HP independently',()=>{
  const {w,members:[a,b,c,d,e],send,read,cast,card,resources,tick}=team([{hp:40,int:3},{hp:92},{hp:30},{hp:40},{hp:50}]);
  const guest=w.join('Guest',{id:'Guest',info:{...fresh(),hp:1}});
  send(d,{travel:'town'});
  for(let i=0;i<42;i++){send(e,{x:1});tick()}
  send(e,{});
  cast('bloom');
  assert.deepEqual(resources(),[[61,30],[100,40],[51,40],[40,40],[50,40]]);
  assert.equal(read(guest).progress.hp,1);
  assert.equal(card('bloom').xp,1);
  assert.equal(read(a).monster.hp,CONFIG.monsterHP);
  assert.ok(card('bloom').wait>0);
});

test('flow transfers at most 10 MP, pays the full cost and respects the recipient INT cap',()=>{
  for(const [initial,expected] of [[5,15],[49,52]]){
    const {members:[a,b],cast,card,resources,send}=team([{int:20},{mp:initial,int:4}]);
    const packet=cast('flow',b);
    send(a,packet);cast('flow',b);
    assert.deepEqual(resources(),[[100,30],[100,expected]]);
    assert.equal(card('flow').xp,1);
    assert.ok(card('flow').wait>0);
  }
});

test('invalid ally, nonmember, stale slot, missing group and obsolete party id spend no resources',()=>{
  const {w,members:[a,b],send,read,cast,invite,resources}=team([{hp:70,mp:20},{hp:20,mp:2}]);
  const guest=w.join('Guest',{id:'Guest',info:{...fresh(),hp:11,mp:2}});
  const stale=read(a).social.party.id;
  const before=read(a).skills;
  for(const key of ['mend','flow']){
    for(const target of [undefined,a,guest,{id:'absent'}])cast(key,target);
    cast(key,b,{slot:7});
    cast(key,b,{group:undefined});
    cast(key,b,{group:'wrong'});
  }
  send(b,{social:{type:'leave'}});cast('mend',b);cast('bloom');
  send(a,{social:{type:'leave'}});invite(b);
  assert.notEqual(read(a).social.party.id,stale);
  for(const key of spells)cast(key,b,{group:stale});
  assert.deepEqual(read(a).skills,before);
  assert.deepEqual(resources(),[[70,20],[20,2]]);
  assert.equal(read(guest).progress.hp,11);
  assert.equal(read(guest).progress.mp,2);
});

test('support rejects full targets, insufficient mana, different maps, town and expired members',()=>{
  for(const mode of ['full','low MP','other map','town','offline']){
    const {members:[a,b],cast,send,tick,read,resources}=team(mode==='full'?[{},{}]:[{hp:65,mp:mode==='low MP'?5:40},{hp:15,mp:0}]);
    if(mode==='other map'||mode==='town')send(b,{travel:'town'});
    if(mode==='town')send(a,{travel:'town'});
    if(mode==='offline'){tick(8000);read(a);tick(7001)}
    const before=resources(),skills=read(a).skills;
    for(const key of spells)cast(key,key==='bloom'?undefined:b);
    assert.deepEqual(resources(),before,mode);
    assert.deepEqual(read(a).skills,skills,mode);
  }
});

test('mend, flow and bloom use the current server positions at the 250-unit range boundary',()=>{
  const {members:[a,b],cast,send,tick,read,resources}=team([{hp:50},{hp:10,mp:0}]);
  // Starting distance 52, plus 30 steps of 6.75 -> 254.5. One step back -> 247.75.
  for(let i=0;i<30;i++){send(b,{x:-1});tick()}
  const before=read(a).skills;
  cast('mend',b);cast('bloom');cast('flow',b);
  assert.deepEqual(resources(),[[50,40],[10,0]]);
  assert.deepEqual(read(a).skills,before);
  send(b,{x:1});tick();
  cast('mend',b);cast('bloom');cast('flow',b);
  assert.deepEqual(resources(),[[68,14],[54,10]]);
});

test('failed group commit restores all players and mastery, then a single retry survives a fresh database read',t=>{
  const dir=mkdtempSync(join(tmpdir(),'fd46-')),path=join(dir,'support.sqlite');
  const db=storage(path),sql=new DatabaseSync(path);
  t.after(()=>{sql.close();db.close();rmSync(dir,{recursive:true,force:true})});
  sql.exec("INSERT INTO users(login) VALUES('party')");
  const {members:[a,b,c],cast,read,send,resources}=team([{hp:20},{hp:32},{hp:64}],{db});
  const saved=()=>[0,1,2].map(i=>db.load('party',i).info);
  const initial=saved(),skills=read(a).skills;
  sql.exec("CREATE TRIGGER fail BEFORE UPDATE ON heroes WHEN OLD.slot=2 BEGIN SELECT RAISE(ABORT,'disk'); END");
  const failed=cast('bloom');
  assert.deepEqual(resources(),[[20,40],[32,40],[64,40]]);
  assert.deepEqual(read(a).skills,skills);
  for(const p of [a,b,c])assert.deepEqual(read(p).fx,[]);
  assert.deepEqual(saved(),initial);
  sql.exec('DROP TRIGGER fail');
  send(a,failed);
  assert.deepEqual(saved(),initial);
  const success=cast('bloom');send(a,success);
  assert.deepEqual(resources(),[[38,30],[50,40],[82,40]]);
  const records=saved();
  assert.deepEqual(records.map(i=>[i.hp,i.mp]),resources());
  assert.equal(records[0].book.known.bloom.xp,1);
  assert.ok(records[0].book.known.bloom.ready>0);
});
