// Quotes and execution use the same provisional balance.
export const crystal='ผลึกน้ำค้าง';
export function offers(item){
  const plus=item.plus??0, stars=item.stars??0;
  const result={};
  if(plus<10)result.upgrade={gold:10*(plus+1),chance:[100,100,100,100,100,80,65,50,35,20][plus]};
  if(stars<10)result.star={gold:15*(stars+1),chance:[100,100,100,100,100,100,100,75,50,25][stars]};
  if(plus>=7&&item.affixes?.length===2)result.reroll={gold:30,lockCost:30,chance:100};
  return result;
}
function roll(random){
  return {stat:random()<.5?'atk':'def',value:1+Math.floor(random()*4)};
}
export function forge(slots,info,cmd,random,reserved=()=>false){
  const item=slots[cmd.from], {mode,lock=null}=cmd;
  if(!item.slot||!['upgrade','star','reroll'].includes(mode))return;
  const quote=offers(item)[mode];
  if(!quote)return {error:'อุปกรณ์ยังไม่พร้อมหรือถึงระดับสูงสุดแล้ว'};
  if(lock!==null&&(mode!=='reroll'||(lock!==0&&lock!==1)))return;
  const cost=quote.gold+(lock===null?0:quote.lockCost);
  if(!Number.isSafeInteger(info.gold)||info.gold<cost)return {error:'Gold ไม่พอ'};
  const next={...item};
  if(mode==='upgrade'){
    const index=slots.findIndex(it=>it?.name===crystal&&!it.slot&&!reserved(it.id));
    if(index<0)return {error:'ต้องใช้ผลึกน้ำค้าง 1 ชิ้น'};
    slots[index]=null;
  }else if(mode==='star'){
    const index=slots.findIndex(it=>it&&it.id===cmd.material);
    const other=slots[index];
    if(!other||other.id===item.id||other.slot!==item.slot||other.name!==item.name||other.tier!==item.tier)
      return {error:'เลือกอุปกรณ์อีกชิ้นชื่อและความหายากเดียวกัน'};
    slots[index]=null;
  }
  const ok=quote.chance===100||random()<quote.chance/100;
  let message;
  if(mode==='upgrade'){
    next.plus=(item.plus??0)+1;
    if(ok&&next.plus===7)next.affixes=[roll(random),roll(random)];
    message=ok?item.name+' +'+next.plus:'ตีบวกล้มเหลว '+item.name+' ถูกทำลาย';
  }else if(mode==='star'){
    if(ok)next.stars=(item.stars??0)+1;
    message=ok?item.name+' ★'+next.stars:'เพิ่มดาวล้มเหลว ของหลักและดาวยังอยู่';
  }else{
    next.affixes=item.affixes.map((a,i)=>i===lock?a:roll(random));
    message='สุ่มคุณสมบัติแล้ว';
  }
  slots[cmd.from]=!ok&&mode==='upgrade'?null:next;
  return {info:{...info,gold:info.gold-cost},message:message+' · -'+cost+' Gold'};
}
