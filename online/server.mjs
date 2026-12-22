import {spellKeys,supportKeys} from './public/wire.js';
import {weaponHitCode,direction,weaponContactDelay,buddyDelay} from './public/hero.js';
import {face,destination,advance,prepareTown} from './navigation.mjs';
import {createMeadow,meadowMap,coveMap,wildMap} from './meadow.mjs';
import {inspect} from './guard.mjs';
import {schedule} from './automatic.mjs';
import {actorViews} from './actors.mjs';
import {sender} from './stream.mjs';
import {community} from './social.mjs';
import {partyHunts} from './hunt.mjs';
import {rewardBatch} from './rewards.mjs';
import {stalls} from './stalls.mjs';
import {trading} from './trade.mjs';
import {companionView,setCompanionOption,companionAttack,companionTarget,rememberOpponent} from './companion.mjs';
import {train,petView,updatePetProfile} from './pets.mjs';
import {startRest,restPet,afterPetHit} from './care.mjs';
import {bondReward} from './bond.mjs';
import {bind,cast,skillView,teamKeys,firstHunt,firstSpell,learnFirst} from './skills.mjs';
import {partySupport} from './support.mjs';
import {activeAilments,afflicted,immobilized,meadowAilment,tickAilments,ailmentLabels} from './ailments.mjs';
import {attackRange,isHPHeal,needsHealGuide} from './public/stats.js';
import {combat} from './gear.mjs';
import {createLoot,emptyBag} from './loot.mjs';
import {compactStacks} from './commerce.mjs';
import {rules,fresh,spend,spendPlan,reward} from './progress.mjs';
import {FD_TOWN_W,FD_TOWN_H,FD_TOWN_DEFAULT,fdTownSlide,townGateAt} from './town.mjs';
function place(p,map,players,reactionFloor,now){
 // A hunt acknowledgement belongs to the old map. Keep reward and trade notices.
 if(p.message?.huntMap&&p.message.huntMap!==map)p.message=null;
 const offsets=[0,-52,52,-26,26];
 const occupied=new Set([...players.values()].filter(q=>q.map===map).map(q=>q.x));
 const origin=map==='town'?FD_TOWN_DEFAULT:wildMap(map)?{x:235,y:235}:{x:425,y:310};
 const offset=offsets.find(x=>!occupied.has(origin.x+x))??0;
 Object.assign(p,{map,reactionFloor,mountGuard:null,assistFocus:null,guardFocus:null,buffs:null,practice:false,practiceCleanse:false,ailments:null,statusHits:null,
   route:null,effects:[],target:null,pendingShot:null,attackAim:null,swingUntil:0,x:origin.x+offset,y:origin.y,vx:0,vy:0});
 startRest(p,now);
}
import {storage,selectPet,canFight,demoTeam} from './stable.mjs';
import http from 'node:http';
import {randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
const townMap=Object.freeze({map:'town',width:FD_TOWN_W,height:FD_TOWN_H});
export const CONFIG=Object.freeze({width:960,height:640,speed:135,tickMs:50,attackRange:attackRange(),monsterHP:60,respawnMs:5000,sessionMs:1800000,inputTimeout:450});
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const safeAxis=v=>typeof v==='number'&&Number.isFinite(v)?clamp(v,-1,1):0;
function steerPlayer(p,cmd){
 const x=safeAxis(cmd.x),y=safeAxis(cmd.y),n=Math.max(1,Math.hypot(x,y));
 p.vx=x/n;p.vy=y/n;
 face(p,p.vx,p.vy);
}
// Aim only the rendered pose. Steering still determines the next step.
function aimAttack(p,monster,weapon){
 const aim={weapon,dx:p.dx,dy:p.dy,until:p.swingUntil};
 face(aim,monster.x-p.x,monster.y-p.y);
 p.attackAim=aim;
 return aim;
}
export function createWorld(save=()=>{},random=Math.random,savePair,exchange,db,{solo=false}={}){
 const social=community(notice,db?.contacts);
 const lineage=solo?null:db?.lineage?.(social,notice);
 const market=stalls(notice,savePair);
 const loot=createLoot(save,random,market,!solo);
 const zones=new Map([meadowMap,coveMap].map(spec=>[spec.map,createMeadow(spec)]));
 const zone=p=>zones.get(p.map);
 const hunts=partyHunts(social,zone);
 const support=partySupport(social,notice,supportEffect,save,db,hunts.assist);
 const players=new Map(); const training={map:'field',life:1,count:0,boss:false,x:570,y:330,hp:CONFIG.monsterHP,maxHP:CONFIG.monsterHP,reviveAt:0};
 const views=actorViews(players);
 const trades=trading(players,notice,savePair,market.open);
 function leave(token){
   for(const event of recentStrikes.values())if(event.target===players.get(token))event.target=undefined;
   recentSpells.delete(players.get(token));
   recentBuddies.delete(players.get(token));
   lineage?.clear(players.get(token));
   social.leave(players.get(token));
   market.close(players.get(token));
   trades.close(players.get(token),Date.now());
   return players.delete(token);
 }
 // Distance and area hints share one read-only target lookup. Round up only
 // after comparing exact coordinates to the inclusive cast reach.
 function castHints(p,now,result,params){
   if(p.info.hp<=0||p.map==='town')return;
   const area=zone(p);
   const m=area?area.castTarget(p):training;
   const {skills,progress}=result;
   if(m?.hp){
     const distance=Math.hypot(p.x-m.x,p.y-m.y);
     if(distance>progress.attackRange||skills.known.some(card=>
       !card.target&&card.category!=='รักษา'&&distance>card.range&&skills.bar.includes(card.key)))
       result.castDistance=Math.ceil(distance);
   }

   // Out-of-range previews still show the footprint. Only the equipped
   // server card supplies the radius, and a preview never commits a cast.
   if(!params?.has('previewSlot')||!params.has('frame'))return;
   const slots=params.getAll('previewSlot');
   if(slots.length!==1||!/^[0-7]$/.test(slots[0]))return;
   const slot=Number(slots[0]),card=skills.known.find(k=>k.key===skills.bar[slot]);
   if(!card||card.wait||p.info.mp<card.mp||
      (card.weapon&&card.weapon!==p.bag.equipped?.weapon?.weapon)||
      afflicted(p,'stun',now)||afflicted(p,'silence',now))return;
   const cleanse=card.key==='cleanse';
   if(cleanse||isHPHeal(card.key)){
     // Index private distances like the compass. HP already travels in
     // partyVitals. Never include another actor's coordinates.
     const rows=result.partyVitals;
     if(!rows||p.s.away)return;
     const field=cleanse?'cleanseGaps':'healGaps';
     for(const [i,v] of rows.entries()){
       if(result.compass[i]<9||!(cleanse?v.ailments:needsHealGuide(v,card.key)))continue;
       const q=social.teammate(p,v.id,now);
       if(!q)continue;
       const gap=Math.ceil(Math.hypot(q.x-p.x,q.y-p.y)-card.range);
       if(gap>0)(result[field]??=[slot,...rows.map(()=>0)])[i+1]=gap;
     }
     return;
   }
   if(!area||!m?.hp||!card.radius)return;
   const ids=[slot,m.id];
   // Apply the real hit limit before hiding monsters outside this viewer's herd.
   for(const extra of area.nearby(m,card.radius)){
     if(result.herd.some(row=>row[0]===extra.id&&row[4]>0))ids.push(extra.id);
   }
   result.areaPreview=ids;
 }
 function join(name,hero,map='field'){
 if(hero)for(const [key,p] of players)if(p.id===hero.id)leave(key);
const token=randomUUID();const p={login:hero?.login,gender:hero?.gender,id:hero?.id??randomUUID(),bag:hero?.bag??emptyBag(),bagVersion:0,nextCollect:0,info:hero?.info??fresh(),message:null,team:hero?.team??demoTeam(),active:null,nextHit:0,name:String(name??'นักเดินทาง').trim().slice(0,20)||'นักเดินทาง',dx:0,dy:1,vx:0,vy:0,lastSeen:Date.now(),inputAt:0,attackAt:0,lastSeq:-1};
 // Compact legacy potions and scrolls only after the whole bag is committed. If saving
 // fails, keep the exact original inventory and retry on the next login.
 const compacted=compactStacks(p.bag);
 if(compacted!==p.bag){
   try{save({...p,bag:compacted,operation:'stackItems'});p.bag=compacted;p.bagVersion++}
   catch{notice(p,p.lastSeen,'จัดกลุ่มไอเทมไม่สำเร็จ เก็บของเดิมไว้')}
 }
 const count=firstHunt(p.info,p.bag.equipped,solo);
 if(count!==p.info.firstHunt)p.info={...p.info,firstHunt:count};
 place(p,map,players,reactionSeq,p.lastSeen);players.set(token,p);social.join(p);return {token,id:p.id};}
 function notice(p,now,text){p.message={until:now+3000,text}}
 // Capture only mutable combat state, after any independently committed bag action.
 function checkpoint(p,monster=training){
   const {map,x,y,vx,vy,nextHit,attackAt,attackCycle,swingUntil,strike,attackAim,pendingShot}=p;
   const hero={restAt:p.restAt,mountGuard:p.mountGuard,assistFocus:p.assistFocus,guardFocus:p.guardFocus,
     buffs:p.buffs,practice:p.practice,practiceCleanse:p.practiceCleanse,ailments:p.ailments,statusHits:p.statusHits,
     route:p.route,target:p.target,reactionFloor:p.reactionFloor,effects:p.effects,map,x,y,vx,vy,nextHit,attackAt,attackCycle,swingUntil,strike,attackAim,pendingShot,
     ...structuredClone({info:p.info,team:p.team,active:p.active})};
   return {hero,monster,enemy:{...monster}};
 }
 function rollback(p,now,before){
   Object.assign(p,before.hero);
   if(before.monster)Object.assign(before.monster,before.enemy);
   for(const [m,hp] of before.extra??[])m.hp=hp;
   notice(p,now,'บันทึกไม่ได้ · คืนค่าก่อนทำรายการแล้ว');
 }
 function persist(p,now,before,operation){
   try{save(operation?{...p,operation}:p);return true}
   catch{rollback(p,now,before);return false}
 }
 // Short per-player queue. Sequence survives map changes, effects do not.
 function supportEffect(p,recipient,now,amount,kind,key){
   effect(p,recipient,now,amount,kind,0,supportKeys.indexOf(key),p===recipient?undefined:recipient.id);
 }
 function effect(p,at,now,amount,kind,radius=0,hitCode,recipient){
   p.effectId=(p.effectId??0)+1;
   const event=[p.effectId,now,Math.round(at.x),Math.round(at.y),amount,kind,radius];
   if(hitCode!==undefined)event.push(hitCode);
   if(recipient!==undefined)event.push(recipient);
   p.effects.push(event);
   if(p.effects.length>12)p.effects.shift();
 }
 // A reaction never changes a creature's coordinates or hit box. The latest
 // confirmed hit per target suffices between frames. No attacker or loot data.
 const recent=new Map();
 let reactionSeq=0;
 function react(m,now,source,{code,heavy=false,delay=code==null?0:weaponContactDelay(code)}={}){
   const id=m.id??0,kind=m.kind??(m.boss?5:4);
   const dir=code==null?direction(m.x-source.x,m.y-source.y):code&7;
   const row=[++reactionSeq,id,kind,Math.round(m.x),Math.round(m.y),dir,
     Number(heavy||(code>>3)===5),Number(!m.hp),delay];
   recent.set(id,{now,row,map:m.map});
   return row[0];
 }
 function reactions(p,now){
   const result=[];
   if(p.map==='town'||!recent.size)return result;
   const wild=wildMap(p.map);
   const left=clamp(p.x-480,0,960),top=clamp(p.y-320,0,640);
   for(const [id,event] of recent){
     if(now-event.now>=850){recent.delete(id);continue}
     if(event.row[0]<=p.reactionFloor||p.map!==event.map)continue;
     const [,,,x,y]=event.row;
     if(wild&&(x<left-70||x>left+1030||y<top-70||y>top+710))continue;
     result.push(event.row);
   }
   return result;
 }
 // One public impact per caster, even for area damage. Both endpoints
 // stay fixed at cast time. The owner already has personal effect rows.
 const recentSpells=new Map();
 function spellEvents(p,now,state,delta){
   if(!recentSpells.size||p.map==='town')return;
   const area=zone(p);
   for(const [caster,event] of recentSpells){
     const {row}=event;
     if(now-event.now>=850||row[0]<=caster.reactionFloor){
       recentSpells.delete(caster);continue;
     }
     if(caster===p||caster.map!==p.map||row[0]<=p.reactionFloor)continue;
     if(area&&(!area.inView(p,caster)||!area.inView(p,event.origin)||!area.inView(p,event)))continue;
     if(delta||state.players.some(q=>q.id===caster.id))(state.spellCasts??=[]).push(row);
   }
 }
 // Keep just the latest confirmed attack per character. Tie the cue to the
 // original companion even if its replacement looks identical to observers.
 const recentBuddies=new Map();
 function buddyEvents(p,now,result,delta){
   if(p.map==='town'||!recentBuddies.size)return;
   const area=zone(p);
   for(const [owner,event] of recentBuddies){
     const seq=event.row[1];
     if(now-event.now>=850||seq<=owner.reactionFloor){
       recentBuddies.delete(owner);continue;
     }
     if(owner.map!==p.map||seq<=p.reactionFloor)continue;
     if(event.cancelled||owner.active?.id!==event.pet){
       // Same-species swaps are invisible in public actor metadata. Only
       // the delta sender knows which guests actually saw this sequence.
       if(delta&&owner!==p&&owner.active?.name===event.name)
         (result.buddyStops??=[]).push([owner.id,seq]);
       continue;
     }
     if(area&&(!area.inView(p,owner)||!area.inView(p,event)))continue;
     (result.buddyStrikes??=[]).push(owner===p?event.own:event.row);
   }
 }
 // One public attack per creature, plus the latest private counter on each
 // victim. A crowd striking the same slime cannot bury the owner's FX link
 // or send the full list of counters to every nearby observer.
 const recentStrikes=new Map();
 function confirmStrike(p,m,now,hit,origin,contact){
   const first=(p.effectId??0)+1;
   confirmHit(p,now,hit);
   const id=m.id??0,dir=direction(origin.x-m.x,origin.y-m.y);
   const row=[++reactionSeq,id,m.life,dir,contact];
   const prior=recentStrikes.get(id);
   const victims=prior?.row[2]===m.life?prior.victims:new WeakMap();
   const event={now,row,x:m.x,y:m.y};
   if(p.effectId>=first)victims.set(p,{...event,row:[...row,first,p.effectId]});
   // Keep identity server-side. Only the latest public pose may identify a
   // surviving peer. The effect range and amounts stay with the victim.
   const mask=(hit.loss?1:0)|(hit.blocked?2:0)|(hit.protectedHP?4:0);
   recentStrikes.set(id,{...event,m,victims,target:p.effectId>=first?p:undefined,mask});
 }
 function strikes(p,now,state,delta){
   if(p.map==='town'||!recentStrikes.size)return;
   let result;
   const area=zone(p);
   for(const [id,event] of recentStrikes){
     const {m,row}=event;
     if(now-event.now>=850||!m.hp||m.life!==row[2]){recentStrikes.delete(id);continue}
     if(row[0]<=p.reactionFloor||p.map!==m.map||id&&!area.inView(p,m))continue;
     const own=event.victims.get(p);
     if(own&&own.row[0]>p.reactionFloor&&now-own.now<850&&(!id||area.inView(p,own))){
       (result??=[]).push(own.row);
       if(own.row[0]===row[0])continue;
     }
     if(id&&!area.inView(p,event))continue;
     (result??=[]).push(row);
     const target=event.target;
     if(target&&target!==p&&target.map===p.map&&target.reactionFloor<row[0]&&
        (!id||area.inView(p,target))&&(delta||state.players.some(q=>q.id===target.id)))
       (state.guardTargets??=[]).push([row[0],target.id,event.mask]);
   }
   return result;
 }
 // Accumulate each monster's eligible party shares, then save each hero once.
 function finish(p,now,before,dead=[before.monster],petAction){
   const batch=rewardBatch(social.partyOf(p),loot,random);
   const {grants}=batch;
   let report,winner;
   for(const monster of dead){
     const members=social.recipients(p,monster,now);
     const win=batch.add(p,monster,members,monster.spec??rules);
     // An additional roll leaves the egg and all regular loot queues intact.
     winner??=lineage?.roll(monster,members,random);
     const mark=hunts.match(p,monster,now);
     if(mark)report={mark,win};
     train(p.active,monster.boss);
   }
   const drafts=[];
   for(const [q,g] of grants){
     if(petAction&&q===p)g.bag=afterPetHit(p,now,before,petAction,g.bag);
     g.bond=bondReward(q,g.bondGain);
     const info={...q.info};
     if(g.ordinary&&info.firstHunt<10){
       info.firstHunt=firstHunt(info,g.bag.equipped,solo,g.ordinary);
       g.lesson=info.firstHunt===10;
     }
     reward(info,g.xp,g.gold);
     g.levels=info.level-q.info.level;
     if(q.info.level===1&&g.levels>0)info.firstStats=true;
     g.info=info;
     drafts.push({...q,...g.bond?.changes,info,bag:g.bag,operation:'reward'});
   }
   try{
     if(winner){
       if(db.saveRewards(drafts,winner.id,now)){
         grants.get(winner).info=drafts.find(q=>q.id===winner.id).info;
       }else winner=null;
     }else if(db?.saveGroup&&drafts.length>1)db.saveGroup(...drafts);
     else for(const draft of drafts)save(draft);
   }catch{
     rollback(p,now,before);
     for(const q of grants.keys())notice(q,now,'บันทึกรางวัลไม่ได้');
     return false;
   }
   batch.publish(now);
   if(report)report.mark.win=report.win;
   for(const m of dead){
     m.reviveAt=now+(m.spec?.delay??CONFIG.respawnMs);
     if(m===training)m.count=m.boss?0:m.count+1;
     else{
       zone(p).hit(m,p);
       for(const q of players.values()){
         if(q.target===m.id)q.target=null;
         hunts.conclude(q,m,now);
       }
     }
     // A later respawn reuses the monster object. No arrow may hit a new life.
     for(const q of players.values())if(q.pendingShot?.target===m)q.pendingShot=null;
   }
   for(const [q,g] of grants){
     const {drops}=g;
     const label=(items,action)=>{
       if(!items.length)return '';
       const showNames=items.length===1||(items.length===2&&g.crabTarget!==undefined);
       return ' · '+action+' '+(showNames?items.map(d=>d.name).join(' + '):items.length+' ชิ้น');
     };
     const note=label(drops.filter(d=>!d.ground),'เข้ากระเป๋า')+
       label(drops.filter(d=>!d.shared),'ดรอป')+
       label(drops.filter(d=>d.shared&&d.ground),'กระเป๋าเต็ม เก็บก่อน 60 วิ');
     notice(q,now,(g.lesson?'ครบ 10 ตัว · แตะสกิลเพื่อเรียน'+(solo?'เกล็ดน้ำแข็ง':'ประกายไฟ')+' · ':'')+
       (q===winner?'ได้รับตำรา Unique · เปิดคลังสกิลเพื่อเรียน · ':'')+(g.levels?'เลเวลขึ้น! +'+rules.points*g.levels+' แต้ม · ':'')+
       (g.levels&&q.info.level-g.levels===1?'แตะตัวละครเพื่อดูวิธีลงแต้ม · ':'')+
       (g.bond?.promotion?g.bond.promotion+' · ':'')+'+'+g.xp+' EXP · +'+g.gold+' Gold'+note);
     if(g.crabTarget!==undefined)q.message.crabTarget=g.crabTarget;
   }
   return true;
 }
 function get(token){return players.get(token);}
 function approach(p,goal,now){
   hunts.approach(p,goal,now,attackRange(p.bag.equipped?.weapon?.weapon));
 }
 // Only a normal input can start a walk. A delayed confirmation must never
 // restart one, spend an action sequence or extend the pet/loot activity clock.
 function walk(token,{seq,pulse,x,y,route},now=Date.now()){
   const p=get(token);
   if(!p)return false;
   if(!Number.isSafeInteger(seq)||seq<0||seq<=(p.walkStop??-1))return true;
   if(pulse===0){
     // A release can overtake its sync. Fence just the movement part so the
     // original action (e.g. an inventory transaction) still executes once.
     p.walkStop=seq;
     if(seq>=(p.walkSeq??-1)){p.vx=p.vy=0;p.route=null}
     return true;
   }
   if(seq!==p.lastSeq||seq!==p.walkSeq||(pulse!==1&&pulse!==2)||pulse<=p.walkPulse||
     now-p.walkAt>CONFIG.inputTimeout||now<p.walkAt||now-p.inputAt>750||
     immobilized(p,now)||p.info.hp<=0)return true;
   if(p.route){
     if(route!==p.route.id||x!==undefined||y!==undefined)return true;
   }else{
     if(!(p.vx||p.vy)||route!==undefined||!Number.isFinite(x)||!Number.isFinite(y)||
       Math.abs(x)>2||Math.abs(y)>2||!(x||y))return true;
     steerPlayer(p,{x,y});
   }
   p.walkPulse=pulse;p.walkAt=now;
   return true;
 }
 function changeMap(p,map,now){
   trades.close(p,now);
   market.close(p);
   lineage?.clear(p);
   recentSpells.delete(p);
   place(p,map,players,reactionSeq,now);
 }
 // Report only this command's outcome. Notices may belong to a different
 // action, or contain character names, and never serve as a cast receipt.
 function skipped(report,reason){
   report?.(reason);
   return true;
 }
 function blocked(p,now,report,reason){
   notice(p,now,reason);
   return skipped(report,reason);
 }
 function input(token,cmd,now=Date.now(),reportCast){
  const p=get(token); if(!p)return false; social.check(p,now,true);market.check(p,now);trades.check(p,now);p.lastSeen=now;
  if(!Number.isSafeInteger(cmd.seq)||cmd.seq<=p.lastSeq)
    return skipped(reportCast,'คำสั่งซ้ำหรือเก่าเกินไป');
  p.lastSeq=cmd.seq;
  if(!inspect(p,cmd,now,db?.flag)){
    return blocked(p,now,reportCast,'ข้อมูลคำสั่งกระเป๋าไม่ถูกต้อง');
  }
  if(cmd.hunt){
    const msg=hunts.action(p,cmd.hunt,now);
    if(msg){
      notice(p,now,msg);
      p.message.huntMap=p.map;
    }
    return skipped(reportCast,'กำลังจัดการเป้าปาร์ตี้');
  }
  if(cmd.social){
    const msg=social.action(p,cmd.social,now);
    if(msg)notice(p,now,msg);
  }
  if(cmd.stall){
    let msg;
    if(trades.check(p,now))msg='จบการแลกเปลี่ยนก่อนใช้ร้านค้า';
    else if(cmd.stall.channel==='exchange')msg=exchange?.action(p,cmd.stall,market.reserved);
    else msg=market.action(p,cmd.stall,now);
    if(msg)notice(p,now,msg);
    return skipped(reportCast,'กำลังจัดการร้านค้า');
  }
  if(cmd.trade){trades.action(p,cmd.trade,now);return skipped(reportCast,'กำลังแลกเปลี่ยน')}
  if(cmd.inventory){
    releaseArrow(p,now);
    const priorWeapon=p.bag.equipped?.weapon;
    const before=p.bagVersion;
    const potion=cmd.inventory.type==='petPotion',hp=p.active?.hp;
    const discard=cmd.inventory.type==='discard';
    const msg=(potion||discard)&&trades.check(p,now)?
      (discard?'จบการแลกเปลี่ยนก่อนทิ้งของ':'จบการแลกเปลี่ยนก่อนใช้ยาให้สัตว์'):loot.action(p,cmd.inventory,now);
    if(potion&&p.bagVersion!==before)effect(p,p,now,p.active.hp-hp,'petHeal');
    if(priorWeapon?.id!==p.bag.equipped?.weapon?.id){
      if(p.pendingShot&&!p.pendingShot.view[5])p.pendingShot=null;
      p.attackAim=null;p.swingUntil=0;
    }
    if(p.bagVersion!==before)trades.close(p,now,'กระเป๋าเปลี่ยน ยกเลิกการแลกเปลี่ยนแล้ว');
    if(msg)notice(p,now,msg);
  }
  if(cmd.spend||Object.hasOwn(cmd,'pet')){
    const before=checkpoint(p);
    const batch=cmd.spend && typeof cmd.spend==='object';
    const spent=batch?spendPlan(p.info,cmd.spend):spend(p.info,cmd.spend);
    if(spent)delete p.info.firstStats;
    if(batch&&!spent)notice(p,now,'แต้มไม่พอหรือข้อมูลเปลี่ยนแล้ว');
    const selected=Object.hasOwn(cmd,'pet')&&selectPet(p,cmd.pet,now);
    if(selected&&p.mountGuard?.id!==p.active?.id)p.mountGuard=null;
    const changed=selected&&before.hero.active?.id!==p.active?.id;
    if(changed)startRest(p,now);
    if((spent||selected)&&!persist(p,now,before))return skipped(reportCast,'บันทึกข้อมูลตัวละครไม่ได้');
    if(changed&&recentBuddies.has(p))recentBuddies.get(p).cancelled=true;
  }
  // Rally is one deliberate map change. Revalidate the displayed destination
  // against current membership, without ever accepting client coordinates.
  let targetMap=cmd.travel;
  if(targetMap&&typeof targetMap==='object'){
    if(trades.check(p,now)||market.open(p)){
      return blocked(p,now,reportCast,'จบการแลกเปลี่ยนหรือปิดร้านก่อนตามหัวหน้า');
    }
    if(targetMap.map===p.map||!social.canRally(p,targetMap,now)){
      return blocked(p,now,reportCast,'ปาร์ตี้หรือแผนที่เปลี่ยนแล้ว ลองดูตำแหน่งหัวหน้าอีกครั้ง');
    }
    targetMap=targetMap.map;
  }
  if((targetMap==='town'||targetMap==='field'||wildMap(targetMap))&&targetMap!==p.map){
    changeMap(p,targetMap,now);
    return skipped(reportCast,'กำลังเปลี่ยนแผนที่');
  }
  p.walkSeq=cmd.seq;p.walkPulse=0;p.walkAt=p.inputAt=now;
  // The last held stick update may arrive after a gate moved us but
  // before this browser has seen the new map. Never carry it into combat.
  if((cmd.fromTown&&p.map!=='town')||immobilized(p,now)||cmd.seq<=(p.walkStop??-1)){
    p.vx=p.vy=0;p.route=null;
  }else{
    steerPlayer(p,cmd);
    if(cmd.destination?.mark!==undefined&&!p.vx&&!p.vy)approach(p,cmd.destination,now);
    else{
      const issue=destination(p,cmd.destination,p.map==='town'?townMap:wildMap(p.map)??CONFIG,now);
      if(issue)notice(p,now,issue);
    }
  }
  if(p.route){
    const goal=p.route.steps[p.route.index];
    const dx=goal.x-p.x,dy=goal.y-p.y,n=Math.max(1,Math.hypot(dx,dy));
    p.vx=dx/n;p.vy=dy/n;face(p,dx,dy);
  }

  const area=zone(p);
  const petProfile=cmd.skill?.type==='petName'||cmd.skill?.type==='petFavorite';
  if(petProfile||cmd.skill?.type==='petAuto'||cmd.skill?.type==='petMode'||cmd.skill?.type==='petCare'){
    // A tap on a monster and a pet option can share one sync frame. Keep
    // the owner's lock independent of the pet's confirmed combat targets.
    const invalidTarget=area&&Object.hasOwn(cmd,'target')&&!area.select(p,cmd.target,cmd.targetLife);
    const msg=petProfile?updatePetProfile(p,cmd.skill,save):setCompanionOption(p,cmd.skill,save);
    if(msg)notice(p,now,msg);
    else if(invalidTarget)notice(p,now,'เลือกเป้าหมายใหม่');
    return true;
  }
  if(cmd.skill?.type==='lineage'){
    const msg=lineage?.action(p,cmd.skill,now);
    if(msg)notice(p,now,msg);
    return true;
  }
  if(cmd.skill?.type==='firstLearn'){
    if(p.practice)return blocked(p,now,reportCast,'คืนชุดสกิลเดิมก่อนเรียน');
    const lesson=learnFirst(p.info,cmd.skill.key,solo);
    if(!lesson)return blocked(p,now,reportCast,'ตรวจสอบสิทธิ์ในคลังสกิล');
    const before=checkpoint(p,null);
    p.info=lesson.info;
    if(persist(p,now,before,'firstLearn'))notice(p,now,lesson.message);
    return true;
  }
  if(cmd.skill?.type==='cast'||(cmd.attack===true&&!cmd.skill)){
    if(afflicted(p,'stun',now)){
      return blocked(p,now,reportCast,'ติดสตัน · รอให้หายหรือให้เพื่อนชำระล้าง');
    }
    if(cmd.skill&&afflicted(p,'silence',now)){
      return blocked(p,now,reportCast,'ติดใบ้ · ยังโจมตีปกติได้');
    }
  }
  if(cmd.skill&&(cmd.skill.type==='practice'||cmd.skill.type==='drill'||(cmd.skill.type==='cast'&&
       (teamKeys.includes(cmd.skill.key)||p.practice||cmd.skill.practice)))){
    if(solo)return skipped(reportCast,'ใช้สกิลทีมได้ในโหมดออนไลน์');
    support.cast(p,cmd.skill,now,reportCast);
    return true;
  }
  if(p.practice&&cmd.skill?.type==='bind'){
    notice(p,now,'คืนชุดสกิลเดิมก่อนจัดช่อง');return true;
  }
  // A continued lock is a condition on this attack, never a request to
  // reselect an old monster. Death, a new life or a different party mark
  // must not fall through to pick() and spend resources on a neighbour.
  const selecting=Object.hasOwn(cmd,'target');
  if(Object.hasOwn(cmd,'expectTarget')){
    if(selecting||!area||!Number.isInteger(cmd.expectTarget)||p.target!==cmd.expectTarget||
       !area.select(p,cmd.expectTarget,cmd.targetLife)){
      const reason='เป้าเดิมใช้ไม่ได้แล้ว · เลือกเป้าใหม่';
      // A held normal attack can arrive just after a teammate lands the kill.
      // Still reject it, without erasing the just-awarded equipment notice.
      if(cmd.attack&&!cmd.skill&&Number.isInteger(cmd.expectTarget)&&
         p.message?.crabTarget===cmd.expectTarget&&p.message.until>now)return skipped(reportCast,reason);
      return blocked(p,now,reportCast,reason);
    }
  }else if(area&&selecting){
    if(!area.select(p,cmd.target,cmd.targetLife)){
      if(cmd.targetLife!==undefined)p.target=null;
      return blocked(p,now,reportCast,'เลือกเป้าหมายใหม่');
    }
  }else if(cmd.targetLife!==undefined&&(selecting||p.map!=='field'||cmd.targetLife!==training.life)){
    return blocked(p,now,reportCast,'เป้าเดิมใช้ไม่ได้แล้ว · เลือกเป้าใหม่');
  }
  if(!cmd.skill&&!cmd.attack)return true;
  const monster=area?area.pick(p):training;
  if(cmd.skill){
    const before=checkpoint(p,monster);
    const action=cmd.skill;
    if(action.type==='bind'&&bind(p.info,action)){
      if(!persist(p,now,before))return true;
      notice(p,now,'บันทึกช่องสกิลแล้ว');
    }else if(action.type==='rest'&&p.map==='town'){
      const max=combat(p,now).maxMP;
      if(p.info.mp<max){p.info.mp=max;if(!persist(p,now,before))return true}
      notice(p,now,'ฟื้น MP เต็มแล้ว');
    }else if(action.type==='cast'){
      const result=cast(p,monster,action,now);
      if(result.error)return blocked(p,now,reportCast,result.error);
      if(!result.power){
        if(!persist(p,now,before))return skipped(reportCast,'บันทึกการใช้สกิลไม่ได้');
        notice(p,now,result.message);
        supportEffect(p,p,now,result.amount,'heal',action.key);
      }else{
        aimAttack(p,monster,p.bag.equipped?.weapon?.weapon??'none');
        const hits=[[monster,result.amount]];
        before.extra=[];
        if(result.radius&&monster.spec)for(const m of area.nearby(monster,result.radius)){
          before.extra.push([m,m.hp]);
          const amount=Math.min(m.hp,result.power);
          m.hp-=amount;hits.push([m,amount]);
        }
        const dead=hits.filter(([m])=>!m.hp).map(([m])=>m);
        const ok=dead.length?finish(p,now,before,dead):persist(p,now,before);
        if(!ok)return skipped(reportCast,dead.length?'บันทึกรางวัลไม่ได้':'บันทึกการใช้สกิลไม่ได้');
        rememberOpponent(p,'assist',monster,now);
        if(!dead.length)notice(p,now,result.message+(hits.length>1?' · '+hits.length+' เป้าหมาย':''));
        const code=spellKeys.indexOf(action.key);
        for(const [m,amount] of hits){
          hunts.hit(p,m,amount,now);
          if(m.hp&&m.spec)area.hit(m,p);
          const seq=react(m,now,p,{heavy:!!result.radius});
          const main=m===monster&&code>=0;
          effect(p,m,now,amount,'skill',m===monster?result.radius:0,main?code:undefined);
          if(main&&!solo){
            const origin={x:Math.round(p.x),y:Math.round(p.y)},x=Math.round(m.x),y=Math.round(m.y);
            recentSpells.set(p,{now,origin,x,y,row:[seq,p.id,code,origin.x,origin.y,x,y,result.radius]});
          }
        }
      }
      reportCast?.();
    }
    return true;
  }
  if(p.map!=='town' && cmd.attack===true && monster?.hp>0 && !p.pendingShot && now>=p.attackAt &&
     Math.hypot(monster.x-p.x,monster.y-p.y)<=attackRange(p.bag.equipped?.weapon?.weapon)){
    const weapon=p.bag.equipped?.weapon?.weapon??'none';
    const before=weapon==='bow'?null:checkpoint(p,monster);
    const stats=combat(p,now);
    p.attackAt=now+stats.cooldown;
    // Keep the duration that set this deadline through swaps and slow expiry.
    p.attackCycle=[cmd.seq,stats.cooldown];
    p.swingUntil=now+(weapon==='bow'?320:weapon==='greatsword'?360:weapon==='spear'?300:240);
    const aim=aimAttack(p,monster,weapon);
    const hitCode=weaponHitCode(weapon,aim.dx,aim.dy);
    const critical=stats.crit>0&&random()<stats.crit;
    if(weapon==='dual')p.strike=(p.strike??0)+1;
    const normal=Math.round(stats.power*stats.normalScale);
    const power=normal*(critical?2:1);
    if(weapon==='bow'){
      // Lock one living target, the attack roll and travel time on the server.
      const ms=Math.max(80,Math.ceil(Math.hypot(monster.x-p.x,monster.y-p.y)));
      p.pendingShot={target:monster,power,critical,hitCode,release:now+160,impact:now+160+ms,
        view:[cmd.seq,monster.id??0,Math.round(p.x),Math.round(p.y),ms]};
    }else normalHit(p,monster,now,before,power,critical,stats,hitCode);
  }
  return true;
 }
 function releaseArrow(p,now){
   const shot=p.pendingShot;
   if(!shot||shot.view[5]||now<shot.release)return;
   // Replace the tuple rather than changing a previously sent snapshot.
   const [seq,id,,,ms]=shot.view;
   shot.view=[seq,id,Math.round(p.x),Math.round(p.y),ms,1,p.active?.mount?1:0];
 }
 function resolveArrow(p,now){
   const shot=p.pendingShot;
   releaseArrow(p,now);
   if(now<shot.impact)return;
   p.pendingShot=null;
   const {target,power,critical}=shot;
   if(target.hp>0)normalHit(p,target,now,checkpoint(p,target),power,critical,combat(p,now),shot.hitCode);
 }
 // After team guard and defense, the shorter rider guard takes the first
 // points. Only actual absorption by the party shield counts as support.
 // Buff objects are also used by the recovery schedules and the checkpoint.
 // Spend a shield only after a successful save, without replacing p.buffs.
 function incomingHit(p,now,damage,nonlethal=false){
    const guard=p.mountGuard;
    const protectedHP=guard?.until>now&&guard.id===p.active?.id?Math.min(damage,guard.amount):0;
    damage-=protectedHP;
    const shield=p.buffs?.shield;
    const blocked=shield?.until>now?Math.min(damage,shield.amount):0;
    const credit=blocked?hunts.protection(p,shield.source,blocked,now):null;
    const loss=nonlethal?Math.min(damage-blocked,Math.max(0,p.info.hp-1)):damage-blocked;
    return {protectedHP,blocked,loss,credit};
 }
 function receiveHit(p,now,hit,maxHP,label){
    const {protectedHP,blocked,loss}=hit;
    p.info.hp-=loss;
    if(p.info.hp<=0){
      place(p,'town',players,reactionSeq,now);
      p.info.hp=maxHP;
      notice(p,now,'พ่ายแพ้ · กลับเมืองโดยไม่เสีย EXP');
    }else{
      const absorbed=(protectedHP?' · เกราะอาชารับ '+protectedHP:'')+(blocked?' · โล่รับ '+blocked:'');
      notice(p,now,label+absorbed+(loss?' · เสีย '+loss+' HP':''));
    }
    return hit;
 }
 function confirmHit(p,now,{protectedHP,blocked,loss,credit}){
    credit?.();
    if(p.map==='town')return;
    if(protectedHP){
      p.mountGuard.amount-=protectedHP;
      if(!p.mountGuard.amount)p.mountGuard=null;
      effect(p,p,now,protectedHP,'horseBlock');
    }
    if(blocked){
      p.buffs.shield.amount-=blocked;
      if(!p.buffs.shield.amount)delete p.buffs.shield;
      effect(p,p,now,blocked,'absorb');
    }
    if(loss)effect(p,p,now,loss,'hurt');
 }
 // The damage roll is fixed on attack. Current defense applies to a counter.
 function normalHit(p,monster,now,before,power,critical,stats,hitCode){
    const damage=Math.min(monster.hp,power);
    monster.hp-=damage;
    if(!monster.hp){
      if(finish(p,now,before)){
        rememberOpponent(p,'assist',monster,now);
        hunts.hit(p,monster,damage,now);
        react(monster,now,p,{code:hitCode,heavy:critical});
        effect(p,monster,now,damage,critical?'crit':'hit',0,hitCode);
      }
      return;
    }
    let counter;
    if(monster.spec&&monster.kind!==0){
      notice(p,now,'โจมตี '+monster.spec.name+' '+damage);
    }else{
      counter=receiveHit(p,now,incomingHit(p,now,stats.counter),stats.maxHP,(critical?'คริติคอล! ':'')+'โจมตี '+damage);
    }
    if(persist(p,now,before)){
      rememberOpponent(p,'assist',monster,now);
      if(counter)rememberOpponent(p,'guard',monster,now);
      hunts.hit(p,monster,damage,now);
      react(monster,now,before.hero,{code:hitCode,heavy:critical});
      if(p.map!=='town'){
        if(monster.spec)zone(p).hit(monster,p);
        effect(p,monster,now,damage,critical?'crit':'hit',0,hitCode);
      }
      if(counter)confirmStrike(p,monster,now,counter,before.hero,weaponContactDelay(hitCode)+110);
    }
 }
 function poisonDamage(p,now,damage){
   const before=checkpoint(p,null);
   const hit=receiveHit(p,now,incomingHit(p,now,damage,p.map==='field'),combat(p,now).maxHP,'พิษ');
   if(!persist(p,now,before))return false;
   confirmHit(p,now,hit);
   return true;
 }
 function tick(now=Date.now()){
  loot.expire(now);
  for(const [token,p] of players){social.check(p,now);market.check(p,now);trades.check(p,now);if(now-p.lastSeen>CONFIG.sessionMs){leave(token);continue;}
   if(now-(p.walkAt??p.inputAt)>CONFIG.inputTimeout){
     // A fresh full sync can still be following this interrupted tap.
     // Completed and explicitly cancelled destinations stay deduplicated.
     if(p.route)p.lastGoal=undefined;
     p.vx=0;p.vy=0;p.route=null;
   }
   if(p.ailments)tickAilments(p,now,poisonDamage);
   const step=CONFIG.speed*CONFIG.tickMs/1000*(afflicted(p,'slow',now) ? 0.5 : 1);
   // advance() clears the last step. Keep its original destination to
   // distinguish a deliberate walk to a gate from a route across one.
   const route=p.route,walking=p.map==='town'&&(route||p.vx||p.vy);
   const wasInside=walking&&!route&&townGateAt(p.x,p.y);
   if(p.route?.mark)approach(p,p.route,now);
   if(p.route)advance(p,step);
   else if(p.map==='town')fdTownSlide(p,p.vx*step,p.vy*step);
   else{
     const bounds=wildMap(p.map)??CONFIG;
     p.x=clamp(p.x+p.vx*step,22,bounds.width-22);
     p.y=clamp(p.y+p.vy*step,22,bounds.height-22);
   }
   if(p.pendingShot)resolveArrow(p,now);
   if(p.map==='town'){
     if(walking){
       const gate=townGateAt(p.x,p.y),end=gate&&route?.steps.at(-1);
       if(gate&&(end?townGateAt(end.x,end.y)===gate:!wasInside)){
         if(trades.check(p,now)||market.open(p)){
           p.route=null;p.vx=p.vy=0;
           notice(p,now,'จบการแลกเปลี่ยนหรือปิดร้าน แล้วแตะประตูอีกครั้ง');
         }else{
           changeMap(p,gate.map,now);
           notice(p,now,'ถึง'+gate.name+'แล้ว');
           continue;
         }
       }
     }
     if(p.restAt&&now>=p.restAt){
       if(now-p.inputAt>CONFIG.inputTimeout)startRest(p,now);
       else{
         const msg=restPet(p,now,save);
         if(msg)notice(p,now,msg);
       }
     }
     continue;
   }
   if((p.bag.auto||(p.active&&p.bag.petMin))&&now>=p.nextCollect&&now-p.inputAt<=CONFIG.inputTimeout){
     p.nextCollect=now+700;
     const msg=loot.action(p,{type:'take',byPet:!p.bag.auto},now);
     if(msg&&msg!=='ไม่มีของที่เก็บได้ในระยะ'&&!(p.message?.until>now))notice(p,now,msg);
   }
   if(!p.active||now<p.nextHit||now-p.inputAt>CONFIG.inputTimeout)continue;
   const area=zone(p);
   const monster=companionTarget(p,now,area,training);
   if(monster&&canFight(p,monster,now)){
     const before=checkpoint(p,monster);
     const action=companionAttack(p,monster,now,area,before);
     if(!action)continue;
     const dead=action.hits.filter(([m])=>!m.hp).map(([m])=>m);
     if(dead.length){
       if(!finish(p,now,before,dead,action))continue;
     }else{
       const bag=afterPetHit(p,now,before,action,p.bag);
       if(bag!==p.bag){
         before.hero.bag=p.bag;
         p.bag=bag;
       }
       if(!persist(p,now,before,action.petHeal?'petPotion':undefined))continue;
       if(action.petHeal)p.bagVersion++;
     }
     if(action.levelUp)notice(p,now,action.levelUp+(dead.length?' · '+p.message.text:''));
     const skill=Number(!!(action.kind==='fang'||action.kind==='breath'||action.heal||action.guard));
     const delay=p.active?buddyDelay(p.active.name,skill):0,first=(p.effectId??0)+1;
     let primary;
     for(const [m,amount] of action.hits){
       if(m.hp&&m.spec)area.hit(m,p);
       hunts.hit(p,m,amount,now,false);
       const seq=react(m,now,p,{delay});
       if(m===monster)primary=seq;
       effect(p,m,now,amount,action.kind,m===monster?action.radius:0);
     }
     if(action.heal)effect(p,p,now,action.heal,'foxHeal');
     if(action.guard)effect(p,p,now,action.guard,'horseGuard');
     if(p.active){
       const row=[p.id,primary,direction(monster.x-p.x,monster.y-p.y),skill];
       recentBuddies.set(p,{now,pet:p.active.id,name:p.active.name,x:monster.x,y:monster.y,row,own:[...row,first,p.effectId]});
     }else recentBuddies.delete(p);
     if(action.petHeal)effect(p,p,now,action.petHeal,'petHeal');
   }
  }
  for(const area of zones.values())area.tick(players,now,CONFIG.tickMs/1000,(p,m,wave,kind)=>{
    const stats=combat(p,now);
    const guard=m.boss&&hunts.guard(p,m,now);
    const base=guard?m.spec.damage*.75:m.spec.damage;
    const damage=Math.max(1,Math.floor(base*10/(10+stats.defense)));
    const hit=incomingHit(p,now,damage);
    const label=(guard?'เกราะทีม · ':'')+m.spec.name+(kind==='charge'?' พุ่งชน':kind==='moon'?(m.map==='cove'?' วงคลื่นน้ำ':' วงแหวนจันทรา'):wave?' กระทืบพื้น':' โจมตี');
    function apply(){
      const before=checkpoint(p,m);
      receiveHit(p,now,hit,stats.maxHP,label);
      if(!persist(p,now,before))return false;
      rememberOpponent(p,'guard',m,now);
      confirmStrike(p,m,now,hit,before.hero,wave?0:m.boss?160:110);
      if(!solo&&hit.loss){
        const key=meadowAilment(p,m,now);
        if(key)notice(p,now,p.message.text+' · ติด'+ailmentLabels[key]);
      }
    }
    if(wave)wave.push(apply);
    else return apply();
  });
  lineage?.check(now);
  support.tick(now);
  const monster=training;
  if(monster.hp===0&&now>=monster.reviveAt){
    monster.life++;
    monster.boss=monster.count>=4;
    monster.maxHP=CONFIG.monsterHP*(monster.boss?3:1);
    monster.hp=monster.maxHP;monster.reviveAt=0;
  }
 }
 function state(token,now=Date.now(),version,marketVersion,params){const p=get(token);if(!p)return null;social.check(p,now,true);market.check(p,now);const marketView=market.view(p,now,marketVersion);const trade=trades.view(p,now);p.lastSeen=now;const {book,...progress}=p.info;const monster=training;const attr=combat(p,now);const area=zone(p);const result={reactions:reactions(p,now),walking:p.route?.id??null,fx:(p.effects??[]).filter(e=>now-e[1]<850),...(area?area.view(p,now):{}),self:p.id,partyVitals:social.vitals(p,now),compass:social.compass(p,now),hunt:hunts.view(p,now),rewards:p.s.rewards,social:social.view(p,params?.get('social'),now),exchange:exchange?.view(p,params),market:marketView,trade,skills:skillView(p.info,now,attr,p),...loot.view(p,now,version),
 progress:{...progress,stats:{...p.info.stats},...attr},
 notice:p.message?.until>now?p.message.text:'',
 hatch:p.bag.job?{id:p.bag.job.id,name:p.bag.job.name,duration:p.bag.job.duration??null,wait:Math.max(0,Math.ceil((p.bag.job.ready-now)/1000))}:null,
 team:petView(p,now),companion:companionView(p,now),world:wildMap(p.map)??(p.map==='town'?townMap:{map:p.map,width:CONFIG.width,height:CONFIG.height}),
 population:{town:0,field:0,meadow:0},monster:p.map!=='field'?null:{life:monster.life,boss:monster.boss,count:monster.count,x:monster.x,y:monster.y,hp:monster.hp,maxHP:monster.maxHP}};
   if(progress.firstHunt===11)delete result.progress.firstHunt;
   else if(progress.firstHunt===10)result.progress.firstSpell=firstSpell(solo);
   if(p.map!=='town'&&p.attackAt>now&&p.attackCycle){
     const [seq,duration]=p.attackCycle;
     result.attackCycle=[seq,duration,Math.min(duration,p.attackAt-now)];
   }
   castHints(p,now,result,params);
   buddyEvents(p,now,result,params?.has('frame'));
   if(lineage)result.lineage=lineage.view(p,now);
   const ailments=activeAilments(p,now);
   if(ailments)result.progress.ailments=ailments;
   result.players=views(p.map,now,params?.has('frame'),result.population);
   if(area){
     const id=area.bossTarget(p,now,social.teammate);
     if(id)result.bossTarget=id;
     if(result.bossWarning&&result.partyVitals?.length>1){
       const mask=area.partyDanger(p,now,result.partyVitals,social.teammate);
       if(mask)result.partyDanger=mask;
     }
   }
   spellEvents(p,now,result,params?.has('frame'));
   const attacks=strikes(p,now,result,params?.has('frame'));
   if(attacks)result.strikes=attacks;
   if(!params?.has('frame'))return result;
   p.stream??=sender();
   return p.stream(result,params.get('frame'),params.get('dropDelta')==='1',params.get('motionDelta')==='1',params.get('herdDelta')==='1');
 }
 return {join,input,walk,tick,state,leave};
}
export function createServer(path=':memory:',initialize,access){
 const db=storage(path),sessions=new Map(),limiter=authLimiter(!!access);
 let pendingAuth=0;
 const world=createWorld(db.save,Math.random,db.savePair,db.exchange,db);
 initialize?.(world,db);
 const cleanup=setInterval(()=>{
   const now=Date.now();
   for(const [id,a] of sessions)if(now>a.until)sessions.delete(id);
   limiter.cleanup(now);
 },60000);
 const timer=setInterval(()=>world.tick(),CONFIG.tickMs);
 const root=fileURLToPath(new URL('./public/',import.meta.url));
 const server=http.createServer(async(req,res)=>{
  applyHeaders(res,access);
  const json=(code,data,syncStart)=>{
    const payload=JSON.stringify(data);
    if(syncStart!==undefined)res.setHeader('Server-Timing','app;dur='+(performance.now()-syncStart).toFixed(2));
    res.writeHead(code,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});
    res.end(payload);
  };
  try{
   const url=new URL(req.url,'http://localhost');
   if(req.method==='GET'&&url.pathname==='/health')
     return json(200,{ok:true,version:'5.4.1',mode:access?'test':'local'});
   if(url.pathname.startsWith('/api/')&&!allowedRequest(req,access))return json(403,{error:'origin'});
   if(req.method==='POST'&&['/api/register','/api/login','/api/create','/api/enter','/api/logout','/api/input','/api/sync','/api/walk','/api/leave'].includes(url.pathname)){
    if(access&&req.headers['content-type']?.split(';')[0]?.trim().toLowerCase()!=='application/json')
      return json(415,{error:'expected JSON'});
    if(Number(req.headers['content-length'])>4096)return json(413,{error:'too large'});
    const chunks=[];
    let bytes=0;
    for await(const chunk of req){
      bytes+=chunk.length;
      if(bytes>4096)return json(413,{error:'too large'});
      chunks.push(chunk);
    }
    const body=JSON.parse(Buffer.concat(chunks).toString('utf8')||'{}');
    if(!body||typeof body!=='object'||Array.isArray(body))return json(400,{error:'invalid body'});
    const route=url.pathname;
    if(route==='/api/register'||route==='/api/login'){
     const register=route==='/api/register';
     if(!limiter.allow(req,body.login)||access&&pendingAuth>=4)return json(429,{error:'wait'});
     if(register&&access&&!inviteMatches(body.invite,access.invite))return json(403,{error:'invite'});
     let login;
     pendingAuth++;
     try{login=await db.auth(body,register,access?12:null)}
     catch(e){
       if(e.message==='TEST_FULL')return json(503,{error:'capacity'});
       throw e;
     }finally{pendingAuth--}
     if(!login)return json(401,{});
     const session=randomUUID();
     sessions.set(session,{login,until:Date.now()+CONFIG.sessionMs});
     return json(200,{session,heroes:db.list(login)});
   }
   if(route==='/api/logout')return json(200,{ok:sessions.delete(body.session)});
   if(route==='/api/create'||route==='/api/enter'){
     const account=sessions.get(body.session);
     if(!account||Date.now()>account.until)return json(401,{});
     const login=account.login;
     if(route==='/api/create'){
       if(!db.create(login,body))return json(409,{});
       return json(200,{heroes:db.list(login)});
     }
     const hero=db.load(login,body.slot);
     if(!hero)return json(404,{});
     const joined=world.join(hero.name,hero,'town');
     if(!joined)return json(409,{});
     sessions.delete(body.session);
     return json(200,joined);
   }
   if(url.pathname==='/api/leave')return json(200,{ok:world.leave(body.token)});
   if(route==='/api/walk')return world.walk(body.token,body)?json(200,{ok:true}):json(401,{error:'session expired'});
   // Measure only the authenticated sync work through JSON serialization.
   // Upload, body parsing, socket writes and network transit are outside it.
   const syncStart=route==='/api/sync'&&url.searchParams.get('timing')==='1'?performance.now():undefined;
   // This response alone receives the receipt, outside the delta baseline.
   let castResult;
   const report=route==='/api/sync'&&body.skill?.type==='cast'&&Number.isSafeInteger(body.seq)&&body.seq>=0
     ?(reason='')=>{castResult={seq:body.seq,ok:reason==='',reason}}:undefined;
   if(!world.input(body.token,body,Date.now(),report))return json(401,{error:'session expired'});
   if(route==='/api/sync'){
     const q=url.searchParams;
     const packet=world.state(body.token,Date.now(),q.get('bag'),q.get('market'),q);
     if(castResult)packet.castResult=castResult;
     return json(200,packet,syncStart);
   }
   return json(200,{ok:true});
  }
  if(req.method==='GET'&&url.pathname==='/api/state'){const state=world.state(req.headers.authorization?.replace(/^Bearer /,''),Date.now(),url.searchParams.get('bag'),url.searchParams.get('market'),url.searchParams);return state?json(200,state):json(401,{error:'session expired'});}
  if(req.method==='GET'&&url.pathname==='/town.webp'){
    const data=await readFile(new URL('../assets/maps/town-v200.webp',import.meta.url));
    res.writeHead(200,{'Content-Type':'image/webp','Cache-Control':'public, max-age=3600'});
    return res.end(data);
  }
   const file=publicFiles.get(url.pathname);
   if(req.method==='GET'&&file){
     const [name,type]=file;
     let data=await readFile(resolve(root,name),'utf8');
     if(type==='text/html'){
       const nonce=randomUUID();
       res.setHeader('Content-Security-Policy',`default-src 'self'; script-src 'self' 'nonce-${nonce}'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; base-uri 'none'; object-src 'none'; form-action 'self'; frame-ancestors 'none'`);
       data=data.replace(/<script\b/g,`<script nonce="${nonce}"`);
     }
     res.writeHead(200,{'Content-Type':type+'; charset=utf-8','Cache-Control':'no-store'});
     return res.end(data);
   }
   return json(404,{error:'not found'});
  }catch(e){if(!res.headersSent)json(400,{error:'invalid request'});else res.end()}
 });
 server.on('close',()=>{clearInterval(timer);clearInterval(cleanup);db.close()});
 return server;
}

// This import lives outside the shared world extracted by build-solo.mjs.
import {serverConfig,allowedRequest,applyHeaders,authLimiter,inviteMatches} from './access.mjs';
const publicFiles=new Map([
 ['/',['index.html','text/html']],['/fitting',['fitting.html','text/html']],
 ['/style.css',['style.css','text/css']],['/updates.css',['updates.css','text/css']],
 ['/releases.json',['releases.json','application/json']],
 ...['creatures','cove-landscape','cove-creatures','crab-gear','sapphire-audio','reactions','combat-fx','hero','hero-gait','hero-guard','guard-art','skill-art','area-guide','adaptive-effects','performance-monitor','performance-timeline','cast-history','skill-motion','support-art','support-motion','support-ready','ailment-art','target-art','ailment-motion','buff-art','boss-art','charge-art','boss-motion','stats','wire','game','updates','garden','meet','hunt','petnames','petprofile','town','portals','motion','herd-motion','buddy-motion','buddy-art','walk','ping'].map(name=>['/'+name+'.js',[name+'.js','text/javascript']])
]);
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const {port,path,host,access}=serverConfig();
 prepareTown();
 const server=createServer(path,undefined,access);
 server.listen(port,host,()=>{
   if(path!==':memory:'&&process.env.BACKUP_MINUTES!=='0'){
     const job=schedule(path,{minutes:Number(process.env.BACKUP_MINUTES??30),folder:process.env.BACKUP_DIR});
     server.once('close',()=>job.stop());
   }
   console.log('FEED DAYS '+(access?'TEST':'local')+' listening on port '+server.address().port);
 });
}
