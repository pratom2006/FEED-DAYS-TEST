import {motion} from './public/wire.js';
const margin=128;
const fields=['self','world','population','bagVersion','progress','partyVitals','compass','hunt','rewards','notice','walking','fx','bossState','herd','target','targetInRange','monster','team','hatch','trade','skills','lineage','drops'];
const once=['bag','shop','market','exchange'];
function overlap(previous,next){
  const last=previous.at(-1);
  if(!last)return 0;
  const index=next.findIndex(x=>x.at===last.at&&x.from.id===last.from.id);
  return index+1;
}
// One acknowledged baseline per session. A lost reply forces a fresh frame.
export function sender(){
  let frame=0,next=0,map,actors,encoded,chat,reactions,companion;
  return (s,ack)=>{
    const base=ack===String(frame)&&map===s.world.map?frame:0;
    if(!base){reactions=new Map();actors=new Map();encoded={};next=0;map=s.world.map;chat=[]}
    const out={frame:++frame,base,set:{},once:{}};
    // Delta by creature rather than resending every recent event. If an
    // acknowledgement is lost the new baseline carries still-visible hits.
    for(const row of s.reactions??[]){
      const [seq,id]=row;
      if(reactions.get(id)===seq)continue;
      reactions.set(id,seq);
      (out.once.reactions??=[]).push(row);
    }
    for(const key of fields){
      const value=JSON.stringify(s[key]);
      if(!base||encoded[key]!==value){out.set[key]=s[key];encoded[key]=value}
    }
    // The description changes on level-up. Reuse it on ordinary casts and
    // send only the countdown fields that changed between casts.
    const skill=s.companion;
    if(!base||skill?.petId!==companion?.petId){
      out.set.companion=skill;
    }else if(skill){
      // Rank, current bonuses and the next milestone all follow this counter.
      if(skill.bond?.points!==companion.bond?.points)(out.set.companion??={}).bond=skill.bond;
      for(const k of ['mode','enabled','wait','guard','guardSeconds','level','xp','goal','description','autoPotion','potionWait','restWait']){
        if(skill[k]!==companion[k])(out.set.companion??={})[k]=skill[k];
      }
    }
    companion=skill;
    for(const key of once)if(s[key]!==undefined)out.once[key]=s[key];
    if(s.social){
      const keep=overlap(chat,s.social.chat);
      chat=s.social.chat;
      out.once.social={...s.social,keep,chat:chat.slice(keep)};
    }
    const me=s.players.find(p=>p.id===s.self);
    const left=Math.max(0,Math.min(s.world.width-960,me.x-480));
    const top=Math.max(0,Math.min(s.world.height-640,me.y-320));
    for(const p of s.players){
      let a=actors.get(p.id);
      if(!a){
        a={i:next++,seen:0,live:false,level:0,pet:null,weapon:'none',motion:0};actors.set(p.id,a);
        (out.add??=[]).push([a.i,p.id,p.name]);
      }
      a.seen=frame;
      if(p.x<left-margin||p.x>left+960+margin||p.y<top-margin||p.y>top+640+margin){
        if(a.live){(out.hide??=[]).push(a.i);a.live=false}
        continue;
      }
      if(!a.live||a.level!==p.level||a.pet!==p.pet||a.weapon!==p.weapon||a.look!==p.look||a.strike!==p.strike||a.shot!==p.shot){
        const meta=[a.i,p.level,p.pet,p.weapon,p.look];
        if(p.shot)meta.push(p.strike??null,p.shot);
        else if(p.strike!==undefined)meta.push(p.strike);
        (out.meta??=[]).push(meta);
        a.level=p.level;a.pet=p.pet;a.weapon=p.weapon;a.look=p.look;a.strike=p.strike;a.shot=p.shot;
      }
      const packed=p.packed??motion(p);
      if(!a.live||a.motion!==packed)(out.move??=[]).push(a.i,packed);
      a.motion=packed;a.live=true;
    }
    if(actors.size>s.players.length)for(const [id,a] of actors)if(a.seen!==frame){
      (out.remove??=[]).push(a.i);actors.delete(id);
    }
    return out;
  };
}
