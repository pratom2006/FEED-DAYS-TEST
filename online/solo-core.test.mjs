import test from 'node:test';
import assert from 'node:assert/strict';
import {cpSync,existsSync,mkdirSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {basename,join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {tmpdir} from 'node:os';
import {buildSolo,output} from './build-solo.mjs';
import * as server from './server.mjs';
import {emptyBag} from './loot.mjs';
import {makeGear} from './gear.mjs';
import {fresh} from './progress.mjs';
import {bind,study} from './skills.mjs';
import {receiver} from './public/wire.js';

const code=buildSolo();
test('Pages engine is reproducible and excludes Node, account and storage adapters',()=>{
 assert.equal(code,buildSolo());
 if(existsSync(output))assert.equal(readFileSync(output,'utf8'),code,'Run node build-solo.mjs after editing shared game logic');
 assert.doesNotMatch(code,/node:|DatabaseSync|CREATE TABLE|createServer|fetch\(|scrypt|\beval\(|new Function/);
});

// Run without writing to the repository, including source-only ZIP distributions.
async function browserCore(t){
 const root=mkdtempSync(join(tmpdir(),'fd-solo-'));
 t.after(()=>rmSync(root,{recursive:true,force:true}));
 const dist=join(root,'play');
 mkdirSync(dist);
 cpSync(join(import.meta.dirname,'public'),join(root,basename(import.meta.dirname),'public'),{
   recursive:true,filter:file=>file.endsWith('public')||file.endsWith('.js')
 });
 writeFileSync(join(dist,'engine.mjs'),code);
 return import(pathToFileURL(join(dist,'engine.mjs')));
}

function simulate(api,time,fail=false,herdDelta=false){
 const saved=[],states=[],wire=receiver();
 const w=api.createWorld(p=>{
  if(fail)throw Error('Storage unavailable');
  const {id,bag,info,team}=p;
  saved.push(structuredClone({id,bag,info,team}));
 },()=>.99);
 const bag=api.emptyBag();
 bag.slots[0]={...api.makeGear(13,1),id:'weapon1'};
 const info=api.study(api.fresh(),'spark').info;
 assert.ok(api.bind(info,{slot:1,key:'spark'}));
 const hero={id:'demo',gender:'หญิง',team:[],bag,info};
 const {token}=w.join('นักเดินทาง',hero,'town');
 let seq=0;
 function step(elapsed,cmd){
  const now=time+elapsed;
  if(cmd)assert.ok(w.input(token,{...cmd,seq:++seq},now));
  w.tick(now);
  const s=w.state(token,now,null,null,new URLSearchParams('frame='+wire.ack+(herdDelta?'&herdDelta=1':'')));
  if(herdDelta&&elapsed===200)assert.equal(typeof s.set.herd,'string');
  states.push(wire.read(JSON.parse(JSON.stringify(s))));
  return states.at(-1);
 }
 const first=step(0);
 assert.equal(first.world.map,'town');
 assert.equal(first.players[0].x,753);
 const slot=step(50,{inventory:{type:'equip',from:0,version:0,id:'weapon1'}});
 assert.equal(slot.players[0].weapon,fail?'none':'greatsword');
 if(!fail){
  const walk=step(100,{destination:{id:1,x:800,y:616,map:'town'}});
  assert.ok(walk.players[0].x>first.players[0].x);
  assert.equal(step(150,{travel:'meadow'}).world.map,'meadow');
  const attack=step(200,{attack:true,target:1});
  assert.ok(attack.herd.find(m=>m[0]===1)[4]<60);
  assert.equal(attack.reactions[0][6],1);
  const cast=step(250,{skill:{type:'cast',slot:1,key:'spark'}});
  assert.ok(cast.progress.mp<40);
  step(1200,{attack:true,target:1});
  assert.ok(saved.length>=3);
  assert.equal(step(1400,{travel:'town'}).world.map,'town');
 }else{
  assert.equal(saved.length,0);
  assert.equal(slot.bag.slots[0].id,'weapon1');
 }
 w.leave(token);
 assert.equal(w.state(token,time+1500),null);
 return {saved,states};
}

test('solo gameplay matches Node across equipment, navigation, zones, skills, combat and saves',async t=>{
 const browser=await browserCore(t);
 const original={createWorld:server.createWorld,emptyBag,makeGear,fresh,study,bind};
 const time=Date.now()+100;
 const expected=simulate(original,time);
 assert.deepEqual(simulate(browser,time),expected);
 assert.deepEqual(simulate(browser,time,false,true),expected);
 assert.deepEqual(simulate(browser,time,true),simulate(original,time,true));
 const pets=browser.demoTeam();
 assert.equal(new Set(pets.map(p=>p.id)).size,3);
 assert.ok(pets.some(p=>p.mount));
});
