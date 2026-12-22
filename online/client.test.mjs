import {installSapphireAudio} from './public/sapphire-audio.js';
import {paintCrabGear} from './public/crab-gear.js';
import {paintCove} from './public/cove-landscape.js';
import {installMonitor} from './public/performance-monitor.js';
import {adaptiveEffects} from './public/adaptive-effects.js';
import {castHistory} from './public/cast-history.js';
import {areaTargets,paintAreaGuide,areaLayout,paintAreaBadge,paintPartyGuide,paintPartyMarker} from './public/area-guide.js';
import {buddyRenderer,buddyKinds} from './public/buddy-motion.js';
import {creatureRenderer} from './public/reactions.js';
import {heroRenderer} from './public/hero.js';
import {supportReadout,castBlock,castBlockKey,activeControl,mpShortfall,teamReach,supportTargets} from './public/support-ready.js';
import {partyNames,crabGear,crabDropChance,sapphireBonus,wearsSapphire,hasSapphireSet,isWildMap,isCombatMap,placeName,derived,supportRange,ailmentLabels,lowHP,criticalHP,healPercent,isHPHeal,needsHealGuide} from './public/stats.js';
import {normalizePetName} from './public/petnames.js';
import {comparisonFor} from './public/petprofile.js';
import {receiver} from './public/wire.js';
import {walkRelay} from './public/walk.js';
import {motionView} from './public/motion.js';
import {installPing} from './public/ping.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {setTimeout as sleep} from 'node:timers/promises';
import {createServer,createWorld,CONFIG} from './server.mjs';
import {fresh} from './progress.mjs';
import {feed,retreat} from './boss-fixture.mjs';
import {study} from './skills.mjs';
import {makeGear} from './gear.mjs';
import {petPotion} from './commerce.mjs';
import {petView} from './pets.mjs';

// Minimal DOM harness, using the unmodified client and real HTTP handlers.
function client(base,inspect,solo){
  function element(){
    return {style:{},children:[],value:'',append(b){this.children.push(b)},
      appendChild(b){this.append(b);return b},replaceChildren(){this.children=[]},
      replaceChild(b,old){this.children.splice(this.children.indexOf(old),1,b)},
      removeChild(b){this.children.splice(this.children.indexOf(b),1)},
      setAttribute(k,v){this[k]=v},removeAttribute(k){delete this[k]},focus(){},getContext(){return {}}};
  }
  const html=readFileSync('public/index.html','utf8');
  const els=Object.fromEntries([...html.matchAll(/id="([^"]+)"/g)].map(m=>[m[1],element()]));
  els.stick.firstElementChild=element();
  const document={getElementById:id=>els[id],createElement:element,
    querySelector:element,addEventListener(){}};
  const context={installSapphireAudio,document,window:{addEventListener(){}},setTimeout,clearTimeout,performance,
    requestAnimationFrame(){return 1},cancelAnimationFrame(){},fetch:(url,opts)=>fetch(base+url,opts)};
  if(solo){context.window.feedDaysSolo=solo;context.location={replace(){}}}
  context.buddyRenderer=buddyRenderer;context.buddyKinds=buddyKinds;
  context.creatureRenderer=creatureRenderer;context.heroRenderer=heroRenderer;context.receiver=receiver;context.derived=derived;context.supportRange=supportRange;context.ailmentLabels=ailmentLabels;
  Object.assign(context,{partyNames,lowHP,criticalHP,healPercent,isHPHeal,needsHealGuide});
  Object.assign(context,{supportReadout,castBlock,castBlockKey,activeControl,mpShortfall,teamReach,supportTargets});
  Object.assign(context,{isWildMap,isCombatMap,placeName,paintCove,crabGear,crabDropChance,sapphireBonus,wearsSapphire,hasSapphireSet,paintCrabGear,installMonitor,adaptiveEffects,castHistory,areaTargets,paintAreaGuide,areaLayout,paintAreaBadge,paintPartyGuide,paintPartyMarker});
  context.normalizePetName=normalizePetName;
  context.comparisonFor=comparisonFor;
  context.motionView=motionView;context.walkRelay=walkRelay;context.installPing=installPing;
  vm.runInNewContext(readFileSync('public/game.js','utf8').replace(/^import .*?(?:sapphire-audio|crab-gear|cove-landscape|area-guide|adaptive-effects|performance-monitor|cast-history|buddy-motion|wire|stats|hero|reactions|petnames|petprofile|motion|walk|ping|support-ready)[.]js(?:[?]v=[0-9.]+)?';/gm,''),
    context);
  inspect?.(context);
  return els;
}
const summonButton=(ui,i)=>ui.team.children[i].children[0];
const favoriteButton=(ui,i)=>ui.team.children[i].children[1];
async function waitFor(fn){
  for(let i=0;i<100;i++){if(fn())return;await sleep(20)}
  assert.fail('Timed out waiting for client state');
}
test('the online ping panel reads server work from real HTTP sync responses and clears on exit',async t=>{
  let token,ctx;
  const server=createServer(':memory:',world=>{token=world.join('Walker').token});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>{if(ctx)vm.runInContext('if(token)exit(false)',ctx);server.close()});
  const ui=client('http://127.0.0.1:'+server.address().port,c=>{ctx=c});
  ctx.joinedToken=token;
  await vm.runInContext('token=joinedToken;poll(++epoch)',ctx);
  ui.pingKey.onclick();
  assert.equal(ui.netPanel.open,true);
  assert.equal(ui.pingSamples.textContent,'0');
  await waitFor(()=>Number(ui.pingSamples.textContent)>0);
  assert.match(ui.pingValue.textContent,/^\d+$/);
  assert.match(ui.pingServer.textContent,/^\d+\.\d{2}$/);
  vm.runInContext('exit(false)',ctx);
  assert.equal(ui.pingValue.textContent,'—');
});

test('two simulated touch clients: register, create, enter, swap, exit and sign in again',async t=>{
  const s=createServer();
  await new Promise(r=>s.listen(0,'127.0.0.1',r));
  const base='http://127.0.0.1:'+s.address().port;
  const a=client(base),b=client(base);
  t.after(()=>{a.exit.onclick();b.exit.onclick();s.close()});
  const event=value=>({preventDefault(){},submitter:{value}});
  for(const [index,c] of [a,b].entries()){
    c.login.value='user'+index;c.pass.value='demo-only';
    await c.join.onsubmit(event('register'));
    assert.equal(c.grid.children.length,6);
    await c.grid.children[0].onclick();
    c.hero.value='ผู้เล่น'+index;c.gender.value='หญิง';
    await c.make.onsubmit(event());
    await c.grid.children[0].onclick();
    await waitFor(()=>c.team.children.length===3);
    for(const i of [0,2]){
      summonButton(c,i).onclick();
      await waitFor(()=>summonButton(c,i)['aria-pressed']==='true');
      assert.equal(c.team.children.filter((_,i)=>summonButton(c,i)['aria-pressed']==='true').length,1);
    }
  }
  await waitFor(()=>a.count.textContent==='ผู้เล่น 2');
  assert.equal(a.area.textContent,'เมือง');
  const map=await fetch(base+'/town.webp');
  assert.equal(map.headers.get('content-type'),'image/webp');
  assert.deepEqual(Buffer.from(await map.arrayBuffer()),readFileSync('../assets/maps/town-v200.webp'));
  b.travel.onclick();
  await waitFor(()=>b.area.textContent==='ลานฝึก'&&a.count.textContent==='ผู้เล่น 1');
  b.travel.onclick();
  await waitFor(()=>b.area.textContent==='เมือง'&&a.count.textContent==='ผู้เล่น 2');
  assert.equal(b.bagSlots.children.length,80);
  b.auto.checked=true;
  b.auto.onchange();
  await sleep(350);
  assert.equal(a.auto.checked,false);
  b.exit.onclick();
  b.pass.value='demo-only';
  await b.join.onsubmit(event('login'));
  assert.match(b.grid.children[0].textContent,/ผู้เล่น1/);
  await waitFor(()=>a.count.textContent==='ผู้เล่น 1');
  await b.grid.children[0].onclick();
  await waitFor(()=>b.bagSlots.children.length===80 && b.auto.checked);
  assert.equal(b.bagTitle.textContent,'กระเป๋า 0/80');
});

import {storage} from './stable.mjs';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

test('persist item in last slot across two client logins, move and consume',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'fd-client-'));
  const path=join(dir,'test.sqlite');
  const db=storage(path);
  await db.auth({login:'inventory',password:'demo-only'},true);
  db.create('inventory',{name:'Hero',gender:'ชาย',slot:0});
  const p=db.load('inventory',0);
  p.info.hp=60;
  p.bag.slots[0]={id:'heal',tier:1,name:'ยาฟื้น HP',icon:'🧪',heal:25};
  db.save(p);db.close();
  const server=createServer(path);
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const c=client('http://127.0.0.1:'+server.address().port);
  t.after(async()=>{
    c.exit.onclick();
    await new Promise(r=>server.close(r));
    rmSync(dir,{recursive:true});
  });
  async function login(){
    c.login.value='inventory';c.pass.value='demo-only';
    await c.join.onsubmit({preventDefault(){},submitter:{value:'login'}});
    await c.grid.children[0].onclick();
    await waitFor(()=>c.bagTitle.textContent==='กระเป๋า 1/80');
  }
  await login();
  c.bagSlots.children[0].onclick();c.move.onclick();c.bagSlots.children[79].onclick();
  await waitFor(()=>c.bagSlots.children[79].textContent==='🧪');
  c.exit.onclick();
  await login();
  assert.equal(c.bagSlots.children[79].textContent,'🧪');
  c.bagSlots.children[79].onclick();c.use.onclick();
  await waitFor(()=>c.bagTitle.textContent==='กระเป๋า 0/80');
  assert.equal(c.health.textContent,'HP 85/100');
});

test('equipment controls save pants across server restart and remove them to bag',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'fd-gear-')),path=join(dir,'test.sqlite');
  const db=storage(path);
  await db.auth({login:'wearer',password:'test-only'},true);
  db.create('wearer',{name:'Hero',gender:'หญิง',slot:0});
  const p=db.load('wearer',0);
  p.bag.slots[0]={id:'pants',icon:'👖',slot:'pants',name:'กางเกงเดินป่า',tier:1,atk:0,def:1};
  db.save(p);db.close();
  t.after(()=>rmSync(dir,{recursive:true}));
  for(const first of [true,false]){
    const server=createServer(path);
    await new Promise(r=>server.listen(0,'127.0.0.1',r));
    const c=client('http://127.0.0.1:'+server.address().port);
    try{
      c.login.value='wearer';c.pass.value='test-only';
      await c.join.onsubmit({preventDefault(){},submitter:{value:'login'}});
      await c.grid.children[0].onclick();
      await waitFor(()=>c.gear.children.length===10);
      if(first){
        c.bagSlots.children[0].onclick();c.equip.onclick();
        await waitFor(()=>!c.gear.children[4].disabled);
        assert.equal(c.bagTitle.textContent,'กระเป๋า 0/80');
      }else{
        assert.match(c.gear.children[4].textContent,/👖/);
        c.gear.children[4].onclick();c.equip.onclick();
        await waitFor(()=>c.bagSlots.children[0].textContent==='👖');
        assert.ok(c.gear.children[4].disabled);
      }
    }finally{c.exit.onclick();await new Promise(r=>server.close(r))}
  }
});

test('bag controls refresh sword and staff skills over HTTP without resetting an active cooldown',async t=>{
 let db;
 const server=createServer(':memory:',(_,storage)=>{db=storage});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const c=client('http://127.0.0.1:'+server.address().port);
 t.after(async()=>{c.exit.onclick();await new Promise(resolve=>server.close(resolve))});
 await db.auth({login:'switcher',password:'demo-only'},true);
 db.create('switcher',{slot:0,name:'Tester',gender:'หญิง'});
 const hero=db.load('switcher',0);
 for(const key of ['wave','star'])hero.info=study(hero.info,key).info;
 hero.bag.slots[0]={id:'sword',...makeGear(0,1)};
 hero.bag.slots[1]={id:'staff',...makeGear(1,1)};
 db.save(hero);
 c.login.value='switcher';c.pass.value='demo-only';
 await c.join.onsubmit({preventDefault(){},submitter:{value:'login'}});
 await c.grid.children[0].onclick();
 await waitFor(()=>c.bagSlots.children.length===80);
 const [wave,star]=c.hotbar.children;
 assert.equal(wave['data-slot'],'ดาบ');
 assert.equal(star['data-slot'],'ไม้เท้า');
 c.travel.onclick();
 await waitFor(()=>c.area.textContent==='ลานฝึก');
 const equip=async(index,name)=>{
   c.bagSlots.children[index].onclick();c.equip.onclick();
   await waitFor(()=>c.weapon.textContent===name);
 };
 await equip(0,'ดาบไม้');
 assert.ok(!wave.disabled&&star.disabled);
 await equip(1,'ไม้เท้าต้นอ่อน');
 assert.ok(wave.disabled&&!star.disabled);
 star.onclick();
 await waitFor(()=>c.mana.textContent==='MP 28/40');
 await equip(1,'ดาบไม้');
 assert.equal(wave.disabled,false);
 assert.match(star['data-slot'],/^\d+\.\d$/);
 assert.match(star['aria-label'],/ต้องถือไม้เท้า/);
 c.gear.children[0].onclick();c.equip.onclick();
 await waitFor(()=>c.gear.children[0].disabled);
 assert.equal(wave['data-slot'],'ดาบ');
 assert.equal(c.mana.textContent,'MP 28/40');
});

test('client learns a scroll, assigns slot eight, casts and reopens saved skills',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'fd-skills-')),path=join(dir,'world.sqlite');
 const db=storage(path);
 await db.auth({login:'caster',password:'demo-only'},true);
 db.create('caster',{slot:0,name:'Mage',gender:'หญิง'});
 const hero=db.load('caster',0);
 hero.bag.slots[0]={name:'ตำราประกายไฟ',category:'เวท',skill:'spark',icon:'📜',id:'s',tier:1};
 db.save(hero);db.close();
 const server=createServer(path);
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const c=client('http://127.0.0.1:'+server.address().port);
 t.after(async()=>{c.exit.onclick();await new Promise(r=>server.close(r));rmSync(dir,{recursive:true})});
 async function login(){
   c.login.value='caster';c.pass.value='demo-only';
   await c.join.onsubmit({preventDefault(){},submitter:{value:'login'}});
   await c.grid.children[0].onclick();
   await waitFor(()=>c.bagSlots.children.length===80);
 }
 await login();
 assert.equal(c.library.children.length,0);
 c.bagSlots.children[0].onclick();
 assert.equal(c.use.textContent,'เรียน');
 c.use.onclick();
 await waitFor(()=>c.library.children.length===1);
 c.dest.children[7].onclick();
 c.library.children[0].onclick();
 await waitFor(()=>c.hotbar.children[7].textContent.includes('ประกายไฟ'));
 c.travel.onclick();
 await waitFor(()=>c.area.textContent==='ลานฝึก');
 c.hotbar.children[7].onclick();
 await waitFor(()=>c.mana.textContent==='MP 34/40');
 assert.equal(c.hotbar.children[7].disabled,true);
 c.exit.onclick();
 await login();
 assert.match(c.hotbar.children[7].textContent,/ประกายไฟ/);
 assert.match(c.library.children[0].textContent,/EXP 1\/10/);
 assert.equal(c.bagTitle.textContent,'กระเป๋า 0/80');
});

test('claim a ready egg, retry a lost favorite reply, summon dragon and equip pet weapon through client controls',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'fd-hatch-')),path=join(dir,'world.sqlite');
 const db=storage(path);
 await db.auth({login:'hatcher',password:'demo-only'},true);
 db.create('hatcher',{slot:0,gender:'ชาย',name:'Tamer'});
 const hero=db.load('hatcher',0);
 hero.bag.job={id:'egg',name:'มังกร',ready:Date.now()-1};
 hero.bag.slots[0]={id:'fang',petSlot:'weapon',name:'เขี้ยวสัตว์',tier:2,icon:'🦷'};
 db.save(hero);db.close();
 const server=createServer(path);
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const attempts=[];
 const c=client('http://127.0.0.1:'+server.address().port,ctx=>{
   const request=ctx.fetch;
   ctx.fetch=async(url,opts)=>{
     const response=await request(url,opts);
     if(url.startsWith('/api/sync')){
       const cmd=JSON.parse(opts.body);
       if(cmd.skill?.type==='petFavorite'&&attempts.push(cmd)===1){
         await response.json();throw Error('lost reply');
       }
     }
     return response;
   };
 });
 t.after(async()=>{c.exit.onclick();await new Promise(r=>server.close(r));rmSync(dir,{recursive:true})});
 c.login.value='hatcher';c.pass.value='demo-only';
 await c.join.onsubmit({preventDefault(){},submitter:{value:'login'}});
 await c.grid.children[0].onclick();
 await waitFor(()=>c.claim.hidden===false);
 c.petSort.value='maxHP';c.petSort.onchange();
 c.claim.onclick();
 await waitFor(()=>c.team.children.length===4);
 assert.ok(c.claim.hidden);
 // A hatchling has more maximum HP than every starter, even at tier 1.
 assert.equal(summonButton(c,0)['data-number'],'4');
 assert.ok(c.petSpecies.children.some(option=>option.value==='มังกร'));
 c.petSpecies.value='มังกร';c.petSpecies.onchange();
 assert.deepEqual(c.team.children.map(card=>card.hidden),[false,true,true,true]);
 favoriteButton(c,0).onclick();
 assert.equal(favoriteButton(c,0)['aria-pressed'],'false');
 await waitFor(()=>favoriteButton(c,0)['aria-pressed']==='true');
 assert.equal(attempts.length,2);
 assert.deepEqual(attempts[1],attempts[0]);
 assert.equal(c.petSpecies.value,'มังกร');
 assert.equal(c.companionCard.hidden,true);
 assert.equal(c.petSort.value,'maxHP');
 c.petDirection.onclick();
 assert.deepEqual(c.team.children.map(card=>card.hidden),[true,true,true,false]);
 assert.equal(favoriteButton(c,3)['aria-pressed'],'true');
 assert.equal(summonButton(c,3)['data-number'],'4');
 summonButton(c,3).onclick();
 await waitFor(()=>c.petInfo.textContent.includes('มังกร'));
 assert.equal(c.companionName.textContent,'ลมหายใจเพลิง');
 assert.equal(c.bondPoints.textContent,'0/5 แต้ม');
 assert.match(c.bondNext.textContent,/คุ้นเคย.*HP สูงสุด \+2/);
 assert.match(c.companionDescription.textContent,/120/);
 assert.equal(c.petAuto['aria-checked'],'false');
 c.bagSlots.children[0].onclick();c.use.onclick();
 await waitFor(()=>c['pet-weapon'].textContent.includes('เขี้ยวสัตว์'));
 assert.equal(c.bagTitle.textContent,'กระเป๋า 0/80');
 c['pet-weapon'].onclick();
 await waitFor(()=>c.bagTitle.textContent==='กระเป๋า 1/80');
});

test('search, species and favorites combine without renumbering twins or accepting hidden clicks',()=>{
 let ctx;
 const ui=client('',c=>ctx=c),run=src=>vm.runInContext(src,ctx);
 ctx.state={team:[
   {id:'a',name:'หมาป่า',nickname:'หมอก ขาว',active:true},
   {id:'b',name:'หมาป่า',nickname:'หมอก ขาว',favorite:true,wait:120},
   {id:'c',name:'ม้า',nickname:'Café ขาว',favorite:true},
   {id:'d',name:'หมาป่า',nickname:'ดำ',favorite:true}
 ]};
 run("token='local';snapshot=state;renderTeam(snapshot.team)");
 const visible=()=>ui.team.children.flatMap((card,i)=>card.hidden?[]:[i]);
 const search=value=>{ui.petSearch.value=value;ui.petSearch.oninput()};
 const summon=summonButton(ui,0).onclick,star=favoriteButton(ui,0).onclick;
 assert.equal(ui.petSpecies.children.filter(o=>o.value==='หมาป่า').length,1);
 favoriteButton(ui,3).onpointerdown();
 ctx.state.team[3]={...ctx.state.team[3],id:'replacement'};
 run('renderTeam(snapshot.team)');
 favoriteButton(ui,3).onclick({detail:1});
 assert.equal(run('pendingSkill'),null);
 search(' ขาว ');
 assert.deepEqual(visible(),[0,1,2]);
 ui.petSpecies.value='หมาป่า';ui.petSpecies.onchange();
 assert.deepEqual(visible(),[0,1]);
 ui.petFavorites.onclick();
 assert.deepEqual(visible(),[1]);
 assert.match(ui.petCount.textContent,/1\/4/);
 summon();star();
 assert.equal(run('pending'),undefined);
 assert.equal(run('pendingSkill'),null);
 assert.equal(summonButton(ui,1)['data-number'],'2');
 assert.ok(summonButton(ui,1).disabled);
 favoriteButton(ui,1).onpointerdown();
 ctx.state.team[1].wait--;
 run('renderTeam(snapshot.team)');
 favoriteButton(ui,1).onclick({detail:1});
 assert.deepEqual(structuredClone(run('pendingSkill')),
   {type:'petFavorite',petId:'b',enabled:false});
 assert.equal(run('pending'),undefined);
 assert.equal(favoriteButton(ui,1)['aria-pressed'],'true');
 search('มังกร');
 assert.deepEqual(visible(),[]);
 assert.equal(ui.petEmpty.hidden,false);
 ui.petClear.onclick();
 assert.deepEqual([ui.petSearch.value,ui.petSpecies.value,ui.petFavorites['aria-pressed']],['','','false']);
 assert.deepEqual(visible(),[0,1,2,3]);
 assert.ok(ui.petEmpty.hidden);
 search('ป่า');
 assert.deepEqual(visible(),[0,1,3]);
 search('CAFE\u0301   ขา');
 assert.deepEqual(visible(),[2]);
 summonButton(ui,2).onclick();
 assert.equal(run('pending'),'c');
 assert.equal(run('pendingSkill.petId'),'b');
});

test('pet sort uses numeric stats, original slots for ties and zero for missing bond',()=>{
 let ctx;
 const ui=client('',c=>ctx=c),run=src=>vm.runInContext(src,ctx);
 ctx.state={team:[
   {id:'a',name:'หมาป่า',level:2,tier:1,attack:9,hp:51,maxHP:51},
   {id:'b',name:'ม้า',level:10,tier:4,attack:5,hp:0,maxHP:101,bond:3,wait:120},
   {id:'c',name:'หมาป่า',level:2,tier:2,attack:10,hp:56,maxHP:56,bond:20},
   {id:'d',name:'จิ้งจอก',level:8,tier:5,attack:12,hp:45,maxHP:45}
 ]};
 const original=structuredClone(ctx.state);
 run("token='local';snapshot=state;renderTeam(snapshot.team)");
 const slots=()=>ui.team.children.map((_,i)=>Number(summonButton(ui,i)['data-number']));
 const sort=key=>{ui.petSort.value=key;ui.petSort.onchange()};
 assert.ok(ui.petDirection.disabled);
 for(const [key,order,metric] of [
   ['level',[2,4,1,3],/10/],['tier',[4,2,3,1],/ตำนาน/],
   ['attack',[4,3,1,2],/12/],['maxHP',[2,3,1,4],/101/],['bond',[3,2,1,4],/20/]
 ]){
   sort(key);
   assert.deepEqual(slots(),order,key);
   assert.match(summonButton(ui,0)['data-sort-value'],metric);
   assert.ok(!ui.petDirection.disabled);
 }
 ui.petDirection.onclick();
 assert.deepEqual(slots(),[1,4,2,3]);
 assert.match(summonButton(ui,0)['data-sort-value'],/0/);
 sort('level');
 assert.deepEqual(slots(),[1,3,4,2]);
 sort('');
 assert.ok(ui.petDirection.disabled);
 assert.deepEqual(slots(),[1,2,3,4]);
 sort('level');
 assert.deepEqual(slots(),[2,4,1,3]);
 assert.ok(summonButton(ui,0).disabled);
 assert.deepEqual(ctx.state,original);
 assert.ok(run('pending===undefined&&pendingSkill===null&&order===null'));
});

test('live pet sorting preserves filters and drafts, rejects stale taps and targets the correct twin',()=>{
 let ctx;
 const ui=client('',c=>ctx=c),run=src=>vm.runInContext(src,ctx);
 const twin={name:'หมาป่า',nickname:'หมอก',favorite:true,readyAt:0};
 const active={...twin,id:'a',baseAttack:8};
 ctx.state={team:petView({active,team:[active,{id:'b',name:'ม้า',baseAttack:11,readyAt:0},
   {...twin,id:'c',baseAttack:9},{...twin,id:'d',baseAttack:7}]},0)};
 run("token='local';snapshot=state;renderTeam(snapshot.team)");
 const visible=()=>ui.team.children.flatMap((card,i)=>card.hidden?[]:[Number(summonButton(ui,i)['data-number'])]);
 ui.petNames.open=true;ui.petNames.ontoggle();ui.petNickname.value='ชื่อใหม่';
 ui.petSearch.value='หมอ';ui.petSearch.oninput();
 ui.petSort.value='attack';ui.petSort.onchange();
 ui.petSpecies.value='หมาป่า';ui.petSpecies.onchange();ui.petFavorites.onclick();
 assert.deepEqual(visible(),[3,1,4]);
 assert.ok(ui.team.children[0].hidden);
 summonButton(ui,0).onclick();favoriteButton(ui,0).onclick();
 summonButton(ui,1).onpointerdown();favoriteButton(ui,1).onpointerdown();
 ctx.state.team[3].attack=10;
 run('renderTeam(snapshot.team)');
 assert.deepEqual(visible(),[4,3,1]);
 summonButton(ui,1).onclick({detail:1});favoriteButton(ui,1).onclick({detail:1});
 assert.ok(run('pending===undefined&&pendingSkill===null'));
 ui.petCompare.onclick();
 for(const select of [ui.nameTarget,ui.compareLeft,ui.compareRight])
   assert.deepEqual(select.children.map(o=>o.value),['a','b','c','d']);
 ui.companions.onclick();
 assert.equal(ui.petNickname.value,'ชื่อใหม่');
 assert.deepEqual(visible(),[4,3,1]);
 ui.petClear.onclick();
 assert.deepEqual(visible(),[2,4,3,1]);
 assert.equal(summonButton(ui,3)['aria-pressed'],'true');
 favoriteButton(ui,1).onclick();summonButton(ui,2).onclick();
 assert.deepEqual(structuredClone(run('pendingSkill')),{type:'petFavorite',petId:'d',enabled:false});
 assert.equal(run('pending'),'c');
});

test('the game updates the pickup button from drop flags and requests a fresh list after a bad patch',async t=>{
 const {createSolo}=await import('../play/solo.js');
 const solo=createSolo(null),sync=solo.sync,queries=[];
 const item={id:'stone',icon:'💎',name:'ผลึก',x:205,y:310,near:false,locked:true};
 let phase=0,ctx;
 solo.sync=(query,command)=>{
   queries.push(new URLSearchParams(query));
   const packet=sync(query,command);
   if(!packet.base)packet.set.drops=phase===2?[]:[item];
   else if(phase===1)packet.set.drops={flags:[0,2]};
   else if(phase===2)packet.set.drops={remove:[19]};
   return packet;
 };
 const ui=client('',c=>{ctx=c},solo);
 t.after(()=>ui.exit.onclick());
 const current=()=>vm.runInContext('snapshot?.drops',ctx);
 await waitFor(()=>current()?.length===1);
 assert.equal(ui.collect.disabled,true);
 phase=1;
 await waitFor(()=>ui.collect.disabled===false);
 assert.equal(ui.collect.textContent,'เก็บทั้งหมด (1)');
 assert.equal(current()[0].locked,false);
 phase=2;
 await waitFor(()=>current()?.length===0);
 assert.equal(ui.collect.disabled,true);
 assert.equal(queries.filter(q=>q.get('frame')==='0').length,2);
 assert.ok(queries.every(q=>q.get('dropDelta')==='1'));
 assert.ok(queries.every(q=>q.get('motionDelta')==='1'));
 assert.ok(queries.every(q=>q.get('herdDelta')==='1'));
});

test('solo sorting is local and the leading mount still saves in its original slot',async t=>{
 const {createSolo}=await import('../play/solo.js');
 let data=null;
 const store={getItem:()=>data,setItem:(_,value)=>{data=value}};
 createSolo(store).close();
 const save=JSON.parse(data);
 save.hero.team[2].bond=49;
 const before=data=JSON.stringify(save);
 const ui=client('',null,createSolo(store,message=>assert.fail(message)));
 t.after(()=>ui.exit.onclick());
 await waitFor(()=>ui.team.children.length===3);
 ui.petSort.value='bond';ui.petSort.onchange();
 assert.equal(summonButton(ui,0)['data-number'],'3');
 assert.equal(data,before);
 summonButton(ui,0).onclick();
 await waitFor(()=>ui.companionName.textContent==='เกราะอาชา');
 favoriteButton(ui,0).onclick();
 await waitFor(()=>favoriteButton(ui,0)['aria-pressed']==='true');
 const team=JSON.parse(data).hero.team;
 assert.deepEqual(team.map(p=>p.id),save.hero.team.map(p=>p.id));
 assert.deepEqual(team.map(p=>!!p.favorite),[false,false,true]);
});

test('solo starring and un-starring a filtered mount keeps the wolf summoned and saved order intact',async t=>{
 const {createSolo}=await import('../play/solo.js');
 let data=null;
 const store={getItem:()=>data,setItem:(_,value)=>{data=value}};
 const ui=client('',null,createSolo(store,message=>assert.fail(message)));
 t.after(()=>ui.exit.onclick());
 await waitFor(()=>ui.team.children.length===3);
 const ids=JSON.parse(data).hero.team.map(p=>p.id);
 summonButton(ui,0).onclick();
 await waitFor(()=>ui.companionName.textContent==='เขี้ยวคู่');
 favoriteButton(ui,2).onclick();
 await waitFor(()=>favoriteButton(ui,2)['aria-pressed']==='true');
 assert.deepEqual(JSON.parse(data).hero.team.map(p=>!!p.favorite),[false,false,true]);
 ui.petFavorites.onclick();
 assert.deepEqual(ui.team.children.map(card=>card.hidden),[true,true,false]);
 const beforeCompare=data;
 ui.petCompare.onclick();
 assert.deepEqual([ui.compareLeft.value,ui.compareRight.value],[ids[0],ids[2]]);
 ui.compareSwap.onclick();
 assert.equal(ui.compareStatusRight.textContent,'เรียกอยู่');
 ui.companions.onclick();
 assert.equal(data,beforeCompare);
 favoriteButton(ui,2).onclick();
 await waitFor(()=>ui.petEmpty.hidden===false);
 assert.equal(ui.companionName.textContent,'เขี้ยวคู่');
 assert.equal(summonButton(ui,0)['aria-pressed'],'true');
 const team=JSON.parse(data).hero.team;
 assert.deepEqual(team.map(p=>p.id),ids);
 assert.ok(team.every(p=>!p.favorite));
});

test('comparison reads the active and resting twins by ID, independently of the roster filter and rename draft',()=>{
 let ctx;
 const ui=client('',c=>ctx=c),run=src=>vm.runInContext(src,ctx);
 const active={id:'a',name:'หมาป่า',nickname:'ดาว',hp:20,readyAt:0,talent:'เขี้ยวคม'};
 const twin={id:'b',name:'หมาป่า',nickname:'ดาว',hp:0,readyAt:120000,favorite:true,tier:5,
   talent:'พลังชีวิต',bond:50,skillUses:8,gear:{charm:{name:'เครื่องรางสัตว์'}}};
 ctx.state={team:petView({active,team:[{id:'m',name:'ม้า',mount:true,readyAt:0},active,twin]},0)};
 const original=structuredClone(ctx.state);
 run("token='local';snapshot=state;renderTeam(snapshot.team)");
 ui.petSearch.value='ม้า';ui.petSearch.oninput();
 ui.petNames.open=true;ui.petNames.ontoggle();ui.petNickname.value='กำลังพิมพ์';
 ui.petCompare.onclick();
 assert.ok(ui.rosterPane.hidden&&ui.eggPane.hidden&&!ui.comparePane.hidden);
 const pair=()=>[ui.compareLeft.value,ui.compareRight.value];
 assert.deepEqual(pair(),['a','b']);
 assert.deepEqual(ui.compareLeft.children.map(c=>c.value),['m','a','b']);
 assert.match(ui.compareRight.children[2].textContent,/3.*ดาว.*หมาป่า/);
 const values=(label,key='textContent')=>{
   const row=ui.compareRows.children.find(r=>r.children[1].textContent===label);
   assert.ok(row,label);
   return [row.children[0][key],row.children[2][key]];
 };
 assert.deepEqual(values('HP สูงสุด').map(Number),[30,45]);
 assert.deepEqual(values('HP สูงสุด','data-diff'),['','+15']);
 assert.deepEqual(values('โจมตี','data-better'),['true','false']);
 assert.deepEqual(values('ป้องกัน','data-better'),['false','false']);
 assert.deepEqual(values('รอบโจมตี','data-better'),['false','true']);
 assert.deepEqual(values('รอบโจมตี','data-diff'),['','−0.2']);
 assert.match(values('สกิล')[1],/เขี้ยวคู่\s+Lv\. 3/);
 assert.match(values('ความหายาก')[1],/ตำนาน/);
 assert.match(values('พรสวรรค์')[1],/พลังชีวิต/);
 assert.match(values('ความผูกพัน')[1],/สนิทสนม/);
 ui.compareRight.value='a';ui.compareRight.onchange();
 assert.deepEqual(pair(),['b','a']);
 ui.compareSwap.onclick();assert.deepEqual(pair(),['a','b']);
 ui.compareLeft.value='m';ui.compareLeft.onchange();
 assert.deepEqual(pair(),['m','b']);
 assert.deepEqual(values('ประเภท'),['สัตว์ขี่','สัตว์เลี้ยง']);
 assert.match(values('สกิล')[0],/เกราะอาชา/);
 assert.deepEqual(ctx.state,original);
 assert.ok(run('pending===undefined&&pendingSkill===null&&order===null'));
 ctx.state.team[2].bond=100;
 ctx.state.team[2].wait--;
 run('renderTeam(snapshot.team)');
 assert.match(ui.compareStatusRight.textContent,/1:59/);
 assert.match(values('ความผูกพัน')[1],/คู่ใจ/);
 ui.nursery.onclick();assert.ok(ui.comparePane.hidden&&!ui.eggPane.hidden);
 ui.companions.onclick();assert.ok(!ui.rosterPane.hidden&&ui.comparePane.hidden);
 assert.equal(ui.petNickname.value,'กำลังพิมพ์');
 assert.deepEqual(ui.team.children.map(c=>c.hidden),[false,true,true]);
 ctx.state.team.reverse();
 run('renderTeam(snapshot.team)');
 ui.petCompare.onclick();
 assert.deepEqual(pair(),['m','b']);
 assert.match(values('สกิล')[0],/เกราะอาชา/);
});

test('comparison shows an empty state until a second pet hatches',()=>{
 let ctx;
 const ui=client('',c=>ctx=c),run=src=>vm.runInContext(src,ctx);
 const team=[{id:'a',name:'จิ้งจอก',readyAt:0}];
 ctx.state={team:petView({team},0)};
 run("token='local';snapshot=state;renderTeam(snapshot.team)");
 ui.petCompare.onclick();
 assert.equal(ui.compareEmpty.hidden,false);
 assert.equal(ui.compareBody.hidden,true);
 team.push({id:'b',name:'มังกร',readyAt:0});
 ctx.state.team=petView({team},0);
 run('renderTeam(snapshot.team)');
 assert.ok(ui.compareEmpty.hidden&&!ui.compareBody.hidden);
 assert.deepEqual([ui.compareLeft.value,ui.compareRight.value],['a','b']);
});

test('HTTP naming an inactive mount and restoring its species preserves the original skill and animal',async t=>{
 const server=createServer();
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 let ctx;
 const ui=client('http://127.0.0.1:'+server.address().port,c=>ctx=c);
 const run=src=>vm.runInContext(src,ctx);
 t.after(async()=>{ui.exit.onclick();await new Promise(r=>server.close(r))});
 ui.login.value='nameui';ui.pass.value='demo-only';
 await ui.join.onsubmit({preventDefault(){},submitter:{value:'register'}});
 await ui.grid.children[0].onclick();
 ui.hero.value='Keeper';ui.gender.value='หญิง';
 await ui.make.onsubmit({preventDefault(){}});
 await ui.grid.children[0].onclick();
 await waitFor(()=>ui.team.children.length===3);
 const horse=run('snapshot.team[2].id');
 ui.petNames.open=true;ui.petNames.ontoggle();
 ui.nameTarget.value=horse;ui.nameTarget.onchange();
 ui.petNickname.value='   ม้า   น้ำ  ';
 ui.saveName.onclick();
 assert.ok(ui.saveName.disabled);
 assert.deepEqual(structuredClone(run('pendingSkill')),{type:'petName',nickname:'ม้า น้ำ',petId:horse,previous:''});
 assert.doesNotMatch(summonButton(ui,2).textContent,/ม้า น้ำ/);
 summonButton(ui,0).onclick();
 await waitFor(()=>ui.companionName.textContent==='เขี้ยวคู่');
 assert.match(ui.nameTarget.children[2].textContent,/3 · ม้า น้ำ · ม้า/);
 assert.equal(ui.nameTarget.value,horse);
 assert.equal(ui.petNickname.value,'ม้า น้ำ');
 assert.match(summonButton(ui,2).textContent,/ม้า น้ำ\nม้า Lv/);
 ui.petCompare.onclick();
 ui.compareRight.value=horse;ui.compareRight.onchange();
 assert.equal(ui.compareNameRight.textContent,'ม้า น้ำ · ม้า');
 assert.equal(ui.compareStatusLeft.textContent,'เรียกอยู่');
 assert.equal(ui.companionName.textContent,'เขี้ยวคู่');
 ui.companions.onclick();
 assert.equal(ui.restoreName.disabled,false);
 summonButton(ui,2).onclick();
 await waitFor(()=>ui.companionName.textContent==='เกราะอาชา');
 assert.match(ui.petInfo.textContent,/ม้า น้ำ · ม้า/);
 assert.match(ui.petPotion['aria-label'],/ม้า น้ำ/);
 ui.restoreName.onclick();
 assert.deepEqual(structuredClone(run('pendingSkill')),{type:'petName',nickname:null,petId:horse,previous:'ม้า น้ำ'});
 await waitFor(()=>ui.petNickname.value==='');
 assert.equal(ui.companionName.textContent,'เกราะอาชา');
 assert.doesNotMatch(ui.petInfo.textContent,/ม้า น้ำ/);
 assert.ok(ui.restoreName.disabled);
 ui.petCompare.onclick();
 assert.equal(ui.compareRight.value,horse);
 assert.equal(ui.compareNameRight.textContent,'ม้า');
 assert.equal(ui.compareStatusRight.textContent,'เรียกอยู่');
});

test('name editor preserves Thai drafts, distinguishes resting duplicates and pins a retry to the original ID',()=>{
 let ctx;
 const ui=client('',c=>ctx=c),run=src=>vm.runInContext(src,ctx);
 ctx.state={team:[{id:'a',name:'หมาป่า',active:true},{id:'b',name:'หมาป่า',wait:180,nickname:'น้อง'}]};
 run("token='local';snapshot=state;renderTeam(snapshot.team)");
 assert.match(ui.nameTarget.children[0].textContent,/1 · หมาป่า/);
 assert.equal(summonButton(ui,1)['data-number'],'2');
 assert.match(summonButton(ui,1)['aria-label'],/^2 · น้อง/);
 ui.petNickname.value='ปุกปุย';
 ctx.state.team[1].wait--;
 run('renderTeam(snapshot.team)');
 assert.equal(ui.petNickname.value,'ปุกปุย');
 ui.petNickname.onkeydown({key:'Enter',isComposing:true});
 assert.equal(run('pendingSkill'),null);
 ui.saveName.onpointerdown();
 ui.nameTarget.value='b';ui.nameTarget.onchange();
 assert.equal(ui.petNickname.value,'น้อง');
 ui.petNickname.value='ปุกปุย';
 ui.saveName.onclick({detail:1});
 assert.equal(run('pendingSkill'),null);
 for(const value of ['  ','<b>','z'.repeat(17)]){
   ui.petNickname.value=value;ui.saveName.onclick();
   assert.equal(run('pendingSkill'),null);
   assert.match(ui.nameResult.textContent,/1–16/);
 }
 ui.petNickname.value='ปุกปุย';
 ui.petNickname.onkeydown({key:'Enter',preventDefault(){}});
 const command={type:'petName',petId:'b',previous:'น้อง',nickname:'ปุกปุย'};
 assert.deepEqual(structuredClone(run('durable({skill:pendingSkill}).skill')),command);
 run('pendingSkill=null;finishName(snapshot)');
 assert.equal(ui.saveName.disabled,false);
 assert.match(ui.nameResult.textContent,/ลองอีกครั้ง/);
 assert.equal(ui.petNickname.value,'ปุกปุย');
 assert.match(summonButton(ui,1).textContent,/น้อง/);
});

test('pet auto skills use the active pet, wait for HTTP confirmation and preserve eight player slots',async t=>{
 const server=createServer();
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 let ctx;
 const c=client('http://127.0.0.1:'+server.address().port,context=>ctx=context);
 const run=code=>vm.runInContext(code,ctx);
 t.after(async()=>{c.exit.onclick();await new Promise(r=>server.close(r))});
 c.login.value='petui';c.pass.value='demo-only';
 await c.join.onsubmit({preventDefault(){},submitter:{value:'register'}});
 await c.grid.children[0].onclick();
 c.hero.value='Keeper';c.gender.value='หญิง';
 await c.make.onsubmit({preventDefault(){}});
 await c.grid.children[0].onclick();
 await waitFor(()=>c.team.children.length===3);
 assert.ok(c.companionCard.hidden);
 const before=c.hotbar.children.map(b=>b['data-skill']),mp=c.mana.textContent;
 assert.equal(before.length,8);
 summonButton(c,0).onclick();
 await waitFor(()=>c.companionName.textContent==='เขี้ยวคู่');
 assert.equal(c.companionCard.hidden,false);
 assert.equal(c.companionCooldown.textContent,'คูลดาวน์ 8 วิ');
 assert.equal(c.petAuto.textContent,'เปิดสกิลอัตโนมัติ');
 assert.equal(c.petAuto['aria-checked'],'false');
 const stale=c.petAuto.onclick;
 c.petAuto.onclick();
 assert.equal(c.petAuto['aria-checked'],'false');
 assert.deepEqual(structuredClone(run('pendingSkill')),
   {type:'petAuto',petId:run('snapshot.team[0].id'),enabled:true});
 await waitFor(()=>c.petAuto['aria-checked']==='true');
 assert.equal(c.companionStatus.textContent,'พร้อมใช้');
 assert.equal(c.petAuto.textContent,'ปิดสกิลอัตโนมัติ');
 stale();
 assert.equal(run('pendingSkill'),null);
 summonButton(c,1).onclick();
 c.petAuto.onclick();
 assert.equal(run('pendingSkill'),null);
 c.petAuto.onpointerdown();
 await waitFor(()=>c.companionName.textContent==='แสงหิ่งห้อย');
 assert.equal(c.petAuto['aria-checked'],'false');
 c.petAuto.onclick({detail:1});
 assert.equal(run('pendingSkill'),null);
 stale();
 assert.equal(run('pendingSkill'),null);
 summonButton(c,2).onclick();
 await waitFor(()=>c.companionName.textContent==='เกราะอาชา');
 assert.match(c.companionRole.textContent,/สัตว์ขี่/);
 summonButton(c,0).onclick();
 await waitFor(()=>c.companionName.textContent==='เขี้ยวคู่');
 assert.equal(c.petAuto['aria-checked'],'true');
 c.petAuto.onclick();
 await waitFor(()=>c.petAuto['aria-checked']==='false');
 assert.deepEqual(c.hotbar.children.map(b=>b['data-skill']),before);
 assert.equal(c.mana.textContent,mp);
 summonButton(c,0).onclick();
 await waitFor(()=>c.companionCard.hidden);
 assert.equal(c.petAuto.disabled,true);
 assert.equal(c.petAuto.onclick,null);
 assert.equal(c.companionName.textContent,'');
});

test('pet modes await the server and changing the pickup filter never switches a pet or skill',async t=>{
 const server=createServer();
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 let ctx;
 const ui=client('http://127.0.0.1:'+server.address().port,context=>ctx=context);
 const run=src=>vm.runInContext(src,ctx);
 t.after(async()=>{ui.exit.onclick();await new Promise(r=>server.close(r))});
 ui.login.value='modeui';ui.pass.value='demo-only';
 await ui.join.onsubmit({preventDefault(){},submitter:{value:'register'}});
 await ui.grid.children[0].onclick();
 ui.hero.value='Keeper';ui.gender.value='หญิง';
 await ui.make.onsubmit({preventDefault(){}});
 await ui.grid.children[0].onclick();
 await waitFor(()=>ui.team.children.length===3);
 assert.equal(ui.petModes.hidden,true);
 const mode=name=>ui['petMode-'+name];
 const selected=name=>mode(name)['aria-pressed']==='true';
 summonButton(ui,0).onclick();
 await waitFor(()=>selected('auto'));
 assert.equal(ui.petModes.hidden,false);
 mode('auto').onclick();
 assert.equal(run('pendingSkill'),null);
 mode('assist').onclick();
 mode('guard').onclick();
 ui.petAuto.onclick();
 assert.equal(selected('auto'),true);
 assert.deepEqual(structuredClone(run('pendingSkill')),
   {type:'petMode',petId:run('snapshot.team[0].id'),mode:'assist'});
 await waitFor(()=>selected('assist'));
 assert.match(ui.petModeHint.textContent,/เป้าหมายหลัก.*6/);
 ui.petAuto.onclick();
 await waitFor(()=>ui.petAuto['aria-checked']==='true');
 mode('gather').onclick();
 await waitFor(()=>selected('gather'));
 assert.equal(ui.petAuto.disabled,true);
 assert.equal(ui.petAuto['aria-checked'],'true');
 assert.equal(ui.companionStatus.textContent,'พักอยู่');
 assert.match(ui.petFilterHint.textContent,/เลือกระดับ/);
 assert.equal(ui.petFilter.value,'0');
 ui.petFilter.value='3';ui.petFilter.onchange();
 await waitFor(()=>ui.petFilterHint.textContent==='');
 assert.equal(run('bag.petMin'),3);
 ui.auto.checked=true;ui.auto.onchange();
 await waitFor(()=>ui.petFilterHint.textContent.includes('ทุกระดับ'));
 assert.equal(selected('gather'),true);
 assert.equal(ui.petFilter.value,'3');
 mode('guard').onclick();
 await waitFor(()=>selected('guard'));
 assert.equal(ui.petAuto.disabled,false);
 assert.equal(ui.petAuto['aria-checked'],'true');
 summonButton(ui,0).onclick();
 await waitFor(()=>ui.petModes.hidden);
 assert.equal(mode('guard').onclick,null);
});

test('a stale pet mode press cannot affect another pet and retries keep the original choice only',()=>{
 let ctx;
 const ui=client('',c=>ctx=c);
 const run=src=>vm.runInContext(src,ctx);
 const active=id=>{
   ctx.state={team:[{id,active:true}],companion:{petId:id,key:'fox',mode:'auto',enabled:true,cooldown:10,wait:3}};
   run("token='local';snapshot=state;renderCompanion(snapshot)");
 };
 active('a');
 const button=ui['petMode-guard'],old=button.onclick;
 button.onpointerdown();
 active('b');
 old();
 button.onclick({detail:1});
 assert.equal(run('pendingSkill'),null);
 button.onclick();
 const expected={type:'petMode',petId:'b',mode:'guard'};
 assert.deepEqual(structuredClone(run('pendingSkill')),expected);
 run("retry={command:durable({seq:9,skill:pendingSkill,attack:true})};pendingSkill=null");
 assert.deepEqual(structuredClone(run('retry.command.skill')),expected);
 assert.equal(run('retry.command.attack'),undefined);
 ui['petMode-assist'].onclick();
 ui.petAuto.onclick();
 assert.equal(run('pendingSkill'),null);
 run('retry=null;renderTeam(state.team)');
 button.onclick();
 summonButton(ui,0).onclick();
 assert.equal(run('pendingSkill'),null);
 button.onclick();
 assert.equal(run('pendingSkill'),null);
});

test('pet care controls use a real bottle from the team or bag and the confirmed threshold follows the mount',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'fd-care-')),path=join(dir,'world.sqlite');
 const db=storage(path);
 await db.auth({login:'petcare',password:'demo-only'},true);
 db.create('petcare',{slot:0,gender:'หญิง',name:'Caretaker'});
 const hero=db.load('petcare',0);
 hero.team[0].hp=hero.team[2].hp=4;
 hero.bag.slots[0]={...petPotion,id:'first'};
 hero.bag.slots[6]={...petPotion,id:'second'};
 db.save(hero);db.close();
 const server=createServer(path);
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 let ctx;
 const ui=client('http://127.0.0.1:'+server.address().port,c=>ctx=c);
 const run=src=>vm.runInContext(src,ctx);
 t.after(async()=>{ui.exit.onclick();await new Promise(r=>server.close(r));rmSync(dir,{recursive:true})});
 ui.login.value='petcare';ui.pass.value='demo-only';
 await ui.join.onsubmit({preventDefault(){},submitter:{value:'login'}});
 await ui.grid.children[0].onclick();
 await waitFor(()=>ui.team.children.length===3);
 assert.equal(ui.petCare.hidden,true);
 assert.ok(ui.stock.children.some(b=>/ยาฟื้น HP สัตว์.*20 HP.*8 Gold/.test(b.textContent)));
 assert.equal(ui.bagSlots.children[0]['data-stack'],'2');
 ui.bagSlots.children[0].onclick();
 assert.equal(ui.use.disabled,true);
 summonButton(ui,2).onclick();
 await waitFor(()=>ui.petCare.hidden===false);
 assert.match(ui.petStock.textContent,/2 ขวด/);
 assert.match(ui.petRest.textContent,/พักฟื้น.*3 HP/);
 assert.equal(ui.autoPotion.value,'0');
 ui.autoPotion.value='40';ui.autoPotion.onchange();
 assert.equal(ui.autoPotion.value,'0');
 assert.deepEqual(structuredClone(run('pendingSkill')),{type:'petCare',threshold:40,petId:hero.team[2].id});
 await waitFor(()=>ui.autoPotion.value==='40');
 ui.petPotion.onclick();
 assert.deepEqual(structuredClone(run('order')),{type:'petPotion',from:0,id:'first',version:run('revision'),petId:hero.team[2].id});
 await waitFor(()=>ui.petStock.textContent.includes('1 ขวด'));
 assert.equal(run('snapshot.team[2].hp'),24);
 assert.equal(ui.petPotion.disabled,true);
 assert.match(ui.use.textContent,/รอ .* วิ/);
 summonButton(ui,0).onclick();
 await waitFor(()=>ui.autoPotion.value==='0'&&!ui.use.disabled);
 assert.match(ui.use.textContent,/หมาป่า/);
 ui.use.onclick();
 assert.deepEqual(structuredClone(run('order')),{type:'petPotion',from:0,id:'second',version:run('revision'),petId:hero.team[0].id});
 await waitFor(()=>ui.petStock.textContent.includes('0 ขวด'));
 assert.equal(run('snapshot.team[0].hp'),24);
 assert.equal(ui.use.hidden,true);
 assert.match(ui.petMedicine.textContent,/ร้าน NPC/);
 summonButton(ui,2).onclick();
 await waitFor(()=>ui.autoPotion.value==='40');
 summonButton(ui,2).onclick();
 await waitFor(()=>ui.petCare.hidden);
 assert.equal(ui.autoPotion.disabled,true);
 assert.equal(ui.autoPotion.onchange,null);
 assert.equal(ui.petStock.textContent,'');
});

test('pet care does not redirect stale taps, replay a new preference or consume a listed bottle',()=>{
 let ctx;
 const ui=client('',c=>ctx=c);
 const run=src=>vm.runInContext(src,ctx);
 ctx.bottles=[{...petPotion,id:'listed'},{...petPotion,id:'free'}];
 run(`token='local';bag={slots:bottles};selected=0;revision=8;
   market={stores:[{seller:'self',items:[{item:bottles[0]}]}]}`);
 function activate(id){
   ctx.state={self:'self',world:{map:'town'},team:[{id,active:true,hp:5,maxHP:35}],
     companion:{petId:id,key:'wolf',mode:'gather',wait:0,cooldown:8,autoPotion:30,restWait:4}};
   run('snapshot=state;renderCompanion(snapshot)');
 }
 activate('a');
 assert.match(ui.petStock.textContent,/1 ขวด/);
 assert.match(ui.petRest.textContent,/4 วิ.*4 HP/);
 assert.equal(ui.use.disabled,true);
 assert.equal(ui.autoPotion.disabled,false);
 const stale=ui.autoPotion.onchange;
 ui.autoPotion.onpointerdown();ui.petPotion.onpointerdown();
 activate('b');
 ui.autoPotion.value='60';stale();ui.autoPotion.onchange();
 ui.petPotion.onclick({detail:1});
 assert.equal(run('pendingSkill'),null);
 assert.equal(run('order'),null);
 assert.equal(ui.autoPotion.value,'30');
 ui.autoPotion.value='0';ui.autoPotion.onchange();
 run('retry={command:durable({skill:pendingSkill})};pendingSkill=null');
 assert.deepEqual(structuredClone(run('retry.command.skill')),{type:'petCare',petId:'b',threshold:0});
 ui.autoPotion.value='90';ui.autoPotion.onchange();
 assert.equal(run('pendingSkill'),null);
 run('retry=null;state.trade={};renderCompanion(state)');
 assert.equal(ui.petPotion.disabled,true);
 run('state.trade=null;renderCompanion(state)');
 ui.petPotion.onpointerdown();
 run('revision++;renderCompanion(state)');
 ui.petPotion.onclick({detail:1});
 assert.equal(run('order'),null);
 ui.petPotion.onclick();
 assert.deepEqual(structuredClone(run('order')),{type:'petPotion',from:1,id:'free',petId:'b',version:9});
 run('renderTeam(state.team)');
 summonButton(ui,0).onclick();
 assert.equal(run('order'),null);
 ui.petPotion.onclick();
 assert.equal(run('order'),null);
});

test('solo companion mode selection persists for its mount and restores after another summon',async t=>{
 const {createSolo}=await import('../play/solo.js');
 let data=null;
 const solo=createSolo({getItem:()=>data,setItem:(_,value)=>{data=value}});
 const ui=client('',null,solo);
 t.after(()=>ui.exit.onclick());
 await waitFor(()=>ui.team.children.length===3);
 summonButton(ui,2).onclick();
 await waitFor(()=>ui.companionName.textContent==='เกราะอาชา');
 ui['petMode-gather'].onclick();
 await waitFor(()=>ui['petMode-gather']['aria-pressed']==='true');
 assert.deepEqual(JSON.parse(data).hero.team.map(p=>p.mode??'auto'),['auto','auto','gather']);
 assert.match(ui.petFilterHint.textContent,/ทุกระดับ/);
 summonButton(ui,1).onclick();
 await waitFor(()=>ui['petMode-auto']['aria-pressed']==='true');
 assert.equal(ui['petMode-gather']['aria-pressed'],'false');
 summonButton(ui,2).onclick();
 await waitFor(()=>ui['petMode-gather']['aria-pressed']==='true');
 assert.equal(ui.petAuto.disabled,true);
});

test('dragon role follows target restrictions while a countdown keeps the same mode buttons',()=>{
 let ctx;
 const ui=client('',c=>ctx=c);
 const skill={petId:'d',key:'dragon',mode:'auto',enabled:true,cooldown:12,wait:10};
 ctx.state={team:[{id:'d',active:true}],companion:skill};
 const render=()=>vm.runInContext('snapshot=state;renderCompanion(state)',ctx);
 for(const [mode,role] of [['auto','โจมตีหมู่'],['guard','โจมตีเดี่ยว'],['assist','โจมตีเดี่ยว'],['gather','พักสกิล']]){
   skill.mode=mode;render();
   assert.equal(ui.companionRole.textContent,role);
   const choice=ui['petMode-guard'].onclick;
   skill.wait--;render();
   assert.equal(ui['petMode-guard'].onclick,choice);
 }
 assert.equal(ui.companionStatus.textContent,'พักอยู่ · เหลือ 6 วิ');
});

test('solo companion switch saves the selected mount preference in the local character',async t=>{
 const {createSolo}=await import('../play/solo.js');
 let data=null;
 const store={getItem:()=>data,setItem:(_,value)=>{data=value}};
 const solo=createSolo(store,message=>assert.fail(message));
 const ui=client('',null,solo);
 t.after(()=>ui.exit.onclick());
 await waitFor(()=>ui.team.children.length===3);
 summonButton(ui,2).onclick();
 await waitFor(()=>ui.companionName.textContent==='เกราะอาชา');
 assert.equal(ui.petAuto['aria-checked'],'false');
 ui.petAuto.onclick();
 await waitFor(()=>ui.petAuto['aria-checked']==='true');
 assert.deepEqual(JSON.parse(data).hero.team.map(p=>!!p.autoSkill),[false,false,true]);
});

test('solo shows the saved mount bond, next bonus only, and a fresh pet on switch',async t=>{
 const {createSolo}=await import('../play/solo.js');
 let data=null;
 const store={getItem:()=>data,setItem:(_,value)=>{data=value}};
 createSolo(store).close();
 const saved=JSON.parse(data);
 saved.hero.team[2].bond=49;
 data=JSON.stringify(saved);
 const ui=client('',null,createSolo(store,message=>assert.fail(message)));
 t.after(()=>ui.exit.onclick());
 await waitFor(()=>ui.team.children.length===3);
 assert.equal(ui.petBond.hidden,true);
 summonButton(ui,2).onclick();
 await waitFor(()=>ui.companionName.textContent==='เกราะอาชา');
 assert.equal(ui.bondRank.textContent,'ความผูกพัน 3 · ไว้ใจ');
 assert.deepEqual([ui.bondProgress.value,ui.bondProgress.max],[49,50]);
 assert.match(ui.bondBonus.textContent,/HP สูงสุด \+2 · โจมตี \+1/);
 assert.match(ui.bondNext.textContent,/อีก 1 แต้ม.*สนิทสนม.*HP สูงสุด \+3$/);
 summonButton(ui,0).onclick();
 await waitFor(()=>ui.companionName.textContent==='เขี้ยวคู่');
 assert.equal(ui.bondRank.textContent,'ความผูกพัน 1 · เริ่มรู้จัก');
 assert.equal(ui.bondBonus.textContent,'');
 assert.deepEqual([ui.bondProgress.value,ui.bondProgress.max],[0,5]);
 summonButton(ui,0).onclick();
 await waitFor(()=>ui.petBond.hidden);
 assert.equal(ui.bondRank.textContent,'');
});

test('bond follows owner-only updates, reaches a full bar and clears on stale or legacy frames',()=>{
 let ctx;
 const ui=client('',c=>ctx=c),render=()=>vm.runInContext('snapshot=state;renderCompanion(state)',ctx);
 const final={points:100,name:'คู่ใจ',maxHP:5,attack:2};
 const skill={petId:'w',key:'wolf',mode:'auto',wait:2,cooldown:8,
   bond:{rank:4,name:'สนิทสนม',points:96,maxHP:5,attack:1,next:final}};
 ctx.state={team:[{id:'w',active:true}],companion:skill};
 render();
 const toggle=ui.petAuto.onclick;
 assert.equal(ui.petBond.hidden,false);
 assert.equal(ui.bondHint.hidden,false);
 assert.match(ui.bondNext.textContent,/อีก 4 แต้ม.*คู่ใจ.*โจมตี \+1$/);
 skill.bond.points++;skill.wait--;render();
 assert.equal(ui.bondPoints.textContent,'97/100 แต้ม');
 assert.equal(ui.bondProgress.value,97);
 skill.bond={...final,rank:5,next:null};
 render();
 assert.equal(ui.bondRank.textContent,'ความผูกพัน 5 · คู่ใจ');
 assert.equal(ui.bondPoints.textContent,'100 แต้ม · สูงสุด');
 assert.equal(ui.bondProgress.value,ui.bondProgress.max);
 assert.match(ui.bondBonus.textContent,/HP สูงสุด \+5 · โจมตี \+2/);
 assert.equal(ui.bondNext.textContent,'');
 assert.equal(ui.bondHint.hidden,true);
 assert.equal(ui.petAuto.onclick,toggle);
 const clear=()=>{
   assert.equal(ui.petBond.hidden,true);
   assert.equal(ui.bondProgress.value,0);
   for(const key of ['bondRank','bondPoints','bondBonus','bondNext'])assert.equal(ui[key].textContent,'');
 };
 skill.petId='other';render();clear();
 skill.petId='w';render();
 delete skill.bond;render();clear();
 assert.equal(ui.companionCard.hidden,false);
 skill.bond={...final,rank:5,next:null};render();
 vm.runInContext('exit(false)',ctx);clear();
});

test('companion mastery updates on a cast and level-up without rebinding the auto switch',()=>{
 let ctx;
 const ui=client('',context=>ctx=context);
 const render=()=>vm.runInContext('snapshot=state;renderCompanion(state)',ctx);
 const skill={petId:'fire',key:'dragon',name:'ลมหายใจเพลิง',description:'150%',
   enabled:true,cooldown:12,wait:0,level:1,xp:1,goal:3};
 ctx.state={companion:skill,team:[{id:'fire',active:true}]};
 render();
 const toggle=ui.petAuto.onclick;
 assert.equal(ui.companionMastery.hidden,false);
 assert.equal(ui.companionLevel.textContent,'สกิล Lv. 1');
 assert.match(ui.companionNext.textContent,/เป้าหมายหลัก \+1/);
 Object.assign(skill,{xp:2,wait:12});
 render();
 assert.equal(ui.companionUses.textContent,'ใช้สำเร็จ 2/3 ครั้ง');
 assert.equal(ui.companionTraining.max,3);
 assert.equal(ui.companionTraining.value,2);
 assert.equal(ui.companionReady.value,0);
 Object.assign(skill,{level:2,xp:0,goal:5,description:'150% +1'});
 render();
 assert.equal(ui.companionLevel.textContent,'สกิล Lv. 2');
 assert.equal(ui.companionTraining.max,5);
 assert.equal(ui.companionTraining.value,0);
 assert.equal(ui.companionDescription.textContent,skill.description);
 assert.equal(ui.petAuto.onclick,toggle);
});

test('mastery follows the individual pet and clears for recall or older snapshots',()=>{
 let ctx;
 const ui=client('',context=>ctx=context);
 const render=()=>vm.runInContext('snapshot=state;renderCompanion(state)',ctx);
 for(const [id,key,bonus] of [['a','wolf',/ดาเมจ \+1/],['b','fox',/ฟื้น HP/],['c','horse',/เกราะ/]]){
   ctx.state={team:[{id,active:true}],companion:{petId:id,key,cooldown:10,wait:0,level:2,xp:3,goal:5}};
   render();
   assert.equal(ui.companionReady.hidden,true);
   assert.equal(ui.companionMastery.hidden,false);
   assert.match(ui.companionNext.textContent,bonus);
 }
 ctx.state={team:[{id:'d',active:true}],companion:{petId:'d',key:'horse',cooldown:14,wait:0,level:1,xp:0,goal:3}};
 render();
 assert.equal(ui.companionUses.textContent,'ใช้สำเร็จ 0/3 ครั้ง');
 delete ctx.state.companion.goal;
 render();
 assert.equal(ui.companionMastery.hidden,true);
 assert.equal(ui.companionLevel.textContent,'');
 assert.equal(ui.companionCard.hidden,false);
 Object.assign(ctx.state.companion,{goal:3,xp:2});
 render();
 ctx.state.companion=null;
 render();
 assert.equal(ui.companionMastery.hidden,true);
 assert.equal(ui.companionTraining.value,0);
 assert.equal(ui.companionNext.textContent,'');
 assert.equal(ui.companionUses.textContent,'');
});

test('companion countdowns keep the same switch and reflect guard expiry even when auto is off',()=>{
 let ctx;
 const ui=client('',context=>ctx=context);
 const run=code=>vm.runInContext(code,ctx);
 const skill={petId:'pony',key:'horse',name:'เกราะอาชา',description:'รับดาเมจให้ผู้ขี่',
   enabled:true,cooldown:14,wait:11,guard:9,guardSeconds:5};
 ctx.state={companion:skill,team:[{id:'pony',active:true}]};
 run("token='local';snapshot=state;renderCompanion(state)");
 const toggle=ui.petAuto.onclick;
 assert.equal(ui.companionReady.value,3);
 assert.equal(ui.companionReady.max,14);
 assert.equal(ui.companionGuard.hidden,false);
 assert.equal(ui.companionGuard.textContent,'เกราะอาชา 9 หน่วย · 5 วิ');
 skill.wait--;skill.guardSeconds--;
 run('renderCompanion(state)');
 assert.equal(ui.petAuto.onclick,toggle);
 assert.equal(ui.companionReady.value,4);
 assert.equal(ui.companionStatus.textContent,'เหลือ 10 วิ');
 skill.enabled=false;
 run('renderCompanion(state)');
 assert.equal(ui.companionStatus.textContent,'ปิดอยู่ · เหลือ 10 วิ');
 assert.equal(ui.companionGuard.textContent,'เกราะอาชา 9 หน่วย · 4 วิ');
 assert.ok(ui.companionReady.hidden);
 Object.assign(skill,{guard:0,guardSeconds:0,wait:6});
 run('renderCompanion(state)');
 assert.ok(ui.companionGuard.hidden);
 const old=ui.petAuto.onclick;
 ctx.state.team[0].active=false;
 old();
 assert.equal(run('pendingSkill'),null);
 run('renderCompanion(state)');
 assert.ok(ui.companionCard.hidden);
});

test('smith shows cost and risk, cancellation sends nothing, confirmation targets chosen duplicate',()=>{
  let context;
  const els=client('',ctx=>context=ctx);
  const gear={name:'ดาบไม้',tier:1,slot:'weapon',plus:5,total:{atk:8,def:0},
    offers:{upgrade:{gold:60,chance:80},star:{gold:15,chance:100}}};
  context.state={world:{map:'town'},progress:{gold:200},bagVersion:3,drops:[],
    bag:{slots:[{...gear,id:'main'},{...gear,id:'copy'},{name:'ผลึกน้ำค้าง'}]}};
  const run=src=>vm.runInNewContext(src,context);
  run('snapshot=state;inventory(state)');
  els.bagSlots.children[0].onclick();
  assert.equal(els.smith.hidden,false);
  const buttons=els.forgeTools.children.filter(b=>b.onclick);
  let prompt;
  context.window.confirm=text=>{prompt=text;return false};
  buttons[0].onclick();
  assert.match(prompt,/60 Gold.*80%/);
  assert.match(prompt,/เสียของหลัก/);
  assert.equal(run('order'),null);
  context.window.confirm=()=>true;
  buttons[1].onclick();
  assert.deepEqual(JSON.parse(run('JSON.stringify(order)')),
    {type:'forge',mode:'star',from:0,id:'main',material:'copy',version:3});
  run("state.world.map='field';area(state)");
  assert.equal(els.smith.hidden,true);
});

test('town merchant confirms rare sales, buys and selects the right vault item after travel',()=>{
  let context,prompt;
  const els=client('',ctx=>context=ctx);
  const gear={id:'a',slot:'weapon',name:'ดาบไม้',tier:4,plus:8,total:{atk:14,def:0}};
  context.state={world:{map:'field'},progress:{gold:100},bagVersion:4,drops:[],
    bag:{slots:[gear,null],vault:[{...gear,id:'stored'}]},
    shop:{capacity:80,prices:[36,null],stock:[{sku:'potion',price:10,item:{name:'ยา',heal:25,tier:1}}]}};
  const run=src=>vm.runInNewContext(src,context);
  run('snapshot=state;inventory(state);area(state)');
  assert.equal(els.commerce.hidden,true);
  run("state.world.map='town';area(state)");
  assert.equal(els.commerce.hidden,false);
  els.bagSlots.children[0].onclick();
  context.window.confirm=text=>{prompt=text;return false};
  els.sell.onclick();
  assert.match(prompt,/⚠.*\n.*ดาบไม้.*\n.*36 Gold/);
  assert.equal(run('order'),null);
  context.window.confirm=()=>true;
  els.sell.onclick();
  assert.equal(run('order.confirm && order.price'),36);
  run('order=null');
  els.deposit.onclick();
  assert.equal(run('order.type'), 'deposit');
  run('order=null');
  els.vaultList.children[0].onclick();
  assert.equal(run('order.id'),'stored');
  run('order=null');
  els.stock.children[0].onclick();
  assert.equal(run('order.sku'),'potion');
  run("order=null;state.world.map='field';area(state)");
  assert.equal(els.commerce.hidden,true);
});

test('two HTTP clients move a crystal through direct trade, a stall and the offline marketplace',async t=>{
  const {storage}=await import('./stable.mjs');
  const {mkdtempSync,rmSync}=await import('node:fs');
  const {tmpdir}=await import('node:os');
  const {join}=await import('node:path');
  const dir=mkdtempSync(join(tmpdir(),'fd-trade-')),path=join(dir,'db');
  const db=storage(path);
  for(const login of ['alice','bob']){
    await db.auth({login,password:'demo-only'},true);
    db.create(login,{slot:0,name:login,gender:'หญิง'});
    const h=db.load(login,0);
    if(login==='alice')h.bag.slots[0]={id:'crystal',name:'ผลึกน้ำค้าง',tier:2,icon:'💎'};
    else h.info.gold=60;
    db.save(h);
  }
  db.close();
  const server=createServer(path);
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const base='http://127.0.0.1:'+server.address().port;
  const prompts=[];
  const inspect=ctx=>{ctx.window.confirm=text=>{prompts.push(text);return true}};
  const a=client(base,inspect),b=client(base,inspect);
  t.after(async()=>{
    a.exit.onclick();b.exit.onclick();
    await new Promise(r=>server.close(r));
    rmSync(dir,{recursive:true});
  });
  for(const [c,login] of [[a,'alice'],[b,'bob']]){
    c.login.value=login;c.pass.value='demo-only';
    await c.join.onsubmit({preventDefault(){},submitter:{value:'login'}});
    await c.grid.children[0].onclick();
  }
  await waitFor(()=>a.tradeActions.children.length===1);
  a.tradeActions.children[0].onclick();
  await waitFor(()=>b.tradeActions.children.length===2);
  b.tradeActions.children[0].onclick();
  await waitFor(()=>a.tradeItems.children.length===1);
  a.tradeItems.children[0].onclick();
  await waitFor(()=>b.receive.textContent?.includes('ผลึกน้ำค้าง'));
  b.tradeGold.value='35';b.offerGold.onclick();
  await waitFor(()=>a.receive.textContent.includes('35 Gold'));
  assert.equal(a.tradeBalance.textContent,'หลังแลกจะมี 35 Gold');
  assert.equal(b.tradeBalance.textContent,'หลังแลกจะมี 25 Gold');
  a.approveTrade.onclick();
  await waitFor(()=>b.receive.textContent.includes('ยืนยันแล้ว'));
  b.approveTrade.onclick();
  await waitFor(()=>a.gold.textContent==='35 Gold'&&b.gold.textContent==='25 Gold');
  assert.equal(prompts.length,2);
  assert.match(prompts[0],/ผลึกน้ำค้าง.*\n.*\n.*\n35 Gold/);
  assert.equal(b.bagSlots.children[0].textContent,'💎');
  assert.equal(a.bagSlots.children[0].textContent,'1');
  const saved=storage(path);
  try{
    assert.equal(saved.load('bob',0).bag.slots[0].id,'crystal');
    assert.equal(saved.load('alice',0).info.gold,35);
    b.bagSlots.children[0].onclick();
    assert.equal(b.openShop.hidden,false);
    b.openShop.onclick();
    assert.equal(b.myShop.open,true);
    b.askPrice.value='20';
    b.listItem.onclick();
    await waitFor(()=>a.browse.children.length===1);
    assert.match(a.browse.children[0].children[0].textContent,/bob/);
    a.browse.children[0].children[1].onclick();
    await waitFor(()=>a.gold.textContent==='15 Gold'&&b.gold.textContent==='45 Gold');
    assert.equal(a.browse.children.length,0);
    assert.match(a.receipts.children[0].textContent,/ซื้อจาก bob.*-20 Gold/);
    assert.match(b.receipts.children[0].textContent,/ขายให้ alice.*\+20 Gold/);
    assert.equal(saved.load('alice',0).bag.slots[0].id,'crystal');
    assert.equal(saved.load('bob',0).bag.slots[0],null);
    assert.equal(saved.load('alice',0).bag.receipts[0].key,saved.load('bob',0).bag.receipts[0].key);
    a.bagSlots.children[0].onclick();
    assert.equal(a.exOpen.hidden,false);
    a.exOpen.onclick();
    a.exPrice.value='25';a.exList.onclick();
    b.exchange.open=true;
    b.exQuery.value='ผลึก';b.exQuery.oninput();
    b.exTier.value='2';b.exTier.onchange();
    await waitFor(()=>b.exOffers.children.length===1);
    assert.match(b.exOffers.children[0].textContent,/ผลึกน้ำค้าง.*25 Gold/);
    b.exOffers.children[0].onclick();
    await waitFor(()=>a.exMine.children[0]?.textContent.startsWith('รับเงิน'));
    assert.equal(saved.load('alice',0).info.gold,15);
    a.exMine.children[0].onclick();
    await waitFor(()=>a.gold.textContent==='40 Gold'&&b.gold.textContent==='20 Gold');
    assert.equal(saved.load('alice',0).bag.slots[0],null);
    assert.equal(saved.load('bob',0).bag.slots[0].id,'crystal');
    assert.equal(saved.load('alice',0).info.gold,40);
  }finally{saved.close()}
});

test('two HTTP clients whisper, accept friendship, form a party and see a friend go offline',async t=>{
 const server=createServer();
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const base='http://127.0.0.1:'+server.address().port;
 const a=client(base),b=client(base);
 t.after(async()=>{
   a.exit.onclick();b.exit.onclick();
   await new Promise(r=>server.close(r));
 });
 const event=value=>({preventDefault(){},submitter:{value}});
 for(const [c,name] of [[a,'P1hero'],[b,'P2hero']]){
   c.login.value=name;c.pass.value='demo-only';
   await c.join.onsubmit(event('register'));
   await c.grid.children[0].onclick();
   c.hero.value=name;c.gender.value='หญิง';
   await c.make.onsubmit(event());
   await c.grid.children[0].onclick();
   c.socialPanel.open=true;
 }
 const click=(el,title)=>el.children.find(x=>x.textContent===title).onclick();
 await waitFor(()=>a.localList.children.length===1&&b.localList.children.length===1);
 click(a.localList.children[0],'กระซิบ');
 a.chatText.value='สวัสดี <b>เพื่อน</b>';a.chatSend.onclick();
 await waitFor(()=>b.chatLog.children.length===1);
 assert.match(b.chatLog.children[0].textContent,/กระซิบจาก P1hero.*<b>เพื่อน<\/b>/);
 click(a.localList.children[0],'เพิ่มเพื่อน');
 await waitFor(()=>b.socialRequests.children.length===3);
 click(b.socialRequests,'รับเพื่อน');
 await waitFor(()=>a.friendsTitle.textContent==='เพื่อนออนไลน์ 1/1');
 click(a.partyTools,'สร้างปาร์ตี้');
 await waitFor(()=>a.partyTools.children.length===2);
 await sleep(850);
 click(a.friendsList.children[0],'เชิญเข้าปาร์ตี้');
 await waitFor(()=>b.socialRequests.children.some(x=>x.textContent==='เข้าร่วม'));
 click(b.socialRequests,'เข้าร่วม');
 await waitFor(()=>a.partyTools.children[0].textContent.includes('2/5'));
 b.exit.onclick();
 await waitFor(()=>a.friendsTitle.textContent==='เพื่อนออนไลน์ 0/1');
 assert.match(a.partyTools.children[0].textContent,/1\/5/);
});

test('gear comparison uses upgraded totals and handles an empty slot',()=>{
  client('',ctx=>{
    const item={atk:2,def:0,total:{atk:7,def:2}};
    assert.deepEqual([...ctx.gearDifference(item,null)],[7,2]);
    assert.deepEqual([...ctx.gearDifference(item,{total:{atk:8,def:1}})],[-1,1]);
    assert.deepEqual([...ctx.gearDifference(item,item)],[0,0]);
  });
});
test('bag comparisons include both sides of the sapphire set change without changing the loadout',()=>{
  client('',ctx=>{
    const [ring,armor]=crabGear;
    const both=Object.freeze({ring,armor});
    const preview=ctx.gearPreview;
    assert.match(preview({},'ring',ring).text,/1\/2 · โจมตี \+5 ป้องกัน 0/);
    assert.match(preview({ring},'armor',armor).text,/2\/2 · โจมตี \+2 ป้องกัน \+7/);
    assert.match(preview({armor},'ring',ring).text,/2\/2 · โจมตี \+7 ป้องกัน \+2/);
    assert.match(preview(both,'ring',makeGear(8,1)).text,/เสียโบนัสเซตไพลิน · โจมตี -6 ป้องกัน -2/);
    assert.match(preview(both,'armor',null).text,/ถอดแล้วเสียโบนัสเซตไพลิน · โจมตี -2 ป้องกัน -7/);
    const upgraded=preview(both,'ring',{...ring,total:{atk:8,def:1}});
    assert.equal(upgraded.change,0);
    assert.match(upgraded.text,/โจมตี \+3 ป้องกัน \+1/);
    assert.equal(preview(both,'weapon',makeGear(0,1)).change,0);
  });
});
test('portrait covers every equipment slot and seven weapon types',()=>{
  const html=readFileSync('public/index.html','utf8');
  const slots=[...html.matchAll(/data-part="([^"]+)"/g)].map(m=>m[1]);
  client('',ctx=>assert.deepEqual(slots.sort(),vm.runInNewContext('Object.keys(parts).sort().join(",")',ctx).split(',')));
  assert.match(html,/id="wand"/);
  assert.match(html,/id="blade"/);
  assert.match(html,/id="knife"/);
  assert.match(html,/id="twins"/);
  assert.match(html,/id="greatBlade"/);
  assert.match(html,/id="spearBlade"/);
  assert.match(html,/id="willowBow"/);
});

test('pet window switches tabs and incubates the selected bag egg directly',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'fd-pet-ui-')),path=join(dir,'ui.sqlite');
 const db=storage(path);
 await db.auth({login:'nesttest',password:'demo-only'},true);
 db.create('nesttest',{slot:0,gender:'หญิง',name:'Nest'});
 const hero=db.load('nesttest',0);
 hero.bag.slots[79]={id:'wolf',name:'ไข่หมาป่า',egg:'หมาป่า',minutes:10,icon:'🥚',tier:1};
 db.save(hero);db.close();
 const server=createServer(path);
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 let context;
 const c=client('http://127.0.0.1:'+server.address().port,ctx=>context=ctx);
 t.after(async()=>{c.exit.onclick();await new Promise(r=>server.close(r));rmSync(dir,{recursive:true})});
 c.login.value='nesttest';c.pass.value='demo-only';
 await c.join.onsubmit({preventDefault(){},submitter:{value:'login'}});
 await c.grid.children[0].onclick();
 await waitFor(()=>c.bagTitle.textContent==='กระเป๋า 1/80');
 c.nursery.onclick();assert.ok(c.rosterPane.hidden);assert.equal(c.eggPane.hidden,false);
 context.petItems(null,null);
 assert.match(c.eggItems.children[0].textContent,/ไข่หมาป่า/);
 c.eggItems.children[0].onclick();
 await waitFor(()=>c.hatch.textContent.includes('หมาป่า'));
 assert.equal(c.claim.hidden,true);assert.equal(c.bagTitle.textContent,'กระเป๋า 0/80');
 c.companions.onclick();assert.ok(c.eggPane.hidden);
});

test('workshop tabs filter quotes and reject obsolete selections after travel',()=>{
 let ctx;
 const ui=client('',c=>ctx=c);
 const run=s=>vm.runInNewContext(s,ctx);
 const item={id:'s',name:'ดาบไม้',slot:'weapon',tier:1,plus:7,total:{atk:11,def:2},
   affixes:[{stat:'atk',value:1},{stat:'def',value:2}],
   offers:{upgrade:{gold:80,chance:50},reroll:{gold:30,lockCost:30,chance:100},star:{gold:15,chance:100}}};
 ctx.data={world:{map:'town'},progress:{gold:40},bagVersion:1,drops:[],bag:{slots:[item,{...item,id:'other'}]}};
 run('snapshot=data;inventory(data)');
 ui.bagSlots.children[0].onclick();
 const visible=()=>ui.forgeTools.children.filter(b=>b.onclick&&!b.hidden);
 assert.ok(visible()[0].disabled);
 ui.reroll.onclick();
 assert.deepEqual(visible().map(b=>b.disabled),[false,true,true]);
 ui.star.onclick();
 const btn=visible()[0];
 assert.match(btn.textContent,/ช่อง 2/);
 ctx.window.confirm=()=>true;
 run("data.world.map='field'");
 btn.onclick();
 assert.equal(run('order'),null);
});

test('town filter finds matching stock and clears on tab switch',()=>{
 let ctx;
 const ui=client('',c=>ctx=c);
 const run=s=>vm.runInNewContext(s,ctx);
 ui.stock.children=[{textContent:'ดาบไม้'},{textContent:'ยาฟื้น HP'}];
 ui.townSearch.value=' hp ';
 run('filterGoods()');
 assert.ok(ui.stock.children[0].hidden);
 assert.equal(ui.stock.children[1].hidden,false);
 ui.townSearch.value='xxx';run('filterGoods()');
 assert.equal(ui.noResults.hidden,false);
 ui.townHub.dataset={};
 run("townPage('vaultPanel',false)");
 assert.equal(ui.townSearch.value,'');
 assert.equal(ui.shopPanel.open,false);
 assert.equal(ui.vaultPanel.open,true);
 assert.equal(ui.noResults.hidden,true);
});

test('town selection cannot reuse a previous item price or sell after leaving town',()=>{
 let ctx;
 const ui=client('',c=>ctx=c);
 const run=s=>vm.runInNewContext(s,ctx);
 const item={id:'a',name:'ยา',heal:25,tier:1};
 ctx.state={world:{map:'town'},progress:{gold:20},bagVersion:0,drops:[],
   bag:{slots:[item,null]},shop:{stock:[],prices:[3,null],capacity:80}};
 run('snapshot=state;inventory(state)');
 ui.bagSlots.children[0].onclick();
 run('selectedGoods(bag.slots[0],3,20)');
 ui.exPrice.value=ui.askPrice.value='99';
 run("selectedGoods({id:'b',name:'ยา',heal:25,tier:1},3,20)");
 assert.equal(ui.exPrice.value,'');
 assert.equal(ui.askPrice.value,'');
 run("snapshot.world.map='field'");
 ctx.window.confirm=()=>assert.fail('unexpected confirmation');
 ui.sell.onclick();
 assert.equal(run('order'),null);
});

test('drafts stay with their original chat, stale parties never fall back to public chat',()=>{
 let ctx;
 const ui=client('',context=>ctx=context);
 const run=s=>vm.runInNewContext(s,ctx);
 run("token='local';socialData={friends:[],party:{id:'first'}}");
 ui.chatText.value='map draft';
 ui.partyChat.onclick();
 assert.equal(ui.chatText.value,'');
 ui.chatText.value='team draft';
 run("switchChat({id:'friend',name:'Bob'})");
 assert.equal(ui.chatText.value,'');
 ui.chatText.value='private draft';
 ui.mapChat.onclick();
 assert.equal(ui.chatText.value,'map draft');
 ui.partyChat.onclick();
 assert.equal(ui.chatText.value,'team draft');
 run("socialData.party={id:'second'};targetChat(recipient)");
 assert.ok(ui.chatSend.disabled);
 ui.chatSend.onclick();
 assert.equal(run('socialOrder'),null);
 ui.partyChat.onclick();
 assert.equal(ui.chatText.value,'');
 run("switchChat({id:'friend',name:'Bob'})");
 assert.equal(ui.chatText.value,'private draft');
});

async function partyInMeadow(t,prepareHero,inspect){
 let database;
 const server=createServer(':memory:',(_,db)=>{database=db});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const base='http://127.0.0.1:'+server.address().port;
 function meetingClient(){
   let ctx;
   const c=client(base,context=>{ctx=context});
   inspect?.(ctx);
   const element=ctx.document.createElement;
   ctx.document.createElement=()=>({...element(),append(...nodes){this.children.push(...nodes)}});
   for(const id of ['town','field','meadow','cove'])c['meet-'+id].parentElement={classList:{toggle(){}}};
   c.meetList.replaceChildren=function(...kids){this.children=kids};
   c.meetBox.showModal=function(){this.open=true};
   c.meetBox.close=function(){this.open=false};
   const js=readFileSync('public/meet.js','utf8').replace(/^import .*?;|^export /gm,'');
   vm.runInContext('(()=>{'+js+'\n attachMeeting({installMeet});})()',ctx);
   c.huntScores.replaceChildren=c.meetList.replaceChildren;
   c.rewardList.replaceChildren=c.meetList.replaceChildren;
   c.socialPanel.dataset={page:'messages'};
   const groupTab=ctx.document.createElement('button');
   groupTab.dataset={to:'group'};
   c.socialTabs.append(groupTab);
   vm.runInContext('mountSocial()',ctx);
   c.huntBox.close=c.meetBox.close;
   c.huntBox.showModal=c.meetBox.showModal;
   const hunt=readFileSync('public/hunt.js','utf8').replace(/^import .*?;|^export /gm,'');
   vm.runInContext('(()=>{'+hunt+'\n attachHunt({installHunt});})()',ctx);
   return c;
 }
 const a=meetingClient(),b=meetingClient();
 t.after(async()=>{a.exit.onclick();b.exit.onclick();await new Promise(r=>server.close(r))});
 for(const [c,name] of [[a,'Lead'],[b,'Guest']]){
   c.login.value=name;c.pass.value='demo-only';
   await c.join.onsubmit({preventDefault(){},submitter:{value:'register'}});
   await c.grid.children[0].onclick();
   c.hero.value=name;c.gender.value='หญิง';
   await c.make.onsubmit({preventDefault(){}});
   if(prepareHero){
     const hero=database.load(name.toLowerCase(),0);
     prepareHero(hero,name,database);
     database.save(hero);
   }
   await c.grid.children[0].onclick();
 }
 await waitFor(()=>a.count.textContent==='ผู้เล่น 2'&&b.count.textContent==='ผู้เล่น 2');
 a.meetKey.onclick();b.meetKey.onclick();
 const prompt=()=>a.meetList.children.find(x=>x.textContent==='Guest').children[0];
 assert.equal(prompt().textContent,'ชวนเข้าปาร์ตี้');
 prompt().onclick();
 await waitFor(()=>!b.meetOffer.hidden&&a.meetTeam.textContent==='ปาร์ตี้ 1/5');
 assert.equal(prompt().textContent,'รอตอบรับ');assert.equal(prompt().disabled,true);
 assert.match(b.meetFrom.textContent,/Lead/);
 assert.match(b.meetTime.textContent,/เหลือ (30|29|28) วินาที/);
 assert.equal(b.meetParty.hidden,true);
 b.meetYes.onclick();
 await waitFor(()=>a.meetTeam.textContent==='ปาร์ตี้ 2/5'&&b.meetLeader.textContent.includes('อยู่ใกล้กัน'));
 assert.equal(b.meetOffer.hidden,true);
 a.meetClose.onclick();a.meadow.onclick();
 await waitFor(()=>b.meetRally.hidden===false&&b.meetRally.textContent.includes('ทุ่งแสงจันทร์'));
 assert.equal(b.area.textContent,'เมือง');
 assert.equal(b.meetRally.disabled,false);
 b.meetRally.onclick();
 await waitFor(()=>b.area.textContent==='ทุ่งแสงจันทร์');
 assert.equal(b.meetBox.open,false);
 return {a,b};
}

test('a party kill overtakes a held touch attack over HTTP without replaying it on the next target',async t=>{
 const contexts=[];
 const {a,b}=await partyInMeadow(t,(hero,name)=>{
   if(name==='Guest'){
     hero.info=study(hero.info,'spark').info;
     hero.info.stats.INT=100;
   }
 },ctx=>contexts.push(ctx));
 for(const ui of [a,b]){
   Object.assign(ui.map,{width:960,height:640,getBoundingClientRect:()=>({left:0,top:0,width:960,height:640})});
   ui.map.onclick({clientX:310,clientY:227});
 }
 await waitFor(()=>[a,b].every(ui=>ui.focusName.textContent.includes('60/60')));
 const [ctx]=contexts,send=ctx.fetch,log=[];
 const gate=Promise.withResolvers();
 ctx.fetch=async(path,options)=>{
   if(path.startsWith('/api/sync?')){
     const cmd=JSON.parse(options.body);
     log.push(cmd);
     if(cmd.attack)await gate.promise;
   }
   return send(path,options);
 };
 try{
   a.attack.onpointerdown({pointerId:3,button:0});
   await waitFor(()=>log.some(cmd=>cmd.attack));
   assert.equal(log.at(-1).expectTarget,1);
   assert.equal(log.at(-1).targetLife,1);
   b.hotbar.children[0].onclick();
   await waitFor(()=>b.nearest.disabled);
 }finally{gate.resolve()}
 await waitFor(()=>a.nearest.disabled&&a.attack['data-down']==='false');
 const released=log.length;
 await waitFor(()=>log.length>=released+2);
 assert.equal(log.filter(cmd=>cmd.attack).length,1);
 assert.match(a.focusName.textContent,/เป้าเดิม/);
});

test('two touch clients invite and accept in นัดพบ, see the countdown and choose to follow once',async t=>{
 const {a,b}=await partyInMeadow(t);
 b.meetKey.onclick();assert.equal(b.meetRally.hidden,true);
 a.travel.onclick();
 await waitFor(()=>b.meetRally.textContent.includes('เมือง'));
 assert.equal(b.area.textContent,'ทุ่งแสงจันทร์');
 b.meetClose.onclick();
 assert.equal(b.meetList.children.length,0);assert.equal(b.meetLeader.textContent,'');
});

test('a touch party changes hunting grounds and follows a boss marker in the cove',async t=>{
 const contexts=[];
 const {a,b}=await partyInMeadow(t,null,ctx=>contexts.push(ctx));
 b.meetKey.onclick();
 assert.equal(b['meet-cove'].textContent,'0 คน');
 a.cove.onclick();
 await waitFor(()=>b.meetRally.textContent.includes('อ่าวแก้วคราม'));
 assert.equal(b['meet-cove'].textContent,'1 คน');
 assert.equal(b.area.textContent,'ทุ่งแสงจันทร์');
 b.meetRally.onclick();
 await waitFor(()=>b.area.textContent==='อ่าวแก้วคราม');
 for(const c of [a,b]){
   assert.ok(c.cove.hidden&&c.coveMenu.hidden&&!c.meadow.hidden);
   assert.match(c.bossName.textContent,/ราชันปูไพลิน/);
   assert.equal(c.bossHealth.max,900);
   c.huntKey.onclick();
   assert.match(c.huntTeam.textContent,/อ่าวแก้วคราม/);
 }
 a.huntBoss.onclick();
 await waitFor(()=>b.huntMove.hidden===false);
 assert.match(b.huntName.textContent,/ราชันปูไพลิน/);
 b.huntMove.onclick();
 assert.equal(vm.runInContext('go.map',contexts[1]),'cove');
 await waitFor(()=>b.huntQuick.textContent==='หยุดเดิน');
 a.huntClose.onclick();
 a.meadow.onclick();
 await waitFor(()=>a.area.textContent==='ทุ่งแสงจันทร์');
 assert.match(a.bossName.textContent,/ราชันกวางจันทรา/);
 assert.ok(!a.cove.hidden&&!a.coveMenu.hidden&&a.meadow.hidden);
});

test('two touch clients learn lunar from a protected scroll and consent to teaching in town',async t=>{
 const {a,b}=await partyInMeadow(t,(hero,name,database)=>{
   if(name==='Lead')assert.ok(database.saveRewards([hero],hero.id,Date.now()));
 });
 assert.equal(a.lineageAlert.textContent,'เปิดตำรา Unique');
 assert.equal(b.lineageAlert.hidden,true);
 assert.match(b.lineageState.textContent,/มีผู้ได้รับ/);
 assert.doesNotMatch(b.lineageState.textContent+b.lineageHint.textContent,/Lead/);
 a.lineageAlert.onclick();
 assert.ok(a.spellbook.open&&a.lineageBox.open);
 assert.equal(a.lineageLearn.hidden,false);
 assert.equal(a.library.children.length,0);
 a.lineageLearn.onclick();
 await waitFor(()=>a.lineageTag.textContent.includes('ต้นฉบับ'));
 assert.equal(a.lineageAlert.hidden,true);
 assert.equal(a.lineageTeach.hidden,true);
 assert.match(a.library.children[0].textContent,/จันทราถล่ม.*ต้นฉบับ 100%/);
 for(const c of [a,b])c.travel.onclick();
 await waitFor(()=>!a.lineageTeach.hidden);
 assert.equal(a.lineageOffer.disabled,true);
 assert.equal(a.lineagePeer.children[1].textContent,'Guest');
 a.lineagePeer.value=a.lineagePeer.children[1].value;
 a.lineagePeer.onchange();
 assert.equal(a.lineageOffer.disabled,false);
 a.lineageOffer.onclick();
 await waitFor(()=>!b.lineageAlert.hidden&&!a.lineageReply.hidden);
 assert.match(b.lineageAlert.textContent,/คำเชิญรับวิชา · \d+ วิ/);
 assert.match(b.lineageState.textContent,/Lead/);
 assert.match(b.lineageHint.textContent,/70%.*ถ่ายทอดต่อไม่ได้/);
 assert.match(a.lineageState.textContent,/Guest/);
 assert.equal(a.lineageReply.children[0].textContent,'ยกเลิกคำเชิญ');
 assert.equal(a.lineageTeach.hidden,true);
 b.lineageAlert.onclick();
 assert.ok(b.spellbook.open&&b.lineageBox.open);
 assert.equal(b.library.children.length,0);
 assert.deepEqual(b.lineageReply.children.map(x=>x.textContent),['รับการถ่ายทอด','ปฏิเสธ']);
 b.lineageReply.children[0].onclick();
 await waitFor(()=>b.lineageTag.textContent.includes('ผู้สืบทอด')&&a.lineageState.textContent.includes('วันนี้ถ่ายทอดแล้ว'));
 assert.match(a.lineageState.textContent,/00:00.*เวลาไทย/);
 assert.match(b.lineageState.textContent,/Lead/);
 assert.match(b.lineageHint.textContent,/ถ่ายทอดต่อไม่ได้/);
 assert.match(b.library.children[0].textContent,/จันทราถล่ม.*ผู้สืบทอด 70%/);
 for(const c of [a,b]){
   assert.ok(c.lineageTeach.hidden&&c.lineageReply.hidden&&c.lineageAlert.hidden);
   assert.equal(c.hotbar.children.length,8);
   assert.equal(c.hotbar.children[0]['data-skill'],'lunar');
 }
});

test('lineage prompts preserve focus across countdowns and reject expired or replaced invitations',()=>{
 let ctx;
 const ui=client('',context=>ctx=context);
 const run=code=>vm.runInContext(code,ctx);
 ctx.state={world:{map:'town'}};
 const show=lineage=>{ctx.state.lineage=lineage;run('renderLineage(snapshot)')};
 run("token='local';snapshot=state;socialData={party:{id:'p'}};let clock=0;Date.now=()=>clock");
 show(undefined);
 assert.ok(ui.lineageBox.hidden&&ui.lineageAlert.hidden);
 show({});
 assert.equal(ui.lineageBox.hidden,false);
 assert.match(ui.lineageHint.textContent,/ราชันกวางจันทรา.*5%/);
 const incoming={id:'one',name:'A',remainingMs:30000};
 show({incoming});
 const [accept,decline]=ui.lineageReply.children;
 run('clock=1500');
 show({incoming});
 assert.equal(ui.lineageTime.textContent,'เหลือ 29 วิ');
 assert.equal(ui.lineageReply.children[0],accept);
 show({incoming:{...incoming,id:'two',name:'B'}});
 accept.onclick();
 assert.equal(run('pendingSkill'),null);
 ui.lineageReply.children[1].onclick();
 assert.deepEqual(structuredClone(run('pendingSkill')),{type:'lineage',action:'decline',id:'two'});
 run('pendingSkill=null;clock+=30000');
 show({incoming:{...incoming,id:'two',name:'B'}});
 assert.ok(ui.lineageAlert.hidden&&ui.lineageReply.hidden);
 ui.lineageReply.children[0].onclick();
 decline.onclick();
 assert.equal(run('pendingSkill'),null);
 show({role:'original',outgoing:{id:'three',name:'C',remainingMs:20000}});
 ui.lineageReply.children[0].onclick();
 assert.deepEqual(structuredClone(run('pendingSkill')),{type:'lineage',action:'cancel',id:'three'});
 run('pendingSkill=null');
 const original={role:'original',candidates:[{id:'peer',name:'C'}]};
 show(original);
 const option=ui.lineagePeer.children[1];
 ui.lineagePeer.value='peer';ui.lineagePeer.onchange();
 show(structuredClone(original));
 assert.equal(ui.lineagePeer.children[1],option);
 assert.equal(ui.lineagePeer.value,'peer');
 run("socialData.party.id='new'");
 ui.lineageOffer.onclick();
 assert.equal(run('pendingSkill'),null);
 show(original);
 assert.equal(ui.lineagePeer.value,'');
 assert.ok(ui.lineageOffer.disabled);
 original.candidates.push({id:'other',name:'C'});
 ctx.members=[{id:'me',name:'Teacher'},...original.candidates];
 run('socialData.party.members=members');
 show(original);
 assert.deepEqual(ui.lineagePeer.children.slice(1).map(o=>o.textContent),['ลำดับ 2 · C','ลำดับ 3 · C']);
 ui.lineagePeer.value='other';ui.lineagePeer.onchange();ui.lineageOffer.onclick();
 assert.deepEqual(structuredClone(run('pendingSkill')),{type:'lineage',action:'offer',group:'new',peer:'other'});
 show(undefined);
 assert.equal(ui.lineagePeer.children.length,0);
 assert.equal(ui.lineageState.textContent,'');
});

test('two touch clients hunt the real boss, see equal shares and clear personal reward history on leaving', {timeout:20000},async t=>{
 const {a,b}=await partyInMeadow(t,(hero,name)=>{
   hero.info.stats.STR=320;
   hero.info=study(hero.info,name==='Lead'?'flow':'ward').info;
 });
 a.supportBox.showModal=a.meetBox.showModal;
 a.supportBox.close=a.meetBox.close;
 a.supportList.replaceChildren=a.meetList.replaceChildren;
 for(const c of [a,b]){
   assert.equal(c.rewardList.children.length,0);
   assert.equal(c.huntDock.hidden,false);
   c.huntKey.onclick();
   assert.ok(c.huntBox.open);
 }
 assert.equal(a.huntBoss.hidden,false);
 assert.equal(b.huntBoss.hidden,true);
 a.huntBoss.onclick();
 await waitFor(()=>a.huntMove.hidden===false&&b.huntMove.hidden===false);
 assert.match(b.huntName.textContent,/ราชันกวาง/);
 assert.equal(b.huntClear.hidden,true);
 assert.equal(b.huntLock.hidden,true);
 a.huntMove.onclick();
 await waitFor(()=>a.huntQuick.textContent==='หยุดเดิน');
 assert.equal(b.huntMove.textContent,'เดินไปล็อกเป้า');
 b.huntMove.onclick();
 assert.ok(!b.huntBox.open&&!a.huntBox.open);
 for(let i=0;i<180&&!(a.huntQuick.hidden&&b.huntQuick.hidden);i++)await sleep(50);
 for(const c of [a,b]){
   assert.equal(c.huntQuick.hidden,true);
   assert.match(c.focusName.textContent,/ราชันกวาง/);
   assert.equal(c.bossHealth.value,600);
 }
 // A committed support cast updates the live table without a damage change.
 a.huntKey.onclick();
 assert.equal(a.huntSupportNote.hidden,true);
 b.hotbar.children[0].onclick();
 await waitFor(()=>a.huntScores.children[1].children[3]?.textContent==='บัฟ 1 ครั้ง');
 assert.equal(a.huntSupportNote.hidden,false);
 assert.equal(a.huntTotal.textContent,'0');
 a.huntClose.onclick();
 a.hotbar.children[0].onclick();
 await waitFor(()=>a.supportList.children[0]?.['data-recommended']==='true');
 a.supportList.children[0].onclick();
 await waitFor(()=>a.mana.textContent==='MP 30/40'&&b.mana.textContent==='MP 40/40');
 a.attack.onclick();
 await waitFor(()=>b.bossHealth.value===270);
 assert.match(b.bossName.textContent,/เฟส 2/);
 b.attack.onclick();
 await waitFor(()=>[a,b].every(c=>c.huntKey.textContent.includes('ชนะ')));
 for(const c of [a,b]){
   c.huntKey.onclick();
   assert.equal(c.huntTotal.textContent,'600');
   assert.deepEqual(c.huntScores.children.map(r=>r.children[3].textContent),['ส่ง 8 MP','บัฟ 1 ครั้ง']);
   assert.deepEqual(c.huntScores.children.map(r=>r.children[2].textContent),['330','270']);
   assert.equal(c.huntMove.hidden,true);
   assert.match(c.huntReward.textContent,/120 EXP · 25 Gold/);
   assert.equal(c.gold.textContent,'25 Gold');
   c.huntClose.onclick();
   assert.equal(c.huntScores.children.length,0);
   c.socialPanel.open=true;
   c.socialTabs.children[0].onclick();
   assert.equal(c.socialPanel.dataset.page,'group');
   assert.equal(c.partyRewards.hidden,false);
   assert.equal(c.rewardList.children.length,1);
   const receipt=c.rewardList.children[0].children.map(node=>node.textContent).join(' ');
   assert.match(receipt,/ราชันกวาง.*2 คน/);
   assert.match(receipt,/120 EXP · 25 Gold/);
 }
 b.partyTools.children.find(x=>x.textContent==='ออกจากปาร์ตี้').onclick();
 await waitFor(()=>b.partyTools.children.some(x=>x.textContent==='สร้างปาร์ตี้'));
 assert.equal(b.partyRewards.hidden,true);
 assert.equal(b.rewardList.children.length,0);
 assert.equal(b.gold.textContent,'25 Gold');
 await waitFor(()=>a.partyTools.children.some(x=>x.textContent.includes('1/5')));
 a.huntKey.onclick();
 assert.match(a.huntTeam.textContent,/ทีมเมื่อจบศึก 2 คน/);
 assert.equal(a.huntTotal.textContent,'600');
 assert.deepEqual(a.huntScores.children.map(r=>r.children[3].textContent),['ส่ง 8 MP','บัฟ 1 ครั้ง']);
 assert.deepEqual(a.huntScores.children.map(r=>r.children[0].textContent),['★ Lead (คุณ)','Guest']);
 assert.deepEqual(a.huntScores.children.map(r=>r.children[2].textContent),['330','270']);
});

test('two touch clients try party skills, select a mana recipient and restore their saved bars',async t=>{
 const {a,b}=await partyInMeadow(t,(hero,name)=>{
   hero.info=study(hero.info,name==='Lead'?'spark':'leaf').info;
 });
 const pair=[a,b];
 for(const c of pair){
   c.supportBox.showModal=c.meetBox.showModal;
   c.supportBox.close=c.meetBox.close;
   c.supportList.replaceChildren=c.meetList.replaceChildren;
   assert.equal(c.trySupport.hidden,true);
   assert.equal(c.trySupportBook.hidden,true);
 }
 for(const destination of ['เมือง','ลานฝึก']){
   for(const c of pair)c.travel.onclick();
   await waitFor(()=>pair.every(c=>c.area.textContent===destination));
 }
 const bar=c=>c.hotbar.children.map(button=>button['data-skill']);
 const saved=pair.map(bar);
 assert.deepEqual(saved.map(slots=>slots[0]),['spark','leaf']);
 for(const c of pair){
   c.socialPanel.open=true;
   c.socialTabs.children[0].onclick();
   assert.equal(c.socialPanel.dataset.page,'group');
   assert.equal(c.trySupport.hidden,false);
   assert.equal(c.trySupport.textContent,'ทดลอง 8 สกิลทีม');
   c.trySupport.onclick();
 }
 await waitFor(()=>pair.every(c=>c.trySupport.textContent==='คืนชุดสกิลเดิม'));
 for(const c of pair){
   assert.deepEqual(bar(c),['mend','bloom','rally','ward','flow','renew','spring','shield']);
   assert.match(c.hotbar.children[7]['aria-label'],/โล่แสงดาว/);
   assert.match(c.library.children[7].textContent,/คนละ 18 หน่วย นาน 12 วิ/);
   assert.equal(c.trySupportBook.hidden,false);
   assert.equal(c.trySupportBook.textContent,'คืนชุดสกิลเดิม');
   c.socialPanel.open=false;
 }
 // A full recipient is not selectable. Canceling the picker cannot cost mana.
 b.hotbar.children[4].onclick();
 assert.equal(b.supportBox.open,true);
 assert.equal(b.supportList.children.length,1);
 assert.equal(b.supportList.children[0].children[0].textContent,'Lead');
 await waitFor(()=>b.supportList.children[0]?.children[1].textContent==='MP เต็ม');
 assert.equal(b.supportList.children[0].disabled,true);
 assert.notEqual(b.supportList.children[0]['data-recommended'],'true');
 b.supportClose.onclick();
 assert.equal(b.supportBox.open,false);
 a.hotbar.children[2].onclick();
 await waitFor(()=>a.mana.textContent==='MP 32/40');
 await waitFor(()=>pair.every(c=>c.buffReadout.textContent.includes('โจมตี +5')));
 assert.equal(a.hotbar.children[2].disabled,true);
 assert.equal(b.mana.textContent,'MP 40/40');
 assert.equal(b.hotbar.children[4].disabled,false);
 b.hotbar.children[4].onclick();
 await waitFor(()=>b.supportList.children.length===1&&!b.supportList.children[0].disabled);
 assert.equal(b.supportList.children[0].children[1].textContent,'MP 32/40 · +8');
 assert.equal(b.supportList.children[0]['data-recommended'],'true');
 assert.match(b.supportHint.textContent,/10 MP/);
 assert.match(b.supportHint.textContent,/250/);
 b.supportList.children[0].onclick();
 await waitFor(()=>a.mana.textContent==='MP 40/40'&&b.mana.textContent==='MP 30/40');
 assert.equal(b.supportBox.open,false);
 assert.equal(b.hotbar.children[4].disabled,true);
 a.hotbar.children[6].onclick();
 await waitFor(()=>a.mana.textContent==='MP 28/40'&&b.buffReadout.textContent.includes('MP +2'));
 assert.equal(a.hotbar.children[6].disabled,true);
 assert.ok(!a.buffReadout.textContent.includes('MP +2'));
 a.hotbar.children[7].onclick();
 await waitFor(()=>pair.every(c=>c.buffReadout.textContent.includes('โล่ 18')));
 assert.equal(a.hotbar.children[7].disabled,true);
 assert.equal(a.mana.textContent,'MP 18/40');
 assert.ok(!a.supportBox.open);
 a.socialPanel.open=true;
 a.socialTabs.children[0].onclick();
 a.trySupport.onclick();
 b.spellbook.open=true;
 b.trySupportBook.onclick();
 await waitFor(()=>pair.every(c=>c.trySupport.textContent==='ทดลอง 8 สกิลทีม'));
 assert.deepEqual(pair.map(bar),saved);
 assert.ok(pair.every(c=>c.buffReadout.textContent.includes('โล่ 18')));
});

test('practice slots track mana across a kit swap, an ally refill and an exact-cost shield over HTTP',async t=>{
 const {a,b}=await partyInMeadow(t,(hero,name)=>{
   if(name==='Lead')hero.info.mp=8;
 });
 for(const destination of ['เมือง','ลานฝึก']){
   for(const c of [a,b])c.travel.onclick();
   await waitFor(()=>[a,b].every(c=>c.area.textContent===destination));
 }
 for(const c of [a,b]){
   c.socialPanel.open=true;
   c.socialTabs.children[0].onclick();
   c.trySupport.onclick();
 }
 const fifth=c=>c.hotbar.children[4];
 await waitFor(()=>[a,b].every(c=>fifth(c)['data-skill']==='flow'));
 const shield=a.hotbar.children[7];
 assert.equal(fifth(a)['data-slot'],'MP\n−2');
 assert.equal(shield['data-slot'],'MP\n−2');
 assert.equal(shield.disabled,true);
 a.tryCleanse.onclick();
 await waitFor(()=>fifth(a)['data-skill']==='cleanse');
 assert.equal(fifth(a).disabled,false);
 assert.equal(fifth(a)['data-slot'],'5');
 assert.doesNotMatch(fifth(a)['aria-label'],/ขาด/);
 a.hotbar.children[3].onclick(); // Ward costs the remaining 8 MP.
 await waitFor(()=>a.mana.textContent==='MP 0/40');
 assert.equal(fifth(a)['data-slot'],'MP\n−8');
 assert.equal(shield['data-slot'],'MP\n−10');
 shield.onclick();
 b.supportBox.showModal=b.meetBox.showModal;
 b.supportBox.close=b.meetBox.close;
 b.supportList.replaceChildren=b.meetList.replaceChildren;
 fifth(b).onclick();
 await waitFor(()=>b.supportList.children[0]?.children[1].textContent==='MP 0/40 · +10');
 b.supportList.children[0].onclick();
 await waitFor(()=>a.mana.textContent==='MP 10/40');
 assert.equal(shield.disabled,false);
 assert.equal(shield['data-slot'],'8');
 assert.doesNotMatch(shield['aria-label'],/ขาด/);
 shield.onclick();
 await waitFor(()=>a.mana.textContent==='MP 0/40'&&[a,b].every(c=>c.buffReadout.textContent.includes('โล่ 18')));
 assert.equal(shield.disabled,true);
 assert.match(shield['data-slot'],/^\d+\.\d$/);
 assert.match(shield['aria-label'],/ขาด 10 MP/);
});

test('two touch clients drill silence, swap one slot and cleanse without changing the saved bar',async t=>{
 const {a,b}=await partyInMeadow(t,hero=>{hero.info=study(hero.info,'spark').info});
 const pair=[a,b];
 for(const destination of ['เมือง','ลานฝึก']){
   for(const c of pair)c.travel.onclick();
   await waitFor(()=>pair.every(c=>c.area.textContent===destination));
 }
 for(const c of pair){
   c.socialPanel.open=true;
   c.socialTabs.children[0].onclick();
   assert.equal(c.tryCleanse.hidden,false);
   assert.equal(c.conditionDrill.hidden,true);
 }
 a.tryCleanse.onclick();
 b.trySupport.onclick();
 await waitFor(()=>pair.every(c=>!c.conditionDrill.hidden));
 const bar=c=>c.hotbar.children.map(button=>button['data-skill']);
 assert.deepEqual(bar(a),['mend','bloom','rally','ward','cleanse','renew','spring','shield']);
 assert.equal(bar(b)[4],'flow');
 assert.match(a.library.children[4].textContent,/ล้างสถานะผิดปกติทั้งหมด/);
 assert.equal(b.drillOptions.children.length,5);
 b.drillOptions.children.find(option=>option.value==='silence').onclick();
 await waitFor(()=>b.ailmentReadout.textContent.includes('ใบ้'));
 assert.equal(a.ailmentReadout.hidden,true);
 assert.equal(b.attack.disabled,false);
 assert.ok(b.hotbar.children.every(c=>c.disabled));
 assert.match(b.hotbar.children[4]['aria-label'],/ใบ้/);
 a.hotbar.children[4].onclick();
 await waitFor(()=>a.mana.textContent==='MP 32/40'&&b.ailmentReadout.hidden);
 assert.ok(b.hotbar.children.every(c=>!c.disabled));
 assert.equal(a.hotbar.children[4].disabled,true);
 a.tryCleanse.onclick();
 await waitFor(()=>bar(a)[4]==='flow');
 a.tryCleanse.onclick();
 await waitFor(()=>bar(a)[4]==='cleanse');
 assert.equal(a.hotbar.children[4].disabled,true);
 for(const c of pair)c.trySupport.onclick();
 await waitFor(()=>pair.every(c=>c.conditionDrill.hidden));
 for(const c of pair)assert.deepEqual(bar(c),['spark','','','','','','','']);
});

test('stun clears held attack input and blocks casting until the condition ends',()=>{
 let ctx;
 const ui=client('',context=>ctx=context);
 const run=code=>vm.runInContext(code,ctx);
 ctx.state={world:{map:'field'},progress:{mp:40,ailments:{stun:2,poison:5}},
   skills:{bar:['spark'],known:[{key:'spark',name:'ประกายไฟ',mp:6,cooldown:3000}]}};
 run("token='local';snapshot=state;held=3;attack=true;skillPress={id:4};pendingSkill={type:'cast'};area(snapshot);renderSkills(snapshot);useSlot(0)");
 assert.equal(run('skillPress'),null);
 assert.equal(run('pendingSkill'),null);
 assert.ok(run('held===null&&!attack'));
 assert.equal(ui.attack.disabled,true);
 assert.match(ui.ailmentReadout.textContent,/พิษ\s*5\s*วิ.*สตัน\s*2\s*วิ/);
 assert.equal(ui.hotbar.children[0].disabled,true);
 ctx.state.progress.ailments={root:3};
 run('area(snapshot);renderSkills(snapshot);useSlot(0)');
 assert.equal(run('pendingSkill.key'),'spark');
 assert.equal(ui.attack.disabled,false);
 assert.equal(ui.hotbar.children[0].disabled,false);
 assert.match(ui.ailmentReadout.textContent,/เดินไม่ได้/);
});

test('party badges update independently and the hunt separates cleansing, shields and healing',()=>{
 let ctx;
 const ui=client('',context=>ctx=context);
 const run=code=>vm.runInContext(code,ctx);
 const element=ctx.document.createElement;
 ctx.document.createElement=()=>({...element(),style:{setProperty(){}},
   append(...nodes){this.children.push(...nodes)},cloneNode(){return this}});
 ui.huntBox.showModal=function(){this.open=true};
 ui.huntScores.replaceChildren=function(...kids){this.children=kids};
 const members=['Lead','Guest'].map(id=>({id,name:id,x:50,y:50}));
 const partyVitals=members.map(({id})=>({id,hp:90,maxHP:100,map:'meadow',shield:[18,12]}));
 const hunt={id:1,serial:1,kind:0,x:60,y:60,status:'active',hp:50,maxHP:60,damage:[0,10],support:[[0,0,0,4],[0,0,0]]};
 ctx.state={self:'Lead',players:members,world:{map:'meadow',species:[{name:'Slime'}]},bossState:[0,0,600,0],
   herd:[],progress:{attackRange:95},skills:{},partyVitals,hunt,social:{party:{id:'p',leader:'Lead',members}}};
 run('snapshot=state;socialData=state.social');
 const repaint=()=>run('drawParty(snapshot,socialData);renderSupport(snapshot,socialData)');
 const badge=()=>ui.partyHud.children[0].children.find(c=>c.className==='partyShield');
 const js=readFileSync('public/hunt.js','utf8').replace(/^import .*?;|^export /gm,'');
 run('(()=>{'+js+'\n attachHunt({installHunt});})()');
 partyVitals[1].shield=[14,9];
 partyVitals[1].ailments={silence:3,slow:2};
 repaint();
 assert.match(ui.buffReadout.textContent,/โล่ 18\s*\(12\s*วิ\)/);
 assert.match(badge().textContent,/โล่ 14\s*\(9\s*วิ\)/);
 const ailments=()=>ui.partyHud.children[0].children.find(c=>c.className==='partyAilments');
 assert.match(ailments().textContent,/ใบ้\s*3\s*วิ.*สโลว์\s*2\s*วิ/);
 ui.huntKey.onclick();
 const aid=()=>ui.huntScores.children[0].children[3].textContent;
 assert.equal(aid(),'โล่รับแทนเพื่อน 4 หน่วย');
 delete partyVitals[1].shield;
 delete partyVitals[1].ailments;
 hunt.support[0]=[7,2,1,18];
 repaint();run('huntUI.update(snapshot)');
 assert.equal(badge(),undefined);
 assert.equal(ailments(),undefined);
 assert.equal(aid(),'ฟื้น 7 HP · ส่ง 2 MP · บัฟ 1 ครั้ง · โล่รับแทนเพื่อน 18 หน่วย');
 hunt.support[0]=[7,2,1,18,2];
 run('huntUI.update(snapshot)');
 assert.match(aid(),/ล้าง 2 สถานะ$/);
 assert.equal(ui.huntTotal.textContent,'10');
});

test('companion effects name each attack once and keep damage readable with light or off settings',()=>{
 let ctx;
 const ui=client('',context=>ctx=context);
 const run=code=>vm.runInContext(code,ctx);
 ui.map.width=960;
 const labels=[],arcs=[];
 Object.assign(run('g'),{
   beginPath(){},moveTo(){},lineTo(){},stroke(){},fill(){},strokeText(){},
   ellipse(x,y,r){arcs.push(r)},fillText(label,x,y){labels.push({label,y})}
 });
 let seq=0;
 function show(mode,...events){
   labels.length=arcs.length=0;
   ctx.mode=mode;
   ctx.fx=events.map(([kind,amount,radius=0],i)=>[++seq,1000,220+i*8,170,amount,kind,radius]);
   run("renderEffects=effectsMode=mode;floating=[];receiveEffects({world:{map:'meadow'},fx});drawEffects(100)");
   return labels.map(e=>e.label);
 }
 assert.deepEqual(show('full',['fang',12]),['เขี้ยวคู่ −12']);
 assert.deepEqual(show('full',['foxHeal',9]),['แสงหิ่งห้อย +9 HP']);
 assert.deepEqual(show('full',['foxHeal',9],['petHeal',15]),['แสงหิ่งห้อย +9 HP','ยาสัตว์ +15 HP']);
 assert.ok(Math.abs(labels[0].y-labels[1].y)>=22);
 assert.deepEqual(show('full',['horseGuard',12]),['เกราะอาชา +12']);
 assert.deepEqual(show('full',['horseBlock',4],['absorb',2],['hurt',1]),['เกราะอาชารับ 4','โล่รับ 2','−1']);
 assert.equal(new Set(labels.map(e=>e.y)).size,3);
 assert.deepEqual(show('full',['breath',9]),['ลมหายใจเพลิง −9']);
 const area=[['breath',15,120],['breath',10],['breath',8]],expected=['ลมหายใจเพลิง −15','−10','−8'];
 assert.deepEqual(show('full',...area),expected);
 run('drawEffects(400)');
 assert.ok(arcs.includes(120));
 for(const mode of ['light','off']){
   assert.deepEqual(show(mode,...area),expected);
   assert.deepEqual(arcs,[]);
 }
});

test('floating shield labels show absorption separately from any HP lost',()=>{
 let ctx;
 client('',context=>ctx=context);
 const run=code=>vm.runInContext(code,ctx);
 const labels=[];
 Object.assign(run('g'),{strokeText(){},fillText(label,x,y){labels.push({label,y})}});
 function show(...events){
   labels.length=0;
   ctx.events=events.map(([kind,amount])=>({kind,amount,x:100,y:150,id:1,start:null}));
   run('floating=events;drawEffects(100)');
   return labels.map(e=>e.label);
 }
 assert.deepEqual(show(['shield',18]),['+18 โล่']);
 assert.deepEqual(show(['cleanse',2]),['ล้าง 2 สถานะ']);
 assert.deepEqual(show(['absorb',4]),['โล่รับ 4']);
 assert.deepEqual(show(['absorb',2],['hurt',2]),['โล่รับ 2','−2']);
 assert.ok(Math.abs(labels[0].y-labels[1].y)>=22);
});

test('support hints track eligible HP percentages without moving rows, casting or trusting a departed ally',()=>{
 let ctx;
 const ui=client('',context=>ctx=context);
 const run=code=>vm.runInContext(code,ctx);
 ui.supportBox.showModal=function(){this.open=true};
 ui.supportBox.close=function(){this.open=false};
 const members=['Lead','Caster','Archer','Guest'].map(id=>({id,name:id}));
 const vitals=members.map(({id})=>({id,map:'meadow',hp:100,maxHP:100}));
 vitals[0].hp=35;
 Object.assign(vitals[2],{hp:40,maxHP:200});
 vitals[3].hp=1;
 ctx.teamData={party:{id:'p',members}};
 ctx.state={self:'Caster',world:{map:'meadow'},progress:{mp:40},partyVitals:vitals,compass:[0,-1,3,9],
   skills:{bar:['mend'],known:[{key:'mend',name:'แสงเยียวยา',target:'ally',amount:26,range:250,mp:6,cooldown:4000}]}};
 run("token='local';socialData=teamData;snapshot=state;useSlot(0)");
 const rows=ui.supportList.children;
 function recommended(name){
   assert.equal(ui.supportBox.open,true);
   assert.deepEqual(rows.map(b=>b.children[0].textContent),['Lead','Archer','Guest']);
   const picks=rows.filter(b=>b['data-recommended']==='true');
   assert.deepEqual(picks.map(b=>b.children[0].textContent),[name]);
   assert.equal(picks[0].children[3].hidden,false);
   assert.match(picks[0].children[3].textContent,/แนะนำ/);
   assert.equal(run('pendingSkill'),null);
 }
 // Archer has more HP than Lead but a lower percentage. Guest is out of range.
 recommended('Archer');
 assert.equal(rows[2].disabled,true);
 assert.equal(rows[2].children[1].textContent,'→ อยู่นอกระยะ');
 // A compass-only update can enable the same target without auto-casting.
 const guest=rows[2];
 ctx.state.compass[3]=1;
 run('renderSupport(snapshot,socialData)');
 assert.equal(rows[2],guest);
 assert.equal(guest.disabled,false);
 recommended('Guest');
 ctx.state.compass[3]=null;
 run('renderSupport(snapshot,socialData)');
 assert.equal(guest.children[1].textContent,'ไม่ทราบระยะ');
 assert.equal(guest.disabled,true);
 recommended('Archer');
 ctx.state.compass[3]=9;
 const firstRow=rows[0];
 vitals[2].hp=160;
 run('renderSupport(snapshot,socialData)');
 recommended('Lead');
 assert.equal(rows[0],firstRow);
 // Manual selection must still target the tapped ally, even if not recommended.
 rows[1].onclick();
 assert.equal(run('pendingSkill.ally'),'Archer');
 run('pendingSkill=null;useSlot(0)');
 const stale=ui.supportList.children[0];
 members.shift();
 run('renderSupport(snapshot,socialData)');
 assert.equal(ui.supportBox.open,false);
 stale.onclick();
 assert.equal(run('pendingSkill'),null);
});

function dangerHud(){
 let ctx;
 const ui=client('',c=>ctx=c),run=src=>vm.runInContext(src,ctx);
 const element=ctx.document.createElement;
 ctx.document.createElement=()=>({...element(),classList:new Set(),style:{setProperty(){}},
   append(...nodes){this.children.push(...nodes)},prepend(node){this.children.unshift(node)},
   cloneNode(){return {...this,children:[...this.children]}}});
 ui.partyHud.prepend=node=>ui.partyHud.children.unshift(node);
 const members=['ฟ้า','ปุย','ดาว','เมฆ','ฝน'].map((name,i)=>({name,id:'p'+i}));
 const party={id:'party',leader:'p0',members};
 const vitals=members.map(({id})=>({id,map:'meadow',level:2,hp:85,maxHP:100,mp:30,maxMP:40}));
 vitals[1].shield=[18,8];vitals[1].ailments={slow:3};
 const warning={id:7,x:910,y:438,radius:76,duration:1400,left:1400,inside:false};
 const s=ctx.state={world:{map:'meadow',width:1920,height:1280},bossState:[910,438,450,0],
   self:members[0].id,partyVitals:vitals,social:{party},bossWarning:warning,partyDanger:2};
 run("renderEffects=effectsMode='off';snapshot=state;socialData=state.social");
 function sync(now=0){
   ctx.ms=now;
   run('creatures.boss.sync(state,false,ms,100);drawParty(state,socialData,ms)');
 }
 const hud=ui.partyHud,panel=ui.partyMembers;
 const alarm=()=>hud.children.find(v=>v.className==='partyAlarm');
 const labels=()=>alarm()?.children.map(e=>e.children[0].textContent);
 const ranges=()=>alarm()?.children.slice(1).map(e=>e.children[1].textContent);
 return {run,sync,hud,panel,alarm,labels,ranges,s,warning,vitals};
}

test('critical HP uses the living character’s unrounded fraction and excludes invalid vitals',()=>{
 assert.equal(criticalHP({hp:31,maxHP:210}),true); // Displays as 15%, still below the threshold.
 for(const [hp,maxHP] of [[15,100],[30,200],[0,100],[-1,100],[1,0],[1,undefined],['1',100],[1.5,100],[1,Infinity]]){
   assert.equal(criticalHP({hp,maxHP}),false);
 }
});

test('critical party warnings update in both lists without a skill and coexist with low HP and boss danger',()=>{
 const {s,vitals,sync,hud,panel,alarm}=dangerHud();
 vitals[0].hp=1; // Never flag the local player as an ally.
 Object.assign(vitals[1],{hp:29,maxHP:200});
 Object.assign(vitals[2],{hp:14,map:'field'});
 vitals[3].hp=0;
 const marked=row=>{
   const active=Object.hasOwn(row,'data-critical');
   const frames=row.children.filter(el=>el.className==='criticalFrame');
   assert.equal(frames.length,Number(active));
   if(active){
     assert.equal(frames[0].role,'img');
     assert.match(frames[0]['aria-label'],/HP.*วิกฤต.*15%/);
   }
   return active;
 };
 const check=(...expected)=>{
   const peers=hud.children.filter(row=>row.className==='partyLine');
   assert.deepEqual(peers.map(marked),expected);
   assert.deepEqual(panel.children.map(marked),[false,...expected]);
   for(const row of [peers[0],panel.children[1]]){
     assert.equal(row['data-danger'],'on');
     assert.ok(row.classList.has('low'));
   }
 };
 sync();check(true,true,false,false);
 vitals[1].hp=30;vitals[2].hp=0;vitals[3].hp=1;
 sync(100);check(false,false,true,false);
 s.partyDanger=null;vitals[3].hp=100;
 sync(200);
 assert.equal(alarm(),undefined);
 for(const box of [hud,panel])assert.ok(box.children.every(row=>!marked(row)));
});

test('changing effects mode updates both critical frames without waiting for another party update',()=>{
 const {run,vitals,sync,hud,panel}=dangerHud();
 vitals[1].hp=1;sync();
 const setting=run("$('effectsMode')");
 for(const mode of ['light','full','off','auto']){
   setting.value=mode;setting.onchange();
   for(const box of [hud,panel]){
     assert.equal(Object.hasOwn(box,'data-quiet'),mode==='light'||mode==='off');
     assert.equal(box.children.filter(row=>row['data-critical']).length,1);
   }
 }
});

test('the personal boss cue shares the attack clock through root, stun and release without a party or target',()=>{
 const {s,sync,run,warning}=dangerHud();
 s.social.party=s.partyVitals=s.partyDanger=null;
 s.progress={hp:85,ailments:{root:1}};
 warning.inside=true;
 const panel=run("$('bossPanel')"),info=run("$('bossInfo')");
 const check=(now,status,text)=>{
   run('bossStatus(snapshot,'+now+')');
   assert.equal(panel['data-immobile']||'',status);
   assert.equal(info.textContent,text);
   const alert=run("$('bossAlert').textContent");
   if(status){
     assert.match(alert,/เดินไม่ได้/);
     assert.ok(alert.includes(status==='stun'?'สตัน':'ตรึงร่าง'));
     assert.doesNotMatch(alert,/\d/);
   }else assert.equal(alert,'');
 };
 sync();check(0,'root','ตรึงร่าง · วงกระทืบ 1.4 วิ');
 s.progress.ailments.stun=99;
 check(10,'stun','สตัน · วงกระทืบ 1.4 วิ');
 delete s.progress.ailments.stun;
 check(20,'root','ตรึงร่าง · วงกระทืบ 1.4 วิ');
 delete s.progress.ailments;
 check(30,'','⚠ ออกจากวง · 1.4 วิ');
 s.progress.ailments={root:2};
 check(50,'root','ตรึงร่าง · วงกระทืบ 1.3 วิ');
 const announcement=run("$('bossAlert').textContent");
 check(1349,'root','ตรึงร่าง · วงกระทืบ 0.1 วิ');
 assert.equal(run("$('bossAlert').textContent"),announcement);
 check(1350,'','⚠ ออกจากวง · ระวังกระทืบ');
 sync(1450);check(1450,'','⚠ ออกจากวง · ระวังกระทืบ');
 s.bossWarning={...warning,id:8,kind:'moon',inner:76,radius:168};
 sync(1500);check(1500,'root','ตรึงร่าง · วงแหวน 1.4 วิ');
 s.bossWarning={...warning,id:9,kind:'charge',radius:32,tx:1080,ty:438};
 s.progress.ailments.stun=2;
 sync(1600);check(1600,'stun','สตัน · แนวพุ่ง 1.4 วิ');
 s.progress.ailments={slow:1,silence:3,poison:2};
 check(1650,'','⚠ หลบด้านข้าง · 1.3 วิ');
 assert.equal(run('pendingSkill'),null);
});

test('the personal boss cue rejects invalid timers, stale attacks, dead or outside heroes and suspension',()=>{
 const {s,sync,run,warning,vitals}=dangerHud();
 const panel=run("$('bossPanel')"),info=run("$('bossInfo')");
 const check=(status='')=>{
   run('bossStatus(snapshot,0)');
   assert.equal(panel['data-immobile']||'',status);
   if(!status)assert.doesNotMatch(info.textContent,/ตรึงร่าง|สตัน/);
 };
 s.bossTarget=s.self;
 s.partyDanger=3;
 vitals[0].ailments={stun:2};
 s.progress={hp:50,ailments:{root:2}};
 sync();check();
 assert.equal(info.textContent,'อยู่นอกวง · 1.4 วิ');
 assert.ok(!run("$('bossAlert').textContent"));
 warning.inside=true;sync();check('root');
 warning.inside=false;sync();check();
 assert.equal(run("$('bossAlert').textContent"),'');
 warning.inside=true;sync();check('root');
 for(const seconds of [0,-1,1.1,100,'2',true,NaN,Infinity,null]){
   s.progress.ailments={root:seconds,stun:seconds};check();
   assert.equal(info.textContent,'⚠ ออกจากวง · 1.4 วิ');
 }
 s.progress.ailments={root:99,stun:0};check('root');
 s.progress.hp=0;check();
 s.progress.hp=50;s.bossState[2]=0;check();
 s.bossState[2]=450;s.world.map='field';check();
 s.world.map='meadow';check('root');
 run('document.hidden=true');check();
 run('document.hidden=false;failures=1');check();
 run('failures=0');check('root');
 // An incoming snapshot must not borrow an older attack's active clock.
 for(const change of [{id:8},{kind:'moon'},{inside:false}]){
   s.bossWarning={...warning,...change};check();
 }
 s.bossWarning=null;check();
 s.bossWarning={...warning,inside:1};sync();check();
 s.bossWarning=warning;sync();check('root');
 run('pauseGame()');
 assert.ok(!panel['data-immobile']);
 assert.equal(run("$('bossAlert').textContent"),'');
 assert.doesNotMatch(info.textContent,/ตรึงร่าง|สตัน/);
});

test('the pinned party alarm lists only exposed friends, preserving HP, shield and negative timers',()=>{
 const {s,sync,hud,panel,alarm,labels,warning}=dangerHud();
 sync();
 assert.deepEqual(labels(),['⚠ วงกระทืบ','ปุย']);
 const alert=alarm(),friend=hud.children[1];
 assert.equal(hud.children.length,5);
 assert.equal(friend['data-danger'],'on');
 assert.equal(friend.children[1].textContent,'85/100');
 assert.match(friend.children.find(e=>e.className==='partyShield').textContent,/18/);
 assert.match(friend.children.find(e=>e.className==='partyAilments').textContent,/สโลว์/);
 assert.equal(panel.children[0]['data-danger'],undefined);
 assert.equal(panel.children[1].children.find(e=>e.className==='partyDanger').textContent.trim(),labels()[0]+' · ฮีล/โล่ 250');
 s.bossWarning={...warning,left:1100,inside:true};sync(300);
 assert.equal(alert,alarm());
 assert.equal(friend,hud.children[1]);
 s.partyDanger=30;sync(310);
 assert.deepEqual(labels(),['⚠ วงกระทืบ','ปุย','ดาว','เมฆ','ฝน']);
 s.partyDanger=4;sync(320);
 assert.deepEqual(labels(),['⚠ วงกระทืบ','ดาว']);
 assert.equal(hud.children[1]['data-danger'],undefined);
 s.partyDanger=null;sync(330);
 assert.equal(alarm(),undefined);
 assert.equal(hud.children.length,4);
 assert.ok(panel.children.every(row=>!row['data-danger']));
});

function checkImmobile({hud,panel,alarm,run},...expected){
 const pinned=alarm();
 if(pinned){
   assert.equal(pinned.children[0].children[1].textContent,expected.length?'เดินไม่ได้ '+expected.length:'ฮีล/โล่ 250');
 }else assert.equal(expected.length,0);
 for(const box of [hud,panel,pinned]){
   if(!box)continue;
   const marked=box.children.filter(row=>row['data-immobile']==='on');
   assert.deepEqual(marked.map(row=>row.children[0].textContent.replace(/^★ /,'')),expected);
   for(const row of marked){
     assert.equal(row.className,box===pinned?'partyAtRisk':'partyLine');
     if(box===pinned){
       assert.equal(row.children[0]['aria-label'],row.children[0].textContent+' เดินไม่ได้');
     }else{
       assert.equal(row['data-danger'],'on');
       assert.equal(row['data-control'],'on');
       assert.match(row.children.find(el=>el.className==='partyDanger').textContent,/เดินไม่ได้ · ฮีล\/โล่ 250/);
     }
   }
 }
 assert.equal(run('pendingSkill'),null);
 assert.equal(run('pickAlly'),null);
}

test('the boss alarm counts immobilized allies once each and retains reach, other CC and shield cues',()=>{
 const view=dangerHud(),{s,sync,labels,ranges,vitals,panel}=view;
 const check=(...names)=>{sync();checkImmobile(view,...names)};
 s.skills={bar:['cleanse'],known:[{key:'cleanse',mp:8,wait:3}]};
 s.compass=[-1,0,16,-1,9];
 vitals[0].ailments={stun:1};
 vitals[1].ailments={root:1,stun:99};
 s.partyDanger=3;check('ปุย');
 assert.deepEqual(labels(),['⚠ วงกระทืบ','ปุย']);
 vitals[2].ailments={stun:1};
 vitals[3].ailments={root:4};
 vitals[4].ailments={silence:2,slow:3,poison:5};
 check('ปุย');
 assert.equal(panel.children[2]['data-control'],'on');
 s.partyDanger=31;check('ปุย','ดาว','เมฆ');
 assert.deepEqual(labels(),['⚠ วงกระทืบ','ปุย','ดาว','เมฆ','ฝน']);
 assert.deepEqual(ranges(),['ในระยะ','↗ ไกลเกิน','ไม่ทราบระยะ','→ ไกลเกิน']);
 assert.equal(panel.children[4]['data-control'],'on');
 assert.match(panel.children[1].children.find(el=>el.className==='partyShield').textContent,/18/);
 delete vitals[1].ailments.root;check('ปุย','ดาว','เมฆ');
 delete vitals[1].ailments;check('ดาว','เมฆ');
 assert.doesNotMatch(panel.children[1].children.find(el=>el.className==='partyDanger').textContent,/เดินไม่ได้/);
 vitals[2].hp=0;vitals[3].map='town';check();
 assert.deepEqual(labels(),['⚠ วงกระทืบ','ปุย','ฝน']);
 for(const seconds of [0,-1,1.1,100,'2',true,NaN,Infinity,null]){
   vitals[1].ailments={root:seconds,stun:seconds};check();
   assert.deepEqual(labels(),['⚠ วงกระทืบ','ปุย','ฝน']);
 }
});

test('immobilization follows the exposed vitals ID through ring and charge warnings, expiry and disconnect',()=>{
 const view=dangerHud(),{s,sync,run,warning,vitals,labels,alarm}=view;
 [vitals[1],vitals[4]]=[vitals[4],vitals[1]];
 vitals[1].ailments={root:2};
 vitals[4].ailments={stun:3};
 s.social.party.members[3]={...s.social.party.members[4]};
 s.bossWarning={...warning,kind:'moon',inner:76,radius:168};
 sync();checkImmobile(view,'ฝน');
 assert.deepEqual(labels(),['⚠ วงแหวน','ฝน']);
 s.bossWarning={...warning,id:8,kind:'charge',tx:1080,ty:438,radius:32};
 s.partyDanger=16;sync(400);checkImmobile(view,'ปุย');
 assert.deepEqual(labels(),['⚠ แนวพุ่ง','ปุย']);
 run('bossStatus(snapshot,1750)');checkImmobile(view);
 assert.equal(alarm(),undefined);
 s.bossWarning={...warning,id:9};sync(2000);checkImmobile(view,'ปุย');
 run('disconnected()');checkImmobile(view);
 assert.equal(alarm(),undefined);
});

test('a live Cleanse removes the lock, then walking out removes the stomp warning',()=>{
 const world=createWorld(()=>{},()=>.9);
 const [front,aid]=['Front','Aid'].map(id=>{
   const info=study(fresh(),'cleanse').info;
   info.stats.VIT=240;info.hp=1300;
   return world.join(id,{id,info},'meadow');
 });
 const start=Date.now();
 let now=start,seq=0;
 const read=p=>world.state(p.token,now);
 const send=(p,cmd)=>world.input(p.token,{seq:++seq,...cmd},now);
 const tick=()=>world.tick(now+=CONFIG.tickMs);
 send(front,{social:{type:'meetInvite',peer:aid.id,group:null}});
 send(aid,{social:{type:'join',key:read(aid).social.invite.key}});
 const move=(p,x,y)=>{
   const me=read(p).players.find(q=>q.id===p.id);
   const d=Math.hypot(x-me.x,y-me.y);
   send(p,d>5?{x:(x-me.x)/d,y:(y-me.y)/d}:{});
 };
 // Keep the support outside the first stomps but within spell range.
 while(now-start<25000&&!(read(aid).partyDanger&&read(front).progress.ailments?.root)){
   move(front,872,365);move(aid,735,337);tick();
 }
 const view=dangerHud(),viewer=feed(world,aid.token,()=>now);
 const paint=()=>{
   Object.assign(view.s,viewer.next());
   view.run('socialData=state.social');
   view.sync(now-start);
 };
 paint();checkImmobile(view,'Front');
 assert.deepEqual(view.ranges(),['ในระยะ']);
 const hp=read(front).progress.hp,impact=now+view.s.bossWarning.left;
 send(aid,{skill:{type:'cast',key:'cleanse',slot:0,group:view.s.social.party.id}});
 paint();checkImmobile(view);
 assert.deepEqual(view.labels(),['⚠ วงกระทืบ','Front']);
 while(now<impact&&read(aid).partyDanger){send(front,{x:-1});tick()}
 assert.ok(now<impact);
 paint();assert.equal(view.alarm(),undefined);
 while(now<impact){send(front,{});tick()}
 assert.equal(read(front).progress.hp,hp);
});

test('party danger uses the vitals order, follows the attack type and expires without a final packet',()=>{
 const {s,run,sync,alarm,labels,warning,vitals}=dangerHud();
 s.bossWarning={...warning,kind:'moon',inner:76,radius:168};
 [vitals[1],vitals[4]]=[vitals[4],vitals[1]];
 sync();
 assert.deepEqual(labels(),['⚠ วงแหวน','ฝน']);
 s.bossWarning={...warning,id:8,kind:'charge',tx:1080,ty:438,radius:32};
 s.bossTarget='p1';sync(400);
 assert.deepEqual(labels(),['⚠ แนวพุ่ง','ฝน']);
 run('bossStatus(snapshot,1749)');
 assert.ok(alarm());
 run('bossStatus(snapshot,1750)');
 assert.equal(alarm(),undefined);
 sync(1850);assert.equal(alarm(),undefined);
 s.bossWarning={...warning,id:9};sync(2000);
 assert.ok(alarm());
 run('suspend()');assert.equal(alarm(),undefined);
});

test('no alarm for the viewer, an invalid mask, missing party, wrong map, dead ally or a retired warning',()=>{
 const {s,sync,alarm,warning,vitals}=dangerHud();
 for(const mask of [1,0,-1,3.5,34,'2']){
   s.partyDanger=mask;sync();assert.equal(alarm(),undefined);
 }
 s.partyDanger=2;sync();assert.ok(alarm());
 vitals[1].map='town';sync();assert.equal(alarm(),undefined);
 vitals[1].map='meadow';vitals[1].hp=0;sync();assert.equal(alarm(),undefined);
 vitals[1].hp=40;sync();assert.ok(alarm());
 s.bossWarning=null;sync();assert.equal(alarm(),undefined);
 s.bossWarning=warning;sync();assert.ok(alarm());
 s.social.party=null;sync();assert.equal(alarm(),undefined);
});

test('a real charge stream clears a friend’s red strip while their gold lock remains',()=>{
 const {a,b,stream,send,tick}=retreat();
 const viewer=stream(b),{run,s,sync,labels,panel}=dangerHud();
 Object.assign(s,viewer.next());
 run('socialData=state.social');
 sync();
 assert.deepEqual(labels(),['⚠ แนวพุ่ง','front']);
 assert.equal(panel.children[0]['data-danger'],'on');
 for(let i=0;i<10;i++){send(a,{y:-1});tick()}
 Object.assign(s,viewer.next());
 sync(500);
 assert.equal(s.bossTarget,'front');
 assert.equal(s.bossWarning.inside,true);
 assert.equal(labels(),undefined);
 assert.equal(panel.children[0]['data-danger'],undefined);
});

test('each exposed ally gets their own range and far arrow in both party views',()=>{
 const {s,sync,alarm,panel,ranges,labels,vitals,run}=dangerHud();
 s.partyDanger=30;
 s.compass=[-1,0,8,9,16];
 sync();
 assert.deepEqual(labels(),['⚠ วงกระทืบ','ปุย','ดาว','เมฆ','ฝน']);
 assert.equal(alarm().children[0].children[1].textContent,'ฮีล/โล่ 250');
 assert.deepEqual(ranges(),['ในระยะ','ในระยะ','→ ไกลเกิน','↗ ไกลเกิน']);
 const rows=()=>panel.children.slice(1).map(row=>row.children.find(n=>n.className==='partyDanger').children[0]);
 assert.deepEqual(rows().map(v=>v['data-reach']),['near','near','far','far']);
 assert.deepEqual(rows().map(v=>v.textContent),ranges());
 // The slot index belongs to vitals, not to the independently cached social labels.
 [vitals[1],vitals[4]]=[vitals[4],vitals[1]];
 s.partyDanger=2;sync(50);
 assert.deepEqual(labels(),['⚠ วงกระทืบ','ฝน']);
 assert.deepEqual(ranges(),['ในระยะ']);
 // Only compass changes. No spell is equipped or activated by a distance cue.
 s.compass[1]=13;sync(100);
 assert.deepEqual(ranges(),['← ไกลเกิน']);
 assert.equal(run('pendingSkill'),null);
 s.partyDanger=null;sync(150);
 assert.equal(alarm(),undefined);
 assert.ok(panel.children.every(row=>!row.children.some(n=>n.className==='partyDanger')));
});

function cleanseRanges({hud,panel},...expected){
 const read=row=>{
   const status=row.children.find(el=>el.className==='partyAilments');
   const badge=status?.children.find(el=>el.className==='supportReach');
   if(!badge)return null;
   assert.equal(status.children[0],badge);
   assert.equal(status.children.filter(el=>el.className==='supportReach').length,1);
   assert.equal(badge['data-skill'],'cleanse');
   assert.equal(badge['aria-label'],'ระยะชำระล้าง '+supportRange+' หน่วย · '+badge.textContent);
   return [badge['data-reach'],badge.textContent];
 };
 assert.deepEqual(panel.children.map(read),[null,...expected]);
 assert.deepEqual(hud.children.filter(el=>el.className==='partyLine').map(read),expected);
}

test('Cleanse range appears only when equipped and known, independently of cooldown, MP and boss warnings',()=>{
 const view=dangerHud(),{s,sync,hud,panel,vitals,ranges,run}=view;
 const card={key:'cleanse',mp:8,wait:0};
 vitals[0].ailments={root:2};
 vitals[1].ailments={slow:3,silence:2,poison:6};
 vitals[1].hp=100;
 s.compass=[-1,0,1,2,3];
 s.skills={bar:[null,null,null,null,'flow'],known:[card]};
 sync();cleanseRanges(view,null,null,null,null);
 s.skills.bar[4]='cleanse';sync(50);
 cleanseRanges(view,['near','ในระยะ'],null,null,null);
 assert.deepEqual(ranges(),['ในระยะ']);
 const first=panel.children[1],copy=hud.children[1];
 assert.match(first.children.find(el=>el.className==='partyAilments').textContent,/พิษ.*ใบ้.*สโลว์/);
 assert.match(first.children.find(el=>el.className==='partyShield').textContent,/18/);
 card.wait=8.3;s.progress={mp:0,ailments:{silence:1}};
 s.bossWarning.left=1300;sync(100);
 assert.equal(panel.children[1],first);
 assert.equal(hud.children[1],copy);
 s.skills.bar[4]='flow';sync(150);
 cleanseRanges(view,null,null,null,null);
 assert.deepEqual(ranges(),['ในระยะ']);
 s.skills.bar[4]='cleanse';s.skills.known=[];sync(200);
 cleanseRanges(view,null,null,null,null);
 s.skills.known.push(card);sync(250);
 cleanseRanges(view,['near','ในระยะ'],null,null,null);
 assert.equal(run('pendingSkill'),null);
});

test('Cleanse bearings use the vitals order on both party views and clear with invalid targets',()=>{
 const view=dangerHud(),{s,sync,vitals,run}=view;
 s.skills={bar:['cleanse'],known:[{key:'cleanse'}]};
 s.world.map='field';
 for(const v of vitals)v.map='field';
 [vitals[1],vitals[4]]=[vitals[4],vitals[1]];
 vitals[1].ailments={stun:1};
 s.compass=[-1,8,2,3,16];
 const near=['near','ในระยะ'];
 for(const [i,arrow] of [...'→↘↓↙←↖↑↗'].entries()){
   s.compass[4]=9+i;sync();
   cleanseRanges(view,['far',arrow+' ไกลเกิน'],null,null,near);
   s.compass[4]=1+i;sync();
   cleanseRanges(view,near,null,null,near);
 }
 for(const code of [undefined,-1,null,17,'1',1.2]){
   s.compass[4]=code;sync();
   cleanseRanges(view,['unknown','ไม่ทราบระยะ'],null,null,near);
 }
 vitals[4].hp=0;sync();cleanseRanges(view,null,null,null,near);
 vitals[4].hp=85;vitals[4].map='meadow';sync();cleanseRanges(view,null,null,null,near);
 vitals[4].map='field';s.compass[4]=0;sync();cleanseRanges(view,near,null,null,near);
 s.world.map='meadow';sync();cleanseRanges(view,null,null,null,null);
 s.world.map='field';sync();cleanseRanges(view,near,null,null,near);
 delete vitals[4].ailments;delete vitals[1].ailments;sync();
 cleanseRanges(view,null,null,null,null);
 assert.equal(run('pendingSkill'),null);
});

test('unknown bearings cannot imply reach, and cooldown or MP updates cannot change distance',()=>{
 const {s,sync,alarm,ranges}=dangerHud();
 for(const invalid of [undefined,null,-1,17,'1',false,1.2]){
   s.compass=[-1,invalid];sync();
   assert.deepEqual(ranges(),['ไม่ทราบระยะ']);
 }
 for(const [i,arrow] of [...'→↘↓↙←↖↑↗'].entries()){
   s.compass[1]=i+9;sync();
   assert.deepEqual(ranges(),[arrow+' ไกลเกิน']);
   s.compass[1]=i+1;sync();
   assert.deepEqual(ranges(),['ในระยะ']);
 }
 const original=alarm();
 s.skills={known:[{key:'shield',mp:10,wait:19000}]};
 s.progress={mp:0,ailments:{silence:2}};
 sync(150);
 assert.equal(alarm(),original);
 assert.deepEqual(ranges(),['ในระยะ']);
});

test('party rows mark each controlled ally independently of the group alert and boss danger',()=>{
 const {s,sync,labels,hud,panel,vitals,run}=dangerHud();
 const marked=box=>box.children.filter(row=>row['data-control']==='on').map(row=>row.children[0].textContent);
 const check=(...names)=>{
   sync();
   assert.deepEqual(marked(hud),names);
   assert.deepEqual(marked(panel),names);
 };
 vitals[0].ailments={root:2};
 vitals[1].ailments={slow:3,poison:6};
 vitals[2].ailments={silence:2};
 check('ดาว');
 vitals[1].ailments.stun=2;
 vitals[3].ailments={root:3,stun:1};
 check('ปุย','ดาว','เมฆ');
 assert.deepEqual(labels(),['⚠ วงกระทืบ','ปุย']);
 assert.equal(panel.children[1]['data-danger'],'on');
 assert.match(panel.children[1].children.find(el=>el.className==='partyShield').textContent,/18/);
 vitals[2].hp=0;vitals[3].map='field';delete vitals[1].ailments.stun;
 check();
 assert.deepEqual(labels(),['⚠ วงกระทืบ','ปุย']);
 s.world.map='town';vitals[3].map='town';check();
 assert.equal(run('pendingSkill'),null);
});

function supportScreen(solo){
 let ctx;
 const ui=client('',context=>ctx=context,solo);
 const run=code=>vm.runInContext(code,ctx);
 const members=['Me','Friend'].map(id=>({id,name:id}));
 const partyVitals=members.map(({id})=>({id,hp:100,maxHP:100,map:'field'}));
 const known=['mend','bloom','renew','shield'].map((key,i)=>({key,name:key,mp:[6,12,12,10][i],wait:0}));
 const skills={practice:true,bar:['mend','bloom','rally','ward','flow','renew','spring','shield'],known};
 const s=ctx.state={self:'Me',world:{map:'field'},progress:{hp:100,mp:20},partyVitals,skills,
   compass:[-1,0],social:{party:{id:'team',members}}};
 run('snapshot=state;socialData=state.social');
 const repaint=()=>run('renderSupport(snapshot,socialData)');
 const box=ui.supportReady;
 const lines=()=>box.children.filter(el=>!el.hidden).map(el=>el.children.map(n=>n.textContent).join(' '));
 return {s,run,box,repaint,lines,ui};
}

function controlScreen(solo){
 const screen=supportScreen(solo);
 const {s}=screen;
 for(const id of ['Second','Third']){
   s.social.party.members.push({id,name:id});
   s.partyVitals.push({id,hp:100,maxHP:100,map:'field'});
 }
 s.compass.push(9,-1);
 s.partyVitals[1].ailments={root:3,stun:1};
 s.partyVitals[2].ailments={silence:2};
 return screen;
}

test('the CC alert counts distinct affected friends and updates reach even without equipped spells',()=>{
 const {s,run,ui,repaint,box,lines}=controlScreen();
 const [me,first,second,third]=s.partyVitals;
 const check=(total,near)=>{
   repaint();
   assert.equal(ui.controlAlert.hidden,total<2);
   if(total>=2){
     assert.equal(ui.controlCount.textContent,'เพื่อนติด CC '+total+' คน');
     assert.equal(ui.controlNear.textContent,'ในระยะ '+near);
   }
   assert.equal(run('pendingSkill'),null);
   assert.equal(run('pickAlly'),null);
 };
 s.skills={bar:[],known:[]};
 me.ailments={root:4};
 third.ailments={poison:6,slow:2};
 check(2,1);assert.equal(box.hidden,true);
 third.ailments.silence=1;check(3,1);
 s.compass[2]=8;check(3,2);
 s.compass=[-1,9,16,null];check(3,0);
 // Reordering vitals must not transfer a nearby healthy friend's reach to another ally.
 delete third.ailments.silence;
 [s.partyVitals[1],s.partyVitals[3]]=[third,first];
 s.compass=[-1,0,9,-1];check(2,0);
 s.skills={bar:['cleanse'],known:[{key:'cleanse',name:'ชำระล้าง',mp:8,wait:3.2}]};
 s.progress.mp=2;
 check(2,0);assert.match(lines()[0],/3\.2 วิ · ขาด 6 MP/);
 delete first.ailments.stun;check(2,0);
 delete first.ailments.root;check(1);
 first.ailments={stun:2};check(2,0);
 second.hp=0;check(1);
 second.hp=100;second.map='town';check(1);
 second.map='field';check(2,0);
 second.ailments={root:0,stun:Infinity,silence:'2'};check(1);
 second.ailments={root:-1,stun:1.1,silence:NaN};check(1);
 second.ailments={silence:2};s.social.party.members.splice(2,1);check(1);
 s.partyVitals[2]={...first};check(1);
 s.social.party.members.push({...s.social.party.members[1]});check(1);
});

test('the CC alert shows each far bearing in roster order, even without Cleanse or enough MP',()=>{
 const {s,run,ui,repaint}=controlScreen();
 const [me,first,second,third]=s.partyVitals;
 const check=(arrows,total,near)=>{
   repaint();
   assert.equal(ui.controlAlert.hidden,false);
   assert.equal(ui.controlCount.textContent,'เพื่อนติด CC '+total+' คน');
   assert.equal(ui.controlNear.textContent,'ในระยะ '+near);
   assert.equal(ui.controlFar.hidden,!arrows);
   if(arrows)assert.equal(ui.controlFar.textContent,arrows);
   assert.equal(run('pendingSkill'),null);
 };
 s.skills={bar:[],known:[]};
 me.ailments={root:2};
 third.ailments={slow:4,poison:2};
 s.compass=[13,0,9,16];
 const spoken=['ขวา','ขวาล่าง','ล่าง','ซ้ายล่าง','ซ้าย','ซ้ายบน','บน','ขวาบน'];
 for(const [i,arrow] of [...'→↘↓↙←↖↑↗'].entries()){
   s.compass[2]=9+i;check(arrow,2,1);
   assert.equal(ui.controlFar['aria-label'],'นอกระยะ Second ทาง'+spoken[i]);
   s.compass[2]=1+i;check('',2,2);
 }
 third.ailments.stun=2;
 [s.partyVitals[1],s.partyVitals[3]]=[third,first];
 s.compass=[13,16,16,9];check('→↗↗',3,0);
 assert.equal(ui.controlFar['aria-label'],'นอกระยะ Friend ทางขวา · Second ทางขวาบน · Third ทางขวาบน');
 const members=s.social.party.members;
 [members[2],members[3]]=[members[3],members[2]];
 check('→↗↗',3,0);
 assert.equal(ui.controlFar['aria-label'],'นอกระยะ Friend ทางขวา · Third ทางขวาบน · Second ทางขวาบน');
 members.push({...members[1]});
 s.skills={bar:['cleanse'],known:[{key:'cleanse',name:'ชำระล้าง',mp:8,wait:2}]};
 s.progress.mp=0;check('→↗↗',3,0);
 s.compass[1]=8;check('→↗',3,1);
 second.hp=0;check('→',2,1);
 second.hp=100;second.map='town';check('→',2,1);
 second.map='field';members.splice(3,1);check('→',2,1);
});

test('the CC alert never guesses missing or invalid bearings, or keeps arrows below two allies',()=>{
 const {s,ui,repaint}=controlScreen();
 for(const code of [undefined,null,-1,17,'9',false,9.2,NaN,Infinity]){
   s.compass[2]=9;repaint();assert.equal(ui.controlFar.hidden,false);
   s.compass[2]=code;repaint();
   assert.equal(ui.controlAlert.hidden,false);
   assert.equal(ui.controlFar.hidden,true);
   assert.equal(ui.controlNear.textContent,'ในระยะ 1');
 }
 delete s.compass;repaint();
 assert.equal(ui.controlAlert.hidden,false);
 assert.equal(ui.controlFar.hidden,true);
 assert.equal(ui.controlNear.textContent,'ในระยะ 0');
 s.compass=[-1,0,16];repaint();assert.equal(ui.controlFar.textContent,'↗');
 delete s.partyVitals[1].ailments;repaint();
 assert.equal(ui.controlAlert.hidden,true);
 assert.equal(ui.controlFar.hidden,true);
});

test('the CC alert clears on suspension, hidden pages, disconnection, travel and missing party data',()=>{
 const {s,run,ui,repaint}=controlScreen();
 const check=on=>{
   assert.equal(ui.controlAlert.hidden,!on);
   assert.equal(ui.controlFar.hidden,!on);
 };
 const visible=on=>{repaint();check(on)};
 visible(true);
 run('pauseGame()');check(false);visible(false);
 run('resumeGame()');visible(true);
 run('document.hidden=true');visible(false);
 run('document.hidden=false');visible(true);
 run('disconnected()');check(false);visible(false);
 run('failures=0');visible(true);
 s.progress.hp=0;visible(false);
 s.progress.hp=100;visible(true);
 s.world.map='town';for(const v of s.partyVitals)v.map='town';visible(false);
 s.world.map='meadow';for(const v of s.partyVitals)v.map='meadow';visible(true);
 const vitals=s.partyVitals;
 s.partyVitals=null;visible(false);
 s.partyVitals=vitals;visible(true);
 s.social.party=null;visible(false);
 const solo=controlScreen({});
 solo.repaint();assert.equal(solo.ui.controlAlert.hidden,true);
 assert.equal(solo.ui.controlFar.hidden,true);
});

function mendAfterBloom(){
 const h=supportScreen(),{s,run,repaint,box}=h;
 const party=s.social.party;
 s.progress.hp=s.partyVitals[0].hp=1;
 Object.assign(s.skills.known[0],{amount:26,target:'ally',range:250});
 Object.assign(s.partyVitals[1],{hp:28,maxHP:200});
 for(const [id,hp,maxHP] of [['Cloud',39,325],['Star',30,200]]){
   party.members.push({id,name:id});
   s.partyVitals.push({id,hp,maxHP,map:'field'});
   s.compass.push(0);
 }
 const activate=()=>run(`{
   const skills={...snapshot.skills,known:snapshot.skills.known.map(k=>k.key==='bloom'?{...k,wait:8}:k)};
   confirmHealing({...snapshot,skills},{type:'cast',key:'bloom',group:'team',practice:true});
   snapshot.skills=skills;
 }`);
 // Party deltas arrive independently of hotbar updates. Create the
 // buttons once, then let renderSupport handle changing HP and range.
 run('renderSkills(snapshot)');
 const buttons=h.ui.hotbar.children;
 const check=(id,percent)=>{
   repaint();
   const row=box.children[0];
   assert.equal(run('nextMend?.id'),id);
   const rings=buttons.filter(b=>b['data-mend-next']!=null);
   assert.deepEqual(rings,id?[buttons[0]]:[]);
   assert.equal(buttons[0]['aria-description'],id?'แนะนำให้ฮีล '+id+' ต่อหลังฮีลหมู่ กดเพื่อเลือกเป้าหมาย':undefined);
   if(id){
     assert.equal(row['data-state'],'followup');
     const info=row.children[1];
     assert.equal(info.textContent+info.children.map(el=>el.textContent).join(''),'แนะนำ '+id+' · '+percent+'%');
   }else assert.ok(box.hidden||row['data-state']!=='followup');
   assert.ok(run('!pickAlly&&!pendingSkill'));
 };
 return {...h,check,activate};
}

test('the follow-up and manual picker rank actual ratios and preserve party order on ties',()=>{
 const {s,check,activate}=mendAfterBloom();
 check();activate();check('Cloud',12);
 const [,friend,cloud,star]=s.partyVitals;
 Object.assign(cloud,{hp:41,maxHP:300});friend.hp=27;
 check('Friend',13); // 13.5% versus 13.67%.
 friend.hp=28;check('Cloud',13);
 cloud.hp=42;check('Friend',14); // exact tie
 s.compass[1]=9;check('Cloud',14);
 s.compass[2]=null;check('Star',15);
 star.hp=0;check();
 friend.map='town';s.compass[1]=0;check();
 star.hp=star.maxHP;check();
 s.compass[2]=0;cloud.hp=1;check('Cloud','<1');
 s.skills.known[1].wait=0;check();
 s.skills.known[1].wait=6;check(); // an existing cooldown alone cannot re-arm it
});

test('Mend stays manual while the follow-up respects MP, locks, cooldowns and team changes',()=>{
 const {s,activate,check}=mendAfterBloom();
 activate();check('Cloud',12);
 s.progress.mp=5;check();
 s.progress.mp=6;s.progress.ailments={silence:1};check();
 s.progress.ailments={stun:1};check();
 s.progress.ailments={root:1};check('Cloud',12);
 s.skills.known[0].wait=.5;check();
 s.skills.known[0].wait=0;check('Cloud',12);
 s.social.party.members.pop();check();
 s.social.party.members.push({id:'Star',name:'Star'});check();
});

test('a moving recommendation updates the Mend hint without toggling the ring or rewriting the skill label',()=>{
 const {s,ui,check,activate}=mendAfterBloom(),button=ui.hotbar.children[0];
 const writes=[],label=button['aria-label'];
 button.getAttribute=k=>button[k]??null;
 button.setAttribute=(key,value)=>{writes.push(key);button[key]=value};
 button.removeAttribute=key=>{writes.push(key);delete button[key]};
 activate();check('Cloud',12);
 assert.deepEqual(writes,['data-mend-next','aria-description']);
 writes.length=0;
 s.partyVitals[2].hp=40;check('Cloud',12);
 assert.deepEqual(writes,[]);
 s.partyVitals[2].hp=65;check('Friend',14);
 assert.deepEqual(writes,['aria-description']);
 assert.equal(button['aria-label'],label);
 assert.equal(button['data-slot'],'1');
 writes.length=0;
 s.compass=[-1,9,9,9];check();check();
 assert.deepEqual(writes,['data-mend-next','aria-description']);
});

test('a stale cooldown, party change, switched kit or disconnect cannot start or revive a follow-up',()=>{
 const first=mendAfterBloom();
 first.s.skills.known[1].wait=4;first.activate();first.check();
 for(const action of ["state.social.party.id='other'","state.world.map='meadow'",
     'state.skills.practice=false','state.skills.bar[0]=null','state.progress.hp=0','clearSupport()']){
   const {activate,check,run}=mendAfterBloom();
   activate();check('Cloud',12);run(action);check();
   assert.equal(run('afterBloom'),null);
 }
});

test('Bloom count yields to blocked casts, follows the equipped slot and clears on leaving the party',()=>{
 const {s,run,box,repaint,lines}=supportScreen();
 s.partyVitals[1].hp=10;s.partyVitals[1].maxHP=200;
 repaint();const original=lines();
 run("readiness.previewBloom('ยังวิกฤต 1 คน')");
 const check=(slot,state,text)=>{
   repaint();
   const row=box.children[slot];
   assert.equal(row['data-state'],state);assert.equal(row.children[1].textContent,text);
 };
 check(1,'warning','ยังวิกฤต 1 คน');
 s.skills.known[1].wait=3;
 check(1,'wait','3.0 วิ');
 s.skills.known[1].wait=0;
 [s.skills.bar[0],s.skills.bar[1]]=[s.skills.bar[1],s.skills.bar[0]];
 check(0,'warning','ยังวิกฤต 1 คน');
 assert.equal(box.children[1]['data-state'],'ready');
 const party=s.social.party;
 s.social.party=null;repaint();assert.equal(box.hidden,true);
 s.social.party=party;
 [s.skills.bar[0],s.skills.bar[1]]=[s.skills.bar[1],s.skills.bar[0]];
 repaint();assert.deepEqual(lines(),original);
});

test('Cleanse HUD follows slot five, counts each afflicted ally once and never queues a cast',()=>{
 const {s,run,box,repaint,lines}=supportScreen();
 repaint();
 const original=lines(),[me,friend]=s.partyVitals;
 const card={key:'cleanse',name:'ชำระล้าง',mp:8,wait:0};
 s.skills.known.push(card);
 s.skills.bar[4]='cleanse';
 function check(text,state='wait'){
   repaint();
   const row=box.children[2];
   assert.ok(!row.hidden);
   assert.match(row.children[0].textContent,/^5 /);
   assert.equal(row.children[1].textContent,text);
   assert.equal(row['data-state'],state);
   assert.equal(run('pendingSkill'),null);
   assert.equal(run('pickAlly'),null);
 }
 check('ไม่มีสถานะ');
 friend.ailments={poison:6,root:3};
 check('พร้อม 1 คน','ready');
 me.ailments=s.progress.ailments={slow:2};
 check('พร้อม 2 คน (รวมเรา)','ready');
 delete friend.ailments;
 check('พร้อมเฉพาะเรา','self');
 card.wait=3.2;s.progress.mp=3;
 me.ailments=s.progress.ailments={silence:2,stun:1};
 check('สตัน · 3.2 วิ · ขาด 5 MP');
 delete me.ailments.stun;
 check('ใบ้ · 3.2 วิ · ขาด 5 MP');
 delete me.ailments;delete s.progress.ailments;
 card.wait=0;s.progress.mp=20;s.skills.bar[4]='flow';repaint();
 assert.deepEqual(lines(),original);
});

test('learned Cleanse ignores dead and off-map friends and distinguishes far from missing directions',()=>{
 const {s,box,repaint}=supportScreen();
 s.skills.practice=false;
 s.skills.known.push({key:'cleanse',name:'ชำระล้าง',mp:8,wait:0});
 s.skills.bar=[null,'cleanse'];
 const other={id:'Other',hp:100,maxHP:100,map:'field',ailments:{stun:2}};
 s.partyVitals.push(other);
 s.social.party.members.push({id:other.id,name:other.id});
 const cue=()=>{repaint();return box.children[0].children[1].textContent};
 // An unaffected friend is close enough to allow casting, but needs no cleanse.
 assert.equal(cue(),'ไม่ทราบระยะ');
 s.compass[2]=9;assert.equal(cue(),'ไกลเกิน');
 s.compass[2]=8;assert.equal(cue(),'พร้อม 1 คน');
 s.partyVitals[1].ailments={slow:3};
 assert.equal(cue(),'พร้อม 2 คน');
 assert.equal(box.children[0]['data-state'],'ready');
 other.hp=0;assert.equal(cue(),'พร้อม 1 คน');
 other.hp=100;other.map='meadow';assert.equal(cue(),'พร้อม 1 คน');
 s.partyVitals[1].ailments={root:0,stun:-1,silence:Infinity,slow:'3'};
 assert.equal(cue(),'ไม่มีสถานะ');
});

test('team hints follow equipped slots, vitals, overlapping locks and mana without queuing a cast',()=>{
 const {s,run,box,repaint,lines}=supportScreen();
 repaint();
 assert.equal(box.hidden,false);
 assert.deepEqual(lines(),['1 ฮีล HP เต็ม','2 ฮีลหมู่ HP เต็ม','6 ฮีลต่อเนื่อง HP เต็ม','8 โล่ พร้อม']);
 const first=box.children[0];
 s.partyVitals[1].hp=70;
 s.progress.ailments={root:3};
 repaint();
 assert.equal(first,box.children[0]);
 assert.equal(first['data-state'],'ready');
 assert.equal(lines()[0],'1 ฮีล พร้อม');
 s.skills.known[0].wait=3.8;s.progress.mp=3;s.progress.ailments={silence:2};
 repaint();
 assert.equal(lines()[0],'1 ฮีล ใบ้ · 3.8 วิ · ขาด 3 MP');
 assert.equal(first['data-state'],'wait');
 s.progress.mp=6;s.progress.ailments={stun:1};repaint();
 assert.equal(lines()[0],'1 ฮีล สตัน · 3.8 วิ');
 delete s.progress.ailments;
 s.skills.known[0].wait=0;
 s.skills.practice=false;s.skills.bar=['shield',null,'mend'];repaint();
 assert.deepEqual(lines(),['1 โล่ ขาด 4 MP','3 ฮีล พร้อม']);
 s.progress.mp=10;s.partyVitals[1].shield=[18,9];repaint();
 assert.deepEqual(lines(),['1 โล่ พร้อมเฉพาะเรา','3 ฮีล พร้อม']);
 assert.equal(first['data-state'],'self');
 assert.equal(run('pendingSkill'),null);
 assert.equal(run('pickAlly'),null);
 s.skills.bar=['rally','ward'];repaint();
 assert.equal(box.hidden,true);
 assert.equal(box.children.length,0);
});

test('team hints use each living peer on the current map and clear on suspension or loss of party',()=>{
 const {s,run,box,repaint,lines}=supportScreen();
 s.partyVitals.push({id:'Other',hp:50,maxHP:100,map:'field'});
 s.social.party.members.push({id:'Other',name:'Other'});
 s.compass.push(9);repaint();
 assert.equal(lines()[0],'1 ฮีล ไกลเกิน');
 s.compass[2]=-1;repaint();
 assert.equal(lines()[0],'1 ฮีล ไม่ทราบระยะ');
 s.compass[2]=8;repaint();
 assert.equal(lines()[0],'1 ฮีล พร้อม');
 s.partyVitals[2].hp=0;repaint();
 assert.equal(lines()[0],'1 ฮีล HP เต็ม');
 s.partyVitals[1].map='meadow';repaint();
 assert.equal(lines()[0],'1 ฮีล ไม่มีเพื่อนใกล้');
 s.world.map='town';repaint();
 assert.equal(box.hidden,true);
 s.world.map='field';repaint();
 assert.equal(box.hidden,false);
 run('suspend()');
 assert.equal(box.hidden,true);
 assert.equal(box.children.length,0);
 repaint();assert.equal(box.hidden,false);
 s.social.party=null;repaint();
 assert.equal(box.hidden,true);
 const solo=supportScreen({});
 solo.repaint();assert.equal(solo.box.hidden,true);
});

function healPicker(slot=0,prepare){
 const {run,s,sync,vitals,warning}=dangerHud();
 const box=run("$('supportBox')");
 box.showModal=function(){this.open=true};
 box.close=function(){this.open=false};
 run("token='local';performance={now:()=>ms}");
 const bar=['mend','flow'];
 s.skills={bar,known:bar.map((key,i)=>({key,name:key,target:'ally',range:250,
   amount:i?10:26,mp:i?10:6,cooldown:4000,wait:0}))};
 s.progress={mp:40};
 s.compass=[-1,0,1,2,3];
 vitals[2].hp=20;
 // The warning's first ally slot now belongs to the last name in the party list.
 [vitals[1],vitals[4]]=[vitals[4],vitals[1]];
 prepare?.(s);
 sync();
 run('useSlot('+slot+')');
 const rows=run("$('supportList').children");
 assert.equal(box.open,true);
 assert.deepEqual(rows.map(b=>b.children[0].textContent),['ปุย','ดาว','เมฆ','ฝน']);
 function update(now){
   sync(now);
   run('renderSupport(snapshot,socialData)');
 }
 return {box,run,rows,s,update,vitals,warning};
}

test('the release that opens a support dialog cannot also choose a player or close it',()=>{
 for(const slot of [0,1]){
   const {box,run,rows}=healPicker(slot);
   const click={pointerType:'touch',pointerId:2,detail:0};
   rows[2].onclick(click);
   run("$('supportClose')").onclick(click);
   assert.ok(box.open);assert.equal(run('pendingSkill'),null);
   rows[0].onpointerdown(click);rows[0].onpointercancel(click);rows[0].onclick(click);
   rows[1].onpointerdown(click);rows[2].onclick(click);
   assert.ok(box.open);assert.equal(run('pendingSkill'),null);
   const choice={pointerType:'touch',pointerId:3,detail:1};
   rows[1].onpointerdown(choice);rows[1].onclick(choice);
   assert.equal(box.open,false);assert.equal(run('pendingSkill.ally'),'p2');
 }
 const keyboard=healPicker();
 keyboard.rows[0].onclick({pointerId:-1,pointerType:'',detail:0});
 assert.equal(keyboard.run('pendingSkill.ally'),'p1');
});

function mendWarning(row,label){
 const badge=row.children[4];
 assert.equal(badge?.className,'healDanger');
 assert.equal(badge.hidden,!label);
 assert.equal(row['data-danger']==='on',!!label);
 if(label)assert.equal(badge.textContent,label);
}

function mendShield(row,label=''){
 const badge=row.children.find(el=>el.className==='healShield');
 assert.ok(badge);
 assert.equal(badge.hidden,!label);
 if(label)assert.equal(badge.textContent.replace(/\s+/g,' '),label);
}

function mendEffects(row){
 const group=row.children.find(el=>el.className==='healEffects');
 assert.ok(group);
 assert.deepEqual(group.children.map(el=>el['data-condition']),['stun','root','silence','slow','poison']);
 return group.children;
}

function hasMendEffects(el){
 return ['healEffects','healPoison','healCondition'].includes(el.className)||el.children.some(hasMendEffects);
}

function mendPoison(row,label=''){
 const badge=mendEffects(row).find(el=>el.className==='healPoison');
 assert.ok(badge);
 assert.equal(badge.hidden,!label);
 assert.equal(badge.textContent.replace(/\s+/g,' '),label);
}

function mendConditions(row,expected={}){
 const badges=mendEffects(row).filter(el=>el.className==='healCondition');
 assert.equal(badges.length,4);
 for(const key of ['stun','silence','root','slow']){
   const badge=badges.find(el=>el['data-condition']===key);
   assert.ok(badge,key);
   assert.equal(badge.hidden,!expected[key],key);
   assert.equal(badge.textContent.replace(/\s+/g,' '),expected[key]??'',key);
 }
}

function mendForecast(row,critical,percent,stillCritical=false){
 const badge=row.children[7],heart=row.children[8];
 assert.equal(row['data-critical'],String(critical));
 assert.equal(heart.className,'healCritical');
 assert.equal(heart.hidden,!critical);
 assert.match(heart['aria-label'],/HP วิกฤต ต่ำกว่า 15%/);
 assert.equal(badge.className,'healForecast');
 assert.equal(row.disabled,percent===undefined);
 assert.equal(row.children[3].hidden,row.disabled);
 assert.equal(badge.hidden,row.disabled);
 assert.equal(badge['data-percent']??'',percent??'');
 assert.equal(badge['data-still-critical'],stillCritical?'true':undefined);
 assert.equal(badge.textContent,percent?(stillCritical?'ยังวิกฤต ':'หลังฮีล ')+percent+'%':'');
 if(row.disabled)assert.equal(row.children[2].style.backgroundSize,'');
}

test('Mend shows the actual and projected HP separately on either side of the 15% boundary',()=>{
 const {rows,vitals,s,run,update}=healPicker(0,s=>{
   Object.assign(s.partyVitals[4],{hp:3,maxHP:200,shield:[90,10]});
   Object.assign(s.partyVitals[2],{hp:4,maxHP:200});
   Object.assign(s.partyVitals[3],{hp:5,maxHP:200});
   Object.assign(s.partyVitals[1],{hp:92,maxHP:100});
 });
 const bars=rows.map(b=>b.children[2]);
 assert.deepEqual(bars.map(b=>b.value),[3,4,5,92]);
 assert.deepEqual(bars.map(b=>b.style.backgroundSize),['14.5% 100%','15% 100%','15.5% 100%','100% 100%']);
 mendForecast(rows[0],true,'14',true);
 mendForecast(rows[1],true,'15');
 mendForecast(rows[2],true,'15');
 mendForecast(rows[3],false,'100');
 assert.equal(rows[3].children[1].textContent,'HP 92/100 · +8');
 mendShield(rows[0],'โล่ 90 (10 วิ)');
 s.skills.known[0].amount=27;update(50);
 mendForecast(rows[0],true,'15');
 assert.equal(bars[0].value,3);
 assert.equal(bars[0].style.backgroundSize,'15% 100%');
 vitals[4].hp=4;update(100);
 mendForecast(rows[0],true,'15');
 assert.equal(bars[0].style.backgroundSize,'15.5% 100%');
 assert.equal(bars[0].value,4);
 assert.equal(run('pendingSkill'),null);
});

test('Mend removes the projected gain and post-heal warning when the target becomes ineligible',()=>{
 const {rows,s,vitals,update,run}=healPicker(0,s=>{
   Object.assign(s.partyVitals[4],{hp:1,maxHP:400});
 });
 const row=rows[0],bar=row.children[2];
 mendForecast(row,true,'6',true);
 s.compass[4]=9;update(50);
 mendForecast(row,true);
 assert.equal(bar.value,1);
 assert.equal(bar.hidden,false);
 s.compass[4]=0;update(100);
 mendForecast(row,true,'6',true);
 assert.equal(bar.style.backgroundSize,'6.75% 100%');
 vitals[4].hp=400;update(150);
 mendForecast(row,false);
 assert.equal(bar.value,400);
 vitals[4].hp=1;update(200);
 mendForecast(row,true,'6',true);
 run("$('supportClose').onclick();useSlot(1)");
 const mana=run("$('supportList').children");
 assert.ok(mana.every(b=>!b.children[2].style.backgroundSize));
 assert.equal(run('pendingSkill'),null);
});

test('Mend distinguishes critical HP now from capped HP after healing, without reordering or casting',()=>{
 const {s,rows,run,vitals,update}=healPicker(0,s=>{
   s.partyVitals[0].hp=1; // The caster never appears among the four choices.
   Object.assign(s.partyVitals[4],{hp:29,maxHP:200});
   Object.assign(s.partyVitals[2],{hp:30,maxHP:200});
   s.partyVitals[3].hp=96;
   Object.assign(s.partyVitals[1],{hp:1,maxHP:3000});
 });
 const order=rows.slice();
 mendForecast(rows[0],true,'27'); // 55/200, excluding the shield.
 mendForecast(rows[1],false,'28');
 mendForecast(rows[2],false,'100');
 mendForecast(rows[3],true,'<1',true);
 assert.equal(rows[0].children[3].textContent,'HP 14%');
 assert.equal(rows[3].children[3].textContent,'แนะนำ · <1%');
 assert.equal(rows[2].children[1].textContent,'HP 96/100 · +4');
 assert.equal(rows[3]['data-recommended'],'true');
 vitals[4].hp=30;vitals[2].hp=29;vitals[1].hp=3000;
 Object.assign(vitals[3],{hp:173,maxHP:200});update(100);
 mendForecast(rows[0],false,'28');
 mendForecast(rows[1],true,'27');
 mendForecast(rows[2],false,'99'); // 199/200 must not promise a full bar.
 mendForecast(rows[3],false);
 assert.equal(rows[0].children[3].textContent,'HP 15%');
 assert.equal(rows[1].children[3].textContent,'แนะนำ · 14%');
 s.skills.known[0].amount=27;update(200);
 mendForecast(rows[2],false,'100');
 assert.equal(rows[1]['data-recommended'],'true');
 order.forEach((row,i)=>assert.equal(run("$('supportList').children")[i],row));
 assert.equal(run('pendingSkill'),null);
});

test('Mend clears disabled forecasts, keeps remote critical warnings and never carries either into Flow',()=>{
 const {s,vitals,rows,update,run}=healPicker();
 const friend=vitals[4],row=rows[0];
 friend.hp=14;update(50);mendForecast(row,true,'40');
 s.compass[4]=9;update(100);mendForecast(row,true);
 friend.map='town';update(150);mendForecast(row,true);
 friend.map='meadow';s.compass[4]=0;friend.hp=0;update(200);mendForecast(row,false);
 friend.hp=12;friend.maxHP=Infinity;update(210);mendForecast(row,false);
 assert.equal(row.children[2].hidden,true);
 friend.maxHP=100;s.skills.known[0].amount=undefined;update(220);mendForecast(row,true);
 row.onclick();assert.equal(run('pendingSkill'),null);
 s.skills.known[0].amount=26;friend.hp=1;update(250);mendForecast(row,true,'27');
 run("$('supportClose').onclick();useSlot(1)");
 const mana=run("$('supportList').children");
 assert.ok(mana.every(b=>b['data-critical']===undefined&&
   !b.children.some(el=>el.className==='healForecast'||el.className==='healCritical')));
 assert.equal(mana[0].children[1].textContent,'MP 30/40 · +10');
 assert.equal(run('pendingSkill'),null);
});

test('Mend tracks simultaneous conditions by ally ID and clears each timer independently',()=>{
 const {rows,run,vitals,update}=healPicker(0,s=>{
   s.partyVitals[4].ailments={slow:4,stun:1,root:3,poison:6,silence:2};
   s.partyVitals[1].ailments={root:4};
   s.partyDanger=16;
 });
 const [first,low,,last]=rows;
 mendConditions(first,{stun:'สตัน 1 วิ',silence:'ใบ้ 2 วิ',root:'ตรึงร่าง 3 วิ',slow:'สโลว์ 4 วิ'});
 mendConditions(last,{root:'ตรึงร่าง 4 วิ'});
 mendConditions(low);
 mendPoison(first,'พิษ 6 วิ');
 mendShield(first,'โล่ 18 (8 วิ)');
 mendWarning(first,'⚠ วงกระทืบ');
 assert.equal(first.disabled,false);
 assert.equal(first.children[1].textContent,'HP 85/100 · +15');
 assert.equal(low['data-recommended'],'true');
 vitals[4].ailments={silence:1,slow:3,poison:5,root:2};update(1000);
 mendConditions(first,{silence:'ใบ้ 1 วิ',root:'ตรึงร่าง 2 วิ',slow:'สโลว์ 3 วิ'});
 mendPoison(first,'พิษ 5 วิ');
 delete vitals[4].ailments;update(1100);
 mendConditions(first);mendPoison(first);
 mendShield(first,'โล่ 18 (8 วิ)');mendWarning(first,'⚠ วงกระทืบ');
 mendConditions(last,{root:'ตรึงร่าง 4 วิ'});
 assert.equal(low['data-recommended'],'true');
 assert.equal(run('pendingSkill'),null);
 last.onclick();assert.equal(run('pendingSkill.ally'),'p4');
});

test('practice Mend keeps control badges separate from eligibility, death, travel and Flow',()=>{
 const {s,vitals,rows,run,update}=healPicker(0,s=>{
   s.world.map='field';
   s.skills.practice=true;
   for(const v of s.partyVitals)v.map='field';
 });
 const friend=vitals[4],row=rows[0];
 const active={silence:'ใบ้ 3 วิ'};
 friend.ailments={silence:3};friend.hp=100;update(100);
 mendConditions(row,active);assert.equal(row.disabled,true);
 friend.hp=50;s.compass[4]=9;update(200);
 mendConditions(row,active);assert.equal(row.disabled,true);
 friend.hp=0;update(300);mendConditions(row);
 friend.hp=50;friend.map='town';update(400);mendConditions(row);
 friend.map='field';friend.ailments={stun:-1,root:0,slow:Infinity,silence:'3'};update(500);
 mendConditions(row);
 friend.ailments={silence:3};update(600);mendConditions(row,active);
 run("$('supportClose').onclick();useSlot(1)");
 assert.ok(!run("$('supportList').children").some(hasMendEffects));
 assert.equal(run('pendingSkill'),null);
});

test('Mend shows poison by ally ID even at full HP with a shield and danger',()=>{
 const {s,rows,run,vitals,update}=healPicker(0,s=>{
   s.partyVitals[4].hp=100;
   s.partyVitals[4].ailments={poison:6};
   s.partyVitals[2].ailments={poison:4,root:2};
   s.partyVitals[2].shield=[18,12];
   s.partyDanger=20;
 });
 const [first,low,third,last]=rows;
 mendPoison(first,'พิษ 6 วิ');
 mendShield(first,'โล่ 18 (8 วิ)');
 mendWarning(first,'⚠ วงกระทืบ');
 assert.equal(first.disabled,true);
 assert.equal(first.children[1].textContent,'HP เต็ม');
 mendPoison(low,'พิษ 4 วิ');
 mendPoison(third);mendPoison(last);
 assert.equal(low['data-recommended'],'true');

 // A poison tick is absorbed: the badge remains while the HP bar stays full.
 vitals[4].shield=[15,6];vitals[4].ailments={poison:4};update(2000);
 mendPoison(first,'พิษ 4 วิ');mendShield(first,'โล่ 15 (6 วิ)');
 assert.equal(first.children[2].value,100);
 // A cleanse removes poison while leaving the shield and existing selection.
 delete vitals[4].ailments;update(2100);
 mendPoison(first);mendShield(first,'โล่ 15 (6 วิ)');
 // Natural expiry removes only poison even if a different ailment remains.
 vitals[2].ailments={poison:1,root:2};update(3000);mendPoison(low,'พิษ 1 วิ');
 vitals[2].ailments={root:1};update(4000);mendPoison(low);
 assert.equal(low['data-recommended'],'true');
 rows.forEach((row,i)=>assert.equal(run("$('supportList').children")[i],row));
 assert.equal(run('pendingSkill'),null);
 low.onclick();assert.equal(run('pendingSkill.ally'),'p2');
});

test('Mend poison stays visible out of range, clears on death or map change and never enters Flow',()=>{
 const {s,vitals,rows,run,update}=healPicker(0,s=>{
   s.world.map='field';
   s.skills.practice=true;
   for(const v of s.partyVitals)v.map='field';
 });
 const friend=vitals[4],row=rows[0];
 friend.ailments={poison:6};s.compass[4]=9;update(100);
 mendPoison(row,'พิษ 6 วิ');assert.equal(row.disabled,true);
 friend.hp=0;update(200);mendPoison(row);
 friend.hp=50;friend.map='town';update(300);mendPoison(row);
 friend.map='field';update(400);mendPoison(row,'พิษ 6 วิ');
 for(const poison of [0,-1,NaN,Infinity,'3',undefined]){
   friend.ailments={poison};update(500);mendPoison(row);
 }
 friend.ailments={poison:2};update(600);mendPoison(row,'พิษ 2 วิ');
 run("$('supportClose').onclick();useSlot(1)");
 assert.ok(!run("$('supportList').children").some(hasMendEffects));
 assert.equal(run('pendingSkill'),null);
});

test('Mend tracks each shield by ally ID through absorption and break without changing HP or targeting',()=>{
 const {rows,run,vitals,update}=healPicker(0,s=>{
   s.partyVitals[2].shield=[18,12];
   s.partyDanger=6;
 });
 const [first,low,,last]=rows;
 // p1 is fourth in the incoming vitals and first on screen.
 mendShield(first,'โล่ 18 (8 วิ)');
 mendShield(last);
 mendShield(low,'โล่ 18 (12 วิ)');
 mendWarning(low,'⚠ วงกระทืบ');
 assert.equal(low['data-recommended'],'true');
 vitals[4].shield=[18,7];
 vitals[2].shield=[6,11];
 update(1000);
 mendShield(low,'โล่ 6 (11 วิ)');
 mendWarning(low,'⚠ วงกระทืบ');
 assert.equal(low.children[1].textContent,'HP 20/100 · +26');
 assert.equal(low.children[2].value,20);
 delete vitals[2].shield;
 update(1100);
 mendShield(low);
 mendWarning(low,'⚠ วงกระทืบ');
 mendShield(first,'โล่ 18 (7 วิ)');
 const current=run("$('supportList').children");
 rows.forEach((row,i)=>assert.equal(current[i],row));
 assert.deepEqual(current.filter(row=>row['data-recommended']==='true'),[low]);
 assert.equal(run('pendingSkill'),null);
 first.onclick();
 assert.equal(run('pendingSkill.ally'),'p1');
});

test('Mend shows a shield for full or distant allies and clears it for death or a different map',()=>{
 const {s,vitals,rows,run,update}=healPicker();
 const friend=vitals[4],row=rows[0];
 function check(now,reason,shield){
   update(now);
   mendShield(row,shield);
   assert.equal(row.children[1].textContent,reason);
   assert.equal(row.disabled,true);
   row.onclick();
   assert.equal(run('pendingSkill'),null);
 }
 friend.hp=100;check(50,'HP เต็ม','โล่ 18 (8 วิ)');
 friend.hp=50;s.compass[4]=9;check(100,'→ อยู่นอกระยะ','โล่ 18 (8 วิ)');
 friend.hp=0;check(150,'หมดสติ');
 friend.hp=50;check(200,'→ อยู่นอกระยะ','โล่ 18 (8 วิ)');
 friend.map='town';check(250,'ต่างแผนที่');
 friend.map='meadow';
 friend.shield=[0,8];check(300,'→ อยู่นอกระยะ');
 friend.shield=[18,0];check(350,'→ อยู่นอกระยะ');
});

test('practice Mend reflects shield casts, remaining seconds and expiry while Flow stays unchanged',()=>{
 const {vitals,rows,run,update}=healPicker(0,s=>{
   s.world.map='field';
   s.skills.practice=true;
   for(const v of s.partyVitals)v.map='field';
 });
 const friend=vitals[2],row=rows[1];
 mendShield(row);
 friend.shield=[18,12];update(100);
 mendShield(row,'โล่ 18 (12 วิ)');
 assert.ok(rows.every(b=>b['data-danger']!=='on'));
 delete vitals[4].shield;
 friend.shield=[18,1];update(11100);
 mendShield(row,'โล่ 18 (1 วิ)');
 delete friend.shield;update(12100);
 mendShield(row);
 assert.equal(run('pendingSkill'),null);
 friend.shield=[18,12];update(20100);
 mendShield(row,'โล่ 18 (12 วิ)');
 run("$('supportClose').onclick();useSlot(1)");
 const mana=run("$('supportList').children");
 assert.equal(mana[0].children[1].textContent,'MP 30/40 · +10');
 assert.ok(mana.every(b=>!b.children.some(el=>el.className==='healShield')));
});

test('Mend marks exposed names by vitals ID without moving the recommendation or choosing a target',()=>{
 const {box,rows,s,run,update}=healPicker();
 const [first,low,third,last]=rows;
 mendWarning(first);
 mendWarning(last,'⚠ วงกระทืบ');
 s.partyDanger=10;
 update(100);
 mendWarning(third,'⚠ วงกระทืบ');
 mendWarning(last,'⚠ วงกระทืบ');
 mendWarning(low);
 assert.equal(rows[3],last);
 assert.deepEqual(rows.filter(b=>b['data-recommended']==='true'),[low]);
 assert.match(low.children[3].textContent,/20%/);
 assert.equal(run('pendingSkill'),null);
 last.onclick();
 assert.equal(box.open,false);
 assert.equal(run('pendingSkill.key'),'mend');
 assert.equal(run('pendingSkill.ally'),'p4');
});

test('Mend keeps the warning for a distant or healthy friend, clearing it on death, travel or escape',()=>{
 const {s,vitals,rows,run,update}=healPicker();
 const friend=vitals[1],row=rows[3];
 function check(now,reason,marked){
   update(now);
   assert.equal(rows[3],row);
   mendWarning(row,marked?'⚠ วงกระทืบ':null);
   assert.equal(row.disabled,!!reason);
   if(reason){
     assert.equal(row.children[1].textContent,reason);
     row.onclick();
   }
   assert.equal(run('pendingSkill'),null);
 }
 s.compass[1]=9;check(50,'→ อยู่นอกระยะ',true);
 s.compass[1]=0;friend.hp=100;check(100,'HP เต็ม',true);
 friend.hp=0;check(150,'หมดสติ',false);
 friend.hp=10;friend.map='town';check(200,'ต่างแผนที่',false);
 friend.map='meadow';check(250,null,true);
 assert.equal(row['data-recommended'],'true');
 assert.equal(row.children[3].hidden,false);
 assert.equal(row.children[2].value,10);
 s.bossTarget=friend.id; // A locked target can still leave the attack.
 s.partyDanger=null;check(300,null,false);
 s.partyDanger='2';check(350,null,false);
});

test('Mend tracks ring and charge warnings through local expiry without a new packet',()=>{
 const {s,rows,run,warning,update}=healPicker();
 const row=rows[3];
 s.bossWarning={...warning,id:8,kind:'moon',inner:76,radius:168};
 update(200);
 mendWarning(row,'⚠ วงแหวน');
 s.bossWarning={...warning,id:9,kind:'charge',radius:32,tx:1080,ty:438};
 update(400);
 run('ms=1749;bossStatus(snapshot,ms)');
 mendWarning(row,'⚠ แนวพุ่ง');
 run('ms=1750;bossStatus(snapshot,ms)');
 mendWarning(row);
 assert.equal(run('pendingSkill'),null);
});

test('Flow does not inherit Mend warnings even when all four allies are exposed',()=>{
 const {s,rows,update,run}=healPicker(1);
 s.partyDanger=30;
 update(100);
 assert.ok(rows.every(b=>b['data-danger']!=='on'&&(!b.children[4]||b.children[4].hidden)));
 assert.equal(rows[0].children[1].textContent,'MP 30/40 · +10');
 assert.equal(run('pendingSkill'),null);
});

function selfWarning(run,text=''){
 const note=run("$('supportSelf')");
 assert.equal(note.hidden,!text);
 assert.equal(note.textContent,text);
}

test('Mend opens with a personal stomp warning and counts down without ally flags or new packets',()=>{
 const {run,rows,update}=healPicker(0,s=>{
   s.bossWarning.inside=true;
   s.bossTarget='p1';
   s.partyDanger=null;
 });
 selfWarning(run,'⚠ คุณอยู่ในวงกระทืบ · 1.4 วิ');
 for(const row of rows)mendWarning(row);
 // The 1400 ms windup loses half of the mocked 100 ms round trip.
 run('ms=50;bossStatus(snapshot,ms)');
 selfWarning(run,'⚠ คุณอยู่ในวงกระทืบ · 1.3 วิ');
 run('ms=1349;bossStatus(snapshot,ms)');
 selfWarning(run,'⚠ คุณอยู่ในวงกระทืบ · 0.1 วิ');
 run('ms=1350;bossStatus(snapshot,ms)');
 selfWarning(run);
 update(1450); // A late duplicate of the same warning cannot restart it.
 selfWarning(run);
 assert.equal(run('pendingSkill'),null);
});

test('Mend updates the rooted healer warning within a tenth, then closes on stun',()=>{
 const {run,s,box,rows,update}=healPicker(0,s=>{
   s.progress.hp=85;
   s.progress.ailments={root:3};
   s.bossWarning.inside=true;
 });
 const alert=run("$('supportAlert')"),note=run("$('supportSelf')");
 selfWarning(run,'ตรึงร่าง · วงกระทืบ 1.4 วิ');
 assert.equal(note['data-immobile'],'root');
 assert.match(alert.textContent,/เดินไม่ได้/);
 delete s.progress.ailments;update(10);
 selfWarning(run,'⚠ คุณอยู่ในวงกระทืบ · 1.4 วิ');
 assert.ok(!note['data-immobile']);
 assert.doesNotMatch(alert.textContent,/เดินไม่ได้/);
 assert.match(alert.textContent,/คุณอยู่ในวงกระทืบ/);
 s.progress.ailments={root:2};update(25);
 selfWarning(run,'ตรึงร่าง · วงกระทืบ 1.4 วิ');
 run('ms=50;bossStatus(snapshot,ms)');
 selfWarning(run,'ตรึงร่าง · วงกระทืบ 1.3 วิ');
 assert.equal(box.open,true);
 assert.equal(run("$('supportList').children[1]"),rows[1]);
 mendWarning(rows[3],'⚠ วงกระทืบ');
 s.progress.ailments.stun=1;update(60);
 assert.equal(box.open,false);
 selfWarning(run);
 assert.ok(!note['data-immobile']);
 assert.equal(alert.textContent,'');
 assert.equal(run('pendingSkill'),null);
});

test('Mend follows the healer in and out of danger without moving or retargeting ally rows',()=>{
 const {run,s,rows,warning,update}=healPicker();
 const original=[...rows];
 function check(now,text,ally){
   update(now);
   selfWarning(run,text);
   const current=run("$('supportList').children");
   original.forEach((row,i)=>assert.equal(current[i],row));
   assert.deepEqual(current.filter(row=>row['data-recommended']==='true'),[original[1]]);
   mendWarning(original[1]);
   mendWarning(original[3],ally);
   assert.equal(run('pendingSkill'),null);
 }
 s.bossTarget=s.self;
 check(50,'','⚠ วงกระทืบ');
 s.bossWarning={...warning,id:8,inside:true,kind:'moon',inner:76,radius:168};
 check(100,'⚠ คุณอยู่ในวงแหวน · 1.4 วิ','⚠ วงแหวน');
 s.bossWarning.inside=false;
 check(300,'','⚠ วงแหวน');
 s.bossWarning={...warning,id:9,inside:true,kind:'charge',radius:32,tx:1080,ty:438};
 check(500,'⚠ คุณอยู่ในแนวพุ่ง · 1.4 วิ','⚠ แนวพุ่ง');
 s.bossWarning=null;
 check(550,'');
});

test('the personal warning leaves the healer free to cast on the selected ally',()=>{
 const {run,rows,box}=healPicker(0,s=>{s.bossWarning.inside=true});
 selfWarning(run,'⚠ คุณอยู่ในวงกระทืบ · 1.4 วิ');
 assert.match(run("$('supportAlert').textContent"),/คุณอยู่ในวงกระทืบ/);
 rows[3].onclick();
 assert.equal(box.open,false);
 selfWarning(run);
 assert.equal(run("$('supportAlert').textContent"),'');
 assert.equal(run('pendingSkill.key'),'mend');
 assert.equal(run('pendingSkill.ally'),'p4');
});

test('cancel and suspension clear the Mend self warning and Flow never shows it',()=>{
 const {run,box,update}=healPicker(0,s=>{s.bossWarning.inside=true});
 selfWarning(run,'⚠ คุณอยู่ในวงกระทืบ · 1.4 วิ');
 box.oncancel();
 selfWarning(run);
 run('useSlot(1)');
 assert.equal(box.open,true);
 update(100);
 run('ms=150;bossStatus(snapshot,ms)');
 selfWarning(run);
 run("$('supportClose').onclick();useSlot(0)");
 selfWarning(run,'⚠ คุณอยู่ในวงกระทืบ · 1.2 วิ');
 run('suspend()');
 selfWarning(run);
 assert.equal(run('pendingSkill'),null);
});

test('party resource and timer deltas keep both sets of rows, the boss alarm and Cleanse badges intact',()=>{
 const {s,sync,hud,panel,alarm,vitals}=dangerHud();
 s.compass=[-1,0,1,2,3];
 s.skills={bar:['cleanse'],known:[{key:'cleanse'}]};
 const ally=vitals[1];
 Object.assign(ally,{hp:12,renew:[5,8]});
 sync();
 const original=[...hud.children,...panel.children];
 const peer=hud.children[1],friend=panel.children[1];
 const badge=(row,key)=>row.children.find(e=>e.className===key);
 const ailments=badge(peer,'partyAilments'),reach=ailments.children[0];
 // A real prepended element leaves the status text in a separate text node.
 ailments.lastChild={textContent:ailments.textContent};
 const frame=badge(peer,'criticalFrame');
 assert.equal(reach['data-skill'],'cleanse');
 assert.ok(frame);
 Object.assign(ally,{hp:11,mp:27,shield:[9,7],renew:[5,7],ailments:{slow:2}});
 sync(200);
 assert.equal(alarm(),original[0]);
 for(const [i,row] of [...hud.children,...panel.children].entries())assert.equal(row,original[i]);
 assert.equal(badge(peer,'criticalFrame'),frame);
 assert.equal(ailments.children[0],reach);
 assert.match(ailments.lastChild.textContent,/สโลว์\s*2\s*วิ/);
 for(const row of [peer,friend]){
   assert.equal(row.children[1].textContent,'11/100');
   assert.match(badge(row,'partyDetail').textContent,/MP 27\/40.*HP \+5.*7\s*วิ/);
   assert.match(badge(row,'partyShield').textContent,/โล่ 9.*7\s*วิ/);
 }
 // A different member in that seat must not inherit a shield or critical frame.
 const members=s.social.party.members;
 [members[1],members[4]]=[members[4],members[1]];
 sync(250);
 assert.equal(hud.children[1]['data-member'],'p4');
 assert.equal(badge(hud.children[1],'criticalFrame'),undefined);
 assert.equal(badge(hud.children[1],'partyShield'),undefined);
 assert.equal(hud.children[4]['data-member'],'p1');
 assert.equal(hud.children[4].children[1].textContent,'11/100');
 assert.equal(hud.children[4]['data-danger'],'on');
});

test('Mend and Flow leave progress bars untouched when only status timers change',()=>{
 for(const slot of [0,1]){
   const {update,vitals,rows}=healPicker(slot);
   const writes=[];
   function watch(element,key){
     let value=element[key];
     Object.defineProperty(element,key,{get(){return value},set(next){value=next;writes.push(key)}});
   }
   for(const b of rows){
     watch(b,'disabled');
     for(const key of ['hidden','max','value','aria-label'])watch(b.children[2],key);
   }
   const ally=vitals.find(v=>v.id==='p1');
   ally.shield=[13,7];ally.ailments={slow:2};
   update(100);update(200);
   assert.deepEqual(writes,[]);
   if(slot)ally.mp=0;else ally.hp=70;
   update(300);
   assert.deepEqual(writes,['value']);
   assert.equal(rows[0].children[2].value,slot?0:70);
   assert.equal(rows[0].children[2]['aria-label'],(slot?'MP':'HP')+' ปุย');
 }
});

test('a boss warning or shield change only replaces affected party rows',()=>{
 const {s,sync,hud,panel,vitals,alarm}=dangerHud();
 s.partyDanger=null;
 sync();
 const quiet=hud.children[2],friend=panel.children[3],exposed=hud.children[0];
 s.partyDanger=2;
 sync(100);
 assert.ok(alarm());
 assert.notEqual(hud.children[1],exposed);
 assert.equal(hud.children[3],quiet);
 assert.equal(panel.children[3],friend);
 vitals[3].hp=74;
 delete vitals[1].shield;
 sync(200);
 assert.equal(hud.children[3],quiet);
 assert.equal(quiet.children[1].textContent,'74/100');
 assert.equal(panel.children[3],friend);
 s.partyDanger=null;
 sync(300);
 assert.equal(alarm(),undefined);
 assert.equal(hud.children[2],quiet);
 assert.equal(hud.children.length,4);
 s.social.party.members.pop();
 sync(400);
 assert.equal(hud.children.length,3);
 assert.equal(panel.children.length,4);
 const rows=s.social.party.members;
 [rows[0],rows[3]]=[rows[3],rows[0]];
 sync(500);
 assert.deepEqual(hud.children.map(r=>r['data-member']),['p3','p1','p2']);
});

test('friend and map invitations disambiguate duplicate names, including the alert and actual sender',()=>{
 let ctx;
 const ui=client('',context=>ctx=context);
 const world=createWorld();
 const me=world.join('ฟ้า',{id:'char-me'},'town');
 const first=world.join('เมฆ',{id:'d12345aa'},'town');
 const second=world.join('เมฆ',{id:'d12345bb'},'town');
 const state=world.state(me.token);
 state.social.friends=[second,first].map(({id})=>({id,name:'เมฆ',online:true}));
 ctx.state=state;
 ui.socialPanel.open=true;
 vm.runInContext("snapshot=state;token='local';renderSocial(state)",ctx);
 for(const [list,codes] of [[ui.localList,['a','b']],[ui.friendsList,['b','a']]]){
   assert.deepEqual(list.children.map(el=>el.children[0].textContent.split(' · ')[1]),codes.map(c=>'d12345…'+c));
   const row=list.children.find(el=>el.children[0].textContent.includes('…b'));
   const invite=row.children.find(el=>el.textContent==='เชิญเข้าปาร์ตี้');
   assert.match(invite['aria-label'],/เมฆ · d12345…b/);
   invite.onclick();
   assert.equal(vm.runInContext('socialOrder.peer',ctx),second.id);
   vm.runInContext('socialOrder=null',ctx);
 }
 world.input(second.token,{seq:1,social:{type:'meetInvite',peer:me.id,group:null}});
 ctx.state=world.state(me.token);
 vm.runInContext('snapshot=state;renderSocial(state)',ctx);
 assert.match(ctx.state.notice,/เมฆ · d12345…b/);
 assert.match(ui.inviteAlert['aria-label'],/เมฆ · d12345…b/);
 assert.match(ui.socialRequests.children[0].textContent,/เมฆ · d12345…b/);
 const join=ui.socialRequests.children.find(b=>b.textContent==='เข้าร่วม');
 assert.match(join['aria-label'],/เมฆ · d12345…b/);
 join.onclick();
 assert.equal(vm.runInContext('socialOrder.key',ctx),ctx.state.social.invite.key);
});
