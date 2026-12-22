import {installSapphireAudio} from './public/sapphire-audio.js';
import {paintCrabGear} from './public/crab-gear.js';
import {paintCove} from './public/cove-landscape.js';
import {installMonitor} from './public/performance-monitor.js';
import {adaptiveEffects} from './public/adaptive-effects.js';
import {castHistory} from './public/cast-history.js';
import {areaTargets,paintAreaGuide,areaLayout,paintAreaBadge,paintPartyGuide,paintPartyMarker} from './public/area-guide.js';
import {buddyRenderer,buddyKinds} from './public/buddy-motion.js';
import {creatureRenderer} from './public/reactions.js';
import {appearance,heroRenderer} from './public/hero.js';
import {supportReadout,castBlock,castBlockKey,activeControl,mpShortfall,teamReach,supportTargets} from './public/support-ready.js';
import {partyNames,crabGear,crabDropChance,sapphireBonus,wearsSapphire,hasSapphireSet,isWildMap,isCombatMap,placeName,derived,supportRange,ailmentLabels,lowHP,criticalHP,healPercent,isHPHeal,needsHealGuide} from './public/stats.js';
import {fresh} from './progress.mjs';
import {study} from './skills.mjs';
import {receiver} from './public/wire.js';
import {walkRelay} from './public/walk.js';
import {motionView} from './public/motion.js';
import {installPing} from './public/ping.js';
import {normalizePetName} from './public/petnames.js';
import {comparisonFor} from './public/petprofile.js';
import {createWorld} from './server.mjs';
import {createSolo} from '../play/solo.js';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import test from 'node:test';
import assert from 'node:assert/strict';

// Exercise the actual game script with deterministic refresh timestamps.
// Count canvas calls only. This is not a GPU or energy measurement.
function screen(saved,root='public',solo,info=fresh()){
 const queue=new Map(),listeners={},timers=new Map(),nodes={},layers=[];
 let id=0,clock=0;
 const stats={draw:0,tiles:0,requests:0,monsters:0,walks:[]};
 function node(){
   const ctx={globalAlpha:1,save(){},restore(){},rect(){},clip(){},fillRect(x,y,w,h){if(w===40&&h===40)stats.tiles++},
    rotate(){},scale(){},closePath(){},quadraticCurveTo(){},ellipse(){},beginPath(){},fill(){},moveTo(){},lineTo(){},stroke(){},drawImage(){},translate(){},
    strokeText(){},fillText(t){if(t==='สไลม์ทดสอบ')stats.monsters++}};
   return {width:960,height:640,children:[],style:{},getContext:()=>ctx,
     append(el){this.children.push(el)},appendChild(el){this.append(el);return el},
     replaceChildren(){this.children=[]},setAttribute(k,v){this[k]=v},removeAttribute(k){delete this[k]}};
 }
 for(const [tag,key] of readFileSync(root+'/index.html','utf8').matchAll(/<[^<>]*\sid="([^"]+)"[^<>]*>/g)){
   nodes[key]=node();
   if(/\shidden(?:\s|>)/.test(tag))nodes[key].hidden=true;
 }
 // Count frames on the world canvas only. Sprite layers have their own transforms.
 const world=nodes.map.getContext();
 world.save=()=>{if(!depth++)stats.draw++};
 world.restore=()=>{assert.ok(depth>0);depth--};
 let depth=0;
 nodes.stick.firstElementChild=node();
 const document={hidden:false,getElementById:id=>nodes[id],querySelector:node,
   createElement(tag){const el=node();if(tag==='canvas')layers.push(el);return el},
   addEventListener(k,v){listeners[k]=v}};
 const localStorage={getItem(){if(saved===false)throw Error();return saved},
   setItem(k,v){if(saved===false)throw Error();saved=v}};
 const w=createWorld(),a=w.join('A',{id:'A',info:{...info,gold:40}});
 const heroTile=()=>({getContext:()=>new Proxy({createRadialGradient:()=>({addColorStop(){}})},
   {get:(o,k)=>o[k]??(()=>{})})});
 const ctx=vm.createContext({partyNames,buddyRenderer,buddyKinds,creatureRenderer:()=>creatureRenderer(node),installSapphireAudio,heroRenderer:(_,onPulse)=>heroRenderer(heroTile,onPulse),derived,supportRange,ailmentLabels,lowHP,criticalHP,healPercent,isHPHeal,needsHealGuide,supportReadout,castBlock,castBlockKey,activeControl,mpShortfall,teamReach,supportTargets,AbortController,document,window:{localStorage,addEventListener(k,v){listeners[k]=v}},receiver,
   requestAnimationFrame(fn){queue.set(++id,fn);return id},cancelAnimationFrame(i){queue.delete(i)},
   setTimeout(fn,delay){fn.delay=delay;timers.set(++id,fn);return id},clearTimeout(i){timers.delete(i)},
   async fetch(path,options){
    const cmd=JSON.parse(options.body);
    if(path==='/api/walk'){
      stats.walks.push(cmd);
      return {ok:true,json:async()=>({ok:w.walk(a.token,cmd)})};
    }
    stats.requests++;
    w.input(a.token,cmd);
    const q=new URL(path,'http://localhost').searchParams;
    const data=w.state(a.token,Date.now(),q.get('bag'),q.get('market'),q);
    return {ok:true,json:async()=>JSON.parse(JSON.stringify(data))};
   }});
 Object.assign(ctx,{isWildMap,isCombatMap,placeName,paintCove,crabGear,crabDropChance,sapphireBonus,wearsSapphire,hasSapphireSet,paintCrabGear,installMonitor,adaptiveEffects,castHistory,areaTargets,paintAreaGuide,areaLayout,paintAreaBadge,paintPartyGuide,paintPartyMarker});
 ctx.normalizePetName=normalizePetName;
 ctx.comparisonFor=comparisonFor;
 ctx.motionView=motionView;ctx.walkRelay=walkRelay;ctx.installPing=installPing;
 ctx.performance={now:()=>clock};
 ctx.window.feedDaysSolo=solo;
 const run=src=>vm.runInContext(src,ctx);
 run(readFileSync(root+'/game.js','utf8').replace(/^import .*?(?:sapphire-audio|crab-gear|cove-landscape|area-guide|adaptive-effects|performance-monitor|cast-history|buddy-motion|wire|stats|hero|reactions|petnames|petprofile|motion|walk|ping|support-ready)[.]js(?:[?]v=[0-9.]+)?';/gm,''));
 function step(n,hz=60){
   for(let i=0;i<n;i++){
     assert.ok(queue.size<=1);
     const work=[...queue.values()];queue.clear();
     for(const fn of work)fn(clock);
     clock+=1000/hz;
   }
 }
 function hide(value){document.hidden=value;listeners.visibilitychange()}
 const start=()=>run("token='test';poll(++epoch)");
 const poll=async()=>{assert.equal(timers.size,1);const fn=[...timers.values()][0];timers.clear();await fn()};
 return {world:w,listeners,nodes,stats,queue,timers,layers,step,run,start,poll,hide,saved:()=>saved};
}
test('arena pinch prevention preserves single touches and menu zoom',()=>{
 const {nodes,listeners}=screen();
 const arena={closest:selector=>selector==='#play .arena'?{}:null},menu={closest:()=>null};
 function event(target,touches,cancelable=true){
   return {target,touches:touches.map(target=>({target})),cancelable,defaultPrevented:false,preventDefault(){this.defaultPrevented=true}};
 }
 nodes.game.hidden=false;
 const single=event(arena,[arena]);listeners.touchstart(single);
 assert.equal(single.defaultPrevented,false);
 // Safari can send gesturestart before the second touchstart and target a common ancestor.
 const gesture=event(menu,[]);listeners.gesturestart(gesture);
 assert.equal(gesture.defaultPrevented,true);
 const double=event(arena,[arena,arena]);listeners.touchstart(double);
 assert.equal(double.defaultPrevented,true);
 const move=event(menu,[arena,menu]);listeners.touchmove(move);
 assert.equal(move.defaultPrevented,true);
 listeners.touchend(event(menu,[]));
 const clean=event(menu,[menu,menu]);listeners.touchstart(clean);
 assert.equal(clean.defaultPrevented,false);
 const outside=event(menu,[]);listeners.gesturechange(outside);
 assert.equal(outside.defaultPrevented,false);
 const direct=event(arena,[]);listeners.gesturechange(direct);
 assert.equal(direct.defaultPrevented,true);
 nodes.game.hidden=true;
 const lobby=event(arena,[arena,arena]);listeners.touchmove(lobby);
 assert.equal(lobby.defaultPrevented,false);
});
test('the first lesson is visible on kill ten and only requests study after a tap',()=>{
 const {nodes,run}=screen();
 run("token='test';snapshot={progress:{firstHunt:9},skills:{bar:Array(8).fill(null)}};showFirstLesson(snapshot)");
 assert.equal(nodes.firstLesson.hidden,false);
 assert.equal(nodes.firstCount.textContent,'9/10');
 assert.equal(nodes.firstLearn.hidden,true);
 run("Object.assign(snapshot.progress,{firstHunt:10,firstSpell:'spark'});showFirstLesson(snapshot)");
 assert.equal(nodes.firstLearn.hidden,false);
 assert.equal(nodes.firstLearn.textContent,'เรียนประกายไฟ');
 assert.ok(!run('pendingSkill'));
 nodes.firstLearn.onclick();
 assert.equal(run('pendingSkill.key'),'spark');
 assert.equal(run('pendingSkill.type'),'firstLearn');
 run('snapshot.progress={};showFirstLesson(snapshot)');
 assert.equal(nodes.firstLesson.hidden,true);
 assert.equal(nodes.firstReady.hidden,true);
});

test('first level guidance is opt-in and deferring never spends or reopens it mid-fight',()=>{
 const {nodes,run}=screen();
 nodes.outfit={classList:{toggle(){}}};
 run('snapshot={progress:{level:1,points:0}};progress(snapshot)');
 assert.equal(nodes.firstPoints.hidden,true);
 run('snapshot.progress={level:2,points:10,firstStats:true};progress(snapshot)');
 assert.equal(nodes.firstPoints.hidden,false);
 assert.equal(nodes.firstPoints.textContent,'+10');
 assert.equal(nodes.panel.hidden,true);
 assert.equal(nodes.statGuide.hidden,true);
 assert.equal(run('allocation'),undefined);
 run("statGuide(snapshot.progress,'sword')");
 assert.equal(nodes.firstPoints.hidden,true);
 assert.equal(nodes.statGuide.hidden,false);
 nodes.statLater.onclick();
 run('snapshot.progress.points=20;progress(snapshot)');
 assert.equal(nodes.firstPoints.hidden,true);
 assert.equal(nodes.panel.hidden,true);
 assert.equal(run('spentPoints()'),0);
 assert.equal(run('allocation'),undefined);
 run('firstStatPrompt(null);progress(snapshot)');
 assert.equal(nodes.firstPoints.hidden,false);
 assert.equal(nodes.firstPoints.textContent,'+20');
 run('delete snapshot.progress.firstStats;progress(snapshot)');
 assert.equal(nodes.firstPoints.hidden,true);
 assert.equal(nodes.statGuide.hidden,true);
});

test('the first stat guide tracks weapons and supports an unrelated manual choice without preselection',()=>{
 const {nodes,run}=screen();
 const row=()=>({classList:{toggle(){}},querySelector:()=>({}),children:[{},{},{},{},{}]});
 nodes.attributes.children=Array.from({length:6},row);
 nodes.totals.children=Array.from({length:6},row);
 nodes.outfit=row();
 run('snapshot={progress:{level:2,points:10,firstStats:true,power:10,stats:{STR:0,VIT:0,DEX:0,AGI:0,INT:0,LUX:0}}}');
 for(const [weapon,advice,name] of [['none','STR','มือเปล่า'],['sword','STR','ดาบ'],['spear','STR','หอก'],['staff','INT','ไม้เท้า'],['bow','DEX','ธนู']]){
   run("bag={equipped:{weapon:{weapon:'"+weapon+"'}}}");
   nodes.statsTab.onclick();
   assert.ok(nodes.statAdvice.textContent.includes(advice));
   assert.ok(nodes.statAdvice.textContent.includes(name));
   assert.match(nodes.statAdvice.textContent,/VIT.*HP.*5/);
   assert.equal(nodes.applyStats.disabled,true);
   assert.equal(run('spentPoints()'),0);
 }
 run("changePoints('AGI',1)");
 assert.equal(nodes.applyStats.disabled,false);
 assert.equal(run('allocation'),undefined);
 assert.equal(run('snapshot.progress.stats.AGI'),0);
 nodes.undoStats.onclick();
 assert.equal(run('spentPoints()'),0);
 run("changePoints('LUX',1)");
 nodes.applyStats.onclick();
 assert.deepEqual(structuredClone(run('allocation.add')),{LUX:1});
 assert.equal(nodes.statLater.disabled,true);
 assert.equal(nodes.applyStats.disabled,true);
 run('snapshot.progress.stats.LUX=1;snapshot.progress.points--;delete snapshot.progress.firstStats;finishStats(snapshot.progress);progress(snapshot)');
 assert.equal(nodes.statGuide.hidden,true);
 assert.equal(nodes.firstPoints.hidden,true);
 assert.equal(run('spentPoints()'),0);
});

test('confirmed attack ring uses remaining time, survives deltas and clears on pause or town',()=>{
 const h=screen(),events=[];
 for(const id of ['attackArc','attackRing']){
   h.nodes[id].animate=(frames,opts)=>{
     const event={id,opts,frames,cancel(){this.cancelled=true}};
     events.push(event);return event;
   };
 }
 const sync=(attackCycle,full=false,world='meadow',rtt=80)=>{
   const s={progress:{hp:30},world:{map:world},attackCycle};
   h.run('syncAttackRing('+JSON.stringify(s)+','+full+','+rtt+')');
 };
 sync(undefined,true);
 sync([0,600,600]);
 assert.equal(events.length,2);
 const [arc,fade]=events;
 assert.equal(arc.id,'attackArc');
 assert.equal(arc.opts.duration,600);
 assert.equal(arc.opts.delay,-40);
 assert.equal(arc.frames.at(-1).strokeDashoffset,'0px');
 assert.equal(fade.opts.duration*fade.frames[1].offset,600);
 sync();
 sync([1,0,0]);
 sync([1,600,610]);
 assert.equal(events.length,2);
 assert.ok(!arc.cancelled&&!fade.cancelled);
 sync([0,600,160],true);
 assert.ok(arc.cancelled&&fade.cancelled);
 assert.equal(events[2].opts.delay,-480);
 sync(undefined,true);
 assert.ok(events[2].cancelled&&events[3].cancelled);
 sync([1,600,30],true);
 assert.equal(events.length,4);
 sync([2,480,480]);
 sync(undefined,true,'town');
 assert.ok(events[4].cancelled&&events[5].cancelled);
 sync([3,840,820]);
 h.hide(true);
 assert.ok(events[6].cancelled&&events[7].cancelled);
 sync([3,840,300],true);
 assert.equal(events.length,8);
});
test('ping uses existing sync replies, tolerates missing timing and resets without sending probes',async()=>{
 const h=screen(),ui=h.nodes;
 const ctx=h.run('globalThis'),send=ctx.fetch,paths=[];
 ctx.fetch=async(path,opts)=>{
   paths.push(new URL(path,'http://localhost'));
   const reply=await send(path,opts);
   if(paths.length===2)reply.headers=new Headers({'Server-Timing':'app;dur=3.75'});
   return reply;
 };
 await h.start();
 ui.pingKey.onclick();
 assert.equal(ui.netPanel.open,true);
 assert.equal(ui.pingSamples.textContent,'0');
 const first=h.poll();h.step(13,100);await first;
 assert.equal(paths[1].searchParams.get('timing'),'1');
 assert.equal(ui.pingValue.textContent,'130');
 assert.equal(ui.pingServer.textContent,'3.75');
 assert.equal(ui.pingSamples.textContent,'1');
 h.step(60,100);
 const second=h.poll();h.step(9,100);await second;
 assert.equal(ui.pingServer.textContent,'—');
 assert.equal(ui.pingSamples.textContent,'2');
 assert.equal(h.run('failures'),0);
 ui.pingReset.onclick();
 assert.equal(ui.pingValue.textContent,'—');
 assert.equal(ui.pingSamples.textContent,'0');
 assert.deepEqual(paths.map(url=>url.pathname),Array(3).fill('/api/sync'));
 assert.equal(h.timers.size,1);
});

test('ping credits simultaneous inputs once per row and ignores replies started before reset',async()=>{
 const h=screen(),ui=h.nodes;
 await h.start();
 ui.pingKey.onclick();
 const previous=h.poll();ui.pingReset.onclick();h.step(20,100);await previous;
 assert.equal(ui.pingSamples.textContent,'0');
 h.listeners.keydown({key:'d',preventDefault(){}});
 ui.attack.onclick();ui.collect.onclick();
 const work=h.poll();h.step(11,100);await work;
 assert.equal(ui.pingSamples.textContent,'1');
 for(const id of ['pingWalk','pingAttack','pingTake']){
   assert.equal(ui[id+'Count'].textContent,'1',id);
   assert.equal(ui[id].textContent,'110');
 }
});

test('ping discards late replies and excludes resume and reconnect syncs',async()=>{
 const h=screen(),ui=h.nodes;
 await h.start();
 const sample=async()=>{const work=h.poll();h.step(12,100);await work};
 await sample();
 assert.equal(ui.pingValue.textContent,'120');
 const old=h.poll();
 h.hide(true);h.step(500,100);h.hide(false);
 await old;await new Promise(resolve=>setImmediate(resolve));
 ui.pingKey.onclick();
 assert.equal(ui.pingSamples.textContent,'0');
 await sample();
 assert.equal(ui.pingValue.textContent,'120');
 h.run("const send=fetch;fetch=async()=>{throw Error('offline')}");
 await h.poll();
 assert.equal(ui.pingValue.textContent,'—');
 h.run('fetch=send');
 await sample();
 ui.pingKey.onclick();
 assert.equal(ui.pingSamples.textContent,'0');
 await sample();
 assert.equal(ui.pingSamples.textContent,'1');
 assert.equal(h.timers.size,1);
});

test('sapphire shimmer wakes a quiet map only while visible and follows the saddle',async()=>{
 const h=screen(),marks=[];
 const look=appearance('ชาย',{ring:crabGear[0],armor:crabGear[1]});
 h.nodes.map.getContext().drawImage=(tile,x,y,w,d)=>{
   if(tile.width===32&&tile.height===32)marks.push([x+w/2,y+d/2,w]);
 };
 await h.start();h.step(10);
 const requests=h.stats.requests;
 assert.equal(h.run('glintTimer'),null);
 const change=value=>{
   marks.length=0;
   h.run("snapshot.players=[{...snapshot.players[0],look:"+value+"}];refreshScene(snapshot,{base:0})");
   h.step(10);
 };
 change(look);
 assert.equal(marks.length,4);assert.equal(h.queue.size,0);
 const first=marks.splice(0),wake=h.timers.get(h.run('glintTimer'));
 assert.equal(wake.delay,80);assert.equal(h.timers.size,2);
 wake();h.step(10);
 assert.notDeepEqual(marks,first);assert.equal(marks.length,4);
 assert.equal(h.timers.size,2);assert.equal(h.stats.requests,requests);
 change(0);
 assert.equal(marks.length,0);assert.equal(h.run('glintTimer'),null);
 assert.equal(h.timers.size,1);assert.equal(h.queue.size,0);
 const pose=overrides=>{
   marks.length=0;
   h.run("player({...snapshot.players[0],look:"+look+","+overrides+"},500)");
   return marks.slice();
 };
 const standing=pose("pet:null");
 assert.equal(standing.length,4);
 assert.deepEqual(pose("pet:'ม้า'"),standing.map(([x,y,w])=>[x,y-14,w]));
 assert.deepEqual(pose('x:2000'),[]);
 change(look);
 const menu=h.nodes.effectsMode;
 menu.value='off';menu.onchange();h.step(10);
 assert.equal(h.run('glintTimer'),null);
 menu.value='auto';menu.onchange();h.step(10);
 assert.ok(h.run('glintTimer'));
 h.hide(true);
 assert.equal(h.run('glintTimer'),null);assert.equal(h.queue.size,0);
});

test('sapphire pulse wakes the idle client once on confirmed completion then leaves only glints',async()=>{
 const h=screen(),marks=[];
 const [ring,armor]=crabGear;
 const full=appearance('ชาย',{ring,armor}),partial=appearance('ชาย',{ring});
 h.nodes.map.getContext().drawImage=(tile,x,y,w)=>{
  if(tile.width===128&&tile.height===128)marks.push(w);
 };
 await h.start();h.step(10);
 const requests=h.stats.requests;
 const change=h.run(`(look,base=1)=>{
   snapshot.players=[{...snapshot.players[0],look}];
   refreshScene(snapshot,{base,meta:[[0,1,null,null,look]],set:{}});
 }`);
 change(partial);h.step(8);
 assert.equal(marks.length,0);
 change(full);h.step(12);
 assert.equal(h.queue.size,1);assert.equal(h.run('glintTimer'),null);
 change(full);h.step(12);change(full);h.step(36);
 assert.ok(marks.length>=24&&marks.length<=26);
 assert.ok(marks.every((w,i)=>!i||w>marks[i-1]));
 assert.equal(h.queue.size,0);assert.ok(h.run('glintTimer'));
 marks.length=0;
 change(full);h.step(9);change(full,0);h.step(9);
 assert.equal(marks.length,0);
 change(partial);h.step(6);change(full);h.step(6);
 assert.ok(marks.length>0);
 marks.length=0;
 h.hide(true);
 assert.equal(h.queue.size,0);assert.equal(h.run('glintTimer'),null);
 assert.equal(h.stats.requests,requests);
});

test('four shared idle sprites replace map portraits, leaving roster SVG and idle scheduling intact',async()=>{
 const h=screen();
 await h.start();h.step(10);
 const start=h.layers.length,cells=[];
 const ctx=h.nodes.map.getContext();
 ctx.drawImage=image=>cells.push(image);
 h.run("for(const pet of ['หมาป่า','จิ้งจอก','ม้า','มังกร','หมาป่า'])player({...snapshot.players[0],pet},0)");
 const sheets=cells.filter(t=>t.width===72&&t.height===60);
 assert.equal(new Set(sheets).size,4);assert.equal(sheets[0],sheets[4]);
 assert.equal(h.layers.length,start+4);
 assert.equal(h.run("['หมาป่า','จิ้งจอก','ม้า','มังกร'].map(faceOf).join()"),'#wolf,#fox,#horse,#dragon');
 assert.equal(h.queue.size,0);
});

test('owner map label refreshes on rename without movement and clears on reset or recall',async()=>{
 const h=screen(),labels=[];
 h.nodes.map.getContext().fillText=(label,x,y,width)=>{if(width===120)labels.push(label)};
 await h.start();h.step(10);
 h.nodes.team.children[0].children[0].onclick();await h.poll();h.step(10);
 assert.deepEqual(labels,[]);
 const rename=async(previous,value)=>{
   h.run("sendSkill({type:'petName',petId:snapshot.team[0].id,previous:"+JSON.stringify(previous)+",nickname:"+JSON.stringify(value)+"})");
   await h.poll();h.step(10);
 };
 await rename('','ปุยฝ้าย');
 assert.deepEqual(labels,['ปุยฝ้าย']);
 h.run("player({...snapshot.players[0],id:'another-owner'},0)");
 await h.poll();h.step(10);
 assert.deepEqual(labels,['ปุยฝ้าย']);
 assert.equal(h.queue.size,0);
 await rename('ปุยฝ้าย',null);
 assert.equal(h.run('mapPetName'),'');
 await rename('','หมอก');
 h.nodes.team.children[0].children[0].onclick();await h.poll();h.step(10);
 assert.equal(h.run('mapPetName'),'');
 assert.deepEqual(labels,['ปุยฝ้าย','หมอก']);
});

for(const hz of [60,120])for(const fps of [30,45,60]){
 test('target '+fps+' FPS at '+hz+' Hz, one field cache and no idle loop',async()=>{
   const h=screen();
   assert.equal(h.queue.size,0);
   await h.start();
   h.step(2*hz,hz);
   assert.equal(h.stats.draw,1);
   assert.equal(h.queue.size,0);
   await h.poll();h.step(hz,hz);
   assert.equal(h.stats.draw,1);
   h.nodes.fps.value=String(fps);h.nodes.fps.onchange();
   assert.equal(h.saved(),String(fps));
   h.run("keys.add('d')");await h.poll();
   h.step(10*hz,hz);
   assert.equal(h.stats.draw,1+10*fps);
   assert.equal(h.stats.monsters,h.stats.draw);
   assert.equal(h.stats.tiles,384);
   h.run('reset()');await h.poll();h.step(hz,hz);
   assert.equal(h.queue.size,0);
   h.nodes.travel.onclick();await h.poll();h.step(hz,hz);
   assert.equal(h.nodes.area.textContent,'เมือง');
   assert.equal(h.layers[0].width,0);
   const before=h.stats.draw;
   h.run('town.onload()');h.step(hz,hz);
   assert.equal(h.stats.draw,before+1);
 });
}
test('hidden and resumed during sync, no duplicate timer or stuck input',async()=>{
 const h=screen('45');
 assert.equal(h.nodes.fps.value,'45');
 await h.start();h.step(10);
 h.run("keys.add('w')");const work=h.poll();
 h.hide(true);h.hide(false);h.hide(false);
 await work;await new Promise(resolve=>setImmediate(resolve));
 assert.equal(h.stats.requests,3); // Initial sync, interrupted sync, one fresh sync.
 assert.ok(h.run('snapshot.players.every(p=>!p.moving)'));
 assert.equal(h.timers.size,1);
 h.hide(true);
 const before=h.stats.draw;
 h.step(600);
 assert.equal(h.stats.draw,before);
 assert.equal(h.timers.size+h.queue.size,0);
 assert.equal(h.run('keys.size'),0);
 assert.equal(h.layers[0].width,0);
 h.hide(false);await new Promise(resolve=>setImmediate(resolve));
 assert.equal(h.stats.requests,4);h.step(60);
 assert.equal(h.timers.size,1);
 assert.equal(h.queue.size,0);
 h.run('exit(false)');
 assert.equal(h.timers.size+h.queue.size,0);
 assert.equal(h.run('snapshot===null && actors.length===0 && field===null'),true);
});
test('invalid or blocked storage falls back to 30 and selection still works',()=>{
 for(const v of [false,'144',null]){
   const h=screen(v);
   assert.equal(h.nodes.fps.value,'30');
   h.nodes.fps.value='60';h.nodes.fps.onchange();
   assert.equal(h.run('fps'),60);
 }
});
test('30 simulated minutes of animation keep one field layer and one frame callback',async()=>{
 const h=screen('30');
 h.run("keys.add('d')");
 await h.start();
 h.step(60*60*30);
 assert.equal(h.stats.draw,54000);
 assert.equal(h.layers.length,1);
 assert.equal(h.queue.size,1);
 assert.equal(h.timers.size,1);
 h.run('exit(false)');
 assert.equal(h.layers[0].height,0);
 assert.equal(h.timers.size+h.queue.size,0);
});
test('many background transitions release the old canvas and resume one poll',async()=>{
 const h=screen();
 await h.start();
 for(let i=0;i<50;i++){
   h.step(10);h.hide(true);
   assert.equal(h.layers.at(-1).width,0);
   h.hide(false);await new Promise(resolve=>setImmediate(resolve));
   assert.equal(h.queue.size,1);assert.equal(h.timers.size,1);
 }
 assert.equal(h.stats.requests,51);
});

for(const after of [false,true])test('page restore after lost '+(after?'response':'request')+' preserves a purchase and drops stale input and expiry',async()=>{
 const h=controls();await h.start();
 h.nodes.travel.onclick();await h.poll();
 h.run(`
   sent.length=0;
   fetch=(url,opts)=>{
     if(url==='/api/walk')return real(url,opts);
     sent.push(JSON.parse(opts.body));
     if(sent.length!==1)return real(url,opts);
     if(${after})real(url,opts);
     globalThis.oldSignal=opts.signal;
     return new Promise(resolve=>globalThis.late=()=>resolve({ok:false,status:401}));
   };
   pendingSkill={type:'cast',key:'spark'};aim=1;
   enqueue({type:'buy',sku:'potion',price:10});
 `);
 h.nodes.stick.onpointerdown(touch(1));h.nodes.attack.onpointerdown(touch(2));
 const old=h.poll();
 h.run("pendingSkill={type:'cast',key:'spark'};aim=1;go={id:1};socialOrder={type:'say'}");
 h.listeners.pagehide();h.listeners.pagehide();
 await new Promise(resolve=>setImmediate(resolve));
 assert.deepEqual(h.stats.walks,[{token:'test',seq:h.run('sent[0].seq'),pulse:0}]);
 h.run('town.onload()');
 assert.equal(h.timers.size+h.queue.size,0);
 assert.ok(h.run('oldSignal.aborted && !pointer && !held && !go && !pendingSkill'));
 h.listeners.pageshow();h.listeners.pageshow();h.hide(false);
 await new Promise(resolve=>setImmediate(resolve));
 assert.ok(h.run('sent.length===2 && sent[1].seq===sent[0].seq'));
 assert.ok(h.run('!sent[1].attack && !sent[1].x && !sent[1].skill && !sent[1].target'));
 h.run('late()');await old;await h.poll();
 assert.ok(h.run('token && snapshot.progress.gold===30 && bag.slots.filter(Boolean).length===1'));
 assert.ok(h.run('!sent[2].destination && !sent[2].skill && !sent[2].social && !sent[2].target'));
 assert.equal(h.timers.size,1);
});

test('online wakes a failed connection only while visible and a real expiry returns to login',async()=>{
 const h=screen();await h.start();
 h.run("globalThis.real=fetch;fetch=async()=>{throw Error('offline')}");
 await h.poll();h.hide(true);h.listeners.online();h.listeners.pageshow();
 assert.equal(h.timers.size,0);
 h.hide(false);await new Promise(resolve=>setImmediate(resolve));
 assert.equal(h.nodes.reconnect.hidden,false);
 h.run('fetch=real');h.listeners.online();h.listeners.online();
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(h.stats.requests,2);assert.equal(h.nodes.reconnect.hidden,true);
 assert.equal(h.timers.size,1);
 h.hide(true);h.run('fetch=async()=>({ok:false,status:401})');
 h.hide(false);await new Promise(resolve=>setImmediate(resolve));
 h.listeners.online();h.listeners.pageshow();
 assert.match(h.nodes.error.textContent,/เข้าสู่ระบบใหม่/);
 assert.equal(h.nodes.game.hidden,true);
 assert.equal(h.timers.size+h.queue.size,0);
});

test('sorting a saved solo team changes only the roster view, even across a sync and tab switch',async()=>{
 let raw=null,writes=0;
 const store={getItem:()=>raw,setItem:(_,value)=>{raw=value;writes++}};
 createSolo(store).close();
 const saved=JSON.parse(raw),[wolf,,horse]=saved.hero.team;
 horse.bond=29; // Older companions without a bond counter both have zero.
 raw=JSON.stringify(saved);
 const solo=createSolo(store,message=>assert.fail(message)),sent=[],sync=solo.sync;
 solo.sync=(query,cmd)=>{sent.push(cmd);return sync(query,cmd)};
 const h=screen(null,'public',solo),ui=h.nodes;
 await new Promise(resolve=>setImmediate(resolve));
 ui.team.children[0].children[0].onclick();await h.poll();
 assert.equal(h.run('snapshot.companion.petId'),wolf.id);
 const before=[raw,writes],team=h.run('JSON.stringify(snapshot.team)');
 const slots=()=>ui.team.children.map(card=>card.children[0]['data-number']);
 ui.petSort.value='bond';ui.petSort.onchange();
 assert.deepEqual(slots(),['3','1','2']);
 ui.petCompare.onclick();
 assert.equal(ui.compareLeft.value,wolf.id);
 ui.companions.onclick();
 assert.deepEqual(slots(),['3','1','2']);
 assert.equal(sent.length,2);
 await h.poll();
 assert.equal(sent.length,3);
 assert.ok(sent[2].pet===undefined&&!sent[2].skill);
 assert.deepEqual(slots(),['3','1','2']);
 ui.petDirection.onclick();
 assert.deepEqual(slots(),['1','2','3']);
 assert.equal(sent.length,3);
 assert.equal(h.run('JSON.stringify(snapshot.team)'),team);
 assert.equal(h.run('snapshot.companion.petId'),wolf.id);
 assert.deepEqual([raw,writes],before);
 assert.equal(h.stats.requests,0);
});

test('solo restores once after overlapping page and visibility events without network access',async()=>{
 const solo=createSolo(),sent=[],sync=solo.sync;
 solo.sync=(query,cmd)=>{assert.doesNotMatch(query,/timing=/);sent.push(cmd);return sync(query,cmd)};
 const h=screen(null,'public',solo);
 await new Promise(resolve=>setImmediate(resolve));
 h.run("keys.add('w');attack=true;pendingSkill={type:'cast',key:'spark'}");
 h.hide(true);h.listeners.pagehide();h.listeners.online();
 assert.equal(h.timers.size+h.queue.size,0);
 h.hide(false);h.listeners.pageshow();h.listeners.online();
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(sent.length,2);
 assert.ok(!sent[1].y&&!sent[1].attack&&!sent[1].skill);
 assert.equal(h.stats.requests,0);
 assert.equal(h.timers.size,1);
 h.run("keys.add('d')");await h.poll();
 assert.equal(sent.at(-1).x,1);
 assert.equal(h.nodes.pingKey.hidden,true);
 assert.equal(h.nodes.netPanel.hidden,true);
});

for(const after of [false,true])test('reconnect after lost '+(after?'response':'request')+' purchases exactly once',async()=>{
 const h=screen();
 await h.start();
 h.nodes.travel.onclick();await h.poll();
 h.run(`
   globalThis.sent=[];
   globalThis.real=fetch;
   fetch=async (url,opts)=>{
     if(url==='/api/walk')return real(url,opts);
     sent.push(JSON.parse(opts.body));
     if(sent.length===1){
       if(${after})await real(url,opts);
       throw Error('lost');
     }
     return real(url,opts);
   };
   keys.add('d');attack=true;
   enqueue({type:'buy',sku:'potion',price:10});
 `);
 await h.poll();
 assert.equal(h.nodes.game.inert,true);
 assert.equal(h.nodes.reconnect.hidden,false);
 await new Promise(resolve=>setImmediate(resolve));
 assert.deepEqual(h.stats.walks,[{token:'test',seq:h.run('sent[0].seq'),pulse:0}]);
 await h.poll();
 assert.equal(h.nodes.game.inert,false);
 assert.equal(h.run('sent[0].seq===sent[1].seq'),true);
 assert.equal(h.run('sent[1].x===undefined && !sent[1].attack'),true);
 assert.equal(h.run('bag.slots.filter(Boolean).length'),1);
 assert.equal(h.run('snapshot.progress.gold'),30);
 assert.equal(h.timers.size,1);
});
test('expired retry sends a newer sequence, then expired session clears the game',async()=>{
 const h=screen();await h.start();
 h.run("globalThis.real=fetch;fetch=async()=>{throw Error('lost')};allocation='STR'");
 await h.poll();
 h.run("retry.until=0;fetch=(url,opts)=>{globalThis.cmd=JSON.parse(opts.body);return real(url,opts)}");
 await h.poll();
 assert.equal(h.run("cmd.seq===2&&!cmd.spend"),true);
 h.run('fetch=async()=>({ok:false,status:401})');
 await h.poll();
 assert.equal(h.nodes.game.hidden,true);
 assert.equal(h.timers.size,0);
 assert.match(h.nodes.error.textContent,/เข้าสู่ระบบใหม่/);
});

test('hung sync aborts, backs off, and exiting during recovery clears pending work',async()=>{
 const h=screen();
 await h.start();
 h.run("fetch=(url,{signal})=>new Promise((resolve,reject)=>signal.addEventListener('abort',()=>reject(Error('timeout'))))");
 const hung=h.poll();
 assert.equal(h.timers.size,1);
 const timeout=[...h.timers.values()][0];timeout();
 await hung;
 assert.equal(h.run('retryDelay()'),250);
 h.run("fetch=async()=>{throw Error('offline')}");
 for(const delay of [500,1000,2000,4000,5000,5000]){
   await h.poll();
   assert.equal(h.run('retryDelay()'),delay);
 }
 h.nodes.leaveOffline.onclick();
 assert.equal(h.timers.size,0);
 assert.equal(h.run('retry===null && token===null'),true);
});

test('meadow cache, scaled tap after camera scroll, release and return to town',async()=>{
 const h=screen();await h.start();h.step(10);
 h.nodes.meadow.onclick();await h.poll();h.step(10);
 assert.equal(h.nodes.area.textContent,'ทุ่งแสงจันทร์');
 assert.equal(h.layers[0].width,0);
 h.nodes.map.getBoundingClientRect=()=>({left:10,top:20,width:480,height:320});
 h.run('snapshot.players[0].x=690;invalidate()');h.step(10);
 h.nodes.map.onclick({clientX:10+(750-210)/2,clientY:20+235/2});
 assert.equal(h.run('aim'),4);
 await h.poll();h.step(10);
 assert.match(h.nodes.focusName.textContent,/กระต่ายจันทร์/);
 h.nodes.nearest.onclick();await h.poll();assert.equal(h.run('snapshot.target'),null);
 h.nodes.travel.onclick();await h.poll();h.step(10);
 assert.equal(h.nodes.tracking.hidden,true);assert.equal(h.layers.at(-1).width,0);
});

test('boss HP and combat numbers update once per event and stop redrawing after fading',async()=>{
 const h=screen('60');
 await h.start();h.nodes.meadow.onclick();await h.poll();h.step(3);
 assert.equal(h.nodes.bossPanel.hidden,false);
 assert.equal(h.nodes.bossHealth.value,600);
 assert.match(h.nodes.bossName.textContent,/กวางจันทรา/);
 h.nodes.attack.onclick();await h.poll();h.step(2);
 assert.equal(h.run('floating.length'),2);
 await h.poll();assert.equal(h.run('floating.length'),2);
 h.run("receiveEffects({...snapshot,fx:[[3,0,310,235,8,'crit',0],[4,0,310,235,20,'skill',155]]})");
 h.step(5);assert.equal(h.run('floating.length'),4);
 h.step(60);assert.equal(h.run('floating.length'),0);assert.equal(h.queue.size,0);
 h.run('receiveEffects(snapshot)');
 assert.equal(h.run('floating.length'),0);
 h.nodes.travel.onclick();await h.poll();h.step(4);
 assert.equal(h.nodes.bossPanel.hidden,true);
});

function controls(info){
 const h=screen(undefined,'public',undefined,info),{map,stick}=h.nodes;
 map.getBoundingClientRect=()=>({left:10,top:20,width:480,height:320});
 stick.getBoundingClientRect=()=>({left:0,top:0,width:100,height:100});
 h.run('globalThis.sent=[];globalThis.real=fetch;fetch=(path,o)=>{sent.push(JSON.parse(o.body));return real(path,o)}');
 return h;
}
const touch=(pointerId,clientX=84,clientY=50,type='pointerdown')=>({pointerId,clientX,clientY,type,button:0});
async function movementControls(info){
 const h=controls(info),{stick}=h.nodes;
 await h.start();
 // Feed a progress-only frame through the same rendering path as a sync.
 const status=h.run(`(ailments,hp=85)=>{
   const progress={...snapshot.progress,hp,ailments};
   snapshot={...snapshot,progress};
   refreshScene(snapshot,{base:1,set:{progress}});
   renderSkills(snapshot);area(snapshot);
 }`);
 const cue=(lock='',bearing='')=>{
   assert.equal(stick['data-immobile']??'',lock);
   assert.equal(stick['data-bearing']??'',bearing);
   const directions=['ขวา','ขวาล่าง','ล่าง','ซ้ายล่าง','ซ้าย','ซ้ายบน','บน','ขวาบน'];
   if(lock){
     const status=lock==='stun'?'สตัน':'ตรึงร่าง';
     assert.equal(stick['aria-label'],'จอยเดิน · '+status+' เดินไม่ได้'+(bearing?' · กดไปทาง'+directions[bearing]:''));
   }else if(stick['aria-label'])assert.equal(stick['aria-label'],'จอยเดิน');
   assert.equal(!!h.nodes.stickBearing.style.transform,!!bearing);
   assert.ok(h.run('!pendingSkill&&!go&&!attack'));
 };
 return {...h,stick,status,cue};
}

test('only town steering carries its origin and held key repeats cannot restart on arrival',async()=>{
 const {listeners,nodes,poll,run}=await movementControls();
 const right=repeat=>listeners.keydown({key:'ArrowRight',repeat,preventDefault(){}});
 nodes.travel.onclick();await poll();
 assert.equal(run('snapshot.world.map'),'town');
 await poll();
 assert.equal(run('sent.at(-1).fromTown'),undefined);
 right(false);await poll();
 assert.equal(run('sent.at(-1).fromTown'),true);
 nodes.travel.onclick();await poll();
 assert.equal(run('snapshot.world.map'),'field');
 right(true);await poll();
 assert.equal(run('sent.at(-1).x'),undefined);
 listeners.keyup({key:'ArrowRight'});
 right(false);await poll();
 assert.equal(run('sent.at(-1).x'),1);
 assert.equal(run('sent.at(-1).fromTown'),undefined);
});

test('the locked stick follows eight live directions and preserves the held axis on release from root',async()=>{
 const {run,stick,status,cue,poll,step}=await movementControls();
 cue();
 stick.onpointerdown(touch(1));cue();
 status({root:1});cue('root','0');
 const directions=[[1,0],[1,1],[0,1],[-1,1],[-1,0],[-1,-1],[0,-1],[1,-1]];
 for(const [i,[x,y]] of directions.entries()){
   stick.onpointermove(touch(1,50+34*x,50+34*y,'pointermove'));
   cue('root',String(i));
 }
 stick.onpointermove(touch(1,51,50,'pointermove'));cue('root');
 stick.onpointermove(touch(1,50,84,'pointermove'));cue('root','2');
 status({root:2,stun:99});cue('stun','2');
 status({root:2});cue('root','2');
 step(4);
 assert.ok(run('!poses.active()&&sent.length===1'));
 status();cue();
 assert.deepEqual({...run('movementAxes()')},{x:0,y:1});
 await poll();
 assert.ok(run('sent.at(-1).y===1&&!sent.at(-1).x&&!sent.at(-1).attack&&!sent.at(-1).skill'));
});

test('a release, cancellation, capture loss or blur during a movement lock leaves no queued move',async()=>{
 const {stick,status,cue,listeners,run,poll}=await movementControls();
 for(const event of ['pointerup','pointercancel','lostpointercapture','blur']){
   status({stun:1});cue('stun');
   stick.onpointerdown(touch(1));cue('stun','0');
   stick.onpointerup(touch(2));cue('stun','0');
   if(event==='blur')listeners.blur();
   else stick['on'+event](touch(1,84,50,event));
   cue('stun');
   status();cue();
   assert.ok(run('pointer===null&&!poses.active()'));
   assert.deepEqual({...run('movementAxes()')},{x:0,y:0});
   await poll();
   assert.ok(run('!sent.at(-1).x&&!sent.at(-1).y&&!sent.at(-1).destination&&!sent.at(-1).skill'));
 }
});

test('keyboard and stick share a single locked bearing, only for living heroes with valid combat timers',async()=>{
 const {run,stick,status,cue,listeners,nodes,poll}=await movementControls();
 const down=key=>listeners.keydown({key,preventDefault(){}});
 const up=key=>listeners.keyup({key});
 down('ArrowLeft');
 for(const seconds of [0,-1,1.5,100,'2',true,Infinity,NaN]){
   status({root:seconds,stun:seconds});cue();
 }
 status({slow:3,silence:2,poison:5});cue();
 status({root:1},0);cue();
 status({root:99});cue('root','4');
 down('w');cue('root','5');
 stick.onpointerdown(touch(1));cue('root','6');
 down('ArrowDown');cue('root');
 up('w');cue('root','2');
 up('ArrowDown');cue('root');
 stick.onpointerup(touch(1));cue('root','4');
 status();cue();
 await poll();assert.equal(run('sent.at(-1).x'),-1);
 up('ArrowLeft');
 nodes.meadow.onclick();await poll();
 assert.equal(run('snapshot.world.map'),'meadow');
 status({stun:2});cue('stun');
 down('d');cue('stun','0');
 // The combined horizontal input exceeds one. Clamp it before deriving the bearing.
 stick.onpointerdown(touch(2,76,65));cue('stun','1');
 stick.onpointerup(touch(2));cue('stun','0');
 up('d');cue('stun');
 nodes.travel.onclick();await poll();
 assert.equal(run('snapshot.world.map'),'town');
 status({stun:2});cue();
 assert.ok(run('sent.every(cmd=>!cmd.skill&&!cmd.attack)'));
});

test('suspension and a lost connection clear the movement lock and any held direction',async()=>{
 for(const event of ['hide','disconnect']){
   const {stick,status,cue,run,hide}=await movementControls();
   status({root:1});
   stick.onpointerdown(touch(1));cue('root','0');
   if(event==='hide')hide(true);
   else run('disconnected()');
   cue();
   assert.deepEqual({...run('movementAxes()')},{x:0,y:0});
 }
});

async function combatControls(keys=['spark','leaf','mend']){
 const info=keys.reduce((hero,key)=>study(hero,key).info,fresh());
 const h=await movementControls(info);
 const {hotbar,attack}=h.nodes;
 const buttons=[...hotbar.children];
 const spell=buttons[0];
 spell.getBoundingClientRect=()=>({left:0,top:0,right:100,bottom:100});
 const blocked=(reason='')=>{
   const stun=reason==='stun';
   assert.equal(attack['data-blocked-by']??'',stun?'stun':'');
   if(stun)assert.match(attack['aria-label'],/สตัน/);
   for(const [i,b] of buttons.entries()){
     assert.equal(hotbar.children[i],b);
     assert.equal(b['data-blocked-by']??'',i<3?reason:'');
     if(reason&&i<3)assert.match(b['aria-label'],stun?/สตัน/:/ใบ้/);
   }
 };
 const setMP=h.run(`mp=>{
   const progress={...snapshot.progress,mp};
   if(mp===undefined)delete progress.mp;
   snapshot={...snapshot,progress};
   refreshScene(snapshot,{base:1,set:{progress}});
   renderSkills(snapshot);area(snapshot);
 }`);
 return {...h,attack,buttons,spell,blocked,setMP};
}

function checkRange(button,gap){
 assert.equal(button['data-range']??'',String(gap));
 assert.equal(button['data-slot'],String(gap));
 assert.equal(button['data-blocked-by'],'');
 assert.equal(button.disabled,false);
 assert.equal(button.title,button['aria-label']);
 assert.ok(button.title.includes('เข้าใกล้อีก '+gap+' หน่วย'));
}

function checkAttack(button,gap=0){
 const label='โจมตี กดค้างเพื่อโจมตีต่อเนื่อง'+(gap?' · เข้าใกล้อีก '+gap+' หน่วย':'');
 assert.equal(button['data-range'],gap?String(gap):'');
 assert.equal(button['aria-label'],label);
 assert.equal(button.title,label);
 assert.equal(button.disabled,false);
}

function trackReach(h){
 const ctx=h.nodes.map.getContext(),calls=[];
 const ellipse=ctx.ellipse,stroke=ctx.stroke;
 let circle,dashes=[];
 ctx.setLineDash=pattern=>{dashes=pattern};
 ctx.ellipse=(x,y,w,height,...args)=>{
   circle=w===height&&[95,135,240].includes(w)?{x,y,r:w}:null;
   ellipse(x,y,w,height,...args);
 };
 ctx.stroke=()=>{
   if(circle&&ctx.lineWidth===2.8){
     calls.push({...circle,color:ctx.strokeStyle,dashed:dashes.length>0});circle=null;
   }
   stroke();
 };
 return calls;
}

test('weapon reach follows confirmed weapon changes and stays idle during a stationary hold',async()=>{
 const h=await combatControls([]),circles=trackReach(h);
 h.step(5);assert.equal(circles.length,0);
 const {x,y}=h.run('localPlayer(snapshot)');
 h.attack.onpointerdown(touch(0));h.step(6);
 assert.deepEqual(circles,[{x,y,r:95,color:'#ffca68',dashed:true}]);
 await h.poll();assert.ok(h.run('sent.at(-1).attack'));
 h.step(60);assert.equal(h.queue.size,0);assert.equal(circles.length,1);
 const equip=h.run('r=>{snapshot.progress.attackRange=r;renderSkills(snapshot);area(snapshot)}');
 for(const [r,far] of [[135,true],[240,false],[95,true]]){
   equip(r);h.step(6);
   assert.deepEqual(circles.at(-1),{x,y,r,color:far?'#ffca68':'#64fff1',dashed:far});
 }
 assert.equal(circles.length,4);
 h.attack.onpointerup(touch(0,84,50,'pointerup'));h.step(6);
 assert.equal(h.run('reachPainted'),false);assert.equal(h.queue.size,0);
 await h.poll();assert.ok(h.run('!sent.at(-1).attack&&!sent.at(-1).destination'));
});

test('a short tap previews range without extending attack input, cancellation clears immediately',async()=>{
 const h=await combatControls([]),circles=trackReach(h);
 h.attack.onpointerdown(touch(1));
 h.attack.onpointerup(touch(1,84,50,'pointerup'));
 h.attack.onlostpointercapture(touch(1,84,50,'lostpointercapture'));
 await h.poll();h.step(12);await h.poll();
 assert.deepEqual(Array.from(h.run('sent.slice(-2).map(cmd=>!!cmd.attack)')),[true,false]);
 assert.ok(circles.length>0&&h.run('reachPainted'));
 h.step(20);assert.equal(h.queue.size,0);assert.ok(h.run('!reachPainted&&!weaponGuide'));
 for(const cancel of ['pointercancel','lostpointercapture']){
   h.attack.onpointerdown(touch(2));h.step(4);
   assert.ok(h.run('reachPainted'));
   h.attack['on'+cancel](touch(2,84,50,cancel));h.step(4);
   assert.ok(h.run('!reachPainted&&!attack&&!weaponGuide'));
 }
});

test('touch release after blur does not replay attacks or restore the guide',async()=>{
 const h=await combatControls([]);
 h.attack.onpointerdown(touch(3));h.step(6);
 h.listeners.blur();
 h.attack.onpointerup(touch(3,84,50,'pointerup'));
 h.attack.onclick({detail:0,pointerId:3,pointerType:'touch'});
 h.attack.onclick({detail:0,pointerId:3});
 h.step(4);await h.poll();
 assert.ok(h.run('!weaponGuide&&!reachPainted&&!sent.at(-1).attack'));
 h.attack.onclick({detail:0,pointerId:-1,pointerType:''});
 h.step(4);await h.poll();
 assert.ok(h.run('reachPainted&&sent.at(-1).attack'));
});

test('weapon reach respects simultaneous Space, stun, disconnect, and town travel',async()=>{
 const h=await combatControls([]),space={key:' ',preventDefault(){}};
 h.listeners.keydown(space);h.attack.onpointerdown(touch(2));h.step(35);
 h.attack.onpointerup(touch(2,84,50,'pointerup'));h.step(5);
 assert.ok(h.run('reachPainted'));
 h.listeners.keyup(space);h.step(5);assert.ok(h.run('!reachPainted'));
 h.listeners.keydown(space);h.step(3);
 h.status({stun:1});h.step(4);assert.ok(h.run('!weaponGuide&&!reachPainted'));
 h.status();h.attack.onpointerdown(touch(3));h.step(4);
 assert.ok(h.run('reachPainted'));
 h.run('disconnected()');assert.ok(h.run('!weaponGuide&&!reachPainted'));
 const town=await combatControls([]);
 town.attack.onpointerdown(touch(1));town.nodes.travel.onclick();await town.poll();town.step(4);
 town.listeners.keydown(space);town.attack.onpointerdown(touch(2));town.step(4);
 assert.ok(town.run("snapshot.world.map==='town'&&!weaponGuide&&!reachPainted"));
});

test('reach uses exact target hints, stays neutral for unconfirmed or missing targets',async()=>{
 const h=await combatControls([]);
 const state=h.run(`(props,requested)=>{
   aim=requested;const owner=localPlayer(snapshot);
   const s={...snapshot,world:{map:'meadow'},target:null,herd:[[1,0,owner.x+95,owner.y,30]],...props};
   return reachState(s,95);
 }`);
 assert.equal(state({castDistance:96}),'far');
 assert.equal(state({castDistance:undefined}),'near');
 assert.equal(state({castDistance:undefined,herd:[]}),'neutral');
 assert.equal(state({castDistance:undefined,herd:[[1,0,950,630,30]]}),'neutral');
 assert.equal(state({target:1,targetInRange:true,castDistance:91}),'near');
 assert.equal(state({target:1,targetInRange:false,castDistance:96}),'far');
 assert.equal(state({target:1,targetInRange:true},2),'neutral');
 assert.equal(state({target:1,targetInRange:true},null),'neutral');
 assert.equal(state({target:1,targetInRange:true,herd:[]}),'neutral');
});

async function teamControls(key,hp=54,mp=40){
 const h=await combatControls(Array.isArray(key)?key:[key]);
 const peer=h.world.join('Peer',{id:'peer',info:{...fresh(),hp,mp}});
 h.world.input(peer.token,{seq:1,social:{type:'meetInvite',group:null,peer:'A'}});
 await h.poll();
 h.run("socialSend('join',{key:socialData.invite.key})");
 await h.poll();
 assert.ok(h.run('socialData.party&&snapshot.partyVitals.length===2'));
 const attrs={getAttribute(k){return this[k]},setAttribute(k,v){this[k]=v},removeAttribute(k){delete this[k]}};
 const style={setProperty(k,v){this[k]=v},removeProperty(k){delete this[k]}};
 const row={...attrs,style,'data-member':'peer',children:[{},{...attrs}]};
 h.nodes.partyHud.append(row);
 return {...h,peer,row};
}

function checkMendRing(h,slot){
 const bar=h.nodes.hotbar.children;
 const slots=bar.map((b,i)=>b['data-mend-next']!=null?i+1:0).filter(Boolean);
 assert.deepEqual(slots,slot?[slot]:[]);
 for(const [i,b] of bar.entries()){
   assert.equal(b,h.buttons[i]);
   if(i+1!==slot){assert.equal(b['aria-description'],undefined);continue}
   assert.equal(b['data-skill'],'mend');
   assert.equal(b['data-slot'],String(slot));
   assert.equal(b.disabled,false);
   assert.match(b['aria-label'],/แสงเยียวยา.*\s6 MP/);
   assert.match(b['aria-description'],/Peer/);
 }
}

test('moving Mend to a new slot during a hold transfers the ring and cancels the original touch',async()=>{
 const h=await teamControls(['mend','bloom','leaf'],12),{dest,library,clearSkill}=h.nodes;
 const bind=async slot=>{
   dest.children[slot-1].onclick();
   library.children.find(b=>b['data-skill']==='mend').onclick();
   await h.poll();
   checkMendRing(h,slot);
 };
 h.run('useSlot(1)');await h.poll();checkMendRing(h,1);
 h.spell.onpointerdown(touch(12));
 assert.ok(h.run("skillPress?.key==='mend'"));
 await bind(8);
 h.spell.onpointerup(touch(12,50,50,'pointerup'));
 assert.ok(h.run('!skillPress&&!pendingSkill&&!pickAlly'));
 await bind(2); // Swap with Bloom while its cooldown is still counting.
 assert.equal(h.buttons[7]['data-skill'],'bloom');
 assert.equal(h.buttons[7].disabled,true);
 assert.ok(Number(h.buttons[7]['data-slot'])>0);
 await bind(3);
 clearSkill.onclick();await h.poll();checkMendRing(h);
 assert.ok(h.run("!afterBloom&&snapshot.progress.mp===30&&sent.filter(c=>c.skill?.type==='cast').length===1"));
});

test('Mend drops its recommendation on hiding, disconnect, or travel',async()=>{
 for(const reason of ['hide','disconnect','travel']){
   const h=await teamControls(['bloom','mend'],12);
   h.run('useSlot(0)');await h.poll();checkMendRing(h,2);
   if(reason==='hide')h.hide(true);
   else if(reason==='disconnect')h.run('disconnected()');
   else{h.nodes.travel.onclick();await h.poll()}
   checkMendRing(h);
   assert.ok(h.run('!nextMend&&!afterBloom&&!pendingSkill'));
 }
});

test('the Mend follow-up waits for a confirmed Bloom and a separate manual choice',async()=>{
 const h=await teamControls(['bloom','mend'],12),b=h.spell;
 const {supportBox:dialog,supportReady:ready,supportList:list}=h.nodes;
 dialog.showModal=function(){this.open=true};
 dialog.close=function(){this.open=false};
 const row=()=>ready.children.find(r=>r.children[0].textContent==='2 ฮีล');
 const castCount=()=>h.run("sent.filter(c=>c.skill?.type==='cast').length");
 checkMendRing(h);
 b.onpointerdown(touch(1));checkMendRing(h);
 b.onpointerup(touch(1,50,50,'pointerup'));checkMendRing(h);
 assert.equal(h.run('nextMend'),null);assert.equal(castCount(),0);
 assert.equal(h.run('mendMarkerId'),undefined);
 await h.poll();
 assert.equal(row()['data-state'],'followup');checkMendRing(h,2);
 const info=row().children[1];
 assert.equal(info.textContent+info.children.map(el=>el.textContent).join(''),'แนะนำ Peer · 30%');
 assert.ok(h.run("nextMend.id==='peer'&&mendMarkerId==='peer'&&!pickAlly&&!pendingSkill&&snapshot.progress.mp===30"));
 await h.poll();assert.equal(castCount(),1);
 h.run('useSlot(1)');
 assert.equal(dialog.open,true);assert.equal(list.children[0]['data-recommended'],'true');
 h.run('stopPicking()');await h.poll();
 assert.equal(castCount(),1);assert.equal(row()['data-state'],'followup');checkMendRing(h,2);
 h.run('useSlot(1)');
 const pick=list.children[0];
 pick.onpointerdown(touch(2));pick.onclick({pointerId:2,pointerType:'touch'});
 await h.poll();await h.poll();
 assert.equal(castCount(),2);checkMendRing(h);
 assert.equal(h.world.state(h.peer.token).progress.hp,56);
 assert.ok(h.run('!nextMend&&!afterBloom&&!mendMarkerId&&!pickAlly&&!pendingSkill&&snapshot.progress.mp===24'));
 assert.equal(row()['data-state'],'wait');
});

test('an unsuccessful Bloom or an unavailable Mend never offers a follow-up',async()=>{
 for(const [keys,hp] of [[['bloom','mend'],100],[['bloom'],11],[['bloom','mend'],99]]){
   const h=await teamControls(keys,hp);
   h.run('useSlot(0)');await h.poll();
   assert.ok(h.run('!nextMend&&!pickAlly&&!pendingSkill'));
   assert.equal(h.run('snapshot.progress.mp'),hp===100?40:30);
   checkMendRing(h);
   assert.ok(h.nodes.supportReady.children.every(row=>row['data-state']!=='followup'));
 }
});

test('holding Bloom updates both bar endpoints, caps healing and clears without spending MP',async()=>{
 const h=await teamControls('bloom',54),b=h.spell,g=h.nodes.map.getContext();
 const bars=[],fill=g.fillRect;
 g.fillRect=(x,y,w,height)=>{
   if(height===9&&['#255354','#29ca92','#c0ffe1'].includes(g.fillStyle))bars.push({x,w});
   fill(x,y,w,height);
 };
 const update=h.run(`(hp,maxHP=100)=>{
   const partyVitals=snapshot.partyVitals.map(v=>v.id==='peer'?{...v,hp,maxHP}:v);
   syncAreaGuide({...snapshot,partyVitals});
 }`);
 function check(hp,gain,max=100){
   h.step(8);
   const [track,solid,stripe]=bars.slice(-3);
   assert.ok(track&&solid&&stripe);
   assert.equal(solid.x,track.x);
   assert.ok(Math.abs(stripe.x-solid.x-solid.w)<1e-6);
   assert.ok(Math.abs(solid.w/track.w-hp/max)<1e-6);
   assert.ok(Math.abs(stripe.w/track.w-gain/max)<1e-6);
   assert.equal(h.row.style['--bloom-end'],100*(hp+gain)/max+'%');
   assert.equal(h.row.children[1]['data-heal'],'+'+gain);
   bars.length=0;
 }
 function cleared(){
   h.step(8);
   assert.equal(bars.length,0);assert.equal(h.row.style['--bloom-end'],undefined);
   assert.equal(h.row.children[1]['data-heal'],undefined);
 }
 h.step(8);b.onpointerdown(touch(1));check(54,18);
 update(40);check(40,18);
 update(40,200);check(40,18,200);
 update(99);check(99,1);
 update(100);cleared();
 update(54);check(54,18);
 h.step(60);assert.equal(h.queue.size,0);bars.length=0;
 b.onpointermove(touch(1,160));cleared();
 b.onpointermove(touch(1));check(54,18);
 b.onpointercancel(touch(1));cleared();
 assert.ok(h.run('!areaGuide&&!pendingSkill&&sent.every(c=>!c.skill)&&snapshot.progress.mp===40'));
});

test('the Bloom warning follows damage and other heals mid-hold, then clears on drag and cancel',async()=>{
 const h=await teamControls('bloom',10),b=h.spell,g=h.nodes.map.getContext();
 const bar=h.row.children[1],labels=[];
 g.fillText=text=>labels.push(text);
 const update=h.run(`hp=>{
   const partyVitals=snapshot.partyVitals.map(v=>v.id==='peer'?{...v,hp,maxHP:200}:v);
   syncAreaGuide({...snapshot,partyVitals});
 }`);
 const check=(percent,amount=true)=>{
   h.step(8);
   assert.equal(bar['data-bloom-warning'],percent);
   assert.equal(bar.role,percent?'img':undefined);
   assert.equal(bar['data-heal'],amount?'+18':undefined);
   if(percent){
     assert.ok(bar['aria-label'].endsWith('หลังฮีลยังวิกฤต '+percent));
     assert.ok(labels.includes('ยังวิกฤต '+percent)&&labels.includes('+18 HP'));
   }else{
     assert.equal(bar['aria-label'],undefined);
     assert.ok(!labels.some(v=>String(v).startsWith('ยังวิกฤต')));
   }
   labels.length=0;
 };
 h.step(8);b.onpointerdown(touch(1));
 update(10);check('14%');
 update(12);check(undefined);
 update(1);check('9%');
 b.onpointermove(touch(1,160));check(undefined,false);
 b.onpointermove(touch(1));update(10);check('14%');
 b.onpointercancel(touch(1));check(undefined,false);
 assert.ok(h.run('!areaGuide&&snapshot.progress.mp===40&&!pendingSkill&&sent.every(c=>!c.skill)'));
});

test('the Bloom summary tracks the hold in the skill panel even with no space on the field',async()=>{
 const h=await teamControls('bloom',10),b=h.spell,g=h.nodes.map.getContext(),labels=[];
 g.fillText=text=>labels.push(text);
 const update=h.run(`(hp,blocked=false)=>{
   const partyVitals=snapshot.partyVitals.map(v=>v.id==='peer'?{...v,hp,maxHP:200}:v);
   snapshot={...snapshot,partyVitals};
   syncAreaGuide(snapshot);
   renderSupport(snapshot,socialData);
   if(blocked)skillPress.layout={scale:1,boxes:[{left:0,right:960,top:0,bottom:640}]};
 }`);
 const row=h.nodes.supportReady.children[0];
 const check=(state,text,onMap)=>{
   h.step(8);
   assert.equal(row['data-state'],state);
   assert.equal(row.children[1].textContent,text);
   assert.equal(labels.includes('ยังวิกฤต 1 คน'),onMap);
   labels.length=0;
 };
 h.step(8);b.onpointerdown(touch(1));
 update(10);check('warning','ยังวิกฤต 1 คน',true);
 update(9,true);check('warning','ยังวิกฤต 1 คน',false);
 update(12);check('ready','พร้อม',false);
 update(11);check('warning','ยังวิกฤต 1 คน',true);
 b.onpointermove(touch(1,160));check('ready','พร้อม',false);
 b.onpointermove(touch(1));check('warning','ยังวิกฤต 1 คน',true);
 b.onpointercancel(touch(1));check('ready','พร้อม',false);
 assert.ok(h.run('!areaGuide&&snapshot.progress.mp===40&&!pendingSkill&&sent.every(c=>!c.skill)'));
});

test('a narrow gap still fits the original Bloom recipient count without overlapping the HUD',()=>{
 const g=screen().nodes.map.getContext(),labels=[];
 g.fillText=t=>labels.push(t);
 const guide={key:'bloom',ids:['A','B','C'],radius:250,bloomSummary:'ยังวิกฤต 1 คน',
   heals:[{id:'B',current:10,hp:18,maxHP:200,warning:'14%'}]};
 const me={id:'A',x:480,y:320},note=paintPartyGuide(g,guide,me,0,0,960,640);
 note.avoid.push(me);
 const boxes=[{left:0,right:960,top:0,bottom:590}];
 paintAreaBadge(g,note,{scale:1,boxes});
 assert.deepEqual(labels,['เพื่อน 2 คน + เรา']);
 labels.length=0;boxes[0].bottom=540;
 paintAreaBadge(g,note,{scale:1,boxes});
 assert.deepEqual(labels,['เพื่อน 2 คน + เรา','ยังวิกฤต 1 คน']);
});

test('a large Bloom warning clears status timers between the center and bottom of the badge',()=>{
 const g=screen().nodes.map.getContext(),scale=1.75;
 const me={id:'A',x:220,y:450},peer={id:'B',x:450,y:450};
 const guide={key:'bloom',ids:['B'],radius:250,heals:[{id:'B',hp:18,current:10,maxHP:200,warning:'14%'}]};
 const note=paintPartyGuide(g,guide,me,0,0,960,640);
 note.avoid.push(me,peer);
 let y,warningY;
 g.translate=(_,v)=>{y=v};
 g.fillText=text=>{if(text==='ยังวิกฤต 14%')warningY=y};
 paintAreaBadge(g,note,{scale,boxes:[]});
 assert.ok(Number.isFinite(warningY));
 const timer=warningY+28;
 warningY=null;
 paintAreaBadge(g,note,{scale,boxes:[]},(x,v)=>Math.abs(v-6-timer)<23?v-30:v);
 assert.ok(Number.isFinite(warningY)&&Math.abs(warningY-timer)>35*scale);
});

test('a compact Bloom warning gets the last free spot without reordering the team',()=>{
 const g=screen().nodes.map.getContext(),texts=[],stripes=[];
 g.fillText=t=>texts.push(t);
 g.fillRect=(x,y,w)=>{if(g.fillStyle==='#c0ffe1')stripes.push(w)};
 const me={id:'A',x:300,y:320},ids=['B','C'];
 const heals=[{id:'B',hp:18,current:12,maxHP:200},{id:'C',hp:18,current:10,maxHP:200,warning:'14%'}];
 const note=paintPartyGuide(g,{key:'bloom',ids,radius:250,heals},me,0,0,960,640);
 note.avoid.push(me,...ids.map(id=>({id,x:480,y:320})));
 const boxes=[{left:0,right:960,top:0,bottom:230},{left:0,right:960,top:260,bottom:640},
   {left:0,right:436,top:230,bottom:260},{left:524,right:960,top:230,bottom:260}];
 paintAreaBadge(g,note,{scale:1,boxes});
 assert.deepEqual(texts,['!']);assert.equal(stripes.length,1);
 assert.deepEqual(heals.map(v=>v.id),['B','C']);
});

test('Bloom separates stacked allies, keeps a compact stripe in a narrow gap and skips off-screen actors',()=>{
 const g=screen().nodes.map.getContext(),bars=[];
 let pos;
 g.translate=(x,y)=>{pos={x,y}};
 g.fillRect=(x,y,w,h)=>{if(g.fillStyle==='#255354'&&h===9)bars.push({...pos,w})};
 const ids=['B','C','D','E'],me={id:'A',x:320,y:320};
 const guide={key:'bloom',radius:250,ids,heals:ids.map((id,i)=>({id,hp:18,current:25+i,maxHP:100}))};
 const note=paintPartyGuide(g,guide,me,0,0,960,640);
 note.avoid.push(me,...ids.map(id=>({id,x:480,y:320})));
 paintAreaBadge(g,note,{scale:1,boxes:[]});
 assert.equal(bars.length,4);
 for(const [i,a] of bars.entries())for(const b of bars.slice(0,i)){
   assert.ok(Math.abs(a.x-b.x)>=(a.w+b.w)/2+16||Math.abs(a.y-b.y)>=44);
 }
 bars.length=0;
 note.avoid.splice(2);
 note.avoid.push({id:'C',x:-1,y:320});
 const boxes=[{left:0,right:960,top:0,bottom:230},{left:0,right:960,top:260,bottom:640}];
 paintAreaBadge(g,note,{scale:1,boxes});
 assert.equal(bars.length,1);assert.equal(bars[0].y,245);
 assert.equal(boxes.length,2);
});

test('a moving heal estimate stays on the clear side of a creature and returns above the ally',()=>{
 const g=screen().nodes.map.getContext(),layout={scale:1,boxes:[]};
 let point,shown;
 g.translate=(x,y)=>{point={x,y}};
 g.fillText=text=>{if(text==='+4 HP')shown=point};
 const guide={key:'bloom',radius:250,ids:['B'],heals:[{id:'B',hp:4}]};
 const me={id:'A',x:471,y:320};
 const position=(x,y)=>{
   const note=paintPartyGuide(g,guide,me,0,0,960,640);
   note.avoid.push(me,{id:'B',x,y});
   note.obstacles.push({x:570,half:48,top:251,bottom:356});
   shown=null;paintAreaBadge(g,note,layout);
   assert.ok(shown);assert.equal(layout.boxes.length,0);
   return shown.x;
 };
 for(let x=650;x>=558;x-=4)assert.ok(position(x,390)>650);
 assert.equal(position(542,472),542);
});

test('a crowded buff preview moves the count to a free corner or leaves the readouts clear',()=>{
 const g=screen().nodes.map.getContext(),points=[];
 g.translate=(x,y)=>points.push([x,y]);
 g.measureText=()=>({width:120});
 const me={id:'A',x:480,y:320},guide={key:'ward',radius:250,ids:['B'],
   buffs:[{id:'B',amount:4,seconds:15,active:false}]};
 const note=paintPartyGuide(g,guide,me,0,0,960,640);
 note.avoid.push(me,{id:'B',x:510,y:320});
 const boxes=[{left:0,right:960,top:0,bottom:570},{left:180,right:960,top:570,bottom:640}];
 paintAreaBadge(g,note,{scale:1,boxes});
 assert.deepEqual(points,[[80,618]]);
 points.length=0;
 // The only free corner now contains stacked status counters.
 paintAreaBadge(g,note,{scale:1,boxes},(x,y)=>y>570?550:y);
 assert.deepEqual(points,[]);
 boxes[1].left=0;
 paintAreaBadge(g,note,{scale:1,boxes});
 assert.deepEqual(points,[]);
});

test('healing estimates repaint for HP changes without changing recipients and clear on cancellation',async()=>{
 for(const [key,first] of [['bloom','+18'],['renew','รวม +25'],['mend','+26']]){
   const h=await teamControls(key,54),b=h.spell;
   const labels=[],bar=h.row.children[1],badge=()=>bar['data-heal'];
   h.nodes.map.getContext().fillText=t=>labels.push(t);
   h.step(8);b.onpointerdown(touch(1));h.step(8);
   assert.equal(badge(),first);assert.ok(labels.includes(first+' HP'));
   assert.deepEqual(Array.from(h.run('areaGuide.ids')),key==='mend'?[]:key==='renew'?['peer','A']:['peer']);
   h.step(60);assert.equal(h.queue.size,0);
   const update=h.run(`hp=>{
     const partyVitals=snapshot.partyVitals.map(v=>v.id==='peer'?{...v,hp}:v);
     snapshot={...snapshot,partyVitals};
     syncAreaGuide(snapshot);
   }`);
   const near=key==='renew'?'รวม +4':'+4';
   labels.length=0;update(96);h.step(5);
   assert.equal(badge(),near);assert.ok(labels.includes(near+' HP'));
   labels.length=0;update(96);h.step(5);assert.equal(labels.length,0);
   update(100);h.step(5);
   assert.equal(badge(),undefined);assert.ok(!labels.some(t=>/\+\d+ HP/.test(t)));
   update(96);h.step(5);assert.equal(badge(),near);
   b.onpointermove(touch(1,160));h.step(3);assert.equal(badge(),undefined);
   b.onpointermove(touch(1));h.step(3);assert.equal(badge(),near);
   b.onpointercancel(touch(1));h.step(5);
   assert.equal(badge(),undefined);assert.ok(h.run('!areaPainted&&!pendingSkill&&!pickAlly'));
   await h.poll();assert.ok(h.run('snapshot.progress.mp===40&&sent.every(c=>!c.skill)'));
 }
});

test('MP previews follow the ally MP bar, clear on drag and never charge for holding',async()=>{
 for(const key of ['flow','spring']){
   const h=await teamControls(key,54,0),b=h.spell,bar=h.row.children[1];
   const labels=[],prefix=key==='spring'?'รวม +':'+';
   h.nodes.map.getContext().fillText=t=>labels.push(t);
   const check=gain=>{
     h.step(8);
     const text=gain?prefix+gain+' MP':undefined;
     assert.equal(bar['data-mana-gain'],text);
     assert.equal(bar['data-heal'],undefined);
     assert.equal(labels.find(t=>/\+\d+ (MP|HP)$/.test(t)),text);
     labels.length=0;
   };
   const update=h.run(`mp=>{
     const partyVitals=snapshot.partyVitals.map(v=>v.id==='peer'?{...v,mp}:v);
     snapshot={...snapshot,partyVitals};
     syncAreaGuide(snapshot);
   }`);
   h.step(8);b.onpointerdown(touch(1));check(10);
   assert.deepEqual(Array.from(h.run('areaGuide.ids')),key==='flow'?[]:['peer']);
   h.step(60);assert.equal(h.queue.size,0);labels.length=0;
   update(37);check(3);
   update(40);check(0);
   update(37);check(3);
   b.onpointermove(touch(1,160));check(0);
   b.onpointermove(touch(1));check(3);
   b.onpointercancel(touch(1));check(0);
   await h.poll();
   assert.ok(h.run('!areaGuide&&!pickAlly&&!pendingSkill&&snapshot.progress.mp===40&&sent.every(c=>!c.skill)'));
 }
});

test('the MP label moves away from the meeting button when the canvas is scaled',async()=>{
 const h=await teamControls('flow',100,37),g=h.nodes.map.getContext();
 let point,shown;
 g.translate=(x,y)=>{point={x,y}};
 g.fillText=text=>{if(text==='+3 MP')shown=point};
 h.step(8);h.spell.onpointerdown(touch(1));h.step(8);
 assert.ok(shown);
 const original=shown;
 // controls() displays the canvas at half size with a (10,20) offset.
 const left=10+(shown.x-h.run('camX'))/2-20,top=20+(shown.y-h.run('camY'))/2-14;
 h.nodes.meetKey.getBoundingClientRect=()=>({left,top,width:40,height:28,right:left+40,bottom:top+28});
 shown=null;h.run('measureAreaLayout()');h.step(8);
 assert.ok(shown);
 assert.ok(Math.abs(shown.x-original.x)>40||Math.abs(shown.y-original.y)>28);
 assert.equal(h.row.children[1]['data-mana-gain'],'+3 MP');
});

test('hold bloom with no low HP ally follows the compass and casts once without requesting distances',async()=>{
 const h=await teamControls('bloom'),b=h.spell;
 const g=h.nodes.map.getContext(),ellipse=g.ellipse,fillText=g.fillText,labels=[],circles=[];
 g.ellipse=(x,y,w,r,...args)=>{if(w===250&&r===250)circles.push([x,y]);ellipse(x,y,w,r,...args)};
 g.fillText=(label,...args)=>{labels.push(label);fillText(label,...args)};
 const ctx=h.run('globalThis'),send=ctx.fetch,paths=[];
 ctx.fetch=(url,opts)=>{paths.push(url);return send(url,opts)};
 h.step(10);b.onpointerdown(touch(1));h.step(10);
 assert.deepEqual(circles.at(-1),Array.from(h.run('[localPlayer(snapshot).x,localPlayer(snapshot).y]')));
 assert.deepEqual(Array.from(h.run('areaGuide.ids')),['peer']);
 assert.equal(h.row['data-recipient'],'bloom');
 assert.ok(labels.includes('เพื่อน 1 คน'));
 h.step(60);assert.equal(h.queue.size,0);
 const now=Date.now();
 for(let i=0;i<30;i++){
   h.world.input(h.peer.token,{seq:2+i,x:-1},now+50*i);
   h.world.tick(now+50*(i+1));
 }
 await h.poll();h.step(25);
 assert.ok(h.run('areaGuide.team&&!areaGuide.ids.length&&areaGuide.reason'));
 assert.equal(h.row['data-recipient'],undefined);
 h.world.input(h.peer.token,{seq:32,x:1},now+1500);h.world.tick(now+1550);
 await h.poll();
 assert.equal(h.row['data-recipient'],'bloom');
 assert.ok(h.run('snapshot.progress.mp===40&&!pendingSkill&&sent.every(c=>!c.skill)'));
 b.onpointerup(touch(1,50,50,'pointerup'));await h.poll();
 b.onclick({detail:0,pointerId:1,pointerType:'touch'});await h.poll();
 assert.equal(h.row['data-recipient'],undefined);
 assert.ok(h.run('!areaGuide&&sent.filter(c=>c.skill).length===1&&snapshot.progress.mp===30'));
 assert.equal(h.world.state(h.peer.token,now+1550).progress.hp,72);
 assert.ok(paths.every(path=>!path.includes('previewSlot')));
});

test('low HP bearings follow live HP and distance, then yield to heal estimates without auto-casting',async()=>{
 for(const [key,amount] of [['mend','+26'],['bloom','+18'],['renew','รวม +25']]){
   const h=await teamControls(key,21),b=h.spell,g=h.nodes.map.getContext();
   const labels=[],queries=[],cue=()=>h.row['data-heal-gap'];
   const ctx=h.run('globalThis'),send=ctx.fetch;
   ctx.fetch=(url,opts)=>{queries.push(new URL(url,'http://localhost').searchParams.get('previewSlot'));return send(url,opts)};
   g.fillText=text=>labels.push(text);
   const now=Date.now();
   for(let i=0;i<30;i++){
     h.world.input(h.peer.token,{seq:2+i,x:-1},now+50*i);
     h.world.tick(now+50*(i+1));
   }
   h.step(8);b.onpointerdown(touch(3));await h.poll();h.step(10);
   assert.equal(cue(),'← 21% · อีก 5');
   assert.ok(labels.includes('Peer')&&labels.includes('21%')&&labels.includes('อีก 5 หน่วย'));
   assert.equal(h.row['data-recipient'],undefined);
   assert.equal(h.row.children[1]['data-heal'],undefined);
   assert.equal(h.nodes.partyHud['data-healing'],'');
   // Damage, recovery or a new cast can change the display without either player moving.
   const update=h.run(`hp=>{
     const partyVitals=snapshot.partyVitals.map(v=>v.id===snapshot.self?v:{...v,hp});
     syncAreaGuide({...snapshot,partyVitals},true);
   }`);
   labels.length=0;update(9);h.step(8);
   assert.equal(cue(),'← 9% · อีก 5');assert.ok(labels.includes('9%'));
   update(34);assert.equal(cue(),undefined);assert.equal(h.nodes.partyHud['data-healing'],undefined);
   update(21);assert.ok(cue());
   b.onpointermove(touch(3,160));assert.equal(cue(),undefined);
   b.onpointermove(touch(3));assert.equal(cue(),undefined);
   await h.poll();assert.ok(cue());
   h.world.input(h.peer.token,{seq:32,x:1},now+1500);h.world.tick(now+1550);
   labels.length=0;await h.poll();h.step(10);
   assert.equal(cue(),undefined);assert.equal(h.row.children[1]['data-heal'],amount);
   assert.equal(h.row['data-recipient'],key==='mend'?undefined:key);
   assert.ok(!labels.some(v=>String(v).startsWith('อีก ')));
   b.onpointercancel(touch(3));await h.poll();
   assert.deepEqual(queries,['0','0','0',null]);
   assert.ok(h.run('!areaGuide&&!pickAlly&&snapshot.progress.mp===40&&sent.every(c=>!c.skill)'));
 }
});

test('Cleanse bearings track all eight sectors and remaining travel without adding a remote recipient',async()=>{
 const h=await teamControls('cleanse',100),b=h.spell,g=h.nodes.map.getContext();
 const texts=[],angles=[],paths=[],gap=()=>h.row['data-cleanse-gap'];
 const ctx=h.run('globalThis'),send=ctx.fetch;
 ctx.fetch=(url,opts)=>{paths.push(new URL(url,'http://localhost').searchParams.get('previewSlot'));return send(url,opts)};
 g.fillText=t=>texts.push(t);
 g.rotate=angle=>angles.push(angle);
 let reads=0;
 h.nodes.partyHud.getBoundingClientRect=()=>{reads++;return {width:0}};
 const update=h.run(`(code,gap,confirmed=true)=>{
   const partyVitals=snapshot.partyVitals.map(v=>v.id===snapshot.self?v:{...v,ailments:{poison:3}});
   const compass=partyVitals.map(v=>v.id===snapshot.self?-1:code);
   const cleanseGaps=[0,...partyVitals.map(v=>v.id===snapshot.self?0:gap)];
   snapshot={...snapshot,partyVitals,compass,cleanseGaps};
   syncAreaGuide(snapshot,confirmed);
 }`);
 h.step(10);b.onpointerdown(touch(4));await h.poll();
 assert.deepEqual(paths,['0']);
 update(9,70,false);h.step(8);assert.equal(gap(),undefined);
 update(9,70);h.step(10);
 assert.ok(texts.includes('Peer')&&texts.includes('อีก 70 หน่วย'));
 assert.equal(gap(),'→ อีก 70 หน่วย');
 const measured=reads;
 for(const [i,arrow] of [...'→↘↓↙←↖↑↗'].entries()){
   texts.length=angles.length=0;
   update(9+i,8-i);h.step(6);
   assert.ok(angles.includes(i*Math.PI/4));
   assert.ok(texts.includes('อีก '+(8-i)+' หน่วย'));
   assert.equal(gap(),arrow+' อีก '+(8-i)+' หน่วย');
   assert.equal(h.row['data-recipient'],undefined);
   assert.equal(h.row['data-cleanse'],undefined);
   assert.equal(reads,measured);
 }
 texts.length=0;update(8,0);h.step(6);
 assert.equal(gap(),undefined);assert.equal(h.row['data-cleanse'],'พิษ');
 assert.ok(texts.includes('พิษ')&&!texts.some(t=>t.startsWith('อีก ')));
 update(13,51);assert.equal(gap(),'← อีก 51 หน่วย');
 b.onpointermove(touch(4,160));assert.equal(gap(),undefined);
 b.onpointermove(touch(4,30));assert.equal(gap(),undefined); // fresh confirmation required
 update(13,50);assert.equal(gap(),'← อีก 50 หน่วย');
 b.onpointercancel(touch(4));await h.poll();
 assert.equal(gap(),undefined);assert.deepEqual(paths,['0',null]);
 assert.ok(h.run('!areaGuide&&!pendingSkill&&snapshot.progress.mp===40&&sent.every(c=>!c.skill)'));
});

test('holding Cleanse updates names and glyphs even when the same ally stays selected',async()=>{
 const h=await teamControls('cleanse',100),b=h.spell,g=h.nodes.map.getContext();
 const labels=[],hud=h.nodes.partyHud,own=h.nodes.ailmentReadout;
 g.fillText=t=>labels.push(t);
 const update=h.run(`(peer,own,reach=0)=>{
   const partyVitals=snapshot.partyVitals.map(v=>({...v,ailments:v.id===snapshot.self?own:peer}));
   const compass=partyVitals.map(v=>v.id===snapshot.self?0:reach);
   snapshot={...snapshot,partyVitals,compass,progress:{...snapshot.progress,ailments:own}};
   syncAreaGuide(snapshot);
 }`);
 const shown=()=>labels.filter(t=>Object.values(ailmentLabels).includes(t));
 update({poison:5,root:4,silence:3,slow:4,stun:2});
 h.step(8);b.onpointerdown(touch(3));h.step(8);
 assert.equal(hud['data-cleansing'],'');
 assert.equal(h.row['data-cleanse'],'สตัน ตรึงร่าง ใบ้ สโลว์ พิษ');
 assert.ok(labels.includes('ล้าง'));
 assert.deepEqual(shown(),['สตัน','ตรึงร่าง','ใบ้','สโลว์','พิษ']);
 h.step(60);labels.length=0;
 update({poison:4,root:3,silence:2,slow:3,stun:1});h.step(8);
 assert.equal(labels.length,0); // no new preview for an unchanged set
 update({stun:0,poison:3});h.step(8);
 assert.equal(h.row['data-cleanse'],'พิษ');assert.deepEqual(shown(),['พิษ']);
 labels.length=0;update({silence:2});h.step(8);
 assert.equal(h.row['data-cleanse'],'ใบ้');assert.deepEqual(shown(),['ใบ้']);
 labels.length=0;update({silence:2},undefined,9);h.step(8);
 assert.deepEqual(shown(),[]);assert.equal(h.row['data-cleanse'],undefined);
 labels.length=0;update(undefined,{root:2,slow:4});h.step(8);
 assert.equal(own['data-cleanse'],'ตรึงร่าง สโลว์');
 assert.deepEqual(shown(),['ตรึงร่าง','สโลว์']);
 labels.length=0;update(undefined);h.step(8);
 assert.ok(labels.includes('ไม่มีสถานะ'));assert.deepEqual(shown(),[]);
 assert.equal(own['data-cleanse'],undefined);
 update({poison:3});
 b.onpointermove(touch(3,160));
 assert.equal(h.row['data-cleanse'],undefined);assert.equal(hud['data-cleansing'],undefined);
 b.onpointermove(touch(3,30));
 assert.equal(h.row['data-cleanse'],'พิษ');
 update({poison:2},{silence:2});
 assert.ok(h.run('!skillPress&&!areaGuide'));
 assert.equal(h.row['data-cleanse'],undefined);assert.equal(hud['data-cleansing'],undefined);
 b.onpointerup(touch(3,30,50,'pointerup'));await h.poll();
 assert.ok(h.run('!pendingSkill&&snapshot.progress.mp===40&&sent.every(c=>!c.skill)'));
});

test('held attack and defense show only the selected stat and distinguish existing time from new duration',async()=>{
 for(const [key,stat,amount] of [['rally','โจมตี',5],['ward','ป้องกัน',4]]){
   const h=await teamControls(key,100),b=h.spell,bar=h.row.children[1],level=h.nodes.level;
   const g=h.nodes.map.getContext(),labels=new Map();
   g.fillText=text=>labels.set(text,g.fillStyle);
   let reads=0;
   h.nodes.partyHud.getBoundingClientRect=()=>{reads++;return {width:0}};
   const update=h.run(`(seconds,own=0)=>{
     const key=skillPress.key,other=key==='rally'?'ward':'rally';
     const partyVitals=snapshot.partyVitals.map(v=>{
       const left=v.id===snapshot.self?own:seconds;
       return {...v,[key]:left?[9,left]:undefined,[other]:[17,13]};
     });
     snapshot={...snapshot,partyVitals};syncAreaGuide(snapshot);
   }`);
   h.step(8);b.onpointerdown(touch(4));h.step(8);
   const fresh=stat+' +'+amount,first='+'+amount+' · 15 วิ';
   const ink=labels.get(fresh);
   assert.ok(ink&&labels.has('นาน 15 วิ'));
   assert.equal(level['data-buff-preview'],first);
   assert.equal(bar['data-buff-state'],key);
   assert.equal(bar['data-buff-preview'],first);
   labels.clear();update(10);h.step(8);
   assert.equal(h.row['data-recipient'],undefined);
   assert.equal(bar['data-buff-state'],'active');
   assert.equal(bar['data-buff-preview'],'+9 เหลือ 10 วิ');
   assert.equal(level['data-buff-state'],key);
   assert.ok(labels.has(stat+' +9')&&labels.has('เหลือ 10 วิ')&&labels.has(fresh));
   assert.notEqual(labels.get(stat+' +9'),ink);
   assert.ok(!labels.has('เหลือ 13 วิ'));
   const measured=reads;
   labels.clear();update(9);h.step(8);
   assert.equal(reads,measured);
   assert.equal(bar['data-buff-preview'],'+9 เหลือ 9 วิ');
   assert.ok(labels.has('เหลือ 9 วิ')&&!labels.has('เหลือ 10 วิ'));
   labels.clear();update(1,6);h.step(8);
   assert.ok(labels.has('มีบัฟแล้ว')&&!labels.has('นาน 15 วิ'));
   assert.equal(level['data-buff-preview'],'+9 เหลือ 6 วิ');
   h.step(60);assert.equal(h.queue.size,0);
   labels.clear();update(1,6);h.step(8);assert.equal(labels.size,0);
   update(0,5);h.step(8);
   assert.equal(h.row['data-recipient'],key);
   assert.equal(bar['data-buff-preview'],first);
   assert.ok(labels.has('นาน 15 วิ')&&labels.has('เหลือ 5 วิ'));
   b.onpointermove(touch(4,160));h.step(4);
   for(const el of [bar,level]){
     assert.equal(el['data-buff-state'],undefined);
     assert.equal(el['data-buff-preview'],undefined);
   }
   b.onpointerup(touch(4,160,50,'pointerup'));await h.poll();
   assert.ok(h.run('!areaGuide&&!pendingSkill&&snapshot.progress.mp===40&&sent.every(c=>!c.skill)'));
 }
});

test('a held shield distinguishes new and remaining points and updates on absorption and expiry',async()=>{
 const h=await teamControls('shield',100),b=h.spell,g=h.nodes.map.getContext();
 const labels=new Map(),bar=h.row.children[1];
 let reads=0;
 h.nodes.partyHud.getBoundingClientRect=()=>{
   reads++;
   return {left:10,top:20,width:100,height:50,right:110,bottom:70};
 };
 g.fillText=text=>labels.set(text,g.fillStyle);
 const update=h.run(`(peer,own)=>{
   const partyVitals=snapshot.partyVitals.map(v=>{
     const shield=v.id==='peer'?peer:own;
     return {...v,shield:shield?[shield,5]:undefined};
   });
   snapshot={...snapshot,partyVitals};
   syncAreaGuide(snapshot);
 }`);
 h.step(8);b.onpointerdown(touch(7));h.step(8);
 assert.equal(reads,1);
 const gold=labels.get('+18 โล่');
 assert.ok(gold);
 assert.equal(h.nodes.level['data-own-shield'],'+18 โล่');
 assert.equal(bar['data-shield-gain'],'+18 โล่');
 assert.equal(bar['data-heal'],undefined);
 assert.equal(bar['data-mana-gain'],undefined);
 labels.clear();update(18);h.step(8);
 assert.equal(reads,2); // The new row increases the HUD height.
 assert.deepEqual(Array.from(h.run('areaGuide.ids')),['A']);
 assert.equal(bar['data-shield-gain'],undefined);
 assert.equal(h.row['data-recipient'],undefined);
 assert.equal(h.row['data-shield-active'],'true');
 assert.equal(labels.get('+18 โล่'),gold);
 const current=labels.get('มีโล่ 18');
 assert.ok(current);assert.notEqual(current,gold);
 labels.clear();update(15);h.step(8);
 assert.equal(reads,2); // Absorption only changes a number.
 assert.equal(labels.get('มีโล่ 15'),current);
 assert.ok(!labels.has('มีโล่ 18'));
 labels.clear();update(15,12);h.step(8);
 assert.equal(h.nodes.level['data-own-shield'],undefined);
 assert.ok(labels.has('มีโล่แล้ว')&&!labels.has('+18 โล่'));
 assert.equal(labels.get('มีโล่ 12'),current);
 h.step(60);assert.equal(h.queue.size,0);
 labels.clear();update(15,12);h.step(8);assert.equal(labels.size,0);
 update(0,12);h.step(8);
 assert.deepEqual(Array.from(h.run('areaGuide.ids')),['peer']);
 assert.equal(h.row['data-shield-active'],undefined);
 assert.equal(bar['data-shield-gain'],'+18 โล่');
 assert.equal(labels.get('+18 โล่'),gold);
 b.onpointercancel(touch(7));h.step(5);
 assert.equal(bar['data-shield-gain'],undefined);
 assert.equal(h.nodes.level['data-own-shield'],undefined);
 assert.ok(h.run('!areaGuide&&!pendingSkill&&snapshot.progress.mp===40&&sent.every(c=>!c.skill)'));
});

test('shield highlights the caster too and cannot follow a drag, lost party or interrupted press into a cast',async()=>{
 const h=await teamControls('shield',100),b=h.spell;
 const labels=[];
 h.nodes.map.getContext().fillText=t=>labels.push(t);
 b.onpointerdown(touch(7));h.step(5);
 assert.deepEqual(Array.from(h.run('areaGuide.ids')).sort(),['A','peer']);
 assert.ok(labels.includes('เพื่อน 1 คน + เรา'));
 b.onpointermove(touch(7,160));assert.equal(h.row['data-recipient'],undefined);
 assert.equal(h.nodes.level['data-own-shield'],undefined);
 b.onpointermove(touch(7));assert.equal(h.row['data-recipient'],'shield');
 b.onpointerup(touch(7,160,50,'pointerup'));await h.poll();
 for(const interrupt of [()=>h.status({silence:1}),()=>h.setMP(1),()=>b.onlostpointercapture(touch(7))]){
   b.onpointerdown(touch(7));assert.ok(h.run('areaGuide.team'));
   interrupt();h.status();h.setMP(40);
   b.onpointerup(touch(7));assert.ok(h.run('!skillPress&&!areaGuide&&!pendingSkill'));
 }
 b.onpointerdown(touch(7));h.world.leave(h.peer.token);await h.poll();
 assert.ok(h.run('!areaGuide&&!skillPress'));
 b.onpointerup(touch(7));await h.poll();
 assert.equal(h.row['data-recipient'],undefined);
 assert.ok(h.run('snapshot.progress.mp===40&&sent.every(c=>!c.skill)'));
});

test('a held area spell uses the monster center, previews on existing polls and casts once on release',async()=>{
 const h=await combatControls(['quake']),b=h.spell;
 const ctx=h.run('globalThis'),send=ctx.fetch,queries=[],circles=[],labels=[];
 ctx.fetch=(url,opts)=>{queries.push(new URL(url,'http://localhost').searchParams.get('previewSlot'));return send(url,opts)};
 const g=h.nodes.map.getContext(),ellipse=g.ellipse,fillText=g.fillText;
 g.ellipse=(x,y,w,r,...args)=>{if(w===155&&r===155)circles.push([x,y]);ellipse(x,y,w,r,...args)};
 g.fillText=(label,...args)=>{labels.push(label);fillText(label,...args)};
 b.onpointerdown(touch(9));h.step(7);
 assert.equal(h.run('areaGuide.gap'),67);
 assert.deepEqual(circles.at(-1),Array.from(h.run('[snapshot.monster.x,snapshot.monster.y]')));
 assert.ok(labels.includes('เข้าใกล้อีก 67 หน่วย'));
 h.step(60);assert.equal(h.queue.size,0);
 await h.poll();assert.deepEqual(queries,[null]);
 b.onpointercancel(touch(9));h.nodes.meadow.onclick();await h.poll();
 queries.length=0;
 b.onpointerdown(touch(10));await h.poll();await h.poll();h.step(5);
 assert.deepEqual(queries,['0','0']);
 assert.deepEqual(Array.from(h.run('areaGuide.ids')),[1,3,2]);
 assert.ok(labels.includes('3 เป้า'));
 assert.ok(h.run('snapshot.progress.mp===40&&!pendingSkill&&!snapshot.skills.known[0].wait'));
 b.onpointerup(touch(10,50,50,'pointerup'));await h.poll();
 b.onclick({detail:0,pointerId:10,pointerType:'touch'});await h.poll();
 assert.deepEqual(queries,['0','0',null,null]);
 assert.ok(h.run('!areaGuide&&sent.filter(c=>c.skill).length===1&&snapshot.progress.mp===31'));
});

test('a drag can leave and re-enter a slot, cancellation and late area replies spend no MP',async()=>{
 const h=await combatControls(['quake']),b=h.spell;
 h.nodes.meadow.onclick();await h.poll();
 b.onpointerdown(touch(1));b.onpointermove(touch(2,160,40));
 assert.ok(h.run('areaGuide'));
 b.onpointermove(touch(1,160,40));assert.equal(h.run('areaGuide'),null);
 await h.poll();assert.equal(h.run('snapshot.areaPreview'),undefined);
 b.onpointermove(touch(1,60,40));assert.ok(h.run('areaGuide'));
 const late=h.poll();
 b.onpointerup(touch(1,-10,50,'pointerup'));
 b.onclick({detail:0,pointerType:'touch',pointerId:1});
 await late;h.step(6);assert.ok(h.run('!areaGuide&&!areaPainted'));
 for(const event of ['onpointercancel','onlostpointercapture']){
   b.onpointerdown(touch(3));b[event](touch(3));b.onpointerup(touch(3));
   assert.ok(h.run('!skillPress&&!pendingSkill&&!areaGuide'));
 }
 b.onpointerdown(touch(4));h.listeners.blur();b.onpointerup(touch(4));
 await h.poll();assert.ok(h.run('!areaGuide&&snapshot.progress.mp===40&&sent.every(c=>!c.skill)'));
});

test('area aiming clears on loss of casting rights or a new lock and leaves other controls working',async()=>{
 const h=await combatControls(['quake','spark','leaf']),b=h.spell;
 for(const other of h.buttons.slice(1,3)){
   other.onpointerdown(touch(8));assert.equal(h.run('areaGuide'),null);other.onpointercancel(touch(8));
 }
 h.nodes.meadow.onclick();await h.poll();
 h.run('chooseAim(2)');b.onpointerdown(touch(3));
 assert.equal(h.run('areaGuide'),null);
 await h.poll();assert.ok(h.run('areaGuide.ids[0]===2&&areaGuide.gap===115'));
 h.run('chooseAim(1)');b.onpointerup(touch(3));await h.poll();
 assert.ok(h.run('!areaGuide&&!sent.at(-1).skill'));
 for(const status of ['silence','stun']){
   b.onpointerdown(touch(5));assert.ok(h.run('areaGuide'));
   h.status({[status]:1});h.status();b.onpointerup(touch(5));
   assert.ok(h.run('!areaGuide&&!pendingSkill&&!skillPress'));
 }
 b.onpointerdown(touch(6));h.setMP(8);h.setMP(40);b.onpointerup(touch(6));
 assert.ok(h.run('!pendingSkill&&!areaGuide'));
 h.attack.onpointerdown(touch(2));b.onpointerdown(touch(6));h.step(5);
 assert.ok(h.run('areaPainted&&reachPainted'));
 h.hide(true);assert.ok(h.run('!skillPress&&!areaGuide&&!weaponGuide&&!pendingSkill'));
});

test('area estimates honor the four-neighbor limit and exact replies override rounded positions',()=>{
 const s={world:{map:'meadow'},target:null,self:'me',players:[{id:'me',x:0,y:0}],
   herd:[0,24,39,70,100,120,155,156].map((x,i)=>[i+1,0,x,0,50])};
 const original=structuredClone(s.herd);
 assert.deepEqual(areaTargets(s,2,155,false),[1,2,3,4,5]);
 assert.deepEqual(s.herd,original);
 s.herd=[original[0],original[6],original[7]];
 assert.deepEqual(areaTargets(s,2,155,false),[1,7]);
 s.areaPreview=[2,1];
 assert.deepEqual(areaTargets(s,2,155,true),[1]);
 for(const invalid of [undefined,[1,1],[2,1,1],[2,1,15],[2,1,2,3,4,5,6]]){
   s.areaPreview=invalid;assert.deepEqual(areaTargets(s,2,155,true),[]);
 }
});

test('a held basic attack enters range with no learned spells and stops on release',async()=>{
 const {attack,run,nodes,poll,world}=await combatControls([]);
 checkAttack(attack,52);
 attack.onpointerdown(touch(1));
 run("keys.add('d')");
 await poll();
 assert.equal(run('snapshot.monster.hp'),60);
 assert.ok(run('sent.at(-1).attack&&sent.at(-1).x===1&&!sent.at(-1).destination'));
 for(let n=0;n<7;n++)world.tick();
 await poll();checkAttack(attack,5);
 assert.equal(run('snapshot.monster.hp'),60);
 assert.equal(attack['data-down'],'true');
 world.tick();await poll();
 assert.equal(nodes.attack,attack);
 checkAttack(attack);
 assert.equal(run('snapshot.monster.hp'),50);
 assert.equal(run('snapshot.progress.mp'),40);
 attack.onpointerup(touch(1));
 run('keys.clear()');await poll();
 assert.ok(run('!sent.at(-1).attack&&held===null'));
});

test('normal range uses confirmed reach independently of the skill bar and never moves or attacks on its own',async()=>{
 const {run,attack,spell,poll}=await combatControls(['rush']);
 const reach=run('n=>{snapshot.progress.attackRange=n;renderSkills(snapshot)}');
 for(const [range,gap] of [[95,52],[135,12],[240,0],[95,52]]){
   reach(range);checkAttack(attack,gap);checkRange(spell,57);
 }
 for(const n of [undefined,null,-1,0,1.5,'95',Infinity,NaN]){
   reach(n);checkAttack(attack);
 }
 reach(95);await poll();
 assert.ok(run('!sent.at(-1).attack&&!sent.at(-1).destination&&!sent.at(-1).skill'));
});

test('stun overrides normal distance while silence, root and insufficient MP leave the cue usable',async()=>{
 const {attack,run,hide,status,setMP}=await combatControls(['rush']);
 setMP(0);checkAttack(attack,52);
 status({silence:2,root:1});checkAttack(attack,52);
 status({stun:1,silence:1});
 assert.equal(attack.disabled,true);
 assert.equal(attack['data-range'],'');
 assert.match(attack.title,/สตัน/);
 assert.doesNotMatch(attack['aria-label'],/เข้าใกล้อีก/);
 status();checkAttack(attack,52);
 status({},0);checkAttack(attack);
 status();checkAttack(attack,52);
 hide(true);checkAttack(attack);
 assert.ok(run('!held&&!pendingSkill'));
});

test('training range cues use each attack reach, leave healing and empty slots alone, and stay advisory',async()=>{
 const {buttons,run,nodes,attack,poll,listeners}=await combatControls(['rush','quake','spark','leaf','mend','shield']);
 const [rush,quake]=buttons;
 // Starting distance is just over 146. The AoE radius of Quake is not its cast reach.
 assert.equal(run('snapshot.castDistance'),147);
 checkRange(rush,57);checkRange(quake,67);
 assert.deepEqual(buttons.slice(2).map(b=>b['data-slot']),['3','4','5','6','7 +','8 +']);
 checkAttack(attack,52);
 for(const b of buttons.slice(2)){
   assert.ok(!b['data-range']);
   assert.doesNotMatch(b['aria-label'],/เข้าใกล้อีก/);
 }
 const before=run('snapshot.progress.mp');
 listeners.keydown({key:'1'});await poll();
 assert.equal(run('sent.at(-1).skill.key'),'rush');
 assert.equal(run('snapshot.progress.mp'),before);
 checkRange(rush,57);
 assert.equal(nodes.hotbar.children[0],rush);
 assert.equal(run('snapshot.skills.known[0].wait'),0);
});

test('distance-only deltas keep a live touch, accept exact reach and clear stale hints',async()=>{
 const {run,poll,buttons,nodes,hide,attack}=await combatControls(['rush','spark']);
 const [rush,spark]=buttons;
 const ctx=run('globalThis'),fetch=ctx.fetch;
 let distance=181;
 ctx.fetch=async(...args)=>{
   const reply=await fetch(...args),packet=await reply.json();
   assert.ok(packet.base&&!packet.set.skills&&!packet.set.progress&&!packet.set.world);
   packet.set.castDistance=distance;
   return {...reply,json:async()=>packet};
 };
 await poll();checkRange(rush,91);checkRange(spark,1);checkAttack(attack,86);
 rush.onpointerdown(touch(9));
 distance=96;await poll();checkAttack(attack,1);
 distance=95;await poll();checkAttack(attack);checkRange(rush,5);
 distance=91;await poll();checkRange(rush,1);
 assert.equal(spark['data-slot'],'2');
 distance=90;await poll();
 assert.equal(nodes.hotbar.children[0],rush);
 assert.equal(rush['data-slot'],'1');
 assert.ok(!rush['data-range']&&run('skillPress&&!pendingSkill'));
 rush.onpointerup(touch(9));
 assert.equal(run('pendingSkill.key'),'rush');
 run('pendingSkill=null');
 distance=91;await poll();checkRange(rush,1);
 distance=110;await poll();checkAttack(attack,15);
 distance=null;await poll();checkAttack(attack);
 assert.equal(rush['data-slot'],'1');
 assert.doesNotMatch(rush.title,/เข้าใกล้อีก/);
 distance=91;await poll();checkRange(rush,1);
 hide(true);
 assert.ok(!rush['data-range']);
 assert.doesNotMatch(rush['aria-label'],/เข้าใกล้อีก/);
});

test('meadow range follows a lock instead of the closest living monster and clears on travel',async()=>{
 const {nodes,run,poll,buttons,attack}=await combatControls(['rush','spark']);
 const [rush,spark]=buttons;
 nodes.meadow.onclick();await poll();
 assert.equal(rush['data-slot'],'1'); // Nearest slime is 75 units away.
 run('chooseAim(2)');await poll();
 assert.equal(run('snapshot.target'),2);
 checkAttack(attack,100);
 checkRange(rush,105);checkRange(spark,15);
 // Re-target before the server replies. Never describe the old target as the new one.
 run('chooseAim(1)');
 checkAttack(attack);
 assert.ok(!rush['data-range']&&!spark['data-range']);
 assert.doesNotMatch(rush.title,/เข้าใกล้อีก/);
 run('chooseAim(2)');checkRange(rush,105);checkAttack(attack,100);
 nodes.nearest.onclick();
 checkAttack(attack);
 assert.ok(!rush['data-range']&&!spark['data-range']);
 await poll();
 assert.equal(run('snapshot.target'),null);
 assert.equal(rush['data-slot'],'1');
 assert.ok(!rush['data-range']&&!spark['data-range']);
 run('chooseAim(2)');await poll();checkRange(rush,105);
 nodes.travel.onclick();await poll();
 assert.equal(run('snapshot.world.map'),'town');
 assert.equal(attack.disabled,true);
 assert.equal(attack['data-range'],'');
 for(const b of [rush,spark]){
   assert.ok(!b['data-range']);
   assert.doesNotMatch(b['aria-label'],/เข้าใกล้อีก/);
 }
});

test('repainting the bar cannot revive an old range while a lock or unlock is awaiting confirmation',async()=>{
 const {nodes,run,poll,spell,attack}=await combatControls(['rush','spark']);
 nodes.meadow.onclick();await poll();
 for(const next of [1,null]){
   run('chooseAim(2)');await poll();checkRange(spell,105);
   run('chooseAim('+next+')');
   const reply=poll();
   run('useSlot(7)'); // An empty slot opens the book and redraws the buttons.
   checkAttack(attack);
   assert.ok(!spell['data-range']);
   assert.doesNotMatch(spell['aria-label'],/เข้าใกล้อีก/);
   await reply;
   assert.equal(run('snapshot.target'),next);
   assert.ok(!spell['data-range']);
 }
});

test('switching back during a pending selection never redirects an unsent attack or cast',async()=>{
 const {nodes,run,poll,spell,attack}=await combatControls(['rush']);
 nodes.meadow.onclick();await poll();
 run('chooseAim(1)');await poll();
 const mp=run('snapshot.progress.mp');
 for(const next of [2,null]){
   run('chooseAim('+next+')');
   const reply=poll();
   attack.onclick({detail:0});
   run('useSlot(0)');
   spell.onpointerdown(touch(9));
   assert.ok(run('attack&&pendingSkill&&skillPress'));
   run('chooseAim(1)');
   spell.onpointerup(touch(9));
   await reply;await poll();
   assert.ok(run('snapshot.target===1&&!sent.at(-1).attack&&!sent.at(-1).skill'));
   assert.equal(run('snapshot.progress.mp'),mp);
 }
});

test('reselecting the same pending lock retains a deliberate cast',async()=>{
 const {nodes,run,poll}=await combatControls(['rush']);
 nodes.meadow.onclick();await poll();
 run('chooseAim(2)');await poll();
 run('chooseAim(1)');
 const reply=poll();
 run('useSlot(0);chooseAim(1)');
 await reply;await poll();
 assert.equal(run('sent.at(-1).skill?.key'),'rush');
 assert.equal(run('snapshot.target'),1);
 assert.equal(run('snapshot.progress.mp'),36);
});

test('a distant boss lock measures to the boss while individual spells keep their own reach',async()=>{
 const {nodes,run,poll,buttons,world}=await combatControls(['rush','spark']);
 nodes.meadow.onclick();await poll();
 // Enter the boss selection radius, keeping the closer slimes alive.
 run("keys.add('d')");
 for(let n=0;n<3;n++){
   await poll();
   for(let i=0;i<8;i++)world.tick();
 }
 run("keys.delete('d');chooseAim(snapshot.herd.find(row=>row[1]===3)[0])");
 await poll();
 assert.ok(run('snapshot.herd.some(row=>row[0]===snapshot.target&&row[1]===3)'));
 const distance=run('snapshot.castDistance');
 assert.ok(distance>500&&distance<=650);
 checkAttack(nodes.attack,distance-95);
 checkRange(buttons[0],distance-90);
 checkRange(buttons[1],distance-180);
});

test('bad or missing distance and a lost connection remove old range cues',async()=>{
 const {buttons:[rush],run,attack}=await combatControls(['rush']);
 const set=run('distance=>{snapshot={...snapshot,castDistance:distance};renderSkills(snapshot)}');
 for(const invalid of [undefined,null,-1,90.1,'147',Number.MAX_SAFE_INTEGER,Infinity,NaN]){
   set(147);checkRange(rush,57);
   set(invalid);
   checkAttack(attack);
   assert.ok(!rush['data-range']);
   assert.equal(rush['data-slot'],'1');
   assert.doesNotMatch(rush['aria-label'],/เข้าใกล้อีก/);
 }
 set(147);checkRange(rush,57);
 run('snapshot.monster.hp=0;renderSkills(snapshot)');
 checkAttack(attack);
 assert.ok(!rush['data-range']);
 run('snapshot.monster.hp=60;renderSkills(snapshot)');
 checkRange(rush,57);
 run('disconnected()');
 checkAttack(attack);
 assert.ok(!rush['data-range']);
 assert.doesNotMatch(rush['aria-label'],/เข้าใกล้อีก/);
});

test('cooldown, CC, weapon and mana precede range while accessible names carry the shortfall',async()=>{
 const {buttons,setMP,status,run}=await combatControls(['wave','rush']);
 const [wave,rush]=buttons;
 const check=(b,reason,gap)=>{
   assert.equal(b['data-blocked-by'],reason);
   assert.ok(!b['data-range']);
   assert.equal(b.disabled,true);
   assert.equal(b.title,b['aria-label']);
   assert.ok(b.title.includes('เข้าใกล้อีก '+gap+' หน่วย'));
 };
 check(wave,'sword',2);
 setMP(0);check(wave,'sword',2);check(rush,'mp',57);
 assert.match(wave.title,/ต้องถือดาบ.*ขาด 7 MP/s);
 status({silence:1});check(rush,'silence',57);
 run('snapshot.skills.known[1].wait=1.2');
 status({stun:1});check(rush,'stun',57);
 assert.equal(rush['data-slot'],'1.2');
 status();check(rush,'',57);
 run('snapshot.skills.known[1].wait=0');
 setMP(4);checkRange(rush,57);
 status({},0);
 assert.ok(!rush['data-range']);
 assert.doesNotMatch(rush.title,/เข้าใกล้อีก/);
});

async function weaponControls(){
 const h=await combatControls(['wave','star','spark']);
 // Move one step into sword range to isolate weapon availability.
 h.run("keys.add('d')");await h.poll();h.world.tick();
 h.run('keys.clear()');await h.poll();
 const [wave,star,spark]=h.buttons;
 star.getBoundingClientRect=spark.getBoundingClientRect=wave.getBoundingClientRect;
 const equip=h.run(`weapon=>{
   const me=snapshot.players.find(p=>p.id===snapshot.self);
   snapshot={...snapshot,players:[{...me,id:'peer',weapon:'sword'},{...me,weapon}]};
   renderSkills(snapshot);
 }`);
 return {...h,wave,star,spark,equip};
}

test('weapon requirements follow the local actor through metadata-only updates and unchanged frames',async()=>{
 const {run,nodes,poll,wave,star,spark}=await weaponControls();
 // A same-tier switch can leave both progress and skills unchanged. Feed only
 // the actor metadata to the real receiver, with no inventory update.
 const ctx=run('globalThis'),fetch=ctx.fetch;
 let weapon;
 ctx.fetch=async(...args)=>{
   const reply=await fetch(...args),packet=await reply.json();
   assert.ok(packet.base&&!packet.set.skills&&!packet.set.progress&&!packet.once?.bag);
   if(weapon)packet.meta=[[0,1,null,weapon,0]];
   return {...reply,json:async()=>packet};
 };
 const check=(sword,staff)=>{
   assert.equal(nodes.hotbar.children[0],wave);
   assert.equal(nodes.hotbar.children[1],star);
   assert.equal(wave.disabled,!sword);
   assert.equal(star.disabled,!staff);
   assert.equal(wave['data-blocked-by'],sword?'':'sword');
   assert.equal(star['data-blocked-by'],staff?'':'staff');
   assert.equal(wave['data-slot'],sword?'1':'ดาบ');
   assert.equal(star['data-slot'],staff?'2':'ไม้เท้า');
   assert.equal(spark.disabled,false);
 };
 check(false,false);
 weapon='sword';await poll();check(true,false);
 weapon='staff';await poll();check(false,true);
 weapon=undefined;await poll();check(false,true);
 weapon='none';await poll();check(false,false);
});

test('weapon cues distinguish sword types and preserve cooldown, control and MP reasons',async()=>{
 const {wave,star,spark,equip,setMP,status,run,hide}=await weaponControls();
 for(const weapon of ['none','dual','greatsword','dagger','spear','bow']){
   equip(weapon);
   assert.equal(wave['data-blocked-by'],'sword');
   assert.equal(star['data-blocked-by'],'staff');
   assert.match(wave.title,/ต้องถือดาบ/);
   assert.match(star.title,/ต้องถือไม้เท้า/);
 }
 equip(undefined);
 assert.ok(!wave.disabled&&!star.disabled);
 assert.doesNotMatch(wave.title+star.title,/ต้องถือ/);
 equip('none');setMP(6);
 const check=(reason,slot)=>{
   assert.equal(wave['data-blocked-by'],reason);
   assert.equal(wave['data-slot'],slot);
   assert.equal(wave.disabled,true);
   assert.equal(wave.title,wave['aria-label']);
   assert.match(wave.title,/ต้องถือดาบ/);
   assert.match(wave.title,/ขาด 1 MP/);
   assert.equal(star.title,star['aria-label']);
   assert.match(star.title,/ต้องถือไม้เท้า/);
   assert.match(star.title,/ขาด 6 MP/);
 };
 check('sword','ดาบ');assert.equal(spark.disabled,false);
 run('snapshot.skills.known[0].wait=2.4;renderSkills(snapshot)');check('','2.4');
 status({silence:2,stun:1});check('stun','2.4');
 run('snapshot.skills.known[0].wait=0');status({silence:2});check('silence','ใบ้');
 status();check('sword','ดาบ');
 equip('sword');
 assert.equal(wave['data-blocked-by'],'mp');
 assert.doesNotMatch(wave.title,/ต้องถือดาบ/);
 setMP(7);assert.equal(wave.disabled,false);
 hide(true);
 assert.ok(!star['data-blocked-by']);
 assert.equal(star['data-slot'],'2');
 assert.doesNotMatch(star['aria-label'],/ต้องถือ|ขาด/);
});

test('weapon switches cancel only invalid skill inputs and never replay them on re-equipping',async()=>{
 const {wave,star,spark,equip,listeners,run,attack,poll}=await weaponControls();
 for(const [i,b] of [wave,star].entries()){
   b.onpointerdown(touch(1));b.onpointerup(touch(1));
   b.onclick({detail:0});listeners.keydown({key:String(i+1)});
   assert.ok(run('!skillPress&&!pendingSkill'));
 }
 attack.onpointerdown(touch(4));
 equip('sword');wave.onpointerdown(touch(1));assert.ok(run('skillPress'));
 equip('staff');assert.equal(run('skillPress'),null);
 equip('sword');wave.onpointerup(touch(1));
 assert.equal(run('pendingSkill'),null);
 equip('staff');spark.onpointerdown(touch(2));listeners.keydown({key:'2'});
 assert.ok(run("skillPress&&pendingSkill?.key==='star'"));
 equip('none');assert.ok(run('skillPress&&!pendingSkill'));
 equip('staff');assert.equal(run('pendingSkill'),null);
 spark.onpointerup(touch(2));assert.equal(run('pendingSkill.key'),'spark');
 equip('sword');assert.ok(run("held===4&&attack&&pendingSkill?.key==='spark'"));
 await poll();
 assert.ok(run("sent.at(-1).attack&&sent.at(-1).skill?.key==='spark'"));
 assert.ok(run("sent.every(c=>!c.skill||c.skill.key==='spark')"));
});

test('MP-only updates show each hotbar shortfall and enable exact-cost casts without replacing buttons',async()=>{
 const {setMP,buttons,nodes,attack,poll,run}=await combatControls();
 const check=(mp,shortfalls)=>{
   setMP(mp);
   for(const [i,b] of buttons.entries()){
     const gap=shortfalls[i];
     assert.equal(nodes.hotbar.children[i],b);
     assert.equal(b.disabled,!!gap);
     assert.equal(b['data-blocked-by']??'',gap?'mp':'');
     assert.equal(b['data-slot'],gap?'MP\n−'+gap:String(i+1)+(i<3?'':' +'));
     assert.equal(b['aria-label'],b.title);
     if(gap)assert.ok(b.title.includes('ขาด '+gap+' MP'));
     else assert.doesNotMatch(b.title,/ขาด/);
   }
   assert.ok(!attack['data-blocked-by']);
 };
 // Spark and Mend each cost 6 MP, Leaf costs 8. No party or enemy is required to read the cost.
 check(0,[6,8,6]);check(5,[1,3,1]);check(6,[0,2,0]);check(8,[]);
 for(const invalid of [undefined,null,'3',false,-1,1.5,NaN,Infinity]){
   check(5,[1,3,1]);check(invalid,[]);
 }
 nodes.travel.onclick();await poll();
 assert.equal(run('snapshot.world.map'),'town');
 setMP(7);
 assert.equal(buttons[1]['data-slot'],'MP\n−1');
 setMP(8);assert.equal(buttons[1].disabled,false);
});

test('MP labels defer to stun, silence and cooldown while accessible names retain the deficit',async()=>{
 const {setMP,status,buttons,run,hide}=await combatControls();
 const wait=run('(seconds)=>{snapshot.skills.known[1].wait=seconds;renderSkills(snapshot)}');
 const check=(reason,slot)=>{
   const leaf=buttons[1];
   assert.equal(leaf['data-blocked-by']??'',reason);
   assert.equal(leaf['data-slot'],slot);
   assert.equal(leaf.disabled,true);
   assert.equal(leaf['aria-label'],leaf.title);
   assert.match(leaf.title,/ใบไม้ฟื้นใจ.*ขาด 2 MP/s);
 };
 setMP(6);wait(3.2);check('','3.2');
 status({silence:2,stun:1});check('stun','3.2');
 assert.match(buttons[1].title,/สตัน/);
 wait(0.1);check('stun','0.1');
 wait(0);check('stun','สตัน');
 status({silence:2});check('silence','ใบ้');
 assert.match(buttons[1].title,/ใบ้/);
 status();check('mp','MP\n−2');
 setMP(8);assert.equal(buttons[1]['data-slot'],'2');
 setMP(0);wait(1.3);hide(true);
 assert.deepEqual(buttons.slice(0,3).map(b=>b['data-slot']),['1','1.3','3']);
 for(const b of buttons){
   assert.ok(!b['data-blocked-by']);
   assert.doesNotMatch(b['aria-label'],/ขาด/);
 }
});

test('zero MP prevents pointer, click and keyboard casts, including Mend, without blocking basic attack',async()=>{
 const {attack,setMP,buttons,spell,listeners,run,poll}=await combatControls();
 setMP(0);
 for(const [i,b] of buttons.slice(0,3).entries()){
   b.onpointerdown(touch(1));b.onpointerup(touch(1));
   b.onclick({detail:0});
   listeners.keydown({key:String(i+1)});
   assert.ok(run('!pendingSkill&&!skillPress&&!pickAlly'));
 }
 assert.equal(attack.disabled,false);
 attack.onclick({detail:0});await poll();
 assert.ok(run('sent.at(-1).attack&&!sent.at(-1).skill'));
 setMP(6);spell.onclick({detail:0});await poll();
 assert.ok(run("sent.at(-1).skill?.key==='spark'"));
});

test('an MP drop cancels only unaffordable queued casts and held touches, with no replay on recovery',async()=>{
 const {setMP,buttons,spell,listeners,run,poll}=await combatControls();
 const leaf=buttons[1];
 leaf.getBoundingClientRect=spell.getBoundingClientRect;
 spell.onpointerdown(touch(1));listeners.keydown({key:'2'});
 assert.ok(run("skillPress&&pendingSkill?.key==='leaf'"));
 setMP(6);assert.ok(run('skillPress&&!pendingSkill'));
 setMP(8);spell.onpointerup(touch(1));
 assert.equal(run('pendingSkill.key'),'spark');
 setMP(5);setMP(8);
 assert.equal(run('pendingSkill'),null);
 leaf.onpointerdown(touch(2));listeners.keydown({key:'1'});
 assert.ok(run("skillPress&&pendingSkill?.key==='spark'"));
 setMP(6);assert.ok(run("!skillPress&&pendingSkill?.key==='spark'"));
 setMP(8);await poll();
 leaf.onpointerup(touch(2));await poll();
 assert.ok(run("sent.at(-2).skill?.key==='spark'&&!sent.at(-1).skill"));
});

test('hotbar locks keep cooldowns and empty slots visible as stun replaces silence and wears off',async()=>{
 const {buttons,status,blocked,attack,run,nodes,poll}=await combatControls();
 const slots=()=>buttons.map(b=>b['data-slot']);
 const wait=run('(seconds)=>{snapshot.skills.known[1].wait=seconds;renderSkills(snapshot)}');
 const empty=['4 +','5 +','6 +','7 +','8 +'];
 for(const invalid of [0,-1,1.5,100,'2',true,Infinity,NaN]){
   status({stun:invalid,silence:invalid});blocked();
   assert.equal(attack.disabled,false);
   assert.ok(buttons.every(b=>!b.disabled));
 }
 status({stun:2,silence:2},0);blocked();
 status({stun:'1',silence:99});blocked('silence');
 wait(3.2);status({silence:3});blocked('silence');
 assert.deepEqual(slots(),['ใบ้','3.2','ใบ้',...empty]);
 assert.deepEqual(buttons.map(b=>b.disabled),[true,true,true,false,false,false,false,false]);
 assert.equal(attack.disabled,false);
 status({stun:1,silence:2});blocked('stun');
 assert.equal(attack.disabled,true);
 wait(2.1);blocked('stun');
 assert.deepEqual(slots(),['สตัน','2.1','สตัน',...empty]);
 status({silence:1});blocked('silence');
 assert.equal(attack.disabled,false);
 checkAttack(attack,52);
 status({root:3,slow:4,poison:2});blocked();
 assert.deepEqual(slots(),['1','2.1','3',...empty]);
 assert.equal(buttons[1].disabled,true);
 wait(0);blocked();
 assert.deepEqual(slots(),['1','2','3',...empty]);
 assert.ok(buttons.every(b=>!b.disabled));
 nodes.meadow.onclick();await poll();
 assert.equal(run('snapshot.world.map'),'meadow');
 status({stun:2});blocked('stun');
 status();blocked();
 nodes.travel.onclick();await poll();
 assert.equal(run('snapshot.world.map'),'town');
 status({stun:2});blocked();
 assert.equal(attack.disabled,true);
});

test('silence blocks skill taps, clicks and number keys but still permits normal attacks, as does root',async()=>{
 const {status,attack,spell,run,listeners,poll}=await combatControls();
 status({silence:2});
 spell.onpointerdown(touch(2));spell.onpointerup(touch(2));
 spell.onclick({detail:0});listeners.keydown({key:'1'});
 assert.equal(run('pendingSkill'),null);
 attack.onclick({detail:0});await poll();
 assert.ok(run('sent.at(-1).attack&&!sent.at(-1).skill'));
 status({root:1});
 attack.onpointerdown(touch(1));spell.onclick({detail:0});await poll();
 assert.ok(run("sent.at(-1).attack&&sent.at(-1).skill?.key==='spark'"));
});

test('stun cancels held attack, space and skill presses without replaying them after recovery',async()=>{
 const {status,attack,spell,run,listeners,poll}=await combatControls();
 const space={key:' ',preventDefault(){}};
 attack.onpointerdown(touch(1));listeners.keydown(space);
 spell.onpointerdown(touch(2));listeners.keydown({key:'2'});
 assert.ok(run("held===1&&attack&&skillPress&&keys.has(' ')&&pendingSkill?.key==='leaf'"));
 status({stun:1});
 assert.ok(run("held===null&&!attack&&!skillPress&&!keys.has(' ')&&!pendingSkill"));
 assert.equal(attack['data-down'],'false');
 attack.onclick({detail:0});listeners.keydown(space);listeners.keydown({key:'1'});
 status();
 attack.onpointerup(touch(1));spell.onpointerup(touch(2));
 listeners.keydown({...space,repeat:true});
 await poll();
 assert.ok(run('!sent.at(-1).attack&&!sent.at(-1).skill'));
 listeners.keyup(space);listeners.keydown(space);
 spell.onpointerdown(touch(3));spell.onpointerup(touch(3));await poll();
 assert.ok(run("sent.at(-1).attack&&sent.at(-1).skill?.key==='spark'"));
});

test('suspension and disconnection remove stale attack and learned skill lock cues',async()=>{
 for(const event of ['hide','disconnect']){
   const {status,attack,buttons,blocked,hide,run}=await combatControls();
   run('snapshot.skills.known[1].wait=1.2');
   status({stun:2});blocked('stun');
   if(event==='hide')hide(true);
   else run('disconnected()');
   blocked();
   assert.equal(attack['aria-label'],'โจมตี กดค้างเพื่อโจมตีต่อเนื่อง');
   assert.deepEqual(buttons.slice(0,3).map(b=>b['data-slot']),['1','1.2','3']);
   for(const b of buttons)assert.doesNotMatch(b['aria-label'],/สตัน|ใบ้/);
 }
});

test('manual input wakes the online canvas before polling without moving the wire position',async()=>{
 const h=controls(),{stick}=h.nodes;
 await h.start();h.step(3);
 const x=h.run('snapshot.players[0].x'),seen=[];
 const render=h.run('player');
 h.run('globalThis').record=p=>seen.push(p.x);
 h.run('globalThis').paint=render;
 h.run('player=(p,now)=>{record(p);paint(p,now)}');
 stick.onpointerdown(touch(1));h.step(4);
 assert.ok(seen.at(-1)>x);
 assert.equal(h.run('snapshot.players[0].x'),x);
 assert.equal(h.stats.requests,1);
 h.run('refreshScene(snapshot,{base:0})');h.step(4);
 assert.ok(seen.at(-1)>x);
 await h.poll();
 assert.equal(h.run('sent.at(-1).x'),1);
 assert.equal(h.run('sent.at(-1).destination'),undefined);
 stick.onpointerup(touch(1));await h.poll();h.step(20);
 assert.equal(seen.at(-1),x);
 assert.equal(h.queue.size,0);
 h.listeners.keydown({key:'a',preventDefault(){}});
 h.step(4);
 assert.ok(seen.at(-1)<x);
 h.hide(true);
 assert.equal(h.run('poses.active()'),false);
 assert.equal(h.queue.size,0);
 h.hide(false);await new Promise(resolve=>setImmediate(resolve));h.step(4);
 assert.equal(seen.at(-1),x);
 assert.ok(h.run('!sent.at(-1).x&&!sent.at(-1).y'));
});

test('camera follows the drawn hero and a reconnect forgets temporary coordinates',async()=>{
 const h=controls();
 await h.start();h.nodes.meadow.onclick();await h.poll();
 h.run('snapshot.players[0].x=800;refreshScene(snapshot,{base:0})');h.step(5);
 assert.equal(h.run('camX'),320);
 h.nodes.stick.onpointerdown(touch(1));h.step(4);
 assert.ok(h.run('camX>320&&camX===Math.round(poses.actor(snapshot.players[0]).x-480)'));
 assert.equal(h.run('snapshot.players[0].x'),800);
 h.run('disconnected()');
 assert.equal(h.run('poses.active()'),false);
 assert.equal(h.queue.size,0);
});

test('two fingers hold walk and attack, releasing each independently with no synthetic repeat',async()=>{
 const h=controls();await h.start();
 const {stick,attack}=h.nodes;
 stick.onpointerdown(touch(1));attack.onpointerdown(touch(2));
 const arena={closest:selector=>selector==='#play .arena'?{}:null};
 const pinch={touches:[{target:arena},{target:arena}],cancelable:true,defaultPrevented:false,preventDefault(){this.defaultPrevented=true}};
 h.nodes.game.hidden=false;
 h.listeners.touchstart(pinch);h.listeners.touchmove(pinch);
 assert.equal(pinch.defaultPrevented,true);
 assert.ok(h.run('pointer===1&&held===2&&attack&&stick.x===1'));
 await h.poll();await h.poll();
 assert.ok(h.run('sent.slice(-2).every(c=>c.attack&&c.x===1)'));
 stick.onpointerup(touch(2));assert.equal(h.run('pointer'),1);
 stick.onpointerup(touch(1));await h.poll();
 assert.ok(h.run('!sent.at(-1).x&&sent.at(-1).attack'));
 attack.onpointerup(touch(2,0,0,'pointerup'));attack.onclick({detail:1});await h.poll();
 assert.ok(h.run('!sent.at(-1).attack'));
});
test('brief tap before sync sends one attack, cancellation and blur release both controls',async()=>{
 const h=controls();await h.start();const {stick,attack}=h.nodes;
 attack.onpointerdown(touch(2));attack.onpointerup(touch(2,0,0,'pointerup'));
 await h.poll();await h.poll();
 assert.ok(h.run('sent.at(-2).attack&&!sent.at(-1).attack'));
 for(const event of ['blur','orientationchange','pagehide']){
   stick.onpointerdown(touch(5));attack.onpointerdown(touch(6));h.listeners[event]();
   assert.ok(h.run('held===null&&pointer===null&&!attack&&!stick.x'));
 }
 h.listeners.pageshow();await new Promise(resolve=>setImmediate(resolve));
 stick.onpointerdown(touch(7));attack.onpointerdown(touch(8));
 attack.onpointercancel(touch(8));stick.onlostpointercapture(touch(7));
 await h.poll();assert.ok(h.run('!sent.at(-1).attack&&!sent.at(-1).x'));
 stick.onpointerdown(touch(7));attack.onpointerdown(touch(8));h.hide(true);
 assert.ok(h.run('held===null&&pointer===null&&!attack&&!stick.x'));
});
test('scaled ground tap, drag threshold, manual cancellation and map-aware target selection',async()=>{
 const h=controls();await h.start();h.step(3);
 const {map,stick}=h.nodes;
 map.onpointerdown(touch(1,310,220));map.onpointerup(touch(1,310,220));
 await h.poll();assert.ok(h.run("go.x===600&&go.y===388&&snapshot.walking===go.id"));
 stick.onpointerdown(touch(2));assert.equal(h.run('go'),null);stick.onpointerup(touch(2));
 map.onpointerdown(touch(3,40,40));map.onpointermove(touch(3,100,50));map.onpointerup(touch(3,40,40));
 assert.equal(h.run('go'),null);
 h.nodes.meadow.onclick();await h.poll();h.step(3);
 map.onclick({clientX:165,clientY:137.5});assert.equal(h.run('aim'),1);assert.equal(h.run('go'),null);
 await h.poll();map.onclick({clientX:260,clientY:220});await h.poll();
 assert.equal(h.run('snapshot.target'),1);assert.equal(h.run('go.x'),500);
 h.listeners.keydown({key:'d',preventDefault(){}});assert.equal(h.run('go'),null);
});
test('skill pointer remains independent of joystick and held normal attack',async()=>{
 const h=controls();await h.start();
 h.run("snapshot.skills.bar[0]='spark'");
 const b=h.nodes.hotbar.children[0];
 b.getBoundingClientRect=()=>({left:0,top:0,right:100,bottom:100});
 h.nodes.stick.onpointerdown(touch(1));h.nodes.attack.onpointerdown(touch(2));
 b.onpointerdown(touch(3));b.onpointerup(touch(3));await h.poll();
 assert.ok(h.run("sent.at(-1).skill.key==='spark'&&sent.at(-1).x===1&&sent.at(-1).attack"));
 await h.poll();assert.ok(h.run("!sent.at(-1).skill&&sent.at(-1).x===1&&sent.at(-1).attack"));
});

test('the game canvas shows a released arrow and goes idle after impact',async()=>{
 const h=screen();
 await h.start();h.step(1);
 h.run(`
   const release={...snapshot.players[0],weapon:'bow',attacking:true,shot:[71,0,425,310,147,1,0]};
   const tips=[];
   g.rotate=g.closePath=()=>{};
   g.translate=(x,y)=>{if(x>425&&x<=570)tips.push([x,y])};
   snapshot.players=[release];refreshScene(snapshot,{base:0});
 `);
 h.step(12);
 assert.ok(h.run('tips.length>=3 && tips.every(([x,y])=>Number.isFinite(x+y))'));
 const before=h.run('tips.length');
 h.run(`snapshot.players=[{...release,attacking:false,shot:undefined}];refreshScene(snapshot,{base:0})`);
 h.step(20);
 assert.equal(h.run('tips.length'),before);
 assert.equal(h.queue.size,0);
});

test('weapon effect preference updates without changing FPS or starting another sync',async()=>{
 const h=screen('45');await h.start();h.step(3);
 assert.equal(h.nodes.effectsMode.value,'auto');
 const requests=h.stats.requests;
 for(const value of ['light','off','auto','full']){
  h.nodes.effectsMode.value=value;h.nodes.effectsMode.onchange();h.step(4);
  assert.equal(h.run('effectsMode'),value);assert.equal(h.saved(),value);
  assert.equal(h.run('fps'),45);assert.equal(h.stats.requests,requests);assert.equal(h.queue.size,0);
 }
 assert.equal(screen('light').nodes.effectsMode.value,'light');
 const disabled=screen(false);
 disabled.nodes.effectsMode.value='off';disabled.nodes.effectsMode.onchange();
 assert.equal(disabled.run('effectsMode'),'off');
});

test('confirmed fall animates after herd removal and goes idle without a targeting ghost',async()=>{
 const h=screen('60');await h.start();h.step(5);
 h.run(`
  snapshot={...snapshot,monster:{...snapshot.monster,hp:0},reactions:[[1,0,4,570,330,0,1,1,160]]};
  refreshScene(snapshot,{base:0});
 `);
 const before=h.stats.monsters;
 h.step(45);
 assert.ok(h.run('creatures.active()&&!actors.includes(snapshot.monster)'));
 assert.equal(h.run('creatures.compose(actors).filter(x=>x.fall).length'),1);
 assert.equal(h.stats.monsters,before);
 h.step(23);assert.equal(h.queue.size,0);assert.ok(!h.run('creatures.active()'));
 h.run('refreshScene(snapshot,{base:0})');h.step(3);
 assert.equal(h.queue.size,0);
 h.run(`snapshot={...snapshot,monster:{...snapshot.monster,hp:60},reactions:[]};
  refreshScene(snapshot,{base:0})`);
 h.step(2);
 assert.equal(h.stats.monsters,before+1);assert.equal(h.queue.size,0);
});

// Hold a real sync reply at the client edge and drive its walk timers only.
async function delayedWalk(){
 const h=controls();
 await h.start();
 h.run(`
   sent.length=0;
   fetch=(path,opts)=>{
     const cmd=JSON.parse(opts.body);
     if(path==='/api/walk')return real(path,opts);
     sent.push(cmd);
     const reply=real(path,opts);
     return new Promise(resolve=>globalThis.deliver=()=>resolve(reply));
   };
 `);
 h.fire=async delay=>{
   const task=[...h.timers].find(([,fn])=>Math.abs(fn.delay-delay)<1);
   assert.ok(task,'no timer at '+delay+' ms');
   h.timers.delete(task[0]);task[1]();
   await new Promise(resolve=>setImmediate(resolve));
 };
 return h;
}

test('slow sync samples current manual direction twice and sends one release without actions or parallel syncs',async()=>{
 const h=await delayedWalk();
 const {stick,attack}=h.nodes;
 stick.onpointerdown(touch(1));attack.onpointerdown(touch(2));
 const reply=h.poll();
 h.step(18);
 await h.fire(300);
 stick.onpointermove(touch(1,50,84,'pointermove'));
 h.step(12,100);
 await h.fire(120);
 stick.onpointerup(touch(1));h.listeners.blur();
 await new Promise(resolve=>setImmediate(resolve));
 assert.ok(h.run('sent.length===1 && sent[0].attack && sent[0].x===1'));
 assert.deepEqual(h.stats.walks,[
   {token:'test',seq:1,pulse:1,x:1,y:0},
   {token:'test',seq:1,pulse:2,x:0,y:1},
   {token:'test',seq:1,pulse:0}
 ]);
 h.step(18,100);
 h.run('deliver()');await reply;
 assert.equal(h.timers.size,1);
 assert.equal(h.run('walkRequests.size'),0);
 assert.equal(h.run('failures'),0);
});

test('slow tap confirms only its route, then pagehide cancels further timers even with a late response',async()=>{
 const h=await delayedWalk();
 h.nodes.map.onclick({clientX:310,clientY:220});
 const reply=h.poll(),id=h.run('go.id');
 h.step(18);
 await h.fire(300);
 h.hide(true);h.listeners.pagehide();
 h.run('deliver()');await reply;
 await new Promise(resolve=>setImmediate(resolve));
 assert.deepEqual(h.stats.walks,[
   {token:'test',seq:1,pulse:1,route:id},
   {token:'test',seq:1,pulse:0}
 ]);
 assert.equal(h.timers.size,0);
 assert.equal(h.run('go'),null);
 assert.equal(h.run('polling'),null);
});

test('a failed walk confirmation does not retry an attack or disrupt the delta stream',async()=>{
 const h=await delayedWalk();
 h.run(`
   const delayed=fetch;
   fetch=(path,opts)=>path==='/api/walk'?Promise.reject(Error('lost')):delayed(path,opts);
 `);
 h.listeners.keydown({key:'d',preventDefault(){}});
 const reply=h.poll();
 h.step(18);await h.fire(300);
 h.step(18);h.run('deliver()');await reply;
 assert.equal(h.run('stream.ack'),2);
 assert.ok(h.run('!failures && !retry && !walkRequests.size && sent.length===1'));
 assert.equal(h.timers.size,1);
 h.listeners.keyup({key:'d'});
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(h.run('walkRequests.size'),0);
 assert.equal(h.timers.size,1);
});

test('one combat wake shares the poll timer, respects cooldown, and never overlaps a slow reply',async()=>{
 const h=controls(),strike=h.nodes.attack;
 const delay=()=>{
   assert.equal(h.timers.size,1);
   return [...h.timers.values()][0].delay;
 };
 const first=h.start();h.step(8,100);await first;
 assert.equal(delay(),80);
 strike.onpointerdown(touch(1));strike.onpointerup(touch(1,0,0,'pointerup'));
 assert.equal(delay(),20); // 80 ms response + 20 ms until the earliest send
 h.step(2,100);
 const swing=h.poll();h.step(8,100);await swing;
 assert.ok(h.run('sent[1].attack&&sent[1].targetLife===1'));
 assert.equal(delay(),80);
 h.step(8,100);
 const reply=h.poll();h.step(36,100);
 strike.onclick({detail:0});
 assert.equal(h.stats.requests,3);
 h.step(2,100);await reply;
 assert.equal(delay(),60); // at 640; the weapon is ready at 700
 h.step(6,100);
 const second=h.poll();h.step(8,100);await second;
 assert.equal(h.run('sent.filter(x=>x.attack).length'),2);
 strike.onclick({detail:0});
 assert.equal(delay(),80);
});

test('a quick space tap while waiting for a reply runs once and blur cancels buffered input',async()=>{
 const h=controls(),space={key:' ',preventDefault(){}};
 await h.start();h.step(8,100);
 const waiting=h.poll();h.step(3,100);
 h.listeners.keydown(space);h.listeners.keyup(space);
 h.step(11,100);await waiting;
 assert.equal(h.timers.size,1);
 assert.equal([...h.timers.values()][0].delay,0);
 await h.poll();await h.poll();
 assert.equal(h.run('sent.filter(x=>x.attack).length'),1);
 h.listeners.keydown(space);h.listeners.blur();await h.poll();
 assert.ok(h.run('!sent.at(-1).attack'));
});

async function lockedMeadow(){
 const h=controls();await h.start();h.nodes.meadow.onclick();await h.poll();
 h.nodes.map.onclick({clientX:165,clientY:137.5});await h.poll();
 assert.ok(h.run('sent.at(-1).target===1&&sent.at(-1).targetLife===1&&snapshot.target===1'));
 // The second spawn is farther from slime 1. Use the third for a melee kill.
 h.world.join('Far',null,'meadow');
 const info=fresh();info.stats.STR=90;
 const peer=h.world.join('Peer',{id:'peer',info},'meadow');
 h.kill=()=>h.world.input(peer.token,{seq:1,target:1,attack:true});
 return h;
}

test('death stops held and queued attacks, preserves walking and requires a fresh press for nearest',async()=>{
 const h=await lockedMeadow(),space={key:' ',preventDefault(){}};
 h.listeners.keydown({...space,key:'d'});h.listeners.keydown(space);
 h.nodes.attack.onpointerdown(touch(2));
 h.kill();await h.poll();
 assert.ok(h.run('sent.at(-1).expectTarget===1&&sent.at(-1).targetLife===1&&sent.at(-1).attack'));
 assert.match(h.nodes.focusName.textContent,/เป้าเดิม/);
 assert.equal(h.nodes.attack['data-down'],'false');
 h.listeners.keydown({...space,repeat:true});await h.poll();
 assert.ok(h.run('!sent.at(-1).attack&&sent.at(-1).x===1'));
 h.listeners.keyup(space);h.nodes.attack.onclick({detail:0});await h.poll();
 assert.ok(h.run('sent.at(-1).attack&&!("expectTarget" in sent.at(-1))'));
});

test('a stale reply cancels an offensive spell but keeps healing and a fresh selection',async()=>{
 for(const key of ['spark','leaf','newAim','finger']){
   const h=await lockedMeadow();
   h.run("snapshot.skills={bar:['spark'],known:[{key:'spark',category:'เวท'},{key:'leaf',category:'รักษา'}]}");
   h.kill();
   const reply=h.poll();
   if(key==='newAim'){
     h.run('chooseAim(2)');h.nodes.attack.onclick({detail:0});
   }else if(key==='finger'){
     h.nodes.hotbar.children[0].onpointerdown(touch(4));
   }else h.run("sendSkill({type:'cast',key:'"+key+"',slot:0})");
   await reply;await h.poll();
   assert.equal(h.run('snapshot.herd.some(row=>row[0]===1)'),false);
   if(key==='newAim')assert.ok(h.run('sent.at(-1).target===2&&sent.at(-1).attack&&snapshot.target===2'));
   else if(key==='leaf')assert.equal(h.run('sent.at(-1).skill.key'),'leaf');
   else assert.ok(h.run('!sent.at(-1).skill&&skillPress===null'));
 }
});

test('a tap on an old life while a respawn frame is in flight cannot select the new life',async()=>{
 const h=await lockedMeadow();
 h.kill();h.world.tick(Date.now()+5100);
 const reply=h.poll();
 h.run('chooseAim(1)');h.nodes.attack.onclick({detail:0});
 await reply;await h.poll();
 assert.ok(h.run('snapshot.lives[1]===2&&snapshot.target===null&&!sent.at(-1).attack'));
 h.run('chooseAim(1)');h.nodes.attack.onclick({detail:0});await h.poll();
 assert.ok(h.run('sent.at(-1).targetLife===2&&snapshot.target===1'));
});

test('a one-shot training tap cannot cross a respawn reply, but a new tap still works',async()=>{
 const h=controls();await h.start();
 const info=fresh();info.stats.STR=90;
 const peer=h.world.join('Peer',{id:'peer',info}),now=Date.now();
 h.world.input(peer.token,{seq:1,x:1},now);
 for(let i=1;i<=20;i++){
   if(i===10)h.world.input(peer.token,{seq:2,x:1},now+450);
   h.world.tick(now+i*50);
 }
 h.world.input(peer.token,{seq:3,attack:true},now+1000);
 assert.equal(h.world.state(peer.token,now+1000).monster.hp,0);
 h.world.tick(now+6100);
 const reply=h.poll();h.nodes.attack.onclick({detail:0});await reply;
 assert.equal(h.run('snapshot.monster.life'),2);
 await h.poll();assert.ok(h.run('!sent.at(-1).attack'));
 h.nodes.attack.onclick({detail:0});await h.poll();
 assert.ok(h.run('sent.at(-1).attack&&sent.at(-1).targetLife===2'));
});

test('a scaled tap can lock the drawn wolf even when the latest position is outside tap range',async()=>{
 const h=controls();await h.start();h.nodes.meadow.onclick();await h.poll();
 h.run(`
   const moveWolf=x=>{snapshot={...snapshot,herd:[[7,2,x,260,110,true]]}};
   moveWolf(300);refreshScene(snapshot,{base:0});
 `);
 h.step(30,60);
 h.run('moveWolf(350);refreshScene(snapshot,{base:1,set:{herd:snapshot.herd}})');
 h.nodes.map.onclick({clientX:160,clientY:146});
 assert.equal(h.run('aim'),7);
 assert.equal(h.run('snapshot.herd[0][2]'),350);
 h.step(24);assert.equal(h.queue.size,0);
 h.run('suspend()');assert.equal(h.run('creatures.point(7)'),undefined);
});

test('a counter shows HP immediately but the hurt label waits for the matching contact',async()=>{
 const h=screen('60');await h.start();h.nodes.meadow.onclick();await h.poll();
 h.run("const labels=[];g.fillText=t=>labels.push(t)");
 h.nodes.attack.onclick();await h.poll();
 assert.equal(h.run('snapshot.progress.hp'),96);
 assert.match(h.nodes.health.textContent,/96/);
 h.step(5,60);
 assert.ok(h.run("!labels.includes('−10')&&!labels.includes('−4')"));
 h.step(7,60);
 assert.ok(h.run("labels.includes('−10')&&!labels.includes('−4')"));
 assert.ok(h.run("!creatures.guardFor(snapshot.players[0],effectsMode)"));
 h.step(3,60);
 assert.ok(h.run("creatures.guardFor(snapshot.players[0],effectsMode)?.wince"));
 assert.ok(h.run("labels.includes('−4')"));
 h.step(55,60);assert.equal(h.queue.size,0);
});

test('an actual wolf attack wakes a resting scene, shows confirmed damage on contact and goes idle',async()=>{
 const h=screen('60');await h.start();h.nodes.meadow.onclick();await h.poll();
 h.nodes.team.children[0].children[0].onclick();await h.poll();h.step(3);
 h.world.tick(Date.now()+30);
 await h.poll();
 assert.equal(h.run('snapshot.buddyStrikes[0][0]===snapshot.self'),true);
 assert.equal(h.run('snapshot.reactions[0][8]'),100);
 assert.ok(h.run('snapshot.herd[0][4]<60'));
 h.run("const labels=[];g.fillText=t=>labels.push(t)");
 h.step(5,60);
 assert.ok(h.run("buddies.active()&&floating.some(f=>f.kind==='pet'&&f.start>performance.now())"));
 assert.ok(h.run("!labels.some(t=>t==='−'+snapshot.fx[0][4])"));
 h.step(4,60);
 assert.ok(h.run("labels.includes('−'+snapshot.fx[0][4])"));
 h.step(60,60);
 assert.equal(h.queue.size,0);assert.ok(!h.run('buddies.active()'));
});

test('weapon numbers, critical rays and sparks use the first rendered contact even after a slow frame',async()=>{
 const h=screen('60');await h.start();
 h.run(`
   const labels=[],sparks=[],rays=[];
   g.fillText=t=>labels.push(t);
   const effectImpact=heroes.impact;
   heroes.impact=(g,...args)=>{sparks.push(args);effectImpact(g,...args)};
   const oldLine=line;
   line=(...args)=>{rays.push(args);oldLine(...args)};
   const incoming=(id,code,kind)=>receiveEffects({...snapshot,fx:[[id,0,570,330,18,kind,0,code]]});
 `);
 let id=0;
 for(const [index,delay] of [96,96,96,80,88,160,120,0].entries()){
  const kind=index%2?'crit':'hit',code=index*8+3;
  const event='incoming('+(++id)+','+code+',"'+kind+'")';
  const action=h.run('labels.length=sparks.length=rays.length=0;floating=[];'+event);
  assert.equal(action,delay?kind:undefined);
  assert.equal(h.run(event),undefined);
  assert.equal(h.run('floating.length'),1);
  h.run('drawEffects(400)');
  if(delay){
   h.run('drawEffects('+(399+delay)+')');
   assert.equal(h.run('labels.length+sparks.length+rays.length'),0);
   h.run('drawEffects('+(400+delay)+')');
  }
  assert.equal(h.run('labels[0]'),kind==='crit'?'คริติคอล! 18':'−18');
  assert.equal(h.run('rays.length'),kind==='crit'?8:0);
  assert.equal(h.run('sparks[0][3]'),delay);
  h.run('drawEffects('+(1160+delay)+')');
  assert.equal(h.run('floating.length'),0);
 }
 assert.equal(h.run("incoming(9,undefined,'hit');drawEffects(2000);labels.at(-1)"),'−18');
 assert.equal(h.run("renderEffects=effectsMode='off';incoming(10,40,'hit');drawEffects(3000);floating[0].start"),3160);
 h.run('suspend()');
 assert.equal(h.run('floating.length'),0);
});

test('a new confirmed spell re-arms a continuous local attack once, even with no player delta',async()=>{
 const h=screen();await h.start();
 h.run(`
  snapshot={...snapshot,players:snapshot.players.map(p=>({...p,attacking:true,weapon:'sword'}))};
  refreshScene(snapshot,{base:0});heroes.frame(0);
  const spell={...snapshot,fx:[[1,20,570,330,18,'skill',155],[2,20,600,300,18,'skill',0]]};
  const next=()=>refreshScene(spell,{base:1,set:{fx:spell.fx}},0,receiveEffects(spell));
  next();heroes.frame(240);
 `);
 assert.equal(h.run('floating.length'),2);
 assert.ok(h.run('heroes.active(335)'));
 h.run('next();heroes.frame(300)');
 assert.equal(h.run('floating.length'),2);
 assert.ok(!h.run('heroes.active(336)'));
});

test('concurrent blows have separate labels anchored on the original side while the camera scrolls',async()=>{
 const h=screen('60');await h.start();
 h.run(`
   const numbers=[],victim={x:255,y:200};
   g.fillText=(label,x,y)=>numbers.push({label,x,y});
   floating=['horseBlock','absorb','hurt','hurt','hurt'].map((kind,i)=>({
     kind,id:i+1,amount:i+1,incoming:4,start:100,x:255,y:200
   }));
   drawEffects(100,victim);
 `);
 assert.equal(h.run('numbers.length'),5);
 assert.ok(h.run('numbers.every((a,i)=>numbers.slice(i+1).every(b=>Math.abs(a.y-b.y)>=23))'));
 h.run('camX=65;victim.x=400;drawEffects(120,victim)');
 assert.ok(h.run('numbers.slice(0,5).every((a,i)=>Math.max(a.x,camX+(i===0?105:65))===numbers[i+5].x&&a.x<255)'));
 h.run('numbers.length=0;camY=157;drawEffects(180,victim)');
 assert.ok(h.run('numbers.every((a,i)=>a.y>=179&&numbers.slice(i+1).every(b=>Math.abs(a.y-b.y)>=23))'));
});

test('a stationary spectator sees one ground circle and no private numbers, then rests',async()=>{
 const h=screen('60');await h.start();h.nodes.meadow.onclick();await h.poll();h.step(40,60);
 h.run(`
   const rings=[],seenDamage=[],ellipseBefore=g.ellipse;
   g.ellipse=(x,y,w,h,...a)=>{if(w===155&&h===155)rings.push(w);ellipseBefore(x,y,w,h,...a)};
   g.fillText=t=>{if(String(t).startsWith('−'))seenDamage.push(t)};
   const caster={...snapshot.players[0],id:'guest',x:300,y:260,name:'Guest'};
   snapshot={...snapshot,players:[...snapshot.players,caster],fx:[]};
   refreshScene(snapshot,{base:0});
 `);
 h.step(30,60);assert.equal(h.queue.size,0);
 h.run(`
   snapshot={...snapshot,spellCasts:[[3,'guest',5,300,260,310,235,155]]};
   const publishSpell=()=>refreshScene(snapshot,{base:1,set:{},once:{spellCasts:snapshot.spellCasts}});
   publishSpell();
 `);
 h.step(1,60);
 assert.equal(h.run('rings.length'),2); // dark outline plus inner rim
 assert.equal(h.run('seenDamage.length'),0);
 h.step(40,60);assert.equal(h.queue.size,0);
 h.run('rings.length=0;publishSpell()');h.step(2,60);
 assert.equal(h.run('rings.length'),0);
 assert.equal(h.queue.size,0);
});

test('a moving support target keeps the right numbers even with effects off or a missed baseline',async()=>{
 const h=screen('60');await h.start();h.nodes.meadow.onclick();await h.poll();
 h.run(`
  const grants=[];
  g.fillText=(label,x,y)=>{if(String(label).startsWith('+'))grants.push({label,x,y})};
  const target={...snapshot.players[0],id:'ally',name:'Ally',x:420,y:290};
  const hpRow=[31,1000,420,290,7,'heal',0,2,'ally'];
  const mpRow=[32,1000,420,290,8,'mana',0,4,'ally'];
  const publishSupport=(x,visible=true)=>{
   snapshot={...snapshot,players:[snapshot.players[0],...(visible?[{...target,x}]:[])],fx:[hpRow,mpRow]};
   refreshScene(snapshot,{base:0,set:{}},0,receiveEffects(snapshot));
  };
  renderEffects=effectsMode='off';
  publishSupport(420);draw(120);
 `);
 assert.equal(h.run("grants.map(g=>g.label).join('/')"),'+7 HP/+8 MP');
 assert.ok(h.run('grants.every(g=>g.x===420)&&Math.abs(grants[0].y-grants[1].y)>=23'));
 h.run("grants.length=0;renderEffects=effectsMode='auto';publishSupport(475);draw(185)");
 assert.ok(h.run('grants.length===2&&grants.every(g=>g.x===475)&&floating.every(f=>f.start===120)'));
 h.run('grants.length=0;publishSupport(475,false);draw(200);publishSupport(500);draw(250)');
 assert.equal(h.run('grants.length'),0);
 h.run('suspend();publishSupport(500);draw(300)');
 assert.equal(h.run('floating.length'),0);
});

test('an idle field redraws for party countdown deltas alone, then drops a cleared or off-map counter',async()=>{
 const h=screen('60');await h.start();
 h.run(`
   const clocks=[],ally={...snapshot.players[0],id:'ally',name:'Ally',x:260,y:300};
   g.fillText=t=>{if(typeof t==='string'&&/^\\d+$/.test(t))clocks.push(t)};
   // No social update, movement or combat FX to wake the renderer.
   snapshot={...snapshot,social:undefined,players:[...snapshot.players,ally],partyVitals:[]};
   refreshScene(snapshot,{base:0,set:{}});
   const partyClock=(seconds,map='field')=>{
     const row={id:ally.id,map,hp:80,maxHP:100,level:1};
     if(seconds)row.ailments={root:seconds};
     const partyVitals=[row];
     clocks.length=0;
     snapshot={...snapshot,partyVitals};
     refreshScene(snapshot,{base:1,set:{partyVitals}});
   };
 `);
 h.step(45);assert.equal(h.queue.size,0);
 const update=(args,expected)=>{
   const before=h.stats.draw;
   h.run('partyClock('+args+')');h.step(1);
   assert.ok(h.stats.draw>before);
   assert.equal(h.run('clocks.join()'),expected);
   h.step(45);assert.equal(h.queue.size,0);
 };
 update('4','4');update('3','3');update('0','');
 update('2','2');update("2,'meadow'",'');
});

test('the owner countdown follows progress alone with combat effects off and no continuous redraw',async()=>{
 const h=screen('60');await h.start();h.step(45);
 h.run(`
   renderEffects=effectsMode='off';
   const digits=[];
   g.fillText=t=>{if(typeof t==='string'&&/^\\d+$/.test(t))digits.push(t)};
   const ownClock=seconds=>{
     digits.length=0;
     const progress={...snapshot.progress};
     if(seconds)progress.ailments={poison:seconds};
     else delete progress.ailments;
     snapshot={...snapshot,social:undefined,progress};
     refreshScene(snapshot,{base:1,set:{progress}});
   };
 `);
 for(const seconds of [3,2,0]){
   const before=h.stats.draw;
   h.run('ownClock('+seconds+')');h.step(1);
   assert.ok(h.stats.draw>before);
   assert.equal(h.run('digits.join()'),seconds?String(seconds):'');
   h.step(45);assert.equal(h.queue.size,0);
 }
});

test('poison damage rises clear of all five timers and a confirmed cleanse clears them together',async()=>{
 const h=screen('60');await h.start();
 h.run(`
   const poisonY=[],strip=[],notice=[];
   g.fillText=(t,x,y)=>{
    if(t==='−3')poisonY.push(y);
    if(/^\\d+$/.test(t))strip.push(y);
    if(t==='ล้าง 5 สถานะ')notice.push(y);
   };
   const applyStatus=(ailments,fx)=>{
    const progress={...snapshot.progress,ailments};
    snapshot={...snapshot,progress,fx};
    refreshScene(snapshot,{base:1,set:{progress,fx}},0,receiveEffects(snapshot));
   };
   const {x:px,y:py}=snapshot.players[0];
   applyStatus({poison:4,slow:3,root:3,silence:3,stun:2},[[90,2000,px,py,3,'hurt',0]]);
   for(let t=0;t<760;t+=40)draw(t);
 `);
 assert.equal(h.run('strip.length'),95);
 assert.equal(h.run('poisonY.length'),19);
 assert.ok(h.run('poisonY.every((y,i)=>y<strip[0]-20&&(!i||y<=poisonY[i-1]))'));
 h.run(`
   strip.length=0;
   applyStatus(undefined,[[91,2800,px,py,5,'cleanse',0,10]]);
   draw(800);
 `);
 assert.equal(h.run('strip.length'),0);
 assert.equal(h.run('notice.length'),1);
});

test('a shield amount delta wakes a still player even with the same timer, and depletion creates no damage',async()=>{
 const h=screen('60');await h.start();h.step(45);
 h.run(`
   renderEffects=effectsMode='off';
   const values=[],damage=[],hpBefore=snapshot.progress.hp;
   g.fillText=t=>{
     if(typeof t==='string'&&/^\\d+$/.test(t))values.push(Number(t));
     if(String(t).startsWith('−'))damage.push(t);
   };
   const shieldUpdate=amount=>{
     values.length=0;
     const row={id:snapshot.self,map:'field',hp:hpBefore,maxHP:100};
     if(amount)row.shield=[amount,9];
     const partyVitals=[row];
     snapshot={...snapshot,social:undefined,partyVitals};
     refreshScene(snapshot,{base:1,set:{partyVitals}});
   };
 `);
 for(const amount of [18,11,4,0]){
   const before=h.stats.draw;
   h.run('shieldUpdate('+amount+')');h.step(1);
   assert.ok(h.stats.draw>before);
   assert.deepEqual(Array.from(h.run('values')).sort((a,b)=>a-b),amount?[9,amount].sort((a,b)=>a-b):[]);
   h.step(50);assert.equal(h.queue.size,0);
   assert.ok(h.run('snapshot.progress.hp===hpBefore&&!damage.length&&!floating.length'));
 }
});

test('cleanse clears poison while all five friendly effects stay visible on their own server countdowns',async()=>{
 const h=screen('60');await h.start();h.step(45);
 h.run(`
   const counts=[],cleansed=[];
   g.fillText=t=>{
     if(typeof t==='string'&&/^\\d+$/.test(t))counts.push(Number(t));
     if(t==='ล้าง 1 สถานะ')cleansed.push(t);
   };
   const {x:cx,y:cy}=snapshot.players[0];
   const poison={poison:3};
   const afflictedProgress={...snapshot.progress,ailments:poison};
   const member={id:snapshot.self,map:'field',hp:100,maxHP:100,ailments:poison,
     shield:[18,11],rally:[5,14],ward:[4,12],renew:[5,8],spring:[2,7]};
   snapshot={...snapshot,social:undefined,progress:afflictedProgress,partyVitals:[member]};
   refreshScene(snapshot,{base:1,set:{progress:afflictedProgress,partyVitals:snapshot.partyVitals}});
 `);
 const numbers=()=>Array.from(h.run('counts')).sort((a,b)=>a-b);
 h.step(1);assert.deepEqual(numbers(),[3,7,8,11,12,14,18]);
 h.step(55);assert.equal(h.queue.size,0);
 h.run(`
   counts.length=0;
   const cleared={progress:{...afflictedProgress,ailments:undefined},partyVitals:[{...member,ailments:undefined}],
     fx:[[97,2000,cx,cy,1,'cleanse',0,10]]};
   snapshot={...snapshot,...cleared};
   refreshScene(snapshot,{base:1,set:cleared},0,receiveEffects(snapshot));
 `);
 h.step(1);assert.deepEqual(numbers(),[7,8,11,12,14,18]);
 assert.equal(h.run('cleansed.length'),1);
 h.step(60);assert.equal(h.queue.size,0);
 h.run(`
   counts.length=0;
   const later=[{...member,ailments:undefined,shield:[18,10],rally:[5,13],ward:[4,11],renew:[5,7],spring:[2,6]}];
   snapshot={...snapshot,partyVitals:later,fx:[]};
   refreshScene(snapshot,{base:1,set:{partyVitals:later,fx:[]}});
 `);
 h.step(1);assert.deepEqual(numbers(),[6,7,10,11,13,18]);
 h.step(50);assert.equal(h.queue.size,0);
});

test('the gold Mend marker redraws once on entry, transfer and exit without polling the canvas',async()=>{
 const h=screen('60');await h.start();
 const update=h.run(`(()=>{
   const owner=snapshot.players[0],peer={...owner,id:'peer',x:230,y:300,name:'Peer'};
   const other={...owner,id:'other',x:550,y:380,name:'Other'};
   let draws=0;
   const paint=g.fill;
   g.fill=()=>{if(g.fillStyle==='#ffcf45')draws++;paint()};
   snapshot={...snapshot,social:undefined,players:[owner,peer,other]};
   refreshScene(snapshot,{base:0,set:{}});
   return (id,visible=true)=>{
     draws=0;nextMend=id?{id}:null;
     syncMendMarker(visible?snapshot:{players:[owner]});
     return ()=>draws;
   };
 })()`);
 h.step(80);
 function check(expected,redraw,...args){
   const before=h.stats.draw,crosses=update(...args);
   h.step(60);
   assert.equal(h.stats.draw-before,Number(redraw));
   assert.equal(crosses(),expected);assert.equal(h.queue.size,0);
 }
 check(0,false,null);check(1,true,'peer');check(0,false,'peer');
 check(1,true,'other');check(0,true,'other',false);check(1,true,'other');
 check(0,true,null);check(0,false,null);
});

test('a critical heart wakes the still canvas only on entry and exit, independent of a skill press',async()=>{
 const h=screen('60');await h.start();
 const update=h.run(`(()=>{
   const owner=snapshot.players[0],peer={...owner,id:'peer',x:230,y:300,name:'Peer'};
   let draws=0;
   const paint=g.fill;
   g.fill=()=>{if(g.fillStyle==='#f53256')draws++;paint()};
   snapshot={...snapshot,social:undefined,players:[owner,peer]};
   refreshScene(snapshot,{base:0,set:{}});
   return (hp,map='field',visible=true)=>{
     draws=0;
     const partyVitals=map?[{id:peer.id,map,hp,maxHP:100},{id:owner.id,map,hp:4,maxHP:100}]:null;
     const packet={base:1,set:{partyVitals}};
     if(!visible)packet.hide=[1];
     else if(snapshot.players.length===1)packet.meta=[[1,1,null,'none',0]];
     snapshot={...snapshot,partyVitals,players:visible?[owner,peer]:[owner]};
     refreshScene(snapshot,packet);
     return ()=>draws;
   };
 })()`);
 h.step(60);
 const check=(expected,redraw,...args)=>{
   const before=h.stats.draw,hearts=update(...args);
   h.step(60);
   assert.equal(h.stats.draw-before,Number(redraw));assert.equal(hearts(),expected);
   assert.equal(h.queue.size,0);
 };
 check(0,false,15);check(1,true,14);check(0,false,1);check(0,true,15);
 check(1,true,8);check(0,true,0);check(1,true,2);
 check(0,true,2,'field',false);check(1,true,2);check(0,true,2,'meadow');
 check(1,true,10);check(0,true,10,null);
});

test('a stationary teammate loses buff counters when hidden, off-map or no longer in the party',async()=>{
 const h=screen('60');await h.start();
 h.run(`
   const peer={...snapshot.players[0],name:'Peer',id:'peer',x:230,y:300},owner=snapshot.players[0];
   const timersShown=[];
   g.fillText=t=>{if(typeof t==='string'&&/^\\d+$/.test(t))timersShown.push(t)};
   snapshot={...snapshot,social:undefined,players:[owner,peer]};
   refreshScene(snapshot,{base:0,set:{}});
   const showPeer=(map,visible)=>{
     timersShown.length=0;
     const partyVitals=map?[{id:peer.id,map,hp:100,maxHP:100,ward:[4,13]}]:null;
     const packet={base:1,set:{partyVitals}};
     if(!visible)packet.hide=[1];
     else if(snapshot.players.length===1)packet.meta=[[1,1,null,'none',0]];
     snapshot={...snapshot,partyVitals,players:visible?[owner,peer]:[owner]};
     refreshScene(snapshot,packet);
   };
 `);
 h.step(45);assert.equal(h.queue.size,0);
 for(const [map,visible,expect] of [['field',true,'13'],['field',false,''],['field',true,'13'],
   ['meadow',true,''],['field',true,'13'],[null,true,'']]){
   const before=h.stats.draw;
   h.run('showPeer('+JSON.stringify(map)+','+visible+')');h.step(1);
   assert.ok(h.stats.draw>before);
   assert.equal(h.run('timersShown.join()'),expect);
   h.step(50);assert.equal(h.queue.size,0);
 }
});

test('a warning-only update wakes a still screen, updates personal guidance and clears after the wave',async()=>{
 const h=screen('60');await h.start();h.step(50);
 const ui=h.nodes;
 h.run(`
   renderEffects=effectsMode='off';
   const ring={id:1,x:425,y:310,radius:76,duration:1400,left:1400,inside:true};
   const waves=[];
   const ellipseFn=g.ellipse;
   g.ellipse=(x,y,a,b,...rest)=>{
     if(x===0&&y===0&&a===76&&b===76)waves.push(a);
     ellipseFn(x,y,a,b,...rest);
   };
   snapshot={...snapshot,world:{map:'meadow',width:1920,height:1280,
    species:[null,null,null,{name:'ราชันกวางจันทรา',hp:600}]},
    social:undefined,bossState:[425,310,500,0],monster:null,herd:[[37,3,425,310,500,true]],lives:{}};
   const updateStomp=(set,base=1)=>{
     snapshot={...snapshot,...set};refreshScene(snapshot,{base,set});area(snapshot);
   };
   updateStomp({},0);
 `);
 h.step(5);assert.equal(h.queue.size,0);
 assert.match(ui.bossInfo.textContent,/500\/600/);
 h.run('updateStomp({bossWarning:ring})');
 assert.match(ui.bossInfo.textContent,/ออกจากวง.*1\.4/);
 assert.equal(ui.bossPanel['data-stomp'],'inside');
 h.step(31);
 assert.ok(h.run('waves.length')>20);
 assert.match(ui.bossInfo.textContent,/0\.9/);
 h.run('updateStomp({bossWarning:{...ring,left:800,inside:false}})');
 assert.match(ui.bossInfo.textContent,/นอกวง/);
 assert.equal(ui.bossPanel['data-stomp'],'outside');
 h.step(54);assert.equal(h.queue.size,0);
 const before=h.stats.draw;
 h.run('updateStomp({bossWarning:null,bossImpact:{id:1,x:425,y:310,radius:76,age:40}})');
 h.step(23);
 assert.ok(h.stats.draw>before);
 assert.equal(h.queue.size,0);
 assert.equal(ui.bossPanel['data-stomp'],'');
 assert.match(ui.bossInfo.textContent,/500\/600/);
});

test('a stagger-only frame shows a shrinking counter window and retires on time even without a clear packet',async()=>{
 const h=screen('60');await h.start();h.step(50);
 const ui=h.nodes;
 ui.bossPanel.style.setProperty=(k,v)=>ui.bossPanel.style[k]=v;
 h.run(`
   renderEffects=effectsMode='off';
   let stars=0;
   g.fill=()=>{if(g.fillStyle==='#ffe269')stars++};
   snapshot={...snapshot,world:{map:'meadow',width:1920,height:1280,
     species:[null,null,null,{name:'ราชันกวางจันทรา',hp:600}]},
     social:undefined,bossState:[425,310,500,0],monster:null,herd:[[37,3,425,310,500,true]],lives:{}};
   refreshScene(snapshot,{base:0,set:{}});area(snapshot);
 `);
 h.step(5);assert.equal(h.queue.size,0);
 h.run(`
   const set={bossStagger:{id:3,duration:2000,left:2000}};
   snapshot={...snapshot,...set};refreshScene(snapshot,{base:1,set});area(snapshot);
 `);
 assert.match(ui.bossInfo.textContent,/ชะงัก.*สวนกลับ.*2\.0/);
 assert.equal(ui.bossPanel['data-stomp'],'stagger');
 assert.equal(ui.bossPanel.style['--counter'],1);
 h.step(62);
 assert.ok(h.run('stars')>0);
 assert.equal(ui.bossPanel.style['--counter'],.5);
 assert.match(ui.bossInfo.textContent,/1\.0/);
 h.step(65);
 assert.match(ui.bossInfo.textContent,/500\/600/);
 assert.equal(ui.bossPanel['data-stomp'],'');
 assert.equal(h.queue.size,0);
});

test('a half-health stag changes cached tiles and HUD without a warning, then restores them on respawn',async()=>{
 const h=screen('60');await h.start();h.step(50);
 const panel=h.nodes.bossPanel;
 h.run(`
   renderEffects=effectsMode='off';
   const showPhase=(hp,life=1,warning=null)=>{
     const set={world:{map:'meadow',width:1920,height:1280,
       species:[null,null,null,{name:'ราชันกวางจันทรา',hp:600}]},
       social:undefined,bossState:[425,310,hp,hp?0:60],monster:null,
       herd:hp?[[37,3,425,310,hp,true]]:[],lives:{37:life},bossWarning:warning};
     snapshot={...snapshot,...set};refreshScene(snapshot,{base:1,set});area(snapshot);
   };
   const tileLog=[];
   const drawTile=g.drawImage;
   g.drawImage=(tile,...args)=>{
     if(tile.width===128&&tile.height===120)tileLog.push(tile);
     drawTile(tile,...args);
   };
   showPhase(301);
 `);
 h.step(6);assert.equal(h.queue.size,0);
 assert.equal(panel['data-phase'],'1');
 const normal=h.run('tileLog.at(-1)');assert.ok(normal);
 h.run('showPhase(300)');h.step(6);
 const crystal=h.run('tileLog.at(-1)');assert.ok(crystal);
 assert.notEqual(normal,crystal);
 assert.match(h.nodes.bossName.textContent,/เฟส 2/);
 assert.match(h.nodes.bossInfo.textContent,/300\/600/);
 assert.equal(panel['data-phase'],'2');
 assert.equal(h.queue.size,0);
 h.run('showPhase(288,1,{id:2,x:425,y:310,kind:"moon",inner:76,radius:168,left:1400,duration:1400,inside:true})');
 assert.match(h.nodes.bossInfo.textContent,/เข้ากลางหรือถอยไกล/);
 h.step(8);
 h.run('showPhase(0)');h.step(8);
 assert.doesNotMatch(h.nodes.bossName.textContent,/เฟส 2/);
 assert.match(h.nodes.bossInfo.textContent,/เกิดใหม่/);
 h.run('showPhase(600,2)');h.step(8);
 assert.equal(panel['data-phase'],'1');
 assert.equal(h.run('tileLog.at(-1)'),normal);
 assert.equal(h.queue.size,0);
});

test('a target-only delta redraws a stationary scene and keeps phase and HP on the HUD',async()=>{
 const h=screen('60');await h.start();h.step(50);
 h.run(`
   renderEffects=effectsMode='off';
   const patchFocus=set=>{
     snapshot={...snapshot,...set};refreshScene(snapshot,{base:1,set});area(snapshot);
   };
   patchFocus({world:{map:'meadow',width:1920,height:1280,
     species:[null,null,null,{name:'ราชันกวางจันทรา',hp:600}]},
     social:undefined,bossState:[425,310,300,0],monster:null,
     herd:[[37,3,425,310,300,true]],lives:{37:1}});
 `);
 h.step(8);assert.equal(h.queue.size,0);
 h.run('patchFocus({bossTarget:snapshot.self})');
 assert.equal(h.queue.size,1);
 assert.match(h.nodes.bossName.textContent,/เฟส 2 · เล็งคุณ/);
 assert.match(h.nodes.bossInfo.textContent,/300\/600/);
 assert.equal(h.nodes.bossPanel['data-focus'],'on');
 h.step(6);assert.equal(h.queue.size,0);
 h.run('patchFocus({bossTarget:null})');
 assert.equal(h.queue.size,1);
 assert.doesNotMatch(h.nodes.bossName.textContent,/เล็ง/);
 assert.match(h.nodes.bossName.textContent,/เฟส 2/);
 assert.equal(h.nodes.bossPanel['data-focus'],'');
 h.step(6);assert.equal(h.queue.size,0);
});

test('party markers use one layout snapshot until an observed panel changes size',async()=>{
 const h=screen();await h.start();
 const win=h.run('window'),map=h.nodes.map;
 let reads=0,resize,closed=false;
 map.getBoundingClientRect=()=>{reads++;return {left:0,top:0,width:960,height:640}};
 win.ResizeObserver=class{
   constructor(fn){resize=fn}
   observe(){}
   disconnect(){closed=true}
 };
 h.run(`nextMend={id:snapshot.players[0].id};syncMendMarker(snapshot)`);
 assert.equal(reads,1);
 h.run(`skillPress={team:true};for(let i=0;i<8;i++){syncMendMarker(snapshot);measureAreaLayout()}`);
 assert.equal(reads,1);
 h.nodes.supportReady.getBoundingClientRect=()=>({left:600,right:800,top:410,bottom:495,width:200,height:85});
 resize();
 assert.equal(reads,2);
 assert.ok(h.run('skillPress.layout.boxes.some(b=>b.left===600&&b.bottom===495)'));
 h.run('endSkillPress();clearSupport()');
 assert.ok(closed);assert.equal(h.run('markerLayout'),undefined);
});

test('a stable meadow label is rasterized once and the tile pool stays bounded',async()=>{
 const h=screen();await h.start();
 let renders=0,blits=0;
 const {document}=h.run('globalThis'),create=document.createElement;
 document.createElement=tag=>{
   const el=create(tag),ctx=el.getContext();
   ctx.measureText=()=>({width:80,actualBoundingBoxLeft:42,actualBoundingBoxRight:43});
   ctx.fillText=()=>renders++;
   return el;
 };
 const g=h.nodes.map.getContext();
 g.measureText=()=>{throw Error('unexpected world canvas measurement')};
 g.drawImage=tile=>{blits++;assert.equal(tile.width,94)};
 const draw=h.run(`snapshot={...snapshot,world:{map:'meadow'}};(name,color)=>text(name,122,80,color)`);
 for(let i=0;i<40;i++)assert.equal(draw('ราชันกวางจันทรา','#fff'),47);
 assert.equal(renders,1);assert.equal(blits,40);
 draw('ราชันกวางจันทรา','#ffe98d');
 assert.equal(renders,2);
 const initial=h.layers.length;
 for(let i=0;i<130;i++)draw('เพื่อน '+i,'#fff');
 assert.equal(h.run('nameTiles.size'),48);
 assert.equal(h.layers.length-initial,46);
});

test('a late refresh meets the 30 FPS deadline without scheduling an extra frame',async()=>{
 const h=screen('30');await h.start();h.step(6);
 const before=h.stats.draw;
 h.run('due=renderTime()+1000/60;invalidate()');
 h.step(1);
 assert.equal(h.stats.draw,before);
 assert.equal(h.queue.size,1);
 // The callback still carries the previous refresh timestamp after a busy frame.
 const [id,callback]=h.queue.entries().next().value;
 h.queue.delete(id);
 const deadline=h.run('due');
 callback(deadline-1000/60);
 assert.equal(h.stats.draw,before+1);
 assert.ok(Math.abs(h.run('due')-deadline-1000/30)<.001);
 assert.equal(h.queue.size,0);
});

test('a held Bloom reuses its artwork across positions, repaints on HP or scale and stops on release',()=>{
 const labels=[],moves=[];
 let measured=0,created=0;
 const ctx=new Proxy({
   measureText(t){measured++;return {width:t.length*10}},
   fillText(t){labels.push(t)}
 },{get:(o,k)=>o[k]??(()=>{})});
 const doc={createElement(){created++;return {getContext:()=>ctx}}};
 const g=new Proxy({
   canvas:{ownerDocument:doc},drawImage(tile,x,y){moves.push([x,y])},
   measureText(){assert.fail('measurement on the world canvas')},
   fillText(){assert.fail('text on the world canvas')}
 },{get:(o,k)=>o[k]??(()=>{})});
 const layout={scale:1,boxes:[]};
 const note={key:'bloom',x:480,y:300,r:200,left:0,top:0,width:960,height:640,
   label:'เพื่อน 1 คน',bloomSummary:'ยังวิกฤต 1 คน',edge:'#000',ink:'#fff',
   obstacles:[],avoid:[{id:'a',x:260,y:300}],
   gains:[{id:'a',hp:18,current:10,maxHP:200,warning:'14%'}]};
 paintAreaBadge(g,note,layout);
 assert.equal(created,2);
 assert.deepEqual(labels,['ยังวิกฤต 14%','+18 HP','เพื่อน 1 คน','ยังวิกฤต 1 คน']);
 const initial=measured;
 for(let i=0;i<60;i++){
   note.avoid[0].x++;
   paintAreaBadge(g,note,layout);
 }
 assert.equal(measured,initial);
 assert.equal(labels.length,4);
 assert.equal(moves.length,122);
 assert.equal(moves[120][0],moves[0][0]+60);
 note.gains=[{...note.gains[0],current:12,warning:undefined}];
 note.bloomSummary=undefined;
 paintAreaBadge(g,note,layout);
 assert.deepEqual(labels.slice(4),['+18 HP','เพื่อน 1 คน']);
 layout.scale=1.3;
 paintAreaBadge(g,note,layout);
 assert.equal(labels.length,8);
 assert.equal(created,2);
 // A new touch cannot reuse any data from the previous press.
 paintAreaBadge(g,note,{scale:1,boxes:[]});
 assert.equal(created,4);
 // A refused backing store must not hide the labels or retry every draw.
 doc.createElement=()=>{created++;return {getContext:()=>null}};
 g.fillText=ctx.fillText;g.measureText=ctx.measureText;
 const direct={scale:1,boxes:[]};
 for(let i=0;i<3;i++)paintAreaBadge(g,note,direct);
 assert.equal(created,6);
 assert.deepEqual(labels.slice(-6),Array(3).fill(['+18 HP','เพื่อน 1 คน']).flat());
});

test('release uses the button under the finger before removing the preview',async()=>{
 const h=await teamControls('bloom',54),b=h.spell;
 const seen=[];
 b.getBoundingClientRect=()=>{
   seen.push(h.run('areaGuide?.key'));
   return {left:0,top:0,right:100,bottom:100};
 };
 b.onpointerdown(touch(17));b.onpointerup(touch(17,150,50,'pointerup'));
 assert.ok(h.run('!areaGuide&&!pendingSkill'));
 b.onpointerdown(touch(18));b.onpointerup(touch(18,50,50,'pointerup'));
 assert.ok(h.run("!areaGuide&&pendingSkill.key==='bloom'"));
 assert.deepEqual(seen,['bloom','bloom']);
});

test('Bloom only queues the deliberate releases that survive the boss control effect',async()=>{
 const h=await teamControls('bloom',54),b=h.spell;
 for(let i=1;i<=30;i++){
   b.onpointerdown(touch(i));
   assert.equal(h.run('areaGuide?.key'),'bloom');
   if(i===13||i===24){
     h.status(i===13?{stun:1}:{silence:1});
     assert.ok(h.run('!areaGuide&&!skillPress'));
     h.status();
   }
   b.onpointerup(touch(i,50,50,'pointerup'));
   assert.equal(h.run('pendingSkill?.key'),i===13||i===24?undefined:'bloom');
   // Isolate the input queue from the real cooldown. HTTP and cooldowns
   // are covered separately by the browser combat test.
   h.run('pendingSkill=null');
 }
});

test('power saver only limits quiet meadow paints and restores the selected FPS on the first active refresh',async()=>{
 for(const [hz,rate] of [[60,30],[60,45],[120,60]]){
   const h=screen(String(rate)),setting=h.nodes.powerSave;
   assert.equal(setting.checked,false);
   await h.start();h.step(10,hz);
   h.nodes.meadow.onclick();await h.poll();h.step(10,hz);
   const calls=h.stats.requests,timer=[...h.timers.values()][0];
   // Invalidate on every display refresh to simulate continuous patrols
   // without adding any wall-clock network work to the measurement.
   const request=h.run('invalidate');
   const drive=n=>{
     const before=h.stats.draw;
     for(let i=0;i<n;i++){request();h.step(1,hz)}
     return h.stats.draw-before;
   };
   assert.equal(drive(hz),rate);
   setting.checked=true;setting.onchange();
   assert.equal(h.saved(),'1');
   assert.equal(drive(2*hz),30);
   assert.equal(h.run('paintRate'),15);
   assert.equal(drive(1),1);
   h.run("keys.add('d')");
   assert.equal(drive(1),1);
   assert.equal(h.run('paintRate'),rate);
   assert.equal(drive(hz),rate);
   h.run('keys.clear()');
   drive(hz/2);
   assert.equal(h.run('paintRate'),rate);
   drive(hz);
   assert.equal(drive(hz),15);
   setting.checked=false;setting.onchange();
   assert.equal(h.saved(),'0');
   assert.equal(drive(hz),rate);
   assert.equal(h.nodes.fps.value,String(rate));
   assert.equal(h.stats.requests,calls);
   assert.equal(h.timers.size,1);
   assert.equal([...h.timers.values()][0],timer);
 }
});

test('power saver wakes immediately for touch, incoming strikes, boss telegraphs and held skills',async()=>{
 const h=screen('1');
 assert.equal(h.nodes.powerSave.checked,true);
 await h.start();h.step(10);
 assert.equal(h.run('paintRate'),30); // Training field
 h.nodes.meadow.onclick();await h.poll();h.step(10);
 const change=h.run(`patch=>{
   snapshot={...snapshot,...patch};
   refreshScene(snapshot,{base:1,set:patch});
   invalidate();
 }`);
 const herd=h.run('snapshot.herd');
 const angry=herd.map(row=>[...row]);
 angry[0][5]=true;
 const warning={id:1,x:480,y:300,radius:76,duration:1400,left:1400,inside:true};
 for(const [start,stop] of [
   [()=>h.run('pointer=1'),()=>h.run('pointer=null')],
   [()=>h.run("skillPress={key:'bloom'}"),()=>h.run('skillPress=null')],
   [()=>change({herd:angry}),()=>change({herd})],
   [()=>change({bossWarning:warning}),()=>change({bossWarning:null})],
   [()=>change({strikes:[[1,herd[0][0],1,0,220]]}),()=>change({strikes:[]})]
 ]){
   h.run('invalidate()');h.step(1);
   assert.equal(h.run('paintRate'),15);
   const before=h.stats.draw;
   start();h.run('invalidate()');h.step(1);
   assert.equal(h.stats.draw,before+1);
   assert.equal(h.run('paintRate'),30);
   stop();h.step(120);
 }
 h.hide(true);
 assert.equal(h.queue.size+h.timers.size,0);
 h.hide(false);await new Promise(resolve=>setImmediate(resolve));h.step(10);
 assert.equal(h.run('paintRate'),15);
 assert.equal(h.timers.size,1);
 h.nodes.travel.onclick();await h.poll();h.step(10);
 assert.equal(h.run('paintRate'),30); // Town
 assert.equal(h.queue.size,0);
});

test('power saver remains opt-in and usable with unavailable or invalid storage',()=>{
 for(const saved of [false,'invalid','0',null]){
   const h=screen(saved),box=h.nodes.powerSave;
   assert.equal(box.checked,false);
   box.checked=true;box.onchange();
   assert.equal(h.run('powerSave'),true);
   assert.equal(h.nodes.fps.value,'30');
   assert.equal(h.queue.size,0);
 }
});

test('online cast history explains a missed tap, disabled button, interrupted hold and closed picker locally',async()=>{
 const h=await teamControls(['bloom','mend'],12),b=h.spell;
 const latest=()=>h.run('castLog.at(-1)');
 const dialog=h.nodes.supportBox;
 dialog.showModal=function(){this.open=true};
 dialog.close=function(){this.open=false};
 b.onpointerdown(touch(1));
 assert.equal(latest().state,'holding');
 b.onpointerup(touch(1,131,50,'pointerup'));
 assert.equal(latest().state,'cancelled');assert.match(latest().reason,/นอกปุ่ม/);
 h.status({silence:2});b.onpointerdown(touch(2));
 assert.equal(latest().state,'blocked');assert.match(latest().reason,/ใบ้/);
 h.status();b.onpointerdown(touch(3));h.status({stun:2});
 assert.equal(latest().state,'cancelled');assert.match(latest().reason,/สตัน/);
 h.status();b.onpointerup(touch(3,50,50,'pointerup'));
 h.setMP(0);b.onpointerdown(touch(4));
 assert.equal(latest().state,'blocked');assert.match(latest().reason,/ขาด 10 MP/);
 h.setMP(40);h.run('useSlot(1)');
 assert.equal(latest().state,'choosing');
 h.run('stopPicking()');assert.equal(latest().state,'cancelled');
 assert.equal(h.run('castLog.length'),5);
 assert.equal(h.run('pendingSkill'),null);
 h.run('useSlot(0)');assert.equal(latest().state,'queued');
 await h.poll();
 // The legacy mock sends a cooldown delta with no per-cast receipt.
 assert.equal(latest().state,'unknown');
 assert.equal(h.run('castLog.length'),6);
 assert.equal(h.run("sent.filter(c=>c.skill?.type==='cast').length"),1);
});

test('only a matching receipt settles the sent cast and history is lazy, bounded, private and clearable',async()=>{
 const h=await combatControls(['leaf']);
 const {castHistory:panel,castList:list,castClear:clear,castEmpty:empty}=h.nodes;
 const issue=h.run(`(n,result)=>{
   const command={type:'cast',key:'leaf',slot:0,target:'private-id',token:'private-token'};
   const row=skillHistory.begin({key:'leaf',name:'ใบไม้'},0);
   skillHistory.queue(command,row);
   skillHistory.sent(command,n);
   skillHistory.finish(result);
   return row;
 }`);
 assert.equal(issue(1,{seq:0,ok:true}).state,'unknown');
 assert.equal(issue(2,{seq:2,ok:'yes'}).state,'unknown');
 const denied=issue(3,{seq:3,ok:false,reason:'ติดใบ้'});
 assert.equal(denied.state,'denied');assert.equal(denied.reason,'ติดใบ้');
 assert.equal(issue(4,{seq:4,ok:true}).state,'ok');
 for(let i=5;i<=44;i++)issue(i,{seq:i,ok:true});
 assert.equal(h.run('castLog.length'),40);
 assert.equal(h.run('castLog[0].seq'),5);
 assert.doesNotMatch(h.run('JSON.stringify(castLog)'),/private/);
 assert.equal(list.children.length,0);
 panel.open=true;panel.ontoggle();
 assert.equal(list.children.length,40);
 issue(45,{seq:45,ok:false,reason:'ขาด MP'});
 assert.equal(list.children[0]['data-state'],'denied');
 assert.equal(list.children[0].children.at(-1).textContent,'ขาด MP');
 assert.equal(list.children[1]['data-state'],'ok');
 assert.equal(empty.hidden,true);
 clear.onclick();
 assert.equal(h.run('castLog.length'),0);
 assert.equal(list.children.length,0);assert.equal(empty.hidden,false);
});

test('a disconnect cancels a queued spell, leaves the sent one unconfirmed and never replays it',async()=>{
 const h=await combatControls(['leaf','mend']);
 h.run(`useSlot(0);
   skillHistory.sent(pendingSkill,77);
   pendingSkill=null;
   useSlot(1);
   disconnected();`);
 assert.equal(h.run('castLog[0].state'),'unknown');
 assert.equal(h.run('castLog[1].state'),'cancelled');
 assert.match(h.run('castLog[1].reason'),/ขาดการเชื่อมต่อ/);
 assert.equal(h.run('pendingSkill'),null);
 await h.poll();
 assert.equal(h.run("sent.filter(c=>c.skill?.type==='cast').length"),0);
 assert.equal(h.run('castLog[0].state'),'unknown');
 h.run('exit(false)');
 assert.equal(h.run('castLog.length'),0);
});

test('automatic detail follows the actual drawing cadence at each FPS target and restores without changing player settings',async()=>{
 for(const [target,hz] of [[30,60],[45,60],[60,120]]){
   const h=screen(String(target));
   await h.start();h.step(4);
   const {effectsMode,effectsStatus,effectsHint,partyHud,partyMembers}=h.nodes;
   const requests=h.stats.requests,timer=[...h.timers.values()][0];
   const mode=()=>h.run('renderEffects');
   h.run('animated=true;invalidate()');
   h.step(hz*3,hz);
   assert.equal(mode(),'auto');
   h.step(30,12);
   assert.equal(mode(),'light');
   assert.equal(h.run('fps'),target);
   assert.equal(h.run('paintRate'),target);
   assert.equal(effectsMode.value,'auto');
   assert.equal(effectsHint.hidden,false);
   assert.equal(effectsHint['data-reduced'],'');
   assert.match(effectsStatus.textContent,/ลดเอฟเฟกต์/);
   assert.equal(partyHud['data-quiet'],undefined);
   assert.equal(partyMembers['data-quiet'],undefined);
   h.step(hz*2,hz);
   assert.equal(mode(),'light');
   h.step(hz*3,hz);
   assert.equal(mode(),'auto');
   assert.match(effectsStatus.textContent,/ปกติ/);
   assert.equal(effectsHint['data-reduced'],undefined);
   assert.equal(h.saved(),String(target));
   assert.equal(h.stats.requests,requests);
   assert.equal(h.timers.size,1);assert.equal([...h.timers.values()][0],timer);
 }
});

test('manual choices and session changes override automatic detail immediately',async()=>{
 const h=screen('30');await h.start();h.step(5);
 const {effectsMode,effectsHint,fps}=h.nodes;
 h.run('animated=true;invalidate()');
 h.step(33,12);assert.equal(h.run('renderEffects'),'light');
 for(const value of ['full','light','off']){
   effectsMode.value=value;effectsMode.onchange();
   assert.equal(effectsHint.hidden,true);
   assert.equal(h.run('renderEffects'),value);
   h.step(30,12);h.step(300,60);
   assert.equal(h.run('renderEffects'),value);
   assert.equal(h.saved(),value);
 }
 effectsMode.value='auto';effectsMode.onchange();
 assert.equal(h.run('renderEffects'),'auto');
 h.step(33,12);assert.equal(h.run('renderEffects'),'light');
 fps.value='45';fps.onchange();
 assert.equal(h.run('renderEffects'),'auto');
 h.step(33,12);assert.equal(h.run('renderEffects'),'light');
 h.hide(true);
 assert.equal(h.queue.size,0);assert.equal(h.run('renderEffects'),'auto');
 h.hide(false);await new Promise(resolve=>setImmediate(resolve));
 h.step(5);assert.equal(h.run('renderEffects'),'auto');
});

test('quiet 15 FPS, sporadic invalidations and scene changes never register as combat overload',async()=>{
 const h=screen('1');await h.start();h.step(10);
 for(let i=0;i<30;i++){h.run('invalidate()');h.step(1,6)}
 assert.equal(h.run('renderEffects'),'auto');
 h.nodes.meadow.onclick();await h.poll();
 h.run('creatures.active=()=>true;invalidate()');
 h.step(300,60);
 assert.equal(h.run('paintRate'),15);
 assert.equal(h.run('renderEffects'),'auto');
 h.run("keys.add('d')");h.step(33,12);
 assert.equal(h.run('paintRate'),30);assert.equal(h.run('renderEffects'),'light');
 h.run('keys.clear()');h.step(100,60);
 assert.equal(h.run('paintRate'),15);assert.equal(h.run('renderEffects'),'auto');
 h.run("keys.add('d')");h.step(33,12);assert.equal(h.run('renderEffects'),'light');
 h.nodes.travel.onclick();await h.poll();
 assert.equal(h.run('renderEffects'),'auto');
});

test('performance panel follows the game frame limiter and applied effects without extra requests or timers',async()=>{
 const h=screen('30');await h.start();h.step(15);
 const {perfPanel:panel,perfFps:value,perfPin:pin,perfStutters:count,perfReset:reset,
   perfTarget:target,perfFx:fx,perfHud:hud,perfHudFps:small,perfState:state,effectsMode}=h.nodes;
 const requests=h.stats.requests,timer=[...h.timers.values()][0];
 panel.open=true;panel.ontoggle();
 pin.checked=true;pin.onchange();
 assert.equal(h.queue.size,0);
 assert.equal(value.textContent,'—');assert.equal(count.textContent,'0');
 h.run('animated=true;invalidate()');
 h.step(140,60);
 assert.equal(value.textContent,'30.0');
 assert.equal(value.textContent,small.textContent);
 assert.equal(target.textContent,'30');
 assert.equal(count.textContent,'0');
 reset.onclick();
 h.step(19,8);
 assert.equal(count.textContent,'18');
 assert.equal(value.textContent,'8.0');
 assert.equal(h.nodes.perfHudFx.textContent,'ลดชั่วคราว');assert.match(fx.textContent,/ลดชั่วคราว/);
 assert.equal(effectsMode.value,'auto');
 for(const [value,label] of [['light','แบบเบา'],['full','เต็มรูปแบบ'],['off','ปิด']]){
   effectsMode.value=value;effectsMode.onchange();
   assert.equal(fx.textContent,label);
 }
 assert.equal(h.stats.requests,requests);
 assert.equal(h.timers.size,1);assert.equal([...h.timers.values()][0],timer);
 h.hide(true);h.step(200,60);
 assert.equal(state.textContent,'พักการวัด');
 assert.equal(value.textContent,'—');
 assert.equal(count.textContent,'18');
 h.hide(false);await new Promise(resolve=>setImmediate(resolve));h.step(4);
 assert.equal(count.textContent,'18');
 h.run('exit(false)');
 assert.ok(hud.hidden&&!pin.checked&&!panel.open);
 panel.open=true;panel.ontoggle();
 assert.equal(count.textContent,'0');
 assert.equal(value.textContent,'—');
});

test('intentional power saving measures 15 FPS without stutters and wakes to the active target',async()=>{
 const h=screen('1');await h.start();
 h.nodes.meadow.onclick();await h.poll();
 const {perfPanel:panel,perfFps:value,perfTarget:target,perfStutters:count,perfState:state}=h.nodes;
 panel.open=true;panel.ontoggle();
 h.run('creatures.active=()=>true;invalidate()');h.step(160,60);
 assert.equal(target.textContent,'15');
 assert.equal(value.textContent,'15.0');
 assert.equal(state.textContent,'ประหยัดพลังงาน');
 h.run("keys.add('d')");h.step(1,60);
 assert.equal(value.textContent,'—');
 assert.equal(target.textContent,'30');h.step(100,60);
 assert.equal(value.textContent,'30.0');
 assert.equal(count.textContent,'0');
});
