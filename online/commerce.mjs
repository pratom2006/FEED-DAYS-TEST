import {randomUUID} from 'node:crypto';
import {makeGear} from './gear.mjs';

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
function price(item){
  if(!item||item.egg||item.skill||item.petSlot||item.special)return null;
  if(item.slot)return 5*item.tier+2*((item.plus??0)+(item.stars??0));
  if(item.name===potion.name)return 3;
  if(item.name===petPotion.name&&item.petHeal===petPotion.petHeal)return 2;
  if(item.name==='วุ้นสไลม์')return 2;
  return null;
}
export function shopView(slots){
  return {capacity,stock:structuredClone(stock),prices:slots.map(price)};
}

// Work on detached arrays only. The caller commits the entire hero once.
export function transact(slots,storage,info,cmd){
  const vault=storage?.slice()??[];
  let delta=0,message;
  const free=slots.indexOf(null);
  if(cmd.type==='buy'){
    const product=stock.find(x=>x.sku===cmd.sku);
    if(!product||cmd.price!==product.price)return {error:'ตรวจสอบราคาซื้ออีกครั้ง'};
    if(free<0)return {error:'กระเป๋าเต็ม'};
    delta=-product.price;
    slots[free]={...product.item,id:randomUUID()};
    message='ซื้อ '+product.item.name+' · '+delta+' Gold';
  }else{
    const source=cmd.type==='withdraw'?vault:slots;
    const item=Number.isInteger(cmd.from)&&cmd.from>=0?source[cmd.from]:null;
    if(!item||item.id!==cmd.id)return {error:'เลือกของใหม่อีกครั้ง'};
    if(cmd.type==='withdraw'){
      if(free<0)return {error:'กระเป๋าเต็ม'};
      slots[free]=item;
      vault.splice(cmd.from,1);
      message='ถอน '+item.name+' เข้าช่อง '+(free+1);
    }else if(cmd.type==='deposit'){
      if(vault.length>=capacity)return {error:'คลังเต็ม'};
      vault.push(item);
      slots[cmd.from]=null;
      message='ฝาก '+item.name+' แล้ว';
    }else if(cmd.type==='sell'){
      delta=price(item);
      if(delta===null)return {error:'ร้านไม่รับซื้อของชิ้นนี้'};
      if(cmd.price!==delta||cmd.confirm!==true)return {error:'กรุณายืนยันราคาขาย'};
      slots[cmd.from]=null;
      message='ขาย '+item.name+' · +'+delta+' Gold';
    }else return {error:'รายการไม่ถูกต้อง'};
  }
  const gold=info.gold+delta;
  if(!Number.isSafeInteger(gold)||gold<0)return {error:'ตรวจสอบยอด Gold'};
  return {info:{...info,gold},vault,message};
}
