// Read NDJSON from either benchmark. Never drop unfinished runs from the
// denominator. Don't report a quantile beyond the first observation limit.
import assert from 'node:assert/strict';
import {createInterface} from 'node:readline';

export function summary(runs){
  const n=runs.length;
  assert.ok(n>0);
  assert.equal(new Set(runs.map(r=>r.seed)).size,n,'Duplicate seeds');
  const solo=!runs[0].map;
  assert.ok(runs.every(r=>r.map===runs[0].map&&r.allocate===runs[0].allocate));
  const stop=Math.min(...runs.filter(r=>!r.cast).map(r=>r.stopMs));
  const count=fn=>runs.filter(fn).length;
  function ranks(fn,limit=stop){
    const a=runs.map(fn).filter(Number.isFinite).sort((a,b)=>a-b);
    return [0.5,0.9].map(p=>{
      const v=a[Math.ceil(n*p)-1];
      return v<=limit?v:null;
    });
  }
  const kills=r=>solo?r.kills:r.normal;
  const cap=Math.min(...runs.filter(r=>!r.cast).map(kills));
  return {
    n,casts:count(r=>r.cast),by10:count(r=>r.cast&&kills(r)<=10),
    firstDrop:ranks(r=>solo?r.first:r.first?.drop),
    firstPick:ranks(r=>solo?r.firstPick:r.first?.pick),
    usableDrop:ranks(r=>solo?r.drop:r.usable?.drop),
    usablePick:ranks(r=>solo?r.pick:r.usable?.pick),
    learned:ranks(r=>solo?r.learn:r.usable?.learn),
    cast:ranks(r=>r.cast),ordinaryKills:ranks(r=>r.cast&&kills(r),cap),
    by60s:stop<60000?null:count(r=>r.cast<=60000),
    by120s:stop<120000?null:count(r=>r.cast<=120000)
  };
}

if(import.meta.main){
  const rows=[];
  for await(const line of createInterface({input:process.stdin}))if(line.trim())rows.push(JSON.parse(line));
  assert.ok(rows.length);
  const result=rows[0].baseline?{
    baseline:summary(rows.map(x=>x.baseline)),alternative:summary(rows.map(x=>x.alternative)),
    replays:rows.filter(x=>x.changed).length
  }:rows[0].map?{online:summary(rows),lessons:rows.filter(x=>x.usable?.source==='book').length}:{solo:summary(rows),lessons:rows.filter(x=>x.source==='book').length};
  console.log(JSON.stringify(result,null,2));
}
