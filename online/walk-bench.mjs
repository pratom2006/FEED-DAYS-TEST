// Compare the 4.20 sync-only sender with 4.21 on the same server rules.
// One hero walks right in the field. This measures server ticks, not frames.
import {CONFIG,createWorld} from './server.mjs';
import {walkRelay} from './public/walk.js';

const profiles=[
  {name:'normal',rttMs:[40]},
  {name:'jitter',rttMs:[100,200,120,180,150]},
  {name:'slow',rttMs:[600]},
  {name:'slow-jitter',rttMs:[500,700,560,640]},
  {name:'lost-first',rttMs:[600],drop:{seq:2,pulses:[1]}},
  {name:'lost-second',rttMs:[600],drop:{seq:2,pulses:[2]}},
  {name:'lost-both',rttMs:[600],drop:{seq:2,pulses:[1,2]}},
  {name:'lost-stop',rttMs:[600],drop:{seq:4,pulses:[0]}},
  {name:'disconnect',rttMs:[600],cutMs:800},
  {name:'no-replies',rttMs:[600],cutMs:800,uplinkOnly:true}
];
const press=17,release=2517,end=5000,pollDelay=80,syncTimeout=4000;

function simulate(profile,enabled){
  const {rttMs,cutMs=Infinity,uplinkOnly,drop}=profile;
  const world=createWorld(()=>{},()=>.5),{token}=world.join('Walker');
  const start=Date.now(),timers=new Map(),packets=[];
  let clock=-rttMs[0],axis=0,seq=0,rtt=rttMs[0],next=pollDelay,ack,expiry;
  let syncs=0,extraPosts=0,extraRequestBytes=0,extraDelivered=0;
  // Each sync and its associated walk POSTs share a symmetric path delay.
  // Drop packets by arrival time, including any already in flight at a cut.
  function transmit(body){
    const at=clock+rtt/2;
    if(at>=cutMs&&!uplinkOnly)return;
    if(drop&&body.seq===drop.seq&&drop.pulses.includes(body.pulse))return;
    packets.push({at,body});
    packets.sort((a,b)=>a.at-b.at);
  }
  const relay=enabled?walkRelay({
    now:()=>clock,current:()=>({x:axis,y:0}),
    schedule(fn,ms){timers.set(fn,clock+ms);return fn},
    cancel:fn=>timers.delete(fn),
    send(body){
      extraPosts++;
      extraRequestBytes+=Buffer.byteLength(JSON.stringify(body));
      transmit(body);
    }
  }):null;
  relay?.watch({token,seq});
  clock=0;
  relay?.ack(seq);
  const read=()=>world.state(token,start+clock).players[0];
  const origin=read().x,windowEnd=Math.min(cutMs,release);
  let x=origin,heldTicks=0,stillTicks=0,distance=0;
  let firstInputMs,lastMovingInputMs,lastMovingTickMs,stationaryTickMs;
  for(;clock<=end;clock++){
    if(clock===press)axis=1;
    if(clock===release){axis=0;relay?.stop()}
    if(clock===next){
      rtt=rttMs[syncs++%rttMs.length];
      const cmd={token,seq:++seq,x:axis||undefined};
      relay?.watch(cmd);
      transmit(cmd);
      ack=clock+rtt;expiry=clock+syncTimeout;
    }
    if(clock===ack&&clock<cutMs){
      relay?.ack(seq);
      expiry=undefined;next=clock+pollDelay;
    }
    // No new connection is established after the failed sync in this run.
    if(clock===expiry){axis=0;relay?.reset()}
    for(const [fn,at] of timers)if(at===clock){timers.delete(fn);fn()}
    while(packets[0]?.at===clock){
      const {body}=packets.shift();
      if(body.pulse===undefined)world.input(token,body,start+clock);
      else{extraDelivered++;world.walk(token,body,start+clock)}
      // Only rightward inputs count. A stop or an ignored confirmation
      // arriving after expiry must not move the last-activity measurement.
      if(body.x&&read().moving){
        firstInputMs??=clock;
        lastMovingInputMs=clock;
      }
    }
    if(clock%CONFIG.tickMs)continue;
    world.tick(start+clock);
    const hero=read(),dx=hero.x-x;
    // A deliberate stop after a connection cut is not a stall.
    if(clock>=firstInputMs&&clock<windowEnd){
      heldTicks++;
      if(dx===0)stillTicks++;
      distance+=dx;
    }
    if(dx!==0){lastMovingTickMs=clock;stationaryTickMs=undefined}
    else if(lastMovingTickMs!==undefined)stationaryTickMs??=clock;
    x=hero.x;
  }
  return {firstInputMs,windowEndMs:windowEnd,heldTicks,stillTicks,distance,
    lastMovingInputMs,lastMovingTickMs,stationaryTickMs,finalDistance:x-origin,
    syncs,extraPosts,extraDelivered,extraRequestBytes};
}

export function benchmark(){
  return {pressMs:press,releaseMs:release,endMs:end,pollDelayMs:pollDelay,
    tickMs:CONFIG.tickMs,inputTimeoutMs:CONFIG.inputTimeout,
    runs:profiles.map(profile=>({...profile,old:simulate(profile,false),current:simulate(profile,true)}))};
}
if(import.meta.main)console.log(JSON.stringify(benchmark(),null,2));
