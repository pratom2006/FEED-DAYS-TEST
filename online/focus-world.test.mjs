import test from 'node:test';
import assert from 'node:assert/strict';
import {encounter,retreat,crowd} from './boss-fixture.mjs';

function cleared(viewer){
 const packet=viewer.packet();
 assert.ok(packet.base>0);
 assert.equal(packet.set.bossTarget,null);
 assert.ok(!viewer.client.read(packet).bossTarget);
}

test('only a committed hit transfers attention, including after a lost party delta',()=>{
 let reject=false;
 const {a,b,warn,stream,send,read}=encounter({save:p=>{
   if(reject&&p.id==='friend')throw Error('disk');
 }});
 const lead=stream(a),friend=stream(b);
 assert.ok(!lead.next().bossTarget&&!friend.next().bossTarget);
 const circle=warn(),target=read().herd.find(row=>row[1]===3)[0];
 for(const viewer of [lead,friend])assert.equal(viewer.next().bossTarget,'front');
 const unchanged=lead.packet();
 assert.ok(unchanged.base>0&&!Object.hasOwn(unchanged.set,'bossTarget'));
 lead.client.read(unchanged);
 send(b,{target,bossTarget:'friend'});
 assert.equal(read(b).target,target);
 assert.equal(read().bossTarget,'front');
 reject=true;send(b,{target,attack:true});
 assert.equal(read().bossState[2],600);
 assert.equal(read().bossTarget,'front');
 reject=false;send(b,{target,attack:true});
 assert.equal(read().bossState[2],590);
 assert.equal(friend.next().bossTarget,'friend');
 const lost=lead.packet(),retry=lead.packet();
 assert.ok(lost.base>0);
 assert.equal(lost.set.bossTarget,'friend');
 assert.equal(retry.base,0);
 assert.equal(lead.client.read(retry).bossTarget,'friend');
 send(a,{target,attack:true});
 assert.equal(read().bossState[2],580);
 for(const viewer of [lead,friend]){
   const s=viewer.next();
   assert.equal(s.bossTarget,'front');
   assert.deepEqual(s.bossWarning,circle);
 }
});

test('leaving a party hides the marker in both directions without hiding the public warning',()=>{
 const {a,b,warn,stream,send,read}=encounter();
 const circle=warn(),lead=stream(a),friend=stream(b);
 assert.equal(friend.next().bossTarget,'front');
 send(b,{social:{type:'leave'}});
 cleared(friend);
 assert.ok(!read(b).bossTarget);
 assert.deepEqual(read(b).bossWarning,circle);
 assert.equal(lead.next().bossTarget,'front');
 send(b,{target:read(b).herd.find(row=>row[1]===3)[0],attack:true});
 assert.equal(friend.next().bossTarget,'friend');
 cleared(lead);
 assert.ok(!read().bossTarget);
});

test('a charge retains its original aim through the last step, then stagger hides the latest attacker',()=>{
 const {a,b,read,stream,send,tick,lane}=retreat();
 const friend=stream(b),target=read(b).herd.find(row=>row[1]===3)[0];
 assert.equal(friend.next().bossTarget,'front');
 for(let i=0;i<6;i++){send(b,{x:1});tick()}
 send(b,{target,attack:true});
 assert.equal(read().bossState[2],590);
 assert.equal(friend.next().bossTarget,'front');
 assert.deepEqual(read().bossWarning,{...lane,left:1100});
 for(let i=0;i<10;i++){send(a,{y:-1});send(b,{y:-1});tick()}
 send(a,{});send(b,{});
 assert.equal(read().bossWarning.inside,false);
 tick(600);tick(399);
 const charging=friend.next();
 assert.equal(charging.bossImpact.age,399);
 assert.equal(charging.bossTarget,'front');
 tick(1);
 assert.equal(read().bossStagger.left,2000);
 cleared(friend);
 tick(1999);
 assert.ok(!friend.next().bossTarget);
 tick(1);
 assert.equal(friend.next().bossTarget,'friend');
 assert.equal(read().bossTarget,'friend');
});

test('travel, death and disconnect immediately remove a target while the original circle is still public',()=>{
 for(const reason of ['travel','death','disconnect']){
   const {a,b,warn,send,read,tick,stream,leave}=encounter({frontHP:30});
   warn();
   const ally=stream(b);
   assert.equal(ally.next().bossTarget,'front');
   if(reason==='disconnect')leave(a);
   else{
     if(reason==='travel')send(a,{travel:'town'});
     else tick(1400);
     assert.equal(read().world.map,'town');
     assert.ok(!read().bossTarget);
   }
   cleared(ally);
   assert.ok(!read(b).bossTarget);
   assert.ok(read(b).bossWarning||read(b).bossImpact);
 }
});

test('solo self-targeting and one hundred ungrouped players never disclose a stranger’s target',()=>{
 const {warn,read}=encounter({solo:true});
 warn();
 assert.equal(read().bossTarget,read().self);
 const {views}=crowd();
 const states=views.map(view=>view());
 assert.equal(states.length,100);
 assert.ok(states.every(s=>s.bossWarning?.inside));
 const marked=states.filter(s=>s.bossTarget);
 assert.equal(marked.length,1);
 assert.equal(marked[0].bossTarget,marked[0].self);
});

test('a party member beyond the camera margin loses the marker before the actor leaves the stream',()=>{
 const {a,b,warn,read,send,stream,tick}=encounter();
 warn();
 const ally=stream(b);
 assert.equal(ally.next().bossTarget,'front');
 // Walking east moves the hero just beyond the left edge of the meadow
 // view. The wider movement buffer still contains the hero and the stag.
 for(let i=0;i<84;i++){send(a,{});send(b,{x:1});tick()}
 assert.equal(read().bossTarget,'front');
 cleared(ally);
 const nearby=ally.next();
 assert.ok(nearby.players.some(p=>p.id==='front'));
 assert.ok(nearby.herd.some(m=>m[1]===3));
 assert.ok(!nearby.bossTarget);
 for(let i=0;i<12;i++){send(a,{});send(b,{x:-1});tick()}
 assert.equal(ally.next().bossTarget,'front');
});
