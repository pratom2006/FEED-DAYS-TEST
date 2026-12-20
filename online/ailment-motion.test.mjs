import test from 'node:test';
import assert from 'node:assert/strict';
import {ailmentMotion} from './public/ailment-motion.js';

const self={id:'A',x:270,y:230},friend={...self,id:'B'};
const scene=(own,peer,map='field')=>({self:self.id,world:{map},players:[self,friend],
 progress:{ailments:own},partyVitals:[{id:'A',map,ailments:{poison:9}},{id:'B',map,ailments:peer}]});
function paint(r,now,mode='full',players=[self,friend]){
 const digits=[],stack=[],marks=[];
 let tx=0,ty=0;
 const g=new Proxy({globalAlpha:1,
   save(){stack.push([this.globalAlpha,tx,ty])},restore(){[this.globalAlpha,tx,ty]=stack.pop()},
   fillText(text,x,y){digits.push({text,x:x+tx,y:y+ty})},translate(x,y){tx+=x;ty+=y;marks.push([x,y])}
 },{get:(o,k)=>o[k]??(()=>{})});
 r.frame(now);
 for(const p of players)r.body(g,p,p.x,p.y,mode);
 const body=marks.length;
 r.counters(g,0,0,960,640);
 assert.equal(stack.length,0);
 return {digits,body};
}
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
