import {receiver} from './wire.js';
const stream=receiver();
const $=id=>document.getElementById(id),c=$('map'),g=c.getContext('2d');let token=null,seq=0,snapshot=null,stick={x:0,y:0},keys=new Set(),attack=false,loopTimer=null,epoch=0;let pointer=null;
let pendingSkill=null,chosen=null,skillSignature='';
function sendSkill(command){
 if(token&&!pendingSkill)pendingSkill=command;
}
function useSlot(slot){
 const key=snapshot?.skills.bar[slot];
 if(key)sendSkill({type:'cast',slot,key});
 else if(snapshot){
   $('spellbook').open=true;
   chosen=slot;
   renderSkills(snapshot);
 }
}
$('rest').onclick=()=>sendSkill({type:'rest'});
$('clearSkill').onclick=()=>sendSkill({type:'bind',slot:chosen,key:null});
function renderSkills(s){
 const {bar,known}=s.skills;
 $('rest').hidden=s.world.map!=='town';
 $('rest').disabled=s.progress.mp>=s.progress.maxMP;
 for(let i=0;i<8;i++){
   const b=$('hotbar').children[i]||$('hotbar').appendChild(document.createElement('button'));
   const skill=known.find(k=>k.key===bar[i]);
   const title=skill?(i+1)+' '+skill.name+'\n'+(skill.wait?skill.wait.toFixed(1)+' วิ':skill.mp+' MP'):(i+1)+'  +';
   if(b.textContent!==title)b.textContent=title;
   b.disabled=!!skill?.wait;
   b.className=skill?'learned':'empty';
   b.onclick=()=>useSlot(i);
 }
 const signature=JSON.stringify([chosen,bar,known.map(k=>[k.key,k.level,k.xp])]);
 if(signature===skillSignature)return;
 skillSignature=signature;
 $('skillTitle').textContent='คลังสกิล · เรียนแล้ว '+known.length+' วิชา';
 $('skillHelp').textContent=!known.length?'เก็บตำราจากสไลม์ แล้วแตะเรียนในกระเป๋า':chosen===null?'เลือกช่อง 1–8 แล้วแตะวิชาที่ต้องการ':'เลือกวิชาใส่ช่อง '+(chosen+1);
 $('clearSkill').disabled=!bar[chosen];
 $('dest').replaceChildren();
 bar.forEach((key,i)=>{
   const b=document.createElement('button');
   b.textContent=String(i+1);
   b.setAttribute('aria-pressed',String(i===chosen));
   b.onclick=()=>{chosen=i;renderSkills(snapshot)};
   $('dest').append(b);
 });
 $('library').replaceChildren();
 for(const skill of known){
   const b=document.createElement('button');
   const pos=bar.indexOf(skill.key);
   const weapon=skill.weapon==='staff'?' · ไม้เท้า':skill.weapon==='sword'?' · ดาบ':'';
   b.textContent=(pos<0?'':'ช่อง '+(pos+1)+' · ')+skill.name+' Lv.'+skill.level+' · EXP '+skill.xp+'/'+skill.goal+
     '\n'+skill.category+weapon+' · '+skill.mp+' MP · '+(skill.cooldown/1000).toFixed(1)+' วิ';
   b.disabled=chosen===null;
   b.onclick=()=>sendSkill({type:'bind',slot:chosen,key:skill.key});
   $('library').append(b);
 }
}

async function api(path,body,auth=token){const r=await fetch(path,body===undefined?{headers:{Authorization:'Bearer '+auth}}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});if(!r.ok)throw Error(String(r.status));return r.json();}
const town=document.createElement('img');
town.src='/town.webp';
let bag=null,revision=-1,selected=null,moving=false,order=null;
function enqueue(cmd){
 if(!bag||order||tradeOrder||stallOrder)return;
 order={...cmd,version:revision};
}
$('collect').onclick=()=>enqueue({type:'take'});
$('auto').onchange=()=>enqueue({type:'auto',enabled:$('auto').checked});
$('sort').onclick=()=>enqueue({type:'sort'});
const petLabels={weapon:'อาวุธ',armor:'เกราะ',charm:'เครื่องราง'};
$('use').onclick=()=>{
 const it=bag?.slots[selected];
 if(!it)return;
 const petId=snapshot.team.find(c=>c.active)?.id;
 if(it.petSlot&&!petId){$('item').textContent='เรียกสัตว์ที่ต้องการสวมก่อน';return}
 enqueue({type:it.egg?'incubate':it.petSlot?'petEquip':'use',from:selected,id:it.id,petId});
};
$('petFilter').onchange=()=>enqueue({type:'filter',min:Number($('petFilter').value)});
$('claim').onclick=()=>enqueue({type:'claim',id:snapshot?.hatch?.id});
function renderPets(s){
 const h=s.hatch,m=s.monster;
 $('hunt').textContent=m?(m.boss?'ราชาสไลม์ · มีโอกาสได้ไข่':'สไลม์ '+m.count+'/4 ก่อนราชาสไลม์ปรากฏ'):'ไปลานฝึกเพื่อหาไข่จากราชาสไลม์';
 $('hatch').textContent=!h?'ตู้ฟักว่าง · เลือกไข่จากกระเป๋า':h.name+' · '+(h.wait?Math.floor(h.wait/60)+':'+String(h.wait%60).padStart(2,'0'):'ฟักแล้ว');
 $('claim').hidden=!h||h.wait>0;
 const c=s.team.find(c=>c.active);
 $('petInfo').textContent=c?c.name+' · '+rarity[c.tier]+' · '+c.talent+' · Lv.'+c.level+' · EXP '+c.xp+'/'+c.goal+
  ' · โจมตี '+c.attack+' · ป้องกัน '+c.defense+' · แต้ม '+c.points:'เรียกสัตว์เพื่อจัดการค่าสเตตัสและอุปกรณ์';
 $('petTools').hidden=!c;
 if(!c)return;
 for(const stat of ['str','vit']){
   $(stat).disabled=!c.points;
   $(stat).onclick=()=>enqueue({type:'petStat',stat,petId:c.id});
 }
 for(const [slot,label] of Object.entries(petLabels)){
   const b=$('pet-'+slot);
   b.disabled=!c.gear[slot];
   b.textContent=c.gear[slot]?'ถอด '+c.gear[slot]:label+' · ว่าง';
   b.onclick=()=>enqueue({type:'petRemove',slot,petId:c.id});
 }
}
$('move').onclick=()=>{moving=!moving;paintBag()};
const parts={weapon:'อาวุธ',head:'หมวก',armor:'เกราะ',arms:'แขน',pants:'กางเกง',feet:'รองเท้า',neck:'สร้อย',ring:'แหวน',cape:'ผ้าคลุม',wings:'ปีก'};
const rarity=['','ทั่วไป','พิเศษ','หายาก','มหากาพย์','ตำนาน'];
let worn=null;
function affixText(a){
 return (a.stat==='atk'?'โจมตี':'ป้องกัน')+' +'+a.value;
}
function renderSmith(it){
 const box=$('forgeTools');
 box.replaceChildren();
 if(!it?.offers||moving){$('smith').open=false;return}
 const line=text=>{
   const p=document.createElement('p');p.textContent=text;box.appendChild(p);
 };
 const button=(text,onclick)=>{
   const b=document.createElement('button');b.textContent=text;b.onclick=onclick;box.appendChild(b);
 };
 const {upgrade,star,reroll}=it.offers;
 const from=selected,version=revision;
 function offer(mode,label,q,risk,options={},available=true){
   const cost=q.gold+(options.lock!=null?q.lockCost:0);
   const title=label+' · '+cost+' Gold · สำเร็จ '+q.chance+'%';
   button(title,()=>{
     if(order||version!==revision||selected!==from)return;
     const message=['ช่อง '+(from+1)+' '+describe(it),title,risk,'ยืนยันดำเนินการ?'].join('\n');
     if(window.confirm(message))enqueue({type:'forge',mode,from,id:it.id,...options});
   });
   box.children[box.children.length-1].disabled=!available||snapshot.progress.gold<cost;
 }
 line('มี '+snapshot.progress.gold+' Gold · แต่ละขั้นและดาวเพิ่มค่าหลัก 1 หน่วย');
 if(upgrade){
   const count=bag.slots.filter(x=>x?.name==='ผลึกน้ำค้าง').length;
   const risk='ใช้ผลึกน้ำค้าง 1 ชิ้น'+(upgrade.chance<100?' · หากพลาดจะเสียของหลักพร้อมดาว ผลึก และ Gold':'');
   line(risk+' (มี '+count+') · +7 ได้คุณสมบัติ 2 ช่อง');
   offer('upgrade','ตีบวก → +'+((it.plus??0)+1),upgrade,risk,{},count>0);
 }else line('ตีบวกเต็มแล้ว');
 if(reroll){
   line('สุ่มเฉพาะคุณสมบัติทั่วไป ค่าที่ไม่ได้ล็อกอาจลดลง');
   const risk='คงระดับ ดาว และเอฟเฟกต์พิเศษไว้';
   offer('reroll','สุ่มทั้งสองช่อง',reroll,risk);
   it.affixes.forEach((a,lock)=>offer('reroll','ล็อกช่อง '+(lock+1)+' '+affixText(a)+' แล้วสุ่มอีกช่อง',reroll,risk,{lock}));
 }
 if(star){
   line('เพิ่มดาว → ★'+((it.stars??0)+1)+' · เลือกของชื่อและความหายากเดียวกันที่จะเสีย แม้พลาดก็เสียชิ้นนี้และ Gold แต่ของหลักยังอยู่');
   let found=false;
   bag.slots.forEach((x,i)=>{
     if(!x||x.id===it.id||x.slot!==it.slot||x.name!==it.name||x.tier!==it.tier)return;
     found=true;
     offer('star','ใช้ช่อง '+(i+1)+' '+describe(x),star,'ชิ้นที่เลือกเป็นวัตถุดิบและ Gold จะถูกใช้เสมอ หากพลาดของหลักและดาวยังอยู่',{material:x.id});
   });
   if(!found)line('ยังไม่มีชิ้นที่ใช้เพิ่มดาวได้');
 }else line('ดาวเต็มแล้ว');
}
function describe(it){
 if(it.total)return it.name+' +'+(it.plus??0)+' ★'+(it.stars??0)+' · '+rarity[it.tier]+
   ' · โจมตี '+it.total.atk+' ป้องกัน '+it.total.def+
   (it.affixes?' · '+it.affixes.map(affixText).join(' / '):'');
 if(it.egg)return it.name+' · ฟัก '+it.minutes+' นาที';
 if(it.petSlot)return it.name+' · '+({weapon:'โจมตี +3',armor:'ป้องกัน +2',charm:'โจมตีเร็วขึ้น'})[it.petSlot];
 if(it.skill)return it.name+' · '+it.category+(snapshot?.skills.known.some(k=>k.key===it.skill)?' · ตำราซ้ำ +5 EXP':'');
 const bonus=it.slot?(it.atk?'โจมตี +'+it.atk:'ป้องกัน +'+it.def):it.heal?'ฟื้น '+it.heal+' HP':'วัสดุ';
 return it.name+' · '+rarity[it.tier]+' · '+bonus;
}
$('equip').onclick=()=>{
 if(worn){
   const item=bag.equipped?.[worn];
   if(item)enqueue({type:'unequip',slot:worn,id:item.id});
 }else if(bag.slots[selected]?.slot){
   enqueue({type:'equip',from:selected,id:bag.slots[selected].id});
 }
};
function renderGear(){
 const gear=bag.equipped??{};
 if(!gear[worn])worn=null;
 const it=worn?gear[worn]:bag.slots[selected];
 $('equip').hidden=!it?.slot||moving;
 $('equip').textContent=worn?'ถอด':'สวมใส่';
 $('weapon').textContent=gear.weapon?.name??'อุปกรณ์';
 $('item').textContent=moving?'แตะช่องปลายทางเพื่อย้ายหรือสลับ':it?
   describe(it)+(!worn&&gear[it.slot]?' · เปลี่ยนจาก '+describe(gear[it.slot]):''):
   'เลือกของในกระเป๋าเพื่อสวม หรือเลือกของที่สวมอยู่เพื่อถอด';
 Object.entries(parts).forEach(([slot,name],i)=>{
   const b=$('gear').children[i]||$('gear').appendChild(document.createElement('button'));
   const item=gear[slot];
   b.disabled=!item||moving;
   b.textContent=(item?.icon??'—')+' '+name;
   b.className=item?'tier'+item.tier:'';
   b.setAttribute('aria-pressed',String(worn===slot));
   b.onclick=()=>{worn=slot;selected=null;paintBag()};
 });
}

let shop=null,marketKey='';
function renderCommerce(){
 const gold=snapshot?.progress.gold;
 $('commerce').hidden=!shop||snapshot.world.map!=='town'||moving;
 if($('commerce').hidden)return;
 const vault=bag.vault??[],item=bag.slots[selected],price=shop.prices[selected];
 const full=!bag.slots.includes(null);
 const version=revision,from=selected;
 function submit(cmd,prompt){
   if(order||version!==revision||snapshot.world.map!=='town'||moving)return;
   if(!prompt||window.confirm(prompt))enqueue(cmd);
 }
 $('deposit').hidden=$('sell').hidden=!item;
 $('deposit').disabled=vault.length>=shop.capacity;
 $('deposit').textContent=$('deposit').disabled?'คลังเต็ม':'ฝากเข้าคลัง';
 $('deposit').onclick=()=>submit({type:'deposit',from,id:item.id});
 $('sell').disabled=price==null;
 $('sell').textContent=price==null?'ร้านไม่รับซื้อ':'ขาย · '+price+' Gold';
 $('sell').onclick=()=>{
   const warning=item.tier>=3||item.plus||item.stars?'⚠ อุปกรณ์หายากหรือผ่านการอัปเกรด\n':'';
   submit({type:'sell',from,id:item.id,price,confirm:true},
     warning+'ช่อง '+(from+1)+' · '+describe(item)+'\nขายให้ NPC รับ '+price+' Gold เหลือ '+(gold+price)+' Gold\nซื้อคืนชิ้นเดิมไม่ได้ ยืนยันขาย?');
 };
 const key=version+'/'+gold;
 if(key===marketKey)return;
 marketKey=key;
 $('vaultTitle').textContent='คลังส่วนตัว '+vault.length+'/'+shop.capacity+(full?' · กระเป๋าเต็ม':'');
 $('shopTitle').textContent='ร้านค้า NPC · มี '+gold+' Gold'+(full?' · กระเป๋าเต็ม':'');
 function button(parent,text,disabled,onclick){
   const b=document.createElement('button');
   b.textContent=text;b.disabled=disabled;b.onclick=onclick;
   $(parent).appendChild(b);
 }
 $('vaultList').replaceChildren();
 if(!vault.length){
   const hint=document.createElement('p');hint.textContent='เลือกของในกระเป๋าแล้วแตะฝากเข้าคลัง';
   $('vaultList').appendChild(hint);
 }
 vault.forEach((it,i)=>button('vaultList','ถอน '+it.icon+' '+describe(it),full,
   ()=>submit({type:'withdraw',from:i,id:it.id})));
 $('stock').replaceChildren();
 for(const {sku,item,price} of shop.stock){
   const title='ซื้อ '+item.icon+' '+describe(item)+' · '+price+' Gold';
   button('stock',title,full||gold<price,()=>submit({type:'buy',sku,price},title+'\nคงเหลือ '+(gold-price)+' Gold ยืนยันซื้อ?'));
 }
}
function paintBag(){
 const item=bag.slots[selected];
 $('bagTitle').textContent='กระเป๋า '+bag.slots.filter(Boolean).length+'/80';
 $('auto').checked=bag.auto;
 $('petFilter').value=String(bag.petMin??0);
 renderGear();
 renderSmith(item);
 renderListing();
 renderCommerce();
 $('smith').hidden=snapshot?.world.map!=='town'||!item?.offers||moving;
 $('use').hidden=!(item?.heal||item?.skill||item?.egg||item?.petSlot)||moving;
 $('use').textContent=item?.egg?'เริ่มฟัก':item?.petSlot?'สวมให้สัตว์ที่เรียก':item?.skill?(snapshot?.skills.known.some(k=>k.key===item.skill)?'เพิ่ม EXP':'เรียน'):'ใช้ยา';
 $('move').hidden=!item;
 $('move').textContent=moving?'ยกเลิก':'ย้าย';
 bag.slots.forEach((it,i)=>{
   const b=$('bagSlots').children[i]||$('bagSlots').appendChild(document.createElement('button'));
   b.textContent=it?.icon||String(i+1);
   b.className=it?'filled tier'+it.tier:'';
   b.setAttribute('aria-label','ช่อง '+(i+1)+' '+(it?.name||'ว่าง'));
   b.setAttribute('aria-pressed',String(i===selected));
   b.onclick=()=>{
     worn=null;
     if(moving){
       if(selected!==i)enqueue({type:'move',from:selected,to:i,id:bag.slots[selected].id});
       moving=false;
     }else selected=it?i:null;
     paintBag();
   };
 });
}
function inventory(s){
 if(s.bag){
   const keep=bag?.slots[selected]?.id;
   bag=s.bag;revision=s.bagVersion;shop=s.shop;
   const at=keep?bag.slots.findIndex(it=>it?.id===keep):-1;
   selected=at<0?null:at;
   moving=false;
   paintBag();
 }
 const count=s.drops.filter(d=>d.near).length;
 $('collect').disabled=!count;
 $('collect').textContent='เก็บทั้งหมด'+(count?' ('+count+')':'');
}
c.onclick=e=>{
 if(!snapshot?.drops.length)return;
 const r=c.getBoundingClientRect();
 const x=(e.clientX-r.left)*c.width/r.width,y=(e.clientY-r.top)*c.height/r.height;
 const hit=snapshot.drops.find(d=>d.near&&Math.hypot(d.x-x,d.y-y)<30);
 if(hit)enqueue({type:'take',id:hit.id});
};
function drawDrops(drops){
 for(const d of drops){
   ellipse(d.x,d.y+9,13,5,'#17352666');
   ellipse(d.x,d.y,13,13,d.locked?'#52615a':d.near?'#ffda80':'#fff1c2');
   g.textAlign='center';g.font='17px system-ui';
   g.fillText(d.locked?'🔒':d.icon,d.x,d.y+6);
 }
}

let travel,allocation;
const labelsByKey={STR:'ดาบ / มือเปล่า',VIT:'พลังชีวิต',AGI:'ความเร็วโจมตี',DEX:'พลังโจมตีทุก 2 แต้ม',INT:'ไม้เท้า / MP',LUX:'โอกาสคริติคอล'};
function progress(s){
 const v=s.progress;
 const values={
   level:'Lv. '+v.level,health:'HP '+v.hp+'/'+v.maxHP,mana:'MP '+v.mp+'/'+v.maxMP,
   xp:'EXP '+v.xp+'/'+v.goal,gold:v.gold+' Gold',notice:s.notice,
   points:'สเตตัส · เหลือ '+v.points+' แต้ม',
   power:'โจมตี '+v.power+' · ป้องกัน '+v.defense+' · รับดาเมจสวน '+v.counter+' · ทุก '+(v.cooldown/1000).toFixed(2)+' วินาที · คริติคอล '+(100*v.crit).toFixed(1)+'%'
 };
 for(const [id,value] of Object.entries(values)){
   if($(id).textContent!==value)$(id).textContent=value;
 }
 Object.entries(labelsByKey).forEach(([key,label],i)=>{
   const b=$('attributes').children[i]||$('attributes').appendChild(document.createElement('button'));
   const title=key+' '+v.stats[key]+'  +  '+label;
   if(b.textContent!==title)b.textContent=title;
   b.disabled=!v.points||!!allocation;
   b.onclick=()=>{if(!allocation&&snapshot?.progress.points)allocation=key};
 });
}
$('travel').onclick=()=>{
 if(!snapshot)return;
 travel=snapshot.world.map==='town'?'field':'town';
 $('travel').disabled=true;
 reset();
};
let exchangeData=null,exPage=0,exKey='';
function exchangeQuery(){
 if(!$('exchange').open||$('exchange').hidden)return '';
 return '&exchange='+encodeURIComponent(exchangeData?.tag??'')+
   '&q='+encodeURIComponent($('exQuery').value||'')+'&tier='+($('exTier').value||0)+'&page='+exPage;
}
$('exQuery').oninput=$('exTier').onchange=()=>{exPage=0};
$('exPrev').onclick=()=>{exPage=Math.max(0,exPage-1)};
$('exNext').onclick=()=>{if(exchangeData?.more)exPage=exchangeData.page+1};
$('exOpen').onclick=()=>{
 $('exchange').open=$('exOwn').open=true;
 $('exOwn').scrollIntoView?.({block:'nearest'});
 $('exPrice').focus();
};
function exchangeSelection(it,blocked){
 $('exOpen').hidden=blocked||snapshot?.world.map!=='town'||!!snapshot?.trade;
 $('exList').disabled=!!blocked||!!snapshot?.trade;
 $('exSelected').textContent=blocked?'เลือกของที่ยังไม่ได้ตั้งขายในกระเป๋า':'ช่อง '+(selected+1)+' · '+describe(it);
 const version=revision,from=selected;
 $('exList').onclick=()=>{
   if(blocked||version!==revision||from!==selected)return;
   const price=Number($('exPrice').value);
   if(!Number.isSafeInteger(price)||price<1){$('exPrice').focus();return}
   const warning=it.tier>=3||it.plus||it.stars?'⚠ ตรวจราคาของหายากหรือของอัปเกรด\n':'';
   if(window.confirm(warning+'ฝากตลาดกลาง · '+describe(it)+'\nราคา '+price+' Gold · ขายได้แม้ออฟไลน์ ยืนยัน?'))
     queueStall({channel:'exchange',type:'list',price,version,from,itemId:it.id});
 };
}
function renderExchange(s){
 const panel=$('exchange');
 panel.hidden=s.world.map!=='town';
 if(panel.hidden){panel.open=false;$('exOpen').hidden=true;return}
 if(s.exchange)exchangeData=s.exchange;
 if(!panel.open)return;
 const note=s.trade?'จบการแลกเปลี่ยนก่อนใช้ตลาดกลาง':s.notice;
 if($('exNotice').textContent!==note)$('exNotice').textContent=note;
 const data=exchangeData;
 if(!data)return;
 const version=revision,gold=s.progress.gold;
 const key=[data.tag,version,gold,!!s.trade].join('/');
 if(key===exKey)return;
 exKey=key;
 const full=!bag.slots.includes(null);
 $('exGold').textContent='มี '+gold+' Gold'+(full?' · กระเป๋าเต็ม':'');
 $('exCount').textContent='ของฉัน '+data.mine.length+'/'+data.capacity+' · รับเงินได้ '+data.mine.filter(x=>x.sold).length+' รายการ';
 $('exPage').textContent='หน้า '+(data.page+1);
 $('exPrev').disabled=!data.page;$('exNext').disabled=!data.more;
 function rows(id,entries,own){
   const host=$(id);host.replaceChildren();
   if(!entries.length)host.textContent=own?'ยังไม่มีรายการ':'ไม่พบสินค้า';
   for(const entry of entries){
     const {price,item,sold}=entry;
     const type=own?(sold?'claim':'cancel'):'buy';
     const action={claim:'รับเงิน',cancel:'ถอนคืน',buy:'ซื้อ'}[type];
     const b=document.createElement('button');
     b.textContent=action+' · '+describe(item)+' · '+price+' Gold';
     if(sold)b.className='paid';
     b.disabled=!!s.trade||(!sold&&full)||(!own&&gold<price);
     b.onclick=()=>{
       if(version!==revision)return;
       const detail=own?(sold?'รับเงินเข้าตัวละคร':'นำของกลับเข้ากระเป๋า'):'คงเหลือ '+(gold-price)+' Gold';
       if(window.confirm(b.textContent+'\n'+detail+' ยืนยัน?'))
         queueStall({channel:'exchange',type,id:entry.id,price,version});
     };
     host.appendChild(b);
   }
 }
 rows('exMine',data.mine,true);rows('exOffers',data.offers,false);
}
let stallOrder=null,market=null,stallKey='';
$('openShop').onclick=()=>{
 $('stalls').open=$('myShop').open=true;
 $('myShop').scrollIntoView?.({block:'nearest'});
 $('askPrice').focus();
};
function renderListing(){
 const it=bag?.slots[selected];
 const live=market?.stores.find(store=>store.seller===snapshot.self);
 const listed=live?.items.some(x=>x.item.id===it?.id);
 const blocked=!it||it.egg||it.skill||it.petSlot||listed||moving;
 exchangeSelection(it,!!blocked);
 $('openShop').hidden=!!blocked||snapshot?.world.map!=='town'||!!snapshot?.trade;
 $('listItem').disabled=!!blocked||!!snapshot?.trade;
 $('listingName').textContent=listed?'ชิ้นนี้ตั้งขายแล้ว':blocked?'เลือกอุปกรณ์ผู้เล่น ยา วุ้น หรือผลึกในกระเป๋า':'ช่อง '+(selected+1)+' · '+describe(it);
 const version=revision,from=selected;
 $('listItem').onclick=()=>{
   if(blocked||version!==revision||from!==selected)return;
   const price=Number($('askPrice').value);
   if(!Number.isSafeInteger(price)||price<1){$('askPrice').focus();return}
   const warning=it.tier>=3||it.plus||it.stars?'⚠ ของหายากหรือผ่านการอัปเกรด ตรวจราคาอีกครั้ง\n':'';
   if(window.confirm(warning+'ตั้งขายช่อง '+(from+1)+' · '+describe(it)+'\nราคา '+price+' Gold เมื่อมีผู้ซื้อจะโอนของทันที ยืนยัน?'))
     queueStall({type:'list',itemId:it.id,from,price,version});
 };
}
function queueStall(cmd){
 if(!stallOrder&&!tradeOrder&&!order&&!travel)stallOrder=cmd;
}
function renderStalls(s){
 const panel=$('stalls');
 panel.hidden=s.world.map!=='town';
 if(panel.hidden){$('openShop').hidden=true;market=null;stallKey='';panel.open=false;return}
 if(s.market)market=s.market;
 if(!market)return;
 const gold=s.progress.gold;
 const key=[market.revision,revision,gold,!!s.trade].join('/');
 const note=s.trade?'จบการแลกเปลี่ยนก่อนใช้ร้านค้า':s.notice;
 if($('stallNotice').textContent!==note)$('stallNotice').textContent=note;
 if(key===stallKey)return;
 stallKey=key;
 renderListing();
 const mine=market.stores.find(x=>x.seller===s.self);
 const version=revision;
 $('stallTitle').textContent='ร้านผู้เล่น · '+market.stores.length+' ร้าน';
 $('stallBalance').textContent='มี '+gold+' Gold'+(bag.slots.includes(null)?'':' · กระเป๋าเต็ม');
 $('myTitle').textContent='ร้านของฉัน · '+(mine?.items.length??0)+'/'+market.limit+' ชิ้น';
 function button(parent,title,fn){
   const b=document.createElement('button');b.textContent=title;b.onclick=fn;parent.appendChild(b);return b;
 }
 const expanded=new Set(Array.from($('browse').children).filter(d=>d.open).map(d=>d.owner));
 for(const id of ['myStock','browse','receipts'])$(id).replaceChildren();
 if(mine){
   for(const {key,item,price} of mine.items)
     button($('myStock'),'ถอน · '+describe(item)+' · '+price+' Gold',()=>queueStall({type:'remove',key}));
   button($('myStock'),'ปิดร้าน',()=>queueStall({type:'close'}));
 }
 for(const store of market.stores){
   if(store===mine)continue;
   const details=document.createElement('details'),title=document.createElement('summary');
   const name=store.name+' · '+store.seller.slice(0,6);
   details.owner=store.seller;details.open=expanded.has(store.seller);
   title.textContent=name+' · '+store.items.length+' ชิ้น';
   details.appendChild(title);$('browse').appendChild(details);
   for(const {key,item,price} of store.items){
     const label='ซื้อ '+describe(item)+' · '+price+' Gold';
     button(details,label,()=>{
       if(window.confirm('ร้าน '+name+'\n'+label+'\nคงเหลือ '+(gold-price)+' Gold ยืนยันซื้อ?'))
         queueStall({type:'buy',seller:store.seller,key,price,version});
     }).disabled=!!s.trade||gold<price||!bag.slots.includes(null);
   }
 }
 for(const r of bag.receipts??[]){
   const line=document.createElement('p');
   line.textContent=new Date(r.at).toLocaleString('th-TH',{timeZone:'Asia/Bangkok'})+
     (r.delta>0?' · ขายให้ ':' · ซื้อจาก ')+r.peer+' · '+r.peerId.slice(0,6)+' · '+describe(r.item)+' · '+(r.delta>0?'+':'')+r.delta+' Gold';
   $('receipts').appendChild(line);
 }
 if(!bag.receipts?.length)$('receipts').textContent='ยังไม่มีรายการ';
}
let tradeOrder=null,tradeKey='',tradeId='';
function sendTrade(cmd){
 if(!stallOrder&&!tradeOrder&&!order&&!travel)tradeOrder=cmd;
}
function renderTrade(s){
 const panel=$('tradePanel'),t=s.trade;
 panel.hidden=s.world.map!=='town';
 if(panel.hidden){tradeKey=tradeId='';panel.open=false;return}
 const peers=t?[]:(s.roster??s.players).filter(p=>p.id!==s.self);
 const key=t?[t.id,t.phase,t.revision,t.mine.ready,t.theirs.ready].join('/'):'list/'+peers.map(p=>p.id).join(',');
 if($('tradeNotice').textContent!==s.notice)$('tradeNotice').textContent=s.notice;
 if(key===tradeKey)return;
 tradeKey=key;
 if(t&&tradeId!==t.id)panel.open=true;
 tradeId=t?.id??'';
 $('tradeActions').replaceChildren();
 $('tradeItems').replaceChildren();
 $('tradeBody').hidden=t?.phase!=='open';
 function button(parent,label,action){
   const b=document.createElement('button');
   b.textContent=label;b.onclick=action;
   $(parent).appendChild(b);
   return b;
 }
 if(!t){
   $('tradeTitle').textContent='แลกเปลี่ยน · '+(peers.length?'เลือกผู้เล่นในเมือง':'รอผู้เล่นคนอื่นเข้าเมือง');
   for(const p of peers)button('tradeActions',p.name+' · '+p.id.slice(0,6),()=>sendTrade({type:'invite',peer:p.id}));
   return;
 }
 const who=t.name+' · '+t.peer.slice(0,6);
 const act=(type,data={})=>sendTrade({type,id:t.id,revision:t.revision,...data});
 $('tradeTitle').textContent=({waiting:'รอการตอบรับจาก ',incoming:'คำขอจาก ',open:'แลกเปลี่ยนกับ '})[t.phase]+who;
 if(t.phase==='incoming')button('tradeActions','รับคำขอ',()=>act('accept'));
 button('tradeActions',t.phase==='incoming'?'ปฏิเสธ':'ยกเลิก',()=>act('cancel'));
 if(t.phase!=='open')return;
 function summary(label,side){
   return [label+' · '+(side.ready?'ยืนยันแล้ว':'รอยืนยัน'),side.gold+' Gold',
     ...side.items.map(x=>describe(x.item))].join('\n');
 }
 const give=summary('คุณให้',t.mine),receive=summary('คุณรับ',t.theirs);
 $('give').textContent=give;$('receive').textContent=receive;
 const input=$('tradeGold'),gold=s.progress.gold;
 input.value=String(t.mine.gold);input.max=String(gold);
 $('offerGold').onclick=()=>{
   const amount=Number(input.value);
   if(!input.value||!Number.isSafeInteger(amount)||amount<0||amount>gold){
     input.value=String(t.mine.gold);return;
   }
   act('gold',{gold:amount});
 };
 $('tradeHelp').textContent='มี '+gold+' Gold · แตะเพื่อเพิ่มหรือนำออก ('+t.mine.items.length+'/'+t.limit+') · เปลี่ยนข้อเสนอแล้วต้องยืนยันใหม่ทั้งคู่';
 bag.slots.forEach((item,from)=>{
   if(!item||item.egg||item.skill||item.petSlot)return;
   const added=t.mine.items.some(x=>x.item.id===item.id);
   const b=button('tradeItems',(added?'เอาออก':'เพิ่ม')+' ช่อง '+(from+1)+' · '+describe(item),
     ()=>act('toggle',{from,itemId:item.id,version:s.bagVersion}));
   b.setAttribute('aria-pressed',String(added));
   b.disabled=!added&&t.mine.items.length>=t.limit;
 });
 const approve=$('approveTrade');
 const nothing=side=>!side.items.length&&!side.gold;
 approve.disabled=t.mine.ready||nothing(t.mine)&&nothing(t.theirs);
 approve.textContent=t.mine.ready?'ยืนยันแล้ว · รออีกฝ่าย':'ตรวจสอบและยืนยัน';
 approve.onclick=()=>{
   if(input.value!==String(t.mine.gold)){input.focus();approve.textContent='กดตั้งยอด Gold ก่อนยืนยัน';return}
   const warning=nothing(t.theirs)?'⚠ คุณจะไม่ได้รับสิ่งใดกลับมา\n':'';
   if(window.confirm(warning+'แลกเปลี่ยนกับ '+who+'\n'+give+'\n\n'+receive+'\nยืนยันรายการนี้?'))act('confirm');
 };
}
function area(s){
 const inTown=s.world.map==='town';
 $('smith').hidden=!inTown||!bag?.slots[selected]?.offers||moving;
 if(!inTown)$('commerce').hidden=true;
 else if(shop&&!moving&&($('commerce').hidden||marketKey!==revision+'/'+s.progress.gold))renderCommerce();
 if($('receipt').textContent!==s.notice)$('receipt').textContent=s.notice;
 $('area').textContent=inTown?'เมือง':'ลานฝึก';
 $('attack').disabled=inTown;
 $('travel').textContent=inTown?'ไปลานฝึก':'กลับเมือง';
 if(travel===s.world.map)travel=undefined;
 $('travel').disabled=!!travel;
}
let session,slot,pending,teamKey;
function report(e){
 $('error').textContent=({'401':'ตรวจสอบ ID และรหัส หรือเข้าสู่ระบบใหม่','409':'ตรวจชื่อและช่องที่เลือกอีกครั้ง','429':'ลองใหม่ในอีกหนึ่งนาที'})[e.message]||'เชื่อมต่อไม่ได้';
}
function lobby(heroes){
 $('join').hidden=$('hint').hidden=!!heroes;
 $('heroes').hidden=!heroes;
 $('make').hidden=true;
 $('error').textContent='';
 document.querySelector('h2').textContent=heroes?'เลือกตัวละคร':'ประตูสู่โลกใหม่';
 $('grid').replaceChildren();
 if(!heroes)return;
 for(let i=0;i<6;i++){
   const hero=heroes.find(h=>h.slot===i);
   const b=document.createElement('button');
   b.textContent=hero?hero.name+' · '+hero.gender+'  →':'+ ช่อง '+(i+1);
   b.className=hero?'':'quiet';
   b.onclick=async()=>{
     if(!hero){slot=i;$('make').hidden=false;$('hero').focus();return}
     $('heroes').inert=true;
     try{
       const j=await api('/api/enter',{session,slot:i});
       session=null;token=j.token;seq=0;pending=undefined;teamKey=null;
       $('team').replaceChildren();$('weapon').textContent='อุปกรณ์';
       $('lobby').hidden=true;$('game').hidden=false;poll(++epoch);
     }catch(e){report(e)}finally{$('heroes').inert=false}
   };
   $('grid').append(b);
 }
}
$('join').onsubmit=async e=>{
 e.preventDefault();$('join').inert=true;
 try{
   const j=await api('/api/'+e.submitter.value,{login:$('login').value,password:$('pass').value});
   session=j.session;$('pass').value='';lobby(j.heroes);
 }catch(e){report(e)}finally{$('join').inert=false}
};
$('make').onsubmit=async e=>{
 e.preventDefault();$('heroes').inert=true;
 try{
   const j=await api('/api/create',{session,slot,name:$('hero').value.trim(),gender:$('gender').value});
   $('hero').value='';lobby(j.heroes);
 }catch(e){report(e)}finally{$('heroes').inert=false}
};
$('back').onclick=()=>{api('/api/logout',{session}).catch(()=>{});session=null;lobby()};
function renderTeam(team){
 const key=JSON.stringify(team);
 if(teamKey===key)return;
 teamKey=key;
 team.forEach((pet,i)=>{
   const b=$('team').children[i]||$('team').appendChild(document.createElement('button'));
   b.textContent=(pet.active?'เก็บ ':'เรียก ')+pet.name+' Lv.'+pet.level+' · '+(pet.wait?'พัก '+Math.floor(pet.wait/60)+':'+String(pet.wait%60).padStart(2,'0'):pet.hp+'/'+pet.maxHP);
   b.disabled=!!pet.wait;
   b.setAttribute('aria-pressed',String(pet.active));
   b.onclick=()=>pending=pet.active?null:pet.id;
 });
}
function reset(){keys.clear();stick={x:0,y:0};pointer=null;$('stick').firstElementChild.style.transform='';attack=false;}
let socialData=null,socialOrder=null,recipient=null,socialKey='',unread=0,lastChat='';
const personName=p=>p.name+' · '+p.id.slice(0,6);
function socialSend(type,args={}){
 if(socialOrder||!token)return false;
 socialOrder={type,...args};return true;
}
function targetChat(person){
 recipient=person;
 $('audience').textContent=person?'กระซิบถึง '+personName(person):'ทุกคนในแผนที่';
 $('mapChat').hidden=!person;
}
$('mapChat').onclick=()=>targetChat(null);
$('chatSend').onclick=()=>{
 const text=$('chatText').value.trim();
 if(text&&socialSend(recipient?'whisper':'map',{peer:recipient?.id,text}))$('chatText').value='';
};
$('chatText').onkeydown=e=>{
 if(e.key==='Enter'&&!e.isComposing){e.preventDefault();$('chatSend').onclick()}
};
function renderSocial(s){
 const panel=$('socialPanel');
 if(s.social)socialData=s.social;
 const d=socialData;
 if(!d)return;
 panel.hidden=false;
 if($('socialNote').textContent!==s.notice)$('socialNote').textContent=s.notice;
 const peers=panel.open?(s.roster??s.players).filter(q=>q.id!==s.self):[];
 const key=[d.rev,panel.open,s.world.map,...peers.map(q=>q.id)].join('/');
 if(socialKey===key)return;
 socialKey=key;
 const tail=d.chat.at(-1);
 if(tail){
   const stamp=tail.from.id+'/'+tail.at;
   if(lastChat!==stamp&&tail.from.id!==s.self)unread++;
   lastChat=stamp;
 }
 if(panel.open)unread=0;
 const count=d.requests.length+Number(!!d.invite);
 $('socialTitle').textContent='แชต · เพื่อน · ปาร์ตี้'+(count?' · คำเชิญ '+count:'')+(unread?' · มีข้อความใหม่':'');
 if(!panel.open)return;
 targetChat(recipient);
 function button(host,title,onclick){
   const b=document.createElement('button');b.textContent=title;b.onclick=onclick;host.appendChild(b);
 }
 function line(host,text){
   const p=document.createElement('span');p.textContent=text;host.appendChild(p);
 }
 const requests=$('socialRequests'),party=$('partyTools'),log=$('chatLog');
 const previousTop=log.scrollTop,nearBottom=log.scrollHeight-previousTop-log.clientHeight<32;
 for(const el of [requests,party,log,$('friendsList'),$('localList')])el.replaceChildren();
 for(const m of d.chat){
   const row=document.createElement('p');
   if(m.to)row.className='private';
   const channel=m.to?(m.from.id===s.self?'กระซิบถึง '+personName(m.to):'กระซิบจาก '+personName(m.from)):
     (m.map==='town'?'เมือง':'ลานฝึก')+' · '+personName(m.from);
   row.textContent=channel+' › '+m.text;
   log.appendChild(row);
 }
 log.scrollTop=nearBottom||log.children.length===1?log.scrollHeight:previousTop;
 if(!d.chat.length)log.textContent='ยังไม่มีข้อความ';
 for(const r of d.requests){
   line(requests,personName(r.from)+' ขอเป็นเพื่อน');
   for(const type of ['accept','reject'])button(requests,type==='accept'?'รับเพื่อน':'ปฏิเสธ',
     ()=>socialSend(type,{peer:r.from.id,key:r.key}));
 }
 if(d.invite){
   line(requests,personName(d.invite.from)+' เชิญเข้าปาร์ตี้');
   for(const type of ['join','decline'])button(requests,type==='join'?'เข้าร่วม':'ปฏิเสธ',()=>socialSend(type,{key:d.invite.key}));
 }
 if(d.party){
   line(party,'ปาร์ตี้ '+d.party.members.length+'/'+d.party.limit+' · '+d.party.members.map(x=>(x.id===d.party.leader?'★ ':'')+x.name).join(' / '));
   button(party,'ออกจากปาร์ตี้',()=>socialSend('leave'));
 }else button(party,'สร้างปาร์ตี้',()=>socialSend('create'));
 function row(host,q,friend,online){
   const el=document.createElement('div');el.className='bagTools';host.appendChild(el);
   line(el,personName(q)+(friend?(online?' · ออนไลน์':' · ออฟไลน์'):''));
   if(online){
     button(el,'กระซิบ',()=>{targetChat(q);$('chatText').focus()});
     if(d.party?.leader===s.self&&!d.party.members.some(x=>x.id===q.id))
       button(el,'เชิญเข้าปาร์ตี้',()=>socialSend('invite',{peer:q.id}));
   }
   if(friend)button(el,'ลบเพื่อน',()=>{
     if(window.confirm('ลบ '+personName(q)+' ออกจากรายชื่อเพื่อน?'))socialSend('unfriend',{peer:q.id});
   });
   else if(!d.friends.some(x=>x.id===q.id))button(el,'เพิ่มเพื่อน',()=>socialSend('friend',{peer:q.id}));
 }
 $('friendsTitle').textContent='เพื่อนออนไลน์ '+d.friends.filter(x=>x.online).length+'/'+d.friends.length;
 for(const q of d.friends)row($('friendsList'),q,true,q.online);
 for(const q of peers)row($('localList'),q,false,true);
 if(!peers.length)$('localList').textContent='ยังไม่มีผู้เล่นคนอื่นในแผนที่';
}
async function poll(run){
 const t=token;
 if(!t||run!==epoch)return;
 try{
   const x=stick.x+(keys.has('d')||keys.has('arrowright')?1:0)-(keys.has('a')||keys.has('arrowleft')?1:0);
   const y=stick.y+(keys.has('s')||keys.has('arrowdown')?1:0)-(keys.has('w')||keys.has('arrowup')?1:0);
   const pet=pending;
   // An explicit null recalls a pet. Empty optional actions can be omitted.
   const command={token:t,seq:seq++,x:x||undefined,y:y||undefined,
     attack:attack||keys.has(' ')||undefined,pet,travel,spend:allocation,
     inventory:order??undefined,skill:pendingSkill??undefined,trade:tradeOrder??undefined,
     stall:stallOrder??undefined,social:socialOrder??undefined};
   attack=false;pendingSkill=socialOrder=stallOrder=tradeOrder=order=null;allocation=undefined;
   await api('/api/input',command);
   if(run!==epoch)return;
   if(pending===pet)pending=undefined;
   const query='?frame='+stream.ack+'&bag='+revision+'&market='+(market?.revision??-1)+
     exchangeQuery()+'&social='+(socialData?.rev??-1);
   const packet=await api('/api/state'+query,undefined,t);
   if(run!==epoch)return;
   const s=stream.read(packet);
   snapshot=s;
   renderSkills(s);inventory(s);progress(s);area(s);renderSocial(s);
   renderTrade(s);renderStalls(s);renderExchange(s);renderTeam(s.team);renderPets(s);
   $('status').textContent='● ออนไลน์ (ทดสอบ)';
   $('count').textContent='ผู้เล่น '+(s.roster??s.players).length;
   $('who').textContent=s.players.find(p=>p.id===s.self)?.name||'';
 }catch(e){
   if(run!==epoch)return;
   $('status').textContent='การเชื่อมต่อขัดข้อง';
   if(e.message==='401'){exit(false);return}
 }
 if(run===epoch)loopTimer=setTimeout(()=>poll(run),80);
}
function exit(send=true){const t=token;token=null;++epoch;clearTimeout(loopTimer);stream.reset();snapshot=null;travel=undefined;allocation=undefined;
 $('panel').open=false;
 $('petTools').hidden=true;$('claim').hidden=true;
 for(const id of ['petInfo','hunt','hatch'])$(id).textContent='';
 pendingSkill=null;chosen=null;skillSignature='';
 $('spellbook').open=false;
 for(const id of ['library','hotbar','dest'])$(id).replaceChildren();
 $('skillTitle').textContent='คลังสกิล';$('skillHelp').textContent='';
 socialData=socialOrder=recipient=null;socialKey=lastChat='';unread=0;
 $('socialPanel').open=false;$('socialPanel').hidden=true;$('chatText').value='';
 for(const id of ['chatLog','friendsList','localList','partyTools','socialRequests','audience','socialNote'])$(id).replaceChildren();
 exchangeData=null;exKey='';exPage=0;$('exchange').open=$('exOwn').open=false;
 $('exPrice').value=$('exQuery').value='';$('exTier').value='0';
 for(const id of ['exOffers','exMine','exSelected','exCount','exGold'])$(id).replaceChildren();
 stallOrder=market=null;stallKey='';$('stalls').open=false;$('askPrice').value='';
 for(const id of ['browse','myStock','receipts','listingName'])$(id).replaceChildren();
 tradeKey=tradeId='';tradeOrder=null;$('tradePanel').open=false;
 for(const id of ['tradeItems','tradeActions','give','receive'])$(id).replaceChildren();
 shop=null;marketKey='';$('commerce').hidden=true;
 for(const id of ['stock','vaultList','forgeTools'])$(id).replaceChildren();
 $('shopPanel').open=$('vaultPanel').open=false;
 $('gear').replaceChildren();worn=null;$('equip').hidden=true;$('bagPanel').open=false;bag=null;revision=-1;selected=null;moving=false;order=null;
 $('bagSlots').replaceChildren();$('item').textContent='';$('bagTitle').textContent='กระเป๋า 0/80';
 $('auto').checked=false;$('collect').disabled=true;
 for(const id of ['who','count','area','level','health','mana','gold','xp','notice','power','points'])$(id).textContent='';
 $('attributes').replaceChildren();reset();lobby();$('game').hidden=true;$('lobby').hidden=false;$('status').textContent='ยังไม่เชื่อมต่อ';if(send&&t)api('/api/leave',{token:t}).catch(()=>{});}
$('exit').onclick=()=>exit();function toggleGear(){
 $('bagPanel').open=!$('bagPanel').open;
 if($('bagPanel').open)$('bagPanel').scrollIntoView?.({block:'nearest'});
}
$('weapon').onclick=toggleGear;$('attack').onclick=()=>attack=true;
window.addEventListener('keydown',e=>{if(!token||['INPUT','SELECT'].includes(e.target?.tagName)||e.target===$('tradeGold')||e.target===$('askPrice'))return;const k=e.key.toLowerCase();if(/^[1-8]$/.test(k)&&!e.repeat)useSlot(Number(k)-1);if(['w','a','s','d','arrowup','arrowdown','arrowleft','arrowright',' ','e'].includes(k)){e.preventDefault();keys.add(k);if(k==='e'&&!e.repeat)toggleGear();}});window.addEventListener('keyup',e=>keys.delete(e.key.toLowerCase()));window.addEventListener('blur',reset);document.addEventListener('visibilitychange',()=>{if(document.hidden)reset();});
const joystick=$('stick');function move(e){const r=joystick.getBoundingClientRect();let x=(e.clientX-r.left-r.width/2)/32,y=(e.clientY-r.top-r.height/2)/32;const n=Math.max(1,Math.hypot(x,y));stick={x:x/n,y:y/n};joystick.firstElementChild.style.transform=`translate(${stick.x*29}px,${stick.y*29}px)`;}joystick.onpointerdown=e=>{if(pointer!==null)return;pointer=e.pointerId;joystick.setPointerCapture(pointer);move(e);};joystick.onpointermove=e=>{if(e.pointerId===pointer)move(e);};function stop(e){if(e.pointerId===pointer){pointer=null;stick={x:0,y:0};joystick.firstElementChild.style.transform='';}}joystick.onpointerup=stop;joystick.onpointercancel=stop;joystick.onlostpointercapture=stop;
function ellipse(x,y,rx,ry,color){g.fillStyle=color;g.beginPath();g.ellipse(x,y,rx,ry,0,0,Math.PI*2);g.fill();}function line(x,y,xx,yy,w,color){g.strokeStyle=color;g.lineWidth=w;g.lineCap='round';g.beginPath();g.moveTo(x,y);g.lineTo(xx,yy);g.stroke();}function text(t,x,y,color='#fff'){g.font='13px system-ui';g.textAlign='center';g.strokeStyle='#193438';g.lineWidth=3;g.strokeText(t,x,y);g.fillStyle=color;g.fillText(t,x,y);}
function player(p,now){let {x,y,dx,dy}=p;if(p.pet){
 const mount=p.pet==='ม้า';
 const px=mount?x:x>55?x-32:x+32;
 ellipse(px,y+17,16,5,'#18342540');
 g.font='28px system-ui';g.textAlign='center';
 g.fillText(mount?'🐎':p.pet==='หมาป่า'?'🐺':p.pet==='มังกร'?'🐉':'🦊',px,y+16);
 if(mount)y-=14;
}const bob=p.moving?Math.sin(now/85)*2:0;ellipse(x,y+12,18,7,'#204c394d');line(x-5,y+3,x-7+bob,y+15,7,'#374852');line(x+5,y+3,x+7-bob,y+15,7,'#374852');ellipse(x,y-5,12,15,p.id===snapshot.self?'#e9fbff':'#edc38a');const drawWeapon=()=>{if(p.weapon==='none')return;const a=Math.atan2(dy,dx)+(p.attacking?Math.sin(now/60)*0.65:0);const hx=x+Math.cos(a)*13,hy=y+Math.sin(a)*10-5;line(x,y-6,hx,hy,6,'#f4c8a1');line(hx,hy,hx+Math.cos(a)*27,hy+Math.sin(a)*27,p.weapon==='staff'?5:7,p.weapon==='staff'?'#a47b50':'#d7eff4');if(p.weapon==='staff')ellipse(hx+Math.cos(a)*27,hy+Math.sin(a)*27,5,5,'#91f5ff');};if(dy<0)drawWeapon();ellipse(x,y-22+bob,15,15,'#78553d');ellipse(x+dx*4,y-19+bob+dy*2,12,11,'#f4c8a1');if(dy>=-.4){ellipse(x+dx*5-4,y-20+bob,1.5,2,'#263841');ellipse(x+dx*5+4,y-20+bob,1.5,2,'#263841');}if(dy>=0)drawWeapon();text('Lv.'+p.level+' '+p.name,x,y-43,p.id===snapshot.self?'#c5ffff':'#fff');}
function draw(now){requestAnimationFrame(draw);if(!snapshot)return;const me=snapshot.players.find(p=>p.id===snapshot.self);
if(!me)return;
g.save();
if(snapshot.world.map==='town'){
 const {width,height}=snapshot.world;
 const x=Math.max(0,Math.min(width-c.width,me.x-c.width/2));
 const y=Math.max(0,Math.min(height-c.height,me.y-c.height/2));
 g.translate(-Math.round(x),-Math.round(y));
 g.fillStyle='#23473b';g.fillRect(0,0,width,height);
 if(town.naturalWidth)g.drawImage(town,0,0,width,height);
 else text(town.complete?'โหลดภาพเมืองไม่ได้':'กำลังโหลดเมือง',x+c.width/2,y+100);
}else{
g.fillStyle='#79a987';g.fillRect(0,0,960,640);for(let y=0;y<640;y+=40)for(let x=0;x<960;x+=40){g.fillStyle=(x+y)%80?'#75a482':'#7cab8a';g.fillRect(x,y,40,40);}g.fillStyle='#b8c39a';g.beginPath();g.ellipse(480,320,245,150,0,0,Math.PI*2);g.fill();for(const [x,y] of [[72,65],[850,90],[110,540],[870,555],[220,120],[720,520]]){ellipse(x,y+12,31,11,'#416c5255');ellipse(x,y-15,28,31,'#42775f');ellipse(x-10,y-29,17,19,'#54936b');}}const m=snapshot.monster;const actors=snapshot.players.map(p=>({y:p.y,draw:()=>player(snapshot.world.map==='town'?{...p,y:p.y+15}:p,now)}));if(m?.hp>0)actors.push({y:m.y,draw:()=>{ellipse(m.x,m.y+12,21,7,'#30594355');ellipse(m.x,m.y-3,m.boss?34:23,m.boss?24:17,m.boss?'#eaae44':'#62dbad');ellipse(m.x-7,m.y-5,3,4,'#244a41');ellipse(m.x+7,m.y-5,3,4,'#244a41');g.fillStyle='#28463c';g.fillRect(m.x-24,m.y-31,48,5);g.fillStyle='#d4f5ac';g.fillRect(m.x-24,m.y-31,48*m.hp/m.maxHP,5);text(m.boss?'ราชาสไลม์':'สไลม์ทดสอบ',m.x,m.y-38);}});actors.sort((a,b)=>a.y-b.y).forEach(a=>a.draw());drawDrops(snapshot.drops);g.restore();}requestAnimationFrame(draw);
