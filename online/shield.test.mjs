import test from 'node:test';
import assert from 'node:assert/strict';
import {CONFIG,createWorld} from './server.mjs';
import {fresh} from './progress.mjs';
import {study} from './skills.mjs';

function party(map='field',save=()=>{},leadHP=100){
  const world=createWorld(save,()=>.9,save,undefined,{saveGroup:save});
  const keys=['shield','ward','renew'];
  const [a,b,c]=['Lead','Helper','Other'].map(id=>{
    const info=keys.reduce((s,k)=>study(s,k).info,fresh());
    if(id==='Lead')info.hp=leadHP;
    return world.join(id,{id,info},map);
  });
  let now=Date.now(),seq=0;
  const read=p=>world.state(p.token,now);
  const send=(p,cmd)=>world.input(p.token,{seq:++seq,...cmd},now);
  const tick=(ms=CONFIG.tickMs)=>world.tick(now+=ms);
  const invite=p=>{
    send(a,{social:{type:'meetInvite',peer:p.id,group:read(a).social.party?.id??null}});
    send(p,{social:{type:'join',key:read(p).social.invite.key}});
  };
  invite(b);
  const group=read(a).social.party.id;
  const cast=(p,key='shield')=>send(p,{skill:{type:'cast',group,key,slot:keys.indexOf(key)}});
  const mark=target=>{
    if(target!=='boss')send(a,{target});
    send(a,{hunt:{type:'mark',group,target}});
    assert.ok(read(a).hunt);
  };
  const shields=()=>read(a).partyVitals.map(v=>v.shield);
  const fx=(p,kind)=>read(p).fx.filter(f=>f[1]===now&&f[5]===kind).map(f=>f[4]);
  return {a,b,c,read,send,tick,invite,cast,mark,shields,fx};
}

test('each shield absorbs only its own counters, cannot be refreshed and breaks on a partial hit',()=>{
  const {a,b,c,read,send,tick,cast,shields,fx}=party();
  for(let i=0;i<20;i++){send(b,{x:1});tick()}
  cast(a);
  assert.deepEqual(shields(),[[18,12],[18,12]]);
  assert.deepEqual(fx(b,'shield'),[18]);
  assert.deepEqual(fx(c,'shield'),[]);
  assert.equal(read(a).progress.mp,30);
  for(let i=1;i<=4;i++){
    send(b,{attack:true});
    assert.deepEqual(fx(b,'absorb'),[4]);
    assert.deepEqual(fx(b,'hurt'),[]);
    assert.equal(read(b).progress.hp,100);
    tick(600);
  }
  cast(b);
  assert.deepEqual(shields(),[[18,10],[2,10]]);
  assert.equal(read(b).progress.mp,40);
  assert.equal(read(b).skills.known[0].wait,0);
  send(b,{attack:true});
  assert.deepEqual(fx(b,'absorb'),[2]);
  assert.deepEqual(fx(b,'hurt'),[2]);
  assert.equal(read(b).progress.hp,98);
  assert.deepEqual(shields(),[[18,10],undefined]);
  cast(b);
  assert.deepEqual(shields(),[[18,10],[18,12]]);
  assert.equal(read(b).skills.known[0].xp,1);
});

test('shield expires at 12 seconds and a traveler or returning member cannot recover it',()=>{
  const {a,b,c,send,read,tick,cast,invite,shields,fx}=party();
  tick(900);invite(c);
  for(let i=0;i<10;i++){send(a,{x:1});tick()}
  cast(a);
  send(b,{travel:'town'});send(b,{travel:'field'});
  send(c,{social:{type:'leave'}});
  tick(900);invite(c);
  assert.deepEqual(shields(),[[18,12],undefined,undefined]);
  tick(11099);
  assert.deepEqual(shields(),[[18,1],undefined,undefined]);
  tick(1);
  send(a,{attack:true});
  assert.equal(read(a).progress.hp,96);
  assert.deepEqual(fx(a,'absorb'),[]);
  assert.deepEqual(shields(),[undefined,undefined,undefined]);
});

test('failed cast and failed counter saves publish no shield changes, effects or hunt credit',()=>{
  let failed=true;
  const {a,b,read,send,cast,mark,shields,fx}=party('meadow',()=>{if(failed)throw Error('disk')});
  mark(1);
  cast(b);
  assert.deepEqual(shields(),[undefined,undefined]);
  assert.equal(read(b).progress.mp,40);
  assert.deepEqual(fx(a,'shield'),[]);
  failed=false;
  cast(b);
  const card=read(b).skills.known[0];
  assert.deepEqual([card.xp,card.wait],[1,20]);
  assert.equal(read(a).hunt.support,undefined);
  failed=true;
  send(a,{attack:true});
  assert.deepEqual(shields(),[[18,12],[18,12]]);
  assert.deepEqual(fx(a,'absorb'),[]);
  assert.equal(read(a).hunt.hp,60);
  assert.equal(read(a).hunt.support,undefined);
  failed=false;
  send(a,{attack:true});
  assert.deepEqual(shields(),[[14,12],[18,12]]);
  assert.deepEqual(read(a).hunt.support,[[0,0,0],[0,0,0,4]]);
});

test('the hunt records only damage prevented for others and keeps it separate from ward and HP',()=>{
  const {a,b,read,send,tick,cast,mark,fx}=party('meadow');
  mark(1);
  for(let i=0;i<10;i++){send(b,{x:1});tick()}
  cast(b);
  send(b,{target:1,attack:true});
  assert.deepEqual(fx(b,'absorb'),[4]);
  assert.equal(read(a).hunt.support,undefined);
  send(a,{attack:true});
  cast(b,'ward');
  const scores=[[0,0,0],[0,0,1,4]];
  assert.deepEqual(read(a).hunt.support,scores);
  tick(600);
  send(a,{attack:true});
  assert.deepEqual(fx(a,'absorb'),[2]);
  assert.deepEqual(read(a).hunt.support,[[0,0,0],[0,0,1,6]]);
  for(let i=0;i<3;i++){tick(600);send(a,{attack:true})}
  const result=read(a).hunt;
  assert.equal(result.status,'won');
  assert.deepEqual(result.damage,[50,10]);
  assert.deepEqual(result.support,[[0,0,0],[0,0,1,10]]);
});

test('a lethal counter credits the shield before travel only after the save succeeds',()=>{
  let failed=false;
  const {a,b,read,send,tick,cast,mark,shields}=party('meadow',()=>{if(failed)throw Error('disk')},2);
  mark(1);cast(b);
  for(let i=0;i<4;i++){send(a,{attack:true});tick(600)}
  failed=true;
  send(a,{attack:true});
  assert.equal(read(a).world.map,'meadow');
  assert.equal(read(a).progress.hp,2);
  assert.deepEqual(shields()[0],[2,10]);
  assert.equal(read(b).hunt.support[1][3],16);
  failed=false;
  send(a,{attack:true});
  assert.equal(read(a).world.map,'town');
  assert.equal(read(b).hunt.support[1][3],18);
  send(a,{travel:'meadow'});
  assert.equal(shields()[0],undefined);
});

test('absorbing a hit does not interrupt the protected caster’s ongoing recovery spell',()=>{
  const {a,b,send,tick,read,cast,shields}=party('meadow',undefined,80);
  cast(a,'renew');cast(b);
  send(a,{target:1,attack:true});
  assert.deepEqual(shields()[0],[14,12]);
  tick(2000);
  assert.equal(read(a).progress.hp,85);
  assert.deepEqual(read(b).partyVitals[0].renew,[5,8]);
  assert.deepEqual(shields()[0],[14,10]);
});

test('a shield still blocks outside hunt range but grants no credit to a remote or rejoined caster',()=>{
  const {a,b,c,send,tick,invite,read,cast,mark,fx}=party('meadow');
  tick(900);invite(c);mark(1);
  // Keep the attacker in reach as the slime patrols east.
  for(let i=0;i<4;i++){send(a,{x:1});tick()}
  send(a,{});
  cast(b);
  for(let i=0;i<22;i++){send(b,{x:-1});tick()}
  send(b,{});
  assert.equal(read(b).hunt.inRange,false);
  send(a,{attack:true});
  assert.deepEqual(fx(a,'absorb'),[4]);
  assert.equal(read(a).hunt.support,undefined);
  for(let i=0;i<22;i++){send(b,{x:1});tick()}
  send(b,{social:{type:'leave'}});invite(b);
  assert.equal(read(b).hunt.inRange,true);
  send(a,{attack:true});
  assert.deepEqual(fx(a,'absorb'),[4]);
  assert.equal(read(a).hunt.support,undefined);
});

test('deer hits consume the shield after team guard and ward mitigate the attack',()=>{
  const {a,b,read,send,tick,cast,mark,fx}=party('meadow');
  mark('boss');
  for(let i=0;i<160;i++){
    let ready=true;
    for(const p of [a,b]){
      const s=read(p),me=s.players.find(q=>q.id===p.id);
      const x=s.hunt.x-me.x,y=s.hunt.y-me.y,d=Math.hypot(x,y);
      if(d>25){send(p,{x:x/d,y:y/d});ready=false}
      else send(p,{});
    }
    if(ready)break;
    tick();
  }
  cast(a,'ward');cast(a);
  for(const p of [a,b])send(p,{target:read(p).hunt.id,attack:true});
  assert.equal(read(b).hunt.guard,true);
  const hp=read(b).progress.hp;
  tick(1400);
  // The deer strikes after any nearby wolves. Its 12 becomes 9 then 6.
  const blocked=fx(b,'absorb');
  assert.equal(blocked.at(-1),6);
  assert.equal(read(b).progress.hp,hp);
  assert.deepEqual(fx(b,'hurt'),[]);
  const total=blocked.reduce((sum,n)=>sum+n,0);
  assert.equal(read(b).partyVitals[1].shield[0],18-total);
  assert.deepEqual(read(a).hunt.support,[[0,0,1,total],[0,0,0]]);
});
