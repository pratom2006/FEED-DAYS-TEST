import test from 'node:test';
import assert from 'node:assert/strict';
import {ailmentMotion} from './public/ailment-motion.js';

const self={id:'A',x:270,y:230},friend={...self,id:'B'};
const scene=(own,peer,map='field')=>({self:self.id,world:{map},players:[self,friend],
 progress:{ailments:own},partyVitals:[{id:'A',map,ailments:{poison:9}},{id:'B',map,ailments:peer}]});
function paint(r,now,mode='full',players=[self,friend],{recommended,layout,obstacles,left=0,top=0}={}){
 const digits=[],stack=[],marks=[],crosses=[];
 let tx=0,ty=0;
 const g=new Proxy({globalAlpha:1,
   save(){stack.push([this.globalAlpha,tx,ty])},restore(){[this.globalAlpha,tx,ty]=stack.pop()},
   fill(){if(this.fillStyle==='#ffcf45')crosses.push([tx,ty])},
   fillText(text,x,y){digits.push({text,x:x+tx,y:y+ty})},translate(x,y){tx+=x;ty+=y;marks.push([x,y])}
 },{get:(o,k)=>o[k]??(()=>{})});
 r.frame(now,recommended);
 for(const p of players)r.body(g,p,p.x,p.y,mode);
 const body=marks.length;
 r.counters(g,left,top,960,640,layout,obstacles);
 r.paintHearts(g);
 assert.equal(stack.length,0);
 return {digits,body,marks,crosses};
}
test('only the recommended visible ally gets a Mend marker at the rendered saddle position',()=>{
 const r=ailmentMotion(),s=scene(),rider={...friend,x:320,y:290,pet:'ม้า'};
 Object.assign(s.partyVitals[1],{hp:15,maxHP:100});
 r.sync(s);
 for(const mode of ['full','auto','light','off']){
   const mark=(recommended,players=[self,rider])=>paint(r,0,mode,players,{recommended}).crosses;
   assert.deepEqual(mark('B'),[[320,209]]);
   assert.equal(r.active(),false);
   assert.notEqual(r.avoid(320,215,0,10),215);
   const c={id:'C',x:610.7,y:362.1};
   assert.deepEqual(mark('C',[self,rider,c]),[[611,281]]);
   assert.deepEqual(mark('B',[self]),[]);
   assert.deepEqual(mark('B',[{...rider,x:-1}]),[]);
   assert.deepEqual(mark('A'),[]);
   assert.deepEqual(mark(null),[]);
   assert.equal(r.avoid(320,215,0,10),215);
 }
});
test('Mend leaves the boss reticle, critical heart and timers in their original positions',()=>{
 const r=ailmentMotion(),s=markedMeadow(),players=[self,{...friend,x:620,y:320}];
 Object.assign(s.partyVitals[1],{hp:14,maxHP:100,ailments:{poison:4}});
 r.sync(s);
 const plain=paint(r,0,'off',players),withMark=paint(r,0,'off',players,{recommended:'B'});
 assert.deepEqual(withMark.digits,plain.digits);
 assert.deepEqual(withMark.marks.slice(0,-1),plain.marks);
 assert.equal(withMark.crosses.length,1);
 const [[x,y]]=withMark.crosses;
 for(const [u,v] of plain.marks)assert.ok(Math.abs(x-u)>=34||Math.abs(y-v)>=32);
 for(const d of plain.digits)assert.ok(Math.abs(x-d.x+9)>=38||Math.abs(y-d.y+5)>=32);
 assert.equal(r.active(),false);
});
test('Mend avoids HUD in camera space and names and monsters in world space, falling back to the party row',()=>{
 const r=ailmentMotion(),players=[{...friend,x:580,y:246}];
 r.sync(scene());
 const mark=(boxes=[],obstacles=[])=>paint(r,0,'off',players,
   {recommended:'B',left:50,top:30,layout:{boxes},obstacles}).crosses;
 assert.deepEqual(mark(),[[580,165]]);
 const hud=[{left:528,right:540,top:125,bottom:140}];
 assert.deepEqual(mark(hud),[[544,165]]);
 const name={x:466,half:80,top:161,bottom:183};
 assert.deepEqual(mark(hud,[name]),[[616,165]]);
 const enemy={x:630,half:48,top:95,bottom:210};
 assert.deepEqual(mark(hud,[name,enemy]),[[544,139]]);
 assert.deepEqual(mark([{left:0,right:960,top:0,bottom:640}]),[]);
 assert.deepEqual(mark(),[[580,165]]);
});
test('critical hearts use the visible rider position and share space with boss, damage and condition cues',()=>{
 const r=ailmentMotion(),s=markedMeadow();
 Object.assign(s.partyVitals[0],{hp:1,maxHP:100});
 Object.assign(s.partyVitals[1],{hp:14,maxHP:100,ailments:{poison:3}});
 const rider={...friend,x:620,y:320,pet:'ม้า'};
 r.sync(s);
 const {marks,digits}=paint(r,0,'off',[self,rider]);
 const [x,y]=marks.at(-1);
 assert.ok(Math.abs(x-rider.x)<=40&&y<=rider.y-70);
 assert.notDeepEqual(marks[0],[x,y]);
 assert.equal(digits.length,1);
 assert.ok(Math.abs(digits[0].y-5-y)>=25||Math.abs(digits[0].x-x)>30);
 assert.notEqual(r.avoid(x,y+6,0,16),y+6);
 assert.equal(r.active(),false);
 s.partyVitals[1].hp=15;
 assert.ok(r.sync(s));
 assert.equal(paint(r,100,'off',[self,rider]).marks.length,marks.length-1);
});

test('four critical allies against a top corner keep separate in-bounds hearts with effects off',()=>{
 for(const center of [20,450,905]){
   const r=ailmentMotion(),s=scene();
   const group=[-19,0,19,40].map((offset,i)=>({id:'peer'+i,x:center+offset,y:31+i}));
   s.players=[self,...group];s.partyVitals=s.players.map(p=>({id:p.id,map:'field',hp:1,maxHP:100}));
   r.sync(s);
   const {marks}=paint(r,0,'off',s.players);
   assert.equal(marks.length,4);
   for(const [i,[x,y]] of marks.entries()){
     assert.ok(x>=16&&x<=944&&y>=14&&y<=626);
     for(const [u,v] of marks.slice(0,i))assert.ok(Math.abs(x-u)>=32||Math.abs(y-v)>=28);
   }
 }
});
test('the authoritative clock wins, never restarts on a smaller value or expires from elapsed browser time',()=>{
 const r=ailmentMotion(),s=scene({poison:6});
 assert.ok(r.sync(s));
 assert.deepEqual(paint(r,3200).digits.map(x=>x.text),['6']);
 assert.ok(r.active());
 assert.equal(r.sync(s),false);
 r.sync(scene({poison:5}));paint(r,3900);assert.ok(!r.active());
 assert.equal(paint(r,13000).digits[0].text,'5');
 r.sync(scene({poison:6}));paint(r,13100);assert.ok(r.active());
 assert.ok(r.sync(scene()));assert.deepEqual(paint(r,13200).digits,[]);
});
test('the party sees all five independent clocks in order and one body cue, even on a shared square',()=>{
 const r=ailmentMotion(),all={slow:3,poison:6,silence:4,root:1,stun:2};
 const s=scene(all,{poison:5}),before=structuredClone(s);
 r.sync(s);
 const {digits}=paint(r,100);
 assert.deepEqual(digits.map(x=>x.text),['2','1','4','3','6','5']);
 assert.ok(digits[5].y<=digits[0].y-25);
 assert.equal(new Set(digits.slice(0,5).map(x=>x.x)).size,5);
 assert.deepEqual(s,before);
 r.sync(scene({poison:4}));paint(r,250);assert.ok(!r.active());
 const {body}=paint(r,350,'off');
 assert.equal(body,0);
 assert.equal(paint(r,360,'off').digits.length,1);
});
test('hidden tabs, map changes, leaving vision and unrelated players cannot create countdowns',()=>{
 const r=ailmentMotion(),s=scene(undefined,{stun:2});
 r.sync(s,true);r.sync(s);
 assert.equal(paint(r,100,'light').body,0);assert.ok(!r.active());
 assert.equal(paint(r,110).digits.length,1);assert.ok(!r.active());
 assert.ok(r.sync({...s,players:[self]}));assert.equal(paint(r,120).digits.length,0);
 r.sync({...s,partyVitals:null});assert.equal(paint(r,130).digits.length,0);
 r.sync({...s,world:{map:'meadow'}});assert.equal(paint(r,140).digits.length,0);
 r.sync(scene({root:3},undefined,'town'));assert.equal(paint(r,150).digits.length,0);
 r.sync(scene({unknown:3,slow:0,stun:-1,silence:'5'}));assert.equal(paint(r,160).digits.length,0);
});
test('edge counters stay in view and leave room for the damage label',()=>{
 for(const x of [12,940])for(const y of [28,617]){
  const r=ailmentMotion();r.sync(scene({root:4,stun:2,poison:5}));
  const {digits}=paint(r,50,'full',[{...self,x,y}]);
  assert.equal(digits.length,3);
  for(const d of digits){
   assert.ok(d.x>=15&&d.x<=950&&d.y>=16&&d.y<636);
   assert.ok(Math.abs(r.avoid(d.x,d.y,0,26)-d.y)>=22);
  }
 }
});
test('buff timers use server values and ignore unrelated vitals without animating a still player',()=>{
 const r=ailmentMotion(),s=scene();
 const v=s.partyVitals[0];
 Object.assign(v,{shield:[17,12],rally:[5,15],ward:[4,14],renew:[5,9],spring:[2,7]});
 assert.ok(r.sync(s));
 const expected=['17','12','15','14','9','7'];
 assert.deepEqual(paint(r,100).digits.map(d=>d.text),expected);
 assert.equal(r.active(),false);
 const next=structuredClone(s);
 Object.assign(next.partyVitals[0],{hp:25,mp:3});
 assert.equal(r.sync(next),false);
 assert.deepEqual(paint(r,47000,'off').digits.map(d=>d.text),expected);
 assert.equal(r.active(),false);
 assert.ok(r.sync({...next,partyVitals:null}));
 assert.deepEqual(paint(r,47010).digits,[]);
});
test('all ten effects fit for two stacked heroes at each corner including a mounted ally',()=>{
 const all={stun:2,root:4,silence:5,slow:3,poison:1};
 const r=ailmentMotion(),s=scene(all,all);
 for(const v of s.partyVitals)Object.assign(v,{shield:[18,12],rally:[5,15],ward:[4,13],renew:[5,10],spring:[2,9]});
 r.sync(s);
 for(const x of [8,951])for(const y of [21,230,627]){
  const {digits}=paint(r,50,'off',[{...self,x,y},{...friend,x,y,pet:'ม้า'}]);
  assert.equal(digits.length,22);
  for(const d of digits)assert.ok(d.x>=10&&d.x<=950&&d.y>=16&&d.y<636);
  const rows=[...new Set(digits.map(d=>d.y))].sort((a,b)=>a-b);
  assert.equal(rows.length,4);
  for(let i=1;i<rows.length;i++)assert.ok(rows[i]-rows[i-1]>=25);
  if(y===230){
   assert.ok(digits[0].y<self.y);
   assert.ok(digits[10].y>self.y);
   assert.ok(digits[16].y>self.y+60);
  }
 }
});
test('a friendly shield does not cover the face of a party member directly below it',()=>{
 const r=ailmentMotion(),s=scene();
 s.partyVitals[0].shield=[18,11];s.partyVitals[1].ward=[5,12];
 r.sync(s);
 const peer={...friend,y:self.y+65};
 const {digits}=paint(r,90,'off',[self,peer]);
 assert.equal(digits.length,3);
 for(const d of digits)for(const p of [self,peer])assert.ok(d.y-5<=p.y-70||d.y-5>=p.y+32);
});
test('invalid amounts, expired entries and cross-map party buffs never become icons',()=>{
 const r=ailmentMotion(),s=scene();
 Object.assign(s.partyVitals[0],{shield:[0,11],rally:[5,0],ward:['4',11],renew:[5],spring:[2,1.5]});
 Object.assign(s.partyVitals[1],{map:'meadow',ward:[4,10]});
 r.sync(s);
 assert.deepEqual(paint(r,100).digits,[]);
});
function markedMeadow(){
 const s=scene(undefined,undefined,'meadow');
 s.players=[self,{...friend,name:'ฟ้า'}];
 s.partyVitals[1].hp=90;
 return {...s,bossState:[410,310,500,0],bossTarget:'B'};
}
test('target follows the rendered rider, settles once and stays locked through the dash',()=>{
 const r=ailmentMotion(),s=markedMeadow();
 assert.ok(r.sync(s));assert.equal(r.targetLabel(),'เล็ง ฟ้า');
 const rider={...friend,x:423,y:301,pet:'ม้า'};
 assert.deepEqual(paint(r,50,'full',[self,rider]).marks,[[423,223]]);
 assert.ok(r.active());
 s.partyVitals[1].hp=80;
 assert.equal(r.sync(s),false);
 assert.deepEqual(paint(r,410,'full',[self,{...rider,x:452}]).marks,[[452,223]]);
 assert.equal(r.active(),false);
 assert.ok(r.sync({...s,bossWarning:{kind:'charge'}}));
 assert.equal(r.targetLabel(),'ล็อก ฟ้า');
 assert.equal(r.sync({...s,bossImpact:{kind:'charge'}}),false);
 assert.deepEqual(paint(r,420,'off').marks,[[270,152]]);
 assert.equal(r.active(),false);
 assert.ok(r.sync({...s,bossStagger:{left:2000}}));
 assert.equal(r.targetLabel(),'');
 assert.deepEqual(paint(r,450).marks,[]);
});
test('hidden screens, lost party membership, lost vision and a dead boss each remove the reticle',()=>{
 const s=markedMeadow(),r=ailmentMotion();
 for(const delta of [{partyVitals:null},{players:[self]},{bossState:[410,310,0,60]},
   {bossTarget:null},{world:{map:'town'}},{partyVitals:[{...s.partyVitals[1],hp:0}]}]){
   assert.ok(r.sync(s));
   assert.ok(r.sync({...s,...delta}));
   assert.deepEqual(paint(r,200).marks,[]);
   assert.equal(r.targetLabel(),'');
 }
 r.sync(s);assert.ok(r.sync(s,true));
 assert.equal(r.targetLabel(),'');
 assert.ok(r.sync({...s,partyVitals:null,bossTarget:self.id}));
 assert.equal(r.targetLabel(),'เล็งคุณ');
});
test('the static marker stays on screen, with space for timers and damage text',()=>{
 const r=ailmentMotion(),s=markedMeadow();
 s.bossTarget=self.id;s.progress.ailments={poison:5};
 s.partyVitals[0].shield=[18,12];
 r.sync(s);
 for(const x of [8,370,951])for(const y of [12,97,98,240,626]){
   const {digits,marks}=paint(r,10,'off',[{...self,x,y}]);
   const [cx,cy]=marks[0];
   assert.ok(cx>=20&&cx<=940&&cy>=20&&cy<=620);
   assert.equal(digits.length,3);
   for(const d of digits)assert.ok(Math.abs(d.y-5-cy)>=25||Math.abs(d.x-cx)>26);
   assert.ok(Math.abs(r.avoid(cx,cy+6,0,20)-6-cy)>=23);
   assert.equal(r.active(),false);
 }
});

test('a slowed teammate avoids a skill panel in camera space without losing a tick',()=>{
 const r=ailmentMotion(),s=scene(null,{slow:3});
 const left=212,top=75,p={...friend,x:left+642,y:top+396};
 const args={left,top,layout:{boxes:[{left:644,right:872,top:434,bottom:532}]},
   obstacles:[{x:p.x,half:60,top:p.y-170,bottom:p.y-38}]};
 r.sync(s);
 assert.ok(r.hasMarkers());
 for(const time of [0,170,2000]){
   const {digits}=paint(r,time,'off',[p],args);
   assert.equal(digits.length,1);
   const d=digits[0],x=d.x-9,y=d.y-5;
   assert.equal(d.text,'3');
   assert.ok(x+20<=left+644&&y>p.y);
   assert.ok(Math.abs(p.x-x)<40);
 }
 const blocked={...args,layout:{boxes:[{left:0,right:960,top:0,bottom:640}]}};
 assert.deepEqual(paint(r,2200,'off',[p],blocked).digits,[]);
 assert.equal(paint(r,2300,'off',[p],args).digits[0].text,'3');
 r.sync(scene());assert.ok(!r.hasMarkers());
});

test('buffs wrap as one group in a narrow opening without dropping shield points',()=>{
 const r=ailmentMotion(),s=scene();
 Object.assign(s.partyVitals[1],{shield:[18,11],rally:[5,12],ward:[4,13]});
 r.sync(s);
 const layout={boxes:[{left:0,right:221,top:0,bottom:640},{left:319,right:960,top:0,bottom:640}]};
 const {digits}=paint(r,10,'off',[friend],{layout});
 assert.deepEqual(digits.map(d=>d.text),['18','11','12','13']);
 assert.ok(digits.every(d=>d.x>=221&&d.x<=319));
 assert.equal(digits[0].y,digits[1].y);
 assert.equal(digits[2].y,digits[0].y+26);
 assert.equal(digits[3].y,digits[2].y);
});

test('crowded hearts, conditions and buffs share free bands around a boss and HUD',()=>{
 const r=ailmentMotion(),s=scene({slow:3},{root:2});
 Object.assign(s.partyVitals[1],{hp:10,maxHP:100,ward:[3,12]});
 const players=[{...self,x:455,y:330},{...friend,x:465,y:330}];
 const boss={x:457,half:80,top:182,bottom:267};
 const layout={boxes:[{left:0,right:310,top:0,bottom:640},{left:440,right:960,top:350,bottom:430}]};
 r.sync(s);
 const {digits,marks}=paint(r,20,'off',players,{layout,obstacles:[boss]});
 assert.deepEqual(digits.map(d=>d.text),['3','2','12']);
 const boxes=digits.map((d,i)=>[d.x-(i===2?8:9),d.y-5,20]);
 boxes.push([...marks.at(-1),16]);
 for(const [i,[x,y,half]] of boxes.entries()){
   assert.ok(x-half>310);
   assert.ok(x+half<=440||y+13<=350||y-13>=430);
   assert.ok(Math.abs(x-boss.x)>=half+boss.half||y+13<=boss.top||y-13>=boss.bottom);
   for(const [a,b,w] of boxes.slice(0,i))assert.ok(Math.abs(x-a)>=w+half||Math.abs(y-b)>=25);
 }
});

test('timer tiles move without repainting but refresh on server ticks, absorption and wrapping',()=>{
 const r=ailmentMotion(),s=scene(null,{slow:3});
 Object.assign(s.partyVitals[1],{shield:[18,11],rally:[5,12],ward:[4,13]});
 const writes=[],draws=[],tiles=[];
 const ownerDocument={createElement(tag){
   assert.equal(tag,'canvas');
   const ctx=new Proxy({fillText(value){writes.push(value)}},{get:(o,k)=>o[k]??(()=>{})});
   const tile={getContext:()=>ctx};
   tiles.push(tile);return tile;
 }};
 const g={canvas:{ownerDocument},save(){},restore(){},drawImage(tile,x,y){draws.push([tile,x,y])}};
 function draw(x=270,boxes=[]){
   r.frame(100);r.body(g,friend,x,230,'off');
   r.counters(g,0,0,960,640,{boxes});
 }
 r.sync(s);draw();
 assert.deepEqual(writes,['3','18','11','12','13']);
 writes.length=0;draw(280);
 assert.equal(draws.length,4);
 assert.equal(draws[2][1]-draws[0][1],10);
 assert.deepEqual(writes,[]);
 const narrow=[{left:0,right:221,top:0,bottom:640},{left:319,right:960,top:0,bottom:640}];
 draw(270,narrow);
 assert.deepEqual(writes,['18','11','12','13']);
 assert.equal(draws.at(-1)[0].height,52);
 writes.length=0;
 const updated=structuredClone(s);
 updated.partyVitals[1].shield=[9,11];
 updated.partyVitals[1].ailments.slow=2;
 r.sync(updated);draw();
 assert.deepEqual(writes,['2','9','11','12','13']);
 assert.equal(draws.at(-1)[0].height,26);
 assert.equal(tiles.length,2);
 r.sync(scene());draw();
 assert.equal(draws.length,8);
});
