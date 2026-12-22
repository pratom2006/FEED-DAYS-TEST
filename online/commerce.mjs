import {randomUUID} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import {makeGear} from './gear.mjs';
import {ordinaryScroll} from './skills.mjs';

export const potion={name:'ยาฟื้น HP',icon:'🧪',tier:1,heal:25};
export const petPotion={name:'ยาฟื้น HP สัตว์',icon:'🍼',tier:1,petHeal:20};
const stock=[
  {sku:'potion',price:10,item:potion},
  {sku:'sword',price:50,item:makeGear(0,1)},
  {sku:'staff',price:50,item:makeGear(1,1)},
  {sku:'armor',price:35,item:makeGear(3,1)},
  {sku:'dagger',price:50,item:makeGear(11,1)},
  {sku:'dual',price:50,item:makeGear(12,1)},
  {sku:'greatsword',price:50,item:makeGear(13,1)},
  {sku:'spear',price:50,item:makeGear(14,1)},
  {sku:'bow',price:50,item:makeGear(15,1)},
  {sku:'petPotion',price:8,item:petPotion}
];
const capacity=80;
export const stackLimit=99;
// Only exact, ordinary potions and skill scrolls stack. The head ID is the
// next unit used; every additional ID remains individually auditable.
export function stackKind(item){
  if(!item)return;
  const {id,stackIds,...attrs}=item;
  if(isDeepStrictEqual(attrs,potion))return 'potion';
  if(isDeepStrictEqual(attrs,petPotion))return 'petPotion';
  if(typeof attrs.skill==='string'&&isDeepStrictEqual(attrs,ordinaryScroll(attrs.skill)))return 'skill:'+attrs.skill;
}
export function itemUnits(item){
  if(!item)return [];
  if(!Object.hasOwn(item,'stackIds'))return [item];
  const {stackIds,...unit}=item;
  if(!stackKind(item)||!Array.isArray(stackIds)||!stackIds.length||stackIds.length>=stackLimit||
     stackIds.some(id=>typeof id!=='string'||!id)||new Set([unit.id,...stackIds]).size!==stackIds.length+1)
    throw Error('Invalid item stack');
  return [unit,...stackIds.map(id=>({...unit,id}))];
}
export const firstUnit=item=>itemUnits(item)[0];
function stackFrom(units){
  if(!units.length)return null;
  return units.length===1?units[0]:{...units[0],stackIds:units.slice(1).map(x=>x.id)};
}
// All callers use detached arrays. An existing stack can accept one bottle
// even when all 80 slots are occupied. No client-provided count or IDs.
export function putItem(slots,item,vault=false){
  if(!item||Object.hasOwn(item,'stackIds'))throw Error('Expected one item');
  const kind=stackKind(item);
  if(kind){
    const at=slots.findIndex(x=>stackKind(x)===kind&&itemUnits(x).length<stackLimit);
    if(at>=0){
      slots[at]=stackFrom([...itemUnits(slots[at]),firstUnit(item)]);
      return at;
    }
  }
  const at=slots.indexOf(null);
  if(at>=0){slots[at]=item;return at}
  if(vault&&slots.length<capacity){slots.push(item);return slots.length-1}
  return -1;
}
export function takeItem(slots,at,vault=false){
  const units=itemUnits(slots[at]);
  if(!units.length)return;
  const [item,...remaining]=units;
  if(remaining.length)slots[at]=stackFrom(remaining);
  else if(vault)slots.splice(at,1);
  else slots[at]=null;
  return item;
}
function compact(slots,vault=false){
  const next=slots.slice();
  let changed=false;
  for(let i=0;i<next.length;i++){
    const kind=stackKind(next[i]);
    if(!kind)continue;
    let units=itemUnits(next[i]);
    for(let j=0;j<i&&units.length;j++){
      if(stackKind(next[j])!==kind)continue;
      const prior=itemUnits(next[j]),count=Math.min(units.length,stackLimit-prior.length);
      if(!count)continue;
      next[j]=stackFrom(prior.concat(units.slice(0,count)));
      units=units.slice(count);
      next[i]=stackFrom(units);changed=true;
    }
  }
  return changed?(vault?next.filter(Boolean):next):slots;
}
export function compactStacks(bag){
  const slots=compact(bag.slots),vault=bag.vault&&compact(bag.vault,true);
  if(slots===bag.slots&&vault===bag.vault)return bag;
  return {...bag,slots,...(vault?{vault}:{})};
}
function price(item){
  if(!item||item.egg||item.skill||item.petSlot||item.special)return null;
  if(item.slot)return 5*item.tier+2*((item.plus??0)+(item.stars??0));
  if(item.name===potion.name)return 3;
  if(item.name===petPotion.name&&item.petHeal===petPotion.petHeal)return 2;
  if(item.name==='วุ้นสไลม์')return 2;
  return null;
}
// Groups are indices into slots followed by vault. Never compare the display
// copies (with shop offers or computed totals), or count worn items/receipts.
export function duplicateGroups(slots,vault){
  if(slots.length!==capacity||!Array.isArray(vault)||vault.length!==capacity||slots.includes(null)||vault.includes(null))return;
  const ids=new Set(),types=new Map();
  for(const [index,item] of [...slots,...vault].entries()){
    if(typeof item?.id!=='string'||!item.id||ids.has(item.id))return;
    ids.add(item.id);
    if(item.locked||item.unique||item.favorite||item.stackIds)continue;
    const {id,...attributes}=item;
    // JSON saves omit undefined fields such as weapon on a fresh armor piece.
    for(const key of Object.keys(attributes))if(attributes[key]===undefined)delete attributes[key];
    const variants=types.get(item.name)??[];
    const group=variants.find(v=>isDeepStrictEqual(v.attributes,attributes));
    if(group)group.indices.push(index);
    else variants.push({attributes,indices:[index]});
    types.set(item.name,variants);
  }
  return [...types.values()].flat().map(v=>v.indices).filter(indices=>indices.length>1);
}
export function shopView(slots,vault){
  const result={capacity,stock:structuredClone(stock),prices:slots.map(price)};
  const duplicates=duplicateGroups(slots,vault);
  if(duplicates)result.duplicates=duplicates;
  return result;
}

export function discardDuplicate(p,cmd,slots,market){
  const vault=p.bag.vault;
  const stored=cmd.source==='vault';
  if(cmd.confirm!==true||(!stored&&cmd.source!=='bag'))return {error:'กรุณายืนยันชิ้นที่ต้องการทิ้ง'};
  if(stored&&p.map!=='town')return {error:'กลับเมืองเพื่อจัดการของในคลัง'};
  if(!Number.isInteger(cmd.from)||cmd.from<0||cmd.from>=capacity)return {error:'กรุณาเลือกช่องใหม่'};
  const item=(stored?vault:slots)?.[cmd.from];
  if(!item||item.id!==cmd.id)return {error:'ไอเทมเปลี่ยนแล้ว กรุณาเลือกใหม่'};
  const index=cmd.from+(stored?capacity:0);
  const group=duplicateGroups(slots,vault)?.find(g=>g.includes(index));
  if(!group)return {error:'ทิ้งได้เฉพาะของซ้ำเมื่อกระเป๋าและคลังเต็ม'};
  const all=slots.concat(vault);
  const keep=group.find(i=>i!==index&&all[i].id===cmd.keepId);
  if(keep===undefined||market?.reserved(p,item.id)||market?.reserved(p,cmd.keepId))
    return {error:'ตรวจสอบของซ้ำและสินค้าที่ตั้งขายก่อนทิ้ง'};
  // Work on detached storage. A failed save must leave the live vault untouched.
  const next=stored?vault.slice():vault;
  if(stored)next.splice(cmd.from,1);
  else slots[cmd.from]=null;
  return {vault:next,message:'ทิ้ง '+item.name+' 1 ชิ้นแล้ว · '+(stored?'คลัง':'กระเป๋า')+' ว่าง 1 ช่อง'};
}

// Work on detached arrays only. The caller commits the entire hero once.
export function transact(slots,storage,info,cmd){
  const vault=storage?.slice()??[];
  let delta=0,message;
  if(cmd.type==='buy'){
    const product=stock.find(x=>x.sku===cmd.sku);
    if(!product||cmd.price!==product.price)return {error:'ตรวจสอบราคาซื้ออีกครั้ง'};
    if(putItem(slots,{...product.item,id:randomUUID()})<0)return {error:'กระเป๋าเต็ม'};
    delta=-product.price;
    message='ซื้อ '+product.item.name+' · '+delta+' Gold';
  }else{
    const source=cmd.type==='withdraw'?vault:slots;
    const item=Number.isInteger(cmd.from)&&cmd.from>=0?source[cmd.from]:null;
    if(!item||item.id!==cmd.id)return {error:'เลือกของใหม่อีกครั้ง'};
    if(cmd.type==='withdraw'){
      const free=putItem(slots,firstUnit(item));
      if(free<0)return {error:'กระเป๋าเต็ม'};
      takeItem(vault,cmd.from,true);
      message='ถอน '+item.name+' เข้าช่อง '+(free+1);
    }else if(cmd.type==='deposit'){
      if(putItem(vault,firstUnit(item),true)<0)return {error:'คลังเต็ม'};
      takeItem(slots,cmd.from);
      message='ฝาก '+item.name+' แล้ว';
    }else if(cmd.type==='sell'){
      delta=price(item);
      if(delta===null)return {error:'ร้านไม่รับซื้อของชิ้นนี้'};
      if(cmd.price!==delta||cmd.confirm!==true)return {error:'กรุณายืนยันราคาขาย'};
      takeItem(slots,cmd.from);
      message='ขาย '+item.name+' · +'+delta+' Gold';
    }else return {error:'รายการไม่ถูกต้อง'};
  }
  const gold=info.gold+delta;
  if(!Number.isSafeInteger(gold)||gold<0)return {error:'ตรวจสอบยอด Gold'};
  return {info:{...info,gold},vault,message};
}
