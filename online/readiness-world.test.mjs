import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorld,CONFIG} from './server.mjs';
import {fresh} from './progress.mjs';
import {study} from './skills.mjs';
import {feed} from './boss-fixture.mjs';
import {supportStatus} from './public/support-ready.js';

const keys=['mend','bloom','renew','shield'];
function team({mp=40,hp=100,allyHP=100}={}){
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
 const read=feed(w,a,()=>now).next;
 const cast=(key,p=a)=>send(p,{skill:{type:'cast',slot:keys.indexOf(key),key,group,
   ...(key==='mend'?{ally:'ally'}:{})}});
 return {b,send,tick,elapse,read,cast};
}
const status=(s,key)=>supportStatus(s,s.skills.known.find(card=>card.key===key));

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
