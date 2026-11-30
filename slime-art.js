/* FEED DAYS: normal blue slime art; leaves gameplay and labels unchanged. */
(()=>{
  'use strict';
  const atlas=new Image();
  atlas.src='./assets/monsters/slime-blue-walk.webp?v=1';
  const states=new WeakMap(), rows=[6,7,0,1,2,3,4,5];
  window.fdSlimeDraw=function(e,ctx){
    if(!atlas.complete||atlas.naturalWidth!==512||atlas.naturalHeight!==1024)return false;
    const now=performance.now();
    let s=states.get(e);
    if(!s){s={x:e.x,y:e.y,row:0,last:now,moved:-Infinity,start:now};states.set(e,s);}
    const dx=e.x-s.x,dy=e.y-s.y;
    if(now-s.last>280){s.moved=-Infinity;s.start=now;}
    else if(dx*dx+dy*dy>.0025){
      if(now-s.moved>200)s.start=now;
      s.row=rows[(Math.round(Math.atan2(dy,dx)*4/Math.PI)+8)%8];
      s.moved=now;
    }
    s.x=e.x;s.y=e.y;s.last=now;
    const fps=typeof perfConfig==='function'&&perfConfig().fps===30?6:8;
    const frame=now-s.moved<=200?Math.floor((now-s.start)*fps/1000)%4:0;
    const size=54;
    ctx.save();ctx.imageSmoothingEnabled=true;
    ctx.drawImage(atlas,frame*128,s.row*128,128,128,e.x-size/2,e.y+17-size*112/128,size,size);
    ctx.restore();return true;
  };
})();
