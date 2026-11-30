/* FEED DAYS: normal blue slime art; leaves gameplay and labels unchanged. */
(()=>{
  'use strict';
  const atlas=new Image();
  atlas.src='./assets/monsters/slime-blue-walk.webp?v=1';
  const states=new WeakMap(), attacks=new WeakMap(), rows=[6,7,0,1,2,3,4,5];
  const direction=(dx,dy)=>rows[(Math.round(Math.atan2(dy,dx)*4/Math.PI)+8)%8];
  // Four attack poses: compress, spring forward, impact, settle. Reuse the walk atlas.
  const poses=[{frame:1,sx:1.13,sy:.82,reach:-2,lift:0},{frame:2,sx:.91,sy:1.13,reach:13,lift:7},{frame:2,sx:1.12,sy:.94,reach:18,lift:2},{frame:3,sx:1.05,sy:.93,reach:5,lift:0}];
  window.fdSlimeAttack=function(e,target){
    if(!e||e.boss||e.name!=='สไลม์'||!target)return;
    const dx=target.x-e.x,dy=target.y-e.y,d=Math.hypot(dx,dy);
    if(!Number.isFinite(d))return;
    const row=d>.01?direction(dx,dy):(states.get(e)?.row??0);
    attacks.set(e,{start:performance.now(),row,ux:d>.01?dx/d:0,uy:d>.01?dy/d:0,reach:Math.min(1,d/32)});
  };
  window.fdSlimeDraw=function(e,ctx){
    if(!atlas.complete||atlas.naturalWidth!==512||atlas.naturalHeight!==1024)return false;
    const now=performance.now();
    let s=states.get(e);
    if(!s){s={x:e.x,y:e.y,row:0,last:now,moved:-Infinity,start:now};states.set(e,s);}
    const dx=e.x-s.x,dy=e.y-s.y;
    if(now-s.last>280){s.moved=-Infinity;s.start=now;}
    else if(dx*dx+dy*dy>.0025){
      if(now-s.moved>200)s.start=now;
      s.row=direction(dx,dy);
      s.moved=now;
    }
    s.x=e.x;s.y=e.y;s.last=now;
    const fps=typeof perfConfig==='function'&&perfConfig().fps===30?6:8;
    let frame=now-s.moved<=200?Math.floor((now-s.start)*fps/1000)%4:0;
    let sx=1,sy=1,ox=0,oy=0;
    const attack=attacks.get(e);
    if(attack){
      const phase=Math.floor((now-attack.start)/100);
      if(phase>=0&&phase<poses.length){
        const pose=poses[phase];s.row=attack.row;frame=pose.frame;sx=pose.sx;sy=pose.sy;
        ox=attack.ux*pose.reach*attack.reach;oy=attack.uy*pose.reach*attack.reach-pose.lift;
      }else{attacks.delete(e);}
    }
    const size=54,w=size*sx,h=size*sy;
    ctx.save();ctx.imageSmoothingEnabled=true;
    ctx.drawImage(atlas,frame*128,s.row*128,128,128,e.x+ox-w/2,e.y+17+oy-h*112/128,w,h);
    ctx.restore();return true;
  };
})();
