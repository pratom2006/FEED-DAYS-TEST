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
export function receiver(){
  let ack=0,roster,actors,state,chat;
  function reset(){
    ack=0;roster=new Map();actors=new Map();state={};chat=[];
  }
  reset();
  function decode(packet){
    if(!packet.frame)return packet;
    if(packet.frame<=ack)throw Error('Stale state revision');
    if(packet.base===0)reset();
    if(packet.base!==ack)throw Error('Unexpected state revision');
    for(const i of packet.remove??[]){roster.delete(i);actors.delete(i)}
    for(const [i,id,name] of packet.add??[])roster.set(i,{id,name});
    for(const i of packet.hide??[])actors.delete(i);
    for(const [i,level,pet,weapon,look,strike,shot] of packet.meta??[]){
      if(!roster.has(i))throw Error('Unknown actor');
      const actor={...actors.get(i),...roster.get(i),level,pet,weapon,...(look==null?{}:{look})};
      if(strike==null)delete actor.strike;else actor.strike=strike;
      if(shot)actor.shot=shot;else delete actor.shot;
      actors.set(i,actor);
    }
    const moves=packet.move??[];
    for(let k=0;k<moves.length;k+=2){
      const i=moves[k],actor=actors.get(i);
      if(!actor)throw Error('Missing actor');
      actors.set(i,{...actor,...position(moves[k+1])});
    }
    const pet=packet.set.companion,previous=state.companion;
    Object.assign(state,packet.set);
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
    ack=packet.frame;
    return result;
  }
  return {get ack(){return ack},reset,read(packet){
    try{return decode(packet)}catch(error){reset();throw error}
  }};
}
