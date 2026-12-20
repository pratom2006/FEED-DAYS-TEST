// Signals are for review only. The ordinary client can hold attack through a
// cooldown and combine keyboard and joystick, so neither alone is an alert.
const serverFields=['gold','xp','level','bond','bag','slots','equipped','items','item','team','progress','stats','weapon','hp','mp'];
const invalidAxis=v=>v!==undefined&&(!Number.isFinite(v)||Math.abs(v)>2);
export function inspect(p,cmd,now,flag){
 const g=p.guard??={start:now,hits:0,alerts:new Map()};
 function warn(reason){
   if(now<(g.alerts.get(reason)??-Infinity))return;
   g.alerts.set(reason,now+60000);
   try{flag?.(p.id,reason,now)}
   catch{console.error('Unable to record guard alert')}
 }
 if(invalidAxis(cmd.x)||invalidAxis(cmd.y)||Object.hasOwn(cmd,'speed')||
    Object.hasOwn(cmd,'position')||Object.hasOwn(cmd,'vx')||Object.hasOwn(cmd,'vy'))warn('movement');
 if(now-g.start>=1000){g.hits=0;g.start=now}
 if(cmd.attack===true&&++g.hits>20)warn('attack_rate');
 if(Object.hasOwn(cmd,'damage')||Object.hasOwn(cmd,'attackAt')||Object.hasOwn(cmd,'cooldown'))warn('combat_override');
 if(serverFields.some(key=>Object.hasOwn(cmd,key)))warn('state_override');
 const inv=cmd.inventory;
 if(inv&&(serverFields.some(key=>Object.hasOwn(inv,key))||Object.hasOwn(inv,'chance'))){
   warn('inventory_override');
   return false;
 }
 return true;
}
