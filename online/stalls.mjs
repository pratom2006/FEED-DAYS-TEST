import {randomUUID} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import {gearStats} from './gear.mjs';
import {firstUnit,putItem,takeItem} from './commerce.mjs';

const limit=8, idle=15000;
const eligible=item=>item&&!item.egg&&!item.skill&&!item.petSlot;
const display=item=>item.slot?{...item,total:gearStats(item)}:firstUnit(item);
export function stalls(notice,savePair){
  const shops=new Map();
  let revision=0;
  function close(p){
    if(shops.delete(p))revision++;
  }
  function check(p,now){
    if(shops.has(p)&&(p.map!=='town'||now-p.lastSeen>idle))close(p);
  }
  function view(p,now,known){
    if(p.map!=='town')return;
    for(const owner of shops.keys())check(owner,now);
    if(known===String(revision))return;
    return {revision,limit,stores:Array.from(shops,([owner,items])=>({
      seller:owner.id,name:owner.name,items:structuredClone(items)
    }))};
  }
  function reserved(p,id){
    return shops.get(p)?.some(x=>x.item.id===id)??false;
  }
  function unchanged(owner,bag){
    const items=shops.get(owner)??[];
    return items.every(({item})=>isDeepStrictEqual(
        firstUnit(owner.bag.slots.find(x=>x?.id===item.id)),firstUnit(bag.slots.find(x=>x?.id===item.id))));
  }
  function remove(p,listing){
    const items=shops.get(p);
    items.splice(items.indexOf(listing),1);
    if(!items.length)shops.delete(p);
    revision++;
  }
  function action(p,cmd,now){
    if(p.map!=='town')return;
    const mine=shops.get(p)??[];
    if(cmd.type==='close'){close(p);return 'ปิดร้านแล้ว'}
    if(cmd.type==='remove'){
      const listing=mine.find(x=>x.key===cmd.key);
      if(!listing)return 'รายการนี้ไม่อยู่ในร้านแล้ว';
      remove(p,listing);
      return 'ถอนสินค้าแล้ว';
    }
    if(cmd.version!==p.bagVersion)return 'กระเป๋าเปลี่ยนแล้ว ลองอีกครั้ง';
    if(cmd.type==='list'){
      const item=Number.isInteger(cmd.from)&&cmd.from>=0?p.bag.slots[cmd.from]:null;
      if(!eligible(item)||item.id!==cmd.itemId)return 'ลงขายชิ้นนี้ไม่ได้';
      if(!Number.isSafeInteger(cmd.price)||cmd.price<1)return 'กรุณาตั้งราคาเป็นจำนวนเต็มตั้งแต่ 1 Gold';
      if(mine.length>=limit||mine.some(x=>x.item.id===item.id))return 'ร้านเต็มหรือมีสินค้านี้แล้ว';
      mine.push({key:randomUUID(),price:cmd.price,item:display(item)});
      shops.set(p,mine);revision++;
      return 'ตั้งขาย '+item.name+' แล้ว';
    }
    if(cmd.type!=='buy')return;
    const seller=[...shops.keys()].find(q=>q.id===cmd.seller);
    if(!seller||seller===p)return 'ซื้อจากร้านนี้ไม่ได้';
    check(seller,now);
    const listing=shops.get(seller)?.find(x=>x.key===cmd.key);
    if(!listing||listing.price!==cmd.price)return 'สินค้าถูกขายหรือเปลี่ยนราคาแล้ว';
    const {price,item}=listing;
    const from=seller.bag.slots.findIndex(x=>x?.id===item.id);
    if(from<0||!isDeepStrictEqual(display(seller.bag.slots[from]),item))return 'สินค้าเปลี่ยนแล้ว';
    const buyerSlots=p.bag.slots.slice(),sellerSlots=seller.bag.slots.slice();
    if(putItem(buyerSlots,takeItem(sellerSlots,from))<0)return 'กระเป๋าเต็ม';
    if(p.info.gold<price||!Number.isSafeInteger(p.info.gold-price))return 'Gold ไม่พอ';
    if(!Number.isSafeInteger(seller.info.gold+price))return 'ยอด Gold ของผู้ขายเกินขีดจำกัด';
    function draft(owner,slots,delta,other){
      const entry={key:listing.key,at:now,delta,peer:other.name,peerId:other.id,item};
      const receipts=[entry,...(owner.bag.receipts??[])].slice(0,30);
      return {...owner,operation:'stall',listingId:listing.key,info:{...owner.info,gold:owner.info.gold+delta},bag:{...owner.bag,slots,receipts}};
    }
    const buyerNext=draft(p,buyerSlots,-price,seller);
    const sellerNext=draft(seller,sellerSlots,price,p);
    try{savePair(buyerNext,sellerNext)}catch{return 'บันทึกไม่ได้ ยังไม่มีการซื้อขาย'}
    for(const [owner,next] of [[p,buyerNext],[seller,sellerNext]]){
      owner.info=next.info;owner.bag=next.bag;owner.bagVersion++;
    }
    remove(seller,listing);
    notice(seller,now,'ขาย '+item.name+' แล้ว · +'+price+' Gold');
    return 'ซื้อ '+item.name+' แล้ว · -'+price+' Gold';
  }
  return {check,close,view,action,unchanged,reserved,open:p=>shops.has(p)};
}
