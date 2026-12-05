'use strict';
const fs=require('node:fs'),path=require('node:path');
const root=path.join(__dirname,'..');
const index=fs.readFileSync(path.join(root,'index.html'),'utf8'),v09=fs.readFileSync(path.join(root,'v09.js'),'utf8');
// Dependency-free regression checks for the actual browser prototype source.
const extract=(source,start,end)=>{const a=source.indexOf(start),b=source.indexOf(end,a);if(a<0||b<=a)throw Error('Missing source marker: '+start);return source.slice(a,b)};
const guard=extract(index,'// Stability: keep the original save key','function account()');
const pickup=extract(v09,'function v09CanCollect(drop){','function v09CollectAll(');
const drop=extract(v09,'function v09SpawnGround(','function v09DropMonsterLoot(');
const kill=extract(v09,'function v09KillEnemy(','function v09CanCollect(');
for(const m of index.matchAll(/<script>([\s\S]*?)<\/script>/g))new Function(m[1]);
new Function(v09);
const saveTests=new Function(`const KEY='save';let db={accounts:{}},p=null,gamePaused=false,heldAttackPointer=null,walkTarget=null,moveDir={};let mem=new Map(),fail=false;const localStorage={getItem:k=>mem.has(k)?mem.get(k):null,setItem:(k,v)=>{if(fail&&k===KEY)throw Error('quota');mem.set(k,v)}};const handlers={};const window={addEventListener:(k,fn)=>handlers[k]=fn};const document={hidden:false};const els=new Map();const $=k=>{if(!els.has(k))els.set(k,{classList:{add(){},remove(){}},disabled:false,textContent:''});return els.get(k)};const console={warn(){}};const showPauseOverlay=()=>{};\n`+guard+`\nlet count=0;const assert=(v,m)=>{if(!v)throw Error(m);count++};const acc=()=>({characters:Array(6).fill(null)});assert(load(),'fresh load');db.accounts.a=acc();assert(save(),'first save');const old=mem.get(KEY);db.accounts.b=acc();assert(save(),'next save');assert(mem.get(FD_SAVE_BACKUP)===old,'previous copy');const current=mem.get(KEY);fail=true;db.accounts.c=acc();assert(!save()&&mem.get(KEY)===current,'quota failure preserves disk');fail=false;assert(save(),'retry works');const other=JSON.stringify({accounts:{z:acc()}});mem.set(KEY,other);assert(!save()&&mem.get(KEY)===other&&fdSaveBlocked,'stale save rejected');fdSaveReady=false;fdSaveBlocked=false;mem.set(KEY,'corrupt');assert(!load()&&!save()&&mem.get(KEY)==='corrupt','corrupt save never overwritten');fdSaveBlocked=false;mem.set(KEY,other);assert(load()&&db.accounts.z,'legacy save loads');mem.set(KEY,old);handlers.storage({storageArea:localStorage,key:KEY});assert(fdSaveBlocked&&!save()&&mem.get(KEY)===old,'storage event blocks overwrite');return count;`);
const lootTests=new Function(`let p={map:'left',x:50,y:50,name:'test',items:[],groundLoot:[],coins:0,quest:{active:true,done:false,kills:0}};let accountId='a',RULES={ownerMs:60000,expireMs:180000,pickupRange:75,petRange:90},WORLD={w:1000,h:1000};let currentUid=null,seq=0,saves=[],enemies=[],effects=[],exp=0,respawns=0,drops=0;const window={fd96ScheduleRespawn:()=>respawns++};const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y),clamp=(a,b,c)=>Math.max(b,Math.min(c,a)),guid=()=>String(++seq),makeItem=(x,q)=>({...x,qty:q,uid:guid()}),v09Init=()=>{},toast=()=>{},v09Refresh=()=>{},v09ShowBag=()=>{},critical=()=>false,itemName=x=>x.name,isStack=()=>false,consume=(a,i,q)=>a.splice(i,1),save=()=>{saves.push(JSON.parse(JSON.stringify(p)));return true},addItem=(bag,it,q,cap)=>{if(bag.length>=cap)return false;bag.push({...it,qty:q});return true},gainExp=x=>{exp+=x},v09DropMonsterLoot=()=>{drops++;return false};\n`+pickup+drop+kill+`\nlet count=0;const assert=(v,m)=>{if(!v)throw Error(m);count++};const g=v09SpawnGround({name:'test',qty:1},50,50,'monster');assert(v09Pickup(g,null,true),'first pickup');assert(!v09Pickup(g,null,true)&&p.items.length===1&&p.groundLoot.length===0,'no stale duplicate');const g2=v09SpawnGround({name:'real',qty:1},50,50,'monster');assert(v09Pickup({...g2,item:{name:'fake',qty:99}},null,true)&&p.items[1].name==='real','canonical pickup');p.items=Array.from({length:80},()=>({name:'x',qty:1}));const g3=v09SpawnGround({name:'full',qty:1},50,50,'monster');assert(!v09Pickup(g3,null,true)&&p.groundLoot.some(x=>x.id===g3.id),'full bag preserves drop');p.items=[{name:'discard',qty:1}];p.groundLoot=[];saves=[];v09Discard(0);assert(saves.length===1&&saves[0].items.length===0&&saves[0].groundLoot.length===1,'single discard snapshot');let g4=p.groundLoot[0];g4.owner='other';assert(!v09Pickup(g4,null,true),'ownership protected');g4.owner='a';g4.expiresAt=0;assert(!v09Pickup(g4,null,true),'expired drop rejected');const mon={uid:'m1',coin:9,xp:11,name:'test monster',x:50,y:50};enemies=[mon];v09KillEnemy(mon);v09KillEnemy(mon);assert(p.coins===9&&exp===11&&p.quest.kills===1&&respawns===1&&drops===1,'duplicate death cannot reward or respawn twice');return count;`);
// Check the actual exit handler without executing the rest of the game.
const exitSource=extract(index,'function finishExitGame(', 'function openExitGame(');
const exitTests=new Function(`
 let p={name:'test'},accountId='test',selectedSlot=0,fullscreenManaged=true,exitInProgress=false;
 let walkTarget={},pendingNpc={},heldAttackPointer=1,moveDir={},gamePaused=true;
 let saved=false,screen='game',closed=false;
 const save=()=>saved,fdCancelNormalAttack=()=>{},$=()=>({classList:{add(){}}});
 const closeModal=()=>{closed=true},inFullscreen=()=>false,toggleMode=()=>{},renderChars=()=>{};
 const showScreen=id=>{screen=id};
 ${exitSource}
 for(const logout of [false,true]){
  finishExitGame(logout);
  if(screen!=='game'||!p||closed||!gamePaused||!fullscreenManaged||exitInProgress||accountId!=='test'||selectedSlot!==0)throw Error('Failed save must leave the exit dialog and character intact');
 }
 saved=true;
 finishExitGame(false);
 if(screen!=='chars'||p||!closed||accountId!=='test')throw Error('Saved exit must return to character select');
 p={name:'test'};screen='game';closed=false;
 finishExitGame(true);
 if(screen!=='login'||p||!closed||accountId!==null||selectedSlot!==-1)throw Error('Saved logout must return to login');
 return 4;
`)();
const restoreSource=extract(index,'// Restore the original export format','let fdRestoreRaw');
const restoreTests=new Function(`
 const KEY='save',MAPS={town:{}};
 let db={accounts:{}},fdSaveReady=true,fdSaveBlocked=false,fdSaveBase=null,fail=false;
 const mem=new Map([['previous','untouched']]),localStorage={getItem:k=>mem.get(k)??null,setItem:(k,v)=>{if(fail)throw Error('quota');mem.set(k,v)}};
 const fdValidSave=raw=>{try{return Object.values(JSON.parse(raw).accounts).every(a=>Array.isArray(a.characters)&&a.characters.length===6)}catch(e){return false}};
 const fdSaveRecovered=()=>{};
 ${restoreSource}
 const ch={name:'QA',gender:'male',map:'town',items:[{uid:'qi',name:'QA item',type:'material'}],equip:{},skills:{},quest:{},stats:{STR:5,AGI:5,VIT:5,DEX:5,INT:5},lvl:2,exp:0,hp:100,mp:60,coins:250,sp:0,x:1,y:2};
 const data={accounts:{qachar:{digest:'a'.repeat(64),salt:'salt',characters:[ch,null,null,null,null,null]}}},raw=JSON.stringify(data);
 if(fdReadRestore(raw)?.characters!==1||mem.has(KEY))throw Error('Preview must validate without writing');
 if(fdCommitRestore('{')!=='invalid'||mem.has(KEY))throw Error('Invalid JSON must not write');
 ch.map='missing';if(fdCommitRestore(JSON.stringify(data))!=='invalid'||mem.has(KEY))throw Error('Unknown map must not write');ch.map='town';
 ch.name='<invalid>';if(fdCommitRestore(JSON.stringify(data))!=='invalid'||mem.has(KEY))throw Error('Non-plain imported text must not write');ch.name='QA';
 fail=true;if(fdCommitRestore(raw)!=='failed'||mem.has(KEY)||fdSaveBase!==null||Object.keys(db.accounts).length)throw Error('Failed write must leave memory and disk unchanged');fail=false;
 mem.set(KEY,'existing');if(fdCommitRestore(raw)!=='occupied'||mem.get(KEY)!=='existing')throw Error('Must not overwrite existing save');mem.delete(KEY);
 fdSaveBlocked=true;if(fdCommitRestore(raw)!=='occupied'||mem.has(KEY))throw Error('Must honor blocked storage');fdSaveBlocked=false;
 if(fdCommitRestore(raw)!=='ok'||mem.get(KEY)!==raw||fdSaveBase!==raw||db.accounts.qachar.characters[0].lvl!==2||mem.get('previous')!=='untouched')throw Error('Restore must preserve complete snapshot and prior backup');
 if(fdCommitRestore(raw)!=='occupied')throw Error('Repeated import must not overwrite');
 return 9;
`)();
const counts={save:saveTests(),loot:lootTests()};
console.log('PASS: '+counts.save+' save checks, '+counts.loot+' loot checks, '+exitTests+' exit checks, '+restoreTests+' restore checks; JS syntax OK');
