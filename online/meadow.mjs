import {aimCharge,inLane,startCharge,advanceCharge} from './charge.mjs';
import {attackRange} from './public/stats.js';
// Coordinates in world units. Patrol and chase speeds are units per second.
export const meadowMap={map:'meadow',width:1920,height:1280,species:[
 {name:'สไลม์ใบชา',mood:'ปกติ',hp:60,xp:25,gold:5,speed:32,damage:4,delay:5000},
 {name:'กระต่ายจันทร์',mood:'รักสงบ',hp:80,xp:45,gold:7,speed:72,damage:4,delay:7000},
 {name:'หมาป่าเถ้า',mood:'ดุร้าย',hp:110,xp:70,gold:10,speed:95,damage:7,delay:9000},
 {name:'ราชันกวางจันทรา',mood:'บอส',hp:600,xp:240,gold:50,speed:72,damage:12,delay:60000}
]};
export const coveMap={map:'cove',width:1920,height:1280,species:[
 {name:'ปูเสฉวนมุก',mood:'ปกติ',hp:90,xp:36,gold:7,speed:28,damage:4,delay:6000},
 {name:'เต่าปะการัง',mood:'รักสงบ',hp:120,xp:65,gold:10,speed:58,damage:5,delay:8000},
 {name:'กระเบนสายฟ้า',mood:'ดุร้าย',hp:155,xp:98,gold:14,speed:108,damage:9,delay:10000},
 {name:'ราชันปูไพลิน',mood:'บอส',hp:900,xp:360,gold:75,speed:76,damage:15,delay:60000}
]};
export const wildMap=map=>map==='meadow'?meadowMap:map==='cove'?coveMap:null;
const coveGroups=[
 [0,310,235],[1,580,395],[2,850,205],[0,1450,200],
 [1,315,825],[2,790,825],[1,1410,1080],[2,1725,585]
];
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const swingMs=1400,stompRadius=76,moonRadius=168,impactMs=320,staggerMs=2000,activeMs=3000;
function inStomp(p,area){
 const d=distance(p,area);
 return d<=area.radius&&d>=(area.inner??0);
}
const patrol=[[26,0],[12,23],[-25,10],[-10,-21]];
function move(m,x,y,step){
 const d=Math.hypot(x-m.x,y-m.y);
 if(d<=step){m.x=x;m.y=y;return true}
 m.x+=(x-m.x)*step/d;m.y+=(y-m.y)*step/d;
 return false;
}
export function createMeadow(zone=meadowMap){
 // A map owns its actors and timers. Keep IDs disjoint even for delayed
 // target requests and short-lived combat events in the same server.
 const mobs=[],map=zone.map,cove=map==='cove',firstID=cove?38:1;
 function addGroup(kind,cx,cy){
   const spec=zone.species[kind];
   for(const [x,y] of [[0,0],[109,-64],[92,79]]){
     const home={x:cx+x,y:cy+y};
     mobs.push({id:firstID+mobs.length,map,kind,home,...home,spec,maxHP:spec.hp,hp:spec.hp,
       reviveAt:0,enemy:null,nextHit:0,leg:mobs.length%4,returning:false});
   }
 }
 if(cove){
   for(const [kind,x,y] of coveGroups)addGroup(kind,x,y);
 }else{
   for(let row=0;row<3;row++)for(let col=0;col<4;col++)addGroup((col+row)%3,310+col*440,235+row*400);
 }
 const home=cove?{x:1340,y:740}:{x:960,y:440},spec=zone.species[3];
 const boss={id:firstID+mobs.length,map,boss:true,kind:3,home,...home,spec,maxHP:spec.hp,hp:spec.hp,
   reviveAt:0,enemy:null,nextHit:0,leg:0,returning:false};
 mobs.push(boss);
 // The third attack replaces a regular hit. The center and deadline
 // cannot follow a new target or move after the ring is announced.
 let swings=0,serial=0,warning=null,impact=null,followUp=null;
 function resetBoss(){
   swings=0;warning=impact=followUp=null;
 }
 function stomp(local,now,strike){
   if(now<warning.at)return;
   const area=warning;
   warning=null;
   impact={...area,at:now};
   followUp=area.echo?'moon':'charge';
   boss.nextHit=now+swingMs;
   // Strike through the usual mitigation, persistence and feedback path.
   // A player that died to another creature earlier in this tick may be in town.
   // Evaluate everyone's mitigation before any lethal hit disbands a guard.
   const pending=[];
   for(const p of local.values())if(p.map===map&&inStomp(p,area))strike(p,boss,pending,area.kind);
   for(const apply of pending)apply();
 }
 function special(local,now,strike){
   if(warning){
     if(warning.kind!=='charge'){stomp(local,now,strike);return true}
     if(now<warning.at)return true;
     impact=startCharge(warning);
     warning=null;
   }
   if(impact?.kind==='charge'){
     if(advanceCharge(impact,boss,local,now,strike)){
       // Contact at the last step counts, even when a shield absorbs it.
       // Release all per-player tracking as soon as the run is complete.
       const missed=impact.hit.size===0;
       boss.nextHit=now+(missed?staggerMs:swingMs);
       impact=missed?{kind:'stagger',id:impact.id,at:now}:null;
     }
     return true;
   }
   if(impact&&now-impact.at<(impact.kind==='stagger'?staggerMs:impactMs))return true;
   impact=null;
   return false;
 }
 function attackView(p,now){
   const area=warning??impact;
   if(!area||!boss.hp)return;
   if(area.kind==='stagger'){
     const left=area.at+staggerMs-now;
     if(left>0&&inView(p,boss))return {bossStagger:{id:area.id,duration:staggerMs,left:Math.min(left,staggerMs)}};
     return;
   }
   if(area.kind==='charge'){
     const {id,kind,x,y,tx,ty,radius,at}=area;
     if(!inView(p,area)&&!inView(p,{x:tx,y:ty})&&!inView(p,boss))return;
     // Keep victim identities and previous positions private.
     const lane={id,kind,x,y,tx,ty,radius};
     if(warning)return {bossWarning:{...lane,duration:swingMs,left:Math.max(0,at-now),inside:inLane(p,area)}};
     return {bossImpact:{...lane,age:area.age,duration:area.duration}};
   }
   if(!inView(p,area))return;
   const {id,x,y,radius,at}=area;
   const ring={id,x,y,radius};
   if(area.kind==='moon'){ring.kind='moon';ring.inner=area.inner}
   if(warning)return {bossWarning:{...ring,duration:swingMs,left:Math.max(0,at-now),inside:inStomp(p,area)}};
   const age=now-at;
   if(age>=0&&age<impactMs)return {bossImpact:{...ring,age}};
 }
 for(const m of mobs)m.life=1;
 function inView(p,m){
   const x=Math.max(0,Math.min(960,p.x-480)),y=Math.max(0,Math.min(640,p.y-320));
   return m.x>=x-70&&m.x<=x+1030&&m.y>=y-70&&m.y<=y+710;
 }
 // Only identify the intended hero to nearby party members. The lane
 // itself stays public and can still hit anyone who crosses it.
 function bossTarget(p,now,teammate){
   const action=warning??impact;
   if(!boss.hp||boss.returning||action?.kind==='stagger'||!inView(p,boss))return;
   const locked=action?.kind==='charge';
   const id=locked?action.aim:boss.enemy;
   if(!id)return;
   const q=teammate(p,id,now);
   if(q&&now-q.lastSeen<=activeMs&&inView(p,q)&&(locked||distance(q,boss.home)<=320))return id;
 }
 // One bit per existing partyVitals slot (party limit 5). Evaluate on the
 // exact combat coordinates, before movement packets round them for display.
 function partyDanger(p,now,vitals,teammate){
   if(!warning||now>=warning.at)return 0;
   const inside=warning.kind==='charge'?inLane:inStomp;
   let mask=0;
   for(let i=0;i<vitals.length;i++){
     const id=vitals[i].id;
     if(id===p.id)continue;
     const q=teammate(p,id,now);
     if(q&&now-q.lastSeen<=activeMs&&inside(q,warning))mask|=1<<i;
   }
   return mask;
 }
 function markable(p,target){
   if(target==='boss')return boss.hp?boss:null;
   const m=Number.isInteger(target)&&target===p.target&&mobs[target-firstID];
   return m?.hp&&distance(p,m)<=650&&inView(p,m)?m:null;
 }
 // A short detour around patrolling aggressive creatures on the approach to the boss.
 // Only steer while closing distance. No relocation or immunity to aggro.
 function approachStep(p,m,d,reach,step){
   step.x=m.x;step.y=m.y;
   if(!m.boss||d<=reach+55)return;
   const vx=(m.x-p.x)/d,vy=(m.y-p.y)/d;
   let closest=260,turn=0;
   for(const foe of mobs){
     if(foe.kind!==2||!foe.hp||foe.enemy||foe.returning)continue;
     const dx=foe.x-p.x,dy=foe.y-p.y,ahead=dx*vx+dy*vy;
     if(ahead<=0||ahead>d)continue;
     const side=dy*vx-dx*vy;
     if(Math.abs(side)>=205)continue;
     const r=Math.hypot(dx,dy);
     if(r>=closest)continue;
     closest=r;
     turn=(side>=0?-1:1)*Math.min(1.25,(205-Math.abs(side))/Math.max(75,ahead*.55));
   }
   if(!turn)return;
   const x=p.x+80*(vx-turn*vy),y=p.y+80*(vy+turn*vx);
   if(x>22&&y>22&&x<zone.width-22&&y<zone.height-22){step.x=x;step.y=y}
 }
 function nearby(origin,radius){
   return mobs.filter(m=>m!==origin&&m.hp>0&&distance(m,origin)<=radius)
     .sort((a,b)=>distance(a,origin)-distance(b,origin)).slice(0,4);
 }
 function select(p,id,life){
   if(id===null&&life===undefined){p.target=null;return true}
   const m=Number.isInteger(id)&&mobs[id-firstID];
   if(!m?.hp||distance(p,m)>650||(life!==undefined&&life!==m.life))return false;
   p.target=id;return true;
 }
 function nearest(p){
   let best=null,min=Infinity;
   for(const m of mobs)if(m.hp){
     const d=(m.x-p.x)**2+(m.y-p.y)**2;
     if(d<min){best=m;min=d}
   }
   return best;
 }
 function pick(p){
   const chosen=mobs[p.target-firstID];
   if(chosen?.hp&&distance(p,chosen)<=650)return chosen;
   p.target=null;
   return nearest(p);
 }
 // Reading a range hint must neither select a monster nor disclose one
 // outside the camera. A failed explicit lock never previews another enemy.
 function castTarget(p){
   const m=p.target==null?nearest(p):mobs[p.target-firstID];
   if(m?.hp&&inView(p,m)&&(p.target==null||distance(p,m)<=650))return m;
 }
 function hit(m,p){
   if(m.boss&&!m.hp)resetBoss();
   if(m.kind===1){
     for(const ally of mobs)if(ally.kind===1&&ally.hp&&distance(m,ally)<=235){
       ally.enemy=p.id;ally.returning=false;
     }
   }else if(m.kind>=2&&m.hp){m.enemy=p.id;m.returning=false}
 }
 function tick(players,now,seconds,strike){
   const local=new Map();
   for(const p of players.values())if(p.map===map&&now-p.lastSeen<=activeMs)local.set(p.id,p);
   for(const m of mobs){
     if(!m.hp){
       if(m.boss)resetBoss();
       if(now>=m.reviveAt)Object.assign(m,m.home,{life:m.life+1,hp:m.maxHP,enemy:null,returning:false,reviveAt:0,nextHit:0});
       continue;
     }
     if(!local.size){
       if(m.boss)resetBoss();
       m.enemy=null;m.returning=true;continue;
     }
     if(m.boss&&special(local,now,strike))continue;
     let q=local.get(m.enemy);
     if(m.enemy&&(!q||q.map!==map||distance(q,m.home)>320)){
       if(m.boss)resetBoss();
       q=null;m.enemy=null;m.returning=true;
     }
     if(m.returning){
       if(move(m,m.home.x,m.home.y,100*seconds))m.returning=false;
       continue;
     }
     if(!q&&m.kind>=2){
       let best=m.boss?190:170;
       for(const p of local.values())if(p.map===map){
         const d=distance(p,m);
         if(d<=best){q=p;best=d}
       }
       if(q)m.enemy=q.id;
     }
     if(q){
       // Wait for the first landing to finish, then re-check the leash.
       // The second ring has its own full warning and the same center.
       if(m.boss&&followUp==='moon'){
         followUp=null;
         warning={id:++serial,kind:'moon',x:Math.round(m.x),y:Math.round(m.y),
           inner:stompRadius,radius:moonRadius,at:now+swingMs};
         continue;
       }
       if(m.boss&&followUp==='charge'){
         const lane=aimCharge(m,q,serial+1,now+swingMs);
         if(lane){
           lane.aim=q.id;
           serial=lane.id;followUp=null;warning=lane;
           m.x=lane.x;m.y=lane.y;
           continue;
         }
       }
       if(distance(m,q)>46)move(m,q.x,q.y,m.spec.speed*seconds);
       else if(now>=m.nextHit){
         m.nextHit=now+swingMs;
         // A rolled-back hit cannot advance the sequence or start a warning.
         const committed=strike(q,m)!==false;
         if(m.boss&&committed)followUp=null;
         if(m.boss&&committed&&++swings===2){
           swings=0;
           // Commit the sequence at windup. Crossing half HP later must
           // never change a move that players already started to dodge.
           warning={id:++serial,x:Math.round(m.x),y:Math.round(m.y),radius:stompRadius,
             at:m.nextHit,echo:m.hp*2<=m.maxHP};
         }
       }
     }else{
       const [dx,dy]=patrol[m.leg];
       if(move(m,m.home.x+dx,m.home.y+dy,seconds*24))m.leg=(m.leg+1)%patrol.length;
     }
   }
 }
 function view(p,now=Date.now()){
   const x=Math.max(0,Math.min(960,p.x-480)),y=Math.max(0,Math.min(640,p.y-320));
   // Keep the six-column movement codec intact. Only visible respawns need
   // an override, and an empty object clears the previous map on a delta.
   const herd=[],lives={};
   for(const m of mobs)if(m.hp&&m.x>=x-70&&m.x<=x+1030&&m.y>=y-70&&m.y<=y+710){
     herd.push([m.id,m.kind,Math.round(m.x),Math.round(m.y),m.hp,!!m.enemy]);
     if(m.life>1)lives[m.id]=m.life;
   }
   if(p.target&&!herd.some(a=>a[0]===p.target))p.target=null;
   // Use exact world coordinates; the display rows are rounded to whole units.
   const targetInRange=p.target!=null&&distance(p,mobs[p.target-firstID])<=attackRange(p.bag?.equipped?.weapon?.weapon);
   return {herd,lives,targetInRange,...attackView(p,now),bossState:[Math.round(boss.x),Math.round(boss.y),boss.hp,
     Math.max(0,Math.ceil((boss.reviveAt-now)/1000))],target:p.target??null};
 }
 return {select,pick,castTarget,hit,tick,view,nearby,inView,markable,approachStep,bossTarget,partyDanger};
}
