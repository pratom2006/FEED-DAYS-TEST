// Offline render comparison. Run "node latency.mjs" from online/.
// Both views receive the same real world packets. Only transport time and
// display refresh are simulated. This measures neither wall-clock FPS nor ping.
import {CONFIG,createWorld} from './server.mjs';
import {receiver} from './public/wire.js';
import {motionView} from './public/motion.js';

const profiles=[
  {name:'normal',rttMs:[40]},
  {name:'jitter',rttMs:[100,200,120,180,150]},
  {name:'slow',rttMs:[600]},
  {name:'lost',rttMs:[150],lostReply:5}
];
const press=17,release=2517,end=4800,pollDelay=80,retryDelay=250;
const round=x=>Math.round(x*100)/100;
const max=values=>round(Math.max(...values));

function replay(profile,hz){
  const world=createWorld(()=>{},()=>.5),me=world.join('Local'),peer=world.join('Peer');
  const epoch=Date.now(),wire=receiver(),poses=motionView(),frames=[];
  function snapshot(now,ack){
    const query=new URLSearchParams('frame='+ack+'&motionDelta=1&dropDelta=1&herdDelta=1');
    return JSON.parse(JSON.stringify(world.state(me.token,epoch+now,null,null,query)));
  }
  // Start just after a stationary baseline. Both players hold right for
  // the same interval. A detected connection failure clears both controls.
  let state=wire.read(snapshot(0,0)),axis=0,stop=release,waiting=false;
  // The stationary baseline just completed at the profile's initial RTT.
  poses.sync(state,0,true,profile.rttMs[0]);
  let send=pollDelay,arrive,receive,packet,seq=0,attempt=0,direction,frame=0;
  let resyncMs=null,lostAt,timeoutTicks=0,lastInput;
  for(let now=0;now<=end;now++){
    if(now===press||now===release){
      axis=now===press?1:0;
      poses.input(axis,0,now);
    }
    if(now===send){
      const rtt=profile.rttMs[attempt++%profile.rttMs.length];
      arrive=now+rtt/2;receive=now+rtt;
      direction=axis;
      if(!waiting)seq++; // Replayed command keeps its original sequence.
    }
    if(now===arrive){
      for(const p of [me,peer])world.input(p.token,{seq,x:direction},epoch+now);
      if(!waiting)lastInput=now;
      packet=snapshot(now,waiting?0:wire.ack);
    }
    if(now%CONFIG.tickMs===0){
      if(axis&&now-lastInput>CONFIG.inputTimeout)timeoutTicks++;
      world.tick(epoch+now);
    }
    if(now===receive){
      if(attempt===profile.lostReply){
        // Simulate an immediate transport error at expected delivery time,
        // not the separate four-second hung-request timeout.
        waiting=true;axis=0;lostAt=stop=now;poses.reset();
        send=now+retryDelay;
      }else{
        state=wire.read(packet);
        poses.sync(state,now,!packet.base,(receive-arrive)*2);
        if(waiting){
          if(packet.base!==0)throw Error('Expected a full recovery frame');
          resyncMs=now-lostAt;
        }
        waiting=false;send=now+pollDelay;
      }
    }
    if(now!==Math.round(frame*1000/hz))continue;
    frame++;
    if(waiting)continue;
    poses.frame(now);
    const [a,b]=state.players;
    // The 4.19 renderer displays the most recently received x coordinate.
    // In this straight-line scenario y stays constant and the camera is fixed.
    frames.push({now,old:[a.x,b.x],current:[poses.actor(a).x,poses.actor(b).x]});
  }
  const final=world.state(me.token,epoch+end).players.map(p=>p.x);
  function metrics(key){
    const initial=frames[0][key];
    const first=frames.find(f=>f[key][0]!==initial[0]);
    // Count peer steps only after the first actual displacement is available
    // on the network and while input is held. Include the first visible jump.
    const steps=[],localSteps=[];
    let backtrack=0;
    for(let i=1;i<frames.length;i++){
      const f=frames[i];
      // Include release corrections and the first frame after resync.
      const dx=f[key][0]-frames[i-1][key][0];
      localSteps.push(Math.abs(dx));
      // Only rightward input was issued. Negative steps are corrections.
      if(dx<0)backtrack-=dx;
      if(f.now<stop&&f.old[1]!==initial[1])steps.push(Math.abs(f[key][1]-frames[i-1][key][1]));
    }
    const lastWrong=frames.findLastIndex(f=>f.now<stop||f[key].some((x,i)=>x!==final[i]));
    return {
      firstMotionMs:first?first.now-press:null,
      selfMaxStep:max(localSteps),selfBacktrack:round(backtrack),
      peerFrames:steps.length,peerStillPct:round(100*steps.filter(x=>x===0).length/steps.length),
      peerMaxStep:max(steps),
      maxSelfOffset:max(frames.map(f=>Math.abs(f[key][0]-f.old[0]))),
      maxLead:max(frames.map(f=>f[key][0]-f.old[0])),
      maxPeerOffset:max(frames.map(f=>Math.abs(f[key][1]-f.old[1]))),
      settledMs:lastWrong===frames.length-1?null:frames[lastWrong+1].now-stop,
      finalError:max(frames.at(-1)[key].map((x,i)=>Math.abs(x-final[i])))
    };
  }
  return {...profile,hz,stopMs:stop,resyncMs,timeoutTicks,old:metrics('old'),current:metrics('current')};
}

export function benchmark(){
  return {pressMs:press,releaseMs:release,endMs:end,pollDelayMs:pollDelay,retryDelayMs:retryDelay,
    tickMs:CONFIG.tickMs,inputTimeoutMs:CONFIG.inputTimeout,
    runs:[30,60].flatMap(hz=>profiles.map(profile=>replay(profile,hz)))};
}
if(import.meta.main)console.log(JSON.stringify(benchmark(),null,2));
