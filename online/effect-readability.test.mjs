import {supportMotion} from './public/support-motion.js';
import {supportKeys} from './public/wire.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {bossMotion} from './public/boss-motion.js';
import {ailmentMotion} from './public/ailment-motion.js';
import {supportTargets} from './public/support-ready.js';
import {paintAreaBadge,paintPartyGuide,paintPartyMarker} from './public/area-guide.js';

// Capture the same canvas commands on either side of a quality change.
// Include alpha, transforms and clip regions so a faded or shifted layer fails.
function trace(paint){
 const ops=[],stack=[];
 const g={
  globalAlpha:1,lineWidth:1,fillStyle:'#000',strokeStyle:'#000',font:'10px sans-serif',
  lineJoin:'miter',lineCap:'butt',textAlign:'start',textBaseline:'alphabetic',
  save(){stack.push({...this});ops.push(['save'])},
  restore(){assert.ok(stack.length);Object.assign(this,stack.pop());ops.push(['restore'])},
  stroke(){ops.push(['stroke',this.strokeStyle,this.lineWidth,this.globalAlpha,this.lineJoin,this.lineCap])},
  fill(){ops.push(['fill',this.fillStyle,this.globalAlpha])},
  fillRect(...args){ops.push(['fillRect',this.fillStyle,...args,this.globalAlpha])},
  fillText(...args){ops.push(['text',this.fillStyle,...args,this.globalAlpha,this.font,this.textAlign,this.textBaseline])}
 };
 for(const op of ['beginPath','closePath','moveTo','lineTo','quadraticCurveTo','ellipse',
                  'rect','clip','translate','scale','rotate']){
  g[op]=(...args)=>ops.push([op,...args]);
 }
 paint(g,ops);
 assert.equal(stack.length,0);
 return ops;
}
function luminance(color){
 assert.match(color,/^#[\da-f]{6}$/i);
 const [r,g,b]=color.slice(1).match(/../g).map(hex=>{
  const c=parseInt(hex,16)/255;
  return c<=.04045?c/12.92:((c+.055)/1.055)**2.4;
 });
 return .2126*r+.7152*g+.0722*b;
}
const contrast=(ink,base)=>(luminance(ink)+.05)/(luminance(base)+.05);
const world={map:'meadow',width:1920,height:1280};
const shapes=[
 {radius:76},
 {kind:'moon',inner:76,radius:168},
 {kind:'charge',tx:520,ty:460,radius:32}
];
for(const shape of shapes)test((shape.kind??'stomp')+' keeps the automatic warning intact while impact detail drops',()=>{
 const boss=bossMotion(),body={world,bossState:[400,300,600,0]};
 const cue={id:7,x:400,y:300,...shape};
 const draw=(time,...modes)=>trace(g=>boss.ground(g,time,...modes));
 const tints=[];
 for(const inside of [false,true]){
  boss.sync({...body,bossWarning:{...cue,inside,duration:1400,left:950}},false,0,100);
  // At the halfway point and again in the final 200 ms, while the timer is live.
  for(const time of [200,700]){
   const normal=draw(time,'auto'),reduced=draw(time,'light','auto');
   assert.deepEqual(reduced,normal);
   assert.ok(draw(time,'light').length<normal.length);
   assert.equal(boss.warningTenths(time),(900-time)/100);
   assert.equal(boss.label(time).startsWith('⚠'),inside);
   assert.deepEqual(reduced.find(([op])=>op==='translate'),['translate',400,314]);
   const rings=reduced.filter(([op])=>op==='ellipse');
   if(shape.kind==='charge'){
    assert.equal(reduced.find(([op])=>op==='rotate')[1],Math.atan2(160,120));
    assert.deepEqual(rings[0].slice(1,5),[200,0,32,32]);
    assert.deepEqual(rings[1].slice(1,5),[0,0,32,32]);
    assert.equal(rings[2][1],200*(1-(900-time)/1400));
   }else if(shape.kind==='moon'){
    assert.deepEqual(rings[0].slice(1,5),[0,0,122,122]);
    assert.equal(reduced.find(([op])=>op==='stroke')[2],92);
    assert.deepEqual(rings.slice(-2).map(r=>r[3]),[76,168]);
   }else assert.deepEqual(rings[0].slice(1,5),[0,0,76,76]);
   const strokes=reduced.filter(([op])=>op==='stroke');
   const rim=strokes.findIndex(([,color])=>color===(shape.kind==='charge'?'#ff8d50':'#ff6860'));
   assert.ok(rim>0);
   const edge=strokes[rim-1],line=strokes[rim];
   assert.ok(edge[2]>line[2]&&line[2]>=3&&edge[3]===1&&line[3]===1);
   assert.ok(contrast(line[1],edge[1])>=3);
   if(time===200){
    const tint=reduced.find(([op])=>op===(shape.kind==='moon'?'stroke':'fill'));
    tints.push(parseInt(tint[1].slice(7),16));
   }
  }
 }
 assert.ok(tints[1]>tints[0]&&tints[0]>0,'stronger danger tint inside');
 boss.sync({...body,bossImpact:{...cue,age:80,duration:400}},false,900);
 const impact=draw(900,'light','auto');
 assert.ok(impact.length>0&&impact.length<draw(900,'auto').length);
 assert.deepEqual(impact,draw(900,'light'));
});

test('stacked Bloom previews retain the 15% boundary, striped HP, counters and hearts across a quality switch',()=>{
 const players=[0,-30,-8,12,32].map((dx,i)=>({id:'p'+i,x:540+dx,y:400}));
 const partyVitals=[100,4,5,66,97].map((hp,i)=>({id:players[i].id,hp,maxHP:100,map:world.map}));
 partyVitals[1].ailments={poison:4};
 const s={world,players,self:'p0',partyVitals,compass:[0,1,1,1,1],progress:{hp:100,mp:50}};
 const skill={key:'bloom',target:'party',amount:10,mp:5};
 const guide={key:skill.key,radius:250,...supportTargets(s,{id:'team',members:players},skill)};
 const conditions=ailmentMotion(),layout={boxes:[],scale:1.25};
 conditions.sync(s);
 function frame(mode){
  return trace((g,ops)=>{
   conditions.frame(200);
   const note=paintPartyGuide(g,guide,players[0],0,0,1080,810);
   for(const p of players){
    if(guide.ids.includes(p.id))paintPartyMarker(g,guide,p);
    conditions.body(g,p,p.x,p.y,mode);
    note.avoid.push(p);
   }
   // The poison particles are optional. The timer, HP overlays and hearts are not.
   assert.equal(conditions.active(),mode==='auto');
   ops.length=0;
   conditions.counters(g,0,0,1080,810,layout,note.obstacles);
   paintAreaBadge(g,note,layout,conditions.avoid);
   conditions.paintHearts(g);
  });
 }
 const normal=frame('auto'),light=frame('light');
 assert.deepEqual(light,normal);
 assert.deepEqual(frame('auto'),normal);
 const labels=light.filter(([op])=>op==='text').map(op=>op[2]);
 assert.ok(labels.includes('4')&&labels.includes('ยังวิกฤต 1 คน'));
 assert.deepEqual(labels.filter(t=>t.endsWith('%')),['ยังวิกฤต 14%']);
 assert.equal(light.filter(([op,c])=>op==='fill'&&c==='#f53256').length,2);
 const warning=light.findIndex(([op,,t])=>op==='text'&&t==='ยังวิกฤต 14%');
 const backdrop=light.slice(0,warning).findLast(([op])=>op==='fill');
 assert.equal(light[warning][5],1);
 assert.equal(backdrop[2],1);
 assert.ok(contrast(light[warning][1],backdrop[1])>=4.5);
 const rects=c=>light.filter(([op,color])=>op==='fillRect'&&color===c);
 const bases=rects('#255354'),current=rects('#29ca92'),gains=rects('#c0ffe1');
 assert.equal(bases.length,4);
 assert.deepEqual(light.filter(([op])=>op==='rect').map(r=>r.slice(1)),gains.map(r=>r.slice(2,6)));
 assert.equal(light.filter(([op])=>op==='clip').length,4);
 assert.equal(light.filter(([op,c])=>op==='stroke'&&c==='#37b48c').length,4);
 for(const [i,base] of bases.entries()){
  const gain=gains[i],hp=current[i],width=base[4];
  assert.ok(width>0&&[gain,hp,base].every(rect=>rect[6]===1&&rect[3]===base[3]&&rect[5]===base[5]));
  assert.ok(contrast(gain[1],base[1])>=3&&contrast(hp[1],base[1])>=3);
  assert.ok(Math.abs(gain[2]-hp[2]-hp[4])<1e-8);
  assert.equal(Math.round(100*hp[4]/width),partyVitals[i+1].hp);
  assert.equal(Math.round(100*gain[4]/width),i===3?3:10);
 }
});

test('one five-recipient Bloom keeps all credit anchors while dropping decorative paint calls',t=>{
 const fx=supportMotion(),code=supportKeys.indexOf('bloom');
 const team=Array.from({length:5},(_,id)=>({id:'p'+id,x:200+id*55,y:260+id*4}));
 const floating=team.map(p=>({start:100,support:fx.receive('heal',code,p.id)}));
 function render(mode){
   fx.frame(floating,310,team[0].id,mode);
   const ops=trace(g=>{
     for(const p of team)for(const layer of ['ground','aura'])fx.paint(g,p,p.x,p.y,mode,layer);
   });
   assert.deepEqual(floating.map(f=>{
     const {recipient,visible,x,y}=f.support;
     assert.equal(visible,true);
     return {id:recipient,x,y};
   }),team);
   return ops.filter(([name])=>name==='fill'||name==='stroke').length;
 }
 const normal=render('auto'),reduced=render('light');
 assert.ok(reduced>0&&reduced<normal);
 assert.deepEqual(floating.filter(f=>f.support.show).map(f=>f.support.recipient),['p0']);
 assert.equal(render('auto'),normal);
 t.diagnostic('Bloom decorations, fill + stroke calls per frame: '+normal+' normal, '+reduced+' light');
});
