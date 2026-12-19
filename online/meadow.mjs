import {attackRange} from './public/stats.js';
// Coordinates in world units. Patrol and chase speeds are units per second.
export const meadowMap={map:'meadow',width:1920,height:1280,species:[
 {name:'สไลม์ใบชา',mood:'ปกติ',hp:60,xp:25,gold:5,speed:32,damage:4,delay:5000},
 {name:'กระต่ายจันทร์',mood:'รักสงบ',hp:80,xp:45,gold:7,speed:72,damage:4,delay:7000},
 {name:'หมาป่าเถ้า',mood:'ดุร้าย',hp:110,xp:70,gold:10,speed:95,damage:7,delay:9000},
 {name:'ราชันกวางจันทรา',mood:'บอส',hp:600,xp:240,gold:50,speed:72,damage:12,delay:60000}
]};
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const patrol=[[26,0],[12,23],[-25,10],[-10,-21]];
function move(m,x,y,step){
 const d=Math.hypot(x-m.x,y-m.y);
 if(d<=step){m.x=x;m.y=y;return true}
 m.x+=(x-m.x)*step/d;m.y+=(y-m.y)*step/d;
 return false;
}
export function createMeadow(){
 const mobs=[];
 for(let row=0;row<3;row++)for(let col=0;col<4;col++){
   const kind=(col+row)%3,spec=meadowMap.species[kind];
   for(const [x,y] of [[0,0],[109,-64],[92,79]]){
     const home={x:310+col*440+x,y:235+row*400+y};
     mobs.push({id:mobs.length+1,kind,home,...home,spec,maxHP:spec.hp,hp:spec.hp,
       reviveAt:0,enemy:null,nextHit:0,leg:mobs.length%4,returning:false});
   }
 }
 const home={x:960,y:440},spec=meadowMap.species[3];
 const boss={id:mobs.length+1,boss:true,kind:3,home,...home,spec,maxHP:spec.hp,hp:spec.hp,
   reviveAt:0,enemy:null,nextHit:0,leg:0,returning:false};
 mobs.push(boss);
 function nearby(origin,radius){
   return mobs.filter(m=>m!==origin&&m.hp>0&&distance(m,origin)<=radius)
     .sort((a,b)=>distance(a,origin)-distance(b,origin)).slice(0,4);
 }
 function select(p,id){
   if(id===null){p.target=null;return true}
   const m=Number.isInteger(id)&&mobs[id-1];
   if(!m?.hp||distance(p,m)>650)return false;
   p.target=id;return true;
 }
 function pick(p){
   const chosen=mobs[p.target-1];
   if(chosen?.hp&&distance(p,chosen)<=650)return chosen;
   p.target=null;
   let best=null,min=Infinity;
   for(const m of mobs)if(m.hp){
     const d=(m.x-p.x)**2+(m.y-p.y)**2;
     if(d<min){best=m;min=d}
   }
   return best;
 }
 function hit(m,p){
   if(m.kind===1){
     for(const ally of mobs)if(ally.kind===1&&ally.hp&&distance(m,ally)<=235){
       ally.enemy=p.id;ally.returning=false;
     }
   }else if(m.kind>=2&&m.hp){m.enemy=p.id;m.returning=false}
 }
 function tick(players,now,seconds,strike){
   const local=new Map();
   for(const p of players.values())if(p.map==='meadow'&&now-p.lastSeen<=3000)local.set(p.id,p);
   for(const m of mobs){
     if(!m.hp){
       if(now>=m.reviveAt)Object.assign(m,m.home,{hp:m.maxHP,enemy:null,returning:false,reviveAt:0,nextHit:0});
       continue;
     }
     if(!local.size){m.enemy=null;m.returning=true;continue}
     let q=local.get(m.enemy);
     if(m.enemy&&(!q||q.map!=='meadow'||distance(q,m.home)>320)){
       q=null;m.enemy=null;m.returning=true;
     }
     if(m.returning){
       if(move(m,m.home.x,m.home.y,100*seconds))m.returning=false;
       continue;
     }
     if(!q&&m.kind>=2){
       let best=m.boss?190:170;
       for(const p of local.values())if(p.map==='meadow'){
         const d=distance(p,m);
         if(d<=best){q=p;best=d}
       }
       if(q)m.enemy=q.id;
     }
     if(q){
       if(distance(m,q)>46)move(m,q.x,q.y,m.spec.speed*seconds);
       else if(now>=m.nextHit){m.nextHit=now+1400;strike(q,m)}
     }else{
       const [dx,dy]=patrol[m.leg];
       if(move(m,m.home.x+dx,m.home.y+dy,seconds*24))m.leg=(m.leg+1)%patrol.length;
     }
   }
 }
 function view(p,now=Date.now()){
   const x=Math.max(0,Math.min(960,p.x-480)),y=Math.max(0,Math.min(640,p.y-320));
   const herd=[];
   for(const m of mobs)if(m.hp&&m.x>=x-70&&m.x<=x+1030&&m.y>=y-70&&m.y<=y+710)
     herd.push([m.id,m.kind,Math.round(m.x),Math.round(m.y),m.hp,!!m.enemy]);
   if(p.target&&!herd.some(a=>a[0]===p.target))p.target=null;
   // Use exact world coordinates; the display rows are rounded to whole units.
   const targetInRange=p.target!=null&&distance(p,mobs[p.target-1])<=attackRange(p.bag?.equipped?.weapon?.weapon);
   return {herd,targetInRange,bossState:[Math.round(boss.x),Math.round(boss.y),boss.hp,
     Math.max(0,Math.ceil((boss.reviveAt-now)/1000))],target:p.target??null};
 }
 return {select,pick,hit,tick,view,nearby};
}
