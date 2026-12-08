/* FEED DAYS: approved N head atlas, temporary S-body preview. */
(function(w){
 'use strict';
 const enabled=new URLSearchParams(location.search).get('headn')!=='0';
 const head=new Image(),body=new Image();
 if(enabled){head.src='./assets/characters/modular/male-head-n-r01/head_idle_atlas_384.png?v=r01';body.src='./assets/characters/modular/male-head-r4b/body_reference_384.png?v=r4b';}
 const ready=(im,x,y)=>im.complete&&im.naturalWidth===x&&im.naturalHeight===y;
 let began=null;
 function cellAt(ms){return Math.floor(((ms%2400)+2400)%2400/300);}
 function reset(){began=null;}
 function draw(ctx,x,top,size){
  if(!enabled||!ready(head,1536,768)||!ready(body,384,384)){reset();return false;}
  const now=performance.now();if(began===null)began=now;const i=cellAt(now-began);
  ctx.save();try{ctx.imageSmoothingEnabled=true;if('imageSmoothingQuality' in ctx)ctx.imageSmoothingQuality='high';
   ctx.drawImage(body,x-size/2,top,size,size);
   ctx.drawImage(head,(i%4)*384,Math.floor(i/4)*384,384,384,x-size/2,top,size,size);
  }finally{ctx.restore();}return true;
 }
 function drawRunHead(ctx,x,top,size,dx,dy){
  if(!enabled||!ready(head,1536,768))return false;
  const now=performance.now();if(began===null)began=now;const i=cellAt(now-began);
  ctx.save();try{ctx.imageSmoothingEnabled=true;if('imageSmoothingQuality' in ctx)ctx.imageSmoothingQuality='high';
   ctx.drawImage(head,(i%4)*384,Math.floor(i/4)*384,384,384,x-size/2+dx*size/384,top+dy*size/384,size,size);
  }finally{ctx.restore();}return true;
 }
 const status=im=>({complete:im.complete,width:im.naturalWidth,height:im.naturalHeight});
 w.fdHeadNIdle={draw,reset,cellAt,drawRunHead,get runReady(){return enabled&&ready(head,1536,768);},get diagnostic(){return {enabled,head:status(head),body:status(body)};},get ready(){return enabled&&ready(head,1536,768)&&ready(body,384,384);}};
})(window);
