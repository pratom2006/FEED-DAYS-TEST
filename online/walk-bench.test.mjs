import test from 'node:test';
import assert from 'node:assert/strict';
import {CONFIG} from './server.mjs';
import {benchmark} from './walk-bench.mjs';

const result=benchmark();
const byName=name=>result.runs.find(run=>run.name===name);

test('movement comparison uses the same held window and sync cadence, without extra speed',()=>{
  assert.deepEqual(result,benchmark());
  for(const {old,current} of result.runs){
    for(const key of ['firstInputMs','windowEndMs','heldTicks','syncs'])assert.equal(old[key],current[key]);
    for(const r of [old,current]){
      assert.ok(r.heldTicks>0);
      assert.equal(r.distance,(r.heldTicks-r.stillTicks)*CONFIG.tickMs*CONFIG.speed/1000);
      assert.equal(r.stationaryTickMs,r.lastMovingTickMs+CONFIG.tickMs);
      assert.ok(r.lastMovingTickMs-r.lastMovingInputMs<=CONFIG.inputTimeout);
      assert.ok(r.extraPosts<=2*r.syncs+1);
    }
  }
});

test('timely replies use only sync, while slow replies avoid premature stops',()=>{
  for(const name of ['normal','jitter']){
    const {old,current}=byName(name);
    assert.deepEqual(old,current);
    assert.equal(current.extraPosts,0);
  }
  for(const name of ['slow','slow-jitter']){
    const {old,current}=byName(name);
    assert.ok(old.stillTicks>0);
    assert.equal(current.stillTicks,0);
    assert.ok(current.distance>old.distance);
    assert.equal(current.extraPosts,current.extraDelivered);
    assert.ok(current.extraRequestBytes>0);
    assert.ok(current.stationaryTickMs<=result.releaseMs+Math.max(...byName(name).rttMs)/2+CONFIG.tickMs);
  }
});

test('either confirmation bridges a steady 600 ms link, losing both delays walking until sync',()=>{
  for(const name of ['lost-first','lost-second']){
    const {current}=byName(name);
    assert.equal(current.extraPosts-current.extraDelivered,1);
    assert.equal(current.stillTicks,0);
  }
  const {old,current}=byName('lost-both');
  assert.equal(current.extraPosts-current.extraDelivered,2);
  assert.ok(current.stillTicks>0&&current.stillTicks<old.stillTicks);
  assert.ok(current.lastMovingTickMs>result.releaseMs);
});

test('when the explicit release is lost, the next normal idle command still stops the walk',()=>{
  const {current}=byName('lost-stop');
  assert.equal(current.extraPosts-current.extraDelivered,1);
  assert.equal(current.stillTicks,0);
  assert.ok(current.stationaryTickMs>byName('slow').current.stationaryTickMs);
  assert.ok(current.stationaryTickMs<=current.lastMovingInputMs+CONFIG.inputTimeout);
});

test('full outage and lost replies both lead to a bounded stop after the last movement update',()=>{
  for(const name of ['disconnect','no-replies']){
    const {old,current,cutMs,uplinkOnly}=byName(name);
    for(const r of [old,current]){
      assert.equal(r.lastMovingInputMs>=cutMs,!!uplinkOnly);
      assert.ok(r.lastMovingInputMs<=cutMs+Math.max(...byName(name).rttMs)/2+750);
      assert.ok(r.stationaryTickMs<result.releaseMs);
      const delay=r.stationaryTickMs-r.lastMovingInputMs;
      assert.ok(delay>CONFIG.inputTimeout&&delay<=CONFIG.inputTimeout+CONFIG.tickMs);
    }
  }
});
