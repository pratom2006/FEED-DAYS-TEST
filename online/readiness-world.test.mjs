import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorld,CONFIG} from './server.mjs';
import {fresh} from './progress.mjs';
import {study} from './skills.mjs';
import {feed} from './boss-fixture.mjs';
import {supportStatus} from './public/support-ready.js';

const keys=['mend','bloom','renew','shield'];
function team({mp=40,hp=100,allyHP=100,third=false}={}){
 const w=createWorld();
 let now=Date.now(),seq=0;
 function join(id,hp,mp){
   let info={...fresh(),hp,mp};
   for(const key of keys)info=study(info,key).info;
   return w.join(id,{id,info},'field').token;
 }
 const a=join('caster',hp,mp),b=join('ally',allyHP,40);
 const send=(p,cmd)=>w.input(p,{seq:++seq,...cmd},now);
 const elapse=ms=>now+=ms;
 const tick=(ms=CONFIG.tickMs)=>w.tick(elapse(ms));
 send(a,{social:{type:'meetInvite',group:null,peer:'ally'}});
 send(b,{social:{type:'join',key:w.state(b,now).social.invite.key}});
 const group=w.state(a,now).social.party.id;
 let c;
 if(third){
   c=join('third',100,40);
   tick(800); // Let the leader send a second invitation.
   send(a,{social:{type:'meetInvite',group,peer:'third'}});
   send(c,{social:{type:'join',key:w.state(c,now).social.invite.key}});
 }
 const read=feed(w,a,()=>now).next;
 const cast=(key,p=a)=>send(p,{skill:{type:'cast',slot:keys.indexOf(key),key,group,
   ...(key==='mend'?{ally:'ally'}:{})}});
 return {a,b,c,group,send,tick,elapse,read,cast};
}
const status=(s,key)=>supportStatus(s,s.skills.known.find(card=>card.key===key));

test('Cleanse counts affected people in server snapshots and tracks expiry, casting and practice kit swaps',()=>{
 const {a,b,c,group,send,read,tick}=team({third:true});
 const practice=(p,cleanse)=>send(p,{skill:{type:'practice',group,enabled:true,cleanse}});
 const drill=(p,status)=>send(p,{skill:{type:'drill',group,status}});
 const cue=()=>status(read(),'cleanse');
 practice(a,true);practice(b,false);practice(c,false);
 assert.equal(read().skills.bar[4],'cleanse');
 assert.equal(cue(),'ไม่มีสถานะ');
 drill(b,'root');drill(b,'silence');
 assert.equal(cue(),'พร้อม 1 คน');
 drill(c,'stun');
 assert.equal(cue(),'พร้อม 2 คน');
 tick(2000);
 assert.equal(cue(),'พร้อม 1 คน');
 drill(a,'slow');
 assert.equal(cue(),'พร้อม 2 คน (รวมเรา)');
 tick(2000);
 assert.equal(cue(),'พร้อมเฉพาะเรา');
 drill(b,'poison');
 send(a,{skill:{type:'cast',slot:4,key:'cleanse',group,practice:true}});
 const clean=read();
 assert.ok(clean.partyVitals.every(v=>!v.ailments));
 assert.equal(clean.notice,'ชำระล้าง · 2 คน · 2 สถานะ');
 assert.equal(clean.progress.mp,32);
 assert.equal(status(clean,'cleanse'),'12.0 วิ');
 practice(a,false);
 assert.equal(read().skills.bar[4],'flow');
 tick(12000);practice(a,true);
 assert.equal(cue(),'ไม่มีสถานะ');
});

test('Cleanse requires a nearby teammate even for a self cleanse and respects the server range',()=>{
 const {a,b,group,send,read,tick}=team();
 for(const p of [a,b])send(p,{skill:{type:'practice',enabled:true,group,cleanse:true}});
 send(b,{skill:{type:'drill',group,status:'poison'}});
 send(a,{skill:{type:'drill',group,status:'root'}});
 for(let i=0;i<30;i++){send(b,{x:-1});tick()}
 assert.equal(status(read(),'cleanse'),'ไกลเกิน');
 send(a,{skill:{type:'cast',slot:4,key:'cleanse',group,practice:true}});
 assert.equal(read().progress.mp,40);
 send(b,{x:1});tick();send(b,{});
 assert.equal(status(read(),'cleanse'),'พร้อม 2 คน (รวมเรา)');
});

test('mend shows the server wait and any MP shortfall separately through the cooldown deadline',()=>{
 for(const [mp,waiting,after,hp] of [[40,'3.8 วิ','พร้อม',92],[9,'3.8 วิ · ขาด 3 MP','ขาด 3 MP',66]]){
   const {read,cast,tick}=team({mp,allyHP:40});
   assert.equal(status(read(),'mend'),'พร้อม');
   cast('mend');
   tick(201); // The server rounds 3799 ms up to 3.8 seconds.
   const s=read();
   assert.equal(s.progress.mp,mp-6);
   assert.equal(s.partyVitals[1].hp,66);
   assert.equal(status(s,'mend'),waiting);
   tick(3799);
   assert.equal(status(read(),'mend'),after);
   cast('mend');
   assert.equal(read().partyVitals[1].hp,hp);
 }
});

test('only group heals count the wounded caster and a healthy party can still receive shields',()=>{
 const {b,read,cast,tick}=team({hp:82});
 const injured=read();
 assert.equal(status(injured,'mend'),'HP เต็ม');
 assert.equal(status(injured,'bloom'),'พร้อมเฉพาะเรา');
 assert.equal(status(injured,'renew'),'พร้อม');
 cast('bloom');
 const full=read();
 assert.equal(full.progress.hp,100);
 assert.equal(status(full,'renew'),'HP เต็ม');
 assert.equal(status(full,'shield'),'พร้อม');
 cast('shield',b);
 const protectedTeam=read();
 assert.deepEqual(protectedTeam.partyVitals.map(v=>v.shield[0]),[18,18]);
 assert.equal(status(protectedTeam,'shield'),'มีโล่แล้ว');
 tick(12000);
 assert.equal(status(read(),'shield'),'พร้อม');
});

test('one step brings the wounded ally into range and their own renew prevents a duplicate cast',()=>{
 const {b,send,read,tick,cast}=team({allyHP:40});
 for(let i=0;i<30;i++){send(b,{x:-1});tick()}
 const far=read();
 assert.deepEqual(far.skills.bar.slice(0,4),keys);
 for(const key of keys)assert.equal(status(far,key),'ไกลเกิน',key);
 send(b,{x:1});tick();send(b,{});
 const near=read();
 for(const key of keys)assert.equal(status(near,key),'พร้อม',key);
 cast('renew',b);
 tick(2000);
 const healing=read();
 assert.equal(healing.partyVitals[1].hp,45);
 assert.equal(status(healing,'renew'),'ฟื้นอยู่');
 assert.equal(status(healing,'mend'),'พร้อม');
 cast('renew');
 assert.equal(read().progress.mp,40);
});

test('renew stays unavailable at zero seconds until the final healing pulse is processed',()=>{
 const {b,cast,read,tick,elapse}=team({allyHP:40});
 cast('renew',b);
 tick(9950);
 assert.deepEqual(read().partyVitals[1].renew,[5,1]);
 elapse(50);
 const due=read();
 assert.deepEqual(due.partyVitals[1].renew,[5,0]);
 assert.equal(due.partyVitals[1].hp,60);
 assert.equal(status(due,'renew'),'ฟื้นอยู่');
 elapse(1100);
 assert.deepEqual(read().partyVitals[1].renew,[5,0]);
 tick(0);
 const settled=read();
 assert.ok(settled.partyVitals.every(v=>!v.renew));
 assert.equal(settled.partyVitals[1].hp,65);
 assert.equal(status(settled,'renew'),'พร้อม');
});
