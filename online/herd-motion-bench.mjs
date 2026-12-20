// node herd-motion-bench.mjs — sample display coordinates, not rendering speed.
// A fixed camera watches a patrolling rabbit and a wolf following a runner.
import {createMeadow,meadowMap} from './meadow.mjs';
import {CONFIG} from './server.mjs';
import {herdMotion} from './public/herd-motion.js';

const warmupMs=2000,durationMs=12000,pollMs=80;
const profiles={steady:[80],jitter:[80,220,60,340,90,150],slow:[434]};
const round=n=>Math.round(n*100)/100;
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
function trace(){
  const meadow=createMeadow();
  const observer={id:'observer',map:'meadow',x:860,y:240};
  const runner={id:'runner',map:'meadow',x:1190,y:235};
  const players=new Map([observer,runner].map(p=>[p.id,p]));
  const {home}=meadow.pick(runner),frames=[];
  for(let ms=0;ms<=warmupMs+durationMs;ms+=CONFIG.tickMs){
    // The runner stays within the wolf's leash at about 123 units/s.
    runner.x=home.x+145*Math.cos(ms*.00085);
    runner.y=home.y+145*Math.sin(ms*.00085);
    observer.lastSeen=runner.lastSeen=ms;
    if(ms)meadow.tick(players,ms,CONFIG.tickMs/1000,()=>{});
    // Both versions and refresh rates replay the same immutable positions.
    const state={self:observer.id,world:meadowMap,...meadow.view(observer,ms)};
    state.herd.forEach(Object.freeze);
    Object.freeze(state.herd);
    frames.push(state);
  }
  return frames;
}

function steps(values){
  // On a slow link >95% of old frames can be identical. Separate the
  // fraction of held positions from the size of the actual steps.
  const moved=values.filter(n=>n>1e-6).sort((a,b)=>a-b);
  return {stillPct:round((1-moved.length/values.length)*100),
    p95MovingStep:round(moved[Math.ceil(moved.length*.95)-1]??0),
    maxStep:round(moved.at(-1)??0),path:round(moved.reduce((a,b)=>a+b,0))};
}

function replay(frames,hz,name,rttMs){
  const motion=herdMotion(),subjects={patrol:4,chase:7};
  const samples=Object.entries(subjects).map(([role,id])=>({role,id,raw:[],shown:[],offset:[]}));
  let state=frames[0],count=0,next=0;
  motion.sync(state,0,true);
  for(let i=0;i<=(warmupMs+durationMs)*hz/1000;i++){
    const now=i*1000/hz;
    const rtt=rttMs[count%rttMs.length],arrival=next+pollMs+rtt;
    if(arrival<=now){
      // Single in-flight sync, symmetric transport, last completed tick.
      state=frames[Math.floor((arrival-rtt/2)/CONFIG.tickMs)];
      motion.sync(state,arrival);
      next=arrival;count++;
    }
    motion.frame(now);
    for(const s of samples){
      const [,kind,x,y,,alert]=state.herd.find(row=>row[0]===s.id);
      if(now>warmupMs&&(s.role==='patrol'?kind!==1||alert:kind!==2||!alert))
        throw Error('Unexpected '+s.role+' path at '+now+' ms');
      const raw={x,y},shown=motion.point(s.id)??raw;
      if(now>warmupMs){
        s.raw.push(distance(raw,s.prevRaw));
        s.shown.push(distance(shown,s.prevShown));
        s.offset.push(distance(shown,raw));
      }
      s.prevRaw=raw;s.prevShown={x:shown.x,y:shown.y};
    }
  }
  return samples.map(({role,raw,shown,offset})=>{
    offset.sort((a,b)=>a-b);
    return {name,hz,role,steps:raw.length,old:steps(raw),current:steps(shown),
      p95Offset:round(offset[Math.ceil(offset.length*.95)-1]),maxOffset:round(offset.at(-1))};
  });
}

export function benchmark(){
  const frames=trace();
  return {warmupMs,durationMs,pollMs,tickMs:CONFIG.tickMs,rttMs:profiles,
    runs:Object.entries(profiles).flatMap(([name,rtt])=>[30,60].flatMap(hz=>replay(frames,hz,name,rtt)))};
}
if(import.meta.main)console.log(JSON.stringify(benchmark(),null,2));
