import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createServer} from 'node:http';
import {command,observe,checks,measureFields,dropTraffic,motionTraffic,herdTraffic} from './load-pets.mjs';
import {api} from './load-local.mjs';
import {encodeHerd} from './public/wire.js';

test('pet benchmark counts confirmed effects once and measures casts independently from targets',()=>{
  const bot={id:'A',pet:'d',species:'มังกร',size:4,cycles:0,fx:0,uses:0,active:0,casts:0,playerHits:0,petHits:0,doses:0};
  const dragon={id:'d',name:'มังกร',active:true,skillUses:3};
  const state={self:'A',players:[{id:'A'}],team:[{},{},{},dragon],world:{map:'meadow'},
    companion:{petId:'d',enabled:true},fx:[[1,0,0,0,1,'hit']]};
  observe(bot,state,true,false);
  dragon.skillUses++;
  for(const kind of ['crit','breath','breath','breath','petHeal','horseGuard'])
    state.fx.push([state.fx.length+1,1,0,0,1,kind]);
  observe(bot,state,true,true);
  observe(bot,state,true,true);
  assert.deepEqual([bot.cycles,bot.playerHits,bot.petHits,bot.casts,bot.doses,bot.active],[2,1,3,1,1,2]);
  assert.throws(()=>observe(bot,state,false,true),/Unexpected summon/);
  dragon.active=false;dragon.wait=600;state.companion=null;
  observe(bot,state,true,true);
  assert.ok(bot.neededRecovery);
  assert.equal(bot.active,2);
});

test('pet load gates separate incomplete combat from latency, CPU and database problems',()=>{
  const run={n:12,entered:12,monsters:37,cycles:500,enabled:true,
    combat:{playerHits:10,casts:6,petHits:20,activeSamples:500},
    healthy:true,economy:{heroes:12},failed:0,minHz:8,p95:100,server:{corePct:89,loopP99ms:49}};
  const failed=()=>Object.entries(checks(run)).filter(([,ok])=>!ok).map(([key])=>key);
  assert.deepEqual(failed(),[]);
  run.combat.activeSamples--;
  assert.deepEqual(failed(),['pets']);
  run.enabled=false;run.combat={playerHits:1,casts:0,petHits:0,activeSamples:0};
  assert.deepEqual(failed(),[]);
  run.server={corePct:90,loopP99ms:50};run.minHz=7.99;run.p95=101;
  run.failed=1;run.healthy=false;
  assert.deepEqual(failed(),['data','requests','frequency','latency','cpu','loop']);
});

test('loopback meter measures UTF-8 bodies in both directions, excluding headers',async t=>{
  const server=createServer(async(req,res)=>{
    const chunks=[];
    for await(const chunk of req)chunks.push(chunk);
    res.end(JSON.stringify({received:Buffer.concat(chunks).length,reply:'ทดสอบ'}));
  });
  server.listen(0,'127.0.0.1');await once(server,'listening');
  t.after(()=>server.close());
  const body={name:'หมาป่า'};
  const result=await api(server.address().port,'sync','local',body);
  assert.equal(result.sent,Buffer.byteLength(JSON.stringify(body)));
  assert.equal(result.sent,result.data.received);
  assert.equal(result.bytes,Buffer.byteLength(JSON.stringify(result.data)));
});

test('field breakdown counts only transmitted deltas, including an explicit empty drop list',()=>{
  const window={cycles:0,outBytes:0},drops=[{name:'ไข่มังกร'}],bag={slots:[]};
  const packets=[{set:{drops},once:{bag}},{set:{},move:[0,6]},{set:{drops:[]}}];
  const size=value=>Buffer.byteLength(JSON.stringify(value));
  for(const packet of packets)measureFields(window,packet,size(packet));
  assert.deepEqual(window,{cycles:3,outBytes:packets.map(size).reduce((n,k)=>n+k),
    drops:size(drops)+size([]),dropFrames:2,dropPatches:0,fullDrops:size(drops)+size([]),
    bag:size(bag),move:size([0,6]),legacyMove:size([0,6]),moveFrames:1,compactFrames:0,moveUpdates:1});
  assert.deepEqual(dropTraffic([window]),{bytes:window.drops,fullBytes:window.drops,savedBytes:0,savedPct:0,frames:2,patches:0});
  assert.deepEqual(motionTraffic([window]),{bytes:window.move,legacyBytes:window.move,savedBytes:0,savedPct:0,
    frames:1,compactFrames:0,updates:1});
});

test('movement totals compare the same actor updates across compact, idle and fallback frames',()=>{
  const a={cycles:0,outBytes:0},b={cycles:0,outBytes:0};
  const compact=Object.freeze({move:'a0B7Yq'}),moves=Object.freeze([0,7197698148,81,8129601284]);
  const fallback={move:[0,[23,19,1,0,false,false]]};
  const size=value=>Buffer.byteLength(JSON.stringify(value));
  measureFields(a,compact,61,undefined,moves);
  measureFields(a,{},10);
  measureFields(b,fallback,85);
  const bytes=size(compact.move)+size(fallback.move),legacyBytes=size(moves)+size(fallback.move);
  const savedBytes=legacyBytes-bytes;
  assert.equal(a.legacyMove,size(moves));
  assert.equal(a.move,size(compact.move));
  assert.deepEqual(motionTraffic([a,b]),{bytes,legacyBytes,savedBytes,
    savedPct:Math.round(10000*savedBytes/legacyBytes)/100,frames:2,compactFrames:1,updates:3});
  assert.deepEqual(motionTraffic([]),{bytes:0,legacyBytes:0,savedBytes:0,savedPct:0,frames:0,compactFrames:0,updates:0});
  assert.throws(()=>measureFields({cycles:0,outBytes:0},compact,61),/decoded moves/);
  assert.throws(()=>measureFields({cycles:0,outBytes:0},compact,61,undefined,[0]),/decoded moves/);
});

test('drop totals compare the same changed frames, including resets and excluding omissions',()=>{
  const a={cycles:0,outBytes:0},b={cycles:0,outBytes:0};
  const drops=[{id:'a',name:'ดาบ',near:false}],next=[{...drops[0],near:true}],patch={flags:[0,2]};
  const size=value=>Buffer.byteLength(JSON.stringify(value));
  measureFields(a,{base:0,set:{drops}},100,drops);
  measureFields(a,{base:1,set:{}},50,drops);
  measureFields(b,{base:2,set:{drops:patch}},90,next);
  measureFields(b,{base:0,set:{drops:[]}},60,[]);
  const bytes=size(drops)+size(patch)+size([]),fullBytes=size(drops)+size(next)+size([]);
  assert.deepEqual(dropTraffic([a,b]),{bytes,fullBytes,savedBytes:fullBytes-bytes,
    savedPct:Math.round((fullBytes-bytes)*10000/fullBytes)/100,frames:3,patches:1});
  assert.deepEqual(dropTraffic([]),{bytes:0,fullBytes:0,savedBytes:0,savedPct:0,frames:0,patches:0});
  assert.throws(()=>measureFields({cycles:0,outBytes:0},{set:{drops:patch}},90),/decoded drops/);
});

test('pickup is opt-in and sends staggered take commands without changing combat',()=>{
  const bot={i:3,seq:2,world:{map:'meadow'},me:{x:300,y:400},herd:[[10,null,300,400]]};
  const other={...bot,pickup:true};
  for(let seq=2;seq<30;seq++){
    const normal=command(bot,true),taking=command(other,true);
    assert.equal(normal.inventory,undefined);
    assert.deepEqual(taking,{...normal,inventory:[3,28].includes(seq)?{type:'take'}:undefined});
    assert.equal(taking.attack,true);
  }
});

test('herd totals compare patches to the same decoded monsters, skipping unchanged frames',()=>{
  const a={cycles:0,outBytes:0},b={cycles:0,outBytes:0};
  const herd=[[3,0,320,230,60,false],[9,1,340,220,42,true]];
  const next=[[3,0,321,230,60,false],herd[1]],patch=encodeHerd(herd,next);
  assert.equal(typeof patch,'string');
  const size=value=>Buffer.byteLength(JSON.stringify(value));
  measureFields(a,{base:0,set:{herd}},130);
  measureFields(a,{base:1,set:{}},50,undefined,undefined,herd);
  measureFields(b,{base:2,set:{herd:patch}},55,undefined,undefined,next);
  measureFields(b,{base:3,set:{herd:[]}},60);
  const bytes=size(herd)+size(patch)+size([]),fullBytes=size(herd)+size(next)+size([]);
  assert.equal(a.herd,a.fullHerd);
  assert.equal(b.herd,size(patch)+size([]));
  assert.deepEqual(herdTraffic([a,b]),{bytes,fullBytes,savedBytes:fullBytes-bytes,
    savedPct:Math.round((fullBytes-bytes)*10000/fullBytes)/100,frames:3,patches:1});
  assert.deepEqual(herdTraffic([]),{bytes:0,fullBytes:0,savedBytes:0,savedPct:0,frames:0,patches:0});
  assert.throws(()=>measureFields({cycles:0,outBytes:0},{set:{herd:patch}},55),/decoded herd/);
});
