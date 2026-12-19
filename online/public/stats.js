// Provisional training balance. Only the server changes these values.
export const rules = Object.freeze({xp:25,gold:5,points:10,hit:10,counter:4});
export const threshold=level=>100+25*(level-1);
export const attackRange=weapon=>weapon==='spear'?135:95;
export function derived(info,weapon){
  const {STR,VIT,AGI,DEX,INT,LUX}=info.stats;
  const normalScale=weapon==='dagger'?.8:weapon==='dual'?.9:weapon==='greatsword'?1.4:weapon==='spear'?1.1:1;
  return {
    normalScale,attackRange:attackRange(weapon),
    maxHP:100+5*VIT,maxMP:40+3*INT,goal:threshold(info.level),
    power:rules.hit+(weapon==='staff'?INT:STR)+Math.floor(DEX/2),
    cooldown:Math.round((350+250/(1+AGI/25))*normalScale),
    crit:0.4*LUX/(LUX+30)
  };
}
