import {randomUUID} from 'node:crypto';
import {gearStats} from './gear.mjs';

const capacity=12,pageSize=20;
export function exchange(db,write){
  db.exec(`CREATE TABLE IF NOT EXISTS exchange_items(
    id TEXT PRIMARY KEY, seller TEXT NOT NULL REFERENCES heroes(id),
    itemId TEXT NOT NULL, item TEXT NOT NULL, name TEXT NOT NULL,
    tier INTEGER NOT NULL, price INTEGER NOT NULL CHECK(price>0), sold INTEGER NOT NULL DEFAULT 0);
    CREATE UNIQUE INDEX IF NOT EXISTS exchange_stock ON exchange_items(itemId) WHERE sold=0;
    CREATE INDEX IF NOT EXISTS exchange_owner ON exchange_items(seller);
    CREATE INDEX IF NOT EXISTS exchange_price ON exchange_items(sold,price);`);
  const sql=q=>db.prepare(q);
  const get=sql('SELECT * FROM exchange_items WHERE id=?');
  const mine=sql('SELECT * FROM exchange_items WHERE seller=? ORDER BY sold DESC,rowid DESC');
  const insert=sql('INSERT INTO exchange_items(id,seller,itemId,item,name,tier,price) VALUES(?,?,?,?,?,?,?)');
  const remove=sql('DELETE FROM exchange_items WHERE id=?');
  const sold=sql('UPDATE exchange_items SET sold=1 WHERE id=? AND sold=0');
  const browse=sql(`SELECT * FROM exchange_items WHERE sold=0 AND seller<>?
    AND instr(name,?)>0 AND (?=0 OR tier=?) ORDER BY price ASC,rowid ASC LIMIT ? OFFSET ?`);
  let revision=randomUUID();
  function display(row){
    const item=JSON.parse(row.item);
    if(item.slot)item.total=gearStats(item);
    return {id:row.id,item,price:row.price,sold:!!row.sold};
  }
  function view(p,params){
    if(p.map!=='town'||!params?.has('exchange'))return;
    const q=(params.get('q')??'').trim().slice(0,60);
    const tier=Number(params.get('tier')),page=Number(params.get('page'));
    if(!Number.isInteger(tier)||tier<0||tier>5||!Number.isSafeInteger(page)||page<0||page>1000000)return;
    const tag=JSON.stringify([revision,q,tier,page]);
    if(params.get('exchange')===tag)return;
    const rows=browse.all(p.id,q,tier,tier,pageSize+1,page*pageSize);
    return {tag,page,more:rows.length>pageSize,capacity,mine:mine.all(p.id).map(display),
      offers:rows.slice(0,pageSize).map(display)};
  }
  function action(p,cmd,reserved){
    if(p.map!=='town')return 'กลับเมืองเพื่อใช้ตลาดกลาง';
    if(cmd.version!==p.bagVersion)return 'กระเป๋าเปลี่ยนแล้ว กรุณาตรวจอีกครั้ง';
    const slots=p.bag.slots.slice();
    let gold=p.info.gold,message,listingId=cmd.type==='list'?randomUUID():cmd.id;
    function change(){
      if(cmd.type==='list'){
        const item=Number.isInteger(cmd.from)&&cmd.from>=0?slots[cmd.from]:null;
        if(!item||item.id!==cmd.itemId||item.egg||item.petSlot||item.skill||reserved(p,item.id))
          return 'ฝากขายชิ้นนี้ไม่ได้';
        if(!Number.isSafeInteger(cmd.price)||cmd.price<1)return 'ราคาต้องเป็นจำนวนเต็มบวก';
        if(mine.all(p.id).length>=capacity)return 'ช่องฝากขายเต็ม ลองรับเงินหรือถอนสินค้า';
        insert.run(listingId,p.id,item.id,JSON.stringify(item),item.name,item.tier,cmd.price);
        slots[cmd.from]=null;
        message='ฝากขาย '+item.name+' แล้ว';
        return;
      }
      const row=typeof cmd.id==='string'&&get.get(cmd.id);
      if(!row||cmd.price!==row.price)return 'รายการหรือราคาเปลี่ยนแล้ว';
      if(cmd.type==='claim'){
        if(row.seller!==p.id||!row.sold)return 'รับเงินรายการนี้ไม่ได้';
        gold+=row.price;
        if(!Number.isSafeInteger(gold))return 'ยอด Gold เกินขีดจำกัด';
        remove.run(row.id);
        message='รับเงินจาก '+row.name+' +'+row.price+' Gold';
        return;
      }
      if(row.sold)return 'สินค้าขายแล้ว';
      const free=slots.indexOf(null);
      if(free<0)return 'กระเป๋าเต็ม';
      if(cmd.type==='buy'&&row.seller!==p.id){
        if(!Number.isSafeInteger(gold)||gold<row.price)return 'Gold ไม่พอ';
        gold-=row.price;
        if(sold.run(row.id).changes!==1)throw Error('Sale conflict');
        message='ซื้อ '+row.name+' -'+row.price+' Gold';
      }else if(cmd.type==='cancel'&&row.seller===p.id){
        remove.run(row.id);
        message='ถอน '+row.name+' เข้ากระเป๋าแล้ว';
      }else return 'ทำรายการไม่ได้';
      slots[free]=JSON.parse(row.item);
    }
    try{
      db.exec('BEGIN IMMEDIATE');
      const error=change();
      if(error){db.exec('ROLLBACK');return error}
      const info={...p.info,gold},bag={...p.bag,slots};
      write({...p,info,bag,operation:'exchange.'+cmd.type,listingId});
      db.exec('COMMIT');
      p.bag=bag;p.info=info;p.bagVersion++;
      revision=randomUUID();
      return message;
    }catch{
      if(db.isTransaction)db.exec('ROLLBACK');
      return 'บันทึกไม่ได้ ยกเลิกรายการแล้ว';
    }
  }
  return {action,view};
}
