/* FEED DAYS: opt-in V7 head review; temporary body; no save changes. */
(function install(w,c,ImageCtor,enabledByURL,clock){
  "use strict";
  if(!enabledByURL)return;
  const legacy={draw:w.fdEastDraw,motion:w.fdEastMotion,start:w.fdStartSwordAttack,cancel:w.fdCancelSwordAttack};
  if(typeof legacy.draw!=="function"||typeof legacy.motion!=="function")return;
  const head=new ImageCtor(),hair=new ImageCtor();
  head.src="./assets/characters/modular/male-head-v7/head_atlas.png";
  hair.src="./assets/characters/modular/male-head-v7/hair_atlas.png";
  const ready=im=>im.complete&&im.naturalWidth===768&&im.naturalHeight===96;
  const facing=(dx,dy)=>(Math.round(Math.atan2(dy,dx)/(Math.PI/4))+8)%8;
  let owner=null,map=null,dir=0,moving=false,elapsed=0,attack=null,enabled=true;
  function sync(ch){if(owner!==ch||map!==ch.map){owner=ch;map=ch.map;dir=0;moving=false;elapsed=0;attack=null;}}
  w.fdEastMotion=function(ch,dx,dy,dt){const result=legacy.motion.apply(this,arguments);if(!ch)return result;sync(ch);if(Math.hypot(dx,dy)<=.001){moving=false;elapsed=0;return result;}const next=facing(dx,dy);elapsed=!moving||dir!==next?0:(elapsed+Math.max(0,Math.min(100,Number(dt)||0)))%600;dir=next;moving=true;return result;};
  w.fdStartSwordAttack=function(ch,tx,ty,right,left,now,duration){const result=typeof legacy.start==="function"?legacy.start.apply(this,arguments):false;if(ch&&ch.gender==="male"&&Number.isFinite(now)&&Number.isFinite(duration)&&duration>0){sync(ch);const dx=tx-ch.x,dy=ty-ch.y;attack={dir:Math.hypot(dx,dy)>.001?facing(dx,dy):dir,end:now+duration};}return result;};
  w.fdCancelSwordAttack=function(){attack=null;return typeof legacy.cancel==="function"?legacy.cancel.apply(this,arguments):undefined;};
  function line(x1,y1,x2,y2,color,width){c.strokeStyle=color;c.lineWidth=width;c.lineCap="round";c.beginPath();c.moveTo(x1,y1);c.lineTo(x2,y2);c.stroke();}
  function poly(points,fill,stroke="#49352c"){c.beginPath();points.forEach((p,i)=>i?c.lineTo(p[0],p[1]):c.moveTo(p[0],p[1]));c.closePath();c.fillStyle=fill;c.fill();c.strokeStyle=stroke;c.lineWidth=1;c.stroke();}
  function body(d,phase,right,left,swing){
    const side=d===0||d===4,back=d===5||d===6||d===7,cx=48,hw=side?7:10,gait=[0,2,0,-2][phase];
    for(const k of [-1,1]){const x=cx+k*(side?3.5:5),fy=89+k*gait;line(x,80,x,fy-2,"#bd835e",5);line(x,80,x,fy-2,"#efb68e",3);line(x-2,fy,x+2,fy,"#694832",3);line(x-1,fy-1,x+2,fy-1,"#bd956e",1);}
    poly([[cx-hw+2,77],[cx+hw-2,77],[cx+hw-2,84],[cx+1,84],[cx,81],[cx-1,84],[cx-hw+2,84]],"#343238");
    const armX=[cx-hw-2,cx+hw+2],armY=[78-gait,78+gait],west=d===3||d===4||d===5;
    if(swing)armY[west?0:1]=72;
    for(let i=0;i<2;i++)line(armX[i],70,armX[i],armY[i],"#dfa47d",4);
    poly([[cx-4,65],[cx-hw,67],[cx-hw-3,71],[cx-hw,74],[cx-hw+2,73],[cx-hw+2,79],[cx+hw-2,79],[cx+hw-2,73],[cx+hw,74],[cx+hw+3,71],[cx+hw,67],[cx+4,65]],"#f2f0ed","#8b7b72");
    line(cx,64,cx,67,"#e6af89",6);if(!back)line(cx-3,67,cx+3,67,"#c6bdb6",1);
    function held(i){const x=armX[i],y=armY[i],s=i===0?-1:1;line(x,y,x+s*4,y-(swing?15:9),"#5b5148",4);line(x+s,y-2,x+s*4,y-(swing?15:9),"#d5e5ed",2);line(x-2,y-1,x+2,y-1,"#b48a47",2);}
    if(right)held(west?0:1);if(left)held(west?1:0);
  }
  w.fdHeadV7Trial={get enabled(){return enabled;},setEnabled(v){enabled=!!v;},get ready(){return ready(head)&&ready(hair);}};
  w.fdEastDraw=function(ch,x,y,right,left){
    if(!enabled||!ch||ch.gender!=="male"||ch.riding||!ready(head)||!ready(hair))return legacy.draw.apply(this,arguments);
    sync(ch);if(attack&&clock()>=attack.end)attack=null;
    const d=attack?attack.dir:dir,phase=moving?Math.floor(elapsed/150)%4:0,size=80,top=y+35-size*92/96;
    c.save();try{c.translate(x-size/2,top);c.scale(size/96,size/96);body(d,phase,right,left,!!attack);c.imageSmoothingEnabled=true;c.drawImage(head,d*96,0,96,96,0,0,96,96);c.drawImage(hair,d*96,0,96,96,0,0,96,96);}finally{c.restore();}return true;
  };
})(window,ctx,Image,new URLSearchParams(location.search).get('headv7')==='1',()=>Date.now());
