import test from 'node:test';
import assert from 'node:assert/strict';
import {CONFIG,createWorld} from './server.mjs';
import {fresh} from './progress.mjs';
import {study} from './skills.mjs';

function setup(save=()=>{}){
  let now=Date.now(),seq=0;
  const world=createWorld(save,()=>.6,save,undefined,{saveGroup:save});
  const keys=['rally','ward','rush'];
  const [a,b,c]=['Lead','Partner','Visitor'].map(id=>{
    const info=keys.reduce((s,k)=>study(s,k).info,fresh());
    return world.join(id,{id,info});
  });
  const read=p=>world.state(p.token,now);
  const send=(p,cmd)=>world.input(p.token,{seq:++seq,...cmd},now);
  const step=ms=>world.tick(now+=ms);
  const join=p=>{
    send(a,{social:{type:'meetInvite',peer:p.id,group:read(a).social.party?.id??null}});
    send(p,{social:{type:'join',key:read(p).social.invite.key}});
  };
  join(b);
  const group=read(a).social.party.id;
  const cast=(p,key)=>send(p,{skill:{type:'cast',key,slot:keys.indexOf(key),group}});
  const stats=p=>{
    const {power,defense,mp}=read(p).progress;
    return [power,defense,mp];
  };
  function walk(p,x,steps){
    for(let i=0;i<steps;i++){send(p,{x});step(CONFIG.tickMs)}
    send(p,{});
  }
  return {a,b,c,read,send,step,join,cast,stats,walk};
}

test('rally and ward change a teammate’s actual attack, counter and physical skill without hitting the enemy on cast',()=>{
  const {a,b,c,read,send,cast,stats,walk}=setup();
  walk(b,1,20);
  cast(a,'rally');cast(a,'ward');
  assert.deepEqual(stats(a),[15,4,24]);
  assert.deepEqual(stats(b),[15,4,40]);
  assert.deepEqual(stats(c),[10,0,40]);
  assert.equal(read(c).partyVitals,null);
  const teammate=read(a).partyVitals.find(row=>row.id===b.id);
  assert.deepEqual(teammate.rally,[5,15]);
  assert.deepEqual(teammate.ward,[4,15]);
  assert.equal(read(b).monster.hp,60);
  send(b,{attack:true});
  const hit=read(b);
  assert.deepEqual([hit.monster.hp,hit.progress.hp],[45,98]);
  assert.equal(hit.skills.known.find(s=>s.key==='rush').amount,19);
  cast(b,'rush');
  assert.equal(read(b).monster.hp,26);
});

test('a second caster cannot stack or refresh a buff and the two effects expire independently',()=>{
  const {a,b,read,cast,stats,step}=setup();
  cast(a,'rally');
  step(1000);cast(a,'ward');
  step(4000);cast(b,'rally');cast(b,'ward');
  assert.deepEqual(stats(b),[15,4,40]);
  assert.deepEqual(read(b).skills.known.slice(0,2).map(s=>s.xp),[0,0]);
  step(9999);
  assert.deepEqual(stats(a),[15,4,24]);
  assert.deepEqual(stats(b),[15,4,40]);
  step(1);
  assert.deepEqual(stats(b),[10,4,40]);
  const teammate=read(a).partyVitals.find(row=>row.id===b.id);
  assert.equal(teammate.rally,undefined);
  assert.deepEqual(teammate.ward,[4,1]);
  cast(a,'rally');
  assert.deepEqual(stats(a),[10,4,24]);
  step(1000);
  assert.deepEqual(stats(b),[10,0,40]);
  step(4000);cast(a,'rally');
  assert.deepEqual(stats(b),[15,0,40]);
  assert.deepEqual(stats(a),[15,0,16]);
  assert.equal(read(a).skills.known.find(s=>s.key==='rally').xp,2);
});

test('group buffs require a second nearby party member and skip distant or off-map allies',()=>{
  const {a,b,c,cast,join,step,stats,send,walk}=setup();
  walk(b,-1,32);
  cast(a,'rally');
  assert.deepEqual(stats(a),[10,0,40]);
  join(c);
  cast(a,'rally');
  assert.deepEqual(stats(a),[15,0,32]);
  assert.deepEqual(stats(c),[15,0,40]);
  assert.deepEqual(stats(b),[10,0,40]);
  send(b,{travel:'meadow'});
  step(50);cast(a,'ward');
  assert.deepEqual(stats(b),[10,0,40]);
  assert.deepEqual(stats(c),[15,4,40]);
});

test('leaving and rejoining does not restore prior party buffs',()=>{
  const {a,b,c,cast,step,join,send,stats}=setup();
  step(900);join(c);
  cast(a,'rally');cast(a,'ward');
  assert.deepEqual(stats(b),[15,4,40]);
  send(b,{social:{type:'leave'}});
  assert.deepEqual(stats(b),[10,0,40]);
  step(900);join(b);
  assert.deepEqual(stats(b),[10,0,40]);
  assert.deepEqual(stats(c),[15,4,40]);
});

test('switching maps clears both buffs for the traveler even after a quick return',()=>{
  const {a,b,cast,send,stats}=setup();
  cast(a,'ward');cast(a,'rally');
  assert.deepEqual(stats(b),[15,4,40]);
  send(b,{travel:'town'});
  assert.deepEqual(stats(b),[10,0,40]);
  send(b,{travel:'field'});
  assert.deepEqual(stats(b),[10,0,40]);
});

test('a failed buff save does not consume mana, mastery, cooldown or publish an effect',()=>{
  let failing=true,writes=0;
  const {a,b,cast,read,stats}=setup(()=>{writes++;if(failing)throw Error('disk')});
  cast(a,'ward');
  assert.ok(writes>0);
  assert.deepEqual(stats(a),[10,0,40]);
  assert.deepEqual(stats(b),[10,0,40]);
  const record=read(a).skills.known.find(s=>s.key==='ward');
  assert.deepEqual([record.xp,record.wait],[0,0]);
  assert.deepEqual(read(b).fx,[]);
  failing=false;
  cast(a,'ward');
  assert.deepEqual(stats(a),[10,4,32]);
  assert.deepEqual(stats(b),[10,4,40]);
});

test('ward mitigates a real deer strike after team guard and rally credits only attack damage',()=>{
  const {a,b,read,send,cast,step}=setup();
  for(const p of [a,b])send(p,{travel:'meadow'});
  send(a,{hunt:{type:'mark',group:read(a).social.party.id,target:'boss'}});
  for(let i=0;i<160;i++){
    let arrived=true;
    for(const p of [a,b]){
      const s=read(p),me=s.players.find(q=>q.id===p.id);
      const x=s.hunt.x-me.x,y=s.hunt.y-me.y,d=Math.hypot(x,y);
      if(d>25){send(p,{x:x/d,y:y/d});arrived=false}
      else send(p,{});
    }
    if(arrived)break;
    step(CONFIG.tickMs);
  }
  cast(a,'ward');cast(a,'rally');
  assert.deepEqual(read(a).hunt.damage,[0,0]);
  assert.equal(read(a).hunt.guard,false);
  for(const p of [a,b])send(p,{target:read(p).hunt.id,attack:true});
  assert.equal(read(b).hunt.guard,true);
  assert.deepEqual(read(b).hunt.damage,[15,15]);
  step(1400);
  const s=read(b);
  assert.match(s.notice,/ราชันกวางจันทรา/);
  // Deer attacks last in the tick, after any nearby wolves.
  assert.equal(s.fx.filter(f=>f[5]==='hurt').at(-1)[4],6);
});
