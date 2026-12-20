import test from 'node:test';
import assert from 'node:assert/strict';
import {encounter,retreat,crowd} from './boss-fixture.mjs';

function cleared(view){
 const packet=view.packet();
 assert.ok(packet.base>0);
 assert.equal(packet.set.partyDanger,null);
 const state=view.client.read(packet);
 assert.equal(state.partyDanger,null);
 return state;
}

test('a shielded friend can leave and re-enter a stomp even if the clear packet is lost',()=>{
 const {a,b,warn,shield,send,tick,read,stream}=encounter();
 const lead=stream(a),friend=stream(b);
 assert.equal(lead.next().partyDanger,undefined);
 const circle=warn();
 shield();
 const front=lead.next();
 assert.deepEqual(front.partyVitals.map(v=>[v.id,v.shield[0]]),[['front',18],['friend',18]]);
 assert.equal(front.partyDanger,2);
 assert.equal(friend.next().partyDanger,1);
 for(let i=0;i<12;i++){send(b,{x:-1});tick()}
 send(b,{});
 const safe=friend.packet();
 assert.ok(safe.base>0&&!Object.hasOwn(safe.set,'partyDanger'));
 assert.equal(friend.client.read(safe).partyDanger,1);
 assert.equal(read(b).bossWarning.inside,false);
 assert.equal(read().partyDanger,undefined);
 const lost=lead.packet(),retry=lead.packet();
 assert.ok(lost.base>0);
 assert.equal(lost.set.partyDanger,null);
 assert.equal(retry.base,0);
 assert.ok(!Object.hasOwn(retry.set,'partyDanger'));
 assert.equal(lead.client.read(retry).partyDanger,undefined);
 for(let i=0;i<12;i++){send(b,{x:1});tick()}
 send(b,{});
 const back=lead.next();
 assert.deepEqual(back.bossWarning,{...circle,left:200});
 assert.equal(back.bossTarget,'front');
 assert.equal(back.partyDanger,2);
 assert.equal(friend.next().bossWarning.inside,true);
 tick(200);
 for(const view of [lead,friend])assert.equal(cleared(view).bossImpact.id,circle.id);
});

test('charge danger follows the players in the lane even when the original target escapes',()=>{
 const {a,b,send,tick,stream,lane,peek}=retreat();
 const lead=stream(a),friend=stream(b);
 assert.equal(lead.next().partyDanger,2);
 assert.equal(friend.next().partyDanger,1);
 for(let i=0;i<10;i++){send(a,{y:-1});tick()}
 send(a,{});
 const exposed=cleared(friend);
 assert.equal(exposed.bossTarget,'front');
 assert.deepEqual(exposed.bossWarning,{...lane,left:900});
 tick(899);
 const safe=lead.next();
 assert.equal(safe.bossTarget,'front');
 assert.deepEqual(safe.bossWarning,{...lane,left:1,inside:false});
 assert.equal(safe.partyDanger,2);
 const expired=peek(a,1); // State request at the deadline before the combat tick.
 assert.equal(expired.bossWarning.left,0);
 assert.equal(expired.partyDanger,undefined);
 tick(1);
 const dash=cleared(lead);
 assert.equal(dash.bossImpact.id,lane.id);
 assert.equal(dash.bossTarget,'front');
});

test('leaving, rejoining and disconnecting update exposure during the same warning',()=>{
 const {a,b,warn,send,read,stream,leave}=encounter();
 const circle=warn(),lead=stream(a),friend=stream(b);
 assert.equal(lead.next().partyDanger,2);
 assert.equal(friend.next().partyDanger,1);
 send(b,{social:{type:'leave'}});
 for(const view of [lead,friend])assert.deepEqual(cleared(view).bossWarning,circle);
 send(a,{social:{type:'meetInvite',peer:'friend',group:read().social.party.id}});
 send(b,{social:{type:'join',key:read(b).social.invite.key}});
 assert.equal(lead.next().partyDanger,2);
 assert.equal(friend.next().partyDanger,1);
 leave(b);
 const remaining=cleared(lead);
 assert.deepEqual(remaining.bossWarning,circle);
 assert.equal(remaining.partyVitals.length,1);
});

test('a public warning reveals only other party slots, renumbered when the middle member leaves',()=>{
 const solo=encounter({solo:true});
 solo.warn();
 assert.equal(solo.read().partyDanger,undefined);
 const {players,views,send,tick}=crowd();
 const states=views.map(view=>view());
 assert.ok(states.every(s=>s.bossWarning?.inside&&s.partyDanger===undefined));
 // Build a party with no access to the boss target, while all 100 players share the circle.
 const [a,b,c,outsider]=[...states.keys()].filter(i=>!states[i].bossTarget);
 function invite(i){
   const group=views[a]().social.party?.id??null;
   send(players[a],{social:{type:'meetInvite',peer:players[i].id,group}});
   send(players[i],{social:{type:'join',key:views[i]().social.invite.key}});
 }
 invite(b);
 for(let i=0;i<16;i++)tick(); // 800 ms invitation cooldown
 invite(c);
 const team=[a,b,c].map(i=>views[i]());
 assert.ok(team.every(s=>s.bossTarget==null));
 assert.deepEqual(team.map(s=>s.partyDanger),[6,5,3]);
 assert.equal(views[outsider]().partyDanger,undefined);
 send(players[b],{travel:'town'});
 const split=views[a]();
 assert.equal(split.partyVitals[1].map,'town');
 assert.equal(split.partyDanger,4);
 assert.ok(!views[b]().partyDanger);
 send(players[b],{social:{type:'leave'}});
 const after=views[a]();
 assert.deepEqual(after.partyVitals.map(v=>v.id),[players[a].id,players[c].id]);
 assert.equal(after.partyDanger,2);
 assert.equal(views[c]().partyDanger,1);
});
