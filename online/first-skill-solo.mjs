import {createSolo,slotKey} from '../play/solo.js';
import assert from 'node:assert/strict';
import {generator} from './first-skill-bench.mjs';
const baseline=['spark','quake','leaf','wave'];
const usable=new Set(['rush','frost','dew','ray']);
const studyMs=2600,castMs=1000,statMs=2400;
// createSolo captures its random function synchronously. Always restore the
// native source before sending inputs. Use a separate in-memory save per run.
export function soloTrial(seed,lesson=false){
 const native=Math.random,data=new Map();
 let game;
 try{
  Math.random=generator(seed);
  game=createSolo({getItem:key=>data.get(key)??null,setItem:(key,v)=>data.set(key,v)},err=>{throw Error(err)});
 }finally{Math.random=native}
 const start=Date.now(),r={seed,kills:0},seen=new Set();
 let t=0,seq=0,bag,bv,s,target,waitUntil=1000,next='attack',candidate,key,drop;
 const spots=new Map();
 function read(command={}){
  const state=game.sync(bv===undefined?'':'?bag='+bv,{token:game.token,seq:++seq,...command},start+t);
  if(state.bag){bag=state.bag; bv=state.bagVersion}
  return state;
 }
 s=read();
 assert.deepEqual(s.skills.bar.filter(Boolean),baseline);
 assert.equal(s.world.map,'meadow');
 assert.equal(bag.equipped.weapon.weapon,'sword');
 assert.ok(bag.auto);
 for(;t<600000;){
  t+=200;
  for(let i=150;i>=0;i-=50)game.tick(start+t-i);
  const p=s.players[0];
  const dist=(x,y)=>Math.hypot(x-p.x,y-p.y);
  const toward=(x,y,stop)=>dist(x,y)<stop?{}:{x:(x-p.x)/dist(x,y),y:(y-p.y)/dist(x,y)};
  const live=s.herd.filter(m=>m[0]<=3&&m[4]>0).sort((a,b)=>dist(a[2],a[3])-dist(b[2],b[3]));
  const creature=live.find(m=>m[0]===target)??live[0];
  target=creature?.[0];
  const cmd={};
  if(t>=waitUntil){
   if(next==='lesson'){
    cmd.skill={type:'firstLearn',key};
   }else if(next==='learn'){
    const item=bag.slots[candidate];
    assert.equal(item.skill,key);
    cmd.inventory={type:'use',from:candidate,id:item.id,version:bv};
   }else if(next==='spend'){
    cmd.spend={base:s.progress.stats,add:{VIT:s.progress.points}};
   }else if(next==='cast'){
    const skill=s.skills.known.find(v=>v.key===key),isDew=key==='dew';
    if(isDew&&s.progress.hp<s.progress.maxHP){
     cmd.skill={type:'cast',key,slot:s.skills.bar.indexOf(key)};
    }else if(creature){
     cmd.target=target;
     if(!isDew&&dist(creature[2],creature[3])<=skill.range-10)cmd.skill={type:'cast',key,slot:s.skills.bar.indexOf(key)};
     else {Object.assign(cmd,toward(creature[2],creature[3],35));if(isDew)cmd.attack=true}
    }
   }else if(drop){
    Object.assign(cmd,toward(drop.x,drop.y,40));
   }else if(creature){
    Object.assign(cmd,toward(creature[2],creature[3],35));
    cmd.target=target;cmd.attack=true;
   }
  }
  const old=s;
  s=read(cmd);
  if(s.world.map!=='meadow'){r.stop='died';break}
  if(s.progress.gold>old.progress.gold){
   assert.equal(s.progress.gold-old.progress.gold,5);
   r.kills++;
   r.firstKill??=t;
   waitUntil=t+600;
   target=null;
  }
  for(const d of s.drops)if(d.name.startsWith('ตำรา')&&!seen.has(d.id)){
    seen.add(d.id);spots.set(d.id,{t,kills:r.kills});
    r.first??=t;r.firstKills??=r.kills;r.firstName??=d.name;
  }
  drop=s.drops.find(d=>spots.has(d.id));
  if(lesson&&s.progress.firstHunt===10&&!key){
    assert.equal(r.kills,10);
    assert.equal(s.progress.firstSpell,'frost');
    r.first??=t;r.firstPick??=t;
    key='frost';r.key=key;r.source='book';r.skillKill=10;r.drop=t;r.pick=t;
    next='lesson';waitUntil=t+studyMs;
  }
  for(const item of bag.slots)if(item?.skill&&spots.has(item.id)){
   if(!r.firstPick){r.firstPick=t;r.firstKey=item.skill}
   if(!baseline.includes(item.skill)&&!r.newPick){r.newPick=t;r.newKey=item.skill;r.newDrop=spots.get(item.id).t;r.newKill=spots.get(item.id).kills}
   // Ignore starter duplicates and the staff-only skill while keeping the
   // starter sword. Track the real ground item through pickup and study.
   if(!key&&usable.has(item.skill)){
     candidate=bag.slots.indexOf(item);key=item.skill;
     r.drop=spots.get(item.id).t;r.pick=t;r.key=key;r.skillKill=spots.get(item.id).kills;
     next='learn';waitUntil=t+studyMs;
   }
  }
  if(cmd.inventory||cmd.skill?.type==='firstLearn'){
    r.learn=t;
    assert.equal(s.skills.bar[4],key);
    assert.equal(s.skills.known.find(v=>v.key===key).xp,0);
    if(cmd.inventory)assert.equal(bag.slots[candidate],null);
    if(lesson)assert.equal(s.progress.firstHunt,undefined);
    next='cast';waitUntil=t+castMs;
  }
  if(cmd.spend){assert.equal(s.progress.points,0);next='attack';waitUntil=t+400}
  if(next==='attack'&&!drop&&s.progress.points){next='spend';waitUntil=t+statMs}
  if(cmd.skill?.type==='cast'){
   const got=s.skills.known.find(v=>v.key===key);
   if(!got.xp)continue;
   assert.equal(got.xp,1);assert.ok(got.wait>0);
   assert.equal(old.progress.mp-s.progress.mp,got.mp);
   assert.equal(JSON.parse(data.get(slotKey)).hero.info.book.known[key].xp,1);
   r.cast=t;r.name=got.name;r.beforeMP=old.progress.mp;r.afterMP=s.progress.mp;r.xp=got.xp;r.cooldown=got.wait;
   if(key==='dew'){r.effect=s.progress.hp-old.progress.hp}
   else r.effect=old.herd.find(m=>m[0]===cmd.target)[4]-(s.herd.find(m=>m[0]===cmd.target)?.[4]??0);
   assert.ok(r.effect>0);
   break;
  }
 }
 game.close();
 if(!r.cast){r.stop??='600s';r.stopMs=t}
 return r;
}

if(import.meta.main){
 const [size='500',offset='0',mode='baseline']=process.argv.slice(2);
 assert.ok(mode==='baseline'||mode==='lesson');
 const n=Number(size),first=Number(offset);
 assert.ok(Number.isSafeInteger(n)&&n>0&&Number.isSafeInteger(first)&&first>=0);
 for(let i=0;i<n;i++)console.log(JSON.stringify(soloTrial(0x53000000+first+i,mode==='lesson')));
}
