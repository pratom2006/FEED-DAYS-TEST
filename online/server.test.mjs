import test from 'node:test';import assert from 'node:assert/strict';import {createWorld,createServer,CONFIG} from './server.mjs';
test('two clients share state, movement, facing and rejection of unowned weapons',()=>{const w=createWorld(),a=w.join('A'),b=w.join('B'),now=Date.now();const before=w.state(b.token).players.find(p=>p.id===a.id);w.input(a.token,{seq:0,x:1,y:-1,weapon:'staff'},now);w.tick(now+50);const after=w.state(b.token).players.find(p=>p.id===a.id);assert.equal(w.state(a.token).players.length,2);assert.ok(after.x>before.x&&after.y<before.y);assert.equal(after.dx,.707);assert.equal(after.dy,-.707);assert.equal(after.weapon,'none');assert.ok(Math.hypot(after.x-before.x,after.y-before.y)<=CONFIG.speed*CONFIG.tickMs/1000+1e-8);});
test('invalid input, old sequence, timeout and world boundaries',()=>{const w=createWorld(),a=w.join('A'),now=Date.now();assert.equal(w.input('wrong',{seq:0}),false);w.input(a.token,{seq:2,x:10000,y:0,weapon:'invalid'},now);w.input(a.token,{seq:1,x:-1,y:0,weapon:'staff'},now);for(let i=0;i<200;i++)w.tick(now+50);let p=w.state(a.token).players[0];assert.equal(p.x,CONFIG.width-22);assert.equal(p.weapon,'none');w.input(a.token,{seq:3,x:-1,y:0},now+100);w.tick(now+600);assert.equal(w.state(a.token).players[0].x,p.x);});
test('server attack range, cooldown, death and respawn',()=>{const w=createWorld(),a=w.join('A'),now=Date.now();const p=w.state(a.token).players[0];w.input(a.token,{seq:0,x:0,y:0,attack:true},now);assert.equal(w.state(a.token).monster.hp,60);const n=Math.hypot(570-p.x,330-p.y);w.input(a.token,{seq:1,x:(570-p.x)/n,y:(330-p.y)/n},now+10);for(let i=0;i<Math.ceil(n/6.75);i++)w.tick(now+50);w.input(a.token,{seq:2,x:0,y:0,attack:true},now+1000);assert.equal(w.state(a.token).monster.hp,50);w.input(a.token,{seq:3,attack:true},now+1100);assert.equal(w.state(a.token).monster.hp,50);for(let i=1;i<=5;i++)w.input(a.token,{seq:3+i,attack:true},now+1000+i*600);assert.equal(w.state(a.token).monster.hp,0);w.tick(now+4000+CONFIG.respawnMs);assert.equal(w.state(a.token).monster.hp,60);});
test('HTTP integration: browser page, two sessions, shared state, invalid token, leave',async()=>{const s=createServer();await new Promise(r=>s.listen(0,'127.0.0.1',r));const base=`http://127.0.0.1:${s.address().port}`;const post=(path,body)=>fetch(base+path,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});const state=token=>fetch(base+'/api/state',{headers:{authorization:'Bearer '+token}});try{assert.match(await (await fetch(base)).text(),/FEED DAYS/);assert.equal((await fetch(base+'/game.js')).status,200);async function enter(login){
 const {session}=await (await post('/api/register',{login,password:'demo-only'})).json();
 await post('/api/create',{session,name:login,gender:'หญิง',slot:0});
 return (await post('/api/enter',{session,slot:0})).json();
}
const a=await enter('Alpha'),b=await enter('Beta');
await post('/api/input',{token:a.token,seq:1,x:1,y:1,weapon:'staff'});const v=await(await state(b.token)).json();assert.equal(v.players.length,2);assert.equal(v.players.find(p=>p.id===a.id).weapon,'none');assert.equal((await state('bad')).status,401);await post('/api/leave',{token:a.token});assert.equal((await(await state(b.token)).json()).players.length,1);}finally{await new Promise(r=>s.close(r));}});

import {storage, RECOVERY} from './stable.mjs';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

test('exclusive selection, ownership, replay, shared visibility and recall',()=>{
 const w=createWorld(),a=w.join('A'),b=w.join('B');
 const [wolf,fox,horse]=w.state(a.token).team;
 const seen=()=>w.state(b.token).players.find(x=>x.id===a.id).pet;
 w.input(a.token,{seq:1,pet:wolf.id});
 assert.equal(seen(),wolf.name);
 w.input(a.token,{seq:2,pet:w.state(b.token).team[0].id});
 assert.equal(seen(),wolf.name);
 w.input(a.token,{seq:3,pet:horse.id});
 w.input(a.token,{seq:1,pet:fox.id});
 assert.equal(seen(),horse.name);
 assert.equal(w.state(a.token).team.filter(x=>x.active).length,1);
 w.input(a.token,{seq:4,pet:null});
 assert.equal(seen(),null);
});
test('six slots, account isolation, server damage, recovery after database reopen',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'fd-'));
 const path=join(dir,'test.sqlite');
 let db=storage(path);
 t.after(()=>{db.close();rmSync(dir,{recursive:true})});
 const user={login:'test',password:'test-only'};
 assert.equal(await db.auth(user,true),'test');
 assert.equal(await db.auth(user,true),null);
 assert.equal(await db.auth({...user,password:'bad-test'},false),null);
 for(let slot=0;slot<7;slot++)assert.equal(db.create('test',{slot,name:'นักรบ',gender:'ชาย'}),slot<6);
 assert.equal(db.list('test').length,6);
 assert.equal(db.load('other',0),undefined);
 const hero=db.load('test',0),pet=hero.team[0].id;
 let w=createWorld(db.save),a=w.join(hero.name,hero),now=Date.now();
 w.input(a.token,{seq:0,x:1},now);
 for(let i=0;i<18;i++)w.tick(now+50);
 for(let i=1;i<=6;i++){
   now+=1200;
   w.input(a.token,{seq:i,pet,hp:999,damage:1000},now);
   w.tick(now);
 }
 assert.equal(w.state(a.token,now).monster.hp,24);
 assert.equal(w.state(a.token,now).team[0].wait,600);
 db.close();db=storage(path);
 assert.equal(await db.auth(user,false),'test');
 w=createWorld(db.save);a=w.join('A',db.load('test',0));
 w.input(a.token,{seq:0,pet},now+RECOVERY-1);
 assert.equal(w.state(a.token,now+RECOVERY-1).team[0].active,false);
 w.input(a.token,{seq:1,pet},now+RECOVERY);
 assert.equal(w.state(a.token,now+RECOVERY).team[0].active,true);
 assert.equal(db.load('test',0).team[0].hp,30);
 assert.equal(db.load('test',1).team[0].hp,30);
});

import {fdTownBlocked,fdTownSlide} from './town.mjs';
test('town collision stops at a lamp and at the edge',()=>{
 const p={x:830,y:304};
 assert.equal(fdTownBlocked(p.x,p.y),false);
 fdTownSlide(p,80,0);
 assert.ok(p.x<873 && !fdTownBlocked(p.x,p.y));
 fdTownSlide(p,-2000,0);
 assert.ok(p.x>=25 && !fdTownBlocked(p.x,p.y));
});
test('town is safe, separates players and ignores replayed travel',()=>{
 const w=createWorld(),a=w.join('A',null,'town'),b=w.join('B');
 const pet=w.state(a.token).team[0].id;
 w.input(a.token,{seq:1,pet,attack:true});
 w.tick();
 assert.equal(w.state(a.token).monster,null);
 assert.equal(w.state(b.token).players.length,1);
 w.input(a.token,{seq:2,travel:'field'});
 w.input(a.token,{seq:1,travel:'town'});
 assert.equal(w.state(b.token).players.length,2);
 assert.equal(w.state(b.token).players.find(p=>p.id===a.id).pet,'หมาป่า');
});
