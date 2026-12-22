import {attributes} from './pets.mjs';
import {petPotion,takeItem} from './commerce.mjs';

const cooldown=5000,restInterval=5000;
export const validPetThreshold=n=>Number.isInteger(n)&&n>=0&&n<=90&&n%10===0;
const threshold=pet=>validPetThreshold(pet.autoPotion)?pet.autoPotion:0;
const bottle=item=>item?.name===petPotion.name&&item.petHeal===petPotion.petHeal;
const seconds=ms=>Math.max(0,Math.ceil(ms/1000));

export function careView(p,now){
  const pet=p.active;
  return {autoPotion:threshold(pet),potionWait:seconds((pet.potionReady??0)-now),
    restWait:p.restAt&&pet.hp<attributes(pet).maxHP?seconds(p.restAt-now):0};
}

// A new visit or summon always starts a fresh rest interval. This timer is
// session-only. Only the resulting HP and the separate potion cooldown persist.
export function startRest(p,now){
  const pet=p.active;
  p.restAt=p.map==='town'&&pet?.hp>0&&pet.hp<attributes(pet).maxHP?now+restInterval:0;
}

function withPet(p,changes){
  const active={...p.active,...changes};
  return {active,team:p.team.map(c=>c===p.active?active:c)};
}

export function restPet(p,now,save){
  if(!p.restAt||now<p.restAt)return;
  const pet=p.active;
  if(!pet?.hp||p.map!=='town'){p.restAt=0;return}
  const {maxHP}=attributes(pet);
  if(pet.hp>=maxHP){p.restAt=0;return}
  const hp=Math.min(maxHP,pet.hp+Math.ceil(maxHP/10));
  const draft=withPet(p,{hp});
  p.restAt=now+restInterval;
  try{save({...p,...draft,operation:'petRest'})}
  catch{return 'บันทึกการพักฟื้นไม่ได้ จะลองใหม่ใน 5 วินาที'}
  Object.assign(p,draft);
  if(hp===maxHP)p.restAt=0;
}

// Both paths use the actual inventory and the same per-animal cooldown.
// Never modify an existing bag. A reward batch may already own a new one.
function dose(p,bag,from,now){
  const pet=p.active;
  if(!pet?.hp||pet.readyAt>now||pet.potionReady>now)return;
  const amount=Math.min(petPotion.petHeal,attributes(pet).maxHP-pet.hp);
  if(amount<=0)return;
  const slots=bag.slots.slice();
  takeItem(slots,from);
  return {amount,changes:{...withPet(p,{hp:pet.hp+amount,potionReady:now+cooldown}),bag:{...bag,slots}}};
}

export function givePetPotion(p,cmd,now,save,market){
  if(cmd.version!==p.bagVersion)return 'กระเป๋าเปลี่ยนแล้ว ลองอีกครั้ง';
  const pet=p.active;
  if(!pet?.hp||pet.id!==cmd.petId||pet.readyAt>now)return 'ตรวจสอบสัตว์ที่เรียกอยู่';
  const item=Number.isInteger(cmd.from)?p.bag.slots[cmd.from]:null;
  if(!bottle(item)||item.id!==cmd.id)return 'เลือกยาฟื้น HP สัตว์อีกครั้ง';
  if(market?.reserved(p,item.id))return 'ถอนสินค้าจากร้านก่อนใช้ของชิ้นนี้';
  if(pet.potionReady>now)return 'รอยาอีก '+seconds(pet.potionReady-now)+' วิ';
  const result=dose(p,p.bag,cmd.from,now);
  if(!result)return 'HP สัตว์เต็มแล้ว';
  const {amount,changes}=result;
  try{save({...p,...changes,operation:'petPotion'})}
  catch{return 'บันทึกไม่ได้ ลองอีกครั้ง'}
  Object.assign(p,changes);
  p.bagVersion++;
  if(p.active.hp===attributes(p.active).maxHP)p.restAt=0;
  return (pet.nickname??pet.name)+' ฟื้น '+amount+' HP';
}

// Called only inside the pet's combat transaction, after all level-up heals.
// Both stalls and trades are town-only. The caller rolls back team and bag
// together on failure and publishes the potion effect only after commit.
export function afterPetHit(p,now,before,action,bag){
  const pet=p.active;
  if(!pet?.hp||pet.hp>=before.hero.active.hp||p.map==='town'||pet.potionReady>now)return bag;
  const percent=threshold(pet);
  if(!percent||pet.hp*100>percent*attributes(pet).maxHP)return bag;
  const from=bag.slots.findIndex(bottle);
  if(from<0)return bag;
  const result=dose(p,bag,from,now);
  if(!result)return bag;
  const {active,team}=result.changes;
  p.active=active;p.team=team;
  action.petHeal=result.amount;
  return result.changes.bag;
}
