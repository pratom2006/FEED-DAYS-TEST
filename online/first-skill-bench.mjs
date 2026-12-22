// Offline benchmark of the online rules. No network, accounts, save files or
// imports from this module in the game. Times are simulated milliseconds.
import assert from 'node:assert/strict';
import {createWorld,CONFIG} from './server.mjs';

const maxKills=120,deadline=30*60*1000;
export function generator(seed){
  return ()=>{
    let v=seed=(seed+0x6D2B79F5)>>>0;
    v=Math.imul(v^(v>>>15),1|v);
    v^=v+Math.imul(v^(v>>>7),61|v);
    return ((v^(v>>>14))>>>0)/4294967296;
  };
}

export function trial(seed,map='meadow',replay=false,allocate=false,lesson=false){
  assert.ok(['meadow','field'].includes(map));
  assert.ok(!(lesson&&replay),'Use real rewards or the historical proxy, never both');
  const rng=generator(seed);
  // Only replay a baseline miss. Empty-handed normal attacks have zero crit
  // and no companion, party or lineage rolls. The only RNG is regular loot.
  const spark=[0,0.1,0];
  let forced=0,forceNext=false;
  function random(){
    if(!forceNext)return rng();
    assert.ok(forced<spark.length);
    return spark[forced++];
  }
  const w=createWorld(()=>{},random),{token}=w.join('ผู้เล่นใหม่',undefined,'town');
  const start=Date.now();
  let ms=0,seq=0,bag,version,enemy,respawnAt;
  const row={seed,map,allocate,normal:0,boss:0,deaths:0};
  function view(){
    const s=w.state(token,start+ms,version);
    if(s.bag){bag=s.bag;version=String(s.bagVersion)}
    return s;
  }
  function act(cmd,report){
    assert.ok(w.input(token,{seq:++seq,...cmd},start+ms,report));
    return view();
  }
  function wait(duration){
    assert.equal(duration%CONFIG.tickMs,0);
    for(let left=duration;left>0;left-=CONFIG.tickMs){
      ms+=CONFIG.tickMs;
      w.tick(start+ms);
    }
  }
  let s=view();
  assert.equal(s.skills.known.length,0);
  assert.equal(s.progress.level,1);
  assert.equal(s.world.map,'town');
  assert.equal(s.players[0].weapon,'none');
  function enter(){
    wait(2000);
    s=act({travel:map});
    assert.equal(s.world.map,map);
    wait(600);
    s=view();
    enemy=null;
  }
  enter();
  function studyDrop(d){
    const event={normal:row.normal,drop:ms};
    // Only collect scrolls. Approach the actual item if out of reach.
    wait(1000);
    while(!d.near){
      const {x,y}=s.players[0],len=Math.hypot(d.x-x,d.y-y);
      act({x:(d.x-x)/len,y:(d.y-y)/len});
      wait(200);
      s=view();
      d=s.drops.find(v=>v.id===d.id);
      assert.ok(d);
    }
    s=act({inventory:{type:'take',id:d.id}});
    event.pick=ms;
    const from=bag.slots.findIndex(item=>item?.id===d.id);
    assert.ok(from>=0);
    const key=event.key=bag.slots[from].skill;
    assert.ok(key&&key!=='lunar');
    wait(2000);
    s=act({inventory:{type:'use',from,id:d.id,version:s.bagVersion}});
    assert.equal(bag.slots[from],null);
    const card=s.skills.known.find(v=>v.key===key);
    assert.ok(card);
    event.learn=ms;
    event.kind=card.target?'party':card.weapon?'weapon':card.category==='รักษา'?'heal':'attack';
    row.first??=event;
    if(card.target||card.weapon)return;
    row.usable=event;
    if(!s.skills.bar.includes(key)){
      wait(1000);
      s=act({skill:{type:'bind',key,slot:0}});
    }
    assert.ok(s.skills.bar.includes(key));
    wait(800);
    s=view();
  }
  // Use the skill only if its target/HP condition is satisfied. Require
  // the actual cast receipt, effect, MP reconciliation, XP and cooldown.
  function cast(target){
    const {key}=row.usable,slot=s.skills.bar.indexOf(key);
    const before=s.progress;
    const hp=()=>map==='field'?s.monster.hp:(s.herd.find(([id])=>id===target.target)?.[4]??0);
    const enemyHP=hp();
    let receipt=null;
    s=act({...target,skill:{type:'cast',key,slot}},error=>{receipt=error});
    assert.equal(receipt,undefined);
    const card=s.skills.known.find(v=>v.key===key);
    assert.ok(card.wait>0&&card.xp===1);
    assert.ok(row.usable.kind==='heal'?s.progress.hp>before.hp:hp()<enemyHP);
    // A killing cast can level the character and refill MP on the same tick.
    if(s.progress.level>before.level){
      assert.ok(s.progress.gold>before.gold);
      assert.equal(s.progress.mp,s.progress.maxMP);
      row.refill=true;
    }else assert.equal(s.progress.mp,before.mp-card.mp);
    row.cast=ms;
  }
  while(ms<deadline&&(row.normal<maxKills||row.usable)){
    if(s.world.map==='town'){
      row.deaths++;
      enter();
    }
    if(allocate&&s.progress.points&&!row.usable){
      // Sensitivity check: ten STR on the first level-up, then only VIT.
      const {stats,points}=s.progress;
      wait(2400);
      s=act({spend:{base:stats,add:{[stats.STR?'VIT':'STR']:points}}});
      assert.equal(s.progress.points,0);
      wait(400);
      s=view();
    }
    const heal=row.usable?.kind==='heal';
    if(heal&&s.progress.hp<s.progress.maxHP){cast({});break}
    const p=s.players[0],distance=({x,y})=>Math.hypot(p.x-x,p.y-y);
    let m=s.monster;
    if(map==='meadow'){
      const group=s.herd.filter(([id,kind])=>kind===0&&id<=3)
        .map(([id,,x,y,hp])=>({id,x,y,hp}));
      m=group.find(v=>v.id===enemy)??group.sort((a,b)=>distance(a)-distance(b))[0];
      enemy=m?.id;
    }
    if(!m?.hp){
      wait(map==='field'?Math.max(200,(respawnAt??0)-ms):200);
      s=view();
      continue;
    }
    const target=m.id?{target:m.id}:{};
    const dist=distance(m);
    if(dist>38){
      act({x:(m.x-p.x)/dist,y:(m.y-p.y)/dist});
      wait(200);
      s=view();
      continue;
    }
    if(row.usable&&!heal){cast(target);break}
    if(s.attackCycle){
      act({});
      wait(s.attackCycle[2]);
      s=view();
      continue;
    }
    const gold=s.progress.gold;
    forceNext=replay&&row.normal===9&&!m.boss&&!row.usable;
    s=act({...target,attack:true});
    forceNext=false;
    const died=s.world.map===map&&(m.id?!s.herd.some(v=>v[0]===m.id):!s.monster.hp);
    assert.equal(s.progress.gold-gold,died?5:0);
    if(died){
      enemy=null;
      if(map==='field')respawnAt=ms+CONFIG.respawnMs;
      if(m.boss)row.boss++;
      else row.normal++;
      if(row.normal===10)row.tenth??=ms;
      const scroll=s.drops.find(d=>d.icon==='📜');
      if(lesson&&s.progress.firstHunt===10){
        // 5.4: accept the personal scroll first. Picking up a normal drop
        // remains optional. Preserve its ID and the original sequence of rolls.
        assert.equal(row.normal,10);
        assert.equal(s.progress.firstSpell,'spark');
        assert.equal(row.usable,undefined);
        const event=row.usable={normal:row.normal,drop:ms,pick:ms,key:'spark',kind:'attack',source:'book'};
        row.first??=event;
        const itemIds=s.drops.map(d=>d.id);
        wait(2000);
        s=act({skill:{type:'firstLearn',key:'spark'}});
        assert.equal(s.progress.firstHunt,undefined);
        assert.equal(s.skills.known.find(k=>k.key==='spark').xp,0);
        assert.ok(s.skills.bar.includes('spark'));
        assert.deepEqual(s.drops.map(d=>d.id),itemIds);
        event.learn=ms;
        wait(800);
        s=view();
      }else if(scroll){
        assert.ok(!m.boss);
        studyDrop(scroll);
      }else{
        wait(600);
        s=view();
      }
    }else{
      wait(CONFIG.tickMs*4);
      s=view();
    }
  }
  if(lesson){
    assert.ok(row.cast&&row.normal<=10);
    assert.equal(s.progress.firstHunt,undefined);
    if(!allocate)assert.ok(Object.values(s.progress.stats).every(x=>x===0));
  }
  if(replay){
    assert.equal(forced,3);
    assert.equal(row.usable?.normal,10);
    assert.equal(row.usable.key,'spark');
    assert.ok(row.cast);
  }
  if(!row.cast)row.stopMs=ms;
  w.leave(token);
  return row;
}

export function paired(seed,map,allocate=false){
  const baseline=trial(seed,map,false,allocate);
  const changed=!(baseline.usable?.normal<=10);
  const alternative=changed?trial(seed,map,true,allocate):baseline;
  if(changed){
    assert.ok(baseline.tenth>0);
    assert.equal(baseline.tenth,alternative.tenth);
    if(baseline.first?.normal<10)assert.deepEqual(baseline.first,alternative.first);
  }
  return {baseline,alternative,changed};
}
if(import.meta.main){
  const [map='meadow',size='500',offset='0',build='base',mode='paired']=process.argv.slice(2);
  assert.ok(['base','stats'].includes(build));
  assert.ok(['paired','lesson'].includes(mode));
  const n=Number(size),first=Number(offset);
  assert.ok(Number.isSafeInteger(n)&&n>0&&Number.isSafeInteger(first)&&first>=0);
  for(let i=0;i<n;i++){
    const seed=530000+first+i;
    const row=mode==='lesson'?trial(seed,map,false,build==='stats',true):paired(seed,map,build==='stats');
    console.log(JSON.stringify(row));
  }
}
