import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorld} from './server.mjs';
import {fresh} from './progress.mjs';
import {study} from './skills.mjs';
import {emptyBag} from './loot.mjs';
import {makeGear} from './gear.mjs';

function member(id,{str=0,skill,weapon}={}){
  const info=skill?study(fresh(),skill).info:fresh(),bag=emptyBag();
  info.stats.STR=str;
  if(weapon!==undefined)bag.equipped.weapon={...makeGear(weapon,1),id:'gear-'+id};
  return {id,info,bag};
}

function scene({first,second,target=1,save}={}){
  const w=createWorld(save,()=>.99),start=Date.now();
  const a=w.join('Lead',member('a',first),'meadow');
  const b=w.join('Guest',member('b',second),'meadow');
  let seq=0;
  const read=(actor,t)=>w.state(actor.token,start+t);
  function send(actor,t,command){
    const packet={seq:++seq,...command};
    w.input(actor.token,packet,start+t);
    return packet;
  }
  const tick=t=>w.tick(start+t);
  send(a,0,{social:{type:'meetInvite',group:null,peer:b.id}});
  send(b,1,{social:{type:'join',key:read(b,1).social.invite.key}});
  const party=read(a,2).social.party;
  assert.deepEqual(party.members.map(m=>m.id),[a.id,b.id]);
  send(a,3,{target});
  send(a,4,{hunt:{type:'mark',group:party.id,target}});
  function score(t,hp,damage){
    for(const actor of [a,b]){
      const s=read(actor,t),hunt=s.hunt;
      assert.equal(s.herd.find(row=>row[0]===target)?.[4]??0,hp);
      assert.equal(hunt?.id,target);
      assert.equal(hunt.status,hp?'active':'won');
      assert.equal(hunt.hp,hp);
      assert.deepEqual(hunt.damage,damage);
    }
  }
  score(5,60,[0,0]);
  return {a,b,send,tick,read,score};
}

test('party hunt credits confirmed melee and spell hits to their own hero once, even after retries',()=>{
  const {a,b,send,read,score}=scene({second:{skill:'spark'}});
  const first=send(a,10,{attack:true});
  const cast=send(b,20,{target:1,skill:{type:'cast',key:'spark',slot:0}});
  score(21,34,[10,16]);
  send(a,30,{attack:true}); // in cooldown
  send(b,40,{skill:cast.skill});
  send(a,4000,first); // old sequences after both cooldowns
  send(b,4001,cast);
  score(4010,34,[10,16]);
  assert.equal(read(b,4010).progress.mp,34);
  send(a,4020,{attack:true});
  score(4020,24,[20,16]);
});

test('a party arrow scores on impact, only for the HP remaining after a teammate hits',()=>{
  const {a,b,send,tick,read,score}=scene({first:{str:45},second:{weapon:15}});
  const arrow=send(b,10,{target:1,attack:true});
  const shot=read(b,10).players.find(p=>p.id===b.id).shot;
  assert.equal(shot[1],1);
  const impact=10+160+shot[4];
  score(10,60,[0,0]);
  send(a,20,{attack:true});
  tick(170);score(170,5,[55,0]);
  tick(impact-1);score(impact-1,5,[55,0]);
  tick(impact);score(impact,0,[55,5]);
  send(b,900,arrow);
  tick(910);score(910,0,[55,5]);
  assert.equal(read(a,910).hunt.xp,12);
  assert.equal(read(b,910).hunt.xp,13);
  assert.deepEqual([read(a,910).hunt.gold,read(b,910).hunt.gold],[3,2]);
  assert.ok(!read(a,910).hunt.award&&!read(b,910).hunt.award);
});

test('pet damage belongs to the summoner and cannot exceed the remaining target HP',()=>{
  const {a,b,send,tick,read,score}=scene({first:{str:46}});
  const pet=read(a,10).team[0].id;
  send(a,10,{attack:true,pet});
  score(10,4,[56,0]);
  tick(60);score(60,0,[60,0]);
  assert.equal(read(a,60).team[0].xp,10);
  assert.deepEqual([read(a,60).progress.gold,read(b,60).progress.gold],[3,2]);
});

test('area hits count only the marked secondary target, with its own share of a three-kill payout',()=>{
  const {a,b,send,read,score}=scene({target:2,first:{skill:'quake'},second:{skill:'star',weapon:1}});
  send(a,10,{target:1,skill:{type:'cast',key:'quake',slot:0}});
  score(10,28,[32,0]);
  send(b,20,{target:1,skill:{type:'cast',key:'star',slot:0}});
  score(20,0,[32,28]);
  const x=read(a,20),y=read(b,20);
  assert.deepEqual([x.progress.xp,y.progress.xp,x.progress.gold,y.progress.gold],[36,39,8,7]);
  // Area hits resolve in distance order 1, 3, 2. The last coin goes to Lead.
  assert.deepEqual([x.hunt.xp,y.hunt.xp,x.hunt.gold,y.hunt.gold],[12,13,3,2]);
});

test('rolling back a nonlethal area spell also rolls back party damage before a fresh cast',()=>{
  let reject=true;
  const save=()=>{if(reject)throw Error('simulated save failure')};
  const {a,send,score,read}=scene({target:2,first:{skill:'quake'},save});
  const cast={target:1,skill:{type:'cast',key:'quake',slot:0}};
  const failed=send(a,10,cast);
  score(10,60,[0,0]);
  assert.equal(read(a,10).progress.mp,40);
  reject=false;
  send(a,15,failed);score(15,60,[0,0]);
  send(a,20,cast);score(20,28,[32,0]);
});
