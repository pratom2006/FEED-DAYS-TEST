// Only the logged-in character's last 40 hotbar attempts. Never keep a
// token, player ID, target name, command object or raw packet in a record.
const captions={
 holding:'กำลังกด',choosing:'เลือกเพื่อน',queued:'รอส่ง',sent:'รอยืนยัน',
 ok:'สำเร็จ',denied:'ร่ายไม่ได้',blocked:'กดไม่ได้',cancelled:'ยกเลิก',unknown:'ยังยืนยันไม่ได้'
};
export function castHistory(get,create,enabled){
 const panel=get('castHistory'),list=get('castList'),empty=get('castEmpty');
 const entries=[],links=new WeakMap();
 let inflight;
 function render(){
   if(!panel.open)return;
   list.replaceChildren();
   empty.hidden=!!entries.length;
   for(let i=entries.length-1;i>=0;i--){
     const row=entries[i],li=create('li');
     const item=(tag,text)=>{
       const el=create(tag);el.textContent=text;li.appendChild(el);
     };
     li.setAttribute('data-state',row.state);
     item('time',row.time);
     item('b',(row.slot+1)+' · '+row.name);
     item('strong',captions[row.state]);
     if(row.reason)item('small',row.reason);
     list.appendChild(li);
   }
 }
 function clear(){
   entries.length=0;
   list.replaceChildren();
   empty.hidden=false;
   inflight=undefined;
 }
 function update(row,state,reason=''){
   if(!row)return;
   row.state=state;row.reason=reason;
   if(panel.open)render();
 }
 function begin(skill,slot){
   if(!enabled||!skill)return;
   const time=new Date().toTimeString().slice(0,8);
   const row={key:skill.key,slot,name:skill.name,time,state:'holding',reason:''};
   if(entries.length===40)entries.shift();
   entries.push(row);
   if(panel.open)render();
   return row;
 }
 function queue(command,row){
   if(!row)return;
   links.set(command,row);
   update(row,'queued');
 }
 function cancel(command,reason){
   const row=links.get(command);
   if(row){links.delete(command);update(row,'cancelled',reason)}
 }
 function sent(command,seq){
   const row=links.get(command);
   if(!row)return;
   links.delete(command);
   inflight=row;row.seq=seq;
   update(row,'sent');
 }
 function finish(result){
   const row=inflight;
   if(!row)return;
   inflight=undefined;
   // Only a receipt from this exact sync proves whether the cast committed.
   // A cooldown, HP change or general notice could belong to a different event.
   if(result?.seq!==row.seq||typeof result.ok!=='boolean'){
     update(row,'unknown','ไม่ได้รับคำยืนยันของคำสั่งนี้');
   }else if(result.ok)update(row,'ok');
   else update(row,'denied',typeof result.reason==='string'&&result.reason||'เซิร์ฟเวอร์ไม่รับคำสั่ง');
 }
 panel.hidden=!enabled;
 panel.ontoggle=render;
 get('castClear').onclick=clear;
 return {entries,begin,update,queue,cancel,sent,finish,clear};
}
