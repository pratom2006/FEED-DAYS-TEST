import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorld} from './server.mjs';
import {emptyBag} from './loot.mjs';
import {makeGear} from './gear.mjs';
import {crabGear} from './public/stats.js';
import {sapphireLook} from './public/hero.js';
import {receiver} from './public/wire.js';

function scene(save){
  const world=createWorld(save),client=receiver();
  const [ring,armor]=crabGear;
  const bag=emptyBag(),other=emptyBag();
  bag.equipped.ring={...ring,id:'private-ring'};
  bag.slots[0]={...armor,id:'private-shell',plus:3};
  bag.slots[1]={...makeGear(8,4),id:'private-copper'};
  other.equipped.armor={...armor,id:'other-shell'};
  const wearer=world.join('ดาว',{bag,gender:'ชาย'});
  const viewer=world.join('ฟ้า',{bag:other,gender:'หญิง'});
  const now=Date.now();
  let seq=0;
  const send=cmd=>world.input(wearer.token,{seq:++seq,...cmd},now);
  function packet(){
    const params=new URLSearchParams({frame:String(client.ack),motionDelta:'1'});
    const json=JSON.stringify(world.state(viewer.token,now,'0',undefined,params));
    assert.doesNotMatch(json,/private-|crabGear|แหวนก้ามไพลิน|เกราะกระดองไพลิน/);
    return JSON.parse(json);
  }
  function see(active){
    const frame=packet(),{players}=client.read(frame);
    const peer=players.find(p=>p.id===wearer.id);
    assert.equal(sapphireLook(players.find(p=>p.id===viewer.id).look),false);
    if(active===null)assert.equal(peer,undefined);
    else assert.equal(sapphireLook(peer.look),active);
    return frame;
  }
  const complete=()=>send({inventory:{type:'equip',from:0,id:'private-shell',version:0}});
  return {send,packet,see,complete};
}

test('only a committed pair on the same actor updates the peer’s sapphire appearance',()=>{
  let fail=true;
  const {see,send,complete}=scene(()=>{if(fail)throw Error('save failed')});
  see(false); // The ring and shell are on different characters.
  complete();
  assert.equal(see(false).meta,undefined);
  fail=false;
  complete();
  const update=see(true);
  assert.ok(update.base);
  assert.equal(update.meta.length,1);
  assert.equal(update.meta[0][4],3204); // Existing male ring + armor appearance bits.
  assert.equal(see(true).meta,undefined);
  send({inventory:{type:'equip',from:1,id:'private-copper',version:1}});
  assert.equal(see(false).meta.length,1);
  assert.equal(see(false).meta,undefined);
});

test('a peer recovers the set after a lost update and drops its old look across maps',()=>{
  const {see,send,packet,complete}=scene();
  see(false);
  complete();
  packet(); // The reply carrying the new look never reaches the viewer.
  assert.equal(see(true).base,0);
  send({travel:'town'});
  see(null);
  send({inventory:{type:'unequip',slot:'ring',id:'private-ring',version:1}});
  assert.equal(see(null).meta,undefined);
  send({travel:'field'});
  see(false);
});
