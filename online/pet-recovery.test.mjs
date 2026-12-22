import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorld} from './server.mjs';
import {demoTeam} from './stable.mjs';
import {emptyBag} from './loot.mjs';
import {petPotion,potion,putItem,itemUnits} from './commerce.mjs';
import {fresh} from './progress.mjs';

function scene({map='meadow',pet={},bottles=2,save,info=fresh(),saveGroup,random=()=>.9}={}){
  const team=demoTeam(),bag=emptyBag(),world=createWorld(save,random,undefined,undefined,{saveGroup});
  Object.assign(team[0],{hp:12},pet);
  team[2].hp=8;
  bag.slots[0]={...potion,id:'owner'};
  for(let i=1;i<=bottles;i++)putItem(bag.slots,{...petPotion,id:'dose'+i});
  const {token}=world.join('Owner',{id:'a',team,bag,info},map);
  let now=Date.now(),seq=0;
  const read=(who=token)=>world.state(who,now);
  const send=(cmd,who=token)=>world.input(who,{seq:++seq,...cmd},now);
  function step(ms,cmd={}){
    now+=ms;
    if(cmd)send(cmd);
    world.tick(now);
    return read();
  }
  const wolf=team[0].id,horse=team[2].id;
  return {world,send,step,read,wolf,horse};
}
const heals=s=>s.fx.filter(f=>f[5]==='petHeal').map(f=>f[4]);
const items=s=>s.bag.slots.flatMap(itemUnits).map(i=>i.id);
const hp=s=>s.team.map(p=>p.hp);

test('auto care checks exact post-hit HP, caps the dose and never drinks an owner potion',()=>{
  for(const [start,expected,used] of [[21,16,false],[20,30,true],[12,27,true]]){
    const {send,step,read,wolf}=scene({pet:{hp:start}});
    send({pet:wolf});
    send({skill:{type:'petCare',petId:wolf,threshold:50}});
    assert.equal(read().team[0].hp,start);
    const s=step(0);
    assert.equal(s.team[0].hp,expected);
    assert.equal(s.progress.hp,100);
    assert.deepEqual(heals(s),used?[expected-start+5]:[]);
    assert.deepEqual(items(s),used?['owner','dose2']:['owner','dose1','dose2']);
    assert.equal(s.bagVersion,Number(used));
    assert.equal(s.companion.potionWait,used?5:0);
  }
});

test('automatic care waits for another injury even when its five-second cooldown expires',()=>{
  const {send,step,horse}=scene();
  send({pet:horse});
  send({skill:{type:'petCare',petId:horse,threshold:90}});
  const hit=step(0);
  assert.deepEqual(hp(hit),[12,30,23]);
  const blocked=step(4999);
  assert.deepEqual([blocked.team[2].hp,blocked.companion.potionWait,blocked.bagVersion],[18,1,1]);
  const ready=step(1);
  assert.deepEqual([ready.team[2].hp,ready.companion.potionWait,ready.bagVersion],[18,0,1]);
  const next=step(1199);
  assert.deepEqual([next.team[2].hp,next.companion.potionWait,next.bagVersion],[30,5,2]);
  assert.deepEqual(items(next),['owner']);
});

test('manual and automatic doses share one deadline and use the animal’s actual max HP',()=>{
  const {send,step,read,wolf}=scene({pet:{baseHP:60,autoPotion:50},bottles:3});
  const give=(dose,version)=>send({inventory:{type:'petPotion',petId:wolf,from:1,id:'dose'+dose,version}});
  send({pet:wolf});
  give(1,0);
  const sameTick=step(0);
  assert.deepEqual([sameTick.team[0].hp,sameTick.bagVersion],[27,1]);
  const ready=step(5000);
  assert.deepEqual([ready.team[0].hp,ready.bagVersion,heals(ready)],[42,2,[20]]);
  give(3,2);
  assert.deepEqual(items(read()),['owner','dose3']);
  assert.equal(read().team[0].hp,42);
});

test('disabled, empty and killing-blow cases consume nothing and start no cooldown',()=>{
  for(const opt of [{},{pet:{autoPotion:90},bottles:0},{pet:{autoPotion:90,baseAttack:60}}]){
    const {step,wolf,read}=scene(opt);
    const initial=items(read());
    const s=step(0,{pet:wolf});
    assert.equal(s.team[0].hp,opt.pet?.baseAttack?12:7);
    assert.deepEqual(items(s),initial);
    assert.deepEqual([s.bagVersion,s.companion.potionWait,heals(s)],[0,0,[]]);
  }
});

test('lethal retaliation skips auto care and town recovery cannot shorten a ten-minute defeat',()=>{
  const {step,send,wolf}=scene({pet:{hp:5,autoPotion:90}});
  const lost=step(0,{pet:wolf});
  assert.deepEqual([lost.companion,lost.team[0].wait,lost.team[0].hp],[null,600,0]);
  send({travel:'town'});
  step(5000);
  const early=step(594999,{pet:wolf});
  assert.deepEqual([early.companion,early.team[0].wait,early.team[0].hp],[null,1,0]);
  const back=step(1,{pet:wolf});
  assert.deepEqual([back.companion.petId,back.team[0].hp,back.bagVersion],[wolf,30,0]);
  assert.deepEqual(items(back),['owner','dose1','dose2']);
});

test('a failed automatic dose rolls back the attack, HP, bag and cooldown before one retry',()=>{
  let attempts=0;
  const {step,send,read,wolf}=scene({pet:{autoPotion:50},save:p=>{
    if(p.operation==='petPotion'&&++attempts===1)throw Error('disk');
  }});
  send({pet:wolf});
  const before=read(),failed=step(0);
  assert.equal(attempts,1);
  assert.deepEqual(failed.team,before.team);
  assert.deepEqual(failed.companion,before.companion);
  assert.deepEqual(failed.bag,before.bag);
  assert.deepEqual([failed.herd[0][4],failed.bagVersion,failed.fx],[60,0,[]]);
  const ok=step(50);
  assert.equal(attempts,2);
  assert.deepEqual([ok.herd[0][4],ok.team[0].hp,ok.bagVersion,heals(ok)],[54,27,1,[20]]);
});

function dragon(xp,options){
  const info=fresh();info.stats.STR=40;
  const pet={name:'มังกร',baseAttack:11,autoSkill:true,autoPotion:50,xp};
  const {world,step,send,read,wolf}=scene({pet,info,...options});
  let ally;
  if(options.saveGroup){
    ally=world.join('Friend',{id:'b'},'meadow');
    send({social:{type:'meetInvite',peer:ally.id,group:null}});
    send({social:{type:'join',key:read(ally.token).social.invite.key}},ally.token);
  }
  // Weaken the secondary target so the pet takes damage and earns XP in one hit.
  for(let i=0;i<25;i++)step(50,{x:1});
  send({target:3,attack:true});
  assert.equal(read().herd.find(m=>m[0]===3)[4],10);
  send({pet:wolf,target:1});
  return {step,read,ally};
}

test('a dragon secondary kill keeps the heal in the reward save and skips it on level-up',()=>{
  for(const xp of [0,10]){
    const writes=[];
    const {step}=dragon(xp,{save:p=>{
      writes.push([p.operation,p.team[0].hp,p.bag.slots[1]?.id]);
    }});
    writes.length=0;
    const s=step(50);
    assert.equal(s.progress.xp,25);
    assert.deepEqual(writes,[xp?['reward',32,'dose1']:['reward',27,'dose2']]);
    assert.deepEqual([s.team[0].hp,s.bagVersion,heals(s)],xp?[32,0,[]]:[27,1,[20]]);
  }
});

test('party loot and auto care roll back and then publish a single bag revision together',()=>{
  let attempts=0;
  const {step,read,ally}=dragon(0,{random:()=>0,saveGroup(){
    if(++attempts===1)throw Error('disk');
  }});
  const before=read(),failed=step(50);
  assert.equal(attempts,1);
  assert.deepEqual(failed.bag,before.bag);
  assert.deepEqual(failed.team,before.team);
  assert.deepEqual([failed.bagVersion,failed.companion.potionWait,heals(failed)],[0,0,[]]);
  assert.equal(read(ally.token).progress.xp,0);
  const s=step(50);
  assert.equal(attempts,2);
  assert.deepEqual([s.progress.xp,read(ally.token).progress.xp],[13,12]);
  assert.deepEqual([s.team[0].hp,s.bagVersion,heals(s)],[27,1,[20]]);
  assert.deepEqual(s.bag.slots.filter(Boolean).map(i=>i.name).sort(),
    [potion.name,petPotion.name,'วุ้นสไลม์'].sort());
});

test('town rest heals only the active pet every five seconds, rounds up and stops at max HP',()=>{
  let writes=0;
  const {step,read,send,wolf}=scene({map:'town',pet:{baseHP:31,hp:26,autoPotion:90},
    save:p=>{if(p.operation==='petRest')writes++}});
  send({pet:wolf});
  assert.equal(read().companion.restWait,5);
  const waiting=step(4999);
  assert.deepEqual([hp(waiting),waiting.companion.restWait],[[26,30,8],1]);
  assert.deepEqual(hp(step(1)),[30,30,8]);
  assert.deepEqual(hp(step(5000)),[31,30,8]);
  const full=step(5000);
  assert.deepEqual([writes,full.companion.restWait,full.bagVersion],[2,0,0]);
  assert.deepEqual(items(full),['owner','dose1','dose2']);
});

test('switching companions or leaving town starts a fresh rest period without field healing',()=>{
  const {step,send,wolf,horse}=scene({map:'town'});
  send({pet:wolf});
  step(4900);
  send({pet:horse});
  assert.deepEqual(hp(step(4999)),[12,30,8]);
  assert.deepEqual(hp(step(1)),[12,30,11]);
  step(4900);
  send({travel:'field'}); // Training target is out of range at spawn.
  const outside=step(6000);
  assert.deepEqual([hp(outside),outside.companion.restWait],[[12,30,11],0]);
  send({travel:'town'});
  assert.deepEqual(hp(step(4999)),[12,30,11]);
  assert.deepEqual(hp(step(1)),[12,30,14]);
});

test('a stale client gets no town recovery ticks',()=>{
  const {step,send,wolf}=scene({map:'town'});
  send({pet:wolf});
  assert.equal(step(5000,null).team[0].hp,12);
  assert.equal(step(10000,null).team[0].hp,12);
});

test('town rest publishes nothing after a failed save and retries after five seconds',()=>{
  let attempts=0;
  const {step,send,wolf}=scene({map:'town',save:p=>{
    if(p.operation==='petRest'&&++attempts===1)throw Error('disk');
  }});
  send({pet:wolf});
  assert.equal(step(5000).team[0].hp,12);
  assert.equal(attempts,1);
  assert.equal(step(4999).team[0].hp,12);
  assert.equal(step(1).team[0].hp,15);
  assert.equal(attempts,2);
});
