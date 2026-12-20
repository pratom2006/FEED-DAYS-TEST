import test from 'node:test';
import assert from 'node:assert/strict';
import {demoTeam,RECOVERY} from './stable.mjs';
import {petView} from './pets.mjs';
import {companionView} from './companion.mjs';
import {comparisonFor} from './public/petprofile.js';
import {receiver} from './public/wire.js';
import {createWorld} from './server.mjs';

function checkProfile(card,live){
  const {bond,key,name,cooldown,level,xp,goal}=live;
  assert.deepEqual(comparisonFor(Object.freeze(card)),{bond,skill:{key,name,cooldown,level,xp,goal}});
}

test('comparison matches active skill and bond for the entire roster, including a recovering twin',()=>{
  const now=10000,team=demoTeam(),[wolf,fox,horse]=team;
  Object.assign(wolf,{nickname:'หมอก',bond:19,skillUses:7});
  Object.assign(horse,{bond:100,skillUses:24,mode:'gather'});
  team.push({...wolf,id:'twin',hp:0,readyAt:now+RECOVERY,bond:20,skillUses:8},
    {...fox,id:'dragon',name:'มังกร',bond:50,skillUses:3});
  const owner={team,active:horse},before=structuredClone(owner);
  const cards=JSON.parse(JSON.stringify(petView(owner,now)));
  assert.deepEqual(cards.map(c=>c.mount),[undefined,undefined,true,undefined,undefined]);
  assert.deepEqual(cards.map(c=>c.active),[false,false,true,false,false]);
  assert.equal(cards[3].wait,600);
  for(const [i,card] of cards.entries()){
    checkProfile(card,companionView({active:team[i]},now));
    for(const key of ['skill','description','companion','skillReady','mode'])
      assert.ok(!Object.hasOwn(card,key));
  }
  assert.deepEqual(cards.map(c=>comparisonFor(c).skill.level),[2,1,5,3,2]);
  assert.deepEqual(cards.map(c=>comparisonFor(c).bond.rank),[2,1,5,3,4]);
  assert.deepEqual(owner,before);
  assert.equal(owner.active,horse);
});

test('zero, legacy and invalid counters stay off the wire and unfamiliar species have no skill',()=>{
  for(const [bond,skillUses] of [[undefined,undefined],[0,0],[-1,1.5],['5','8'],[101,Number.MAX_SAFE_INTEGER+1]]){
    const [card]=petView({team:[{...demoTeam()[0],bond,skillUses}]},0);
    assert.ok(!Object.hasOwn(card,'bond')&&!Object.hasOwn(card,'skillUses'));
    const profile=comparisonFor(card);
    assert.deepEqual([profile.bond.points,profile.skill.level,profile.skill.xp],[0,1,0]);
    assert.equal(comparisonFor({...card,name:'ไม่ทราบ'}).skill,null);
  }
});

test('a single kill updates both comparison milestones in the owner delta and keeps them private',()=>{
  const world=createWorld(()=>{},()=>.9),team=demoTeam(),wolf=team[0];
  Object.assign(wolf,{autoSkill:true,baseAttack:40,bond:4,skillUses:2});
  const owner=world.join('Owner',{team}),peer=world.join('Peer'),client=receiver();
  let now=Date.now();
  const frame=(p,ack=0)=>world.state(p.token,now,undefined,undefined,new URLSearchParams({frame:String(ack)}));
  world.input(owner.token,{seq:1,x:1},now);
  for(let i=0;i<8;i++)world.tick(now+=50);
  world.input(owner.token,{seq:2,pet:wolf.id},now);
  const first=client.read(frame(owner)),baseline=client.ack,other=frame(peer);
  assert.deepEqual([first.team[0].bond,first.team[0].skillUses],[4,2]);
  world.tick(now);
  const packet=frame(owner,client.ack),after=client.read(packet);
  assert.equal(packet.base,baseline);
  assert.deepEqual([packet.set.team[0].bond,packet.set.team[0].skillUses],[5,3]);
  checkProfile(after.team[0],after.companion);
  assert.equal(frame(owner,client.ack).set.team,undefined);
  for(const view of [other,frame(peer,other.frame),world.state(peer.token,now)]){
    const data=JSON.stringify(view);
    assert.ok(!data.includes(wolf.id));
    assert.doesNotMatch(data,/"(?:skillUses|bond)"|เขี้ยวคู่/);
  }
  world.input(owner.token,{seq:3,pet:null},now);
  const resting=world.state(owner.token,now);
  assert.equal(resting.companion,null);
  checkProfile(resting.team[0],after.companion);
});
