// Optional Node CPU canvas benchmark. Requires @napi-rs/canvas, not used by npm test.
// node render-bench.mjs [--smoke] [--varied] [--baseline [path/to/3.8/feed-days-foundation]]
import {createRequire} from 'node:module';
import {cpus} from 'node:os';
import {resolve} from 'node:path';
import {performance} from 'node:perf_hooks';
import {pathToFileURL} from 'node:url';

const require=createRequire(import.meta.url);
const {createCanvas}=require('@napi-rs/canvas');
const args=process.argv.slice(2),smoke=args.includes('--smoke');
const varied=args.includes('--varied');
const base=args.indexOf('--baseline'),baseline=base!==-1;
const path=baseline?args[base+1]:null;
const source=path&&!path.startsWith('--')?pathToFileURL(resolve(path,'public/hero.js')):new URL('./public/hero.js',import.meta.url);
const {heroRenderer}=await import(source);
const modes=baseline?['baseline']:['auto','full','light','off'];
const rounds=smoke?1:4,primeCycles=2,warmCycles=smoke?1:2,timedCycles=smoke?1:8;
const width=960,height=640,step=40,cycle=1000;
const weapons=['sword','staff','dagger','dual','greatsword','spear','bow','none'];
const selfId=44;

// Sixteen repeated loadouts keep both dual strike hands and idle poses within
// the sprite cache. Each archer fires horizontally toward an on-screen target.
function scene(){
 const herd=[];
 const players=Array.from({length:100},(_,id)=>{
  const x=66+92*(id%10),y=59+58*Math.floor(id/10);
  const variant=(id-selfId+112)%16,weapon=weapons[variant%8];
  const angle=(variant%8+(variant>=8?4:0))*Math.PI/4;
  let dx=Math.cos(angle),dy=Math.sin(angle);
  if(weapon==='bow'){
   dx=x<width/2?1:-1;dy=0;
   herd.push([id+1,0,x+dx*160,y,60,false]);
  }
  return {id,x,y,dx,dy,weapon,look:varied?(id*277)%1024:variant<8?1:1022,moving:varied,attacking:false};
 });
 return {players,herd};
}

function run(mode){
 const {players,herd}=scene(),me=players[selfId];
 const g=createCanvas(width,height).getContext('2d');
 let tiles=0;
 const renderer=heroRenderer(()=>{tiles++;return createCanvas(112,112)});
 if(baseline&&typeof renderer.impact==='function')throw Error('Expected a pre-effects renderer. Supply --baseline /path/to/3.8/feed-days-foundation.');
 if(!baseline&&typeof renderer.impact!=='function')throw Error('Missing combat effects. Use --baseline for 3.8.');
 const samples=[],busy=[];
 const startCycle=primeCycles+warmCycles;
 let warmTiles;
 for(let n=0;n<startCycle+timedCycles;n++){
  if(n===startCycle)warmTiles=tiles;
  for(let elapsed=0;elapsed<cycle;elapsed+=step){
   const now=n*cycle+elapsed;
   // Prepare a snapshot outside the timer, then time only the renderer path.
   for(const p of players){
    const w=p.weapon;
    p.attacking=elapsed<(w==='greatsword'?360:w==='bow'?320:w==='spear'?300:240);
    if(w==='dual')p.strike=n+1;
    if(w==='bow')p.shot=elapsed<320?[n+1,p.id+1,p.x,p.y,160,Number(elapsed>=160),0]:null;
   }
   const t0=performance.now();
   renderer.sync(players,now,selfId);
   g.clearRect(0,0,width,height);
   for(const p of players)renderer.draw(g,p,p.x,p.y,now,mode);
   renderer.arrows(g,now,herd,null);
   if(!baseline)renderer.impact(g,8,me.x+54,me.y,elapsed,mode);
   // A synchronous read forces pending raster work without encoding an image.
   g.getImageData(width-1,height-1,1,1);
   const ms=performance.now()-t0;
   if(n>=startCycle){
    samples.push(ms);
    if(elapsed<240)busy.push(ms);
   }
  }
 }
 renderer.clear();
 return {samples,busy,warmTiles,timedTiles:tiles-warmTiles};
}
function summary(values){
 const ordered=[...values].sort((a,b)=>a-b);
 const quantile=q=>Number(ordered[Math.ceil(q*ordered.length)-1].toFixed(4));
 return {frames:ordered.length,p50ms:quantile(.5),p95ms:quantile(.95)};
}

// Rotate first/last position to distribute initialization and clock drift.
const order=[],runs=[];
const totals=Object.fromEntries(modes.map(mode=>[mode,{all:[],busy:[]}]));
for(let i=0;i<rounds;i++){
 const offset=i%modes.length;
 const row=modes.slice(offset).concat(modes.slice(0,offset));
 order.push(row);
 for(const mode of row){
  const {samples,busy,warmTiles,timedTiles}=run(mode);
  totals[mode].all.push(...samples);
  totals[mode].busy.push(...busy);
  runs.push({round:i+1,mode,...summary(samples),allAttacking:summary(busy),warmTiles,timedTiles});
 }
}
const rollup=Object.fromEntries(modes.map(mode=>[mode,{
 ...summary(totals[mode].all),allAttacking:summary(totals[mode].busy)
}]));
console.log(JSON.stringify({
 metric:'CPU canvas frame wall time, including sync and readback; no game FPS, HUD or map',
 node:process.version,canvas:require('@napi-rs/canvas/package.json').version,cpu:cpus()[0]?.model,
 smoke,baseline,varied,width,height,players:100,weapons,stepMs:step,cycleMs:cycle,
 primeCycles,warmCycles,timedCycles,rounds,order,runs,rollup
}));
