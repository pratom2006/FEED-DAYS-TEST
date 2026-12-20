// Isolate the server's per-session baseline. No HTTP, database or rendering.
// Run each format in a separate process with node --expose-gc.
import {sender} from './stream.mjs';

const compact=!process.argv.includes('--full-herd');
if(!global.gc)throw Error('Run node --expose-gc measure-herd.mjs');
const sessions=Array.from({length:100},()=>sender());
const world={map:'meadow',width:1920,height:1280};
const players=[{id:'a',name:'A',x:960,y:440,level:1,dx:0,dy:1,moving:false,attacking:false}];
const samples=[];
let bytes=0;
function sample(frame){
  global.gc();
  const {rss,heapUsed}=process.memoryUsage();
  samples.push({frame,rss,heapUsed});
}
sample(0);
for(let frame=1;frame<=3000;frame++){
  for(let j=0;j<sessions.length;j++){
    const herd=[];
    for(let id=1;id<=37;id++){
      const phase=(frame+id+j)%80;
      herd.push([id,id%4,500+20*id+Math.abs(phase-40),220+id*8,60-(phase%15),phase<40]);
    }
    const packet=sessions[j]({self:'a',world,players,herd},String(frame-1),true,true,compact);
    bytes+=Buffer.byteLength(JSON.stringify(packet));
  }
  if(frame===100||frame%500===0)sample(frame);
}
// Keep all senders live through the last sample.
const last=sessions.map(send=>send({self:'a',world,players,herd:[]},'3000',true,true,compact).base);
if(!last.every(base=>base===3000))throw Error('Lost baseline');
console.log(JSON.stringify({compact,node:process.version,sessions:last.length,bytes,samples}));
