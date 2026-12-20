import test from 'node:test';
import assert from 'node:assert/strict';
import {CONFIG,createWorld} from './server.mjs';
import {fresh} from './progress.mjs';
import {study} from './skills.mjs';

function field({save=()=>{},hp=100,caster=fresh()}={}){
  const world=createWorld(save,()=>.9,save,undefined,{saveGroup:save});
  let now=Date.now(),seq=0;
  const a=world.join('Lead',{id:'a',info:caster});
  const b=world.join('Friend',{id:'b',info:{...fresh(),hp}});
  const c=world.join('Visitor',{id:'c',info:fresh()});
  const read=p=>world.state(p.token,now);
  const send=(p,cmd)=>world.input(p.token,{seq:++seq,...cmd},now);
  const advance=ms=>now+=ms;
  const tick=(ms=CONFIG.tickMs)=>world.tick(advance(ms));
  const x=p=>read(p).players.find(q=>q.id===p.id).x;
  function walk(p,steps,direction=1){
    for(let i=0;i<steps;i++){send(p,{x:direction});tick()}
    send(p,{});
  }
  send(a,{social:{type:'meetInvite',peer:b.id,group:null}});
  send(b,{social:{type:'join',key:read(b).social.invite.key}});
  const group=read(a).social.party.id;
  const practice=(p,enabled,cleanse=false)=>send(p,{skill:{type:'practice',group,enabled,cleanse}});
  const drill=(p,status,extra)=>send(p,{skill:{type:'drill',group,status,...extra}});
  const cast=(p,key='cleanse',slot=4)=>send(p,{skill:{type:'cast',group,key,slot,practice:true}});
  const status=p=>read(p).progress.ailments;
  const fx=(p,kind)=>read(p).fx.filter(f=>f[5]===kind).map(f=>f[4]);
  practice(a,true,true);
  practice(b,true);
  return {a,b,c,read,send,advance,tick,x,walk,practice,drill,cast,status,fx};
}

test('both practice kits confine valid drills to the user, current group and field',()=>{
  const {a,b,c,read,send,practice,drill,status}=field();
  for(const type of ['constructor','__proto__','unknown',['root'],null])drill(b,type);
  drill(b,'root',{group:'old'});
  drill(c,'poison');
  assert.deepEqual([status(a),status(b),status(c)],[undefined,undefined,undefined]);
  drill(b,'root',{ally:a.id,duration:99999});
  assert.equal(status(a),undefined);
  drill(a,'slow',{ally:c.id});
  assert.equal(status(c),undefined);
  assert.deepEqual(read(a).partyVitals.map(row=>row.ailments),[{slow:4},{root:4}]);
  assert.equal(read(c).partyVitals,null);
  practice(a,false);drill(a,'poison');
  assert.equal(status(a),undefined);
  send(b,{travel:'meadow'});practice(b,true);drill(b,'poison');
  assert.equal(status(b),undefined);
});

test('field poison has three server-timed ticks, cannot refresh and stops at 1 HP',()=>{
  const {a,b,read,drill,tick,status}=field();
  drill(b,'poison',{power:99,interval:1});
  const initial=read(a).partyVitals[1].ailments;
  tick(1999);
  assert.equal(read(b).progress.hp,100);
  drill(b,'poison');
  tick(1);
  assert.equal(read(b).progress.hp,97);
  assert.deepEqual(status(b),{poison:4});
  tick(0);
  assert.equal(read(b).progress.hp,97);
  tick(2000);assert.equal(read(b).progress.hp,94);
  tick(2000);assert.equal(read(b).progress.hp,91);
  assert.equal(status(b),undefined);
  assert.deepEqual(initial,{poison:6});
  const weak=field({hp:2});
  weak.drill(weak.b,'poison');
  for(let i=0;i<3;i++)weak.tick(2000);
  assert.equal(weak.read(weak.b).progress.hp,1);
  assert.equal(weak.read(weak.b).world.map,'field');
});

test('a late tick settles poison once, never charging for extra seconds',()=>{
  const {b,read,drill,tick,status}=field();
  drill(b,'poison');
  tick(4999);
  assert.equal(read(b).progress.hp,94);
  tick(0);
  assert.equal(read(b).progress.hp,94);
  tick(5000);
  assert.equal(read(b).progress.hp,91);
  assert.equal(status(b),undefined);
});

test('cleansing a root at the poison deadline cannot erase a pending final pulse',()=>{
  const {a,b,read,drill,cast,tick,advance,status,fx}=field();
  drill(b,'poison');
  tick(2000);tick(2000);
  drill(b,'root');
  advance(2000); // Receive the cast just before the world processes this tick.
  assert.deepEqual(status(b),{root:2});
  cast(a);
  assert.equal(read(a).notice,'ชำระล้าง · 1 คน · 1 สถานะ');
  assert.deepEqual(fx(b,'cleanse'),[1]);
  assert.equal(status(b),undefined);
  tick(0);
  assert.equal(read(b).progress.hp,91);
});

test('a failed poison save rolls back partial damage, preserves the shield and cancels the remaining ticks',()=>{
  let fail=false;
  const {b,read,walk,send,drill,tick,status,cast,fx}=field({save:()=>{if(fail)throw Error('disk')}});
  walk(b,20);
  cast(b,'shield',7);
  for(let i=0;i<4;i++){send(b,{attack:true});tick(600)}
  assert.equal(read(b).partyVitals[1].shield[0],2);
  drill(b,'poison');
  fail=true;
  tick(2000);
  assert.equal(read(b).progress.hp,100);
  assert.equal(read(b).partyVitals[1].shield[0],2);
  assert.deepEqual(fx(b,'absorb'),[]);
  assert.deepEqual(fx(b,'hurt'),[]);
  assert.equal(status(b),undefined);
  fail=false;
  tick(4000);
  assert.equal(read(b).partyVitals[1].shield[0],2);
  assert.equal(read(b).progress.hp,100);
});

test('poison spends only the affected shield, and cleansing preserves buffs and stops future ticks',()=>{
  const {a,b,read,tick,drill,cast,status,fx}=field();
  cast(b,'shield',7);
  assert.equal(read(b).notice,'โล่แสงดาว · 2 คน');
  drill(a,'slow');drill(b,'poison');drill(b,'root');
  tick(2000);
  assert.equal(read(b).progress.hp,100);
  assert.deepEqual(fx(b,'absorb'),[3]);
  assert.deepEqual(read(a).partyVitals[1].ailments,{poison:4,root:2});
  assert.deepEqual(read(a).partyVitals[1].shield,[15,10]);
  cast(a);
  assert.equal(read(a).notice,'ชำระล้าง · 2 คน · 3 สถานะ');
  assert.equal(read(b).notice,'Lead ชำระล้างให้คุณ 2 สถานะ');
  assert.equal(status(a),undefined);
  assert.equal(status(b),undefined);
  assert.deepEqual(fx(b,'cleanse'),[2]);
  assert.equal(read(a).partyVitals[1].ailments,undefined);
  assert.deepEqual(read(a).partyVitals[1].shield,[15,10]);
  assert.equal(read(a).progress.mp,32);
  assert.equal(read(a).skills.known.find(s=>s.key==='cleanse').wait,12);
  tick(4000);
  assert.deepEqual(read(a).partyVitals.map(row=>row.shield),[[18,6],[15,6]]);
});

test('party vitals publish all five timers, omit expired stun and clear surviving conditions on cleanse',()=>{
  const {a,b,read,drill,tick,cast}=field();
  const ally=()=>read(a).partyVitals.find(v=>v.id===b.id);
  for(const key of ['poison','slow','root','silence','stun'])drill(b,key);
  assert.deepEqual(ally().ailments,{poison:6,slow:4,root:4,silence:4,stun:2});
  tick(2000);
  assert.deepEqual(ally().ailments,{poison:4,slow:2,root:2,silence:2});
  cast(a);
  assert.equal(read(a).notice,'ชำระล้าง · 1 คน · 4 สถานะ');
  assert.equal(ally().ailments,undefined);
  assert.equal(ally().hp,97);
});

test('Cleanse counts each person once and counts the same condition separately on two people',()=>{
  const {a,b,read,drill,cast,tick}=field();
  drill(a,'root');drill(a,'slow');
  const unaffected=read(b).notice;
  cast(a);
  assert.equal(read(a).notice,'ชำระล้าง · 1 คน · 2 สถานะ');
  assert.equal(read(b).notice,unaffected);
  tick(12000);
  drill(a,'root');drill(b,'root');drill(b,'slow');
  cast(a);
  assert.equal(read(a).notice,'ชำระล้าง · 2 คน · 3 สถานะ');
  assert.equal(read(b).notice,'Lead ชำระล้างให้คุณ 2 สถานะ');
});

test('learned Cleanse excludes a teammate who moved out of range before the cast',()=>{
  const {a,b,c,read,send,tick,practice,drill,walk,status}=field({caster:study(fresh(),'cleanse').info});
  const group=read(a).social.party.id;
  tick(800);
  send(a,{social:{type:'meetInvite',group,peer:c.id}});
  send(c,{social:{type:'join',key:read(c).social.invite.key}});
  practice(a,false);practice(c,true);
  drill(b,'poison');drill(c,'root');drill(c,'slow');
  walk(b,30,-1);
  send(a,{skill:{type:'cast',group,key:'cleanse',slot:0}});
  assert.equal(read(a).notice,'ชำระล้าง · 1 คน · 2 สถานะ');
  assert.equal(read(c).notice,'Lead ชำระล้างให้คุณ 2 สถานะ');
  assert.equal(status(c),undefined);
  assert.deepEqual(status(b),{poison:5});
  assert.doesNotMatch(read(b).notice,/ชำระล้าง/);
});

test('failed cleanse leaves every debuff, mana and cooldown intact until a committed retry',()=>{
  let fail=true;
  const {a,b,read,drill,cast,status,fx}=field({save:()=>{if(fail)throw Error('disk')}});
  drill(a,'root');drill(b,'silence');
  const original=read(a).skills;
  cast(a);
  assert.equal(read(a).notice,'บันทึกสกิลทีมไม่ได้ · ลองใหม่อีกครั้ง');
  assert.doesNotMatch(read(b).notice,/ชำระล้าง/);
  assert.deepEqual([status(a),status(b)],[{root:4},{silence:4}]);
  assert.equal(read(a).progress.mp,40);
  assert.deepEqual(read(a).skills,original);
  assert.deepEqual(fx(b,'cleanse'),[]);
  fail=false;
  cast(a);
  assert.equal(read(a).notice,'ชำระล้าง · 2 คน · 2 สถานะ');
  assert.equal(read(a).progress.mp,32);
  assert.deepEqual([status(a),status(b)],[undefined,undefined]);
  drill(b,'slow');cast(a);
  assert.equal(read(a).notice,'สกิลกำลังฟื้น');
  assert.deepEqual(status(b),{slow:4});
  assert.equal(read(a).progress.mp,32);
});

test('cleanse rejects empty casts, and both cleansing and drills use the server range',()=>{
  const {a,b,read,drill,cast,walk,status}=field();
  const original=read(a).skills;
  cast(a);
  assert.equal(read(a).notice,'ไม่มีสถานะผิดปกติให้ชำระล้าง');
  drill(b,'poison');
  // The caster and ally start 52 units apart. 30 steps widen the gap to 254.5.
  walk(b,30,-1);
  drill(b,'root');cast(a);
  assert.equal(read(a).progress.mp,40);
  assert.deepEqual(read(a).skills,original);
  assert.deepEqual(status(b),{poison:5});
  walk(b,1);cast(a);
  assert.equal(status(b),undefined);
  assert.equal(read(a).progress.mp,32);
  assert.equal(read(a).skills.known[4].xp,0);
  assert.equal(read(a).skills.known[4].wait,12);
});

test('stun and root block joystick and tap movement, but only stun blocks attacks and spells',()=>{
  for(const kind of ['root','stun']){
    const {a,b,x,read,walk,send,tick,drill,cast,status}=field();
    walk(a,10);
    const start=x(a),stun=kind==='stun';
    drill(a,kind);
    send(a,{x:1});tick();
    send(a,{destination:{map:'field',id:1,x:600,y:310}});tick();
    assert.equal(x(a),start);
    send(a,{attack:true});
    cast(a,'ward',3);
    assert.equal(read(a).monster.hp,stun?60:50);
    assert.equal(read(a).progress.mp,stun?40:32);
    assert.equal(status(b),undefined);
    tick((stun?2000:4000)-2*CONFIG.tickMs);
    assert.equal(status(a),undefined);
    send(a,{x:1,attack:true});tick();
    assert.ok(x(a)>start);
    assert.equal(read(a).monster.hp,stun?50:40);
  }
});

test('silence permits movement and normal attacks, while blocking even self-cleansing',()=>{
  const {a,read,walk,send,tick,drill,cast,status}=field();
  drill(a,'silence');
  walk(a,10);
  send(a,{attack:true});cast(a);
  assert.equal(read(a).monster.hp,50);
  assert.equal(read(a).progress.mp,40);
  assert.deepEqual(status(a),{silence:4});
  tick(3500);
  assert.equal(status(a),undefined);
  cast(a,'ward',3);
  assert.equal(read(a).progress.mp,32);
});

test('slow halves joystick and tap movement and makes a 600ms attack take 900ms',()=>{
  const {a,read,walk,send,tick,drill,x,status}=field();
  walk(a,10);drill(a,'slow');
  assert.equal(read(a).progress.cooldown,900);
  const start=x(a),step=CONFIG.speed*CONFIG.tickMs/1000;
  send(a,{x:1});tick();
  assert.equal(x(a)-start,step/2);
  send(a,{destination:{map:'field',id:1,x:600,y:310}});tick();
  assert.equal(x(a)-start,step);
  send(a,{attack:true});assert.equal(read(a).monster.hp,50);
  tick(899);send(a,{attack:true});assert.equal(read(a).monster.hp,50);
  tick(1);send(a,{attack:true});assert.equal(read(a).monster.hp,40);
  tick(3000);
  assert.equal(status(a),undefined);
  assert.equal(read(a).progress.cooldown,600);
  walk(a,1);
  assert.equal(x(a)-start,2*step);
});

test('leaving a party ends both last members’ drills and never applies leftover poison',()=>{
  const {a,b,read,send,drill,tick,status}=field();
  for(const p of [a,b])drill(p,'poison');
  assert.deepEqual([status(a),status(b)],[{poison:6},{poison:6}]);
  send(b,{social:{type:'leave'}});
  tick(2000);
  for(const p of [a,b]){
    assert.ok(!read(p).skills.practice);
    assert.equal(status(p),undefined);
    assert.equal(read(p).progress.hp,100);
  }
});
