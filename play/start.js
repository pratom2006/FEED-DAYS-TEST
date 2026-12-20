import {createSolo} from './solo.js?v=4.10.0';

export async function start(){
 // Share the exact UI with the Node game. Only the game shell is mounted.
 const r=await fetch(new URL('../online/public/index.html?v=4.10.0',import.meta.url),{cache:'no-store'});
 if(!r.ok)throw Error('Could not load game layout');
 const source=new DOMParser().parseFromString(await r.text(),'text/html');
 const main=source.querySelector('main');
 if(!main?.querySelector('#play'))throw Error('Missing game layout');
 const lobby=main.querySelector('#lobby');
 lobby.hidden=true;lobby.inert=true;
 for(const input of lobby.querySelectorAll('input'))input.disabled=true;
 document.body.append(document.importNode(main,true));
 const get=id=>document.getElementById(id);
 get('exit').textContent='กลับหน้าแรก';
 get('leaveOffline').textContent='กลับหน้าแรก';
 for(const id of ['townButton','townMenu'])get(id).textContent='ร้านค้าและคลัง';
 let timeout,store;
 try{store=window.localStorage}catch{}
 const solo=createSolo(store,message=>{
  const note=get('saveWarning');
  note.hidden=false;note.textContent=message;
  clearTimeout(timeout);timeout=setTimeout(()=>note.hidden=true,7000);
 });
 const info=document.createElement('p');
 info.className='solo-note';
 info.textContent='เล่นคนเดียว · เซฟตัวละครแยกจาก Fantasy Realm เริ่มที่ทุ่งแสงจันทร์ทุกครั้ง เลือกเป้าแล้วกดโจมตีค้าง หรือเปลี่ยนอาวุธในกระเป๋า';
 get('menus').append(info);
 window.feedDaysSolo=solo;
 let ticker;
 function pause(){
  clearInterval(ticker);ticker=null;solo.pause(true);
 }
 function resume(){
  if(ticker!=null||document.hidden)return;
  solo.pause(false);ticker=setInterval(()=>solo.tick(),50);
 }
 await import('../online/public/game.js?v=4.10.0');
 document.addEventListener('visibilitychange',()=>document.hidden?pause():resume());
 window.addEventListener('pagehide',pause);
 window.addEventListener('pageshow',resume);
 resume();
 get('curtain').hidden=true;
}
