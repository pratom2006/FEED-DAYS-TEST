// Client version is baked into this module. The server manifest can move ahead
// while an existing browser tab, including a running game, stays on this build.
export const clientVersion='4.31.0';
const manifestURL=new URL('./releases.json',import.meta.url);
const seenKey='feed-days.foundation.notes.seen';
const checkInterval=5*60*1000;
const validVersion=v=>typeof v==='string'&&/^(0|[1-9]\d{0,7})\.(0|[1-9]\d{0,7})\.(0|[1-9]\d{0,7})$/.test(v);
export function compareVersions(a,b){
 if(!validVersion(a)||!validVersion(b))throw Error('Invalid release number');
 const x=a.split('.').map(Number),y=b.split('.').map(Number);
 return x[0]-y[0]||x[1]-y[1]||x[2]-y[2];
}
const text=value=>typeof value==='string'&&!!value.trim();
function validDate(value){
 if(!text(value)||!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;
 const day=new Date(value+'T00:00:00Z');
 return Number.isFinite(+day)&&day.toISOString().slice(0,10)===value;
}
export function releaseList(data){
 const rows=data?.releases,versions=new Set();
 if(!Array.isArray(rows)||!rows.length)throw Error('Missing release notes');
 for(const r of rows){
  if(!validVersion(r?.version)||versions.has(r.version)||!validDate(r.date)||!text(r.title)||
     !Array.isArray(r.sections)||!r.sections.length||
     !r.sections.every(s=>text(s?.title)&&Array.isArray(s.items)&&s.items.length&&s.items.every(text)))
   throw Error('Invalid release notes');
  versions.add(r.version);
 }
 return [...rows].sort((a,b)=>compareVersions(b.version,a.version));
}
export async function checkReleases(request=fetch,timeout=8000){
 const abort=new AbortController(),timer=setTimeout(()=>abort.abort(),timeout);
 try{
  const response=await request(manifestURL,{cache:'no-store',signal:abort.signal,mode:'same-origin',redirect:'error'});
  if(!response.ok)throw Error('Release service unavailable');
  return releaseList(await response.json());
 }finally{clearTimeout(timer)}
}
function element(tag,cls='',copy){
 const e=document.createElement(tag);
 if(cls)e.className='fdn-'+cls;
 if(copy!==undefined)e.textContent=copy;
 return e;
}
function button(cls,copy){
 const b=element('button',cls,copy);
 b.type='button';
 return b;
}
const dateFormat=new Intl.DateTimeFormat('th-TH',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'});
function releaseHeading(r){
 const date=element('time','',dateFormat.format(new Date(r.date+'T00:00:00Z')));
 date.dateTime=r.date;
 const row=element('div','stamp');
 row.append(element('span','version','v'+r.version),date);
 return row;
}
function sections(r){
 const body=element('div','content');
 body.append(element('h3','',r.title));
 for(const section of r.sections){
  const list=element('ul');
  for(const item of section.items)list.append(element('li','',item));
  body.append(element('h4','',section.title),list);
 }
 return body;
}
function showHistory(host,[latest,...previous]){
 host.replaceChildren(releaseHeading(latest),sections(latest));
 if(!previous.length)return;
 host.append(element('p','older','เวอร์ชันก่อนหน้า'));
 for(const r of previous){
  const detail=element('details'),summary=element('summary');
  summary.append(releaseHeading(r));
  detail.append(summary,sections(r));host.append(detail);
 }
}
export function installUpdates({buttons,autoOpen=false,onOpen=()=>{},onClose=()=>{}}){
 const triggers=Array.from(buttons).filter(Boolean);
 const dialog=element('dialog','dialog');
 dialog.id='fd-news';
 dialog.setAttribute('aria-labelledby','fd-news-title');
 const banner=element('div','banner'),heading=element('div');
 const title=element('h2','','ข่าวอัปเดต');
 title.id='fd-news-title';
 heading.append(element('span','brand','FEED DAYS'),title);
 const close=button('close','×');
 close.setAttribute('aria-label','ปิดข่าวอัปเดต');
 close.autofocus=true;
 banner.append(heading,close);
 const history=element('div','history'),bottom=element('div','bottom');
 history.tabIndex=0;history.setAttribute('role','region');
 history.setAttribute('aria-label','รายละเอียดการอัปเดต');
 const info=element('div','info'),status=element('p','status');
 status.setAttribute('role','status');
 info.append(element('p','running','กำลังใช้เวอร์ชัน '+clientVersion),status);
 const check=button('check','ตรวจสอบอัปเดต');
 const refresh=button('refresh','โหลดเวอร์ชันใหม่');
 const warning=element('p','warning','การโหลดใหม่จะออกจากเกมและกลับไปหน้าเริ่มต้น');
 refresh.hidden=warning.hidden=true;
 bottom.append(info,check,warning,refresh);
 dialog.append(banner,history,bottom);
 document.body.append(dialog);

 let seen,latest,checking=false,lastAttempt=0;
 try{seen=localStorage.getItem(seenKey)}catch{}
 function unread(){
  const version=latest??clientVersion;
  return !validVersion(seen)||compareVersions(version,seen)>0;
 }
 function badges(){
  for(const t of triggers){
   t.toggleAttribute('data-fd-unread',unread());
   if(unread())t.setAttribute('aria-description','มีข่าวอัปเดตใหม่');
   else t.removeAttribute('aria-description');
  }
 }
 function markRead(){
  if(!latest||!unread())return;
  seen=latest;
  try{localStorage.setItem(seenKey,seen)}catch{}
  badges();
 }
 function open(){
  if(dialog.open)return;
  onOpen();
  dialog.showModal();
  history.scrollTop=0;
  markRead();
 }
 for(const trigger of triggers){
  trigger.setAttribute('aria-haspopup','dialog');
  trigger.setAttribute('aria-controls',dialog.id);
  trigger.addEventListener('click',open);
 }
 close.onclick=()=>dialog.close();
 dialog.addEventListener('close',onClose);
 // Preserve native keyboard navigation and Escape without triggering hotkeys
 // in the game, e.g. Space to attack or Escape to dismiss the underlying menu.
 for(const event of ['keydown','keyup'])dialog.addEventListener(event,e=>e.stopPropagation());
 refresh.onclick=()=>location.reload();
 async function update(allowPopup=false){
  if(checking)return;
  lastAttempt=Date.now();
  checking=true;check.disabled=true;
  status.textContent='กำลังตรวจสอบ…';
  try{
   const releases=await checkReleases(),version=releases[0].version;
   const diff=compareVersions(version,clientVersion);
   if(diff<0||(latest&&compareVersions(version,latest)<0)){
    status.textContent='กำลังเผยแพร่ข้อมูล ลองตรวจสอบอีกครั้งภายหลัง';
    return;
   }
   if(version!==latest){
    showHistory(history,releases);
    history.scrollTop=0;
    latest=version;
   }
   refresh.hidden=warning.hidden=diff<=0;
   status.textContent=diff>0?'มีเวอร์ชัน '+version+' พร้อมให้โหลด':'คุณใช้เวอร์ชันล่าสุดแล้ว';
   badges();
   if(dialog.open)markRead();
   else if(allowPopup&&unread()&&!document.hidden)open();
  }catch{
   status.textContent=latest?'ตรวจสอบไม่ได้ กำลังแสดงข้อมูลครั้งก่อน':'เชื่อมต่อไม่ได้ ลองตรวจสอบอีกครั้ง';
  }finally{
   checking=false;check.disabled=false;
  }
 }
 check.onclick=()=>update();
 function onReturn(){
  if(!document.hidden&&Date.now()-lastAttempt>=checkInterval)update();
 }
 document.addEventListener('visibilitychange',onReturn);
 window.addEventListener('pageshow',onReturn);
 window.addEventListener('storage',event=>{
  if(event.key===seenKey){seen=event.newValue;badges()}
 });
 badges();
 update(autoOpen);
}
