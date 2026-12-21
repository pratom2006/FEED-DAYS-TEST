// A single soft strike. Two close partials shimmer as the brighter ones
// decay, with a quiet fifth blooming during the first part of the light.
export function sapphireSamples(rate){
 const samples=new Float32Array(Math.round(rate*.82));
 function partial(hz,peak,decay,rise,delay=0){
  const step=2*Math.PI*hz/rate,fade=Math.exp(-1/(rate*decay));
  const start=Math.round(rate*delay),attack=rate*rise;
  let level=peak;
  for(let i=start;i<samples.length;i++){
   const age=i-start;
   samples[i]+=Math.sin(step*age)*level*Math.min(1,age/attack);
   level*=fade;
  }
 }
 partial(987.77,.079,.238,.009);
 partial(990.1,.026,.188,.014);
 partial(1479.98,.038,.195,.042,.026);
 partial(1991,.024,.098,.005);
 partial(2641,.013,.062,.004);
 partial(3697,.006,.036,.003);
 const tail=Math.round(rate*.08);
 for(let i=0;i<tail;i++)samples[samples.length-1-i]*=i/tail;
 return samples;
}

export function installSapphireAudio(host,toggle,clock=()=>performance.now()){
 const key='feed-days.sapphireSound';
 let context,buffer,source,armed=false,deadline=0;
 toggle.checked=true;
 try{toggle.checked=host.localStorage.getItem(key)!=='0'}catch{}

 function idle(){
  try{context?.suspend().catch(()=>{})}catch{}
 }
 function stop(){
  if(!armed&&!source)return;
  armed=false;
  if(source){
   source.onended=null;
   try{source.stop()}catch{}
   try{source.disconnect()}catch{}
   source=null;
  }
  idle();
 }
 toggle.onchange=()=>{
  if(!toggle.checked)stop();
  try{host.localStorage.setItem(key,toggle.checked?'1':'0')}catch{}
 };
 // Unlock on a real equip gesture, before the server round trip. Never
 // schedule a note here: the request may be refused or the hero obscured.
 function prepare(){
  if(!toggle.checked)return;
  stop();
  try{
   const Audio=host.AudioContext||host.webkitAudioContext;
   if(!Audio)return;
   if(!context||context.state==='closed'){
    context=new Audio({latencyHint:'interactive'});
    buffer=null;
   }
   armed=true;
   deadline=clock()+100;
   context.resume().catch(()=>{});
   if(!buffer){
    const rate=24000,samples=sapphireSamples(rate);
    const sound=context.createBuffer(1,samples.length,rate);
    sound.getChannelData(0).set(samples);
    buffer=sound;
   }
  }catch{stop()}
 }
 // A solo update can arrive before a phone finishes waking its audio
 // device. Give it a few frames, without blocking gameplay or waiting
 // indefinitely on an autoplay denial.
 function warming(){
  return armed&&context.state!=='running'&&clock()<deadline;
 }
 // The renderer calls this exactly once on the first visible local frame.
 // Never queue a delayed note if sound is blocked or the page is sleeping.
 function play(){
  if(!armed)return;
  if(!toggle.checked||!buffer||context.state!=='running'){stop();return}
  try{
   const note=context.createBufferSource();
   note.buffer=buffer;
   note.connect(context.destination);
   source=note;
   armed=false;
   note.onended=()=>{
    if(source!==note)return;
    source=null;
    try{note.disconnect()}catch{}
    idle();
   };
   note.start();
  }catch{stop()}
 }
 function close(){
  stop();
  try{context?.close().catch(()=>{})}catch{}
  context=buffer=null;
 }
 return {prepare,warming,play,stop,close};
}
