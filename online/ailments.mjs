import {wildMap} from './meadow.mjs';
// Temporary, server-timed effects on a character in this map. None of these
// timers belongs to the skill book or a character's persistent progression.
import {ailmentLabels} from './public/stats.js';
export {ailmentLabels};
const duration={poison:6000,slow:4000,stun:2000,silence:4000,root:4000};
const pulse=2000;
const bossOrder=['slow','silence','root','stun'];

export function afflicted(p,key,now){
  return p.ailments?.[key]?.until>now;
}

export function immobilized(p,now){
  return afflicted(p,'root',now)||afflicted(p,'stun',now);
}

export function inflict(p,key,now){
  if(typeof key!=='string'||!Object.hasOwn(duration,key)||p.info.hp<=0||p.map==='town')return false;
  // Keep the final poison tick until the world clock has processed it.
  if(afflicted(p,key,now)||key==='poison'&&p.ailments?.poison)return false;
  const effect={until:now+duration[key]};
  if(key==='poison')effect.next=now+pulse;
  (p.ailments??={})[key]=effect;
  if(key==='root'||key==='stun'){
    p.route=null;
    p.vx=p.vy=0;
  }
  return true;
}

// Count strikes that actually reached HP. Rotation is per victim and species,
// independent of other players, and does not advance on a failed combat save.
export function meadowAilment(p,m,now){
  if(!wildMap(p.map)||(!m.boss&&m.kind!==2))return;
  const hits=p.statusHits??={aggressive:0,boss:0};
  const n=m.boss?++hits.boss:++hits.aggressive;
  if(n%3!==0)return;
  const key=m.boss?bossOrder[(n/3-1)%bossOrder.length]:p.map==='cove'?'slow':'poison';
  if(inflict(p,key,now))return key;
}

export function activeAilments(p,now){
  if(!p.ailments)return;
  let active;
  for(const key in p.ailments){
    const left=p.ailments[key].until-now;
    if(left>0)(active??={})[key]=Math.ceil(left/1000);
  }
  return active;
}

// A late frame may cover several pulses. Never apply any beyond the third
// deadline, nor spend a pulse twice if the clock reads the same timestamp.
export function tickAilments(p,now,damage){
  const effects=p.ailments;
  if(!effects)return;
  const poison=effects.poison;
  if(poison&&now>=poison.next){
    const count=1+Math.floor((Math.min(now,poison.until)-poison.next)/pulse);
    if(!damage(p,now,3*count))delete effects.poison;
    if(p.ailments!==effects)return; // A lethal tick already sent them to town.
    poison.next+=pulse*count;
  }
  for(const key in effects)if(now>=effects[key].until)delete effects[key];
  if(!Object.keys(effects).length)p.ailments=null;
}
