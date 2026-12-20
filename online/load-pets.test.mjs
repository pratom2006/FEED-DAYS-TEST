import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createServer} from 'node:http';
import {observe,checks,measureFields} from './load-pets.mjs';
import {api} from './load-local.mjs';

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
    drops:size(drops)+size([]),bag:size(bag),move:size([0,6])});
});
