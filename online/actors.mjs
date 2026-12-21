import {appearance} from './public/hero.js';
import {motion} from './public/wire.js';

// Match the social presence window. A sleeping client can resume its longer
// session without appearing on other players' screens while it is away.
const presenceWindow=15000;

// Private to one world. Only the synchronous encoder borrows this array.
// Legacy responses receive independent copies without internal fields.
export function actorViews(players){
  const cache=new WeakMap(), visible=[];
  return function views(map,now,delta,population){
    const list=delta?visible:[];
    let count=0;
    for(const q of players.values()){
      if(now-q.lastSeen>presenceWindow)continue;
      // Count active heroes in the existing pass, without disclosing who is
      // in a different map or including any coordinates in the counts.
      if(population)population[q.map]=(population[q.map]??0)+1;
      if(q.map!==map)continue;
      const moving=!!(q.vx||q.vy),attacking=now<q.swingUntil;
      const pet=q.active?.name??null,weapon=q.bag.equipped?.weapon?.weapon??'none';
      const strike=weapon==='dual'?(q.strike??0):undefined;
      // Only the immutable presentation tuple goes on the wire. No damage or private gear.
      const shot=q.pendingShot?.view;
      const {dx,dy}=attacking&&weapon===q.attackAim?.weapon&&q.attackAim.until>now?q.attackAim:q;
      const look=appearance(q.gender,q.bag.equipped);
      if(!delta){
        list.push({id:q.id,name:q.name,level:q.info.level,pet,weapon,look,strike,shot,
          x:q.x,y:q.y,dx,dy,moving,attacking});
        continue;
      }
      let a=cache.get(q);
      if(!a){
        a={id:q.id,name:q.name,level:0,pet:null,weapon:'none',
           x:NaN,y:0,dx:0,dy:0,moving:false,attacking:false,packed:0};
        cache.set(q,a);
      }
      a.level=q.info.level;a.pet=pet;a.weapon=weapon;a.look=look;a.strike=strike;a.shot=shot;
      if(a.x!==q.x||a.y!==q.y||a.dx!==dx||a.dy!==dy||
         a.moving!==moving||a.attacking!==attacking){
        a.x=q.x;a.y=q.y;a.dx=dx;a.dy=dy;
        a.moving=moving;a.attacking=attacking;a.packed=motion(a);
      }
      list[count++]=a;
    }
    if(delta)list.length=count;
    return list;
  };
}
