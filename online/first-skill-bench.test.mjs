import test from 'node:test';
import assert from 'node:assert/strict';
import {paired,trial} from './first-skill-bench.mjs';
import {soloTrial} from './first-skill-solo.mjs';
import {summary} from './first-skill-summary.mjs';

test('5.4 solo studies a new spell beyond the four starters and uses it against a monster',()=>{
  const row=soloTrial(0x53000000,true);
  assert.equal(row.source,'book');
  assert.equal(row.key,'frost');
  assert.equal(row.kills,10);
  assert.ok(row.cast>row.learn&&row.learn>row.pick);
  assert.equal(row.xp,1);
});

test('5.4 accepts a real lesson after ten eligible kills but keeps an earlier natural skill',()=>{
  const personal=trial(530000,'meadow',false,false,true);
  assert.equal(personal.usable.source,'book');
  assert.equal(personal.usable.normal,10);
  assert.ok(personal.cast>personal.usable.learn);
  const early=trial(530003,'field',false,false,true);
  assert.equal(early.usable.key,'ray');
  assert.equal(early.normal,1);
  assert.equal(early.usable.source,undefined);
});

test('a usable natural scroll on the tenth ordinary kill does not trigger a replay',()=>{
  const {baseline,alternative,changed}=paired(530104,'field');
  assert.equal(changed,false);
  assert.deepEqual(baseline,alternative);
  assert.equal(baseline.boss,2);
  assert.equal(baseline.usable.normal,10);
  assert.equal(baseline.tenth,baseline.usable.drop);
  assert.ok(baseline.cast>baseline.usable.learn);
});

test('unarmed newcomer studies party or weapon scrolls but must keep looking for a cast',()=>{
  for(const [seed,kind] of [[530004,'party'],[530106,'weapon']]){
    const {baseline,alternative,changed}=paired(seed,'meadow');
    assert.ok(changed);
    assert.equal(baseline.first.kind,kind);
    assert.ok(baseline.first.drop<baseline.first.pick&&baseline.first.pick<baseline.first.learn);
    assert.ok(baseline.first.learn<baseline.usable.drop);
    assert.equal(alternative.usable.normal,10);
    assert.equal(alternative.usable.key,'spark');
    assert.ok(alternative.cast<baseline.cast);
  }
});

test('full HP requires another counter before the first heal, even after learning',()=>{
  const {usable,cast}=trial(530134,'field');
  assert.equal(usable.kind,'heal');
  assert.ok(cast>usable.learn+800);
});

test('a killing cast can restore MP in the same tick',()=>{
  const row=trial(530256,'meadow');
  assert.ok(row.refill&&row.cast);
});

test('a censored run does not silently become a successful cast',()=>{
  const {baseline,alternative}=paired(530001,'meadow');
  assert.equal(baseline.normal,120);
  assert.equal(baseline.cast,undefined);
  assert.ok(alternative.cast);
});

test('solo excludes starter skills and staff drops, restores random source and confirms saved XP',()=>{
  const native=Math.random;
  const row=soloTrial(0x53000001);
  assert.equal(Math.random,native);
  assert.equal(row.firstKey,'star');
  assert.equal(row.key,'rush');
  assert.ok(row.firstPick<row.drop&&row.drop<=row.pick&&row.pick<row.learn&&row.learn<row.cast);
  assert.equal(row.xp,1);
});

test('percentiles retain incomplete runs and withhold estimates beyond the earliest stop',()=>{
  const runs=[{seed:1,cast:5000,kills:3},{seed:2,cast:8000,kills:5},{seed:3,stopMs:9000,kills:7}];
  assert.deepEqual(summary(runs).cast,[8000,null]);
  assert.deepEqual(summary(runs).ordinaryKills,[5,null]);
  assert.equal(summary(runs).by60s,null);
  assert.throws(()=>summary([...runs,runs[0]]),/Duplicate seeds/);
});
