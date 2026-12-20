// Stable offensive skill codes. Append new attacks without reordering old ones.
export const spellKeys=Object.freeze(['spark','rush','wave','frost','ray','quake','star','lunar']);

// Private support effects use the same optional code column as attacks.
// A ninth column identifies an ally only in the caster's own copy.
export const supportKeys=Object.freeze(['leaf','dew','mend','bloom','flow','renew','spring','rally','ward','shield','cleanse']);

// Shared by the browser and the local load generator. Coordinates use eighths
// of a world unit. 16 bits per axis and five flags fit exactly in a JS number.
const directions=Array.from({length:8},(_,i)=>[Math.cos(i*Math.PI/4),Math.sin(i*Math.PI/4)]
  .map(n=>Math.round(n*1000)/1000||0));
const facing=new Map(directions.map(([x,y],i)=>[x*10000+y,i]));
export function motion(p){
  const x=Math.round(p.x*8),y=Math.round(p.y*8);
  const dir=facing.get(p.dx*10000+p.dy);
  if(x<0||x>=65536||y<0||y>=65536||dir===undefined)
    return [p.x,p.y,p.dx,p.dy,p.moving,p.attacking];
  return (x*65536+y)*32+dir+(p.moving?8:0)+(p.attacking?16:0);
}
function position(n){
  if(Array.isArray(n)){
    const [x,y,dx,dy,moving,attacking]=n;
    return {x,y,dx,dy,moving,attacking};
  }
  const [dx,dy]=directions[n%8];
  return {x:Math.floor(n/2097152)/8,y:Math.floor(n/32)%65536/8,dx,dy,
    moving:!!(n&8),attacking:!!(n&16)};
}

// Each character carries six bits and needs no escaping in JSON. First two
// characters count the changed actors, then records follow in world order.
// Record header: two bits for format, four for the count of skipped slots.
// Gap 15 escapes to a three-character absolute roster index.
const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const axis=65536,stride=axis*32,limit=axis*stride;
function digits(value,width){
  let result='';
  for(let i=0;i<width;i++){
    result=alphabet[value%64]+result;
    value=Math.floor(value/64);
  }
  return result;
}
// Subtract already quantized endpoints, never a rounded floating-point step.
// A frame with a non-grid pose uses the 4.18 array as-is.
export function encodeMoves(moves,origins){
  const count=moves.length/2;
  if(count>=4096)return moves;
  let text=digits(count,2),previous=-1;
  for(let k=0;k<count;k++){
    const index=moves[k*2],n=moves[k*2+1],base=origins[k];
    if(!Number.isSafeInteger(n)||n<0||n>=limit||index>=262144)return moves;
    const gap=index-previous-1;
    previous=index;
    // Formats 0 and 1 retain facing and action flags. Format 2 includes
    // all five flags, and 3 is an absolute 37-bit position and pose.
    let mode=3,value=n;
    if(typeof base==='number'){
      const x=Math.floor(n/stride)-Math.floor(base/stride);
      const y=Math.floor(n/32)%axis-Math.floor(base/32)%axis;
      if(x>=-256&&x<256&&y>=-256&&y<256){
        const same=n%32===base%32;
        mode=!same?2:x>=-32&&x<32&&y>=-32&&y<32?0:1;
        value=mode===0?(x+32)*64+y+32:(x+256)*512+y+256;
        if(!same)value=value*32+n%32;
      }
    }
    // An older player may enter this map later and have a higher local
    // index than their neighbours. Escape backwards jumps as well.
    const absolute=gap<0||gap>=15;
    text+=alphabet[mode*16+(absolute?15:gap)];
    if(absolute)text+=digits(index,3);
    text+=digits(value,mode===3?7:mode+2);
  }
  return text;
}
function decodeMoves(text,origins){
  let offset=0,index=-1,unordered=false;
  function read(width){
    if(offset+width>text.length)throw Error('Truncated movement');
    let n=0;
    for(let i=0;i<width;i++){
      const digit=alphabet.indexOf(text[offset++]);
      if(digit<0)throw Error('Invalid movement character');
      n=n*64+digit;
    }
    return n;
  }
  const count=read(2),moves=[];
  if(!count||text.length<2+count*3)throw Error('Invalid movement count');
  for(let k=0;k<count;k++){
    const header=read(1),mode=header>>4,gap=header&15;
    const slot=gap===15?read(3):index+gap+1;
    if(slot>=262144)throw Error('Invalid movement slot');
    if(slot<=index)unordered=true;
    index=slot;
    let n=read(mode===3?7:mode+2);
    if(mode!==3){
      const base=origins.get(index);
      if(base===undefined)throw Error('Missing movement baseline');
      const flags=mode===2?n%32:base%32;
      if(mode===2)n=Math.floor(n/32);
      const range=mode===0?64:512;
      if(n>=range*range)throw Error('Invalid movement step');
      const x=Math.floor(base/stride)+Math.floor(n/range)-range/2;
      const y=Math.floor(base/32)%axis+n%range-range/2;
      if(x<0||x>=axis||y<0||y>=axis)throw Error('Movement outside grid');
      n=x*stride+y*32+flags;
    }
    if(n>=limit)throw Error('Invalid absolute position');
    moves.push(index,n);
  }
  if(offset!==text.length)throw Error('Trailing movement data');
  if(unordered){
    const seen=new Set();
    for(let k=0;k<moves.length;k+=2){
      if(seen.has(moves[k]))throw Error('Duplicate movement slot');
      seen.add(moves[k]);
    }
  }
  return moves;
}

// Build a new list without mutating either the previous scene or the packet.
// Indices are strictly increasing within each operation. Never allocate from
// an incoming index, and let read() request a new baseline on any mismatch.
function applyDrops(before,patch){
  if(!Array.isArray(before)||!patch||typeof patch!=='object')throw Error('Missing drop baseline');
  const {remove=[],add=[],flags=[]}=patch;
  if(!Array.isArray(remove)||!Array.isArray(add)||!Array.isArray(flags)||flags.length%2||
    !(remove.length||add.length||flags.length))throw Error('Invalid drop patch');
  let old=0,r=0,a=0;
  const next=[];
  while(old<before.length||a<add.length){
    if(r<remove.length&&remove[r]===old&&old<before.length){
      old++;r++;continue;
    }
    const entry=add[a];
    if(Array.isArray(entry)&&entry.length===2&&entry[0]===next.length){
      const row=entry[1];
      if(typeof row?.id!=='string'||!row.id||typeof row.near!=='boolean'||typeof row.locked!=='boolean'||
        !Number.isFinite(row.x)||!Number.isFinite(row.y))throw Error('Invalid drop');
      next.push(row);a++;
    }else if(old<before.length)next.push(before[old++]);
    else throw Error('Invalid drop addition');
  }
  if(r!==remove.length)throw Error('Invalid drop removal');
  if(add.length){
    const ids=new Set();
    for(const row of next){
      if(ids.has(row.id))throw Error('Duplicate drop');
      ids.add(row.id);
    }
  }
  for(let k=0;k<flags.length;k+=2){
    const i=flags[k],mask=flags[k+1];
    if(!Number.isInteger(i)||i<0||i>=next.length||(k&&i<=flags[k-2])||
      !Number.isInteger(mask)||mask<0||mask>3)throw Error('Invalid drop flags');
    next[i]={...next[i],locked:!!(mask&1),near:!!(mask&2)};
  }
  return next;
}
// The meadow emits fresh rows [id, species, x, y, hp, alert] in ID order.
// Larger maps or future row formats can always use the ordinary JSON list.
function compactHerd(rows){
  if(!Array.isArray(rows))return false;
  let last=0;
  for(const row of rows){
    if(!Array.isArray(row)||row.length!==6||!Number.isInteger(row[0])||row[0]<=last||row[0]>63||
       !Number.isInteger(row[1])||row[1]<0||row[1]>31||typeof row[5]!=='boolean')return false;
    for(let i=2;i<=4;i++)if(!Number.isInteger(row[i])||row[i]<0||row[i]>=4096)return false;
    if(!row[4])return false;
    last=row[0];
  }
  return true;
}

// One digit counts edits. Each edit begins with an ID and a tag. Tags 0..48
// contain a whole patrol step, 49 leaves view, 50 enters view. Tags 51..62
// combine position format (none, signed step, absolute), HP and alert toggle.
export function encodeHerd(before,after){
  if(!before.length||!after.length)return before.length===after.length?undefined:after;
  if(!compactHerd(before)||!compactHerd(after))
    return JSON.stringify(before)===JSON.stringify(after)?undefined:after;
  let i=0,j=0,count=0,text='';
  while(i<before.length||j<after.length){
    const a=before[i],b=after[j];
    if(!b||a&&a[0]<b[0]){
      text+=alphabet[a[0]]+alphabet[49];
      i++;
    }else if(!a||b[0]<a[0]){
      text+=alphabet[b[0]]+alphabet[50]+alphabet[b[1]*2+Number(b[5])]+
        digits(b[2],2)+digits(b[3],2)+digits(b[4],2);
      j++;
    }else{
      i++;j++;
      if(a[1]!==b[1])return after;
      const dx=b[2]-a[2],dy=b[3]-a[3],hp=a[4]!==b[4],alert=a[5]!==b[5];
      if(!dx&&!dy&&!hp&&!alert)continue;
      text+=alphabet[b[0]];
      if(!hp&&!alert&&Math.abs(dx)<=3&&Math.abs(dy)<=3){
        text+=alphabet[(dx+3)*7+dy+3];
      }else{
        const pos=!dx&&!dy?0:dx>=-32&&dx<32&&dy>=-32&&dy<32?1:2;
        text+=alphabet[51+pos*4+(hp?2:0)+(alert?1:0)];
        if(pos===1)text+=alphabet[dx+32]+alphabet[dy+32];
        if(pos===2)text+=digits(b[2],2)+digits(b[3],2);
        if(hp)text+=digits(b[4],2);
      }
    }
    count++;
  }
  if(!count)return;
  // Account for the count and both JSON quotes. Compare exact sizes only
  // when many monsters disappear at once (a full row takes at least 16 bytes).
  if(text.length+3>=16*after.length&&text.length+3>=JSON.stringify(after).length)return after;
  return alphabet[count]+text;
}

function applyHerd(before,text){
  if(!compactHerd(before))throw Error('Missing herd baseline');
  let offset=0;
  function read(){
    if(offset>=text.length)throw Error('Truncated herd');
    const value=alphabet.indexOf(text[offset++]);
    if(value<0)throw Error('Invalid herd character');
    return value;
  }
  const pair=()=>read()*64+read();
  const count=read(),next=[];
  if(!count||text.length<1+count*2)throw Error('Invalid herd count');
  let i=0,last=0;
  for(let k=0;k<count;k++){
    const id=read(),tag=read();
    if(id<=last)throw Error('Unordered herd edit');
    last=id;
    while(i<before.length&&before[i][0]<id)next.push(before[i++]);
    const exists=before[i]?.[0]===id;
    if(tag===50){
      if(exists)throw Error('Duplicate monster');
      const meta=read();
      next.push([id,meta>>1,pair(),pair(),pair(),!!(meta&1)]);
      continue;
    }
    if(!exists)throw Error('Unknown monster');
    const row=before[i++];
    if(tag===49)continue;
    const updated=row.slice();
    if(tag<49){
      if(tag===24)throw Error('Empty herd step');
      updated[2]+=Math.floor(tag/7)-3;
      updated[3]+=tag%7-3;
    }else{
      if(tag===51||tag===63)throw Error('Invalid herd tag');
      const flags=tag-51,pos=flags>>2;
      if(pos===1){updated[2]+=read()-32;updated[3]+=read()-32}
      if(pos===2){updated[2]=pair();updated[3]=pair()}
      if(flags&2)updated[4]=pair();
      if(flags&1)updated[5]=!updated[5];
    }
    next.push(updated);
  }
  while(i<before.length)next.push(before[i++]);
  if(offset!==text.length||!compactHerd(next))throw Error('Invalid herd result');
  return next;
}

export function receiver(onMoves){
  let ack=0,roster,actors,state,chat,origins;
  function reset(){
    ack=0;roster=new Map();actors=new Map();state={};chat=[];origins=new Map();
  }
  reset();
  function decode(packet){
    if(!packet.frame)return packet;
    if(packet.frame<=ack)throw Error('Stale state revision');
    if(packet.base===0)reset();
    if(packet.base!==ack)throw Error('Unexpected state revision');
    for(const i of packet.remove??[]){roster.delete(i);actors.delete(i);origins.delete(i)}
    for(const [i,id,name] of packet.add??[])roster.set(i,{id,name});
    for(const i of packet.hide??[]){actors.delete(i);origins.delete(i)}
    for(const [i,level,pet,weapon,look,strike,shot] of packet.meta??[]){
      if(!roster.has(i))throw Error('Unknown actor');
      const actor={...actors.get(i),...roster.get(i),level,pet,weapon,...(look==null?{}:{look})};
      if(strike==null)delete actor.strike;else actor.strike=strike;
      if(shot)actor.shot=shot;else delete actor.shot;
      actors.set(i,actor);
    }
    const moves=typeof packet.move==='string'?decodeMoves(packet.move,origins):packet.move??[];
    if(!Array.isArray(moves)||moves.length%2)throw Error('Invalid movement list');
    for(let k=0;k<moves.length;k+=2){
      const i=moves[k],actor=actors.get(i);
      if(!actor)throw Error('Missing actor');
      const packed=moves[k+1];
      if(Array.isArray(packed))origins.delete(i);
      else{
        if(!Number.isSafeInteger(packed)||packed<0||packed>=limit)throw Error('Invalid movement');
        origins.set(i,packed);
      }
      actors.set(i,{...actor,...position(packed)});
    }
    const pet=packet.set.companion,previous=state.companion;
    const drops=packet.set.drops;
    const merged=drops!==undefined&&!Array.isArray(drops)?applyDrops(state.drops,drops):undefined;
    const herd=packet.set.herd;
    const monsters=typeof herd==='string'?applyHerd(state.herd,herd):herd;
    if(monsters!==undefined&&!Array.isArray(monsters))throw Error('Invalid herd');
    Object.assign(state,packet.set);
    if(monsters!==undefined)state.herd=monsters;
    if(merged)state.drops=merged;
    if(pet&&!Object.hasOwn(pet,'petId')){
      if(!previous)throw Error('Missing companion baseline');
      state.companion={...previous,...pet};
    }
    const result={...state,...packet.once,players:[...actors.values()],roster:[...roster.values()]};
    if(!result.players.some(p=>p.id===result.self))throw Error('Missing local player');
    if(result.guardTargets!==undefined){
      const strikes=packet.once?.strikes,seen=new Set();
      if(Object.hasOwn(state,'guardTargets')||!Array.isArray(strikes)||!Array.isArray(result.guardTargets)||
         result.guardTargets.length>strikes.length)throw Error('Invalid guard targets');
      result.guardTargets=result.guardTargets.map(row=>{
        if(!Array.isArray(row)||row.length!==3)throw Error('Invalid guard target');
        const [i,j,mask]=row,actor=actors.get(j),strike=strikes[i];
        if(!Number.isSafeInteger(i)||i<0||!Number.isSafeInteger(j)||j<0||!actor||actor.id===result.self||
           !Array.isArray(strike)||strike.length!==5||!Number.isSafeInteger(strike[0])||strike[0]<=0||
           seen.has(strike[0])||!Number.isInteger(mask)||mask<1||mask>7)throw Error('Invalid guard target');
        seen.add(strike[0]);
        return [strike[0],actor.id,mask];
      });
    }
    if(result.spellCasts!==undefined){
      const seen=new Set(),{width,height}=result.world;
      if(Object.hasOwn(state,'spellCasts')||!Array.isArray(result.spellCasts)||
         result.spellCasts.length>=actors.size)throw Error('Invalid spell casts');
      result.spellCasts=result.spellCasts.map(row=>{
        if(!Array.isArray(row)||row.length!==8||!row.every(Number.isSafeInteger))throw Error('Invalid spell cast');
        const [seq,i,code,sx,sy,x,y,radius]=row,actor=actors.get(i);
        if(seq<=0||i<0||!actor||actor.id===result.self||seen.has(i)||code<0||code>=spellKeys.length||
           sx<0||sx>width||sy<0||sy>height||x<0||x>width||y<0||y>height||
           radius<0||radius>Math.max(width,height))throw Error('Invalid spell cast');
        seen.add(i);
        return [seq,actor.id,code,sx,sy,x,y,radius];
      });
    }
    if(result.buddyStrikes)result.buddyStrikes=result.buddyStrikes.map(row=>{
      const actor=actors.get(row[0]);
      if(!actor?.pet||!Array.isArray(row)||(row.length!==4&&(row.length!==6||actor.id!==result.self)))
        throw Error('Invalid companion strike');
      return [actor.id,...row.slice(1)];
    });
    if(result.buddyStops)result.buddyStops=result.buddyStops.map(i=>{
      const actor=actors.get(i);
      if(!actor?.pet||actor.id===result.self)throw Error('Invalid companion stop');
      return actor.id;
    });
    if(result.social){
      const {keep=0,chat:incoming,...rest}=result.social;
      if(keep>chat.length)throw Error('Missing chat history');
      chat=keep?chat.slice(-keep).concat(incoming):incoming;
      result.social={...rest,chat};
    }
    if(packet.move!==undefined)onMoves?.(moves);
    ack=packet.frame;
    return result;
  }
  return {get ack(){return ack},reset,read(packet){
    try{return decode(packet)}catch(error){reset();throw error}
  }};
}
