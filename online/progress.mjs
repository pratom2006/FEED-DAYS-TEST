// Provisional training balance. Only the server changes these values.
export const rules = Object.freeze({xp:25,gold:5,points:10,hit:10,counter:4});
export function fresh(){
  return {level:1,xp:0,gold:0,points:0,hp:100,mp:40,
    stats:{STR:0,VIT:0,AGI:0,DEX:0,INT:0,LUX:0}};
}
export function derived(info,weapon){
  const {STR,VIT,AGI,DEX,INT,LUX}=info.stats;
  return {
    maxHP:100+5*VIT,maxMP:40+3*INT,goal:100+25*(info.level-1),
    power:rules.hit+(weapon==='staff'?INT:STR)+Math.floor(DEX/2),
    cooldown:Math.round(350+250/(1+AGI/25)),
    crit:0.4*LUX/(LUX+30)
  };
}
export function spend(info,key){
  if(typeof key!=='string'||!Object.hasOwn(info.stats,key)||info.points<1)return false;
  info.points--;
  info.stats[key]++;
  if(key==='VIT')info.hp+=5;
  if(key==='INT')info.mp+=3;
  return true;
}
export function reward(info,xp=rules.xp,gold=rules.gold){
  info.xp+=xp;
  info.gold+=gold;
  const {goal,maxHP,maxMP}=derived(info);
  if(info.xp<goal)return false;
  info.xp-=goal;
  info.level++;
  info.points+=rules.points;
  info.hp=maxHP;
  info.mp=maxMP;
  return true;
}
