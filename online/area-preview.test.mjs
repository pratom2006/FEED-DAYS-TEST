import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorld} from './server.mjs';
import {emptyBag} from './loot.mjs';
import {makeGear} from './gear.mjs';
import {fresh} from './progress.mjs';
import {study,learnLunar} from './skills.mjs';
import {inflict} from './ailments.mjs';
import {receiver} from './public/wire.js';

function scene({map='meadow',info=study(fresh(),'quake').info,bag=emptyBag(),save,solo=false}={}){
  const world=createWorld(save,()=>.9,undefined,undefined,undefined,{solo});
  const {token}=world.join('Caster',{id:'A',info,bag},map);
  const now=Date.now(),client=receiver();
  let seq=0;
  const send=cmd=>assert.ok(world.input(token,{seq:++seq,...cmd},now));
  const read=(slot,ms=0)=>{
    const params=new URLSearchParams({frame:client.ack,herdDelta:1,dropDelta:1,motionDelta:1});
    if(slot!==undefined)params.set('previewSlot',slot);
    const packet=JSON.parse(JSON.stringify(world.state(token,now+ms,null,null,params)));
    assert.ok(!Object.hasOwn(packet.set,'areaPreview'));
    const view=client.read(packet);
    assert.deepEqual(view.areaPreview,packet.once.areaPreview);
    return view;
  };
  return {world,token,now,send,read};
}

test('area preview is private to each requested frame and does not lock, save or spend',()=>{
  let saves=0;
  const {world,token,now,read}=scene({save:()=>saves++});
  const peer=world.join('Peer',{id:'B'},'meadow').token;
  const before=read();
  assert.equal(before.areaPreview,undefined);
  for(let i=0;i<2;i++){
    const s=read(0);
    assert.deepEqual(s.areaPreview,[0,1,3,2]);
    assert.equal(s.target,null);
    for(const key of ['progress','skills','herd','fx','reactions'])assert.deepEqual(s[key],before[key]);
  }
  assert.equal(read().areaPreview,undefined);
  const query=new URLSearchParams({previewSlot:0});
  assert.equal(world.state(token,now,null,null,query).areaPreview,undefined);
  query.append('previewSlot','1');query.set('frame','0');
  assert.equal(world.state(token,now,null,null,query).once.areaPreview,undefined);
  assert.doesNotMatch(JSON.stringify(world.state(peer,now,null,null,new URLSearchParams('frame=0'))),/areaPreview/);
  assert.equal(saves,0);
});

test('out-of-range hints obey a lock, exact spell radius and the visible herd',()=>{
  const {send,read}=scene();
  send({target:2});
  const distant=read(0);
  assert.equal(distant.castDistance,195);
  assert.deepEqual(distant.areaPreview,[0,2,1,3]);
  send({target:13});
  const edge=read(0);
  // Monster 15 is 121 units from 13, just outside the camera's visibility margin.
  assert.ok(!edge.herd.some(row=>row[0]===15));
  assert.deepEqual(edge.areaPreview,[0,13,14]);
  send({target:null});
  assert.deepEqual(read(0).areaPreview,[0,1,3,2]);
});

test('a defeated monster leaves the preview immediately without a stale secondary marker',()=>{
  const info=study(study(fresh(),'quake').info,'spark').info;
  info.stats.INT=100;
  const {send,read}=scene({info});
  assert.deepEqual(read(0).areaPreview,[0,1,3,2]);
  send({skill:{type:'cast',key:'spark',slot:1}});
  const s=read(0);
  assert.ok(!s.herd.some(row=>row[0]===1));
  assert.deepEqual(s.areaPreview,[0,3,2]);
});

for(const key of ['quake','star','lunar'])test(key+' preview matches the monsters damaged at release',()=>{
  const info=key==='lunar'?learnLunar(fresh(),'original'):study(fresh(),key).info;
  const bag=emptyBag();
  if(key==='star')bag.equipped.weapon={...makeGear(1,1),id:'staff'};
  const {read,send}=scene({info,bag,solo:key==='quake'});
  if(key!=='quake')send({target:2});
  const before=read(0);
  assert.deepEqual(before.areaPreview,key==='quake'?[0,1,3,2]:[0,2,1]);
  send({skill:{type:'cast',key,slot:0,radius:9999},areaPreview:[0,4,5,6]});
  const after=read(0);
  const hp=new Map(after.herd.map(row=>[row[0],row[4]]));
  const damaged=before.herd.filter(row=>(hp.get(row[0])??0)<row[4]).map(row=>row[0]);
  assert.deepEqual(damaged,before.areaPreview.slice(1).sort((a,b)=>a-b));
  assert.ok(after.skills.known[0].wait>0);
  assert.equal(after.areaPreview,undefined);
  assert.deepEqual(read(0,before.skills.known[0].cooldown).areaPreview,before.areaPreview);
});

test('only a valid, usable area spell on the current bar gets a meadow preview',()=>{
  const info=['spark','leaf','bloom','star','quake'].reduce((s,k)=>study(s,k).info,fresh());
  const {read,send}=scene({info});
  for(const slot of ['','-1',' 4','04','4.0','4x','๔',0,1,2,3,5,7,8]){
    assert.equal(read(slot).areaPreview,undefined,String(slot));
  }
  assert.deepEqual(read(4).areaPreview,[4,1,3,2]);
  send({skill:{type:'bind',key:'quake',slot:7}});
  assert.equal(read(4).areaPreview,undefined);
  assert.deepEqual(read(7).areaPreview,[7,1,3,2]);
  for(const map of ['town','field'])assert.equal(scene({map}).read(0).areaPreview,undefined);
  for(const stats of [{hp:0},{mp:8}])
    assert.equal(scene({info:study({...fresh(),...stats},'quake').info}).read(0).areaPreview,undefined);
});

test('silence and stun block a preview until they expire, while root still permits casting',()=>{
  for(const [key,ms] of [['silence',4000],['stun',2000],['root',4000]]){
    let player;
    const {read,send,now}=scene({save:p=>{player=p}});
    send({skill:{type:'bind',key:'quake',slot:0}});
    assert.ok(inflict(player,key,now));
    assert.deepEqual(read(0,ms-1).areaPreview,key==='root'?[0,1,3,2]:undefined);
    assert.deepEqual(read(0,ms).areaPreview,[0,1,3,2]);
  }
});
