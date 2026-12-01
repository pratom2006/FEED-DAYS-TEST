/* FEED DAYS: slime and crab companions share the monster atlas and animation code. */
(()=>{
 'use strict';
 const proxies=new WeakMap(),casts=new WeakMap(),falls=[],auras=[];
 const cfg={slime:{name:'สไลม์',scale:.83,rx:15,draw:'fdSlimeDraw',attack:'fdSlimeAttack',snapshot:'fdSlimePetSnapshot',fall:'fdSlimePetRenderFall',color:'#7aefac'},crab:{name:'ปูเวท',scale:.82,rx:28,draw:'fdMagicCrabDraw',attack:'fdMagicCrabAttack',snapshot:'fdCrabPetSnapshot',fall:'fdCrabPetRenderFall',color:'#c18aff'},fox:{name:'จิ้งจอกเวท',scale:1,rx:20,draw:'fdFoxDraw',attack:'fdFoxAttack',snapshot:'fdFoxPetSnapshot',fall:'fdFoxPetRenderFall',color:'#7aefac'},horse:{name:'ม้าผจญภัย',scale:1,rx:22,draw:'fdHorseDraw',attack:'fdHorseAttack',snapshot:'fdHorsePetSnapshot',fall:'fdHorsePetRenderFall',color:'#ffe2a0'},dragon:{name:'ลูกมังกร',scale:1,rx:22,draw:'fdDragonDraw',attack:'fdDragonAttack',snapshot:'fdDragonPetSnapshot',fall:'fdDragonPetRenderFall',color:'#ffcc69'}};
 const config=c=>c&&Object.prototype.hasOwnProperty.call(cfg,c.species)?cfg[c.species]:null;
 function proxy(c,a,owner){
  const k=config(c);if(!k||!a||!owner||!Number.isFinite(a.x)||!Number.isFinite(a.y))return null;
  let e=proxies.get(c);
  if(!e||e.owner!==owner||e.map!==owner.map||Math.hypot(a.x-e.x,a.y-e.y)>90){e={name:k.name,boss:false,id:c.id,owner,map:owner.map,x:a.x,y:a.y};proxies.set(c,e);}
  e.x=a.x;e.y=a.y;return e;
 }
 function scaleAt(g,x,y,k){g.translate(x,y+17);g.scale(k,k);g.translate(-x,-y-17);}
 function ellipse(g,x,y,rx,ry){g.beginPath();g.ellipse(x,y,rx,ry,0,0,Math.PI*2);}
 window.fdSmallPetAttack=(c,a,target,owner)=>{
  const k=config(c),e=proxy(c,a,owner);if(!k||!e||!target)return;
  window[k.attack]?.(e,target);
 };
 window.fdSmallPetCast=(c,a,target,owner,type)=>{
  const k=config(c),e=proxy(c,a,owner);if(!k||!e||!target)return;
  if(type!=='heal'&&type!=='buff')return;
  const now=performance.now();casts.set(c,{start:now,owner,map:owner.map});
  if(auras.length>=8)auras.shift();auras.push({owner,map:owner.map,start:now,type});
 };
 function glow(g,x,y,t,color){
  g.save();g.globalAlpha=.75*(1-t);g.strokeStyle=color;g.lineWidth=2;
  ellipse(g,x,y,13+t*13,4+t*4);g.stroke();
  for(let i=0;i<3;i++){const a=i*Math.PI*2/3+t;const px=x+Math.cos(a)*15,py=y-10-t*18+Math.sin(a)*5;g.beginPath();g.moveTo(px-3,py);g.lineTo(px+3,py);g.moveTo(px,py-3);g.lineTo(px,py+3);g.stroke();}
  g.restore();
 }
 window.fdSmallPetDraw=(c,a,g,owner)=>{
  const k=config(c),e=proxy(c,a,owner);if(!k||!e||typeof window[k.draw]!=='function')return false;
  g.save();scaleAt(g,e.x,e.y,k.scale);
  const ok=window[k.draw](e,g);if(ok&&c.species==='slime'){
   // Slime renderer does not draw its own shadow. Place it behind the sprite.
   // The shadow is drawn in a separate pass before the sprite below.
  }
  g.restore();if(!ok)return false;
  const cast=casts.get(c);if(cast){const t=(performance.now()-cast.start)/600;if(cast.owner!==owner||cast.map!==owner.map||t>=1)casts.delete(c);else if(t>=0)glow(g,e.x,e.y+17,t,k.color);}
  return true;
 };
 // Draw slime shadow before its image, with the same standard opacity.
 const drawBase=window.fdSmallPetDraw;
 window.fdSmallPetDraw=(c,a,g,owner)=>{
  if(c?.species==='slime'&&Number.isFinite(a?.x)&&Number.isFinite(a?.y)){
   g.save();g.fillStyle='rgba(16,37,48,0.25)';ellipse(g,a.x,a.y+17,15*.83,5*.83);g.fill();g.restore();
  }
  return drawBase(c,a,g,owner);
 };
 window.fdSmallPetFall=(c,a,owner)=>{
  const k=config(c),e=proxy(c,a,owner);if(!k||!e||!window[k.snapshot])return;
  const now=performance.now();if(falls.some(d=>d.c===c&&now-d.data.start<d.data.ms*4))return;
  if(falls.length>=8)falls.shift();falls.push({c,k,owner,map:owner.map,data:window[k.snapshot](e)});proxies.delete(c);casts.delete(c);
 };
 window.fdSmallPetDrawEffects=(owner,g,visible,enqueue)=>{
  const now=performance.now();
  for(let i=falls.length-1;i>=0;i--){const d=falls[i],a=d.data;if(d.owner!==owner||d.map!==owner.map||now-a.start>=a.ms*4){falls.splice(i,1);continue;}if(!visible(a.x,a.y,110))continue;const draw=()=>{g.save();scaleAt(g,a.x,a.y,d.k.scale);window[d.k.fall]?.(a,g,now);g.restore();};if(enqueue)enqueue(a.x,a.y,17,draw);else draw();}
  for(let i=auras.length-1;i>=0;i--){const a=auras[i],t=(now-a.start)/650;if(a.owner!==owner||a.map!==owner.map||t>=1){auras.splice(i,1);continue;}if(t>=0&&visible(owner.x,owner.y,70)){const draw=()=>glow(g,owner.x,owner.y+17,t,a.type==='heal'?'#75efac':'#cda1ff');if(enqueue)enqueue(owner.x,owner.y,21,draw);else draw();}}
 };
 window.fdSmallPetClear=()=>{falls.length=0;auras.length=0;};
})();
