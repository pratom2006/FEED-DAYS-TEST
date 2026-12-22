import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {checkConnection,meetingSpot,installMeet} from './public/meet.js';
import {FD_TOWN_DEFAULT,fdTownBlocked} from './town.mjs';
import {townRoute} from './navigation.mjs';
import {community} from './social.mjs';

test('manual health check uses three anonymous no-cache requests and median round trip',async()=>{
 let count=0;
 const clock=[0,115,135,220,230,240];
 const result=await checkConnection(async(path,opts)=>{
   assert.equal(path,'/health');assert.equal(opts.cache,'no-store');
   assert.equal(opts.credentials,'omit');assert.equal(opts.mode,'same-origin');assert.equal(opts.redirect,'error');
   count++;
   return Response.json({ok:true,mode:'test',version:'4.2.0'});
 },()=>clock.shift());
 assert.equal(count,3);
 assert.deepEqual(result,{version:'4.2.0',ms:85});
});
test('manual health check rejects invalid payloads and aborts stalled connections',async()=>{
 for(const data of [null,{ok:false},{ok:true,mode:'test',version:'unknown'},{ok:true,mode:'other',version:'1.2.3'}]){
   await assert.rejects(checkConnection(async()=>Response.json(data)));
 }
 await assert.rejects(checkConnection(async()=>new Response('',{status:503})));
 await assert.rejects(checkConnection((_,{signal})=>new Promise((_,reject)=>{
   signal.addEventListener('abort',()=>reject(Error('timed out')),{once:true});
 }),undefined,15),/timed out/);
});
test('all twelve town meeting positions are reachable, distinct and avoid standing heroes',()=>{
 const roster=Array.from({length:12},(_,i)=>({id:'p'+i}));
 const players=roster.map(p=>({...p,...FD_TOWN_DEFAULT}));
 const points=roster.map(({id:self})=>meetingSpot({self,players,roster}));
 for(const [i,q] of points.entries()){
   assert.equal(fdTownBlocked(q.x,q.y),false);
   assert.ok(townRoute(FD_TOWN_DEFAULT,q)?.length);
   assert.deepEqual(meetingSpot({self:roster[i].id,players,roster:[...roster].reverse()}),q);
   for(const other of points.slice(i+1))assert.ok(Math.hypot(other.x-q.x,other.y-q.y)>48);
 }
 Object.assign(players[1],points[0]);
 assert.notDeepEqual(meetingSpot({self:roster[0].id,players,roster}),points[0]);
});
function dialog(t){
 const html=readFileSync(new URL('./public/index.html',import.meta.url),'utf8');
 const nodes=new Map(),el=id=>nodes.get(id);
 for(const [,id] of html.matchAll(/\bid="([^"]+)"/g)){
   assert.ok(!nodes.has(id),'duplicate id '+id);
   nodes.set(id,{hidden:true,parentElement:{classList:{toggle(){}}},
     showModal(){this.open=true},close(){this.open=false},replaceChildren(...kids){this.kids=kids}});
 }
 const prev=globalThis.document;
 t.after(()=>{if(prev===undefined)delete globalThis.document;else globalThis.document=prev});
 globalThis.document={getElementById:el,createElement:()=>({
   setAttribute(key,value){this[key]=value},append(child){this.button=child}
 })};
 return el;
}
test('meeting dialog shows only this map, follows changes, guards travel and clears names on disconnect',t=>{
 const el=dialog(t);
 const me={id:'a',name:'เจ้าแก้ม',...FD_TOWN_DEFAULT};
 const s={population:{town:1,field:1,meadow:0},world:{map:'field'},self:'a',roster:[me],players:[me]};
 const calls=[];let allow=false;
 const ui=installMeet({getState:()=>s,canMove:()=>allow,onOpen:()=>calls.push('open'),
   walk:q=>calls.push(q),goTown:()=>calls.push('town'),friends:()=>calls.push('friends'),placeName:m=>m});
 assert.equal(el('meetKey').hidden,false);
 el('meetKey').onclick();
 assert.equal(el('meet-town').textContent,'1 คน');
 assert.deepEqual(el('meetList').kids.map(e=>e.textContent),['เจ้าแก้ม (คุณ)']);
 el('meetWalk').onclick();assert.deepEqual(calls,['open']);
 allow=true;ui.update(s);el('meetWalk').onclick();assert.equal(calls.at(-1),'town');
 assert.equal(el('meetBox').open,false);
 s.world.map='town';s.population={town:2,field:0,meadow:0};s.roster.push({id:'b',name:'<b>เพื่อน</b>'});
 el('meetKey').onclick();assert.equal(el('meetList').kids[1].textContent,'<b>เพื่อน</b>');
 assert.equal(el('meet-town').textContent,'2 คน');
 el('meetWalk').onclick();assert.deepEqual(calls.at(-1),meetingSpot(s));
 el('meetKey').onclick();el('meetFriends').onclick();assert.equal(calls.at(-1),'friends');
 el('meetKey').onclick();s.roster.pop();s.population.town=1;ui.update(s);assert.equal(el('meetList').kids.length,1);
 ui.close();assert.equal(el('meetList').kids.length,0);assert.equal(el('meetBox').open,false);
});

test('same names use stable character hints and the chosen ID alone receives the party request',t=>{
 const el=dialog(t),now=Date.now();
 const communityState=community((p,_,text)=>{p.notice=text});
 const players=['me','a','b'].map((suffix,i)=>{
   const p={id:'12345678-0123-4567-abcd-00000000000'+suffix,name:i?'เมฆ':'ฟ้า',
     login:'private'+i,lastSeen:now,map:'town'};
   communityState.join(p);
   return p;
 });
 const [me,a,b]=players;
 const s={population:{town:3},world:{map:'town'},self:me.id,roster:players};
 const getSocial=()=>communityState.view(me,undefined,now);
 const ui=installMeet({getState:()=>s,canMove:()=>true,onOpen(){},getSocial,placeName:m=>m,
   send:(type,args)=>communityState.action(me,{type,...args},now),
   rallyGoal:()=>null,bearingLabel:()=>''});
 el('meetKey').onclick();
 const rows=()=>el('meetList').kids;
 assert.deepEqual(rows().map(r=>r.textContent),['ฟ้า (คุณ)','เมฆ · 123456…a','เมฆ · 123456…b']);
 s.roster=[me,b,a];ui.update(s);
 const target=rows()[1];
 assert.equal(target.textContent,'เมฆ · 123456…b');
 assert.equal(target.button['aria-label'],'ชวน เมฆ · 123456…b เข้าปาร์ตี้');
 target.button.onclick();ui.update(s);
 assert.equal(communityState.view(a,undefined,now).invite,null);
 assert.equal(communityState.view(b,undefined,now).invite.from.id,me.id);
 assert.deepEqual(getSocial().party.pending,[b.id]);
 assert.equal(rows()[1].button.disabled,true);
 assert.equal(rows()[2].button.disabled,false);
 assert.match(rows()[1].button['aria-label'],/123456…b/);
 s.roster=[me,b];ui.update(s);
 assert.equal(rows()[1].textContent,'เมฆ');
 ui.close();
});
