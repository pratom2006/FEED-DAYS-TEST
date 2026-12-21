import test from 'node:test';
import assert from 'node:assert/strict';
import {sapphireSamples,installSapphireAudio} from './public/sapphire-audio.js';

test('crystal attack is soft, deterministic and fades before the 850 ms light ends',()=>{
 const samples=sapphireSamples(24000);
 assert.equal(samples.length,19680);
 assert.deepEqual(samples,sapphireSamples(24000));
 assert.ok(samples[0]===0&&samples.at(-1)===0);
 const peak=Math.max(...samples.map(Math.abs));
 assert.ok(peak>.08&&peak<.16);
 const energy=a=>a.reduce((sum,v)=>sum+v*v,0);
 assert.ok(energy(samples.slice(-2400))<energy(samples.slice(0,2400))*.01);
});

function device({slow=false,blocked=false,storage=new Map()}={}){
 const contexts=[],notes=[],toggle={};
 let now=0;
 class AudioContext{
  state='suspended';
  buffers=0;
  constructor(){contexts.push(this)}
  async resume(){
   if(blocked)throw Error('audio disabled');
   if(!slow)this.state='running';
  }
  async suspend(){this.state='suspended'}
  async close(){this.state='closed'}
  createBuffer(channels,length,rate){
   this.buffers++;
   const data=new Float32Array(length);
   return {channels,rate,getChannelData:()=>data};
  }
  createBufferSource(){
   return {connect(){},disconnect(){this.disconnected=true},
    start(){notes.push(this)},stop(){this.stopped=true}};
  }
 }
 const host={AudioContext,localStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)}};
 const chime=installSapphireAudio(host,toggle,()=>now);
 const enable=value=>{toggle.checked=value;toggle.onchange()};
 return {chime,contexts,notes,toggle,enable,tick:t=>{now=t}};
}
test('a successful equip reuses one audio buffer and plays once per prepared pulse',()=>{
 const {chime,contexts,notes}=device();
 chime.play();assert.equal(contexts.length,0);
 chime.prepare();
 assert.equal(notes.length,0);
 chime.play();chime.play();
 assert.equal(notes.length,1);
 const {buffer}=notes[0];
 assert.equal(buffer.channels,1);
 assert.deepEqual(buffer.getChannelData(0),sapphireSamples(buffer.rate));
 notes[0].onended();
 assert.ok(notes[0].disconnected);
 assert.equal(contexts[0].state,'suspended');
 chime.prepare();chime.play();
 assert.equal(notes.length,2);assert.equal(notes[1].buffer,buffer);
 assert.equal(contexts.length,1);assert.equal(contexts[0].buffers,1);
 chime.close();assert.ok(notes[1].stopped);
 assert.equal(contexts[0].state,'closed');
});
test('cancel, mute and re-enable cannot replay a covered or cancelled cue',()=>{
 const storage=new Map();
 const {chime,enable,notes}=device({storage});
 chime.prepare();chime.stop();chime.play();
 chime.prepare();enable(false);enable(true);chime.play();
 assert.equal(notes.length,0);
 chime.prepare();chime.play();enable(false);
 assert.ok(notes[0].stopped&&notes[0].disconnected);
 const next=device({storage});
 assert.equal(next.toggle.checked,false);
 next.chime.prepare();next.chime.play();
 assert.equal(next.contexts.length,0);
 next.enable(true);
 assert.equal(device({storage}).toggle.checked,true);
});
test('a waking audio device can join the first frame, a blocked one never queues late audio',()=>{
 const slow=device({slow:true});
 slow.chime.prepare();slow.tick(65);
 assert.equal(slow.chime.warming(),true);
 slow.contexts[0].state='running';
 assert.equal(slow.chime.warming(),false);
 slow.chime.play();assert.equal(slow.notes.length,1);
 const denied=device({blocked:true});
 denied.chime.prepare();denied.tick(100);
 assert.equal(denied.chime.warming(),false);
 denied.chime.play();
 denied.contexts[0].state='running';
 denied.chime.play();assert.equal(denied.notes.length,0);
});
test('unavailable audio or storage never prevents an equip or the visual effect',()=>{
 for(const AudioContext of [undefined,class {constructor(){throw Error('unavailable')}}]){
  const control={},sound=installSapphireAudio({AudioContext,get localStorage(){throw Error('private')}},control);
  sound.prepare();assert.equal(sound.warming(),false);sound.play();
  control.checked=false;control.onchange();sound.close();
 }
});
