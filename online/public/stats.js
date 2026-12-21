// Provisional training balance. Only the server changes these values.
export const rules = Object.freeze({xp:25,gold:5,points:10,hit:10,counter:4});
// The compass and team spells share this inclusive radius, in world units.
export const supportRange=250;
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
