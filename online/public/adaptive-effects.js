// Sample actual draws on the animation clock, after the FPS limiter.
// Do not count skipped refreshes as draws or wake a stationary scene.
const windowMs=750;
export function adaptiveEffects(){
 let start,frames,bad,good,reduced,lastDraw,recoveredAt,required;
 function rest(){
   start=undefined;
   frames=bad=good=0;
 }
 function reset(){
   rest();
   reduced=false;
   lastDraw=recoveredAt=-Infinity;
   required=4;
 }
 reset();
 function sample(now,target){
   // A short break between animations keeps the current quality, never
   // the unfinished timing window. A fresh scene starts at normal detail.
   if(start===undefined){
     if(now-lastDraw>1000)reset();
     start=now;
   }else{
     frames++;
     const elapsed=now-start;
     if(elapsed>=windowMs){
       const ratio=frames*1000/(elapsed*target);
       start=now;
       frames=0;
       if(!reduced){
         bad=ratio<.8?bad+1:0;
         if(bad>=2){
           // A quick relapse after restoring detail warrants a longer
           // steady period before trying it again. Bound this to 12 s.
           required=now-recoveredAt<4000?Math.min(required*2,16):4;
           reduced=true;
           bad=0;
         }
       }else{
         good=ratio>=.92?good+1:0;
         if(good>=required){
           reduced=false;
           recoveredAt=now;
           good=0;
         }
       }
     }
   }
   lastDraw=now;
   return reduced;
 }
 return {sample,rest,reset};
}
