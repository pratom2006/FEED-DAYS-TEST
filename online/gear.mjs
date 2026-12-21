import {derived,rules} from './progress.mjs';
import {afflicted} from './ailments.mjs';
import {hasSapphireSet,sapphireBonus} from './public/stats.js';

export const catalog=[
  ['weapon','ดาบไม้','🗡️','sword'],
  ['weapon','ไม้เท้าต้นอ่อน','🪄','staff'],
  ['head','หมวกนักเดินทาง','🧢'],
  ['armor','เกราะหนัง','🦺'],
  ['arms','ปลอกแขนหนัง','🧤'],
  ['pants','กางเกงเดินป่า','👖'],
  ['feet','รองเท้าหนัง','🥾'],
  ['neck','สร้อยน้ำค้าง','📿'],
  ['ring','แหวนทองแดง','💍'],
  ['cape','ผ้าคลุมหมอก','🧣'],
  ['wings','ปีกใบไม้','🪽'],
  ['weapon','มีดสั้นเหล็ก','🔪','dagger'],
  ['weapon','ดาบคู่สายลม','⚔️','dual'],
  ['weapon','ดาบใหญ่ศิลา','🗡️','greatsword'],
  ['weapon','หอกใบไผ่','🔱','spear'],
  ['weapon','ธนูใบหลิว','🏹','bow']
];
export function rollGear(random){
  const index=Math.floor(random()*catalog.length);
  const r=random();
  const tier=r<.55?1:r<.82?2:r<.95?3:r<.99?4:5;
  return makeGear(index,tier);
}
export function makeGear(index,tier){
  const [slot,name,icon,weapon]=catalog[index];
  const offense=!!weapon||slot==='ring'||slot==='neck';
  return {slot,name,icon,weapon,tier,atk:offense?tier+(weapon?2:0):0,def:offense?0:tier};
}
export function gearStats(item){
  const extra=(item.plus??0)+(item.stars??0);
  const stats={atk:item.atk+(item.atk?extra:0),def:item.def+(item.atk?0:extra)};
  for(const a of item.affixes??[])stats[a.stat]+=a.value;
  return stats;
}
export function combat(p,now=Date.now()){
  const gear=p.bag.equipped??{};
  const stats=derived(p.info,gear.weapon?.weapon??'none');
  let defense=0;
  for(const item of Object.values(gear)){
    const bonus=gearStats(item);
    defense+=bonus.def;
    stats.power+=bonus.atk;
  }
  if(hasSapphireSet(gear)){
    stats.power+=sapphireBonus.atk;
    defense+=sapphireBonus.def;
  }
  if(p.buffs?.rally?.until>now)stats.power+=p.buffs.rally.amount;
  if(p.buffs?.ward?.until>now)defense+=p.buffs.ward.amount;
  if(afflicted(p,'slow',now))stats.cooldown=Math.round(stats.cooldown*1.5);
  const counter=Math.max(1,Math.floor(rules.counter*10/(10+defense)));
  return {...stats,defense,counter};
}
