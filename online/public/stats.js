// Roaming monsters and team hunts share the same rules on both wild maps.
export const isWildMap=map=>map==='meadow'||map==='cove';
export const isCombatMap=map=>map==='field'||isWildMap(map);
export const placeName=id=>({town:'เมือง',field:'ลานฝึก',meadow:'ทุ่งแสงจันทร์',cove:'อ่าวแก้วคราม'}[id]||'แผนที่');
// Provisional training balance. Only the server changes these values.
export const rules = Object.freeze({xp:25,gold:5,points:10,hit:10,counter:4});
// One additional roll per Sapphire Crab King, shared by the whole party.
export const crabDropChance=.1;
export const crabGear=Object.freeze([
  Object.freeze({slot:'ring',name:'แหวนก้ามไพลิน',icon:'💍',tier:4,atk:5,def:0,crabGear:true}),
  Object.freeze({slot:'armor',name:'เกราะกระดองไพลิน',icon:'🛡️',tier:4,atk:0,def:5,crabGear:true})
]);
// Derive the set from the original 4.95 pieces. Never save the bonus on an item.
export const sapphireBonus=Object.freeze({atk:2,def:2});
export function wearsSapphire(gear,part){
  const it=gear?.[part.slot];
  return it?.crabGear===true&&it.slot===part.slot&&it.name===part.name;
}
export function hasSapphireSet(gear){
  return wearsSapphire(gear,crabGear[0])&&wearsSapphire(gear,crabGear[1]);
}
// The compass and team spells share this inclusive radius, in world units.
export const supportRange=250;
// The roster warning and the optional healing compass share this threshold.
export const lowHP=v=>Number.isSafeInteger(v.hp)&&Number.isSafeInteger(v.maxHP)&&v.hp*3<v.maxHP;
// Compare before rounding the percentage for the healing compass.
export const criticalHP=v=>v.hp>0&&lowHP(v)&&v.hp*100<v.maxHP*15;
// Truncate HP percentages so neither "15%" nor "100%" appears a tick early.
// Keep positive fractions distinct from a knocked-out ally.
export function healPercent(hp,max){
 return String(Math.floor(hp*100/max)||'<1');
}
export const isHPHeal=key=>key==='mend'||key==='bloom'||key==='renew';
export const needsHealGuide=(v,key)=>v.hp>0&&lowHP(v)&&(key!=='renew'||!v.renew);
// Server notices, cleanse previews and condition counters share the same
// names and ordering. Put effects that prevent action or movement first.
export const ailmentLabels=Object.freeze({
  stun:'สตัน',root:'ตรึงร่าง',silence:'ใบ้',slow:'สโลว์',poison:'พิษ'
});
export const ailmentPriority=Object.freeze(Object.keys(ailmentLabels));
export const threshold=level=>100+25*(level-1);
export const attackRange=weapon=>weapon==='bow'?240:weapon==='spear'?135:95;
export function derived(info,weapon){
  const {STR,VIT,AGI,DEX,INT,LUX}=info.stats;
  const normalScale=weapon==='bow'?1.2:weapon==='dagger'?.8:weapon==='dual'?.9:weapon==='greatsword'?1.4:weapon==='spear'?1.1:1;
  const bonus=weapon==='bow'?DEX+Math.floor(STR/2):(weapon==='staff'?INT:STR)+Math.floor(DEX/2);
  return {
    normalScale,attackRange:attackRange(weapon),
    maxHP:100+5*VIT,maxMP:40+3*INT,goal:threshold(info.level),
    power:rules.hit+bonus,
    cooldown:Math.round((350+250/(1+AGI/25))*normalScale),
    crit:0.4*LUX/(LUX+30)
  };
}
