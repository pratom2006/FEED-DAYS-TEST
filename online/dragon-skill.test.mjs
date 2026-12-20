import test from 'node:test';
import assert from 'node:assert/strict';
import {CONFIG,createWorld} from './server.mjs';
import {demoTeam} from './stable.mjs';
import {fresh} from './progress.mjs';

function party(attack,{saveGroup,save=()=>{},strength=0,map='meadow',skillUses}={}){
  const world=createWorld(save,()=>0,undefined,undefined,{saveGroup});
  const team=demoTeam(),pet=team[0];
  Object.assign(pet,{name:'มังกร',mount:false,baseAttack:attack,skillUses});
  const a=world.join('Lead',{id:'a',team},map),info=fresh();
  info.stats.STR=strength;
  const b=world.join('Friend',{id:'b',info},map);
  let now=Date.now(),seq=0;
  const read=p=>world.state(p.token,now);
  const send=(p,cmd)=>world.input(p.token,{seq:++seq,...cmd},now);
  const tick=(ms=CONFIG.tickMs)=>world.tick(now+=ms);
  send(a,{social:{type:'meetInvite',peer:b.id,group:null}});
  send(b,{social:{type:'join',key:read(b).social.invite.key}});
  const group=read(a).social.party.id;
  function mark(target){
    if(target!=='boss')send(a,{target});
    send(a,{hunt:{type:'mark',group,target}});
    return read(a).hunt.id;
  }
  function summon(target){
    send(a,{pet:pet.id,...(target?{target}:{})});
    send(a,{skill:{type:'petAuto',petId:pet.id,enabled:true}});
  }
  function east(steps){
    for(let i=0;i<steps;i++){send(a,{x:1});send(b,{x:1});tick()}
    send(a,{});send(b,{});
  }
  function slimes(){
    const {herd}=read(a);
    return [1,2,3].map(id=>herd.find(row=>row[0]===id)?.[4]??0);
  }
  const breath=()=>read(a).fx.filter(row=>row[5]==='breath').map(row=>[row[4],row[6]]);
  return {a,b,read,send,tick,mark,summon,east,slimes,breath,time:()=>now};
}

test('breath excludes both slimes just outside 120 units at spawn',()=>{
  const {summon,tick,slimes,breath}=party(7);
  // The nearest secondary starts 92 east and 79 south (about 121 units).
  summon(1);tick();
  assert.deepEqual(slimes(),[50,60,60]);
  assert.deepEqual(breath(),[[10,120]]);
});

test('dragon checks reach, strikes normally during cooldown and breathes again at 12 seconds',()=>{
  let ready;
  const {a,read,send,tick,summon,east,slimes,breath,time}=party(7,{save:p=>{ready=p.team[0].skillReady}});
  // The patrol brings the two other slimes within 120 of slime 1.
  east(10);
  summon(2);
  tick();
  assert.deepEqual(slimes(),[60,60,60]);
  const {key,name,enabled,cooldown,wait}=read(a).companion;
  assert.deepEqual([key,name,enabled,cooldown,wait],['dragon','ลมหายใจเพลิง',true,12,0]);
  send(a,{target:1});tick();
  assert.deepEqual(slimes(),[50,53,53]);
  assert.deepEqual(breath(),[[10,120],[7,0],[7,0]]);
  assert.equal(ready,time()+12000);
  assert.equal(read(a).companion.wait,12);
  tick(1150);send(a,{});tick();
  assert.deepEqual(slimes(),[43,53,53]);
  assert.deepEqual(breath(),[]);
  assert.equal(ready,time()+10800);
  tick(10799);
  assert.ok(read(a).companion.wait>0);
  send(a,{});tick(1);
  assert.deepEqual(slimes(),[33,46,46]);
  assert.equal(read(a).companion.wait,12);
});

test('a failed triple kill restores every slime, the pet and the item queue before one retry',()=>{
  let attempts=0;
  const {a,b,read,tick,mark,summon,east,slimes,breath}=party(70,{skillUses:2,saveGroup(){
    if(++attempts===1)throw Error('disk');
  }});
  east(10);
  mark(3);summon(1);
  const before=read(a).team;
  tick();
  assert.equal(attempts,1);
  assert.deepEqual(slimes(),[60,60,60]);
  assert.deepEqual(read(a).team,before);
  assert.equal(read(a).companion.wait,0);
  assert.equal(read(a).companion.xp,2);
  assert.doesNotMatch(read(a).notice,/ลมหายใจเพลิง/);
  assert.deepEqual(read(a).hunt.damage,[0,0]);
  assert.deepEqual(read(a).reactions,[]);
  assert.deepEqual(breath(),[]);
  for(const s of [read(a),read(b)]){
    assert.deepEqual([s.progress.gold,s.progress.xp,s.bagVersion],[0,0,0]);
    assert.deepEqual(s.rewards,[]);
    assert.deepEqual(s.drops,[]);
  }
  tick();
  const lead=read(a),friend=read(b),pet=lead.team[0];
  assert.equal(attempts,2);
  assert.deepEqual(slimes(),[0,0,0]);
  assert.deepEqual(breath(),[[60,120],[60,0],[60,0]]);
  assert.deepEqual([pet.level,pet.xp,pet.points],[2,10,2]);
  assert.deepEqual([lead.companion.level,lead.companion.xp,lead.companion.goal],[2,0,5]);
  assert.match(lead.notice,/ลมหายใจเพลิง.*Lv. 2.*EXP/);
  assert.doesNotMatch(friend.notice,/ลมหายใจเพลิง/);
  assert.equal(lead.companion.wait,12);
  assert.deepEqual([lead.hunt.id,lead.hunt.status,lead.hunt.damage],[3,'won',[60,0]]);
  // Slime 3 is closer to the primary than slime 2, so it gets loot turn two.
  assert.deepEqual([lead.hunt.xp,lead.hunt.gold,lead.hunt.award.owner],[13,2,'Friend']);
  assert.deepEqual([lead,friend].map(s=>[s.progress.xp,s.progress.gold,s.bagVersion,s.rewards.length]),
    [[39,8,1,3],[36,7,1,3]]);
  const items=[lead,friend].map(s=>s.bag.slots.filter(Boolean));
  assert.deepEqual(items.map(list=>list.length),[2,1]);
  assert.equal(new Set(items.flat().map(item=>item.id)).size,3);
});

test('trained breath boosts only the primary hit and awards one use across three targets',()=>{
  const {a,read,tick,summon,east,slimes,breath}=party(7,{skillUses:8});
  east(10);summon(1);tick();
  const c=read(a).companion;
  assert.deepEqual([c.level,c.xp,c.goal,c.wait],[3,1,7,12]);
  assert.match(c.description,/150% บวกอีก 2 หน่วย/);
  assert.deepEqual(slimes(),[48,53,53]);
  assert.deepEqual(breath(),[[12,120],[7,0],[7,0]]);
});

test('a marked secondary can die alone and award only the HP it had left',()=>{
  const {a,b,read,send,tick,mark,summon,east,slimes}=party(11,{strength:40});
  east(25);
  mark(3);
  send(b,{target:3,attack:true});
  assert.deepEqual(slimes(),[60,60,10]);
  summon(1);tick();
  assert.deepEqual(slimes(),[44,49,0]);
  const s=read(a);
  assert.deepEqual(s.hunt.damage,[10,50]);
  assert.equal(s.hunt.status,'won');
  assert.equal(s.target,1);
  assert.deepEqual([s.progress.xp,read(b).progress.xp,s.team[0].xp],[13,12,10]);
  assert.equal(s.rewards.length,1);
});

test('only two of three nearby wolves are hit and pet damage cannot activate boss guard',()=>{
  const {a,b,mark,send,tick,summon,read,breath}=party(7);
  const target=mark('boss');
  // Draw a pack into the deer's reach using ordinary movement.
  for(const [x,y] of [[802,635],[912,535]]){
    for(let i=0;i<160;i++){
      let arrived=true;
      for(const p of [a,b]){
        const me=read(p).players.find(q=>q.id===p.id);
        const dx=x-me.x,dy=y-me.y,d=Math.hypot(dx,dy);
        if(d>7){send(p,{x:dx/d,y:dy/d});arrived=false}
        else send(p,{});
      }
      if(arrived)break;
      tick();
    }
  }
  for(let i=0;i<15;i++)tick();
  const wolves=()=>{
    const {herd,hunt}=read(a);
    return herd.filter(([,kind,x,y])=>kind===2&&Math.hypot(x-hunt.x,y-hunt.y)<120)
      .map(row=>row[4]).sort((x,y)=>x-y);
  };
  assert.deepEqual(wolves(),[110,110,110]);
  send(b,{target,attack:true});
  summon(target);tick();
  assert.deepEqual(wolves(),[103,103,110]);
  assert.deepEqual(breath(),[[10,120],[7,0],[7,0]]);
  assert.deepEqual(read(a).hunt.damage,[10,10]);
  assert.equal(read(a).hunt.guard,false);
  send(a,{attack:true});
  assert.equal(read(b).hunt.guard,true);
});

test('the training target takes only the primary hit without an area effect',()=>{
  const {a,read,tick,summon,east,breath}=party(7,{map:'field'});
  east(15);summon();tick();
  assert.equal(read(a).monster.hp,50);
  assert.deepEqual(breath(),[[10,0]]);
});
