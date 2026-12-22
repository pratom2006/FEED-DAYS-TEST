import {potion,shopView,transact,discardDuplicate,putItem,takeItem,compactStacks} from './commerce.mjs';
import {egg,petGear,petAction} from './pets.mjs';
import {givePetPotion} from './care.mjs';
import {scroll,study,firstHunt} from './skills.mjs';
import {forge,offers} from './forge.mjs';
import {rollGear,gearStats} from './gear.mjs';
import {randomUUID} from 'node:crypto';
import {wildMap} from './meadow.mjs';
import {derived} from './progress.mjs';
import {crabGear,crabDropChance,hasSapphireSet,sapphireBonus} from './public/stats.js';

export const limits = Object.freeze({slots:80, range:75, ownerMs:60000, lifeMs:180000, chance:0.4});
const items = [
  {name:'วุ้นสไลม์',icon:'🟢',tier:1},
  potion,
  {name:'ผลึกน้ำค้าง',icon:'💎',tier:2}
];
export const emptyBag=()=>({slots:Array(limits.slots).fill(null),auto:false,equipped:{}});
const valid=i=>Number.isInteger(i)&&i>=0&&i<limits.slots;
const allowed=(p,d,now)=>p.map===d.map && now<d.expire &&
  (d.owner===p.id||now>=d.unlock) && Math.hypot(p.x-d.x,p.y-d.y)<=limits.range;

export function createLoot(save,random=Math.random,market,withTeam=true){
  const ground=new Map();
  function regularDrop(m){
    if(random()>=limits.chance)return;
    const roll=random(),id=randomUUID();
    const gear=(roll>=.25&&roll<.5)||(roll>=.7&&roll<.9);
    const template=m.boss?egg(roll):roll>=.01&&roll<.05?petGear(roll):roll>=.05&&roll<.25?scroll(random,withTeam):gear?rollGear(random):items[roll<.5?0:roll<.9?1:2];
    return {...template,id};
  }
  function rollDrops(m){
    const first=regularDrop(m),items=first?[first]:[];
    // Keep the egg roll intact and leave all other encounters' RNG untouched.
    if(m.boss&&m.map==='cove'&&m.kind===3){
      const r=random();
      const gear=crabGear.find((_,i)=>r<(i+1)*crabDropChance);
      if(gear)items.push({...gear,id:randomUUID()});
    }
    return items;
  }
  function place(p,m,now,item){
    // Keep the two touch targets apart when an egg and gear land together.
    const steps=m.boss&&m.map==='cove'?4:8;
    const id=item.id,angle=ground.size%steps*2*Math.PI/steps;
    ground.set(id,{map:p.map,item,x:Math.round(m.x+32*Math.cos(angle)),y:Math.round(m.y+32*Math.sin(angle)),
      owner:p.id,unlock:now+limits.ownerMs,expire:now+limits.lifeMs});
    return item.name;
  }
  function drop(p,m,now){
    const items=rollDrops(m);
    for(const item of items)place(p,m,now,item);
    return items[0]?.name;
  }
  function expire(now){
    for(const [id,d] of ground)if(now>=d.expire)ground.delete(id);
  }
  function view(p,now,version){
    const drops=[];
    // Keep a margin wider than pickup range, including at clamped camera edges.
    const wild=wildMap(p.map);
    const left=wild?Math.max(0,Math.min(wild.width-960,p.x-480)):0;
    const top=wild?Math.max(0,Math.min(wild.height-640,p.y-320)):0;
    const pad=Math.max(128,limits.range);
    if(p.map!=='town')for(const d of ground.values()){
      if(d.map!==p.map||now>=d.expire)continue;
      if(wild&&(d.x<left-pad||d.x>left+960+pad||d.y<top-pad||d.y>top+640+pad))continue;
      drops.push({id:d.item.id,name:d.item.name,icon:d.item.icon,x:d.x,y:d.y,
        ...(d.item.crabGear?{crabSlot:d.item.slot}:{}),
        locked:p.id!==d.owner&&now<d.unlock,near:allowed(p,d,now)});
    }
    const result={drops,bagVersion:p.bagVersion};
    if(version!==String(p.bagVersion)){
      result.bag=structuredClone(p.bag);
      result.shop=shopView(p.bag.slots,p.bag.vault);
      for(const it of result.bag.slots)if(it?.slot)it.offers=offers(it);
      for(const it of [...result.bag.slots,...(result.bag.vault??[]),...Object.values(result.bag.equipped??{})])
        if(it?.slot)it.total=gearStats(it);
    }
    return result;
  }
  function action(p,cmd,now){
    if(!cmd||typeof cmd!=='object')return;
    if(cmd.type==='petPotion')return givePetPotion(p,cmd,now,save,market);
    if(['incubate','claim','filter','petStat','petEquip','petRemove'].includes(cmd.type))
      return petAction(p,cmd,now,save,random);
    if(cmd.type==='take'&&!ground.size)return 'ไม่มีของที่เก็บได้ในระยะ';
    const taken=[];
    let message,vault=p.bag.vault,info=p.info,auto=p.bag.auto;
    const slots=p.bag.slots.slice();
    const equipped={...p.bag.equipped};
    if(cmd.type==='take'){
      if(p.map==='town')return;
      let full=false,special;
      for(const [id,d] of ground){
        if(cmd.id!==undefined&&id!==cmd.id)continue;
        if(!allowed(p,d,now))continue;
        if(cmd.byPet&&(!p.active||!p.bag.petMin||d.item.tier<p.bag.petMin))continue;
        const i=putItem(slots,d.item);
        if(i<0){full=true;continue}
        if(d.item.crabGear)special=d.item;
        taken.push(id);
      }
      if(!taken.length)return full?'กระเป๋าเต็ม':'ไม่มีของที่เก็บได้ในระยะ';
      message='เก็บแล้ว '+taken.length+' ชิ้น'+(special?' · '+special.name:'')+(full?' · กระเป๋าเต็ม':'');
    }else{
      if(cmd.version!==p.bagVersion)return 'กระเป๋าเปลี่ยนแล้ว ลองอีกครั้ง';
      if(cmd.type==='discard'){
        const result=discardDuplicate(p,cmd,slots,market);
        if(result.error)return result.error;
        ({message,vault}=result);
      }else if(['deposit','withdraw','buy','sell'].includes(cmd.type)){
        if(p.map!=='town')return 'กลับเมืองเพื่อใช้คลังและร้านค้า';
        const result=transact(slots,vault,info,cmd);
        if(result.error)return result.error;
        ({message,info,vault}=result);
      }else if(cmd.type==='unequip'){
        const key=cmd.slot;
        if(typeof key!=='string'||!Object.hasOwn(equipped,key)||equipped[key].id!==cmd.id)return;
        const free=slots.indexOf(null);
        if(free<0)return 'กระเป๋าเต็ม ถอดไม่ได้';
        slots[free]=equipped[key];
        delete equipped[key];
        message='ถอด '+slots[free].name;
      }else if(cmd.type==='auto'&&typeof cmd.enabled==='boolean'){
        auto=cmd.enabled;
      }else if(cmd.type==='sort'){
        slots.sort((a,b)=>!a?Number(!!b):!b?-1:b.tier-a.tier||a.name.localeCompare(b.name,'th'));
        const compacted=compactStacks({slots}).slots;
        if(compacted!==slots)slots.splice(0,slots.length,...compacted);
        message='จัดเรียงกระเป๋าแล้ว';
      }else{
        const {from,to}=cmd;
        if(!valid(from)||!slots[from]||slots[from].id!==cmd.id)return;
        if(cmd.type==='forge'){
          if(p.map!=='town')return 'กลับเมืองเพื่อใช้ร้านช่าง';
          const reserved=id=>market?.reserved(p,id);
          if(reserved(cmd.id)||reserved(cmd.material))return 'ถอนสินค้าจากร้านก่อนใช้ของชิ้นนี้';
          const result=forge(slots,info,cmd,random,reserved);
          if(!result||result.error)return result?.error;
          ({info,message}=result);
        }else if(cmd.type==='equip'&&slots[from].slot){
          const next=slots[from];
          slots[from]=equipped[next.slot]??null;
          equipped[next.slot]=next;
          message='สวม '+next.name;
        }else if(cmd.type==='move'&&valid(to)&&from!==to){
          [slots[from],slots[to]]=[slots[to],slots[from]];
        }else if(cmd.type==='use'&&slots[from].skill){
          const result=study(info,slots[from].skill);
          if(!result)return;
          info=result.info;
          message=result.message;
          takeItem(slots,from);
        }else if(cmd.type==='use'&&slots[from].heal){
          const hp=Math.min(derived(info).maxHP,info.hp+slots[from].heal);
          if(hp<=info.hp)return 'HP เต็มแล้ว';
          message='ฟื้นฟู '+(hp-info.hp)+' HP';
          info={...info,hp};
          takeItem(slots,from);
        }else return;
      }
    }
    // Learning a spell or equipping the missing weapon can make a skill
    // usable before the next kill. Never mutate the live progress on failure.
    if((cmd.type==='equip'||cmd.type==='use')&&info?.firstHunt<11){
      const count=firstHunt(info,equipped,!withTeam);
      if(count!==info.firstHunt)info={...info,firstHunt:count};
    }
    // Synchronous SQLite commit precedes removal from shared ground.
    const bag={...p.bag,slots,auto,equipped};
    if(vault)bag.vault=vault;
    if(market&&!market.unchanged(p,bag))return 'ถอนสินค้าจากร้านก่อนใช้ของชิ้นนี้';
    const operation=cmd.type==='forge'?'forge.'+cmd.mode:cmd.type;
    try{
      save({...p,info,bag,operation,...(operation==='discard'?{discardId:cmd.id}:{})});
    }catch{return 'บันทึกไม่ได้ ลองใหม่อีกครั้ง'}
    if(cmd.type==='equip'||cmd.type==='unequip'){
      const active=hasSapphireSet(equipped);
      if(active!==hasSapphireSet(p.bag.equipped)){
        message+=active?' · เซตไพลินครบ โจมตี +'+sapphireBonus.atk+' ป้องกัน +'+sapphireBonus.def:
          ' · โบนัสเซตไพลินสิ้นสุด';
      }
    }
    p.info=info;p.bag=bag;p.bagVersion++;
    for(const id of taken)ground.delete(id);
    return message;
  }
  return {drop,rollDrops,place,expire,view,action};
}
