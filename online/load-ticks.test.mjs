import test from 'node:test';
import assert from 'node:assert/strict';
import {tickMeter} from './load-ticks.mjs';

test('tick rate uses the whole window while gap statistics exclude both edges and warmup',()=>{
  const meter=tickMeter();
  meter.record(10);
  meter.start(100);
  for(const t of [110,160,235,335,460])meter.record(t);
  assert.deepEqual(meter.finish(600),{
    periodMs:50,elapsedMs:500,count:5,hz:10,gaps:4,p50ms:75,p95ms:125,p99ms:125,
    maxMs:125,over75ms:2,over100ms:1,firstDelayMs:10,tailMs:140
  });
  meter.record(999);
  meter.start(1000);meter.record(1020);
  const single=meter.finish(1050);
  assert.deepEqual([single.count,single.hz,single.gaps,single.maxMs,single.firstDelayMs,single.tailMs],
    [1,20,0,null,20,30]);
});

test('tick gap percentiles use nearest rank and count long intervals before rounding',()=>{
  const meter=tickMeter(40);
  meter.start(0);meter.record(0);
  let t=0;
  for(let step=100;step>=1;step--)meter.record(t+=step+.001);
  const r=meter.finish(t);
  assert.deepEqual([r.periodMs,r.gaps,r.p50ms,r.p95ms,r.p99ms,r.maxMs,r.over75ms,r.over100ms],
    [40,100,50,95,99,100,26,1]);
});

test('tick meter handles empty windows and rejects a reversed clock',()=>{
  const meter=tickMeter();
  meter.start(100);
  const empty=meter.finish(150);
  assert.deepEqual([empty.count,empty.hz,empty.p99ms,empty.firstDelayMs,empty.tailMs],[0,0,null,null,null]);
  meter.start(200);meter.record(250);
  assert.throws(()=>meter.record(240),/monotonic/);
  assert.throws(()=>meter.finish(240),/monotonic/);
});
