import test from 'node:test';
import assert from 'node:assert/strict';
import {benchmark} from './herd-motion-bench.mjs';

const result=benchmark();
test('the same meadow trace gives repeatable render samples at both refresh rates',()=>{
  assert.deepEqual(benchmark(),result);
  assert.equal(result.runs.length,12);
  for(const run of result.runs){
    assert.equal(run.steps,result.durationMs*run.hz/1000);
    assert.ok(run.old.path>0&&run.current.path>0);
    assert.ok(run.p95Offset>=0&&run.p95Offset<=run.maxOffset);
  }
});

test('smoothing reduces the largest steps and pauses without freezing a patrol or chase',()=>{
  for(const {name,hz,role,old,current,maxOffset} of result.runs){
    const label=[name,hz,role].join(' ');
    assert.ok(current.stillPct<old.stillPct,label);
    assert.ok(current.maxStep<old.maxStep,label);
    assert.ok(current.path>.8*old.path&&current.path<1.1*old.path,label);
    assert.ok(maxOffset<2*old.maxStep,label);
  }
});
