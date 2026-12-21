// One isolated scenario for the normal and throttled browser checks.
// Inject dependencies from the checkout under test, including its wire format.
import assert from 'node:assert/strict';
import {setTimeout as sleep} from 'node:timers/promises';

// The last two allies will still be below 15% after Bloom. Their HP ratios
// are different from the order of their absolute HP totals.
const squad=[
 ['ฟ้า',735,430,100,0],['นัท',872,365,205,30],['ดาว',830,320,211,30],
 ['ใบชา',640,270,10,20],['เมฆ',565,430,21,45]
];
const skills=['mend','bloom','rally','ward','flow','renew','spring','shield'];

export function partyBenchmark({study,CONFIG,receiver,api}){
 function prepare(world,db){
  const members=squad.map(([name,x,y,hp,VIT],slot)=>{
    assert(db.create('localparty',{slot,name,gender:'หญิง'}));
    const hero=db.load('localparty',slot);
    hero.info.level=6;hero.info.hp=hp;hero.info.stats.VIT=VIT;
    if(slot===1||slot===2)hero.info.stats.STR=4;
    for(const key of skills)hero.info=study(hero.info,key).info;
    db.save(hero);
    return {...world.join(name,hero,'meadow'),name,seq:0,x,y};
  });
  const [lead,...others]=members;
  // Pre-walk the party synchronously. Only setup advances the clock by hand.
  const steps=110;
  let now=Date.now()-steps*CONFIG.tickMs-others.length*900;
  const send=(p,cmd)=>world.input(p.token,{...cmd,seq:++p.seq},now);
  const state=p=>world.state(p.token,now);
  for(const p of others){
    now+=900;
    send(lead,{social:{type:'meetInvite',group:state(lead).social.party?.id??null,peer:p.id}});
    send(p,{social:{type:'join',key:state(p).social.invite.key}});
  }
  for(let n=0;n<steps;n++){
    if(n%5===0)for(const p of members)send(p,{destination:{map:'meadow',x:p.x,y:p.y,id:1}});
    world.tick(now+=CONFIG.tickMs);
  }
  const start=state(lead),group=start.social.party.id;
  assert.equal(start.partyVitals.length,5);
  assert.equal(start.bossState[2],600);
  const boss=start.herd.find(row=>row[1]===3)[0];
  for(const p of members){
    const q=start.players.find(a=>a.id===p.id);
    assert(Math.hypot(q.x-p.x,q.y-p.y)<5,p.name);
  }
  send(lead,{target:boss});
  send(lead,{hunt:{type:'mark',group,target:boss}});
  return {lead,others,group,boss};
 }

 // Two allies attack. The others can be asked to heal or cast a ward.
 async function peer(port,p,index,boss){
  const stream=receiver();
  let bag=-1,social=-1,market=-1,count=0;
  await sleep(index*25);
  while(!p.stop){
    const at=performance.now(),cmd={token:p.token,seq:++p.seq};
    if(index<2)Object.assign(cmd,{target:boss,attack:true});
    if(p.skill){cmd.skill=p.skill;p.skill=null}
    const path='sync?frame='+stream.ack+'&bag='+bag+'&market='+market+'&social='+social+
      '&dropDelta=1&motionDelta=1&herdDelta=1';
    const {data}=await api(port,path,p.token,cmd);
    const s=stream.read(data);
    assert.equal(s.partyVitals.length,5);
    bag=s.bagVersion;social=s.social?.rev??social;market=s.market?.revision??market;
    count++;
    await sleep(Math.max(0,100-(performance.now()-at)));
  }
  return count;
 }

 return {prepare,peer,skills};
}
