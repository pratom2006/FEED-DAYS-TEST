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
    Object.assign(state,packet.set);
    if(merged)state.drops=merged;
    if(pet&&!Object.hasOwn(pet,'petId')){
      if(!previous)throw Error('Missing companion baseline');
      state.companion={...previous,...pet};
    }
    const result={...state,...packet.once,players:[...actors.values()],roster:[...roster.values()]};
    if(!result.players.some(p=>p.id===result.self))throw Error('Missing local player');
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
