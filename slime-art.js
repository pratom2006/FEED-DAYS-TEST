/* FEED DAYS: blue, green and thorn slimes share motion and source art; gameplay unchanged. */
(()=>{
  'use strict';
  const atlas=new Image();
  atlas.src='./assets/monsters/slime-blue-walk.webp?v=1';
  const kingAtlas=new Image();
  kingAtlas.src='./assets/monsters/slime-king-walk.webp?v=1';
  const isKing=e=>!!e&&!!e.boss&&e.name==='ราชาสไลม์';
  const eligible=e=>isKing(e)||!!e&&!e.boss&&(e.name==='สไลม์'||e.name==='สไลม์เขียว'||e.name==='สไลม์หนาม');
  let greenAtlas=null,thornAtlas=null;
  // Recolor once, preserving pink cheeks, eyes, transparency and highlights.
  function greenSprite(){
    if(greenAtlas)return greenAtlas;
    const c=document.createElement('canvas');c.width=512;c.height=1024;
    const g=c.getContext('2d');g.drawImage(atlas,0,0);
    const pixels=g.getImageData(0,0,c.width,c.height),d=pixels.data;
    for(let i=0;i<d.length;i+=4){
      if(!d[i+3])continue;
      const r=d[i],g=d[i+1],b=d[i+2];
      // Select blue/cyan jelly rather than the dark violet eyes or rosy features.
      if(b-r<13||g-r<8||b<55)continue;
      const weight=Math.min(1,(b-r)/42,(g-r)/22);
      const nr=Math.min(255,r*.97+g*.18),ng=Math.min(255,b*.92+g*.08),nb=Math.min(255,r*.55+g*.45);
      d[i]=r+(nr-r)*weight;d[i+1]=g+(ng-g)*weight;d[i+2]=b+(nb-b)*weight;
    }
    g.putImageData(pixels,0,0);greenAtlas=c;return c;
  }
  // Build the thorn variant once. Spikes sit behind each frame and follow
  // its opaque silhouette; all artwork remains inside the 128px cell.
  function thornSprite(){
    if(thornAtlas)return thornAtlas;
    const body=document.createElement('canvas');body.width=512;body.height=1024;
    const b=body.getContext('2d');b.drawImage(atlas,0,0);
    const pixels=b.getImageData(0,0,512,1024),d=pixels.data;
    for(let i=0;i<d.length;i+=4){
      if(!d[i+3])continue;
      const r=d[i],g=d[i+1],blue=d[i+2];
      if(blue-r<13||g-r<8||blue<55)continue;
      const k=Math.min(1,(blue-r)/42,(g-r)/22);
      const nr=Math.min(255,blue*.96+g*.04),ng=Math.min(255,g*.72+r*.19),nb=Math.min(255,r*.70+g*.15);
      d[i]=r+(nr-r)*k;d[i+1]=g+(ng-g)*k;d[i+2]=blue+(nb-blue)*k;
    }
    b.putImageData(pixels,0,0);
    const c=document.createElement('canvas');c.width=512;c.height=1024;
    const g=c.getContext('2d');
    function spike(x1,y1,x2,y2,tx,ty){
      const grad=g.createLinearGradient(tx,ty,(x1+x2)/2,(y1+y2)/2);
      grad.addColorStop(0,'#fff0a3');grad.addColorStop(.35,'#f9c46a');grad.addColorStop(1,'#af6230');
      g.fillStyle=grad;g.strokeStyle='#854126';g.lineWidth=1.5;g.lineJoin='round';
      g.beginPath();g.moveTo(x1,y1);g.lineTo(tx,ty);g.lineTo(x2,y2);g.closePath();g.fill();g.stroke();
    }
    for(let row=0;row<8;row++)for(let col=0;col<4;col++){
      const x=col*128,y=row*128;
      let top=128,bottom=-1,left=128,right=-1;
      const opaque=(xx,yy)=>d[((y+yy)*512+x+xx)*4+3]>180;
      for(let yy=0;yy<128;yy++)for(let xx=0;xx<128;xx++)if(opaque(xx,yy)){
        top=Math.min(top,yy);bottom=Math.max(bottom,yy);left=Math.min(left,xx);right=Math.max(right,xx);
      }
      if(bottom<top)continue;
      g.save();g.translate(x,y);g.beginPath();g.rect(0,0,128,128);g.clip();
      for(const px of [43,64,85]){
        let py=top;while(py<bottom&&!opaque(px,py))py++;
        const tilt=(px-64)*.36;
        spike(px-9,py+11,px+9,py+11,Math.max(3,Math.min(124,px+tilt)),Math.max(3,py-13));
      }
      for(const side of [-1,1]){
        const yy=Math.round(top+(bottom-top)*.58);
        // Find the actual edge at this height, not the widest row.
        let xx=side<0?left:right;
        while(xx>=left&&xx<=right&&!opaque(xx,yy))xx-=side;
        if(xx<left||xx>right)continue;
        spike(xx-side*10,yy-9,xx-side*10,yy+10,Math.max(3,Math.min(124,xx+side*13)),yy-7);
      }
      g.restore();
    }
    g.drawImage(body,0,0);
    thornAtlas=c;return c;
  }
  const states=new WeakMap(), attacks=new WeakMap(), rows=[6,7,0,1,2,3,4,5];
  const direction=(dx,dy)=>rows[(Math.round(Math.atan2(dy,dx)*4/Math.PI)+8)%8];
  // Four attack poses: compress, spring forward, impact, settle. Reuse the walk atlas.
  const poses=[{frame:1,sx:1.13,sy:.82,reach:-2,lift:0},{frame:2,sx:.91,sy:1.13,reach:13,lift:7},{frame:2,sx:1.12,sy:.94,reach:18,lift:2},{frame:3,sx:1.05,sy:.93,reach:5,lift:0}];
  window.fdSlimeAttack=function(e,target){
    if(!eligible(e)||!target)return;
    const dx=target.x-e.x,dy=target.y-e.y,d=Math.hypot(dx,dy);
    if(!Number.isFinite(d))return;
    const row=d>.01?direction(dx,dy):(states.get(e)?.row??0);
    attacks.set(e,{start:performance.now(),row,ux:d>.01?dx/d:0,uy:d>.01?dy/d:0,reach:Math.min(1,d/32)});
  };
  // Short, purely visual death snapshots. Never retain enemies in combat or delay rewards.
  const deaths=[],seenDeaths=new WeakSet();
  const colors={'สไลม์':'#69c8f0','สไลม์เขียว':'#86ce66','สไลม์หนาม':'#e99a48','ราชาสไลม์':'#69c8f0'};
  window.fdSlimeClearDeaths=()=>{deaths.length=0;};
  window.fdSlimeDeath=function(e,owner){
    if(!eligible(e)||!owner||owner.map!=='left'||seenDeaths.has(e))return;
    seenDeaths.add(e);
    const now=performance.now();
    for(let i=deaths.length-1;i>=0;i--)if(now-deaths[i].start>=deaths[i].ms*4||deaths[i].owner!==owner)deaths.splice(i,1);
    if(deaths.length>=24)deaths.shift();
    const king=isKing(e);
    deaths.push({owner,x:e.x,y:e.y,name:e.name,king,row:attacks.get(e)?.row??states.get(e)?.row??0,start:now,ms:king?220:150});
    attacks.delete(e);
  };
  function deathCrown(ctx,x,y,angle,alpha){
    ctx.save();ctx.translate(x,y);ctx.rotate(angle);ctx.globalAlpha*=alpha;
    ctx.fillStyle='#edbd52';ctx.strokeStyle='#8c5527';ctx.lineWidth=1.2;ctx.lineJoin='round';
    ctx.beginPath();ctx.moveTo(-13,5);ctx.lineTo(-16,-8);ctx.lineTo(-7,-4);ctx.lineTo(0,-13);ctx.lineTo(7,-4);ctx.lineTo(16,-8);ctx.lineTo(13,5);ctx.closePath();ctx.fill();ctx.stroke();
    ctx.fillStyle='#d92d68';ctx.beginPath();ctx.moveTo(0,-5);ctx.lineTo(4,0);ctx.lineTo(0,4);ctx.lineTo(-4,0);ctx.closePath();ctx.fill();ctx.restore();
  }
  function drawDeath(d,ctx,now){
    const phase=Math.floor((now-d.start)/d.ms);
    if(phase<0||phase>3)return;
    const color=colors[d.name],size=d.king?96:d.name==='สไลม์หนาม'?60:54,anchor=d.king?120:112;
    const source=d.king?kingAtlas:atlas;
    const ready=source.complete&&source.naturalWidth===512&&source.naturalHeight===1024;
    ctx.save();
    // Keep the approved 3:1 ground shadow; shrink as jelly disappears.
    const shadowScale=[1,.9,.65,.3][phase],rx=(d.king?24:15)*shadowScale;
    ctx.globalAlpha=[1,.8,.5,.18][phase];
    ctx.fillStyle=d.king?'rgba(10,25,38,.45)':'#10253077';ctx.beginPath();ctx.ellipse(d.x,d.y+17,rx,rx/3,0,0,Math.PI*2);ctx.fill();
    ctx.globalAlpha=1;
    if(phase<2&&ready){
      const sprite=d.king?kingAtlas:d.name==='สไลม์หนาม'?thornSprite():d.name==='สไลม์เขียว'?greenSprite():atlas;
      const sx=phase===0?1:1.22,sy=phase===0?.96:.48,w=size*sx,h=size*sy;
      const shake=phase===0?((Math.floor((now-d.start)/40)%2)*2-1)*2:0;
      ctx.imageSmoothingEnabled=true;ctx.drawImage(sprite,(phase===0?0:1)*128,d.row*128,128,128,d.x+shake-w/2,d.y+17-h*anchor/128,w,h);
    }else{
      const count=d.king?8:5;
      const spread=(phase===3?1.45:.85)*size*.32;
      ctx.globalAlpha=phase===3?.24:phase===2?.88:.9;
      ctx.fillStyle=color;
      ctx.beginPath();ctx.ellipse(d.x,d.y+13,size*(phase===3?.16:.31),size*(phase===3?.035:.085),0,0,Math.PI*2);ctx.fill();
      for(let i=0;i<count;i++){
        const a=i*Math.PI*2/count+.35,r=size*(i%2?.065:.085)*(phase===3?.55:1);
        const x=d.x+Math.cos(a)*spread,y=d.y+12+Math.sin(a)*spread*.42-(phase===2?6:0);
        ctx.fillStyle=color;ctx.beginPath();ctx.ellipse(x,y,r,r*.72,0,0,Math.PI*2);ctx.fill();
        if(phase!==3){ctx.fillStyle='rgba(255,255,255,.55)';ctx.beginPath();ctx.ellipse(x-r*.25,y-r*.22,r*.28,r*.2,0,0,Math.PI*2);ctx.fill();}
      }
      ctx.globalAlpha=1;
      if(d.king&&phase>=2)deathCrown(ctx,d.x+size*(phase===2?.18:.27),d.y+(phase===2?-12:12),phase===2?.35:.72,phase===3?.42:1);
    }
    ctx.restore();
  }
  // Companion snapshots share art, without entering the monster death queue.
  window.fdSlimePetSnapshot=e=>({x:e.x,y:e.y,name:'สไลม์',king:false,row:attacks.get(e)?.row??states.get(e)?.row??0,start:performance.now(),ms:150});
  window.fdSlimePetRenderFall=(d,g,now)=>drawDeath(d,g,now);
  window.fdSlimeDeathLayers=function(layers,owner,ctx,visible){
    const now=performance.now();
    for(let i=deaths.length-1;i>=0;i--){
      const d=deaths[i];
      if(d.owner!==owner||owner.map!=='left'||now-d.start>=d.ms*4){deaths.splice(i,1);continue;}
      if(visible(d.x,d.y,110))layers.push({y:d.y+17,draw:()=>drawDeath(d,ctx,now)});
    }
  };
  window.fdSlimeDraw=function(e,ctx){
    if(!eligible(e))return false;
    const king=isKing(e),source=king?kingAtlas:atlas;
    if(!source.complete||source.naturalWidth!==512||source.naturalHeight!==1024)return false;
    const sprite=king?kingAtlas:e.name==='สไลม์หนาม'?thornSprite():e.name==='สไลม์เขียว'?greenSprite():atlas;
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
      const phase=Math.floor((now-attack.start)/(king?130:100));
      if(phase>=0&&phase<poses.length){
        const pose=poses[phase];s.row=attack.row;frame=pose.frame;sx=pose.sx;sy=pose.sy;
        const power=king?1.15:1;
        ox=attack.ux*pose.reach*attack.reach*power;oy=(attack.uy*pose.reach*attack.reach-pose.lift)*power;
      }else{attacks.delete(e);}
    }
    const size=king?96:e.name==='สไลม์หนาม'?60:54,w=size*sx,h=size*sy,anchor=king?120:112;
    ctx.save();ctx.imageSmoothingEnabled=true;
    ctx.drawImage(sprite,frame*128,s.row*128,128,128,e.x+ox-w/2,e.y+17+oy-h*anchor/128,w,h);
    ctx.restore();return true;
  };
})();
