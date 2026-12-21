import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createServer,createWorld} from './server.mjs';
import {fresh} from './progress.mjs';
import {study} from './skills.mjs';
import {receiver} from './public/wire.js';

const skills=['spark','leaf','mend','bloom','rush','wave'];
const cast=(key,options={})=>({skill:{type:'cast',key,slot:skills.indexOf(key),...options}});
const learn=info=>skills.reduce((s,k)=>study(s,k).info,info);

test('sync receipts belong only to the submitting request and never enter the delta baseline',async t=>{
 let world,db;
 const server=createServer(':memory:',(w,d)=>{world=w;db=d});
 server.listen(0,'127.0.0.1');
 await once(server,'listening');
 t.after(()=>server[Symbol.asyncDispose]());
 const base='http://127.0.0.1:'+server.address().port+'/api/';
 const login='receipt';
 await db.auth({login,password:'local-test-password'},true);
 const [a,b]=['ดาว','เมฆ'].map((name,slot)=>{
   assert(db.create(login,{slot,name,gender:'หญิง'}));
   const hero=db.load(login,slot);
   hero.info=learn({...hero.info,hp:50});
   db.save(hero);
   return world.join(name,hero);
 });
 const post=async(path,player,seq,cmd={})=>{
   const r=await fetch(base+path,{method:'POST',headers:{'Content-Type':'application/json'},
     body:JSON.stringify({token:player.token,seq,...cmd})});
   assert.equal(r.status,200);
   return r.json();
 };
 const client=receiver();
 async function sync(seq,cmd,reason){
   const packet=await post('sync?frame='+client.ack,a,seq,cmd);
   assert.deepEqual(packet.castResult,reason===undefined?undefined:{seq,ok:!reason,reason});
   const s=client.read(packet);
   assert(!Object.hasOwn(s,'castResult'));
   return s;
 }
 await sync(1,{social:{type:'meetInvite',peer:b.id,group:null}});
 const guest=await post('sync',b,1);
 const joined=await post('sync',b,2,{social:{type:'join',key:guest.social.invite.key}});
 const group=joined.social.party.id;
 const mend=cast('mend',{group,ally:b.id});
 const healed=await sync(2,mend,'');
 assert.equal(healed.progress.mp,34);
 assert.equal(healed.partyVitals[1].hp,76);
 assert.equal((await post('sync',b,3)).castResult,undefined);
 await sync(2,mend,'คำสั่งซ้ำหรือเก่าเกินไป');
 await sync(3,mend,'สกิลกำลังฟื้น');
 await sync(4,cast('bloom',{group:'private-value'}),'ตรวจสอบปาร์ตี้อีกครั้ง');
 await sync(5,cast('bloom',{group}),'');
 await sync(6,{...cast('spark'),targetLife:22,target:0},'เป้าเดิมใช้ไม่ได้แล้ว · เลือกเป้าใหม่');
 const hit=await sync(7,cast('spark'),'');
 assert.equal(hit.monster.hp,44);
 const after=await sync(8);
 assert.equal(after.progress.mp,18);
 await sync(9,{...cast('leaf'),hunt:{type:'clear'}},'กำลังจัดการเป้าปาร์ตี้');
 await sync(10,cast('leaf'),'');
 const lost=await post('sync?frame='+client.ack,a,11,cast('rush'));
 assert.deepEqual(lost.castResult,{seq:11,ok:false,reason:'เข้าใกล้เป้าหมายอีกนิด'});
 await sync(12); // lost prior reply forces a new baseline
 assert.equal((await post('sync',a,'bad-sequence',cast('leaf'))).castResult,undefined);
 assert.deepEqual(await post('input',a,13,cast('leaf')),{ok:true});
 const state=await fetch(base+'state',{headers:{Authorization:'Bearer '+a.token}});
 assert.equal((await state.json()).castResult,undefined);
});

function fixture({save,hp=50,mp=40,int=0}={}){
 const w=createWorld(save,()=>.9);
 const info=learn({...fresh(),hp,mp});
 info.stats.INT=int;
 const a=w.join('ดาว',{id:'a',info}),b=w.join('เมฆ',{id:'b',info:{...fresh(),hp:50}});
 let seq=0,now=Date.now();
 const read=(p=a)=>w.state(p.token,now);
 const send=(cmd,p=a,report)=>assert.equal(w.input(p.token,{seq:++seq,...cmd},now,report),true);
 send({social:{type:'meetInvite',peer:b.id,group:null}});
 send({social:{type:'join',key:read(b).social.invite.key}},b);
 const group=read().social.party.id;
 function check(cmd,reason){
   const receipts=[];
   send(cmd,a,r=>receipts.push(r));
   assert.deepEqual(receipts,[reason]);
 }
 return {group,check,read,send};
}

test('cast rejections reflect current skill validation, priorities and practice restrictions',()=>{
 const {group,check,send}=fixture({mp:5});
 check(cast('spark'),'MP ไม่พอ · กลับเมืองเพื่อพัก');
 check(cast('wave'),'ต้องถือดาบ');
 check(cast('mend',{group,ally:'b'}),'MP ไม่พอ · กลับเมืองเพื่อพัก');
 check({...cast('spark'),travel:'meadow'},'กำลังเปลี่ยนแผนที่');
 check({...cast('spark'),target:-1},'เลือกเป้าหมายใหม่');
 send({travel:'field'});
 send({skill:{type:'practice',group,enabled:true}});
 send({skill:{type:'drill',group,status:'silence'}});
 check(cast('mend',{group,practice:true,ally:'b'}),'ติดใบ้ · ยังโจมตีปกติได้');
 send({skill:{type:'drill',group,status:'stun'}});
 check(cast('bloom',{group,practice:true}),'ติดสตัน · รอให้หายหรือให้เพื่อนชำระล้าง');
});

test('failed persistence never confirms instant, group or lethal casts, even on retries',()=>{
 let fail=true;
 const save=()=>{if(fail)throw Error('private storage detail')};
 const {group,check,read}=fixture({save,int:50});
 check(cast('leaf'),'บันทึกการใช้สกิลไม่ได้');
 check(cast('bloom',{group}),'บันทึกสกิลทีมไม่ได้ · ลองใหม่อีกครั้ง');
 check(cast('spark'),'บันทึกรางวัลไม่ได้');
 assert.equal(read().monster.hp,60);
 assert.equal(read().progress.mp,40);
 assert.deepEqual(read().partyVitals.map(p=>p.hp),[50,50]);
 fail=false;
 check(cast('spark'));
 assert.equal(read().monster.hp,0);
 assert.equal(read().progress.mp,34);
 const ordinary=fixture({save:()=>{throw Error('write failed')}});
 ordinary.check(cast('spark'),'บันทึกการใช้สกิลไม่ได้');
 assert.equal(ordinary.read().monster.hp,60);
});
