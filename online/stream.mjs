import {motion,encodeMoves,encodeHerd} from './public/wire.js';
const margin=128;
const fields=['self','world','population','bagVersion','progress','partyVitals','compass','cleanseGaps','healGaps','hunt','rewards','notice','walking','fx','bossState','bossWarning','bossImpact','bossStagger','bossTarget','partyDanger','herd','lives','target','targetInRange','castDistance','monster','team','hatch','trade','skills','lineage'];
const compactFields=fields.filter(key=>key!=='herd');
const once=['bag','shop','market','exchange','areaPreview'];
function overlap(previous,next){
  const last=previous.at(-1);
  if(!last)return 0;
  const index=next.findIndex(x=>x.at===last.at&&x.from.id===last.from.id);
  return index+1;
}
// loot.view builds fresh rows in ground insertion order for each player.
// Use the acknowledged list for removals and the final list for adds/flags.
function dropChanges(before,after){
  if(!before.length||!after.length)return before.length===after.length?undefined:after;
  let cursor=0,index,remove,add,flags;
  for(let i=0;i<after.length;i++){
    const row=after[i];
    if(before[cursor]?.id!==row.id){
      // The typical range update needs no ID map. Build one only for gaps.
      if(cursor<before.length&&!index){
        index=new Map();
        for(let j=0;j<before.length;j++)index.set(before[j].id,j);
      }
      const pos=index?.get(row.id);
      if(pos===undefined){(add??=[]).push([i,row]);continue}
      if(pos<cursor)return after;
      while(cursor<pos)(remove??=[]).push(cursor++);
    }
    const old=before[cursor++];
    if(old.x!==row.x||old.y!==row.y||old.name!==row.name||old.icon!==row.icon){
      (remove??=[]).push(cursor-1);
      (add??=[]).push([i,row]);
    }else if(old.locked!==row.locked||old.near!==row.near){
      (flags??=[]).push(i,(row.locked?1:0)|(row.near?2:0));
    }
  }
  while(cursor<before.length)(remove??=[]).push(cursor++);
  if(!remove&&!add&&!flags)return;
  if(add?.length===after.length)return after;
  const patch={...(remove&&{remove}),...(add&&{add}),...(flags&&{flags})};
  // A mass expiry or a large camera jump may leave just a few survivors.
  // Compare byte lengths only in that case, off the usual movement path.
  const added=add?.length??0;
  if((remove?.length??0)+added>8*(after.length-added)){
    const utf8=new TextEncoder();
    if(utf8.encode(JSON.stringify(patch)).length>=utf8.encode(JSON.stringify(after)).length)return after;
  }
  return patch;
}
// Copy only row values into a private reusable list. The previous scene
// can then be reclaimed without waiting for the next acknowledgement.
function cacheHerd(cache,rows){
  if(!rows)return;
  cache??=[];
  for(let i=0;i<rows.length;i++){
    const dest=cache[i],src=rows[i];
    if(!Array.isArray(src))cache[i]=src;
    else if(!Array.isArray(dest)||dest.length!==src.length)cache[i]=src.slice();
    else for(let j=0;j<src.length;j++)dest[j]=src[j];
  }
  cache.length=rows.length;
  return cache;
}
// One acknowledged baseline per session. A lost reply forces a fresh frame.
export function sender(){
  let frame=0,next=0,map,actors,encoded,chat,reactions,strikes,companion,priorDrops,delta,compact,priorHerd,herdMode,lastAttack;
  return (s,ack,dropDelta=false,motionDelta=false,herdDelta=false)=>{
    const sameFormat=dropDelta===delta&&motionDelta===compact&&herdDelta===herdMode;
    const base=sameFormat&&ack===String(frame)&&map===s.world.map?frame:0;
    herdMode=herdDelta;
    compact=motionDelta;
    if(!base){reactions=new Map();strikes=new Map();actors=new Map();encoded={};next=0;map=s.world.map;chat=[]}
    const out={frame:++frame,base,set:{},once:{}};
    // Re-send the remaining time on a new baseline, including after a lost reply.
    if(s.attackCycle&&(!base||lastAttack!==s.attackCycle[0]))out.once.attackCycle=s.attackCycle;
    lastAttack=s.attackCycle?.[0];
    // Delta by creature rather than resending every recent event. If an
    // acknowledgement is lost the new baseline carries still-visible hits.
    for(const row of s.reactions??[]){
      const [seq,id]=row;
      if(reactions.get(id)===seq)continue;
      reactions.set(id,seq);
      (out.once.reactions??=[]).push(row);
    }
    // The victim's counter can precede a newer public counter on the same
    // monster. Comparing only for equality would replay both on every sync.
    if(s.strikes)for(const row of s.strikes){
      const [seq,id]=row;
      if(seq<=(strikes.get(id)??0))continue;
      strikes.set(id,seq);
      (out.once.strikes??=[]).push(row);
    }
    for(const key of herdDelta?compactFields:fields){
      const value=JSON.stringify(s[key]);
      if(!base||encoded[key]!==value){
        // JSON drops undefined. A disappearing cue needs one explicit clear.
        const clear=base&&value===undefined&&(key==='bossWarning'||key==='bossImpact'||key==='bossStagger'||key==='bossTarget'||key==='partyDanger'||key==='castDistance'||key==='cleanseGaps'||key==='healGaps');
        out.set[key]=clear?null:s[key];encoded[key]=value;
      }
    }
    if(herdDelta&&s.herd){
      const herd=base&&priorHerd?encodeHerd(priorHerd,s.herd):s.herd;
      if(herd!==undefined)out.set.herd=herd;
    }
    priorHerd=herdDelta?cacheHerd(priorHerd,s.herd):undefined;
    delta=dropDelta;
    if(dropDelta){
      const drops=s.drops??[];
      const changes=base?dropChanges(priorDrops,drops):drops;
      if(changes!==undefined)out.set.drops=changes;
      priorDrops=drops;
    }else{
      priorDrops=null;
      const value=JSON.stringify(s.drops);
      if(!base||encoded.drops!==value)out.set.drops=s.drops;
      encoded.drops=value;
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
    const origins=compact?[]:null;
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
      if(!a.live||a.motion!==packed){
        (out.move??=[]).push(a.i,packed);
        origins?.push(a.live?a.motion:undefined);
      }
      a.motion=packed;a.live=true;
    }
    // Both indices are local to this reply's strike list and live roster.
    // An acknowledged strike must never get a late target on reappearance.
    if(out.once.strikes&&s.guardTargets)for(const [seq,id,mask] of s.guardTargets){
      const a=actors.get(id);
      if(id===s.self||!a?.live||a.seen!==frame)continue;
      const i=out.once.strikes.findIndex(row=>row.length===5&&row[0]===seq);
      if(i!==-1)(out.once.guardTargets??=[]).push([i,a.i,mask]);
    }
    if(s.spellCasts)for(const row of s.spellCasts){
      const [seq,id]=row,a=actors.get(id);
      if(id===s.self||!a?.live||a.seen!==frame||seq<=(a.spellSeq??0))continue;
      a.spellSeq=seq;
      (out.once.spellCasts??=[]).push([seq,a.i,...row.slice(2)]);
    }
    if(s.buddyStrikes)for(const row of s.buddyStrikes){
      const a=actors.get(row[0]);
      if(!a?.live||a.seen!==frame||!a.pet||row[1]<=(a.buddySeq??0))continue;
      a.buddySeq=row[1];
      (out.once.buddyStrikes??=[]).push([a.i,...row.slice(1)]);
    }
    if(s.buddyStops)for(const [id,seq] of s.buddyStops){
      const a=actors.get(id);
      if(!a?.live||a.seen!==frame||a.buddySeq!==seq)continue;
      a.buddySeq=undefined;
      (out.once.buddyStops??=[]).push(a.i);
    }
    if(actors.size>s.players.length)for(const [id,a] of actors)if(a.seen!==frame){
      (out.remove??=[]).push(a.i);actors.delete(id);
    }
    if(compact&&out.move)out.move=encodeMoves(out.move,origins);
    return out;
  };
}
