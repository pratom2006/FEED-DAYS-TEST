// Optional end-to-end probes for load-pets. No production routes or live users.
import {setTimeout as sleep} from 'node:timers/promises';
import {motionView} from './public/motion.js';
import {walkRelay} from './public/walk.js';
import {api,round} from './load-local.mjs';
import {CONFIG} from './server.mjs';
import {tickMeter} from './load-ticks.mjs';

export const scenarios=['local','mixed','slow','sync-only','crowd'];
const paths={local:[0],mobile:[100,200,120,180,150],jitter:[500,700,560,640],slow:[600]};
export function cohort(scenario,i,n){
  if(scenario==='mixed')return i<n*.6?'local':i<n*.8?'mobile':'jitter';
  if(scenario==='slow'||scenario==='sync-only')return 'slow';
  return 'local';
}
function percentiles(times){
  if(!times.length)return null;
  times.sort((a,b)=>a-b);
  const p=q=>round(times[Math.ceil(q*times.length)-1]);
  return {p50:p(.5),p95:p(.95),p99:p(.99),max:p(1)};
}

// Observe movement messages at the real HTTP handlers, before game validation.
// A gap is a communication measurement, not proof of a stop (or a stun).
export function arrivalProbe(scenario){
  const ticks=tickMeter(CONFIG.tickMs),byToken=new Map(),groups={};
  let enabled=false;
  function attach(world,ids){
    ids.forEach(({token},i)=>{
      const key=cohort(scenario,i,ids.length);
      const group=groups[key]??={sync:0,walk:0,intervals:0,overTimeout:0,maxGapMs:0};
      byToken.set(token,{group});
    });
    const tick=world.tick;
    world.tick=(...args)=>{ticks.record(performance.now());return tick(...args)};
    for(const method of ['input','walk']){
      const original=world[method];
      world[method]=(token,body,...args)=>{
        if(enabled){
          const row=byToken.get(token),now=performance.now();
          if(row){
            const g=row.group;
            if(method==='walk')g.walk++;else g.sync++;
            if(body.travel||!(body.x||body.y))row.last=undefined;
            else{
              if(row.last!==undefined){
                const gap=now-row.last;
                g.intervals++;
                if(gap>CONFIG.inputTimeout)g.overTimeout++;
                g.maxGapMs=Math.max(g.maxGapMs,gap);
              }
              row.last=now;
            }
          }
        }
        return original(token,body,...args);
      };
    }
  }
  return {attach,start(){enabled=true;ticks.start(performance.now())},finish(){
    enabled=false;
    for(const g of Object.values(groups))g.maxGapMs=round(g.maxGapMs);
    return {ticks:ticks.finish(performance.now()),arrivals:groups};
  }};
}

export function worldClients(scenario,port,bots){
  const groups=new Map(),pending=new Set();
  const extra={calls:0,failed:0,inBytes:0,outBytes:0};
  const view={samples:0,positions:0,invalid:0,peakVisible:0,fullRoom:0,meadow:0,peakDrops:0};
  const now=()=>performance.now();
  let measuring=false;
  async function request(path,body,half,group){
    if(half)await sleep(half);
    const sent=now(),response=await api(port,path,body.token,body);
    if(group)group.local.push(now()-sent);
    if(half)await sleep(half);
    return response;
  }
  async function pulse(body,half,count){
    try{
      const {data,sent,bytes}=await request('walk',body,half);
      if(!data.ok)throw Error('Missing walk acknowledgement');
      if(count){extra.calls++;extra.inBytes+=sent;extra.outBytes+=bytes}
    }catch{extra.failed++}
  }
  for(const bot of bots){
    const name=cohort(scenario,bot.i,bots.length);
    if(!groups.has(name))groups.set(name,{members:[],rtt:paths[name],local:[],times:[]});
    bot.group=groups.get(name);
    bot.group.members.push(bot);
    if(scenario==='crowd'){
      // Two adjacent packs and the boss. Keep moving around the pack when
      // waiting for a respawn instead of standing still on a single pixel.
      bot.pack=[5,6,12][bot.i%3];
      bot.fallbackPack=5+bot.i%2;
    }
    bot.poses=motionView();
    if(scenario!=='sync-only')bot.relay=walkRelay({
      now,current:()=>bot.axes,send:body=>{
        const work=pulse(body,bot.half,measuring);
        pending.add(work);work.finally(()=>pending.delete(work));
      }
    });
  }
  function frame(){
    const time=now();
    for(const bot of bots){
      if(!bot.actors)continue;
      bot.poses.frame(time);
      if(!measuring)continue;
      view.samples++;
      for(const actor of bot.actors){
        const p=bot.poses.actor(actor);
        view.positions++;
        if(!Number.isFinite(p.x)||!Number.isFinite(p.y)||p.id!==actor.id)view.invalid++;
      }
    }
  }
  async function sync(bot,query,cmd){
    const {rtt}=bot.group;
    bot.half=rtt[(cmd.seq+bot.i)%rtt.length]/2;
    bot.axes={x:cmd.x,y:cmd.y};
    bot.poses.input(cmd.x,cmd.y,now());
    bot.relay?.watch(cmd);
    try{
      const reply=await request(query,cmd,bot.half,measuring?bot.group:null);
      bot.relay?.ack(cmd.seq);
      return reply;
    }catch(e){
      bot.relay?.reset();
      throw e;
    }
  }
  function observe(bot,s,packet,latency){
    bot.actors=s.players;
    bot.poses.sync(s,now(),!packet.base,latency);
    if(!measuring)return;
    bot.group.times.push(latency);
    view.peakVisible=Math.max(view.peakVisible,s.players.length);
    view.peakDrops=Math.max(view.peakDrops,s.drops?.length??0);
    if(s.population?.meadow===bots.length)view.fullRoom++;
    if(s.world.map==='meadow')view.meadow++;
  }
  async function run(measure,work){
    measuring=measure;
    const timer=setInterval(frame,1000/30);
    try{await work();await Promise.all(pending)}
    finally{clearInterval(timer);measuring=false}
  }
  function summary(seconds){
    const cohorts={};
    for(const [key,g] of groups){
      const minHz=round(Math.min(...g.members.map(bot=>bot.cycles))/seconds);
      const nominalHz=round(1000/(80+g.rtt.reduce((sum,x)=>sum+x,0)/g.rtt.length));
      cohorts[key]={n:g.members.length,rttMs:g.rtt,syncs:g.times.length,nominalHz,minHz,
        syncMs:percentiles(g.times),httpMs:percentiles(g.local)};
    }
    return {scenario,cohorts,view,extra};
  }
  return {sync,observe,run,summary};
}

export function combinedChecks(result){
  const {world:{cohorts,view,extra,scenario},cycles,server:{ticks,arrivals}}=result;
  const groups=Object.entries(cohorts);
  const total=field=>Object.values(arrivals).reduce((sum,g)=>sum+g[field],0);
  return {
    ...result.checks,
    play:result.entered===result.n&&result.combat.playerHits>0&&view.meadow===cycles&&
      (scenario==='crowd'?view.peakVisible===result.n:result.monsters===37),
    frequency:groups.every(([key,g])=>g.minHz>=(key==='local'?8:g.nominalHz*.8)),
    latency:groups.every(([,g])=>g.httpMs?.p95<=100&&g.syncMs?.p95<=Math.max(...g.rttMs)+100),
    traffic:!extra.failed&&total('walk')===extra.calls&&total('sync')===cycles&&
      groups.every(([key,g])=>arrivals[key].sync===g.syncs&&
        (scenario==='sync-only'||Math.max(...g.rttMs)<300||arrivals[key].walk>0)),
    display:view.invalid===0&&view.samples>0&&view.positions>=view.samples,
    pickups:result.pickupAttempts>0&&result.pickupSuccesses>0,
    ticks:ticks.hz>=19&&ticks.p99ms<=75
  };
}
