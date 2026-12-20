import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {arrivalProbe,cohort,worldClients,combinedChecks} from './load-world.mjs';
import {command} from './load-pets.mjs';
import {createServer} from './server.mjs';
import {receiver} from './public/wire.js';

test('100 mixed clients keep the four companion species balanced within each connection group',()=>{
  const counts={};
  for(let i=0;i<100;i++){
    const members=counts[cohort('mixed',i,100)]??=[0,0,0,0];
    members[i%4]++;
  }
  assert.deepEqual(counts,{local:[15,15,15,15],mobile:[5,5,5,5],jitter:[5,5,5,5]});
  assert.equal(cohort('sync-only',0,100),cohort('slow',0,100));
});

test('arrival counts exclude warmup, keep player clocks distinct, reset on idle and preserve return values',()=>{
  const world={input:()=>1,walk:()=>2,tick:()=>3},probe=arrivalProbe('local');
  probe.attach(world,[{token:'A'},{token:'B'}]);
  world.input('A',{x:1});world.tick();
  probe.start();
  assert.equal(world.tick(),3);
  assert.equal(world.input('A',{x:1}),1);
  world.input('B',{x:1});
  assert.equal(world.walk('A',{y:1}),2);
  world.input('A',{});world.input('A',{x:1});
  world.input('B',{x:1,travel:'meadow'});world.input('B',{x:1});
  const result=probe.finish(),g=result.arrivals.local;
  world.walk('A',{y:1});world.tick();
  assert.deepEqual([result.ticks.count,g.sync,g.walk,g.intervals],[1,6,1,1]);
});

test('crowd stays at the two central packs while the boss is down',()=>{
  const bots=Array.from({length:12},(_,i)=>({i,seq:2,me:{x:960,y:440},bossState:[960,440,0],
    world:{map:'meadow'},herd:[[16,0,960,440],[19,0,960,440],[37,3,960,440]]}));
  worldClients('crowd',0,bots);
  for(const bot of bots){
    const cmd=command(bot,true);
    assert.ok(cmd.attack&&[16,19].includes(cmd.target));
    bot.bossState[2]=600;
    if(bot.pack===12)assert.equal(command(bot,true).target,37);
    bot.herd=[];
    const steer=command(bot,true);
    assert.ok(steer.x||steer.y);
  }
});

test('cohort budgets check network overhead and tick timing independently of movement coverage',()=>{
  const g={n:1,syncs:60,minHz:1.4,nominalHz:1.47,rttMs:[600],syncMs:{p95:605},httpMs:{p95:5}};
  const extra={calls:120,failed:0};
  const sample={world:{scenario:'slow',cohorts:{slow:g},extra,
    view:{meadow:60,samples:10,positions:10,invalid:0}},
    n:1,cycles:60,entered:1,monsters:37,pickupAttempts:2,pickupSuccesses:1,
    server:{ticks:{hz:19.9,p99ms:53},arrivals:{slow:{sync:60,walk:120}}},
    checks:{pets:true,requests:true},combat:{playerHits:1}};
  const failed=()=>Object.entries(combinedChecks(sample)).filter(([,ok])=>!ok).map(([key])=>key);
  assert.deepEqual(failed(),[]);
  g.minHz=1;
  g.syncMs.p95=780;
  sample.server.ticks.hz=17;
  sample.world.view.invalid=1;
  extra.calls=119;
  assert.deepEqual(failed(),['frequency','latency','traffic','display','ticks']);
});

test('loopback scene sampling processes real sync packets without touching the authoritative hero',async t=>{
  let player;
  const server=createServer(':memory:',world=>{player=world.join('Walker')});
  server.listen(0,'127.0.0.1');await once(server,'listening');
  t.after(()=>server[Symbol.asyncDispose]());
  const bot={...player,i:0,cycles:0},stream=receiver();
  const profile=worldClients('local',server.address().port,[bot]);
  await profile.run(true,async()=>{
    for(let seq=0;seq<2;seq++){
      const {data}=await profile.sync(bot,'sync?frame='+stream.ack+'&motionDelta=1',{token:bot.token,seq,x:1,y:0});
      const state=stream.read(data),before=structuredClone(state.players);
      profile.observe(bot,state,data,2);
      bot.cycles++;
      await new Promise(resolve=>setTimeout(resolve,45));
      assert.deepEqual(state.players,before);
    }
  });
  const {view,cohorts}=profile.summary(1);
  assert.equal(cohorts.local.syncs,2);
  assert.ok(view.samples>=1&&view.positions===view.samples);
  assert.equal(view.invalid,0);
});
