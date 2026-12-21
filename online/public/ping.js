// In-memory samples of existing game requests. Never keep input objects or session IDs.
const limit=60;
const slowMs=150;
const actions=['Walk','Attack','Take'];
const labels=['เดิน','โจมตี / สกิล','เก็บของ'];
const median=a=>{
 const m=a.length>>1;
 return a.length%2?a[m]:(a[m-1]+a[m])/2;
};
const sorted=a=>[...a].sort((x,y)=>x-y);
const format=(n,d=0)=>Number.isFinite(n)?n.toFixed(d):'—';

export function serverTime(header,total){
 // Intermediaries can add their own metrics or drop Server-Timing entirely.
 if(typeof header!=='string')return null;
 const match=header.match(/(?:^|,)\s*app\s*;\s*dur\s*=\s*(\d+(?:\.\d+)?)\s*(?=,|$)/i);
 if(!match)return null;
 const ms=Number(match[1]);
 return Number.isFinite(ms)&&ms<=total?ms:null;
}

export function pingHistory(){
 const all=[],groups=actions.map(()=>[]);
 const append=(list,item)=>{
   if(list.length===limit)list.shift();
   list.push(item);
 };
 function record(total,header,cmd){
   if(!Number.isFinite(total)||total<0)return;
   const server=serverTime(header,total);
   append(all,{total,server});
   // One sync may carry several inputs. Each row retains its own recent history.
   if(cmd.x||cmd.y||cmd.destination)append(groups[0],total);
   if(cmd.attack||cmd.skill?.type==='cast')append(groups[1],total);
   if(cmd.inventory?.type==='take')append(groups[2],total);
 }
 // Count votes on the same five syncs as the Ping badge. Outside time also
 // includes browser work, so it cannot prove a network fault.
 function timing(){
   const samples=Math.min(all.length,5);
   let slow=0,server=0,outside=0;
   for(let i=all.length-samples;i<all.length;i++){
     const row=all[i];
     if(row.total<slowMs)continue;
     slow++;
     if(row.server===null)continue;
     if(row.server>=row.total*.6)server++;
     if(row.total-row.server>=row.total*.8)outside++;
   }
   return {samples,slow,server,outside};
 }
 function summary(){
   const times=sorted(all.map(s=>s.total));
   const paired=all.filter(s=>s.server!==null);
   const last=all.at(-1);
   return {
     samples:times.length,timing:timing(),mid:times.length?median(times):null,p95:times[Math.ceil(times.length*.95)-1]??null,
     last:last?.total??null,server:last?.server??null,
     other:last?.server!=null?last.total-last.server:null,
     measured:paired.length,serverMid:paired.length?median(sorted(paired.map(s=>s.server))):null,
     rows:groups.map(list=>({count:list.length,mid:list.length?median(sorted(list)):null}))
   };
 }
 return {record,summary,timing,recent:()=>all.length?median(sorted(all.slice(-5).map(s=>s.total))):null,
   clear(){all.length=0;for(const list of groups)list.length=0}};
}

export function pingText(s){
 return ['FEED DAYS · Ping ระหว่างเล่น (ms)',
   'ซิงก์ '+s.samples+' ครั้ง · ค่ากลาง '+format(s.mid)+' · P95 '+format(s.p95),
   'เซิร์ฟเวอร์ ค่ากลาง '+format(s.serverMid,2)+' ('+s.measured+'/'+s.samples+' ครั้ง)',
   'ล่าสุด '+format(s.last,2)+' · เซิร์ฟเวอร์ '+format(s.server,2)+' · ส่วนอื่น '+format(s.other,2),
   ...s.rows.map((row,i)=>labels[i]+' '+row.count+' ครั้ง · ค่ากลาง '+format(row.mid))
 ].join('\n');
}

export function installPing(get,openMenu,onChange){
 const history=pingHistory(),key=get('pingKey'),panel=get('netPanel'),copy=get('pingCopy');
 const note=get('pingNote'),output=get('pingOutput');
 let next=0,generation=0;
 key.hidden=panel.hidden=false;
 function set(id,value){
   const node=get(id);
   if(node.textContent!==value)node.textContent=value;
 }
 function details(){
   const s=history.summary();
   set('pingSamples',String(s.samples));
   set('pingMid',format(s.mid));set('pingP95',format(s.p95));
   set('pingLast',format(s.last,2));set('pingServer',format(s.server,2));set('pingOther',format(s.other,2));
   s.rows.forEach(({count,mid},i)=>{
     set('ping'+actions[i]+'Count',String(count));set('ping'+actions[i],format(mid));
   });
   copy.disabled=!s.samples;
 }
 function render(){
   const n=history.recent();
   set('pingValue',format(n));
   const speed=n===null?'wait':n<slowMs?'fast':n<450?'medium':'slow';
   if(key.getAttribute?.('data-speed')!==speed)key.setAttribute('data-speed',speed);
   if(panel.open)details();
 }
 function reset(){
   ++generation;history.clear();next=0;
   note.textContent=output.value='';output.hidden=true;
   render();if(!panel.open)details();
   onChange?.(history);
 }
 key.onclick=()=>{
   panel.open=true;details();openMenu();
   panel.scrollIntoView?.({block:'start'});
 };
 panel.ontoggle=()=>{if(panel.open)details()};
 for(const node of [key,panel])node.onkeydown=e=>{if(e.key===' ')e.stopPropagation()};
 get('pingReset').onclick=reset;
 copy.onclick=async()=>{
   const start=generation,text=pingText(history.summary());
   output.hidden=true;
   try{
     await navigator.clipboard.writeText(text);
     if(start===generation)note.textContent='คัดลอกผลแล้ว';
   }catch{
     if(start!==generation)return;
     note.textContent='แตะค้างที่ข้อความเพื่อคัดลอก';
     output.value=text;output.hidden=false;output.select();
   }
 };
 reset();
 return {reset,summary:history.summary,timing:history.timing,
   begin:()=>({generation}),
   finish(sample,cmd,total,now){
     if(sample.generation!==generation)return;
     history.record(total,sample.header,cmd);
     onChange?.(history,now,total);
     if(now>=next){next=now+500;render()}
   }
 };
}
