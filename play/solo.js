// Local-only, single-player Foundation. No account credentials and no requests
// to the multiplayer API. Fantasy Realm's database is never read or changed.
import {createWorld,fresh,emptyBag,makeGear,study,demoTeam,validPetMode,validPetThreshold,validBond,itemUnits} from './engine.js?v=5.4.1';
import {normalizePetName} from '../online/public/petnames.js';
export const slotKey='feed-days.foundation.solo.v1';
const copy=value=>JSON.parse(JSON.stringify(value));
function newHero(){
 let info=fresh();
 for(const key of ['spark','quake','leaf','wave'])info=study(info,key).info;
 info.gold=80;
 const bag=emptyBag();
 const gear=i=>({...makeGear(i,1),id:crypto.randomUUID()});
 bag.equipped.weapon=gear(0);
 [1,11,12,13,14,15,2,3,4,5,6,7,8,9,10].forEach((item,i)=>bag.slots[i]=gear(item));
 bag.auto=true;
 return {name:'นักเดินทาง',gender:'หญิง',id:crypto.randomUUID(),info,bag,team:demoTeam()};
}
function checkHero(data){
 const h=data?.hero;
 const record=x=>x!=null&&typeof x==='object'&&!Array.isArray(x);
 const positive=x=>Number.isSafeInteger(x)&&x>=0;
 const named=x=>record(x)&&typeof x.id==='string'&&!!x.id&&typeof x.name==='string';
 const item=x=>x===null||named(x);
 const info=h?.info,book=info?.book,bag=h?.bag;
 if(![1,2].includes(data?.schema)||!named(h)||!record(info?.stats)||!record(bag?.equipped)||
    !Array.isArray(bag.slots)||bag.slots.length!==80||!bag.slots.every(item)||
    !Object.values(bag.equipped).every(item)||
    (bag.vault!=null&&(!Array.isArray(bag.vault)||!bag.vault.every(item)))||
    !Array.isArray(h.team)||!h.team.every(pet=>named(pet)&&(pet.mode===undefined||validPetMode(pet.mode))&&
      (pet.nickname===undefined||typeof pet.nickname==='string'&&normalizePetName(pet.nickname)===pet.nickname)&&
      (pet.favorite===undefined||typeof pet.favorite==='boolean')&&
      (pet.bond===undefined||validBond(pet.bond))&&
      (pet.autoPotion===undefined||validPetThreshold(pet.autoPotion))&&
      (pet.potionReady===undefined||positive(pet.potionReady))&&
      (pet.skillUses===undefined||positive(pet.skillUses)))||!record(book?.known)||
    Object.hasOwn(book.known,'lunar')||book.lunarScroll||
    !Array.isArray(book.bar)||book.bar.length!==8||
    !book.bar.every(key=>key===null||typeof key==='string'&&Object.hasOwn(book.known,key))||
    !Object.values(book.known).every(r=>positive(r?.level)&&r.level>0&&positive(r.xp)&&Number.isFinite(r.ready))||
    !Object.keys(fresh().stats).every(k=>positive(info.stats[k]))||
    !['level','xp','gold','points','hp','mp'].every(k=>positive(info[k]))||info.level<1)
   throw Error('Invalid save');
 const seen=new Set();
 for(const it of [...bag.slots,...(bag.vault??[]),...Object.values(bag.equipped),bag.job,...h.team.flatMap(p=>Object.values(p.gear??{}))])for(const unit of itemUnits(it)){
   if(!named(unit)||seen.has(unit.id))throw Error('Invalid item identity');
   seen.add(unit.id);
 }
 return h;
}
export function createSolo(store,notify=()=>{}){
 let previous=null,saving=!!store,hero,paused=false,closed=false;
 function temporary(reason){
  saving=false;notify(reason);
 }
 try{
  if(!store)throw Error('No storage');
  previous=store.getItem(slotKey);
  if(previous!==null){
   const candidate=checkHero(JSON.parse(previous));
   // Exercise the real inventory, skill and pet views before enabling writes.
   const probe=createWorld(()=>{});
   const joined=probe.join(candidate.name,copy(candidate),'meadow');
   probe.state(joined.token);
   hero=candidate;
  }
 }catch{
  temporary(previous!==null?'อ่านเซฟไม่ได้ เก็บเซฟเดิมไว้และเล่นชั่วคราว':'เบราว์เซอร์ปิดการบันทึก กำลังเล่นชั่วคราว');
 }
 function save({id,name,gender,info,team,bag}){
  if(!saving)return;
  try{
   if(store.getItem(slotKey)!==previous){
    temporary('พบเซฟใหม่จากอีกแท็บ แท็บนี้จะไม่เขียนทับ');
    return;
   }
   // An older solo client must refuse stacked data instead of consuming a whole stack.
   const stacked=[...bag.slots,...(bag.vault??[])].some(it=>it?.stackIds);
   const schema=stacked||(previous!==null&&JSON.parse(previous).schema===2)?2:1;
   const raw=JSON.stringify({schema,hero:{id,name,gender,info,team,bag}});
   if(raw!==previous){store.setItem(slotKey,raw);previous=raw}
  }catch{temporary('บันทึกไม่สำเร็จ ตรวจพื้นที่เก็บข้อมูลในเครื่อง')}
 }
 if(!hero){hero=newHero();save(hero)}
 const world=createWorld(save,Math.random,undefined,undefined,undefined,{solo:true});
 const {token}=world.join(hero.name,hero,'meadow');
 function tick(at=Date.now()){
  if(!paused&&!closed)world.tick(at);
 }
 function sync(query,cmd,now=Date.now()){
  if(closed||cmd.token!==token)throw Error('401');
  // JSON serialization matches /api/sync. Omit undefined keys such as pet and target.
  if(!world.input(token,copy(cmd),now))throw Error('401');
  const params=new URLSearchParams(query);
  return copy(world.state(token,now,params.get('bag'),params.get('market'),params));
 }
 function close(){if(!closed){closed=true;world.leave(token)}}
 return {token,name:hero.name,gender:hero.gender,tick,sync,close,
  pause(away){paused=away},
  get label(){return saving?'เล่นคนเดียว':'เซฟชั่วคราว'}};
}
