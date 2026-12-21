import {supportKeys} from './wire.js?v=4.79.0';
import {paintSupport} from './support-art.js?v=4.79.0';

// Support codes share an optional column with weapon and attack codes.
// Never infer a recipient from proximity, even if two heroes overlap.
const kinds=['heal','heal','heal','heal','mana','heal','mana','rally','ward','shield','cleanse'];
export function supportMotion(){
 const active=new Map();
 function receive(kind,code,recipient){
  if(!Number.isInteger(code)||kind!==kinds[code]||!supportKeys[code]||recipient==null)return;
  return {key:supportKeys[code],recipient};
 }
 function frame(floating,now,self,mode){
  active.clear();
  for(const f of floating){
   const a=f.support;
   if(!a||a.gone)continue;
   f.start??=now;
   a.visible=false;
   a.age=now-f.start;
   // All actual credits retain a number, but draw only the newest
   // emblem for a player receiving several buffs in one update.
   a.show=a.age<680&&mode!=='off'&&(mode!=='light'||a.recipient===self);
   a.earlier=active.get(a.recipient);
   active.set(a.recipient,a);
  }
 }
 function paint(g,p,x,y,mode,layer){
  const a=active.get(p.id);
  if(!a)return;
  // Attach after the horse has positioned its rider. Share one lookup
  // per player even when several support amounts arrive together.
  if(layer==='aura')for(let row=a;row;row=row.earlier){
   row.x=x;row.y=y;row.visible=true;
  }
  if(!a.show)return;
  const detail=mode==='light'||mode==='auto'&&active.size>3?1:2;
  paintSupport(g,a.key,x,y,a.age,detail,layer);
 }
 return {receive,frame,paint,clear:()=>active.clear()};
}
