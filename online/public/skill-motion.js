import {spellKeys} from './wire.js?v=4.80.0';
import {paintSkill} from './skill-art.js?v=4.80.0';

// Only a cast's primary target carries a code. A multi-target cast paints
// a single field while every hit keeps its individual damage label.
export function skillMotion(){
 let self,map,localId=0,publicId=0;
 const local=[],others=[],fresh=new Set();
 function pause(){local.length=others.length=0;fresh.clear()}
 function clear(){pause();self=map=undefined;localId=publicId=0}
 function sync(s,hidden=false){
  if(map!==s.world.map||self!==s.self){clear();map=s.world.map;self=s.self}
  fresh.clear();
  if(hidden)pause();
  const me=s.players.find(p=>p.id===self);
  for(const [id,,x,y,,kind,radius,code] of s.fx??[]){
   if(id<=localId||kind!=='skill'||!Number.isInteger(code)||!spellKeys[code])continue;
   localId=id;
   if(hidden||!me)continue;
   local.push({key:spellKeys[code],x,y,radius,start:null});
  }
  if(local.length>12)local.splice(0,local.length-12);
  if(!others.length&&!s.spellCasts?.length)return false;
  const live=new Set(s.players.map(p=>p.id));
  let count=0;
  for(const e of others)if(live.has(e.id))others[count++]=e;
  others.length=count;
  // Rows may arrive in actor order, not sequence order. Consume each
  // confirmation once, including while hidden or on a recovery baseline.
  const floor=publicId;
  for(const [seq,id,code,sx,sy,x,y,radius] of s.spellCasts??[]){
   if(seq<=floor||id===self||!live.has(id)||!spellKeys[code])continue;
   publicId=Math.max(publicId,seq);
   if(hidden||!me)continue;
   fresh.add(id);
   others.push({id,key:spellKeys[code],sx,sy,x,y,radius,start:null,
     distance:(me.x-x)**2+(me.y-y)**2});
  }
  if(fresh.size&&others.length>3)others.sort((a,b)=>a.distance-b.distance);
  return fresh.size>0;
 }
 function advance(list,now){
  let n=0;
  for(const e of list){
   e.start??=now;
   if(now-e.start<520)list[n++]=e;
  }
  list.length=n;
 }
 function frame(now){advance(local,now);advance(others,now)}
 function draw(g,now,me,mode,layer){
  if(mode==='off')return;
  if(mode!=='light'){
   // Automatic mode limits nearby decorations, never the player's own cast.
   const max=mode==='full'?others.length:Math.min(3,others.length);
   const detail=mode!=='full'&&others.length+local.length>3?1:2;
   for(let i=max-1;i>=0;i--){
    const e=others[i];
    paintSkill(g,e.key,e.sx,e.sy,e.x,e.y,e.radius,now-e.start,detail,layer);
   }
  }
  for(const e of local){
   e.sx??=me.x;e.sy??=me.y-(me.pet==='ม้า'?14:0);
   paintSkill(g,e.key,e.sx,e.sy,e.x,e.y,e.radius,now-e.start,mode==='light'?1:2,layer);
  }
 }
 return {sync,frame,draw,clear,pause,label:skillLabel,casting:id=>fresh.has(id),active:()=>local.length>0||others.length>0};
}
// Pick once on first paint. Test the entire 35 px rise, not only the
// initial baseline. Prefer a free side of the victim away from the caster.
const lanes=[[1,-16],[-1,-16],[1,-3],[-1,-3],[0,-106],[1,-83],[-1,-83],
 [1.55,-18],[-1.55,-18],[0,79],[1,59],[-1,59],[0,-167],[0,140]];
export function skillLabel(f,me,actors,placed,camX,camY,width,height){
 const half=13+String(f.amount).length*5.5;
 const side=f.x<(me?.x??f.x)?-1:1;
 const gap=57+half;
 let best=Infinity,bx,by;
 for(const [offset,dy] of lanes){
  const x=Math.max(camX+65,Math.min(camX+width-65,f.x+side*gap*offset));
  const y=Math.max(camY+57,Math.min(camY+height-8,f.y+dy));
  let cost=Math.abs(x-f.x)<half+38&&y-f.y> -96&&y-f.y<75?15:0;
  for(const p of placed){
   if(Math.abs(p.x-x)<half+32&&Math.abs(p.y-y)<60)cost+=Math.abs(p.y-y)<25?1000:40;
  }
  // Actors are sorted from top to bottom. Account for the name, health
  // bar and the wider antlers of the stag separately from the face.
  for(const a of actors){
   const dy=y-a.y;
   if(dy>80)continue;
   if(dy< -136)break;
   const dx=Math.abs(a.x-x);
   if(dx>half+78)continue;
   const large=a.kind===3||a.boss;
   const bar=a.kind===3?99:a.kind===2?62:a.spec||a.boss?69:a.maxHP?55:a.pet==='ม้า'?63:45;
   if(dx<half+(large?51:32)&&dy> -bar&&dy<75)cost+=12;
   if(dx<half+(large?76:55)&&dy> -bar-31&&dy<58-bar)cost+=9;
  }
  if(cost<best){best=cost;bx=x;by=y}
  if(!cost)break;
 }
 return {x:bx,y:by};
}
