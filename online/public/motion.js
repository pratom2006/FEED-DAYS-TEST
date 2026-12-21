import {fdTownLineClear,fdTownSlide} from './town.js?v=4.69.0';

// Render-only coordinates. Neither commands nor the wire baseline ever
// reference a pose. Times use the same monotonic clock as requestAnimationFrame.
const speed=135/1000,tickMs=50,stale=450,maxLead=150,snap=88;
const clamp=(v,min,max)=>Math.min(max,Math.max(min,v));

export function motionView(){
  const tracks=new Map(),known=new Map();
  let state,last=0,interval=100,x=0,y=0,pressed=0,serial=0;
  let slowLink=false,starting=false,previousRtt=0,release,snapDistance=snap;
  function reset(){
    state=undefined;last=x=y=pressed=serial=0;interval=100;
    slowLink=starting=false;previousRtt=0;release=null;snapDistance=snap;
    known.clear();tracks.clear();
  }
  function actor(raw){return tracks.get(raw.id)?.view??raw}
  function active(){return tracks.size>0}
  function graceFor(raw){
    // A confirmed walk can hold the same single predicted tick through a
    // 200 ms RTT rise plus the 80 ms poll delay. Never add another tick.
    return slowLink?clamp(previousRtt+(raw.moving?300:180),stale,1000):stale;
  }
  function place(t,now){
    const mix=clamp((now-t.start)/t.duration,0,1);
    t.view.x=t.fromX+(t.toX-t.fromX)*mix;
    t.view.y=t.fromY+(t.toY-t.fromY)*mix;
    return mix===1;
  }
  function target(raw,from,to,now,duration,preview=false,delay=0){
    const distance=Math.hypot(to.x-from.x,to.y-from.y);
    const prior=tracks.get(raw.id);
    if(prior&&prior.toX===to.x&&prior.toY===to.y&&prior.preview===preview){
      prior.view={...to,x:from.x,y:from.y};
      return;
    }
    if((!distance&&!preview)||distance>snapDistance||
      (state.world.map==='town'&&!fdTownLineClear(from,to))){
      tracks.delete(raw.id);return;
    }
    // Spread a long confirmed stride over more frames, including its final
    // stopped sample. Never extend a predicted step or wait another full RTT.
    if(slowLink&&!preview)duration=Math.max(duration,Math.min(350,distance/(2*speed)));
    const view={...to,x:from.x,y:from.y};
    tracks.set(raw.id,{fromX:from.x,fromY:from.y,toX:to.x,toY:to.y,
      start:now+delay,duration:Math.max(1,duration),preview,view});
  }
  function local(raw,from,now){
    const effects=state.progress?.ailments;
    if(effects?.stun||effects?.root||state.progress?.hp<=0){
      tracks.delete(raw.id);return;
    }
    const grace=graceFor(raw);
    if(!(x||y)||(slowLink&&!starting)||now-last>=grace||(!raw.moving&&now-pressed>=grace)){
      // Do not pull back on a still-moving packet sent just before release.
      const wait=release&&raw.moving&&release.until>now&&
        (from.x-raw.x)*release.x+(from.y-raw.y)*release.y>0;
      target(raw,from,wait?{...raw,moving:false}:raw,now,Math.min(interval,120),false,wait?release.until-now:0);
      return;
    }
    const rate=speed*(effects?.slow ? 0.5 : 1);
    // On a known slow link show only one tick at the start. Hold it while
    // the first real displacement is in flight, never add it on each reply.
    const lead=(slowLink?tickMs:clamp(interval+15,85,maxLead))*rate;
    const goal={...raw,moving:true};
    if(state.world.map==='town')fdTownSlide(goal,x*lead,y*lead);
    else{
      goal.x=clamp(raw.x+x*lead,22,state.world.width-22);
      goal.y=clamp(raw.y+y*lead,22,state.world.height-22);
    }
    // An attack may lock facing independently of the movement joystick.
    if(!raw.attacking){
      const angle=Math.round(Math.atan2(y,x)/(Math.PI/4))*Math.PI/4;
      goal.dx=Math.round(Math.cos(angle)*1000)/1000;
      goal.dy=Math.round(Math.sin(angle)*1000)/1000;
    }
    const travel=Math.hypot(goal.x-from.x,goal.y-from.y)/(rate*Math.hypot(x,y));
    target(raw,from,goal,now,Math.min(maxLead,travel),true);
  }
  function frame(now){
    for(const [id,t] of tracks){
      const done=place(t,now);
      if(!t.preview){
        if(done)tracks.delete(id);
      }else{
        const raw=known.get(id).raw;
        const expires=(raw.moving?last:Math.min(last,pressed))+graceFor(raw);
        if(now>=expires){
          target(raw,t.view,raw,expires,100);
          const correction=tracks.get(id);
          if(correction&&place(correction,now))tracks.delete(id);
        }
      }
    }
  }
  function input(horizontal,vertical,now){
    const a=clamp(horizontal,-1,1),b=clamp(vertical,-1,1);
    const length=Math.max(1,Math.hypot(a,b));
    if(!state||x===a/length&&y===b/length)return;
    frame(now);
    starting=!!(a||b)&&(!(x||y)||starting);
    release=!a&&!b?{x,y,until:now+Math.min(160,interval+15)}:null;
    x=a/length;y=b/length;pressed=now;
    const raw=known.get(state.self)?.raw;
    if(raw)local(raw,actor(raw),now);
  }
  function sync(next,now,fresh=false,roundTrip=0){
    const delayed=roundTrip+80>=stale||!!state&&now-last>=stale;
    if(fresh||!state||next.self!==state.self||next.world.map!==state.world.map||
      now-last>1000||now<last)reset();
    if(state){
      frame(now);
      interval=clamp(now-last,50,170);
      // When RTT falls, replies can be closer together than the server
      // samples. Estimate the reduction in return time on a symmetric link.
      const saved=roundTrip>0?Math.max(0,previousRtt-roundTrip)/2:0;
      const elapsed=Math.min(1000,now-last+saved);
      // Allow whole ticks plus rounding at both endpoints on the 1/8 grid.
      snapDistance=Math.max(snap,Math.ceil(elapsed/tickMs)*tickMs*speed+Math.SQRT2/8);
    }
    // When updates arrive beyond the server's input lifetime, projecting
    // another step on each response would cause repeated backwards motion.
    slowLink=delayed;previousRtt=roundTrip;
    last=now;state=next;serial++;
    for(const raw of next.players){
      const old=known.get(raw.id);
      if(old){
        const from=actor(old.raw);
        if(raw.id===state.self&&(raw.x!==old.raw.x||raw.y!==old.raw.y))starting=false;
        if(Math.hypot(raw.x-old.raw.x,raw.y-old.raw.y)>snapDistance)tracks.delete(raw.id);
        else if(raw.id===state.self)local(raw,from,now);
        else if(raw!==old.raw)target(raw,from,raw,now,interval);
        old.raw=raw;old.seen=serial;
      }else known.set(raw.id,{raw,seen:serial});
    }
    for(const [id,row] of known)if(row.seen!==serial){
      tracks.delete(id);known.delete(id);
    }
  }
  return {sync,input,frame,actor,active,reset};
}
