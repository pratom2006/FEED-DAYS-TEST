import test from 'node:test';
import assert from 'node:assert/strict';
import {benchmark} from './latency.mjs';

test('identical delayed world replies drive both views and both settle on the server',()=>{
  const result=benchmark();
  assert.deepEqual(result,benchmark());
  for(const run of result.runs){
    const {old,current}=run;
    assert.ok(current.firstMotionMs>0&&current.firstMotionMs<old.firstMotionMs);
    assert.ok(old.peerFrames>0&&current.peerFrames===old.peerFrames);
    assert.equal(current.finalError,0);
    assert.equal(current.selfBacktrack,0);
    assert.ok(current.maxLead<=20.25);
    assert.ok(current.selfMaxStep<old.selfMaxStep);
    assert.equal(old.finalError,0);
    assert.notEqual(current.settledMs,null);
    if(run.name==='normal'||run.name==='jitter'){
      assert.ok(current.peerStillPct<old.peerStillPct);
      assert.ok(current.peerMaxStep<old.peerMaxStep);
    }
    if(run.name==='slow'){
      assert.ok(run.timeoutTicks>0);
      assert.ok(current.maxLead<=6.75);
    }
    if(run.lostReply){
      assert.equal(run.stopMs,run.lostReply*(result.pollDelayMs+run.rttMs[0]));
      assert.equal(run.resyncMs,result.retryDelayMs+run.rttMs[0]);
    }
  }
});
