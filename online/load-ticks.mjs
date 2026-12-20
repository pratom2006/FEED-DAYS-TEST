// Sample tick starts on a single monotonic clock. Boundary fragments are
// reported separately because neither spans two observed tick starts.
export function tickMeter(periodMs=50){
  if(!Number.isFinite(periodMs)||periodMs<=0)throw RangeError('Invalid tick period');
  const round=n=>Math.round(n*100)/100;
  let from=null,first,last;
  const intervals=[];
  function start(now){
    if(!Number.isFinite(now))throw RangeError('Invalid start time');
    from=now;first=last=null;intervals.length=0;
  }
  function check(now){
    if(!Number.isFinite(now)||now<(last??from))throw RangeError('Expected monotonic time');
  }
  function record(now){
    if(from===null)return;
    check(now);
    if(last===null)first=now;
    else intervals.push(now-last);
    last=now;
  }
  function finish(now){
    if(from===null)throw Error('Tick meter is not running');
    check(now);
    const elapsed=now-from,gaps=intervals.length,count=first===null?0:gaps+1;
    const firstDelayMs=count?round(first-from):null,tailMs=count?round(now-last):null;
    from=null;
    intervals.sort((a,b)=>a-b);
    const pct=q=>gaps?round(intervals[Math.ceil(gaps*q)-1]):null;
    return {
      periodMs,elapsedMs:round(elapsed),count,hz:elapsed?round(count*1000/elapsed):null,
      gaps,p50ms:pct(.5),p95ms:pct(.95),p99ms:pct(.99),maxMs:pct(1),
      over75ms:intervals.filter(ms=>ms>75).length,
      over100ms:intervals.filter(ms=>ms>100).length,
      firstDelayMs,tailMs
    };
  }
  return {start,record,finish};
}
