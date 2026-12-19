import {paintCreature} from './creatures.js';

// Replay protection is scoped to the map and session. Live actors still use
// authoritative positions. Death poses are short-lived drawings, never targets.
export function creatureRenderer(make){
 const seen=new Map(),playing=new Map(),idle=new Map();
 let zone=null;
 function pause(){playing.clear()}
 function clear(){pause();seen.clear();idle.clear();zone=null}
 function sync(s,hidden=false){
  if(zone!==s.world.map){clear();zone=s.world.map}
  if(hidden)pause();
  for(const row of s.reactions??[]){
   const [seq,id,kind,x,y,dir,power,dead,delay]=row;
   if(seq<=(seen.get(id)??0))continue;
   seen.set(id,seq);
   if(hidden)continue;
   const latest={id,kind,x,y,dir,power,dead,delay,start:null};
   const current=playing.get(id);
   // A crowd can hit faster than the windup. Keep the first contact and
   // at most one follow-up per creature. A kill always takes precedence.
   if(current&&!current.dead&&!dead){
    if(!current.next||delay===0)current.next=latest;
   }else playing.set(id,latest);
  }
  for(const [id,event] of playing){
   const alive=id===0?!!s.monster?.hp:s.herd?.some(m=>m[0]===id&&m[4]>0);
   // Leaving the camera cannot synthesize a kill. A new life cancels a fall.
   if(Boolean(alive)===Boolean(event.dead))playing.delete(id);
  }
 }
 function frame(now){
  for(const [id,e] of playing){
   e.start??=now+e.delay;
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
 function compose(actors){
  let list;
  for(const e of playing.values())if(e.dead){
   list??=actors.slice();
   list.push({fall:e,y:e.y});
  }
  return list?list.sort((a,b)=>a.y-b.y):actors;
 }
 function draw(g,id,kind,x,y,now,mode){
  const e=playing.get(id),age=e?now-e.start:-1;
  if(age<0){
   // Reuse an idle sprite per species. The stag has taller antlers.
   let tile=idle.get(kind);
   if(!tile){
    tile=make();
    tile.width=kind===3?120:80;
    tile.height=kind===3?112:80;
    const ctx=tile.getContext('2d');
    ctx.translate(tile.width/2,tile.height-28);
    paintCreature(ctx,kind);
    idle.set(kind,tile);
   }
   g.drawImage(tile,x-tile.width/2,y-tile.height+28);
   return;
  }
  const detail=mode==='off'?0:mode==='light'?1:mode==='auto'&&playing.size>6?1:2;
  g.save();g.translate(x,y);
  paintCreature(g,kind,age,e.dir,e.power,!!e.dead,detail);
  g.restore();
 }
 return {sync,frame,compose,draw,clear,pause,active:()=>playing.size>0};
}
