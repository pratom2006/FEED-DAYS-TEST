import {bossMotion} from './boss-motion.js?v=4.93.0';
import {paintCreature} from './creatures.js?v=4.93.0';
import {paintCoveCreature} from './cove-creatures.js?v=4.93.0';
import {guardMotion} from './hero-guard.js?v=4.93.0';
import {herdMotion} from './herd-motion.js?v=4.93.0';

// Recoil and outgoing strikes have independent lifetimes. Death poses are
// short-lived drawings, never targets. Only the display uses eased positions.
export function creatureRenderer(make){
 const seen=new Map(),playing=new Map(),idle=new Map();
 const boss=bossMotion();
 const guards=guardMotion(),motion=herdMotion(),struck=new Map(),attacks=new Map();
 let zone=null,owner;
 function pause(){boss.clear();guards.clear();playing.clear();attacks.clear();motion.reset()}
 function clear(){pause();seen.clear();struck.clear();idle.clear();zone=null;owner=undefined}
 function sync(s,hidden=false,now=0,fresh=false,roundTrip=0){
  if(zone!==s.world.map||owner!==s.self){clear();zone=s.world.map;owner=s.self}
  if(hidden)pause();
  guards.sync(s);
  boss.sync(s,hidden,now,roundTrip);
  for(const [id,event] of playing){
   const life=id===0?s.monster?.life:s.lives?.[id];
   if(!event.dead&&(life??1)!==event.life)playing.delete(id);
  }
  for(const row of s.reactions??[]){
   const [seq,id,kind,x,y,dir,power,dead,delay]=row;
   if(seq<=(seen.get(id)??0))continue;
   seen.set(id,seq);
   if(hidden)continue;
   const life=(id===0?s.monster?.life:s.lives?.[id])??1;
   const latest={id,kind,x,y,dir,power,dead,delay,start:null,life};
   const prior=motion.point(id);
   if(dead&&delay&&!fresh&&prior?.moving&&Math.hypot(prior.x-x,prior.y-y)<80){
    latest.from={x:prior.x,y:prior.y};
   }
   const current=playing.get(id);
   // A crowd can hit faster than the windup. Keep the first contact and
   // at most one follow-up per creature. A kill always takes precedence.
   if(current&&!current.dead&&!dead){
    if(!current.next||delay===0)current.next=latest;
   }else playing.set(id,latest);
  }
  if(!hidden)motion.sync(s,now,fresh,boss.dash());
  const live=id=>id===0?s.monster?.hp&&(s.monster.life??1):motion.point(id)?.life;
  for(const [id,event] of playing){
   const alive=live(id);
   // Leaving the camera cannot synthesize a kill. A new life cancels a fall.
   if(Boolean(alive)===Boolean(event.dead))playing.delete(id);
   else if(!event.dead&&event.start===null)motion.arriveBy(id,now,Math.max(60,event.delay));
  }
  for(const [id,a] of attacks)if(live(id)!==a.life)attacks.delete(id);
  for(const [seq,id,life,dir,delay,first,last] of s.strikes??[]){
   if(seq<=(struck.get(id)??0))continue;
   struck.set(id,seq);
   if(hidden||live(id)!==life)continue;
   const prior=attacks.get(id);
   // The owner's counter wins in a crowd. Don't let a stream of public
   // events restart this creature's windup before any contact is drawn.
   if(prior&&first===undefined&&(prior.contact===null||now<prior.contact+80))continue;
   const windup=id===0||motion.point(id)?.kind===0?110:delay;
   const attack={dir,delay,windup,life,first,last,contact:null};
   attacks.set(id,attack);
   guards.queue(s,seq,attack);
   motion.arriveBy(id,now,delay);
  }
 }
 function strikeFor(effectId){
  for(const a of attacks.values()){
   if(effectId>=a.first&&effectId<=a.last)return a;
  }
 }
 const contactFor=id=>strikeFor(id)?.contact;
 function frame(now){
  motion.frame(now);
  for(const [id,a] of attacks){
   a.contact??=now+a.delay;
   if(now-a.contact>=220)attacks.delete(id);
  }
  guards.frame(now);
  for(const [id,e] of playing){
   e.start??=now+e.delay;
   if(e.from){
    const t=Math.min(1,Math.max(0,(e.start-now)/e.delay));
    e.display={id:e.id,kind:e.kind,x:e.x+(e.from.x-e.x)*t,y:e.y+(e.from.y-e.y)*t};
    if(!t){delete e.from;delete e.display}
   }
   const next=e.next;
   if(next){
    next.start??=now+next.delay;
    // Earlier contacts (for example an arrow) can preempt a windup.
    // Otherwise allow at least 110 ms to see the first recoil.
    if(next.start<e.start||now>=Math.max(e.start+110,next.start)){
     if(next.start>=e.start)next.start=Math.max(e.start+110,next.start);
     playing.set(id,next);
     if(now-next.start>=(next.power?460:320))playing.delete(id);
     continue;
    }
   }
   if(now-e.start>=(e.dead?800:e.power?460:320)){
    if(next)playing.set(id,next);
    else playing.delete(id);
   }
  }
 }
 function compose(actors,playerPose){
  let list;
  if(motion.active()||playerPose||boss.dash()){
   for(let i=0;i<actors.length;i++){
    const actor=actors[i];
    let shown=actor;
    if(actor.spec){
     const p=motion.point(actor.id);
     if(!p?.moving&&!p?.dash)continue;
     if(p.raw!==actor){p.raw=actor;p.view={...actor}}
     shown=p.view;shown.x=p.x;shown.y=p.y;
    }else if(playerPose&&actor.id!==undefined)shown=playerPose(actor);
    if(shown===actor)continue;
    list??=actors.slice();
    list[i]=shown;
   }
  }
  for(const e of playing.values())if(e.dead){
   list??=actors.slice();
   const fall=e.display??e;
   list.push({fall,y:fall.y});
  }
  return list?list.sort((a,b)=>a.y-b.y):actors;
 }
 function draw(g,id,kind,x,y,now,mode){
  const paint=zone==='cove'?paintCoveCreature:paintCreature;
  const e=playing.get(id),age=e?now-e.start:-1;
  const p=motion.point(id),a=attacks.get(id);
  const phase2=kind===3&&boss.phase2();
  const charge=kind===3?boss.charge(now):undefined;
  const stagger=kind===3?boss.stagger(now):undefined;
  const step=!charge&&p?.moving&&mode!=='off'?p.step:undefined;
  const wave=kind===3?boss.stance(now):undefined;
  const attack=a&&a.delay!==0&&now>=a.contact-a.windup?{dir:a.dir,t:now-a.contact,windup:a.windup}:null;
  if(age<0&&!attack&&!charge&&wave===undefined&&stagger===undefined){
   // Twelve distance-based poses per species, shared by all
   // creatures and directions. Light mode reuses every other pose.
   const skip=mode==='light'?2:1;
   const index=step===undefined?0:1+(Math.round(step*6/Math.PI/skip)*skip)%12;
   // sync clears tiles on map changes. Boss phases get separate tiles.
   const key=(phase2?6:kind)*16+index;
   let tile=idle.get(key);
   if(!tile){
    tile=make();
    tile.width=kind===3?128:88;
    tile.height=kind===3?120:88;
    const ctx=tile.getContext('2d');
    ctx.translate(tile.width/2,tile.height-30);
    paint(ctx,kind,-1,0,0,false,2,{phase2,step:index?(index-1)*Math.PI/6:undefined});
    idle.set(key,tile);
   }
   g.drawImage(tile,x-tile.width/2,y-tile.height+30);
   return;
  }
  const detail=mode==='off'?0:mode==='light'||mode==='auto'&&playing.size+attacks.size>6?1:2;
  g.save();g.translate(x,y);
  paint(g,kind,age,e?.dir,e?.power,!!e?.dead,detail,{step,attack,charge,stagger,
    phase2,moon:phase2&&boss.moon(),stomp:attack?undefined:wave});
  g.restore();
 }
 return {sync,frame,compose,draw,clear,pause,boss,point:motion.point,contactFor,strikeFor,guardFor:guards.pose,
   active:()=>boss.active()||guards.active()||playing.size>0||attacks.size>0||motion.active()};
}
