import {installSapphireAudio} from './sapphire-audio.js?v=5.4.1';
import {paintCrabGear} from './crab-gear.js?v=5.4.1';
import {paintCove} from './cove-landscape.js?v=5.4.1';
import {installMonitor} from './performance-monitor.js?v=5.4.1';
import {adaptiveEffects} from './adaptive-effects.js?v=5.4.1';
import {castHistory} from './cast-history.js?v=5.4.1';
import {areaTargets,paintAreaGuide,areaLayout,paintAreaBadge,paintPartyGuide,paintPartyMarker} from './area-guide.js?v=5.4.1';
import {supportReadout,castBlock,castBlockKey,activeControl,mpShortfall,teamReach,supportTargets} from './support-ready.js?v=5.4.1';
import {partyNames,crabGear,crabDropChance,sapphireBonus,wearsSapphire,hasSapphireSet,isWildMap,isCombatMap,placeName,derived,supportRange,ailmentLabels,lowHP,criticalHP,healPercent,isHPHeal,needsHealGuide} from './stats.js?v=5.4.1';
import {normalizePetName} from './petnames.js';
import {comparisonFor} from './petprofile.js';
import {receiver} from './wire.js?v=5.4.1';
import {walkRelay} from './walk.js?v=5.4.1';
import {installPing} from './ping.js?v=5.4.1';
import {motionView} from './motion.js?v=5.4.1';
import {heroRenderer} from './hero.js?v=5.4.1';
import {creatureRenderer} from './reactions.js?v=5.4.1';
import {buddyRenderer,buddyKinds} from './buddy-motion.js?v=5.4.1';
const buddies=buddyRenderer(()=>document.createElement('canvas'));
const creatures=creatureRenderer(()=>document.createElement('canvas'));
const crystal=installSapphireAudio(window,document.getElementById('sapphireSound'));
const heroes=heroRenderer(()=>document.createElement('canvas'),crystal.play);
const stream=receiver();
const solo=window.feedDaysSolo;
const poses=motionView();
const renderTime=()=>typeof performance==='undefined'?0:performance.now();
const $=id=>document.getElementById(id),c=$('map'),g=c.getContext('2d');let token=null,seq=0,snapshot=null,stick={x:0,y:0},keys=new Set(),attack=false,loopTimer=null,epoch=0;let pointer=null;
const readiness=supportReadout($('supportReady'),tag=>document.createElement(tag));
let pendingSkill=null,chosen=null,skillSignature='';
const skillHistory=castHistory($,tag=>document.createElement(tag),!solo);
const castLog=skillHistory.entries;
function castProblem(s,skill){
 if(failures)return 'ขาดการเชื่อมต่อ';
 if(away||document.hidden)return 'พักหน้าจอ';
 if(travel)return 'กำลังย้ายแผนที่';
 if(!s||!skill)return 'ชุดสกิลเปลี่ยน';
 if(s.progress.hp<=0)return 'หมดสติ';
 const cause=castBlockKey(s);
 if(cause)return 'ติด'+conditions[cause][0];
 if(skill.wait)return 'คูลดาวน์ '+skill.wait.toFixed(1)+' วิ';
 const lack=mpShortfall(s,skill),weapon=missingWeapon(skill,localPlayer(s)?.weapon);
 if(lack)return 'ขาด '+lack+' MP';
 if(weapon)return 'ต้องถือ'+weaponNames[weapon];
 return '';
}
function dropCast(reason){
 if(pendingSkill?.type!=='cast')return;
 skillHistory.cancel(pendingSkill,reason);
 pendingSkill=null;
}
function sendSkill(command,entry){
 if(!token||pendingSkill)return skillHistory.update(entry,'blocked',token?'มีคำสั่งก่อนหน้ารอส่ง':'ออกจากเกมแล้ว');
 pendingSkill=command;
 if(entry)skillHistory.queue(command,entry);
 if(offensiveCast(command))wakeCombat();
}
function attackSkill(skill){
 return !!skill&&!skill.target&&skill.category!=='รักษา';
}
function offensiveCast(cmd){
 return cmd?.type==='cast'&&attackSkill(snapshot?.skills?.known?.find(k=>k.key===cmd.key));
}
function cancelOffensiveCast(){
 if(offensiveCast(pendingSkill))dropCast('เป้าหมายเดิมใช้ไม่ได้');
 if(skillPress?.offensive)endSkillPress('เป้าหมายเดิมใช้ไม่ได้');
}
let pickAlly=null;
function stopPicking(reason='ปิดการเลือกเพื่อน'){
 if(pickAlly){
   if(pickAlly.entry?.state==='choosing')skillHistory.update(pickAlly.entry,'cancelled',reason);
   clearSelfWarning();
 }
 pickAlly=null;
 if($('supportBox').open)$('supportBox').close();
 $('supportList').replaceChildren();
}
const buffNames={rally:'โจมตี',ward:'ป้องกัน',renew:'HP',spring:'MP'};
const conditions={
 poison:[ailmentLabels.poison,'3 หน่วยทุก 2 วิ × 3 ครั้ง'],
 root:[ailmentLabels.root,'4 วิ · เดินไม่ได้'],
 silence:[ailmentLabels.silence,'4 วิ · ร่ายสกิลไม่ได้'],
 stun:[ailmentLabels.stun,'2 วิ · เดิน โจมตี และร่ายสกิลไม่ได้'],
 slow:[ailmentLabels.slow,'4 วิ · เดินช้าลงครึ่งหนึ่ง เว้นช่วงโจมตีปกตินานขึ้น 50%']
};
function ailmentLine(active){
 if(!active)return '';
 const labels=[];
 for(const key in conditions){
   const seconds=active[key];
   if(Number.isInteger(seconds)&&seconds>0)labels.push(conditions[key][0]+'\u202f'+seconds+'\u202fวิ');
 }
 return labels.join(' · ');
}
function shieldText(v){
 return v?.shield?'โล่ '+v.shield[0]+'\u202f('+v.shield[1]+'\u202fวิ)':'';
}
function buffLine(v){
 if(!v)return '';
 const labels=[];
 for(const key in buffNames){
   if(v[key]?.[1]>0)labels.push(buffNames[key]+' +'+v[key][0]+'\u202f('+v[key][1]+'\u202fวิ)');
 }
 return labels.join(' · ');
}
function supportDetails(s){
 const amount=s.amount;
 const cost=s.mp+' MP · คูลดาวน์ '+s.cooldown/1000+' วิ · ระยะ '+s.range;
 if(s.interval){
   const who=s.key==='renew'?'ฟื้น HP ทีมรวมตัวเอง':'ฟื้น MP เฉพาะเพื่อน';
   return [who+' ครั้งละ '+amount+' ทุก '+s.interval/1000+' วิ × '+s.duration/s.interval+' ครั้ง',cost];
 }
 const text={mend:'ฟื้น HP เพื่อน 1 คน สูงสุด '+amount,
   bloom:'ฟื้น HP ทีมรวมตัวเอง สูงสุดคนละ '+amount,
   rally:'โจมตีทีม +'+amount+' นาน '+s.duration/1000+' วิ',
   ward:'ป้องกันทีม +'+amount+' นาน '+s.duration/1000+' วิ',
   shield:'โล่รับความเสียหายให้ทั้งทีม คนละ '+amount+' หน่วย นาน '+s.duration/1000+' วิ',
   cleanse:'ล้างสถานะผิดปกติทั้งหมดให้ตัวเองและเพื่อนในระยะ',
   flow:'ส่ง MP ให้เพื่อน 1 คน สูงสุด '+amount};
 return [text[s.key],cost];
}
function teamCast(s,skill,slot,entry){
 const party=socialData?.party;
 if(!party||party.members.length<2||s.world.map==='town'||skill.wait){
   // Let the server return a reason while retaining the current enemy lock.
   sendSkill({type:'cast',key:skill.key,slot,group:party?.id,practice:!!s.skills.practice},entry);
   return;
 }
 const cmd={type:'cast',key:skill.key,slot,group:party.id,practice:!!s.skills.practice};
 if(skill.target==='party'){sendSkill(cmd,entry);return}
 if(pickAlly||pendingSkill||failures||away||travel)
   return skillHistory.update(entry,'blocked',castProblem(s,skill)||'มีคำสั่งก่อนหน้ารอส่ง');
 reset();desktop?.closeAll();
 const heal=cmd.key==='mend';
 skillHistory.update(entry,'choosing');
 pickAlly={cmd,entry,map:s.world.map,heal,roster:party.members.map(m=>m.id).join('/')};
 clearSelfWarning();
 $('supportBox').setAttribute('data-skill',skill.key);
 $('supportTitle').textContent=skill.name;
 $('supportHint').textContent=supportDetails(skill)[0]+' · ใช้ '+skill.mp+' MP · ระยะ '+skill.range;
 updatePicker(s,party);
 // Populate before opening so the browser can size and focus the dialog once.
 // Validation in updatePicker can also cancel a stale press.
 if(pickAlly)$('supportBox').showModal();
}
function clearSelfWarning(){
 setHidden('supportSelf',true);
 updateText('supportSelf','');
 updateText('supportAlert','');
 if(pickAlly){
   if(pickAlly.lock)$('supportSelf').setAttribute('data-immobile','');
   pickAlly.tenths=0;pickAlly.lock='';
 }
}
function personalWarningTenths(s,now){
 // "inside" describes the viewer. The target lock and the party mask
 // describe different things and can both be absent during a real hazard.
 const w=s.bossWarning;
 return w?.inside===true&&isWildMap(s.world.map)&&s.bossState?.[2]>0&&!away&&!failures&&!document.hidden?
   creatures.boss.warningTenths(now,w):0;
}
function personalLock(s,tenths){
 return tenths&&s.progress?.hp>0?movementLock(s.progress):'';
}
function lockedWarning(lock,w,tenths){
 return conditions[lock][0]+' · '+attackName(w)+' '+(tenths/10).toFixed(1)+' วิ';
}
function lockedMessage(lock,w){
 return 'คุณอยู่ใน'+attackName(w)+(lock==='stun'?' ติดสตัน':' ถูกตรึงร่าง')+' เดินไม่ได้';
}
function updateSelfWarning(s,now,tenths=personalWarningTenths(s,now),lock=personalLock(s,tenths)){
 if(!pickAlly?.heal)return;
 if(!tenths){
   if(pickAlly.tenths)clearSelfWarning();
   return;
 }
 const w=s.bossWarning;
 if(pickAlly.tenths===tenths&&pickAlly.attack===w.kind&&pickAlly.lock===lock)return;
 if(pickAlly.lock!==lock)$('supportSelf').setAttribute('data-immobile',lock);
 pickAlly.lock=lock;
 pickAlly.tenths=tenths;
 pickAlly.attack=w.kind;
 const message='คุณอยู่ใน'+attackName(w);
 // Announce the hazard once. The visual timer changes every tenth of a second.
 updateText('supportAlert',lock?lockedMessage(lock,w):message+' กดยกเลิกเพื่อกลับไปหลบ');
 updateText('supportSelf',lock?lockedWarning(lock,w,tenths):'⚠ '+message+' · '+(tenths/10).toFixed(1)+' วิ');
 setHidden('supportSelf',false);
}
function showHealDanger(button,label){
 const badge=button.children[4];
 if(badge.textContent===label&&badge.hidden===!label)return;
 badge.textContent=label;
 badge.hidden=!label;
 button.setAttribute('data-danger',label?'on':'off');
}
function showHealShield(button,v,map){
 // The party snapshot already carries both values after absorption. Never
 // count shield points as HP or predict the outcome of a pending hit.
 const badge=button.children[5];
 const label=v?.map===map&&v.hp>0&&v.shield?.[0]>0&&v.shield[1]>0?shieldText(v):'';
 if(badge.textContent===label&&badge.hidden===!label)return;
 badge.textContent=label;
 badge.hidden=!label;
}
function showMendHealth(button,v,gain){
 const bar=button.children[2],forecast=button.children[7],heart=button.children[8];
 const critical=!!v&&criticalHP(v);
 if(heart.hidden!==!critical){
   button.setAttribute('data-critical',String(critical));
   heart.hidden=!critical;
 }
 // An unreachable ally can be critical. Only show a result we can cast now.
 const after=gain?v.hp+gain:0;
 // The native progress value stays at current HP. Paint the projection
 // behind it at full precision even when the rounded label is unchanged.
 const fill=gain?after*100/v.maxHP+'% 100%':'';
 if(bar.style.backgroundSize!==fill)bar.style.backgroundSize=fill;
 const percent=gain?healPercent(after,v.maxHP):'';
 const stillCritical=gain&&critical&&criticalHP({hp:after,maxHP:v.maxHP});
 const label=percent?(stillCritical?'ยังวิกฤต ':'หลังฮีล ')+percent+'%':'';
 if(forecast.textContent===label&&forecast.hidden===!percent)return;
 forecast.textContent=label;
 forecast.hidden=!percent;
 if(stillCritical)forecast.setAttribute('data-still-critical','true');
 else forecast.removeAttribute('data-still-critical');
 if(percent)forecast.setAttribute('data-percent',percent);
 else forecast.removeAttribute('data-percent');
}
// Match the status icons above a teammate. Each duration comes from the
// same party snapshot, independent of shield absorption and heal eligibility.
const mendEffects=['stun','root','silence','slow','poison'];
function addHealEffects(button){
 const group=button.appendChild(document.createElement('span'));
 group.className='healEffects';
 for(const key of mendEffects){
   const badge=group.appendChild(document.createElement('span'));
   badge.className=key==='poison'?'healPoison':'healCondition';
   badge.setAttribute('data-condition',key);
 }
}
function showHealEffects(group,v,map){
 const active=v?.map===map&&v.hp>0?v.ailments:null;
 for(let i=0;i<mendEffects.length;i++){
   const key=mendEffects[i],seconds=active?.[key];
   const badge=group.children[i];
   const label=Number.isInteger(seconds)&&seconds>0&&seconds<100?
     conditions[key][0]+' '+seconds+' วิ':'';
   if(badge.textContent===label&&badge.hidden===!label)continue;
   badge.textContent=label;
   badge.hidden=!label;
 }
}
function clearHealDanger(){
 if(!pickAlly?.risk)return;
 pickAlly.risk=0;
 for(const row of $('supportList').children)showHealDanger(row,'');
}
// A touch release on a skill can open the dialog under the finger and
// deliver its click to a newly visible row, even with detail === 0.
// Accept pointer clicks only when the press began on that dialog button.
function pickerButton(button,activate){
 button.onpointerdown=e=>{
   if(pickAlly&&!button.disabled)pickAlly.press={button,id:e.pointerId};
 };
 button.onpointercancel=e=>{
   if(pickAlly?.press?.id===e.pointerId)pickAlly.press=null;
 };
 button.onclick=e=>{
   const press=pickAlly?.press;
   if(pickAlly)pickAlly.press=null;
   if(e?.pointerType||e?.pointerId>0||e?.detail){
     if(press?.button!==button||e.pointerId>0&&e.pointerId!==press.id)return;
   }
   activate();
 };
}
// The field and the manual picker rank the same eligible friends. Compare
// actual HP fractions before truncating and keep party order for ties.
function lowestMend(s,party){
 let best;
 for(const member of party.members){
   if(member.id===s.self)continue;
   const slot=s.partyVitals?.findIndex(v=>v.id===member.id);
   const v=s.partyVitals?.[slot];
   if(!v||v.map!==s.world.map||teamReach(s.compass?.[slot])!=='near'||
      !Number.isSafeInteger(v.hp)||!Number.isSafeInteger(v.maxHP)||v.hp<=0||v.hp>=v.maxHP)continue;
   if(!best||v.hp/v.maxHP<best.hp/best.maxHP)best={id:v.id,name:member.name,hp:v.hp,maxHP:v.maxHP};
 }
 return best;
}

let afterBloom=null,nextMend=null;
let mendMarkerId,markerLayout,markerObserver,mendButton;
function confirmHealing(s,cmd){
 if(cmd?.type!=='cast'||(cmd.key!=='bloom'&&cmd.key!=='mend')||!snapshot)return;
 // A rejected command, a teammate's heal or an old cooldown on reconnect
 // must never start a recommendation. Cooldown starts only after commit.
 const before=snapshot.skills.known.find(k=>k.key===cmd.key);
 const after=s.skills.known.find(k=>k.key===cmd.key);
 if(!before||before.wait!==0||!(after?.wait>0)||cmd.practice!==!!s.skills.practice)return;
 afterBloom=null;
 if(cmd.key!=='bloom'||cmd.group!==socialData?.party?.id||snapshot.world.map!==s.world.map)return;
 afterBloom={group:cmd.group,map:s.world.map,practice:cmd.practice,
   roster:socialData.party.members.map(m=>m.id).join('/')};
}
function followUpMend(s,party){
 if(!afterBloom)return null;
 const {group,map,practice,roster}=afterBloom;
 if(!party||party.id!==group||s.world.map!==map||!!s.skills.practice!==practice||
    party.members.map(m=>m.id).join('/')!==roster||!(s.progress.hp>0)||
    !s.skills.bar.includes('bloom')||!s.skills.bar.includes('mend')||
    !s.skills.known.some(k=>k.key==='bloom'&&k.wait>0)){
   afterBloom=null;return null;
 }
 const card=s.skills.known.find(k=>k.key==='mend');
 if(!card||card.wait||!Number.isSafeInteger(card.amount)||card.amount<=0||
    castBlockKey(s)||mpShortfall(s,card)||travel)return null;
 return lowestMend(s,party)??null;
}
// Range and team HP can change without a skills packet. Keep the same
// button and pointer capture when the recommendation changes mid-press.
function syncMendButton(s){
 const slot=nextMend?s.skills.bar.indexOf('mend'):-1;
 const button=slot<0?null:$('hotbar').children[slot];
 const ready=button&&!button.disabled?button:null;
 if(mendButton!==ready){
   mendButton?.removeAttribute('data-mend-next');
   mendButton?.removeAttribute('aria-description');
   mendButton=ready;
   mendButton?.setAttribute('data-mend-next','');
 }
 if(!mendButton)return;
 const hint='แนะนำให้ฮีล '+nextMend.name+' ต่อหลังฮีลหมู่ กดเพื่อเลือกเป้าหมาย';
 if(mendButton.getAttribute?.('aria-description')!==hint)mendButton.setAttribute('aria-description',hint);
}
function updatePicker(s,party){
 if(!pickAlly)return;
 const {cmd,map,roster,heal}=pickAlly;
 const skill=s.skills.known.find(k=>k.key===cmd.key);
 if(!party||castBlock(s)||cmd.group!==party.id||map!==s.world.map||s.skills.bar[cmd.slot]!==cmd.key||
    cmd.practice!==!!s.skills.practice||!skill||skill.wait||mpShortfall(s,skill)||
    party.members.map(m=>m.id).join('/')!==roster)
   return stopPicking(castProblem(s,skill)||'ปาร์ตี้ แผนที่ หรือช่องสกิลเปลี่ยน');
 const list=$('supportList'),mana=cmd.key==='flow';
 const now=renderTime();
 updateSelfWarning(s,now);
 pickAlly.risk=heal?activePartyRisk(s,now):0;
 const danger=pickAlly.risk?'⚠ '+attackName(s.bossWarning):'';
 const suggested=heal?lowestMend(s,party):null;
 let count=0,best=null,lowest=1;
 party.members.forEach(member=>{
   if(member.id===s.self)return;
   const slot=s.partyVitals?.findIndex(q=>q.id===member.id);
   const v=s.partyVitals?.[slot],code=s.compass?.[slot];
   const reach=teamReach(code);
   const value=mana?v?.mp:v?.hp,max=mana?v?.maxMP:v?.maxHP;
   const hasVitals=Number.isSafeInteger(value)&&value>=0&&Number.isSafeInteger(max)&&max>0;
   const reason=!v||v.map!==map?'ต่างแผนที่':v.hp<=0?'หมดสติ':
      reach==='unknown'?'ไม่ทราบระยะ':reach==='far'?partyArrow(code)+' อยู่นอกระยะ':
      heal&&(!hasVitals||!Number.isSafeInteger(skill.amount)||skill.amount<=0)?'ข้อมูลไม่ครบ':
      !(value<max)?(mana?'MP เต็ม':'HP เต็ม'):'';
   let b=list.children[count++];
   if(!b){
     b=document.createElement('button');
     b.setAttribute('type','button');
     for(const tag of ['strong','small','progress','em'])b.appendChild(document.createElement(tag));
     if(heal){
       b.appendChild(document.createElement('span')).className='healDanger';
       b.appendChild(document.createElement('span')).className='healShield';
       addHealEffects(b);
       b.appendChild(document.createElement('span')).className='healForecast';
       const heart=b.appendChild(document.createElement('span'));
       heart.className='healCritical';
       heart.setAttribute('role','img');
       heart.setAttribute('aria-label','HP วิกฤต ต่ำกว่า 15%');
       b.setAttribute('data-critical','false');
       heart.hidden=true;
     }
     pickerButton(b,()=>{
       if(b.disabled||pickAlly?.cmd!==cmd||!token||pendingSkill||failures||away)return;
       sendSkill({...cmd,ally:member.id},pickAlly.entry);stopPicking();
     });
     list.appendChild(b);
   }
   const [name,detail,bar]=b.children;
   const stat=mana?'MP':'HP';
   const gain=reason?0:Math.min(skill.amount,max-value);
   if(name.textContent!==member.name){
     name.textContent=member.name;
     bar.setAttribute('aria-label',stat+' '+member.name);
   }
   const line=reason||stat+' '+value+'/'+max+' · +'+gain;
   if(detail.textContent!==line)detail.textContent=line;
   const hidden=v?.map!==map||!hasVitals,cap=hasVitals?max:1,amount=hasVitals?value:0;
   if(bar.hidden!==hidden)bar.hidden=hidden;
   if(bar.max!==cap)bar.max=cap;
   // An untouched progress element is indeterminate even though value is 0.
   if(bar.value!==amount||bar.position===-1)bar.value=amount;
   if(b.disabled!==!!reason)b.disabled=!!reason;
   // Exposure and healing eligibility are independent. A friend at full HP
   // or out of range can still be in the attack, even while the button is disabled.
   if(heal){
     showMendHealth(b,v,gain);
     showHealDanger(b,exposedAlly(s,pickAlly.risk,slot)?danger:'');
     showHealShield(b,v,map);
     showHealEffects(b.children[6],v,map);
   }
   if(!reason&&(heal?member.id===suggested?.id:value/max<lowest)){best=b;lowest=value/max}
 });
 // Keep the roster stable under a finger even as health and range change.
 for(const b of list.children){
   const selected=b===best;
   const badge=b.children[3];
   const visible=selected||heal&&!b.disabled;
   if(visible){
     const bar=b.children[2];
     const label=heal?(selected?'แนะนำ · ':'HP ')+healPercent(bar.value,bar.max)+'%':
       'แนะนำ · MP '+Math.min(99,Math.max(Number(lowest>0),Math.round(lowest*100)))+'%';
     if(badge.textContent!==label)badge.textContent=label;
   }
   if(badge.hidden===!visible&&b.getAttribute?.('data-recommended')===String(selected))continue;
   b.setAttribute('data-recommended',String(selected));
   badge.hidden=!visible;
 }
}
// Only effects that stop movement or casting trigger the group warning.
// Poison and slow still appear in the regular readout and Cleanse count.
function movementLock(v){
 return activeControl(v.ailments?.stun)?'stun':activeControl(v.ailments?.root)?'root':'';
}
function controlledAlly(s,v){
 if(!v||!v.id||v.id===s.self||v.map!==s.world.map||!(v.hp>0)||!v.ailments)return false;
 if(!isCombatMap(v.map))return false;
 return !!movementLock(v)||activeControl(v.ailments.silence);
}
function hideControlAlert(){
 setHidden('controlAlert',true);
 setHidden('controlFar',true);
}
const compassWords=['ขวา','ขวาล่าง','ล่าง','ซ้ายล่าง','ซ้าย','ซ้ายบน','บน','ขวาบน'];
function showControlAlert(s,party){
 if(!party||party.members.length<3||!s.partyVitals||!(s.progress.hp>0)||
    !isCombatMap(s.world.map))return hideControlAlert();
 let total=0,near=0,seen=0,arrows='',directions='';
 // Compass entries use the vitals order. A stale or missing bearing never
 // puts a teammate in range, even if they were nearby in the last snapshot.
 for(const member of party.members){
   const slot=s.partyVitals.findIndex(v=>v.id===member.id);
   if(slot<0||(seen&(1<<slot))||!controlledAlly(s,s.partyVitals[slot]))continue;
   seen|=1<<slot;
   total++;
   const code=s.compass?.[slot],reach=teamReach(code);
   if(reach==='near')near++;
   else if(reach==='far'){
     // Retain party order and repeated bearings. Unknown is not the same as far.
     arrows+=partyArrow(code);
     directions+=(directions?' · ':'นอกระยะ ')+member.name+' ทาง'+compassWords[code-9];
   }
 }
 if(total<2)return hideControlAlert();
 const count=$('controlCount'),far=$('controlFar');
 const label='เพื่อนติด CC '+total+' คน';
 if(count.textContent!==label){
   count.textContent=label;
   count.setAttribute('data-short','CC '+total);
 }
 updateText('controlNear','ในระยะ '+near);
 if(far.textContent!==arrows){
   far.textContent=arrows;
   far.setAttribute('data-size',arrows.length);
 }
 if(far.getAttribute?.('aria-label')!==directions)far.setAttribute('aria-label',directions);
 setHidden('controlFar',!arrows);
 setHidden('controlAlert',false);
}
function clearSupport(){
 afterBloom=nextMend=null;
 syncMendButton();
 syncMendMarker();
 for(const row of $('partyHud').children)if(row.getAttribute?.('data-mend-next')!=null)row.removeAttribute('data-mend-next');
 readiness.clear();
 hideControlAlert();
}
function renderSupport(s,d){
 const party=d.party,active=!!s.skills.practice;
 if(solo||away||failures||document.hidden)clearSupport();
 else{
   nextMend=followUpMend(s,party);
   syncMendButton(s);
   readiness.sync(s,party,nextMend);
   showControlAlert(s,party);
 }
 const canTry=!!party&&party.members.length>1&&s.world.map==='field';
 const cleansing=active&&s.skills.bar[4]==='cleanse';
 for(const id of ['trySupport','trySupportBook']){
   setHidden(id,!canTry);
   if(canTry)updateText(id,active?'คืนชุดสกิลเดิม':'ทดลอง 8 สกิลทีม');
 }
 setHidden('supportDrill',!party);
 setHidden('tryCleanse',!canTry);
 setHidden('conditionDrill',!canTry||!active);
 if(canTry)updateText('tryCleanse',cleansing?'เปลี่ยนช่อง 5 เป็นส่งพลังเวท':'ฝึกชำระล้าง · ช่อง 5');
 if(party)updateText('drillHint',active?
   'ช่อง 1 ฮีลเพื่อน · 2 ฮีลหมู่ · 3 โจมตี ↑ · 4 ป้องกัน ↑ · 5 '+(cleansing?'ชำระล้าง':'ส่ง MP')+' · 6 ฟื้น HP ต่อเนื่อง · 7 ฟื้น MP ให้เพื่อนต่อเนื่อง · 8 โล่แสงดาว · ใช้ MP จริง ไม่เพิ่ม EXP สกิล':
   canTry?'เลือกชุดฝึกหรือสลับช่อง 5 จากส่ง MP เป็นชำระล้าง ใช้ MP จริง ออกจากลานฝึกเพื่อคืนชุดเดิม':
   'ชวนเพื่อนแล้วไปลานฝึกเพื่อทดลอง 8 สกิลทีม เรียนถาวรด้วยตำราจากมอนสเตอร์');
 const own=s.partyVitals?.find(q=>q.id===s.self);
 const status=[active?(cleansing?'ฝึกทีม · ช่อง 5 ชำระล้าง':'ฝึกทีม'):null,shieldText(own),buffLine(own)].filter(Boolean).join(' · ');
 setHidden('buffReadout',!status);
 updateText('buffReadout',status);
 updatePicker(s,party);
}
function setPractice(switchFifth){
 const party=socialData?.party;
 if(!party||party.members.length<2||!snapshot||pendingSkill||snapshot.world.map!=='field')return;
 chosen=null;
 const enabled=switchFifth||!snapshot.skills.practice;
 const cleanse=switchFifth&&!(snapshot.skills.practice&&snapshot.skills.bar[4]==='cleanse');
 sendSkill({type:'practice',enabled,group:party.id,cleanse});
 if(!switchFifth)desktop?.closeAll();
}
$('trySupport').onclick=$('trySupportBook').onclick=()=>setPractice(false);
$('tryCleanse').onclick=()=>setPractice(true);
// Only offer self-directed drills. The server sets strength and duration.
for(const [status,[name,detail]] of Object.entries(conditions)){
 const button=document.createElement('button');
 button.type='button';
 button.value=status;
 button.textContent=name;
 const note=document.createElement('small');
 note.textContent=detail;
 button.appendChild(note);
 button.onclick=()=>{
   const party=socialData?.party;
   if(!party||!snapshot?.skills.practice||snapshot.world.map!=='field'||pendingSkill||failures||away||travel)return;
   sendSkill({type:'drill',status,group:party.id});
   desktop?.closeAll();
 };
 $('drillOptions').appendChild(button);
}
pickerButton($('supportClose'),stopPicking);
$('supportBox').oncancel=()=>stopPicking();
$('supportBox').onkeydown=$('supportBox').onkeyup=e=>e.stopPropagation();

const weaponNames={staff:'ไม้เท้า',sword:'ดาบ'};
const localPlayer=s=>s.players?.find(p=>p.id===s.self);
function missingWeapon(skill,equipped){
 const required=skill?.weapon;
 return required&&Object.hasOwn(weaponNames,required)&&equipped&&equipped!==required?required:'';
}
function useSlot(slot,entry){
 if(pickAlly)return skillHistory.update(entry,'cancelled','กำลังเลือกเพื่อน');
 const key=snapshot?.skills.bar[slot];
 const skill=key&&snapshot.skills.known.find(k=>k.key===key);
 if(key){
   // The bar can arrive before the skill card. Preserve the normal
   // command path and let the server validate unknown or stale slots.
   entry??=skillHistory.begin(skill??{key,name:'สกิล'},slot);
   if(castBlockKey(snapshot)||mpShortfall(snapshot,skill)||missingWeapon(skill,localPlayer(snapshot)?.weapon))
     return skillHistory.update(entry,'blocked',castProblem(snapshot,skill));
 }
 if(skill?.target)return teamCast(snapshot,skill,slot,entry);
 if(key)sendSkill({type:'cast',slot,key},entry);
 else if(snapshot){
   chosen=slot;
   desktop?.show('spellbook');
   $('spellbook').open=true;
   renderSkills(snapshot);
   $('spellbook').scrollIntoView?.({block:'nearest'});
 }
}
$('rest').onclick=()=>sendSkill({type:'rest'});
$('clearSkill').onclick=()=>sendSkill({type:'bind',slot:chosen,key:null});
const firstReady=$('firstReady');
function showFirstLesson(s){
 const count=s?.progress?.firstHunt,ready=count===10;
 const active=Number.isInteger(count)&&count>=0&&count<=10;
 setHidden('firstLesson',!active);
 if(firstReady.hidden===ready){
   firstReady.hidden=!ready;
   if(desktop){
     const key=firstReady.parentElement;
     if(ready)key.setAttribute('aria-label','สกิล · มีตำราแรกพร้อมเรียน');
     else key.removeAttribute('aria-label');
   }
 }
 setHidden('firstLearn',!ready);
 if(!active)return;
 const key=s.progress.firstSpell;
 const name=key==='frost'?'เกล็ดน้ำแข็ง':'ประกายไฟ';
 updateText('firstTitle',ready?'ตำรา'+name+(key==='frost'?' · 5 MP':' · 6 MP'):solo?'สกิลใหม่จากการล่า':'สกิลแรกจากการล่า');
 updateText('firstCount',count+'/10');
 const meter=$('firstMeter');
 if(meter.value!==count)meter.value=count;
 setHidden('firstMeter',ready);
 const free=s.skills.bar.indexOf(null);
 updateText('firstHint',!ready?
   'ชนะมอนสเตอร์ปกติ 10 ตัว ถ้ายังไม่ได้เรียนสกิลใหม่ที่ใช้คนเดียวได้ จะได้รับตำราที่นี่':
   s.skills.practice?'คืนชุดสกิลเดิมก่อนเรียน ตำราจะรออยู่ที่นี่':
   'โจมตีได้โดยไม่ต้องถืออาวุธ · '+(free<0?'ช่องเต็ม เรียนเก็บไว้แล้วเลือกช่องเองได้':'เรียนแล้วใส่ช่อง '+(free+1)+' ให้ทันที'));
 if(ready){
   updateText('firstLearn','เรียน'+name);
   $('firstLearn').disabled=!!s.skills.practice||!key;
 }
}
$('firstLearn').onclick=()=>{
 const data=snapshot?.progress;
 if(data?.firstHunt!==10||!data.firstSpell||snapshot.skills.practice||pendingSkill||failures||away||travel)return;
 sendSkill({type:'firstLearn',key:data.firstSpell});
};
const lunarRoles={original:'ต้นฉบับ 100%',heir:'ผู้สืบทอด 70%'};
let lineageGroup=null,lineageList=null,lineageInvite=null,lineageUntil=0;
$('lineageAlert').onclick=()=>{
 if(!snapshot?.lineage||$('lineageAlert').hidden)return;
 reset();desktop?.show('spellbook');
 $('spellbook').open=$('lineageBox').open=true;
 $('lineageTitle').focus();
 $('lineageBox').scrollIntoView?.({block:'start'});
};
$('lineageBox').onkeydown=e=>{if(e.key!=='Escape')e.stopPropagation()};
function lineageAction(action,data={}){
 if(!snapshot?.lineage||failures||away||travel)return;
 sendSkill({type:'lineage',action,...data});
}
$('lineageLearn').onclick=()=>{
 if(snapshot?.lineage?.scroll)lineageAction('learn');
};
function lineageTarget(){
 const info=snapshot?.lineage;
 if(info?.role!=='original'||info.used||info.outgoing||snapshot.world.map!=='town'||
    !lineageGroup||lineageGroup!==socialData?.party?.id)return;
 return info.candidates?.find(p=>String(p.id)===$('lineagePeer').value);
}
$('lineagePeer').onchange=()=>{$('lineageOffer').disabled=!lineageTarget()};
$('lineageOffer').onclick=()=>{
 const target=lineageTarget();
 if(target)lineageAction('offer',{peer:target.id,group:lineageGroup});
};
function renderRecipients(group,peers){
 const members=socialData?.party?.members??peers;
 const key=peers.length?JSON.stringify([peers,members.map(m=>m.id)]):'';
 if(lineageList===key&&lineageGroup===group)return;
 const select=$('lineagePeer'),previous=lineageGroup===group?select.value:'';
 lineageGroup=group;lineageList=key;
 select.replaceChildren();
 setHidden('lineageTeach',!peers.length);
 if(peers.length){
   for(const {id,name} of [{id:'',name:'เลือกเพื่อนในปาร์ตี้'},...peers]){
     const option=document.createElement('option');
     const duplicate=members.some(p=>p.name===name&&p.id!==id);
     const prefix=duplicate?'ลำดับ '+(members.findIndex(p=>p.id===id)+1)+' · ':'';
     option.value=String(id);option.textContent=prefix+name;select.appendChild(option);
   }
 }
 select.value=peers.some(p=>String(p.id)===previous)?previous:'';
 select.onchange();
}
function renderInvitation(invite,incoming){
 const now=Date.now();
 const deadline=now+(invite?.remainingMs??0);
 // Delta frames can repeat the last value. A repeated invitation must never extend its own timer.
 lineageUntil=invite&&invite.id===lineageInvite?Math.min(lineageUntil,deadline):deadline;
 const seconds=Math.max(0,Math.ceil((lineageUntil-now)/1000));
 updateText('lineageTime',invite?(seconds?'เหลือ '+seconds+' วิ':'หมดเวลาแล้ว'):'');
 const id=invite?.id??null;
 if(lineageInvite!==id){
   lineageInvite=id;
   const reply=$('lineageReply');
   reply.replaceChildren();
   if(invite){
     const actions=incoming?[['accept','รับการถ่ายทอด'],['decline','ปฏิเสธ']]:[['cancel','ยกเลิกคำเชิญ']];
     for(const [action,label] of actions){
       const b=document.createElement('button');
       b.type='button';b.textContent=label;
       b.onclick=()=>{
         const current=snapshot?.lineage?.[incoming?'incoming':'outgoing'];
         if(current?.id===id&&Date.now()<lineageUntil)lineageAction(action,{id});
       };
       reply.appendChild(b);
     }
   }
 }
 setHidden('lineageReply',!seconds);
 return seconds;
}
function renderLineage(s){
 const info=s?.lineage,group=socialData?.party?.id;
 const invite=info?.incoming||info?.outgoing;
 const seconds=renderInvitation(invite,!!info?.incoming);
 const canOffer=info?.role==='original'&&!info.used&&!invite&&group&&s.world.map==='town';
 renderRecipients(canOffer?group:null,canOffer?info.candidates??[]:[]);
 setHidden('lineageBox',!info);
 setHidden('lineageLearn',!info?.scroll);
 const alert=info?.incoming&&seconds?'คำเชิญรับวิชา · '+seconds+' วิ':info?.scroll?'เปิดตำรา Unique':'';
 setHidden('lineageAlert',!alert);
 updateText('lineageAlert',alert);
 let tag='',state='',hint='';
 if(!info){
   $('lineageBox').open=false;
 }else if(invite){
   tag=info.incoming?'คำเชิญรับวิชา':'รอตอบรับ';
   state=info.incoming?invite.name+' ต้องการถ่ายทอดวิชาให้คุณ':'ส่งคำเชิญให้ '+invite.name+' แล้ว';
   hint=(info.incoming?'ผู้สืบทอดมีพลัง 70% และถ่ายทอดต่อไม่ได้ · ':'')+
     'อยู่ในปาร์ตี้เดียวกันในเมือง ระยะไม่เกิน 250 หน่วย จนกว่าจะตอบรับ';
 }else if(info.scroll){
   tag='มีตำรา';
   state='คุณได้รับตำราต้นฉบับแล้ว';
   hint='ตำรานี้เก็บไว้ในคลังสกิล แตะเรียนเพื่อเป็นเจ้าของวิชาและถ่ายทอดให้เพื่อน';
 }else if(info.role==='original'){
   tag=lunarRoles.original;
   state=(info.used?'วันนี้ถ่ายทอดแล้ว':'ถ่ายทอดได้อีก 1 คนวันนี้')+' · รีเซ็ต 00:00 น. เวลาไทย';
   hint=info.used?'ถ่ายทอดได้วันละ 1 คน เมื่อตอบรับสำเร็จเท่านั้น':
     'ชวนเพื่อนในปาร์ตี้เดียวกันมาอยู่ในเมือง ระยะไม่เกิน 250 หน่วย ใช้สิทธิ์เมื่อเพื่อนตอบรับภายใน 30 วิ';
 }else if(info.role==='heir'){
   tag=lunarRoles.heir;
   state='รับวิชาจาก '+info.master;
   hint='ใช้วิชานี้ในการต่อสู้เพื่อเพิ่ม EXP สกิลของคุณ ผู้สืบทอดถ่ายทอดต่อไม่ได้';
 }else{
   state=info.claimed?'มีผู้ได้รับตำราต้นฉบับแล้ว':'ตำราต้นฉบับมีเพียง 1 เล่มต่อเซิร์ฟเวอร์';
   hint=info.claimed?'ขอรับวิชาจากเจ้าของต้นฉบับได้ในเมือง ต้องอยู่ปาร์ตี้เดียวกันและห่างไม่เกิน 250 หน่วย':
     'ปราบราชันกวางจันทราในทุ่งแสงจันทร์ มีโอกาสได้ตำรา 5% ลุ้นแยกจากของรางวัลปกติ';
 }
 updateText('lineageTag',tag);
 updateText('lineageState',state);
 updateText('lineageHint',hint);
}
function skillDetails(skill){
 if(skill.target)return supportDetails(skill);
 const heal=skill.category==='รักษา';
 const weapon=weaponNames[skill.weapon];
 const effect=(heal?'ฟื้น HP สูงสุด ':'ดาเมจ ')+skill.amount;
 const range=heal?'ตัวเอง':'ระยะ '+skill.range;
 const area=skill.radius?' · รัศมี '+skill.radius+' สูงสุด 5 ตัว':'';
 const role=skill.key==='lunar'?' · '+lunarRoles[skill.role]:'';
 return [skill.category+' · '+effect+role+(weapon?' · ต้องใช้'+weapon:''),
   skill.mp+' MP · '+skill.cooldown/1000+' วิ · '+range+area];
}
function slotLabel(i,skill){
 return 'ช่อง '+(i+1)+' · '+(skill?skill.name:'ว่าง');
}
// A cast can change EXP on every use. Only build the full list when the
// player can see it, including a window opened between two server replies.
function syncBook({bar,known,practice=false}){
 const ready=snapshot?.progress?.firstHunt===10;
 const signature=JSON.stringify([!!practice,ready,chosen,bar,known.map(k=>[k.key,k.level,k.xp,k.amount,k.role])]);
 if(signature===skillSignature)return;
 skillSignature=signature;
 const list=$('library'),top=list.scrollTop;
 const current=known.find(k=>k.key===bar[chosen]);
 $('skillTitle').textContent='คลังสกิล · '+known.length+' วิชา';
 $('skillHelp').textContent=!known.length?(ready?'กดเรียนด้านบนเมื่อพร้อม ตำราจะรออยู่ที่นี่':'เก็บตำราจากสไลม์ แล้วแตะเรียนในกระเป๋า'):chosen===null?'เลือกช่องด้านบน แล้วแตะสกิลที่ต้องการ':'แตะสกิลเพื่อใส่ช่อง '+(chosen+1)+' · ถ้ามีอยู่แล้วจะสลับช่อง';
 $('slotInfo').textContent=chosen===null?'ใช้งาน '+bar.filter(Boolean).length+' / 8':slotLabel(chosen,current);
 $('clearSkill').disabled=practice||!bar[chosen];
 if(practice){
   $('skillTitle').textContent='ชุดทดลอง · สกิลทีม';
   $('skillHelp').textContent='กดช่อง 1–8 เพื่อฝึกกับเพื่อน ใช้ MP จริง ไม่เพิ่ม EXP และไม่แก้ชุดที่บันทึกไว้';
   $('slotInfo').textContent='สกิลทดลอง 8 วิชา';
 }
 bar.forEach((key,i)=>{
   const b=$('dest').children[i]||$('dest').appendChild(document.createElement('button'));
   const skill=known.find(k=>k.key===key);
   b.disabled=practice;
   b.textContent=String(i+1);
   b.setAttribute('data-skill',key||'');
   b.setAttribute('aria-pressed',String(i===chosen));
   b.title=slotLabel(i,skill);
   b.setAttribute('aria-label',b.title);
   b.onclick=()=>{chosen=chosen===i?null:i;renderSkills(snapshot)};
 });
 list.replaceChildren();
 for(const skill of known){
   const b=document.createElement('button');
   const pos=bar.indexOf(skill.key);
   const title=skill.name+' Lv.'+skill.level;
   const xp=practice?'เฉพาะลานฝึก':'EXP '+skill.xp+'/'+skill.goal;
   const [effect,cost]=skillDetails(skill);
   const where=pos<0?'สำรอง':'ช่อง '+(pos+1);
   b.setAttribute('data-skill',skill.key);
   b.setAttribute('aria-pressed',String(pos===chosen));
   if(desktop){
     for(const [tag,value] of [['strong',title],['small',where],['span',effect],['span',cost],['em',xp]]){
       const line=document.createElement(tag);line.textContent=value;b.append(line);
     }
     b.style.setProperty('--mastery',100*skill.xp/skill.goal+'%');
   }else b.textContent=[where,title,xp,effect,cost].join(' · ');
   b.disabled=practice||chosen===null;
   b.onclick=()=>{if(chosen!==null)sendSkill({type:'bind',slot:chosen,key:skill.key})};
   list.append(b);
 }
 if(top)list.scrollTop=top;
}
let combatLabelsDirty=false,displayedWeapon,displayedDistance=0;
function targetDistance(s){
 const d=s.castDistance,map=s.world.map;
 if(!Number.isSafeInteger(d)||d<=0||d>999||!(s.progress.hp>0))return 0;
 if(map==='field')return s.monster?.hp>0?d:0;
 // Hide the previous target's number until the requested lock is confirmed.
 if(!isWildMap(map)||intendedTarget(s)!==s.target)return 0;
 return s.herd?.some(row=>row[4]>0&&(s.target==null||row[0]===s.target))?d:0;
}
function approachGap(distance,reach){
 return Number.isSafeInteger(reach)&&reach>0&&distance>reach?distance-reach:0;
}
function rangeHint(distance,skill){
 return attackSkill(skill)?approachGap(distance,skill.range):0;
}
function approachText(gap){
 return gap?' · เข้าใกล้อีก '+gap+' หน่วย':'';
}
// The server sends a cycle once, then only on a fresh baseline. Let the
// browser run the dial independently of the game canvas and network polls.
const attackRing=$('attackRing'),attackArc=$('attackArc');
let ringFade,ringSweep;
function clearAttackRing(){
 ringFade?.cancel();ringSweep?.cancel();
 ringFade=ringSweep=undefined;
}
function syncAttackRing(s,full,roundTrip){
 if(away||document.hidden||failures||s.world.map==='town'||!(s.progress.hp>0))return clearAttackRing();
 const cycle=s.attackCycle;
 if(!cycle){
   if(full)clearAttackRing();
   return;
 }
 if(!attackRing?.animate||!attackArc?.animate||!Array.isArray(cycle))return;
 const [seq,duration,remaining]=cycle;
 if(!Number.isSafeInteger(seq)||seq<0||!Number.isFinite(duration)||duration<=0||duration>5000||
    !Number.isFinite(remaining)||remaining<=0||remaining>duration)return;
 clearAttackRing();
 // Remaining time is measured at the server. Estimate only the return leg.
 const left=remaining-(solo?0:Math.max(0,roundTrip)/2);
 if(!(left>0))return;
 const delay=left-duration;
 ringSweep=attackArc.animate([
   {strokeDashoffset:2*Math.PI*45+'px',stroke:'#48f5ff'},
   {strokeDashoffset:'0px',stroke:'#92fff1'}
 ],{duration,delay});
 const fade=120;
 ringFade=attackRing.animate([
   {opacity:1},{opacity:1,offset:duration/(duration+fade)},{opacity:0}
 ],{duration:duration+fade,delay});
}
// A range hint must never cancel a held strike or turn a tap into auto-walk.
function showAttackCue(stunned,distance=0,reach){
 const button=$('attack'),key=stunned?'stun':'';
 const gap=stunned?0:approachGap(distance,reach),hint=gap?String(gap):'';
 if(button.getAttribute?.('data-blocked-by')===key&&button.getAttribute?.('data-range')===hint)return;
 const label=stunned?'สตัน · โจมตีไม่ได้':'โจมตี กดค้างเพื่อโจมตีต่อเนื่อง'+approachText(gap);
 button.setAttribute('data-blocked-by',key);
 button.setAttribute('data-range',hint);
 button.setAttribute('aria-label',label);
 button.title=label;
}
// A spell may be on cooldown and blocked at once. Keep the live timer in
// the center and let the icon identify the additional restriction.
function skillAttribute(b,key,value){
 if(b.getAttribute?.(key)!==value)b.setAttribute(key,value);
}
function skillLabel(b,slot,skill,cause,lack=0,missing='',gap=0){
 const lock=skill&&cause?conditions[cause][0]:'';
 const time=skill?.wait?skill.wait.toFixed(1):'';
 const weapon=weaponNames[missing];
 // Keep all reasons in the accessible name, and one readable cue on the button.
 const blocked=lock?cause:time?'':missing||(lack?'mp':'');
 const hint=gap&&!blocked&&!time?String(gap):'';
 const label=time||lock||weapon||(lack?'MP\n−'+lack:hint||String(slot));
 const title=b.textContent+(lock?' · '+lock+' ร่ายไม่ได้':'')+
   (weapon?' · ต้องถือ'+weapon:'')+(lack?' · ขาด '+lack+' MP':'')+approachText(gap);
 if(b.title!==title)b.title=title;
 skillAttribute(b,'aria-label',title);
 skillAttribute(b,'data-blocked-by',blocked);
 skillAttribute(b,'data-range',hint);
 skillAttribute(b,'data-slot',skill?label:slot+' +');
}
// Moving a target only updates attack captions. Leave touch capture, queued
// attacks, the spellbook and the buttons themselves intact.
function refreshRange(s){
 const distance=targetDistance(s);
 if(displayedDistance===distance||combatLabelsDirty)return;
 const {bar,known}=s.skills,buttons=$('hotbar').children,cause=castBlockKey(s);
 showAttackCue(cause==='stun',distance,s.progress.attackRange);
 for(let i=0;i<buttons.length;i++){
   const skill=known.find(k=>k.key===bar[i]);
   const gap=rangeHint(distance,skill);
   if(gap===rangeHint(displayedDistance,skill))continue;
   skillLabel(buttons[i],i+1,skill,cause,mpShortfall(s,skill),missingWeapon(skill,displayedWeapon),gap);
 }
 displayedDistance=distance;
}
function clearCombatLabels(){
 combatLabelsDirty=true;displayedDistance=0;
 showAttackCue(false);
 const skills=snapshot?.skills;
 if(!skills)return;
 const buttons=$('hotbar').children;
 for(let i=0;i<buttons.length;i++)skillLabel(buttons[i],i+1,skills.known.find(k=>k.key===skills.bar[i]),'');
}
function renderSkills(s,equipped=localPlayer(s)?.weapon){
 showFirstLesson(s);
 combatLabelsDirty=false;displayedWeapon=equipped;displayedDistance=targetDistance(s);
 const {bar,known}=s.skills;
 const cause=castBlockKey(s);
 showAttackCue(cause==='stun',displayedDistance,s.progress.attackRange);
 // A touch begun before a stun must not fire when the finger lifts after recovery.
 if(cause){
   const reason='ติด'+conditions[cause][0];
   endSkillPress(reason);dropCast(reason);
 }
 setHidden('rest',s.world.map!=='town');
 const rested=s.progress.mp>=s.progress.maxMP;
 if($('rest').disabled!==rested)$('rest').disabled=rested;
 for(let i=0;i<8;i++){
   const b=$('hotbar').children[i]||$('hotbar').appendChild(document.createElement('button'));
   const skill=known.find(k=>k.key===bar[i]);
   const lack=mpShortfall(s,skill),missing=missingWeapon(skill,equipped);
   // An equipment or MP update may arrive during a press or an earlier sync.
   // Re-equipping or refilling must never replay a canceled cast.
   if(lack||missing){
     if(skillPress?.button===b)endSkillPress(castProblem(s,skill));
     if(pendingSkill?.slot===i)dropCast(castProblem(s,skill));
   }
   const title=skill?(i+1)+' '+skill.name+'\n'+(skill.wait?skill.wait.toFixed(1)+' วิ':skill.mp+' MP'):(i+1)+'  +';
   if(b.textContent!==title)b.textContent=title;
   const disabled=!!skill&&(!!skill.wait||!!cause||!!missing||lack>0);
   if(b.disabled!==disabled)b.disabled=disabled;
   if(skillPress?.button===b&&(b.disabled||skillPress.key!==bar[i]))
     endSkillPress(skillPress.key!==bar[i]?'ช่องสกิลเปลี่ยน':castProblem(s,skill));
   const css=skill?'learned':'empty';
   if(b.className!==css)b.className=css;
   skillAttribute(b,'data-skill',skill?.key||'');
   skillLabel(b,i+1,skill,cause,lack,missing,rangeHint(displayedDistance,skill));
   if(skill){
     const remaining=Math.min(100,skill.wait*100000/skill.cooldown)+'%';
     if(b.style.getPropertyValue?.('--remaining')!==remaining)b.style.setProperty?.('--remaining',remaining);
   }
   // Slots are permanent. Each handler resolves the currently equipped skill on press.
   if(!b.onpointerdown)skillButton(b,i);
 }
 if(!desktop||desktop.isOpen('spellbook'))syncBook(s.skills);
}

async function api(path,body,auth=token,signal,timing){
 const r=await fetch(path,body===undefined?{headers:{Authorization:'Bearer '+auth}}:{method:'POST',signal,headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
 if(!r.ok)throw Error(String(r.status));
 if(timing)timing.header=r.headers?.get?.('Server-Timing');
 return r.json();
}
const town=document.createElement('img');
town.src=solo?'../assets/maps/town-v200.webp':'/town.webp';
let bag=null,revision=-1,selected=null,moving=false,order=null;
function enqueue(cmd){
 if(!bag||order||tradeOrder||stallOrder)return;
 order={...cmd,version:revision};
 if(cmd.type==='equip'&&pulseMode()!=='off'){
   const it=bag.slots[cmd.from];
   if(it?.crabGear&&!hasSapphireSet(bag.equipped)&&hasSapphireSet({...bag.equipped,[it.slot]:it}))crystal.prepare();
 }
}
$('collect').onclick=()=>enqueue({type:'take'});
$('auto').onchange=()=>enqueue({type:'auto',enabled:$('auto').checked});
$('sort').onclick=()=>enqueue({type:'sort'});
const petLabels={weapon:'อาวุธ',armor:'เกราะ',charm:'เครื่องราง'};
$('use').onclick=event=>{
 const it=bag?.slots[selected];
 if(!it)return;
 if(it.petHeal)return feedPet($('use'),event,selected);
 const petId=snapshot.team.find(c=>c.active)?.id;
 if(it.petSlot&&!petId){$('item').textContent='เรียกสัตว์ที่ต้องการสวมก่อน';return}
 enqueue({type:it.egg?'incubate':it.petSlot?'petEquip':'use',from:selected,id:it.id,petId});
};
$('petFilter').onchange=()=>enqueue({type:'filter',min:Number($('petFilter').value)});
$('claim').onclick=()=>enqueue({type:'claim',id:snapshot?.hatch?.id});
function faceOf(name){return '#'+(buddyKinds[name]||'shell')}
const petPanes={companions:'rosterPane',petCompare:'comparePane',nursery:'eggPane'};
let petPage='companions';
function petTab(page){
 petPage=page;
 for(const [id,pane] of Object.entries(petPanes)){
   $(id).setAttribute('aria-pressed',String(id===page));
   setHidden(pane,id!==page);
 }
 if(page==='petCompare')renderComparison(snapshot?.team??[]);
}
for(const id of Object.keys(petPanes)){
 $(id).onclick=()=>petTab(id);
 $(id).onkeydown=e=>{if(e.key===' ')e.stopPropagation()};
}
const companionRoles={wolf:'โจมตีเดี่ยว',fox:'รักษาเจ้าของ',horse:'สัตว์ขี่ · ป้องกัน',dragon:'โจมตีหมู่'};
const companionBonuses={wolf:'ดาเมจ +1',fox:'ฟื้น HP เพิ่ม 1 หน่วย',horse:'เกราะรับดาเมจเพิ่ม 1 หน่วย',dragon:'ดาเมจเป้าหมายหลัก +1'};
function renderMastery(skill){
 const {key,level,xp,goal}=skill??{};
 const show=level>0&&xp>=0&&goal>xp;
 setHidden('companionMastery',!show);
 updateText('companionLevel',show?'สกิล Lv. '+level:'');
 updateText('companionUses',show?'ใช้สำเร็จ '+xp+'/'+goal+' ครั้ง':'');
 updateText('companionNext',show&&companionBonuses[key]?'เลเวลถัดไป · '+companionBonuses[key]:'');
 const bar=$('companionTraining'),max=show?goal:1,value=show?xp:0;
 if(bar.max!==max)bar.max=max;
 if(bar.value!==value)bar.value=value;
}
function bondBonus(hp,attack){
 return [hp&&'HP สูงสุด +'+hp,attack&&'โจมตี +'+attack].filter(Boolean).join(' · ');
}
function renderBond(bond){
 const bar=$('bondProgress');
 setHidden('petBond',!bond);
 if(!bond){
   for(const id of ['bondRank','bondPoints','bondBonus','bondNext'])updateText(id,'');
   if(bar.value!==0)bar.value=0;
   if(bar.max!==1)bar.max=1;
   return;
 }
 const {points,rank,name,maxHP,attack,next}=bond;
 const goal=next?.points??points;
 updateText('bondRank','ความผูกพัน '+rank+' · '+name);
 updateText('bondPoints',next?points+'/'+goal+' แต้ม':points+' แต้ม · สูงสุด');
 if(bar.max!==goal)bar.max=goal;
 if(bar.value!==points)bar.value=points;
 // The pet's displayed stats already include the current cumulative bonus.
 const current=bondBonus(maxHP,attack);
 updateText('bondBonus',current?'โบนัสรวมในค่าสัตว์แล้ว · '+current:'');
 updateText('bondNext',next?'อีก '+(goal-points)+' แต้มถึง “'+next.name+'” · '+
   bondBonus(next.maxHP-maxHP,next.attack-attack):'');
 setHidden('bondHint',!next);
}
const petModes={
 auto:'โจมตีเป้าที่ล็อกไว้ หากไม่ได้ล็อกจะเลือกตัวที่ใกล้ที่สุด',
 assist:'ช่วยโจมตีเฉพาะเป้าหมายหลักที่คุณโจมตีโดนล่าสุด ภายใน 6 วินาที',
 guard:'ตอบโต้เฉพาะศัตรูตัวล่าสุดที่โจมตีคุณ ภายใน 6 วินาที',
 gather:'พักการโจมตีและสกิล เดินเข้าใกล้ไอเทมเพื่อเก็บของ'
};
const petControls=Object.keys(petModes).map(mode=>[mode,$('petMode-'+mode)]);
const petCommand=cmd=>cmd?.type==='petAuto'||cmd?.type==='petMode'||cmd?.type==='petCare';
const petProfileCommand=cmd=>cmd?.type==='petName'||cmd?.type==='petFavorite';
let companionBinding=null;
const petPress=new Map();
function petBusy(){
 return pending!==undefined||petCommand(retry?.command.skill)||retry?.command.pet!==undefined||
   retry?.command.travel||failures||away||travel;
}
// A summon or a mode change between touch-down and release invalidates the tap.
for(const button of [$('petAuto'),...petControls.map(([,b])=>b)]){
 button.onpointerdown=()=>petPress.set(button,companionBinding);
 button.onpointercancel=()=>petPress.delete(button);
 button.onkeydown=e=>{if(e.key===' ')e.stopPropagation()};
}
function bindPetCommand(button,command){
 const shown=companionBinding;
 button.onclick=function choose(event){
   if(button.onclick!==choose||companionBinding!==shown)return;
   const current=snapshot?.companion;
   const switched=event?.detail&&petPress.has(button)&&petPress.get(button)!==shown;
   petPress.delete(button);
   if(switched||button.disabled||
      current?.petId!==shown.petId||current.enabled!==shown.enabled||current.mode!==shown.mode||
      !snapshot.team.some(p=>p.active&&p.id===shown.petId)||pendingSkill||petBusy())return;
   if(command.type==='petMode'&&command.mode===shown.mode)return;
   sendSkill(command);
 };
}
let careBinding=null;
function potionBlock(s,pet){
 if(!pet?.hp||pet.id!==s?.companion?.petId)return 'เรียกสัตว์ก่อน';
 if(s.trade)return 'กำลังแลกเปลี่ยน';
 if(s.companion.potionWait)return 'รอ '+s.companion.potionWait+' วิ';
 if(pet.hp>=pet.maxHP)return 'HP เต็ม';
 return '';
}
function listedPotion(id){
 return market?.stores.find(x=>x.seller===snapshot.self)?.items.some(x=>x.item.id===id);
}
// Both entry points pin the pet and inventory revision at touch-down.
for(const button of [$('use'),$('petPotion'),$('autoPotion')]){
 button.onpointerdown=()=>petPress.set(button,{binding:careBinding,revision,selected,from:careBinding?.from});
 button.onpointercancel=()=>petPress.delete(button);
}
$('petPotion').onkeydown=e=>{if(e.key===' ')e.stopPropagation()};
function feedPet(button,event,from){
 const press=petPress.get(button),item=bag?.slots[from],pet=snapshot?.team.find(c=>c.active);
 petPress.delete(button);
 if(event?.detail&&press&&(press.binding!==careBinding||press.revision!==revision||
     (button===$('use')?press.selected:press.from)!==from))return;
 if(!item?.petHeal||!pet||button.disabled||pet.id!==careBinding?.petId||snapshot.companion?.petId!==pet.id||
    petBusy()||retry?.command.inventory||retry?.command.trade||retry?.command.stall||listedPotion(item.id)||
    potionBlock(snapshot,pet))return;
 enqueue({type:'petPotion',from,id:item.id,petId:pet.id});
}
function bagPotion(s,pet,item){
 const block=listedPotion(item.id)?'ตั้งขายแล้ว':potionBlock(s,pet);
 $('use').disabled=!!block;
 updateText('use',block||'ป้อนยาให้'+(pet.nickname||pet.name));
}
function renderCare(s,pet){
 const select=$('autoPotion'),dose=$('petPotion');
 setHidden('petCare',!pet);
 const item=bag?.slots[selected];
 if(s&&item?.petHeal)bagPotion(s,pet,item);
 if(!pet){
   careBinding=null;
   dose.disabled=select.disabled=true;
   dose.onclick=select.onchange=null;
   select.value='0';
   for(const id of ['petStock','petMedicine','petRest'])updateText(id,'');
   return;
 }
 const {petId,autoPotion=0,restWait}=s.companion;
 if(careBinding?.petId!==petId||careBinding.autoPotion!==autoPotion){
   const shown=careBinding={petId,autoPotion};
   select.disabled=false;
   select.value=String(autoPotion);
   select.onchange=function change(){
     if(select.onchange!==change||careBinding!==shown)return;
     const threshold=Number(select.value),press=petPress.get(select);
     petPress.delete(select);
     select.value=String(autoPotion);
     if((press&&press.binding!==shown)||pendingSkill||petBusy()||threshold===autoPotion||
        snapshot?.companion?.petId!==petId||!snapshot.team.some(c=>c.active&&c.id===petId))return;
     sendSkill({type:'petCare',petId,threshold});
   };
 }
 let count=0,from=-1;
 bag?.slots.forEach((it,i)=>{
   if(!it?.petHeal||listedPotion(it.id))return;
   if(!count)from=i;
   count+=itemCount(it);
 });
 const block=potionBlock(s,pet);
 updateText('petStock','ยาฟื้น HP สัตว์ · '+count+' ขวด');
 updateText('petMedicine',count?'ขวดละ '+bag.slots[from].petHeal+' HP · รอ 5 วิ':'ซื้อที่ร้าน NPC ในเมือง');
 updateText('petPotion',block||'ป้อนยา');
 dose.setAttribute('aria-label','ป้อนยาให้'+(pet.nickname||pet.name)+(block?' · '+block:''));
 dose.disabled=!count||!!block;
 if(careBinding.version!==revision||careBinding.from!==from){
   careBinding.version=revision;
   careBinding.from=from;
   dose.onclick=function give(event){
     if(dose.onclick===give&&careBinding.version===revision)feedPet(dose,event,from);
   };
 }
 updateText('petRest',s.world?.map==='town'&&restWait?'พักฟื้นในเมือง · อีก '+restWait+' วิ ฟื้น '+Math.min(pet.maxHP-pet.hp,Math.ceil(pet.maxHP/10))+' HP':
   'เรียกสัตว์ในเมืองเพื่อฟื้น HP ฟรี 10% ทุก 5 วิ');
}
function renderCompanion(s){
 const skill=s?.companion,button=$('petAuto');
 const active=skill&&s.team.find(p=>p.active&&p.id===skill.petId);
 renderCare(s,active);
 renderBond(active?skill.bond:null);
 if(petCommand(pendingSkill)&&(!active||pendingSkill.petId!==skill.petId))pendingSkill=null;
 const mode=active?skill.mode:null,gather=mode==='gather';
 setHidden('petModes',!Object.hasOwn(petModes,mode));
 updateText('petModeHint',petModes[mode]??'');
 updateText('petFilterHint',s&&bag?.auto?'ผู้เล่นเปิดเก็บอัตโนมัติอยู่ จึงเก็บทุกระดับ':
   gather&&!bag?.petMin?'ยังไม่เก็บของ เลือกระดับไอเทมที่ต้องการด้านบน':'');
 setHidden('companionCard',!active);
 renderMastery(active?skill:null);
 if(!active){
   companionBinding=null;
   for(const [,b] of petControls){
     b.disabled=true;b.onclick=null;b.setAttribute('aria-pressed','false');
   }
   $('companionCard').setAttribute('data-pet','');
   setHidden('companionReady',true);setHidden('companionGuard',true);
   button.disabled=true;button.onclick=null;
   button.setAttribute('aria-checked','false');
   updateText('petAuto','เปิดสกิลอัตโนมัติ');
   for(const id of ['companionName','companionDescription','companionRole','companionCooldown','companionStatus','companionGuard'])updateText(id,'');
   return;
 }
 const {petId,key,cooldown,wait,guard,guardSeconds}=skill;
 const enabled=skill.enabled===true;
 updateText('companionDescription',skill.description);
 // Do not replace focused controls or rebind them on countdown ticks.
 if(companionBinding?.petId!==petId||companionBinding.enabled!==enabled||companionBinding.mode!==mode){
   companionBinding={petId,enabled,mode};
   for(const [choice,b] of petControls){
     b.disabled=!Object.hasOwn(petModes,mode);
     b.setAttribute('aria-pressed',String(choice===mode));
     bindPetCommand(b,{type:'petMode',petId,mode:choice});
   }
   $('companionCard').setAttribute('data-pet',key);
   updateText('companionName',skill.name);
   updateText('companionRole',gather?'พักสกิล':key==='dragon'&&(mode==='guard'||mode==='assist')?'โจมตีเดี่ยว':companionRoles[key]);
   updateText('companionCooldown','คูลดาวน์ '+cooldown+' วิ');
   updateText('petAuto',gather?'พักสกิลอัตโนมัติ':enabled?'ปิดสกิลอัตโนมัติ':'เปิดสกิลอัตโนมัติ');
   updateText('companionHint',gather?'เมื่อเปลี่ยนโหมด สกิลจะ'+(enabled?'เปิด':'ปิด')+'ตามที่ตั้งไว้':
     'ใช้เมื่อสัตว์โจมตีปกติ ไม่ใช้ MP หรือช่องสกิลผู้เล่น');
   button.setAttribute('aria-checked',String(enabled));
   button.disabled=gather;
   bindPetCommand(button,{type:'petAuto',petId,enabled:!enabled});
   $('companionReady').max=cooldown;
 }
 const status=wait?'เหลือ '+wait+' วิ':'พร้อมใช้';
 const paused=gather?'พักอยู่':!enabled?'ปิดอยู่':'';
 updateText('companionStatus',paused?paused+(wait?' · '+status:''):status);
 const progress=$('companionReady');
 setHidden('companionReady',!enabled||gather);
 const ready=Math.max(0,cooldown-wait);
 if(progress.value!==ready)progress.value=ready;
 setHidden('companionGuard',!guard);
 updateText('companionGuard',guard?'เกราะอาชา '+guard+' หน่วย · '+guardSeconds+' วิ':'');
}
let petListKey='';
function petItems(c,h){
 const key=JSON.stringify([revision,c?.id,h?.id]);
 if(!bag||petListKey===key)return;
 petListKey=key;
 const gear=$('petItems'),eggs=$('eggItems');
 gear.replaceChildren();eggs.replaceChildren();
 const version=revision;
 bag.slots.forEach((it,from)=>{
   if(!it||!(it.egg&&!h||it.petSlot&&c))return;
   const b=document.createElement('button');
   b.textContent=(it.egg?'เริ่มฟัก ':'สวม ')+describe(it);
   b.onclick=()=>{
     if(version!==revision||bag?.slots[from]?.id!==it.id)return;
     if(it.egg)enqueue({type:'incubate',id:it.id,from});
     else if(snapshot?.team.some(p=>p.active&&p.id===c.id))
       enqueue({type:'petEquip',id:it.id,from,petId:c.id});
   };
   (it.egg?eggs:gear).appendChild(b);
 });
 if(!gear.children.length)gear.textContent='ยังไม่มีอุปกรณ์สัตว์ในกระเป๋า';
}
function petCard(c,h){
 petItems(c,h);
 $('nursery').textContent=h&&!h.wait?'รับสัตว์ได้แล้ว':'ห้องฟักไข่';
 $('eggArt').setAttribute('href',h&&!h.wait?faceOf(h.name):'#shell');
 const timer=$('eggTime');
 timer.hidden=!h?.duration;
 if(h?.duration){timer.max=h.duration;timer.value=Math.max(0,h.duration-h.wait)}
 $('petInfo').hidden=!!c;
 if(!c)return;
 $('face').setAttribute('href',faceOf(c.name));
 $('animalName').textContent=petTitle(c)+'   ·   Lv. '+c.level;
 $('gift').textContent=rarity[c.tier]+'  ·  '+c.talent;
 for(const [id,label,n,max] of [['petHP','HP',c.hp,c.maxHP],['petXP','EXP',c.xp,c.goal]]){
   $(id).textContent=label+'  '+n+' / '+max;
   $(id).style.setProperty('--value',Math.min(100,n/max*100)+'%');
 }
 $('petAtk').textContent='โจมตี '+c.attack;
 $('petDef').textContent='ป้องกัน '+c.defense;
 $('petSpeed').textContent='ทุก '+c.interval/1000+' วิ';
 $('petPoints').textContent='เหลือ '+c.points+' แต้ม';
}

function renderPets(s){
 const h=s.hatch,m=s.monster;
 $('hunt').textContent=isWildMap(s.world.map)?placeName(s.world.map)+' · ล่า'+s.world.species[3].name+'เพื่อลุ้นไข่':m?(m.boss?'ราชาสไลม์ · มีโอกาสได้ไข่':'สไลม์ '+m.count+'/4 ก่อนราชาสไลม์ปรากฏ'):'ไปลานฝึกเพื่อหาไข่จากราชาสไลม์';
 $('hatch').textContent=!h?'ตู้ฟักว่าง':h.name+' · '+(h.wait?Math.floor(h.wait/60)+':'+String(h.wait%60).padStart(2,'0'):'ฟักแล้ว');
 $('claim').hidden=!h||h.wait>0;
 const c=s.team.find(c=>c.active);
 $('petInfo').textContent=c?petTitle(c)+' · '+rarity[c.tier]+' · '+c.talent+' · Lv.'+c.level+' · EXP '+c.xp+'/'+c.goal+
  ' · โจมตี '+c.attack+' · ป้องกัน '+c.defense+' · แต้ม '+c.points:'เรียกสัตว์เพื่อเลือกพฤติกรรม เปิดสกิล และสวมอุปกรณ์';
 $('petTools').hidden=!c;
 if(desktop)petCard(c,h);
 if(!c)return;
 for(const stat of ['str','vit']){
   $(stat).disabled=!c.points;
   $(stat).onclick=()=>enqueue({type:'petStat',stat,petId:c.id});
 }
 for(const [slot,label] of Object.entries(petLabels)){
   const b=$('pet-'+slot);
   b.disabled=!c.gear[slot];
   b.textContent=label+'\n'+(c.gear[slot]?c.gear[slot]+'\nถอด':'ว่าง');
   b.onclick=()=>enqueue({type:'petRemove',slot,petId:c.id});
 }
}
$('move').onclick=()=>{moving=!moving;paintBag()};
const parts={weapon:'อาวุธ',head:'หมวก',armor:'เกราะ',arms:'แขน',pants:'กางเกง',feet:'รองเท้า',neck:'สร้อย',ring:'แหวน',cape:'ผ้าคลุม',wings:'ปีก'};
const rarity=['','ทั่วไป','พิเศษ','หายาก','มหากาพย์','ตำนาน'];
const crabIcons=new Map();
function crabIcon(slot){
 if(!crabIcons.has(slot)){
   const icon=document.createElement('canvas');
   icon.width=icon.height=96;
   paintCrabGear(icon.getContext('2d'),slot,48,48,94);
   crabIcons.set(slot,icon);
 }
 return crabIcons.get(slot);
}
function showItemIcon(node,it,empty='',label=''){
 if(!it?.crabGear){
   node.textContent=(it?.icon??empty)+label;
   return;
 }
 if(node.firstElementChild?.dataset.crabSlot===it.slot)return;
 const icon=document.createElement('canvas');
 icon.width=icon.height=96;icon.className='crabIcon';icon.dataset.crabSlot=it.slot;
 icon.setAttribute('aria-hidden','true');
 icon.getContext('2d').drawImage(crabIcon(it.slot),0,0);
 node.replaceChildren(icon);
 if(label)node.append(label.trim());
}
$('crabShare').hidden=!!solo;
$('crabGuide').ontoggle=()=>{
 const list=$('crabItems');
 if(!$('crabGuide').open||list.children.length)return;
 for(const it of crabGear){
   const row=document.createElement('div'),title=document.createElement('b');
   const stats=document.createElement('small'),chance=document.createElement('strong');
   showItemIcon(row,it);
   title.textContent=it.name;
   stats.textContent=rarity[it.tier]+' · '+(it.atk?'โจมตี +'+it.atk:'ป้องกัน +'+it.def);
   chance.textContent=crabDropChance*100+'%';
   title.append(stats);row.append(title,chance);list.append(row);
 }
};
let worn=null;
function affixText(a){
 return (a.stat==='atk'?'โจมตี':'ป้องกัน')+' +'+a.value;
}
let smithMode='upgrade',smithGold=null;
for(const mode of ['upgrade','star','reroll']){
 $(mode).onclick=()=>{
   smithMode=mode;renderSmith(bag?.slots[selected]);
 };
}
function previewSmith(it){
 const q=it.offers[smithMode],stats=it.total;
 $('forgeName').textContent=it.name;
 showItemIcon($('forgeIcon'),it);
 $('forgeLevel').textContent=rarity[it.tier]+'  ·  +'+(it.plus??0)+'  ·  ★'+(it.stars??0);
 $('forgeGold').textContent=snapshot.progress.gold+' Gold';
 for(const mode of ['upgrade','star','reroll'])$(mode).setAttribute('aria-pressed',String(mode===smithMode));
 const panel=$('forgePreview');
 panel.replaceChildren();
 const line=(label,value)=>{
   const row=document.createElement('div'),n=document.createElement('b');
   row.textContent=label;n.textContent=value;row.append(n);panel.append(row);
 };
 const changes=q&&smithMode!=='reroll';
 const roll=changes&&smithMode==='upgrade'&&it.plus===6;
 line(changes?'เมื่อสำเร็จ':'ค่าปัจจุบัน',changes?'ก่อน  →  หลัง':'รวมโบนัส');
 for(const [stat,label] of [['atk','โจมตี'],['def','ป้องกัน']]){
   const n=stats[stat],plus=(it.atk?'atk':'def')===stat?1:0;
   line(label,changes?n+'  →  '+(n+plus)+(roll?' + สุ่ม':''):String(n));
 }
 if(q)line('โอกาสสำเร็จ',q.chance+'%');
 if(roll)line('โบนัสเพิ่มที่ +7','สุ่ม 2 ช่อง');
 if(it.affixes)it.affixes.forEach((a,i)=>line('คุณสมบัติ '+(i+1),affixText(a)));
 if(smithMode==='reroll'&&q)line('แต่ละช่องที่สุ่ม','โจมตีหรือป้องกัน +1 ถึง +4');
 if(q&&snapshot.progress.gold<q.gold)line('ขาดอีก',(q.gold-snapshot.progress.gold)+' Gold');
}
function renderSmith(it){
 const box=$('forgeTools');
 box.replaceChildren();
 smithGold=snapshot?.progress.gold;
 if(!it?.offers||moving||snapshot?.world.map!=='town'){desktop?.hide('workshop');return}
 if(desktop)previewSmith(it);
 let group='upgrade';
 const line=text=>{
   const p=document.createElement('p');p.textContent=text;p.hidden=group!==smithMode;box.appendChild(p);
 };
 const button=(text,onclick)=>{
   const b=document.createElement('button');b.textContent=text;b.hidden=group!==smithMode;b.onclick=onclick;box.appendChild(b);
 };
 const {upgrade,star,reroll}=it.offers;
 const from=selected,version=revision;
 function offer(mode,label,q,risk,options={},available=true){
   const cost=q.gold+(options.lock!=null?q.lockCost:0);
   const title=label+' · '+cost+' Gold · สำเร็จ '+q.chance+'%';
   button(title,()=>{
     if(order||version!==revision||selected!==from||snapshot.world.map!=='town'||moving||bag.slots[from]?.id!==it.id)return;
     const message=['ช่อง '+(from+1)+' '+describe(it),title,risk,'ยืนยันดำเนินการ?'].join('\n');
     if(window.confirm(message))enqueue({type:'forge',mode,from,id:it.id,...options});
   });
   box.children[box.children.length-1].disabled=!available||snapshot.progress.gold<cost;
 }

 if(upgrade){
   const count=bag.slots.filter(x=>x?.name==='ผลึกน้ำค้าง'&&!x.slot).length;
   const risk='ใช้ผลึกน้ำค้าง 1 ชิ้น'+(upgrade.chance<100?' · หากพลาดจะเสียของหลักพร้อมดาว ผลึก และ Gold':'');
   line(risk+' (มี '+count+') · +7 ได้คุณสมบัติ 2 ช่อง');
   if(upgrade.chance<100)box.children[box.children.length-1].className='forgeRisk';
   offer('upgrade','ตีบวก → +'+((it.plus??0)+1),upgrade,risk,{},count>0);
 }else line('ตีบวกเต็มแล้ว');
 group='reroll';
 if(reroll){
   line('สุ่มเฉพาะคุณสมบัติทั่วไป ค่าที่ไม่ได้ล็อกอาจลดลง');
   const risk='ค่าที่ไม่ได้ล็อกอาจลดลง · คงระดับ ดาว และเอฟเฟกต์พิเศษไว้';
   offer('reroll','สุ่มทั้งสองช่อง',reroll,risk);
   it.affixes.forEach((a,lock)=>offer('reroll','ล็อกช่อง '+(lock+1)+' '+affixText(a)+' แล้วสุ่มอีกช่อง',reroll,risk,{lock}));
 }
 if(!reroll)line('ปลดล็อกเมื่อตีบวกถึง +7 และมีคุณสมบัติ 2 ช่อง');
 group='star';
 if(star){
   line('ค่าเพิ่มดาว '+star.gold+' Gold');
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
// The server owns stack counts and capacity; use the same visible potion
// attributes to predict whether a single purchase/withdrawal can fit.
const itemCount=it=>1+(Array.isArray(it?.stackIds)?it.stackIds.length:0);
function stockKind(it){
 if(!it||Object.keys(it).some(k=>!['id','stackIds','name','icon','tier','heal','petHeal','skill','category'].includes(k)))return;
 if(it.name==='ยาฟื้น HP'&&it.icon==='🧪'&&it.tier===1&&it.heal===25&&!Object.hasOwn(it,'petHeal'))return 'potion';
 if(it.name==='ยาฟื้น HP สัตว์'&&it.icon==='🍼'&&it.tier===1&&it.petHeal===20&&!Object.hasOwn(it,'heal'))return 'petPotion';
 if(it.skill&&it.skill!=='lunar'&&it.icon==='📜'&&it.tier===1&&!it.heal&&!it.petHeal)return 'skill:'+it.skill+'|'+it.name+'|'+it.category;
}
function canReceive(slots,it,vault=false){
 if(slots.includes(null)||vault&&slots.length<80)return true;
 const kind=stockKind(it);
 return !!kind&&slots.some(other=>stockKind(other)===kind&&itemCount(other)<99);
}
function describeOne(it){
 if(!it?.stackIds)return describe(it);
 const {stackIds,...unit}=it;
 return describe(unit)+' · 1 '+(it.skill?'เล่ม':'ขวด');
}
function describe(it){
 if(it.total)return it.name+' +'+(it.plus??0)+' ★'+(it.stars??0)+' · '+rarity[it.tier]+
   ' · โจมตี '+it.total.atk+' ป้องกัน '+it.total.def+(it.crabGear?' · เฉพาะราชันปูไพลิน':'')+
   (it.affixes?' · '+it.affixes.map(affixText).join(' / '):'');
 if(it.egg)return it.name+' · ฟัก '+it.minutes+' นาที';
 if(it.petSlot)return it.name+' · '+({weapon:'โจมตี +3',armor:'ป้องกัน +2',charm:'โจมตีเร็วขึ้น'})[it.petSlot];
 if(it.petHeal)return it.name+' · ฟื้น '+it.petHeal+' HP ให้สัตว์ที่เรียกอยู่ · รอ 5 วิ'+(it.stackIds?' · '+itemCount(it)+' ขวด':'');
 if(it.skill)return it.name+' · '+it.category+(snapshot?.skills.known.some(k=>k.key===it.skill)?' · ตำราซ้ำ +5 EXP':'')+(it.stackIds?' · '+itemCount(it)+' เล่ม':'');
 const bonus=it.slot?(it.atk?'โจมตี +'+it.atk:'ป้องกัน +'+it.def):it.heal?'ฟื้น '+it.heal+' HP':'วัสดุ';
 return it.name+' · '+rarity[it.tier]+' · '+bonus+(it.stackIds?' · '+itemCount(it)+' ขวด':'');
}
$('equip').onclick=()=>{
 if(worn){
   const item=bag.equipped?.[worn];
   if(item)enqueue({type:'unequip',slot:worn,id:item.id});
 }else if(bag.slots[selected]?.slot){
   enqueue({type:'equip',from:selected,id:bag.slots[selected].id});
 }
};
function gearDifference(next,old,setChange=0){
 const sum=(item,key)=>item?.total?.[key]??item?.[key]??0;
 return ['atk','def'].map(key=>sum(next,key)-sum(old,key)+setChange*sapphireBonus[key]);
}
// Preview a replacement or removal against the confirmed loadout, including
// stats lost on the other piece when the set is broken.
function gearPreview(gear,slot,next){
 const after={...gear,[slot]:next};
 const change=Number(hasSapphireSet(after))-Number(hasSapphireSet(gear));
 const [atk,def]=gearDifference(next,gear[slot],change);
 const sign=n=>n>0?'+'+n:String(n);
 const label=change>0?'สวมครบเซตไพลิน 2/2':change<0?(next?'เปลี่ยน':'ถอด')+'แล้วเสียโบนัสเซตไพลิน':
   next?.crabGear&&!hasSapphireSet(after)?'สวมแล้วได้เซตไพลิน 1/2':'โบนัสจากอุปกรณ์';
 return {change,text:label+' · โจมตี '+sign(atk)+' ป้องกัน '+sign(def)};
}
function renderSapphireSet(gear){
 const missing=crabGear.filter(part=>!wearsSapphire(gear,part));
 const count=crabGear.length-missing.length;
 const active=hasSapphireSet(gear);
 const title='เซตไพลิน '+count+'/'+crabGear.length;
 const effect='โจมตี +'+sapphireBonus.atk+' · ป้องกัน +'+sapphireBonus.def;
 $('sapphireGuideTitle').textContent=title+(active?' · เปิดใช้งานแล้ว':'');
 $('sapphireGuideEffect').textContent=(active?'โบนัสที่ได้รับ':'สวมครบทั้งสองชิ้น')+' · '+effect;
 const panel=$('sapphireSet');
 panel.hidden=!count&&!bag.slots.some(it=>it?.crabGear);
 $('dressing').classList.toggle('sapphire',active);
 if(panel.hidden)return;
 panel.classList.toggle('active',active);
 for(const part of crabGear){
   const node=part.slot==='ring'?$('setRing'):$('setArmor');
   showItemIcon(node,part);
   node.classList.toggle('worn',wearsSapphire(gear,part));
 }
 $('sapphireTitle').textContent=title+(active?' · เปิดใช้งานแล้ว':'');
 $('sapphireEffect').textContent=active?effect:count?'ขาด'+missing[0].name:'สวมครบ · '+effect;
}
function dress(gear,it){
 for(const layer of $('doll').querySelectorAll('[data-part],[data-crab]')){
   const {part,crab}=layer.dataset;
   const equipped=gear[part||crab];
   layer.style.display=equipped&&!!equipped.crabGear===!!crab?'':'none';
 }
 const weaponLayers={staff:'wand',dagger:'knife',dual:'twins',greatsword:'greatBlade',spear:'spearBlade',bow:'willowBow',sword:'blade'};
 const shown=weaponLayers[gear.weapon?.weapon]??'blade';
 for(const id of Object.values(weaponLayers))$(id).style.display=id===shown?'':'none';
 $('outfitCount').textContent='สวมอยู่ '+Object.values(gear).filter(Boolean).length+' / '+Object.keys(parts).length;
 renderSapphireSet(gear);
 const diff=$('compare');
 diff.hidden=!!worn||!it?.slot||moving;
 if(!diff.hidden){
   const preview=gearPreview(gear,it.slot,it);
   diff.textContent=preview.text;
   diff.classList.toggle('breakSet',preview.change<0);
   diff.classList.toggle('completeSet',preview.change>0);
 }
}
function renderGear(){
 const gear=bag.equipped??{};
 if(!gear[worn])worn=null;
 const it=worn?gear[worn]:bag.slots[selected];
 $('equip').hidden=!it?.slot||moving;
 if(desktop){
   dress(gear,it);
   $('removeGear').hidden=!worn||moving;
   $('gearInfo').textContent=worn?describe(it):'เลือกอุปกรณ์ที่สวมอยู่เพื่อดูรายละเอียด';
   if(worn&&it.crabGear&&hasSapphireSet(gear)){
     $('gearInfo').textContent+='\n'+gearPreview(gear,worn,null).text;
   }
   if(worn)$('equip').hidden=true;
 }
 $('equip').textContent=worn?'ถอด':'สวมใส่';
 $('weapon').textContent=gear.weapon?.name??'อุปกรณ์';
 $('item').textContent=moving?'แตะช่องปลายทางเพื่อย้ายหรือสลับ':it?
   describe(it)+(!worn&&gear[it.slot]?' · เปลี่ยนจาก '+describe(gear[it.slot]):''):
   'เลือกของในกระเป๋าเพื่อสวม หรือเลือกของที่สวมอยู่เพื่อถอด';
 Object.entries(parts).forEach(([slot,name],i)=>{
   const b=$('gear').children[i]||$('gear').appendChild(document.createElement('button'));
   const item=gear[slot];
   if(desktop){
     b.dataset.slot=slot;
     b.title=item?describe(item):name+' · ว่าง';
     b.setAttribute('aria-label',name+' '+(item?describe(item):'ว่าง'));
   }
   b.disabled=!item||moving;
   showItemIcon(b,item,'—',(desktop?'\n':' ')+name);
   b.className=item?'tier'+item.tier:'';
   b.setAttribute('aria-pressed',String(worn===slot));
   b.onclick=()=>{worn=slot;selected=null;paintBag()};
 });
}

const services=['shopPanel','vaultPanel','exchange','stalls','tradePanel'];
let townView='shopPanel',townSelection;
function filterGoods(){
 const q=$('townSearch').value.trim().normalize().toLowerCase();
 const host=townView==='shopPanel'?$('stock'):$('vaultList');
 let matches=0;
 for(const b of host.children){
   b.hidden=!!q&&!b.textContent.normalize().toLowerCase().includes(q);
   if(!b.hidden)matches++;
 }
 $('noResults').hidden=!q||!!matches||!services.slice(0,2).includes(townView);
}
function townPage(id,open=true){
 if(!services.includes(id))return;
 townView=id;
 $('townHub').dataset.view=id;
 for(const b of $('townNav').children)b.setAttribute('aria-pressed',String(b.dataset.page===id));
 for(const page of services)$(page).open=page===id;
 $('townSearch').value='';
 filterGoods();
 if(open){
   desktop.show('townHub');
   $('townHub').parentElement.scrollTop=0;
   if(id==='exchange'&&snapshot)renderExchange(snapshot);
 }
}
function townUpdate(s){
 const town=s.world.map==='town';
 setHidden('townMenu',!town);setHidden('townButton',!town);
 if(!town){
   if(desktop.isOpen('townHub'))desktop.hide('townHub');
   return;
 }
 if(!bag)return;
 updateText('townGold',s.progress.gold+' Gold');
 updateText('townSpace','กระเป๋า '+bag.slots.filter(Boolean).length+'/'+bag.slots.length);
 updateText('townNote',s.notice||'');
 setHidden('moveHint',!moving);
 const busy=moving||!!s.trade;
 if($('townHub').classList.contains('busy')!==busy)$('townHub').classList.toggle('busy',busy);
 if(s.trade&&townView!=='tradePanel')updateText('townNote','จบการแลกเปลี่ยนก่อนใช้ร้านค้าและคลัง');
}
function selectedGoods(item,price,gold){
 if(townSelection!==item?.id){
   $('askPrice').value=$('exPrice').value='';
   townSelection=item?.id;
 }
 const preview=item?'ช่อง '+(selected+1)+' · '+describe(item):'เลือกไอเทมจากกระเป๋าเพื่อขายหรือฝาก';
 updateText('counterItem',preview);
 $('sell').title=price==null?'ร้านไม่รับซื้อ':'ขายแล้วมี '+(gold+price)+' Gold';
}
function townMount(){
 $('townHub').append($('commerce'),$('exchange'),$('stalls'),$('tradePanel'));
 $('counterButtons').append($('sell'),$('deposit'));
 $('townSearch').oninput=filterGoods;
 for(const b of $('townNav').children)b.onclick=()=>townPage(b.dataset.page);
 $('townMenu').onclick=()=>{desktop.hide('menus');townPage(townView)};
 $('townBag').onclick=()=>desktop.show('bagPanel');
 townPage('shopPanel',false);
}
let shop=null,marketKey='';
function renderCommerce(){
 const gold=snapshot?.progress.gold;
 $('commerce').hidden=!shop||snapshot.world.map!=='town'||moving;
 if($('commerce').hidden)return;
 const vault=bag.vault??[],item=bag.slots[selected],price=shop.prices[selected];
 if(desktop)selectedGoods(item,price,gold);
 const full=!bag.slots.includes(null);
 const version=revision,from=selected;
 function submit(cmd,prompt){
   if(order||version!==revision||snapshot.world.map!=='town'||moving||travel||snapshot.trade)return;
   if((cmd.type==='sell'||cmd.type==='deposit')&&(from!==selected||item?.id!==bag.slots[from]?.id))return;
   if(!prompt||window.confirm(prompt))enqueue(cmd);
 }
 $('deposit').hidden=$('sell').hidden=!item;
 $('deposit').disabled=!canReceive(vault,item,true);
 $('deposit').textContent=$('deposit').disabled?'คลังเต็ม':item?.stackIds?'ฝาก 1 '+(item.skill?'เล่ม':'ขวด'):'ฝากเข้าคลัง';
 $('deposit').onclick=()=>submit({type:'deposit',from,id:item.id});
 $('sell').disabled=price==null;
 $('sell').textContent=price==null?'ร้านไม่รับซื้อ':'ขาย · +'+price+' Gold  →  มี '+(gold+price)+' Gold';
 $('sell').onclick=()=>{
   const warning=item.tier>=3||item.plus||item.stars?'⚠ อุปกรณ์หายากหรือผ่านการอัปเกรด\n':'';
   submit({type:'sell',from,id:item.id,price,confirm:true},
     warning+'ช่อง '+(from+1)+' · '+describeOne(item)+'\nขายให้ NPC รับ '+price+' Gold เหลือ '+(gold+price)+' Gold\nซื้อคืนชิ้นเดิมไม่ได้ ยืนยันขาย?');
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
 const scroll=[$('vaultList').scrollTop,$('stock').scrollTop];
 $('vaultList').replaceChildren();
 if(!vault.length){
   const hint=document.createElement('p');hint.textContent='เลือกของในกระเป๋าแล้วแตะฝากเข้าคลัง';
   $('vaultList').appendChild(hint);
 }
 vault.forEach((it,i)=>button('vaultList','ถอน '+it.icon+' '+describe(it)+(it.stackIds?' (ครั้งละ 1 '+(it.skill?'เล่ม':'ขวด')+')':''),!canReceive(bag.slots,it),
   ()=>submit({type:'withdraw',from:i,id:it.id})));
 $('stock').replaceChildren();
 for(const {sku,item,price} of shop.stock){
   const title='ซื้อ '+item.icon+' '+describe(item)+' · '+price+' Gold';
   button('stock',title,!canReceive(bag.slots,item)||gold<price,()=>submit({type:'buy',sku,price},title+'\nคงเหลือ '+(gold-price)+' Gold ยืนยันซื้อ?'));
 }
 if(desktop){
   filterGoods();
   $('vaultList').scrollTop=scroll[0];$('stock').scrollTop=scroll[1];
 }
}
// Full stores only. The server groups exact matches on bag revisions. A review
// is bound to one slot, one distinct surviving copy, and this character/session.
const duplicateBox=$('duplicateDialog');
let duplicateSession=null,discardChoice=null,armDiscard,discardShield;
function clearDiscard(){
 clearTimeout(armDiscard);
 discardChoice=null;
 $('discardConfirm').disabled=true;
}
function closeDuplicates(){
 clearTimeout(discardShield);
 discardShield=null;
 $('discardCancel').disabled=$('duplicateClose').disabled=false;
 $('discardConfirm').textContent='ยืนยันทิ้ง 1 ชิ้น';
 clearDiscard();
 duplicateSession=null;
 if(duplicateBox.open)duplicateBox.close();
 $('duplicateList').replaceChildren();
}
function availableDuplicates(){
 const mine=market?.stores.find(store=>store.seller===snapshot.self);
 const reserved=new Set(mine?.items.map(row=>row.item.id));
 const all=bag.slots.concat(bag.vault);
 const entries=new Map();
 for(const indices of shop.duplicates){
   const group=indices.filter(i=>!reserved.has(all[i].id));
   if(group.length>1)for(const i of group)entries.set(i,group);
 }
 return {all,entries};
}
function duplicateValid(){
 return duplicateSession&&shop?.duplicates&&revision===duplicateSession.version&&
   snapshot?.self===duplicateSession.hero&&snapshot.world.map===duplicateSession.map&&
   !snapshot.trade&&!moving&&!travel&&!failures;
}
function reviewDiscard(index,button){
 if(!duplicateValid())return closeDuplicates();
 const {all,entries}=availableDuplicates(),group=entries.get(index);
 if(!group)return closeDuplicates();
 const item=all[index],stored=index>=bag.slots.length,from=stored?index-bag.slots.length:index;
 const other=group.find(i=>i!==index);
 clearDiscard();
 discardChoice={id:item.id,keepId:all[other].id,source:stored?'vault':'bag',from,index,button};
 $('duplicateTitle').textContent='ยืนยันการทิ้งของ';
 $('duplicatePicker').hidden=true;
 $('discardReview').hidden=false;
 duplicateBox.setAttribute('aria-describedby','discardReview');
 showItemIcon($('discardIcon'),item,'◇');
 $('discardName').textContent=item.name;
 $('discardPlace').textContent=(stored?'คลัง':'กระเป๋า')+' · ช่อง '+(from+1)+' · '+rarity[item.tier];
 $('discardDetails').textContent=describe(item);
 $('discardCount').textContent='มีเหมือนกัน '+group.length+' ชิ้น · หลังทิ้งเหลือ '+(group.length-1)+' ชิ้น';
 duplicateBox.scrollTop=0;
 $('discardCancel').focus();
 // A second tap at the old row position must not confirm the new screen.
 armDiscard=setTimeout(()=>{if(discardChoice)$('discardConfirm').disabled=false},350);
}
function showDuplicates(stored){
 if(!duplicateValid())return closeDuplicates();
 clearDiscard();
 const inTown=snapshot.world.map==='town';
 const {all,entries}=availableDuplicates(),offset=stored?bag.slots.length:0;
 const count=source=>source.reduce((sum,it,i)=>sum+Number(entries.has(i+(source===bag.slots?0:bag.slots.length))),0);
 const bagCount=count(bag.slots),vaultCount=count(bag.vault);
 $('duplicateBag').textContent='กระเป๋า ('+bagCount+')';
 $('duplicateVault').textContent='คลัง ('+vaultCount+')';
 $('duplicateVault').disabled=!inTown;
 $('duplicateBag').setAttribute('aria-pressed',String(!stored));
 $('duplicateVault').setAttribute('aria-pressed',String(stored));
 const list=$('duplicateList');
 list.replaceChildren();
 (stored?bag.vault:bag.slots).forEach((item,from)=>{
   const index=offset+from,group=entries.get(index);
   if(!group)return;
   const b=document.createElement('button'),icon=document.createElement('span');
   const label=document.createElement('span'),name=document.createElement('b'),slot=document.createElement('small');
   const qty=document.createElement('span');
   b.type='button';b.dataset.from=String(from);
   icon.className='dupePic';icon.setAttribute('aria-hidden','true');
   showItemIcon(icon,item,'◇');
   name.textContent=item.name+(item.plus?' +'+item.plus:'')+(item.stars?' ★'+item.stars:'');
   slot.textContent='ช่อง '+(from+1)+' · '+rarity[item.tier];
   label.append(name,slot);
   qty.className='dupeQty';qty.textContent='× '+group.length;
   b.append(icon,label,qty);
   b.onclick=()=>reviewDiscard(index,b);
   list.appendChild(b);
 });
 list.scrollTop=0;
 $('duplicateNote').textContent=(list.children.length?'จำนวนรวมทั้งสองที่เก็บ ไม่รวมของตั้งขาย':'ไม่มีของซ้ำที่ทิ้งได้ในที่เก็บนี้')+
   (inTown?'':' · กลับเมืองเพื่อจัดการคลัง');
}
function openDuplicates(){
 if(!shop?.duplicates||!snapshot||duplicateBox.open||order||stallOrder||tradeOrder)return;
 duplicateSession={version:revision,hero:snapshot.self,map:snapshot.world.map};
 $('duplicateTitle').textContent='จัดการของซ้ำ';
 duplicateBox.setAttribute('aria-describedby','duplicateHint');
 $('duplicatePicker').hidden=false;
 $('discardReview').hidden=true;
 showDuplicates(false);
 if(duplicateSession)duplicateBox.showModal();
}
$('manageDuplicates').onclick=$('bagDuplicates').onclick=openDuplicates;
$('duplicateClose').onclick=closeDuplicates;
$('duplicateBag').onclick=()=>showDuplicates(false);
$('duplicateVault').onclick=()=>showDuplicates(true);
duplicateBox.onkeydown=duplicateBox.onkeyup=e=>e.stopPropagation();
duplicateBox.oncancel=e=>{e.preventDefault();if(!discardShield)closeDuplicates()};
$('discardCancel').onclick=()=>{
 const previous=discardChoice?.button;
 clearDiscard();
 $('duplicateTitle').textContent='จัดการของซ้ำ';
 duplicateBox.setAttribute('aria-describedby','duplicateHint');
 $('discardReview').hidden=true;
 $('duplicatePicker').hidden=false;
 previous?.focus();
};
$('discardConfirm').onclick=()=>{
 if(!discardChoice||$('discardConfirm').disabled)return;
 const {source,from,index,id,keepId}=discardChoice;
 if(duplicateValid()&&!order&&!stallOrder&&!tradeOrder){
   const {all,entries}=availableDuplicates();
   if(all[index]?.id===id&&entries.get(index)?.some(i=>all[i].id===keepId)){
     enqueue({type:'discard',source,from,id,keepId,confirm:true});
     // Keep the modal over the vault while a possible second tap lands.
     // A fast response can otherwise expose a newly enabled Withdraw button.
     clearDiscard();
     $('discardCancel').disabled=$('duplicateClose').disabled=true;
     $('discardConfirm').textContent='กำลังส่งคำสั่ง…';
     discardShield=setTimeout(closeDuplicates,550);
     return;
   }
 }
 closeDuplicates();
};
function syncDuplicates(s){
 const full=!!shop?.duplicates;
 setHidden('manageDuplicates',!full||!!s.trade||moving);
 setHidden('bagDuplicates',!full||!!s.trade||moving);
 if(!duplicateSession||discardShield)return;
 if(!duplicateValid())return closeDuplicates();
 if(s.market){
   const stored=$('duplicateVault').getAttribute('aria-pressed')==='true';
   if(discardChoice){
     const {index,keepId}=discardChoice,{all,entries}=availableDuplicates();
     if(!entries.get(index)?.some(i=>all[i].id===keepId))closeDuplicates();
   }else showDuplicates(stored);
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
 $('use').hidden=!(item?.heal||item?.petHeal||item?.skill||item?.egg||item?.petSlot)||moving;
 $('use').disabled=false;
 if(item?.petHeal)bagPotion(snapshot,snapshot?.team.find(c=>c.active),item);
 else $('use').textContent=item?.egg?'เริ่มฟัก':item?.petSlot?'สวมให้สัตว์ที่เรียก':item?.skill?(snapshot?.skills.known.some(k=>k.key===item.skill)?'เพิ่ม EXP':'เรียน'):'ใช้ยา';
 $('move').hidden=!item;
 $('move').textContent=moving?'ยกเลิก':'ย้าย';
 bag.slots.forEach((it,i)=>{
   const b=$('bagSlots').children[i]||$('bagSlots').appendChild(document.createElement('button'));
   showItemIcon(b,it,String(i+1));
   b.setAttribute('data-stack',it?.stackIds?String(itemCount(it)):'');
   if(desktop){
     b.dataset.upgrade=it?.plus?'+'+it.plus:'';
     b.title=it?describe(it):'ช่อง '+(i+1);
   }
   b.className=it?'filled tier'+it.tier:'';
   b.setAttribute('aria-label','ช่อง '+(i+1)+' '+(it?.name||'ว่าง')+(it?.stackIds?' '+itemCount(it)+' '+(it.skill?'เล่ม':'ขวด'):''));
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
   const previous=bag?.slots[selected],keep=previous?.id;
   bag=s.bag;revision=s.bagVersion;shop=s.shop;
   const at=keep?bag.slots.findIndex(it=>it&&(it.id===keep||it.stackIds?.includes(keep)||previous?.stackIds?.includes(it.id))):-1;
   selected=at<0?null:at;
   moving=false;
   paintBag();
 }
 const count=s.drops.filter(d=>d.near).length;
 $('collect').disabled=!count;
 $('collect').textContent='เก็บทั้งหมด'+(count?' ('+count+')':'');
}
let portals=null;
let aim,inFlightAim,camX=0,camY=0,huntUI=null,huntOrder=null,lostUntil=0;
function intendedTarget(s){
 // An unsent tap takes precedence over a sent selection, then the confirmed
 // lock. Null explicitly requests nearest, only undefined means no change.
 if(aim!==undefined)return aim;
 return inFlightAim!==undefined?inFlightAim:s?.target;
}
function chooseAim(id){
 if(go?.mark)cancelWalk();
 // Changing targets is intentional, but a queued single tap or spell on
 // the old lock is not permission to spend it on the new one.
 if(id!==intendedTarget(snapshot)){
   attack=false;
   cancelOffensiveCast();
 }
 lostUntil=0;
 aim=id;
 if(snapshot){refreshRange(snapshot);syncWeaponReach(snapshot)}
}
function visitWild(map){
 if(!snapshot||map===snapshot.world.map||travel||away||failures)return;
 travel=map;
 reset();
 desktop?.closeAll();
}
$('meadow').onclick=()=>visitWild('meadow');
$('cove').onclick=$('coveMenu').onclick=()=>visitWild('cove');
$('nearest').onclick=()=>chooseAim(null);
function tapMap(e){
 if(!snapshot||failures||travel)return;
 const r=c.getBoundingClientRect();
 const x=(e.clientX-r.left)*c.width/r.width+camX,y=(e.clientY-r.top)*c.height/r.height+camY;
 let hit,closest=30;
 for(const d of snapshot.drops){
   if(!d.near)continue;
   const distance=Math.hypot(d.x-x,d.y-y);
   if(distance<closest){hit=d;closest=distance}
 }
 if(hit){enqueue({type:'take',id:hit.id});return}
 if(isWildMap(snapshot.world.map)){
   let distance=42,choice=null;
   for(const [id,kind,mx,my] of snapshot.herd){
     // On a slow link the last confirmed position may be outside the
     // touch radius. Only a live row can be selected, at its drawn anchor.
     const pos=creatures.point(id);
     const d=Math.hypot((pos?.x??mx)-x,(pos?.y??my)-(kind===3?22:8)-y);
     if(d<distance){choice=id;distance=d}
   }
   if(choice){chooseAim(choice);return}
 }
 const m=snapshot.monster;
 if(m?.hp&&Math.hypot(x-m.x,y-m.y)<38)return;
 if(pointer!==null||stick.x||stick.y)return;
 const map=snapshot.world.map;
 if(go)cancelWalk();
 go={map,id:++tapSerial,x,y:y-(map==='town'?30:12)};
 invalidate();
}
c.onpointerdown=e=>{
 if(press||e.button>0)return;
 capture(c,e);press={id:e.pointerId,x:e.clientX,y:e.clientY};
};
c.onpointermove=e=>{
 if(press?.id===e.pointerId&&Math.hypot(e.clientX-press.x,e.clientY-press.y)>12)press=null;
};
c.onpointerup=e=>{
 if(press?.id!==e.pointerId)return;
 const start=press;press=null;
 if(Math.hypot(e.clientX-start.x,e.clientY-start.y)<=12)tapMap(e);
};
c.onpointercancel=c.onlostpointercapture=e=>{if(press?.id===e.pointerId)press=null};
c.onclick=e=>{if(!e.detail)tapMap(e)};
function drawDrops(drops){
 for(const d of drops){
   ellipse(d.x,d.y+9,13,5,'#17352666');
   if(d.crabSlot&&!d.locked){
     ellipse(d.x,d.y,17,17,d.near?'#ffdf93':'#adf1ff');
     ellipse(d.x,d.y,15,15,'#16294c');
     g.drawImage(crabIcon(d.crabSlot),d.x-14,d.y-14,28,28);
     continue;
   }
   ellipse(d.x,d.y,13,13,d.locked?'#52615a':d.near?'#ffda80':'#fff1c2');
   g.textAlign='center';g.font='17px system-ui';
   g.fillText(d.locked?'🔒':d.icon,d.x,d.y+6);
 }
}

let travel,allocation;
let draft={},savingStats=null,statMessage='';
const physical={greatsword:'ดาบใหญ่',dual:'ดาบคู่',dagger:'มีดสั้น',spear:'หอก',bow:'ธนู'};
// Show a prompt on the existing character key. Keep movement, targeting and
// the current window intact until the player chooses to open their stats.
let firstStatsSeen=false;
const firstPoints=$('firstPoints');
function firstStatPrompt(v){
 const pending=v?.firstStats===true&&v.points>0;
 if(!pending)firstStatsSeen=false;
 const show=pending&&!firstStatsSeen;
 if(show)updateText('firstPoints','+'+v.points);
 if(firstPoints.hidden!==!show){
   firstPoints.hidden=!show;
   if(desktop){
     const key=firstPoints.parentElement;
     if(show)key.setAttribute('aria-label','ตัวละคร · ดูคำแนะนำการลงแต้มครั้งแรก');
     else key.removeAttribute('aria-label');
   }
 }
 if(!pending)setHidden('statGuide',true);
}
function statGuide(v,weapon){
 const pending=v.firstStats===true&&v.points>0;
 setHidden('statGuide',!pending);
 if(!pending)return;
 if(!firstStatsSeen){
   firstStatsSeen=true;
   firstStatPrompt(v);
 }
 const attack=weapon==='staff'?'INT':weapon==='bow'?'DEX':'STR';
 const name=physical[weapon]||weaponNames[weapon]||'มือเปล่า';
 updateText('statAdvice',attack+' เพิ่มพลังโจมตีด้วย'+name+'\nVIT 1 แต้ม เพิ่ม HP สูงสุด 5 หน่วย');
 $('statLater').disabled=!!savingStats;
}
$('statLater').onclick=()=>{
 if(!savingStats){
   desktop?.hide('outfit');
   statusTab(false);
 }
};
const labelsByKey={STR:'ดาบ / มือเปล่า',VIT:'HP สูงสุด',AGI:'ความเร็วตี',DEX:'โจมตีทุก 2 แต้ม',INT:'MP / ไม้เท้า',LUX:'คริติคอล'};
const spentPoints=()=>Object.values(draft).reduce((a,b)=>a+b,0);
function changePoints(key,delta){
 const v=snapshot?.progress;
 if(!v||savingStats||(delta>0&&spentPoints()>=v.points)||(draft[key]??0)+delta<0)return;
 draft[key]=(draft[key]??0)+delta;
 statMessage='';
 renderStats(v);
}
function statusTab(active){
 $('panel').hidden=!active;
 $('outfit').classList.toggle('planning',active);
 $('statsTab').setAttribute('aria-pressed',String(active));
 $('gearTab').setAttribute('aria-pressed',String(!active));
 if(active&&snapshot)renderStats(snapshot.progress);
}
$('gearTab').onclick=()=>statusTab(false);
$('statsTab').onclick=()=>statusTab(true);
$('undoStats').onclick=()=>{if(!savingStats&&snapshot){draft={};statMessage='';renderStats(snapshot.progress)}};
$('applyStats').onclick=()=>{
 const v=snapshot?.progress;
 if(!v||savingStats||!spentPoints()||spentPoints()>v.points)return;
 savingStats=allocation={base:{...v.stats},add:{...draft}};
 renderStats(v);
};
function finishStats(v){
 if(!savingStats)return;
 const {add,base}=savingStats;
 const ok=Object.keys(base).every(k=>v.stats[k]===base[k]+(add[k]??0));
 statMessage=ok?'บันทึกแต้มแล้ว':'ยังไม่ได้บันทึก · ตรวจแต้มอีกครั้ง';
 savingStats=null;
 if(ok||Object.keys(base).some(k=>v.stats[k]!==base[k]))draft={};
}
function renderStats(v){
 const used=spentPoints(),left=v.points-used,locked=!!savingStats;
 const stats={...v.stats};
 for(const [key,n] of Object.entries(draft))stats[key]+=n;
 const weapon=bag?.equipped?.weapon?.weapon;
 statGuide(v,weapon);
 const base=derived(v,weapon),next=derived({...v,stats},weapon);
 const bonus=v.power-base.power;
 const staff=weapon==='staff';
 $('points').textContent='Lv. '+v.level+' · เหลือ '+left+' แต้ม';
 let detail=staff?'ไม้เท้าใช้ INT':'ดาบและมือเปล่าใช้ STR';
 if(physical[weapon]){
   const reach=base.attackRange>95?' · ระยะ '+base.attackRange+' หน่วย':'';
   detail=physical[weapon]+(weapon==='bow'?' ใช้ DEX':' ใช้ STR')+reach+' · ตีปกติ '+Math.round(base.normalScale*100)+'% ของ ATK ('+Math.round(v.power*base.normalScale)+')';
 }
 const secondary=weapon==='bow'?'STR':'DEX';
 $('power').textContent=detail+' · '+secondary+' อีก '+(2-stats[secondary]%2)+' แต้ม เพิ่มโจมตี 1 · รับดาเมจสวน '+v.counter;
 Object.entries(labelsByKey).forEach(([key,label],i)=>{
   let row=$('attributes').children[i];
   if(!row){
     row=document.createElement('div');
     row.innerHTML='<div><b></b><small></small></div><button>−</button><span></span><button>+</button>';
     row.dataset.stat=key;
     row.querySelector('b').textContent=key;
     row.children[1].setAttribute('aria-label','ลด '+key);
     row.children[3].setAttribute('aria-label','เพิ่ม '+key);
     row.children[1].onclick=()=>changePoints(key,-1);
     row.children[3].onclick=()=>changePoints(key,1);
     $('attributes').append(row);
   }
   row.querySelector('small').textContent=weapon==='bow'&&key==='DEX'?'ธนู +1 ต่อแต้ม':
     weapon==='bow'&&key==='STR'?'ธนู +1 ทุก 2 แต้ม':label;
   row.children[1].disabled=locked||!draft[key];
   row.children[3].disabled=locked||left<=0;
   row.children[2].textContent=stats[key];
   row.classList.toggle('changed',!!draft[key]);
   row.querySelector('b').textContent=key+(draft[key]?' +'+draft[key]:'');
 });
 const percent=n=>Number((n*100).toFixed(2))+'%';
 const rows=[
  ['โจมตี',base.power,bonus,v.power,next.power+bonus],
  ['ป้องกัน',0,v.defense,v.defense,v.defense],
  ['HP สูงสุด',base.maxHP,0,v.maxHP,next.maxHP],
  ['MP สูงสุด',base.maxMP,0,v.maxMP,next.maxMP],
  ['ตีทุก (ms)',base.cooldown,0,v.cooldown,next.cooldown],
  ['คริติคอล',percent(base.crit),0,percent(v.crit),percent(next.crit)]
 ];
 rows.forEach(([label,n,extra,now,after],i)=>{
   let row=$('totals').children[i];
   if(!row){
     row=document.createElement('div');row.className='statLine';
     for(let j=0;j<5;j++)row.append(document.createElement('span'));
     $('totals').append(row);
   }
   [label,n,extra?'+'+extra:'–',now,after].forEach((x,j)=>row.children[j].textContent=x);
   row.classList.toggle('changed',after!==now);
 });
 $('applyStats').disabled=locked||used===0||left<0;
 $('applyStats').textContent=used?'ยืนยัน '+used+' แต้ม':'ยืนยัน';
 $('undoStats').disabled=locked||!used;
 $('statNote').textContent=locked?'กำลังบันทึก…':statMessage||(used?'ยังไม่ได้ใช้แต้ม':v.points?'ลองจัดแต้มด้วย + และ −':'เลเวลถัดไปจะได้แต้มเพิ่ม');
}
function progress(s){
 const v=s.progress;
 firstStatPrompt(v);
 for(const [id,n,total] of [['health',v.hp,v.maxHP],['mana',v.mp,v.maxMP],['xp',v.xp,v.goal]]){
   $(id).style.setProperty?.('--fill',Math.min(100,100*n/Math.max(1,total))+'%');
 }
 const values={
   level:'Lv. '+v.level,health:'HP '+v.hp+'/'+v.maxHP,mana:'MP '+v.mp+'/'+v.maxMP,
   xp:'EXP '+v.xp+'/'+v.goal,gold:v.gold+' Gold',notice:s.notice,
 };
 for(const [id,value] of Object.entries(values)){
   if($(id).textContent!==value)$(id).textContent=value;
 }
 if(desktop?.isOpen('outfit')&&!$('panel').hidden)renderStats(v);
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
 if(desktop)townPage('exchange');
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
   if(blocked||version!==revision||from!==selected||snapshot.world.map!=='town'||snapshot.trade||moving)return;
   const price=Number($('exPrice').value);
   if(!Number.isSafeInteger(price)||price<1){$('exPrice').focus();return}
   const warning=it.tier>=3||it.plus||it.stars?'⚠ ตรวจราคาของหายากหรือของอัปเกรด\n':'';
   if(window.confirm(warning+'ฝากตลาดกลาง · '+describeOne(it)+'\nราคา '+price+' Gold · ขายได้แม้ออฟไลน์ ยืนยัน?'))
     queueStall({channel:'exchange',type:'list',price,version,from,itemId:it.id});
 };
}
function renderExchange(s){
 const panel=$('exchange');
 if(panel.hidden!==(s.world.map!=='town'))panel.hidden=s.world.map!=='town';
 if(panel.hidden){if(panel.open)panel.open=false;setHidden('exOpen',true);return}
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
 const pending=data.mine.filter(entry=>entry.sold);
 const amount=data.pendingGold??pending.reduce((total,entry)=>total+entry.price,0);
 $('exCount').textContent=data.review?'ยอดค้างรับต้องตรวจสอบ · ติดต่อผู้ดูแล':
   'ของฉัน '+data.mine.length+'/'+data.capacity+' · ค้างรับ '+amount+' Gold ('+pending.length+' รายการ)';
 $('exPage').textContent='หน้า '+(data.page+1);
 $('exPrev').disabled=!data.page;$('exNext').disabled=!data.more;
 function rows(id,entries,own){
   const host=$(id),savedTop=host.scrollTop;host.replaceChildren();
   if(!entries.length)host.textContent=own?'ยังไม่มีรายการ':'ไม่พบสินค้า';
   for(const entry of entries){
     const {price,item,sold}=entry;
     const type=own?(sold?'claim':'cancel'):'buy';
     const action={claim:'รับเงิน',cancel:'ถอนคืน',buy:'ซื้อ'}[type];
     const b=document.createElement('button');
     b.textContent=action+' · '+describe(item)+' · '+price+' Gold';
     if(sold)b.className='paid';
     b.disabled=!!s.trade||(!sold&&!canReceive(bag.slots,item))||(!own&&gold<price);
     b.onclick=()=>{
       if(version!==revision||snapshot.trade||snapshot.world.map!=='town')return;
       const detail=own?(sold?'รับเงินเข้าตัวละคร':'นำของกลับเข้ากระเป๋า'):'คงเหลือ '+(gold-price)+' Gold';
       if(window.confirm(b.textContent+'\n'+detail+' ยืนยัน?'))
         queueStall({channel:'exchange',type,id:entry.id,price,version});
     };
     host.appendChild(b);
   }
   host.scrollTop=savedTop;
 }
 rows('exMine',data.mine,true);rows('exOffers',data.offers,false);
}
let stallOrder=null,market=null,stallKey='';
$('openShop').onclick=()=>{
 if(desktop)townPage('stalls');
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
   if(blocked||version!==revision||from!==selected||snapshot.world.map!=='town'||snapshot.trade||moving)return;
   const price=Number($('askPrice').value);
   if(!Number.isSafeInteger(price)||price<1){$('askPrice').focus();return}
   const warning=it.tier>=3||it.plus||it.stars?'⚠ ของหายากหรือผ่านการอัปเกรด ตรวจราคาอีกครั้ง\n':'';
   if(window.confirm(warning+'ตั้งขายช่อง '+(from+1)+' · '+describeOne(it)+'\nราคา '+price+' Gold เมื่อมีผู้ซื้อจะโอนของทันที ยืนยัน?'))
     queueStall({type:'list',itemId:it.id,from,price,version});
 };
}
function queueStall(cmd){
 if(!stallOrder&&!tradeOrder&&!order&&!travel)stallOrder=cmd;
}
function renderStalls(s){
 const panel=$('stalls');
 if(panel.hidden!==(s.world.map!=='town'))panel.hidden=s.world.map!=='town';
 if(panel.hidden){setHidden('openShop',true);market=null;stallKey='';if(panel.open)panel.open=false;return}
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
     }).disabled=!!s.trade||gold<price||!canReceive(bag.slots,item);
   }
 }
 for(const r of bag.receipts??[]){
   const line=document.createElement('p');
   line.textContent=new Date(r.at).toLocaleString('th-TH',{timeZone:'Asia/Bangkok'})+
     (r.delta>0?' · ขายให้ ':' · ซื้อจาก ')+r.peer+' · '+r.peerId.slice(0,6)+' · '+describe(r.item)+' · '+(r.delta>0?'+':'')+r.delta+' Gold';
   $('receipts').appendChild(line);
 }
 if(!bag.receipts?.length)$('receipts').textContent='ยังไม่มีรายการ';
 if(!market.stores.some(store=>store!==mine))$('browse').textContent='ยังไม่มีร้านอื่นเปิดในเมือง';
}
let tradeOrder=null,tradeKey='',tradeId='';
function sendTrade(cmd){
 if(!stallOrder&&!tradeOrder&&!order&&!travel)tradeOrder=cmd;
}
function renderTrade(s){
 const panel=$('tradePanel'),t=s.trade;
 if(panel.hidden!==(s.world.map!=='town'))panel.hidden=s.world.map!=='town';
 if(panel.hidden){tradeKey=tradeId='';if(panel.open)panel.open=false;return}
 const peers=t?[]:(s.roster??s.players).filter(p=>p.id!==s.self);
 const key=t?[t.id,t.phase,t.revision,t.mine.ready,t.theirs.ready].join('/'):'list/'+peers.map(p=>p.id).join(',');
 if($('tradeNotice').textContent!==s.notice)$('tradeNotice').textContent=s.notice;
 if(key===tradeKey)return;
 tradeKey=key;
 if(t&&tradeId!==t.id){if(desktop)townPage('tradePanel');panel.open=true}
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
 const balance=s.progress.gold-t.mine.gold+t.theirs.gold;
 updateText('tradeBalance','หลังแลกจะมี '+balance+' Gold');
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
   const b=button('tradeItems',(added?'เอาออก':'เพิ่ม')+' ช่อง '+(from+1)+' · '+describeOne(item),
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
   if(window.confirm(warning+'แลกเปลี่ยนกับ '+who+'\n'+give+'\n\n'+receive+'\nหลังแลกจะมี '+balance+' Gold\nยืนยันรายการนี้?'))act('confirm');
 };
}
function setHidden(id,value){
 const el=$(id);
 if(el.hidden!==value)el.hidden=value;
}
function updateText(id,value){
 if($(id).textContent!==value)$(id).textContent=value;
}
let bossDefault='',bossCue='',bossStep=0,bossPhase=0,bossFocus='',bossLock='';
function clearBossLock(resetLabel=true){
 if(!bossLock)return;
 bossLock='';
 $('bossPanel').setAttribute('data-immobile','');
 updateText('bossAlert','');
 if(resetLabel)updateText('bossInfo',bossDefault);
}
function bossStatus(s,now){
 const tenths=personalWarningTenths(s,now),lock=personalLock(s,tenths);
 updateSelfWarning(s,now,tenths,lock);
 // Expire both views on the same animation frame even if the next packet is late.
 if((partyRisk||pickAlly?.risk)&&!creatures.boss.warningActive(now)){
   clearHealDanger();
   if(partyRisk&&socialData)drawParty(s,socialData,now);
 }
 const warning=s.bossWarning,elapsed=creatures.boss.stagger(now);
 const cue=warning?(warning.inside?'inside':'outside'):elapsed!==undefined?'stagger':'';
 if(cue!==bossCue){$('bossPanel').setAttribute('data-stomp',cue);bossCue=cue}
 const step=cue==='stagger'?Math.ceil((s.bossStagger.duration-elapsed)/100):0;
 if(step!==bossStep){
   if(step)$('bossPanel').style.setProperty('--counter',step*100/s.bossStagger.duration);
   bossStep=step;
 }
 // Never restart the windup when an ally frees us. Use the same clock as Mend.
 if(lock){
   if(bossLock!==lock)$('bossPanel').setAttribute('data-immobile',lock);
   bossLock=lock;
   updateText('bossAlert',lockedMessage(lock,warning));
   updateText('bossInfo',lockedWarning(lock,warning,tenths));
 }else{
   clearBossLock(false);
   updateText('bossInfo',creatures.boss.label(now)||bossDefault);
 }
}
function area(s){
 const inTown=s.world.map==='town';
 portals?.show(inTown);
 setHidden('smith',!inTown||!bag?.slots[selected]?.offers||moving);
 if(desktop){
   townUpdate(s);
   if(!inTown&&desktop.isOpen('workshop'))desktop.hide('workshop');
   if(inTown&&bag?.slots[selected]?.offers&&smithGold!==s.progress.gold)renderSmith(bag.slots[selected]);
   updateText('forgeStatus',s.notice||'');
 }
 if(!inTown)setHidden('commerce',true);
 else if(shop&&!moving&&($('commerce').hidden||marketKey!==revision+'/'+s.progress.gold))renderCommerce();
 if($('receipt').textContent!==s.notice)$('receipt').textContent=s.notice;
 const wild=isWildMap(s.world.map);
 setHidden('meadow',s.world.map==='meadow');
 setHidden('cove',s.world.map!=='meadow');
 setHidden('coveMenu',s.world.map==='cove');
 setHidden('tracking',!wild);
 setHidden('bossPanel',!wild);
 if(!wild)clearBossLock();
 if(wild){
   const row=s.herd.find(m=>m[0]===s.target);
   const spec=row&&s.world.species[row[1]];
   const me=s.players.find(p=>p.id===s.self);
   const [bx,by,hp,wait]=s.bossState;
   const boss=s.world.species[3];
   const arrow=partyArrows[bearingIndex(bx-me.x,by-me.y)];
   const phase=creatures.boss.phase2()?2:1;
   if(phase!==bossPhase){$('bossPanel').setAttribute('data-phase',String(phase));bossPhase=phase}
   const focus=heroes.conditions.targetLabel();
   if(focus!==bossFocus){$('bossPanel').setAttribute('data-focus',focus?'on':'');bossFocus=focus}
   // Keep the phase and target readable on the narrowest landscape HUD.
   const title=focus?(phase===2?'เฟส 2 · ':'')+focus+' · '+boss.name:boss.name+(phase===2?' · เฟส 2':'');
   updateText('bossName','♛ '+title);
   bossDefault=hp?arrow+' '+Math.round(Math.hypot(bx-me.x,by-me.y))+' หน่วย · HP '+hp+'/'+boss.hp:'เกิดใหม่ใน '+wait+' วินาที';
   bossStatus(s,renderTime());
   const meter=$('bossHealth');
   if(meter.max!==boss.hp)meter.max=boss.hp;
   if(meter.value!==hp)meter.value=hp;
   const far=row&&!(s.targetInRange??(Math.hypot(row[2]-me.x,row[3]-me.y)<=s.progress.attackRange));
   // The idle targeting hint competes with boss telegraphs. Preserve
   // active target information and the lost-target message.
   const hint=!row&&renderTime()>=lostUntil&&!!focus;
   $('tracking').toggleAttribute?.('data-hint',hint);
   updateText('focusName',row?spec.name+' · '+spec.mood+' · HP '+row[4]+'/'+spec.hp+
     (far?' · เดินเข้าใกล้เพื่อโจมตีปกติ':''):renderTime()<lostUntil?
     'เป้าเดิมหายไป · เลือกใหม่หรือกดตีตัวใกล้สุด':'เป้าหมายใกล้สุด · แตะมอนสเตอร์เพื่อล็อก');
   if($('nearest').disabled!==!row)$('nearest').disabled=!row;
 }
 updateText('area',placeName(s.world.map));
 const active=s.progress.ailments,status=ailmentLine(active);
 const inField=s.world.map==='field'||wild;
 showStickLock(inField&&s.progress.hp>0&&!away&&!failures&&!document.hidden?movementLock(s.progress):'');
 const cause=castBlockKey(s),rooted=activeControl(active?.root);
 const reason=cause==='stun'?'เดิน โจมตี และร่ายไม่ได้':cause==='silence'?(rooted?'เดินและร่ายไม่ได้':'ร่ายไม่ได้'):rooted?'เดินไม่ได้':'';
 setHidden('ailmentReadout',!status);
 updateText('ailmentReadout',status+(reason?' · '+reason:''));
 const blocked=inTown||cause==='stun';
 if($('attack').disabled!==blocked){
   $('attack').disabled=blocked;
   if(blocked)releaseAttack();
 }
 syncWeaponReach(s);
 updateText('travel',inTown?'ไปลานฝึก':'กลับเมือง');
 if(travel===s.world.map)travel=undefined;
 if($('travel').disabled!==!!travel)$('travel').disabled=!!travel;
}
let session,slot,pending,teamKey,meeting;
function report(e){
 $('error').textContent=({'401':registering?'ตรวจสอบรูปแบบ ID และรหัสผ่าน หรือเลือก ID ใหม่':'ตรวจสอบ ID และรหัสผ่านอีกครั้ง','403':'ตรวจสอบรหัสเชิญและเปิดจากลิงก์เซิร์ฟเวอร์ทดสอบ','503':'ขณะนี้บัญชีทดสอบเต็มแล้ว','409':'ตรวจชื่อและช่องที่เลือกอีกครั้ง','429':'ลองใหม่ในอีกหนึ่งนาที'})[e.message]||'เชื่อมต่อไม่ได้';
}
function beginPlaying(hero,joinedToken){
 if(desktop){
   $('modelName').textContent=hero.name;
   $('doll').classList.toggle('short',hero.gender==='ชาย');
 }
 session=null;token=joinedToken;seq=0;pending=undefined;teamKey=null;
 lastSend=lastPress=lastNormal=-Infinity;urgent=false;
 $('team').replaceChildren();$('weapon').textContent='อุปกรณ์';
 $('lobby').hidden=true;$('game').hidden=false;
 $('play').scrollIntoView?.({block:'start'});poll(++epoch);
}
function lobby(heroes){
 $('join').hidden=$('hint').hidden=!!heroes;
 $('heroes').hidden=!heroes;
 $('make').hidden=true;
 $('error').textContent='';
 document.querySelector('h2').textContent=heroes?'เลือกตัวละคร':'เข้าสู่เกม';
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
       beginPlaying(hero,j.token);
     }catch(e){report(e)}finally{$('heroes').inert=false}
   };
   $('grid').append(b);
 }
}
let registering=false;
const localDev=typeof location!=='undefined'&&['localhost','127.0.0.1','[::1]'].includes(location.hostname);
function authMode(register){
 registering=register;
 $('error').textContent='';
 $('invite').value='';
 $('inviteLabel').hidden=!register||localDev;
 $('invite').required=!$('inviteLabel').hidden;
 $('authSubmit').value=register?'register':'login';
 $('authSubmit').textContent=register?'สร้างบัญชีทดสอบ':'เข้าสู่เกม';
 $('authToggle').textContent=register?'มีบัญชีแล้ว · เข้าสู่เกม':'สมัครบัญชีทดสอบ';
 $('pass').autocomplete=register?'new-password':'current-password';
 document.querySelector('h2').textContent=register?'สมัครบัญชีทดสอบ':'เข้าสู่เกม';
}
$('authToggle').onclick=()=>authMode(!registering);
$('join').onsubmit=async e=>{
 e.preventDefault();$('join').inert=true;
 try{
   const action=e.submitter?.value==='register'||registering?'register':'login';
   const body={login:$('login').value,password:$('pass').value};
   if(action==='register'&&$('invite').value)body.invite=$('invite').value.trim();
   const j=await api('/api/'+action,body);
   session=j.session;$('pass').value='';authMode(false);lobby(j.heroes);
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
const petTitle=pet=>pet.nickname?pet.nickname+' · '+pet.name:pet.name;
// Comparison is a local view of the whole roster. Never use a visible slot
// or the current summon as a substitute for an animal the player picked.
const picks=[$('compareLeft'),$('compareRight')];
let pair=[],compareOptions='';
function clearComparison(){
 pair=[];compareOptions='';
 for(const select of picks)select.replaceChildren();
 $('compareRows').replaceChildren();
 for(const side of ['Left','Right']){
   updateText('compareName'+side,'');updateText('compareStatus'+side,'');
   $('compareArt'+side).setAttribute('href','#shell');
 }
 setHidden('compareBody',true);
}
function renderComparison(team){
 setHidden('compareEmpty',team.length>=2);
 if(team.length<2){clearComparison();return}
 if(compareOptions!==namesKey){
   compareOptions=namesKey;
   for(const select of picks){
     select.replaceChildren();
     team.forEach((pet,i)=>{
       const option=document.createElement('option');
       option.value=pet.id;option.textContent=(i+1)+' · '+petTitle(pet);
       select.appendChild(option);
     });
   }
 }
 const preferred=exclude=>team.find(p=>p!==exclude&&p.favorite)||team.find(p=>p!==exclude);
 let [left,right]=pair.map(id=>team.find(p=>p.id===id));
 left??=team.find(p=>p!==right&&p.active)??team.find(p=>p!==right);
 if(!right||right===left)right=preferred(left);
 const pets=[left,right];
 pair=pets.map(p=>p.id);
 pets.forEach((pet,i)=>{
   if(picks[i].value!==pet.id)picks[i].value=pet.id;
   const side=i?'Right':'Left';
   $('compareArt'+side).setAttribute('href',faceOf(pet.name));
   updateText('compareName'+side,(pet.favorite?'★ ':'')+petTitle(pet));
   updateText('compareStatus'+side,pet.wait?'พัก '+Math.floor(pet.wait/60)+':'+String(pet.wait%60).padStart(2,'0'):
     pet.active?'เรียกอยู่':'พร้อมเรียก');
 });
 const cards=pets.map(p=>({...p,...comparisonFor(p)}));
 const rows=$('compareRows');
 let index=0;
 function row(label,value,stat){
   let line=rows.children[index++];
   if(!line){
     line=rows.appendChild(document.createElement('tr'));
     line.appendChild(document.createElement('td'));
     const heading=line.appendChild(document.createElement('th'));
     heading.setAttribute('scope','row');heading.textContent=label;
     line.appendChild(document.createElement('td'));
   }
   cards.forEach((pet,i)=>{
     const cell=line.children[i*2],text=String(value(pet));
     if(cell.textContent!==text)cell.textContent=text;
     if(!stat)return;
     const diff=pet[stat]-cards[1-i][stat];
     const faster=stat==='interval',better=faster?diff<0:diff>0;
     cell.setAttribute('data-better',String(better));
     cell.setAttribute('data-diff',better?(faster?'−'+(-diff/1000):'+'+diff):'');
   });
 }
 row('ประเภท',p=>p.mount?'สัตว์ขี่':'สัตว์เลี้ยง');
 row('ความหายาก',p=>rarity[p.tier]||'—');
 row('พรสวรรค์',p=>p.talent||'—');
 row('เลเวล',p=>p.level,'level');
 row('HP ปัจจุบัน',p=>p.hp);
 row('HP สูงสุด',p=>p.maxHP,'maxHP');
 row('โจมตี',p=>p.attack,'attack');
 row('ป้องกัน',p=>p.defense,'defense');
 row('รอบโจมตี',p=>p.interval/1000+' วิ','interval');
 row('สกิล',p=>p.skill?p.skill.name+'\nLv. '+p.skill.level:'—');
 row('ฝึกสกิล',p=>p.skill?p.skill.xp+'/'+p.skill.goal+' ครั้ง':'—');
 row('คูลดาวน์',p=>p.skill?p.skill.cooldown+' วิ':'—');
 row('ความผูกพัน',p=>p.bond.rank+' · '+p.bond.name+'\n'+p.bond.points+' แต้ม');
 row('โบนัสผูกพัน',p=>bondBonus(p.bond.maxHP,p.bond.attack)||'—');
 row('อุปกรณ์',p=>Object.keys(petLabels).map(slot=>p.gear?.[slot]).filter(Boolean).join('\n')||'—');
 setHidden('compareBody',false);
}
function changeComparison(i,id){
 if(petPage!=='petCompare'||pair.length!==2||!snapshot)return;
 if(id===pair[1-i])pair.reverse();
 else if(snapshot.team.some(p=>p.id===id))pair[i]=id;
 renderComparison(snapshot.team);
}
picks.forEach((select,i)=>{select.onchange=()=>changeComparison(i,select.value)});
$('compareSwap').onclick=()=>changeComparison(0,pair[1]);
$('comparePane').onkeydown=e=>{if(e.key!=='Escape')e.stopPropagation()};
const nameTarget=$('nameTarget'),nickname=$('petNickname'),saveName=$('saveName'),restoreName=$('restoreName');
let namesKey='',editingName=null,savingName=null;
function nameFeedback(text,error=false){
 updateText('nameResult',text);
 $('nameResult').setAttribute('data-error',String(error));
}
function nameControls(){
 nameTarget.disabled=nickname.disabled=!!savingName;
 saveName.disabled=!editingName||!!savingName;
 restoreName.disabled=!editingName?.previous||!!savingName;
}
function editName(pet){
 editingName=pet?{petId:pet.id,previous:pet.nickname??''}:null;
 nameTarget.value=pet?.id??'';
 nickname.value=editingName?.previous??'';
 nameFeedback('');
 nameControls();
}
function renderNames(team){
 // An input may be mid-composition during an attack, a cooldown or a hatch.
 // Never replace it merely because HP, level or the summoned animal changed.
 const key=JSON.stringify(team.map(c=>[c.id,c.name,c.nickname]));
 if(key===namesKey)return;
 namesKey=key;
 setHidden('petNames',!team.length);
 nameTarget.replaceChildren();
 team.forEach((pet,i)=>{
   const option=document.createElement('option');
   option.value=pet.id;
   option.textContent=(i+1)+' · '+petTitle(pet);
   nameTarget.appendChild(option);
 });
 const pet=team.find(c=>c.id===editingName?.petId);
 if(!pet||(pet.nickname??'')!==editingName.previous)editName(pet??team.find(c=>c.active)??team[0]);
 else nameTarget.value=pet.id;
}
$('petNames').ontoggle=()=>{
 if($('petNames').open&&!savingName&&snapshot)editName(snapshot.team.find(c=>c.active)??snapshot.team[0]);
};
$('petNames').onkeydown=e=>{if(e.key!=='Escape'||e.isComposing)e.stopPropagation()};
nameTarget.onchange=()=>editName(snapshot?.team.find(c=>c.id===nameTarget.value));
nickname.oninput=()=>nameFeedback('');
nickname.onfocus=reset;
nickname.onkeydown=e=>{
 if(e.key==='Enter'&&!e.isComposing&&e.keyCode!==229&&!e.repeat){e.preventDefault();submitName(false)}
};
function submitName(restore){
 const pet=snapshot?.team.find(c=>c.id===editingName?.petId);
 if(!token||!pet||savingName||pet.id!==nameTarget.value)return;
 if((pet.nickname??'')!==editingName.previous){
   editName(pet);return nameFeedback('ชื่อเปลี่ยนแล้ว ตรวจสอบอีกครั้ง',true);
 }
 const value=restore?null:normalizePetName(nickname.value);
 if(!restore&&!value)return nameFeedback('กรอกชื่อ 1–16 ตัวอักษร ตามรูปแบบด้านบน',true);
 if((value??'')===editingName.previous)return nameFeedback('ใช้ชื่อนี้อยู่แล้ว');
 if(pendingSkill||failures||away)return nameFeedback('รอให้เกมพร้อมแล้วลองอีกครั้ง',true);
 savingName={type:'petName',...editingName,nickname:value};
 sendSkill(savingName);
 nameFeedback('กำลังบันทึกชื่อ…');
 nameControls();
}
for(const b of [saveName,restoreName]){
 b.onpointerdown=()=>petPress.set(b,editingName);
 b.onpointercancel=()=>petPress.delete(b);
 b.onclick=e=>{
   const stale=e?.detail&&petPress.has(b)&&petPress.get(b)!==editingName;
   petPress.delete(b);
   if(!stale&&!b.disabled)submitName(b===restoreName);
 };
}
function finishName(s){
 if(!savingName||pendingSkill===savingName)return;
 const pet=s.team.find(c=>c.id===savingName.petId);
 const accepted=pet&&(pet.nickname??null)===savingName.nickname;
 savingName=null;
 nameControls();
 nameFeedback(accepted?'บันทึกแล้ว · '+petTitle(pet):'ยังไม่ได้เปลี่ยนชื่อ ตรวจสอบแล้วลองอีกครั้ง',!accepted);
}
const petSearch=$('petSearch'),petSpecies=$('petSpecies'),petFavorites=$('petFavorites');
const petSort=$('petSort'),petDirection=$('petDirection');
const petMetrics={
 level:n=>'Lv. '+n,
 tier:n=>rarity[n]||'—',
 attack:n=>'โจมตี '+n,
 maxHP:n=>'HP สูงสุด '+n,
 bond:n=>'ผูกพัน '+n+' แต้ม'
};
let sortBy='',ascending=false,teamSlots=[],sortValues=null;
// Reorder only the view. A slot is always an index into the original team,
// including for hidden cards, the name editor and the comparison pickers.
function rankSlots(team){
 if(!sortBy){
   if(sortValues||teamSlots.length!==team.length)teamSlots=team.map((_,i)=>i);
   sortValues=null;
   return;
 }
 // A recovery tick or a change in current HP needn't sort the whole team.
 if(sortValues?.length===team.length&&team.every((pet,i)=>(pet[sortBy]??0)===sortValues[i]))return;
 sortValues=team.map(pet=>pet[sortBy]??0);
 const direction=ascending?1:-1;
 teamSlots=team.map((_,i)=>i).sort((a,b)=>direction*(sortValues[a]-sortValues[b])||a-b);
}
function setPetSort(key,lowFirst=false){
 sortBy=Object.hasOwn(petMetrics,key)?key:'';
 ascending=!!sortBy&&lowFirst;
 petSort.value=sortBy;
 petDirection.disabled=!sortBy;
 petDirection.setAttribute('data-ascending',String(ascending));
 updateText('petDirectionText',ascending?'น้อยไปมาก':'มากไปน้อย');
 sortValues=null;
 teamSlots=[];
}
function changePetSort(key,lowFirst){
 setPetSort(key,lowFirst);
 if(snapshot)renderRoster(snapshot.team,true);
}
setPetSort('');
petSort.onchange=()=>changePetSort(petSort.value,ascending);
petDirection.onclick=()=>{if(sortBy)changePetSort(sortBy,!ascending)};
const searchText=value=>(value??'').normalize('NFC').trim().replace(/\s+/g,' ').toLowerCase();
let favoritesOnly=false,speciesKey='';
function renderSpecies(team){
 const species=[...new Set(team.map(pet=>pet.name))];
 const key=JSON.stringify(species);
 if(key===speciesKey)return;
 speciesKey=key;
 const previous=petSpecies.value;
 petSpecies.replaceChildren();
 for(const name of ['',...species]){
   const option=document.createElement('option');
   option.value=name;option.textContent=name||'ทุกสายพันธุ์';
   petSpecies.appendChild(option);
 }
 petSpecies.value=species.includes(previous)?previous:'';
}
function filterTeam(team,resetScroll=false){
 const host=$('team'),query=searchText(petSearch.value),species=petSpecies.value;
 let count=0;
 teamSlots.forEach((slot,i)=>{
   const pet=team[slot];
   const match=(!favoritesOnly||pet.favorite===true)&&(!species||species===pet.name)&&
     (!query||searchText(pet.nickname).includes(query)||searchText(pet.name).includes(query));
   host.children[i].hidden=!match;
   if(match)count++;
 });
 if(resetScroll)host.scrollTop=0;
 petFavorites.setAttribute('aria-pressed',String(favoritesOnly));
 setHidden('petFilters',!team.length);
 setHidden('petClear',!query&&!species&&!favoritesOnly);
 setHidden('team',!count);
 setHidden('petEmpty',!!count||!team.length);
 updateText('petCount',count+'/'+team.length+' ตัว');
 if(!count)updateText('petEmpty',favoritesOnly&&!query&&!species?
   'ยังไม่มีตัวโปรด ล้างตัวกรองแล้วแตะดาวบนรูปสัตว์':'ไม่พบสัตว์ที่ตรงกัน ลองเปลี่ยนคำค้นหรือล้างตัวกรอง');
}
function refilter(){if(snapshot)filterTeam(snapshot.team,true)}
function clearFilters(){
 petSearch.value=petSpecies.value='';
 favoritesOnly=false;
}
petSearch.oninput=petSpecies.onchange=refilter;
petSearch.onfocus=petSpecies.onfocus=reset;
petFavorites.onclick=()=>{favoritesOnly=!favoritesOnly;refilter()};
$('petClear').onclick=()=>{clearFilters();refilter()};
$('petFilters').onkeydown=e=>{if(e.key!=='Escape'||e.isComposing)e.stopPropagation()};
function renderTeam(team){
 const key=JSON.stringify(team);
 if(teamKey===key)return;
 teamKey=key;
 renderNames(team);
 renderSpecies(team);
 if(petPage==='petCompare'&&(!desktop||desktop.isOpen('pets')))renderComparison(team);
 renderRoster(team);
}
function renderRoster(team,resetScroll=false){
 const host=$('team');
 const focus=document.activeElement;
 const focusedPet=focus?.parentElement?.dataset?.petId;
 let restoreFocus;
 rankSlots(team);
 while(host.children.length>team.length)host.lastChild.remove();
 teamSlots.forEach((i,position)=>{
   const pet=team[i];
   let card=host.children[position];
   if(!card){
     card=host.appendChild(document.createElement('div'));
     card.className='petTile';
     const summon=card.appendChild(document.createElement('button'));
     summon.className='petSummon';
     if(desktop)summon.innerHTML='<svg class="animal" viewBox="0 0 100 100" aria-hidden="true"><use/></svg><span></span>';
     const star=card.appendChild(document.createElement('button'));
     star.className='petStar';
     star.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 2 3.2 6.4 7.1 1-5.2 5 1.3 7.1-6.4-3.4-6.4 3.4 1.3-7.1-5.2-5 7.1-1Z"/></svg>';
     for(const button of [summon,star]){
       button.type='button';
       button.onkeydown=e=>{if(e.key===' ')e.stopPropagation()};
       button.onpointercancel=()=>petPress.delete(button);
     }
   }
   const [b,star]=card.children;
   card.setAttribute('data-pet-id',pet.id);
   if(focusedPet&&focusedPet===pet.id)restoreFocus=focus.className==='petStar'?star:b;
   if(desktop)b.querySelector('use').setAttribute('href',faceOf(pet.name));
   const label=desktop?b.lastChild:b;
   const name=pet.nickname?pet.nickname+'\n'+pet.name:pet.name;
   label.textContent=(pet.wait?'':pet.active?'เก็บ ':'เรียก ')+name+' Lv.'+pet.level+'\n'+(pet.wait?'พัก '+Math.floor(pet.wait/60)+':'+String(pet.wait%60).padStart(2,'0'):pet.hp+'/'+pet.maxHP);
   const metric=sortBy?petMetrics[sortBy](sortValues[i]):'';
   b.setAttribute('data-number',String(i+1));
   b.setAttribute('data-sort-value',metric);
   b.setAttribute('aria-label',(i+1)+' · '+label.textContent+(metric?' · '+metric:''));
   b.disabled=!!pet.wait;
   b.setAttribute('aria-pressed',String(pet.active));
   star.setAttribute('aria-label','ตัวโปรด '+(i+1)+' · '+petTitle(pet));
   star.setAttribute('aria-pressed',String(pet.favorite===true));
   // Preserve the intended action across HP ticks, but reject a stale press
   // if the animal, summon state or star changed under the player's finger.
   function bindTile(button,state,action){
     const key=JSON.stringify([pet.id,!!pet[state]]);
     button.onpointerdown=()=>petPress.set(button,key);
     button.onclick=e=>{
       const stale=e?.detail&&petPress.has(button)&&petPress.get(button)!==key;
       petPress.delete(button);
       const current=snapshot?.team[i];
       if(!token||stale||button.disabled||card.hidden||host.children[position]!==card||teamSlots[position]!==i||
         current?.id!==pet.id||!!current[state]!==!!pet[state])return;
       action();
     };
   }
   bindTile(b,'active',()=>{
     if(petCommand(pendingSkill))pendingSkill=null;
     if(order?.type==='petPotion')order=null;
     pending=pet.active?null:pet.id;
   });
   bindTile(star,'favorite',()=>{
     if(pendingSkill||failures||away||retry?.command.skill?.type==='petFavorite')return;
     sendSkill({type:'petFavorite',petId:pet.id,enabled:pet.favorite!==true});
   });
 });
 filterTeam(team,resetScroll);
 if(restoreFocus&&restoreFocus!==focus&&!restoreFocus.parentElement.hidden)restoreFocus.focus({preventScroll:true});
}

let socialData=null,socialOrder=null,recipient=null,socialKey='',unread=0,lastChat='';
let socialPage='messages',partyChannel=null,partyKey='',chatDrafts=new Map(),chatPause=null;
function socialTab(page){
 socialPage=page;
 $('socialPanel').dataset.page=page;
 for(const b of $('socialTabs').children)b.setAttribute('aria-pressed',String(b.dataset.to===page));
 socialKey='';
 if(snapshot&&$('socialPanel').open)renderSocial(snapshot);
}
// Direction is relative to the viewer. It is not a promise of shared EXP,
// which depends on the final distance to the defeated monster.
const partyArrows=['→','↘','↓','↙','←','↖','↑','↗'];
function bearingIndex(x,y){return (Math.round(Math.atan2(y,x)*4/Math.PI)+8)%8}
function partyArrow(code){return partyArrows[(code-1)%8]}
function bearingLabel(code){
 if(code===0)return 'อยู่ใกล้กัน';
 const reach=teamReach(code);
 return reach==='unknown'?'':partyArrow(code)+' '+(reach==='near'?'ใกล้':'ไกล');
}
function reachBadge(code){
 const reach=teamReach(code);
 const badge=document.createElement('em');
 badge.className='supportReach';
 badge.setAttribute('data-reach',reach);
 badge.textContent=reach==='near'?'ในระยะ':reach==='far'?partyArrow(code)+' ไกลเกิน':'ไม่ทราบระยะ';
 badge.setAttribute('data-short',reach==='near'?'ถึง':reach==='far'?partyArrow(code)+' ไกล':'?');
 badge.setAttribute('aria-label',badge.textContent);
 return badge;
}
function rallyGoal(s,party){
 if(!party||party.leader===s.self)return null;
 const map=s.partyVitals?.find(v=>v.id===party.leader)?.map;
 if(!map||map===s.world.map)return null;
 return {group:party.id,leader:party.leader,map};
}
function travelBlock(){
 if(snapshot?.trade||tradeOrder)return 'จบการแลกเปลี่ยนก่อนย้ายแผนที่';
 if(market?.stores.some(x=>x.seller===snapshot?.self))return 'ปิดร้านก่อนย้ายแผนที่';
 return !snapshot||failures||away||travel||$('travel').disabled||moving||order||stallOrder?'รอสักครู่':'';
}
function rally(goal){
 if(!snapshot||travelBlock())return false;
 const live=rallyGoal(snapshot,socialData?.party);
 if(!live||!goal||live.leader!==goal.leader||live.group!==goal.group||live.map!==goal.map)return false;
 reset();desktop?.closeAll();travel=live;$('travel').disabled=true;
 return true;
}
let inviteUntil=0;
function inviteSeconds(){return Math.max(0,Math.ceil((inviteUntil-Date.now())/1000))}
function mountSocial(){
 for(const b of $('socialTabs').children)b.onclick=()=>socialTab(b.dataset.to);
 $('inviteAlert').onclick=()=>{
   if(socialData?.invite&&meeting){$('meetKey').click();return}
   reset();desktop.show('socialPanel');socialTab(socialData?.invite?'group':'friends');
 };
 $('partyHud').onclick=()=>{reset();desktop.show('socialPanel');socialTab('group')};
}
let partyRisk=0;
// The same server mask drives both the party strip and the open Mend dialog.
// A boss target can dodge its attack. Never infer exposure from the target lock.
function activePartyRisk(s,now){
 const mask=s.partyDanger;
 return s.bossWarning&&isWildMap(s.world.map)&&s.bossState?.[2]>0&&
   Number.isInteger(mask)&&mask>0&&mask<2**(s.partyVitals?.length??0)&&creatures.boss.warningActive(now)?mask:0;
}
function exposedAlly(s,risk,slot){
 const v=s.partyVitals?.[slot];
 return !!v&&v.id!==s.self&&v.map===s.world.map&&v.hp>0&&!!(risk&(1<<slot));
}
function attackName(warning){
 return warning.kind==='charge'?'แนวพุ่ง':warning.kind==='moon'?'วงแหวน':'วงกระทืบ';
}
// Both views share one set of formatted values. Timers and bar changes
// shouldn't replace the boss alarm, the Cleanse range badge or a held preview.
const partyLayouts=new WeakMap();
function putPartyRow(host,index,row){
 const old=host.children[index];
 if(!old)host.append(row);
 else host.replaceChild(row,old);
}
function trimPartyRows(host,count){
 while(host.children.length>count)host.removeChild(host.children[count]);
}
function refreshPartyLine(row,values){
 const hp=row.children[1];
 if(hp.textContent!==values.hp){
   hp.textContent=values.hp;
   row.style.setProperty('--life',values.life);
 }
 if(values.energy&&row.style.getPropertyValue?.('--energy')!==values.energy)
   row.style.setProperty('--energy',values.energy);
 for(const item of row.children){
   const text=item.className==='partyDetail'?values.detail:item.className==='partyShield'?values.shield:
     item.className==='partyAilments'?values.status:undefined;
   if(text===undefined)continue;
   // The ailments label may have a range icon before the final text node.
   const label=item.lastChild??item;
   if(label.textContent!==text)label.textContent=text;
 }
}
function drawParty(s,d,now=renderTime()){
 if(!d.party&&!partyKey)return;
 const goal=rallyGoal(s,d.party),jump=$('partyRally');
 if(jump.hidden!==!goal)jump.hidden=!goal;
 if(goal){
   const blocked=travelBlock();
   if(jump.disabled!==!!blocked)jump.disabled=!!blocked;
   updateText('partyRally',blocked||'ตามหัวหน้าไป'+placeName(goal.map));
 }
 // Match the bit to the vitals ID, even if the social roster is reordered.
 // Reuse the compensated boss clock. A shorter timer alone never rebuilds rows.
 const risk=d.party?activePartyRisk(s,now):0;
 const danger=risk?'⚠ '+attackName(s.bossWarning):'';
 // Range is independent of the cooldown and MP shown above the hotbar.
 // Invalidate the rows on a kit swap, not on every tenth of a second.
 const cleanse=!!(d.party&&!solo&&isCombatMap(s.world.map)&&
   s.skills?.bar?.includes('cleanse')&&s.skills.known?.some(k=>k.key==='cleanse'));
 const key=d.party?JSON.stringify([s.self,s.partyVitals,s.compass,d.party.leader,d.party.id,d.party.members,risk,danger,cleanse,s.world.map,nextMend?.id]):'';
 if(key===partyKey)return;
 const alarmChanged=!!risk!==!!partyRisk;
 const hadParty=!!partyKey;
 partyKey=key;partyRisk=risk;
 jump.onclick=goal?()=>rally(goal):null;
 const hud=$('partyHud'),members=$('partyMembers');
 if(!d.party){
   hud.replaceChildren();members.replaceChildren();hud.hidden=true;
   return;
 }
 const names=partyNames(d.party.members);
 const lines=[];
 let seen=0;
 for(const p of d.party.members){
   const slot=s.partyVitals?.findIndex(x=>x.id===p.id);
   const v=s.partyVitals?.[slot];
   if(!v||!v.id||(seen&(1<<slot)))continue;
   seen|=1<<slot;
   const code=s.compass?.[slot],direction=bearingLabel(code),buffs=buffLine(v);
   const status=ailmentLine(v.ailments),exposed=exposedAlly(s,risk,slot);
   const layout={id:p.id,name:names(p),code,exposed,immobile:exposed&&!!movementLock(v),
     control:controlledAlly(s,v),low:lowHP(v),critical:p.id!==s.self&&criticalHP(v),
     mana:v.maxMP>0,shield:!!v.shield,ailments:!!status,
     reach:cleanse&&v.id!==s.self&&v.hp>0&&v.map===s.world.map};
   const values={hp:v.hp+'/'+v.maxHP,life:Math.max(0,Math.min(100,100*v.hp/v.maxHP))+'%',
     energy:layout.mana?Math.max(0,Math.min(100,100*v.mp/v.maxMP))+'%':'',
     status,shield:shieldText(v),detail:'Lv. '+v.level+' · '+placeName(v.map)+(direction?' · '+direction:'')+
       (v.mp!=null?' · MP '+v.mp+'/'+v.maxMP:'')+(buffs?' · '+buffs:'')};
   const shape=JSON.stringify([layout,p.id===s.self,p.id===d.party.leader,
     p.id===nextMend?.id,exposed?danger:'']);
   lines.push({layout,values,direction,shape});
 }
 // The sticky alarm has its own position. Keep unrelated rows in place
 // when a warning starts or ends, a shield breaks or a new ally turns red.
 const oldAlarm=hud.children[0]?.className==='partyAlarm'?hud.children[0]:null;
 const same=(line,i)=>hadParty&&partyLayouts.get(members.children[i])===line.shape;
 const unchanged=members.children.length===lines.length&&lines.every(same);
 if(!unchanged&&oldAlarm)hud.removeChild(oldAlarm);
 const offset=unchanged&&oldAlarm?1:0;
 let alarm,summary,stuck=0,peers=0;
 for(const [i,line] of lines.entries()){
   const {layout:p,values,direction,shape}=line;
   // Rebuild exposed lines together with the alarm that lists them.
   const aligned=p.id===s.self||partyLayouts.get(hud.children[offset+peers])===shape;
   if(unchanged||!p.exposed&&aligned&&same(line,i)){
     refreshPartyLine(members.children[i],values);
     if(p.id!==s.self)refreshPartyLine(hud.children[offset+peers++],values);
     continue;
   }
   const row=document.createElement('span');
   row.className='partyLine';
   if(p.control)row.setAttribute('data-control','on');
   const name=document.createElement('b'),hp=document.createElement('span'),detail=document.createElement('small');
   const {code,immobile}=p;
   name.textContent=(d.party.leader===p.id?'★ ':'')+p.name;
   if(direction){
     const pointer=document.createElement('i');
     pointer.textContent=code===0?'●':partyArrow(code);
     pointer.className='partyPointer'+(code>8?' far':'');
     pointer.setAttribute('aria-label',direction);
     name.prepend(pointer);
   }
   hp.textContent=values.hp;
   detail.className='partyDetail';detail.textContent=values.detail;
   row.style.setProperty('--life',values.life);
   if(p.mana){
     row.setAttribute('data-mana','true');
     row.style.setProperty('--energy',values.energy);
   }
   if(p.low)row.classList.add('low');
   row.append(name,hp);
   if(p.exposed){
     row.setAttribute('data-danger','on');
     // A single trapped friend matters even when the team CC banner is off.
     // Clearing the effect does not mean the player has left the attack area.
     if(immobile){
       row.setAttribute('data-immobile','on');
       stuck++;
     }
     const badge=document.createElement('span'),range=reachBadge(code);
     const caption='ฮีล/โล่ '+supportRange;
     badge.className='partyDanger';
     badge.textContent=danger+(immobile?' · เดินไม่ได้':'')+' · '+caption+' ';
     badge.append(range);
     row.append(badge);
     // Keep endangered names visible even when the party list is scrolled.
     if(!alarm){
       alarm=document.createElement('span');
       alarm.className='partyAlarm';
       const heading=document.createElement('span');
       heading.className='partyAlarmHeading';
       const title=document.createElement('strong');
       summary=document.createElement('span');
       title.textContent=danger;
       summary.textContent=caption;
       heading.append(title,summary);
       alarm.append(heading);
     }
     const line=document.createElement('span'),who=document.createElement('b');
     line.className='partyAtRisk';
     who.textContent=p.name;
     if(immobile){
       line.setAttribute('data-immobile','on');
       who.setAttribute('aria-label',p.name+' เดินไม่ได้');
     }
     line.append(who,range.cloneNode(true));
     alarm.append(line);
   }
   // Small screens hide the extra details, so keep remaining protection visible separately.
   if(p.ailments){
     const badge=document.createElement('span');
     badge.className='partyAilments';badge.textContent=values.status;
     if(p.reach){
       const range=reachBadge(code);
       range.setAttribute('data-skill','cleanse');
       range.setAttribute('aria-label','ระยะชำระล้าง '+supportRange+' หน่วย · '+range.textContent);
       badge.prepend(range);
     }
     row.append(badge);
   }
   if(p.shield){
     const badge=document.createElement('span');
     badge.className='partyShield';badge.textContent=values.shield;
     row.append(badge);
   }
   row.append(detail);
   if(p.critical){
     row.setAttribute('data-critical','on');
     const frame=document.createElement('i');
     frame.className='criticalFrame';
     frame.setAttribute('role','img');
     frame.setAttribute('aria-label','HP วิกฤต ต่ำกว่า 15%');
     // A timer, direction or HP delta can rebuild the row mid-pulse.
     // Preserve the phase instead of starting over on each update.
     frame.style.animationDelay=-(now%1800)+'ms';
     row.append(frame);
   }
   partyLayouts.set(row,shape);
   putPartyRow(members,i,row);
   if(p.id!==s.self){
     const peer=row.cloneNode(true);
     peer.setAttribute('data-member',p.id);
     if(nextMend?.id===p.id)peer.setAttribute('data-mend-next','');
     if(areaGuide?.team)showPartyPreview(peer,p.id,areaGuide);
     partyLayouts.set(peer,shape);
     putPartyRow(hud,peers++,peer);
   }
 }
 if(unchanged)return;
 trimPartyRows(members,lines.length);
 trimPartyRows(hud,peers);
 if(alarm)hud.prepend(alarm);
 if(hud.hidden!==!peers)hud.hidden=!peers;
 if(stuck)summary.textContent='เดินไม่ได้ '+stuck;
 // A boss alarm can move the party panel while the same spell is held.
 if(alarmChanged&&areaGuide?.team)measureAreaLayout();
}
function channelKey(){
 return recipient?'to/'+recipient.id:partyChannel?'party/'+partyChannel:'map';
}
function switchChat(person,group=null){
 const input=$('chatText');
 const prev=channelKey();
 if(input.value)chatDrafts.set(prev,input.value);else chatDrafts.delete(prev);
 recipient=person;partyChannel=group;
 input.value=chatDrafts.get(channelKey())||'';
 if(desktop)socialTab('messages');
 targetChat(person);
}
let socialNames=partyNames([]);
const personName=p=>socialNames(p,true);
function socialSend(type,args={}){
 if(socialOrder||!token)return false;
 socialOrder={type,...args};return true;
}
function targetChat(person){
 const stale=partyChannel&&partyChannel!==socialData?.party?.id;
 const offline=person&&socialData?.friends.some(f=>f.id===person.id&&!f.online);
 $('audience').textContent=person?'กระซิบถึง '+personName(person)+(offline?' · ออฟไลน์':''):
   partyChannel?(stale?'ปาร์ตี้เปลี่ยนแล้ว · เลือกช่องใหม่':'เฉพาะปาร์ตี้'):placeName(snapshot?.world.map);
 $('mapChat').setAttribute('aria-pressed',String(!person&&!partyChannel));
 $('partyChat').setAttribute('aria-pressed',String(!!partyChannel&&!stale));
 $('partyChat').disabled=!socialData?.party;
 $('chatSend').disabled=!!(stale||offline||chatPause);
}
$('mapChat').onclick=()=>switchChat(null);
$('partyChat').onclick=()=>{if(socialData?.party)switchChat(null,socialData.party.id)};
$('chatSend').onclick=()=>{
 const text=$('chatText').value.trim();
 if(!text||$('chatSend').disabled)return;
 const type=recipient?'whisper':partyChannel?'party':'map';
 if(socialSend(type,{peer:recipient?.id,group:partyChannel??undefined,text})){
   chatDrafts.delete(channelKey());$('chatText').value='';
   $('chatSend').disabled=true;
   chatPause=setTimeout(()=>{chatPause=null;targetChat(recipient)},900);
 }
};
$('chatText').onkeydown=e=>{
 if(e.key==='Enter'&&!e.isComposing){e.preventDefault();$('chatSend').onclick()}
};
// The per-player list arrives only when changed. Reuse the last DOM between frames.
let shownRewards=null;
function awardLabel(a){
 if(a.ground)return a.name+' · กระเป๋าเต็ม วางที่พื้นให้'+(a.mine?'คุณ':a.owner)+'เก็บก่อน 60 วิ';
 return a.name+' → '+(a.mine?'กระเป๋าของคุณ':'กระเป๋าของ '+a.owner);
}
function renderRewards(rows){
 if(rows===shownRewards)return;
 shownRewards=rows;
 const list=$('rewardList');
 $('partyRewards').hidden=!rows;
 list.replaceChildren();
 if(!rows)return;
 $('rewardEmpty').hidden=rows.length>0;
 for(const row of rows){
   const item=document.createElement('li');
   const line=(text,style='')=>{
     const node=document.createElement('span');
     node.textContent=text;node.className=style;item.appendChild(node);
   };
   line(row.mob+' · '+row.count+' คน');
   line(row.xp+' EXP · '+row.gold+' Gold');
   for(const award of [row.award,row.bonusAward]){
     if(!award)continue;
     line(awardLabel(award),award.ground?'onGround':award.mine?'received':'');
     if(award.mine&&!award.ground)item.className='received';
   }
   list.appendChild(item);
 }
}
function renderSocial(s){
 const panel=$('socialPanel');
 if(s.social){
   socialData=s.social;
   inviteUntil=s.social.invite?Date.now()+(s.social.invite.remainingMs??30000):0;
 }
 const d=socialData;
 if(!d)return;
 renderSupport(s,d);
 renderRewards(d.party?s.rewards:null);
 if(panel.hidden)panel.hidden=false;
 if(desktop&&(s.social||s.partyVitals||partyKey))drawParty(s,d);
 if(d.invite)updateText('inviteAlert','ชวนเข้าปาร์ตี้ · '+inviteSeconds()+' วิ');
 if($('socialNote').textContent!==s.notice)$('socialNote').textContent=s.notice;
 const roster=panel.open||d.invite?(s.roster??s.players):[];
 const peers=roster.filter(q=>q.id!==s.self);
 const key=[d.rev,panel.open,s.world.map,...peers.map(q=>q.id)].join('/');
 if(socialKey===key)return;
 socialKey=key;
 if(panel.open||d.invite)socialNames=partyNames(roster,d);
 const stamp=m=>m.from.id+'/'+m.at;
 const previous=d.chat.findIndex(m=>stamp(m)===lastChat);
 for(const m of d.chat.slice(previous+1))if(m.from.id!==s.self)unread++;
 if(d.chat.length)lastChat=stamp(d.chat.at(-1));
 const catchUp=unread>0&&panel.open&&socialPage==='messages';
 if(catchUp)unread=0;
 const count=d.requests.length+Number(!!d.invite);
 $('chatBadge').hidden=!unread;
 $('chatBadge').textContent=String(unread);
 $('inviteAlert').hidden=!count;
 if(d.invite)$('inviteAlert').setAttribute('aria-label',socialNames(d.invite.from)+' ชวนคุณเข้าปาร์ตี้');
 else{
   $('inviteAlert').removeAttribute('aria-label');
   $('inviteAlert').textContent='คำขอเพื่อน '+count;
 }
 $('socialTitle').textContent='แชต · เพื่อน · ปาร์ตี้'+(count?' · คำเชิญ '+count:'')+(unread?' · มีข้อความใหม่':'');
 if(!panel.open)return;
 targetChat(recipient);
 function button(host,title,onclick){
   const b=document.createElement('button');b.textContent=title;b.onclick=onclick;host.appendChild(b);return b;
 }
 function line(host,text){
   const p=document.createElement('span');p.textContent=text;host.appendChild(p);
 }
 const requests=$('socialRequests'),party=$('partyTools'),log=$('chatLog');
 const previousTop=log.scrollTop,nearBottom=log.scrollHeight-previousTop-log.clientHeight<32;
 for(const el of [requests,party,log,$('friendsList'),$('localList')])el.replaceChildren();
 for(const m of d.chat){
   const row=document.createElement('p');
   if(m.to)row.className='private';else if(m.party)row.className='groupMsg';
   const channel=m.to?(m.from.id===s.self?'กระซิบถึง '+personName(m.to):'กระซิบจาก '+personName(m.from)):
     (m.party?'ปาร์ตี้':placeName(m.map))+' · '+personName(m.from);
   row.textContent=channel+' › '+m.text;
   if(desktop&&m.to){
     const person=m.from.id===s.self?m.to:m.from;
     button(row,m.from.id===s.self?'กระซิบ':'ตอบ',()=>{switchChat(person);$('chatText').focus()});
   }
   log.appendChild(row);
 }
 log.scrollTop=nearBottom||log.children.length===1||catchUp?log.scrollHeight:previousTop;
 if(!d.chat.length)log.textContent='ยังไม่มีข้อความ';
 for(const r of d.requests){
   line(requests,personName(r.from)+' ขอเป็นเพื่อน');
   for(const type of ['accept','reject'])button(requests,type==='accept'?'รับเพื่อน':'ปฏิเสธ',
     ()=>socialSend(type,{peer:r.from.id,key:r.key}));
 }
 if(d.invite){
   line(requests,personName(d.invite.from)+' เชิญเข้าปาร์ตี้');
   for(const type of ['join','decline']){
     const b=button(requests,type==='join'?'เข้าร่วม':'ปฏิเสธ',()=>socialSend(type,{key:d.invite.key}));
     b.setAttribute('aria-label',b.textContent+' · คำเชิญจาก '+personName(d.invite.from));
   }
 }
 if(d.party){
   line(party,'ปาร์ตี้ '+d.party.members.length+'/'+d.party.limit+' · '+d.party.members.map(x=>(x.id===d.party.leader?'★ ':'')+socialNames(x)).join(' / '));
   button(party,'ออกจากปาร์ตี้',()=>socialSend('leave'));
 }else button(party,'สร้างปาร์ตี้',()=>socialSend('create'));
 function row(host,q,friend,online){
   const el=document.createElement('div');el.className='bagTools';host.appendChild(el);
   line(el,personName(q)+(friend?(online?' · ออนไลน์':' · ออฟไลน์'):''));
   if(online){
     button(el,'กระซิบ',()=>{switchChat(q);$('chatText').focus()});
     if(!d.invite&&(!d.party||d.party.leader===s.self&&!d.party.members.some(x=>x.id===q.id))){
       const waiting=d.party?.pending?.includes(q.id),full=d.party&&d.party.members.length>=d.party.limit;
       const b=button(el,waiting?'รอตอบรับ':full?'ปาร์ตี้เต็ม':'เชิญเข้าปาร์ตี้',()=>{
         socialSend('meetInvite',{peer:q.id,group:d.party?.id??null});
       });
       b.setAttribute('aria-label',b.textContent+' · '+personName(q));
       b.disabled=!!(waiting||full);
     }
   }
   if(friend)button(el,'ลบเพื่อน',()=>{
     if(window.confirm('ลบ '+personName(q)+' ออกจากรายชื่อเพื่อน?'))socialSend('unfriend',{peer:q.id});
   });
   else if(!d.friends.some(x=>x.id===q.id))button(el,'เพิ่มเพื่อน',()=>socialSend('friend',{peer:q.id}));
 }
 $('friendsTitle').textContent='เพื่อนออนไลน์ '+d.friends.filter(x=>x.online).length+'/'+d.friends.length;
 if(!d.friends.length)$('friendsList').textContent='เพิ่มเพื่อนจากแท็บในแผนที่';
 for(const q of d.friends)row($('friendsList'),q,true,q.online);
 for(const q of peers)row($('localList'),q,false,true);
 if(!peers.length)$('localList').textContent='ยังไม่มีผู้เล่นคนอื่นในแผนที่';
}
const fxKey='feed-days.weaponEffects';
const validEffects=value=>['auto','full','light','off'].includes(value)?value:'auto';
let effectsMode='auto';
try{effectsMode=validEffects(window.localStorage.getItem(fxKey))}catch{}
// A temporary rendering decision must never overwrite a player's preference.
const quality=adaptiveEffects();
const monitor=installMonitor($,()=>ping);
let renderEffects=effectsMode;
function showEffectsStatus(){
 const hint=$('effectsHint');
 hint.hidden=effectsMode!=='auto';
 if(hint.hidden)return;
 const lighter=renderEffects==='light';
 if(lighter)hint.setAttribute('data-reduced','');
 else hint.removeAttribute('data-reduced');
 $('effectsStatus').textContent=lighter?'อัตโนมัติ · ลดเอฟเฟกต์ชั่วคราว':'อัตโนมัติ · ปกติ';
}
function resetEffects(){
 quality.reset();
 renderEffects=effectsMode;
 restrictPulse();
 showEffectsStatus();
}
function sampleEffects(now,rate){
 if(effectsMode!=='auto'||rate!==fps)return;
 const next=quality.sample(now,rate)?'light':'auto';
 if(next===renderEffects)return;
 renderEffects=next;
 restrictPulse();
 showEffectsStatus();
}
function syncPartyMotion(){
 // The critical HP pulse follows the setting, never the frame budget.
 const quiet=effectsMode==='light'||effectsMode==='off';
 for(const id of ['partyHud','partyMembers']){
   if(quiet)$(id).setAttribute('data-quiet','');
   else $(id).removeAttribute('data-quiet');
 }
}
syncPartyMotion();
showEffectsStatus();
$('effectsMode').value=effectsMode;
$('effectsMode').onchange=()=>{
 effectsMode=validEffects($('effectsMode').value);
 resetEffects();
 syncPartyMotion();
 monitor.settings(paintRate,effectsMode,renderEffects);
 try{window.localStorage.setItem(fxKey,effectsMode)}catch{}
 invalidate();
};
const rateKey='feed-days.fps';
const validRate=v=>[30,45,60].includes(Number(v))?Number(v):30;
let fps=30,frameId=null,due=null,animated=false,actors=[],field=null,away=!!document.hidden;
const reducedMotion=window.matchMedia?.('(prefers-reduced-motion: reduce)');
function stillSapphire(){
 return reducedMotion?.matches||(effectsMode==='auto'&&renderEffects==='light');
}
function pulseMode(){return stillSapphire()?'off':effectsMode}
function restrictPulse(){
 const mode=pulseMode();
 heroes.pulse.restrict(mode);
 if(mode==='off')crystal.stop();
}
reducedMotion?.addEventListener?.('change',()=>{
 restrictPulse();
 invalidate();
});
let glinting=false,glintTimer=null;
try{fps=validRate(window.localStorage.getItem(rateKey))}catch{}
$('fps').value=String(fps);
$('fps').onchange=()=>{
 fps=validRate($('fps').value);
 resetEffects();
 monitor.settings(fps,effectsMode,renderEffects);
 try{window.localStorage.setItem(rateKey,String(fps))}catch{}
 due=null;
 invalidate();
};
// Reduce only the cost of drawing background patrols. Never change the
// saved target FPS, networking cadence or the clock for game actions.
const powerKey='feed-days.powerSave';
let powerSave=false,paintRate=fps,activeUntil=0,hostile=false;
monitor.settings(fps,effectsMode,renderEffects);
try{powerSave=window.localStorage.getItem(powerKey)==='1'}catch{}
$('powerSave').checked=powerSave;
$('powerSave').onchange=()=>{
 powerSave=$('powerSave').checked;
 try{window.localStorage.setItem(powerKey,powerSave?'1':'0')}catch{}
 due=null;
 invalidate();
};
function sceneRate(now){
 const s=snapshot;
 if(!powerSave||!isWildMap(s.world.map))return fps;
 // Check before the old frame deadline so a new touch or a boss cue
 // wakes on the next refresh. Keep full speed through gaps in attacks.
 if(pointer!==null||keys.size||press||go||aim!==undefined||inFlightAim!==undefined||
    attack||held!==null||weaponGuide||skillPress||pendingSkill?.type==='cast'||pickAlly||nextMend||
    animated||poses.active()||floating.length||heroes.active(now)||buddies.active()||
    hostile||s.target!=null||s.hunt?.status==='active'||s.bossTarget||creatures.boss.active()||
    s.strikes?.length||s.reactions?.length||heroes.conditions.hasMarkers())activeUntil=now+1000;
 return now<activeUntil?fps:15;
}
function stopGlintTimer(){
 if(glintTimer!==null){clearTimeout(glintTimer);glintTimer=null}
}
function invalidate(){
 stopGlintTimer();
 if(snapshot&&!failures&&!away&&!document.hidden&&frameId===null)frameId=requestAnimationFrame(frame);
}
function frame(now){
 frameId=null;
 if(!snapshot||away||document.hidden)return;
 const rate=sceneRate(now);
 if(rate>paintRate)due=null;
 // The deliberate 15 FPS idle cap cannot signal overload.
 if(rate!==paintRate&&rate!==fps)resetEffects();
 paintRate=rate;
 const step=1000/rate;
 // At 30 FPS a long UI task may deliver a nominally early refresh after
 // our deadline. In that case draw now instead of losing another refresh.
 // Keep animation times and the next deadline on the original rAF clock.
 if(due!==null&&now<due-0.5&&(rate!==30||renderTime()<due-0.5)){invalidate();return}
 // Keep fractional deadlines for 45 FPS on a 60 Hz display. Skip missed frames.
 due=due===null||now-due>=step?now+step:due+step;
 sampleEffects(now,rate);
 monitor.settings(rate,effectsMode,renderEffects);
 const drawStart=renderTime();
 draw(now);
 const continuous=!!(animated||poses.active()||heroes.active(now)||creatures.active()||buddies.active()||floating.length||
    (weaponGuide&&!holdingAttack()));
 monitor.frame(drawStart,rate,continuous);
 if(continuous)invalidate();
 else{
   quality.rest();
   // A quiet map only needs a few samples of the slow shimmer. A real
   // scene change or touch immediately supersedes this one shared wakeup.
   if(glinting)glintTimer=setTimeout(invalidate,80);
 }
}
function releaseField(){
 if(field){field.width=field.height=0;field=null}
}
function suspend(){
 if(duplicateSession)closeDuplicates();
 stopGlintTimer();
 crystal.stop();
 inFlightAim=undefined;
 clearWeaponReach();
 // A visible disconnect freezes the last frame behind the reconnect panel.
 endSkillPress();
 if((reachPainted||areaPainted)&&!away&&!document.hidden&&snapshot)draw(renderTime());
 clearAttackRing();
 clearCombatLabels();
 showStickLock('');
 clearBossLock();
 clearSupport();
 clearHealDanger();
 if(pickAlly)clearSelfWarning();
 poses.reset();
 heroes.pause();creatures.pause();buddies.pause();
 if(partyRisk&&snapshot&&socialData)drawParty(snapshot,socialData);
 floating=[];
 if(frameId!==null)cancelAnimationFrame(frameId);
 frameId=due=null;
 resetEffects();
 monitor.settings(fps,effectsMode,renderEffects);monitor.pause();
 activeUntil=0;
 releaseField();
}
let mapPetName='';
function refreshScene(s,packet,roundTrip=0,action){
 const now=renderTime();
 heroes.pulse.sync(s.players,now,s.self,!packet.base,packet.meta||packet.hide||packet.remove,pulseMode());
 if(!solo){
   const drawing=poses.active();
   poses.sync(s,now,!packet.base,roundTrip);
   // A full frame clears old offsets. Use only controls still held locally.
   // Disconnect, map changes and backgrounding already clear those controls.
   const {x,y}=movementAxes();
   if(!travel&&!away&&!failures)poses.input(x,y,now);
   if(drawing||poses.active())invalidate();
 }
 if(heroes.conditions.sync(s,document.hidden))invalidate();
 const pendingSpell=heroes.spells.active();
 const peerCast=heroes.spells.sync(s,document.hidden);
 if(pendingSpell||heroes.spells.active())invalidate();
 const movingHerd=creatures.active()||buddies.active();
 creatures.sync(s,document.hidden,now,!packet.base,roundTrip);
 buddies.sync(s,document.hidden,now,!packet.base);
 // The owner's private roster may change while all actors are stationary.
 // Resolve the label only on team changes, never on every frame or for peers.
 if(!packet.base||packet.set?.team){
   const name=s.team?.find(c=>c.active)?.nickname??'';
   if(name!==mapPetName){mapPetName=name;invalidate()}
 }
 if(movingHerd||creatures.active()||buddies.active()||packet.set&&('hunt' in packet.set||'bossWarning' in packet.set||'bossImpact' in packet.set||'bossStagger' in packet.set)||s.social)invalidate();
 if(!action&&!peerCast&&packet.base&&!packet.move&&!packet.meta&&!packet.hide&&!packet.remove&&
    !('herd' in packet.set)&&!('lives' in packet.set)&&!('target' in packet.set)&&!('monster' in packet.set)&&!('world' in packet.set)&&!('drops' in packet.set))return;
 actors=s.players.slice();
 hostile=false;
 if(s.herd)for(const [id,kind,x,y,hp,alert] of s.herd){
   if(alert)hostile=true;
   actors.push({id,kind,x,y,hp,alert,spec:s.world.species[kind]});
 }
 if(s.monster?.hp>0)actors.push(s.monster);
 actors.sort((a,b)=>a.y-b.y);
 heroes.sync(s.players,now,s.self,!packet.base,action);
 animated=s.players.some(p=>p.moving);
 if(field&&field.zone!==s.world.map)releaseField();
 invalidate();
}
town.onload=town.onerror=invalidate;
let failures=0,retry=null,controller=null,syncTimer=null,recoveredUntil=0;
const syncTimeout=4000,replayWindow=10000;
// Confirmations are best effort. Only /sync may update the world, retry an
// action or drive reconnection. Leave a slot for a release even on a slow link.
const walkRequests=new Set();
async function sendWalk(body){
 const stop=body.pulse===0;
 if(!stop&&walkRequests.size>=4)return;
 if(stop&&walkRequests.size>=5){
   const oldest=walkRequests.values().next().value;
   walkRequests.delete(oldest);oldest.abort();
 }
 const request=new AbortController();
 walkRequests.add(request);
 const timeout=setTimeout(()=>request.abort(),1600);
 try{
   const reply=await fetch('/api/walk',{method:'POST',headers:{'Content-Type':'application/json'},
     body:JSON.stringify(body),signal:request.signal,keepalive:stop});
   await reply.json();
 }catch{}finally{
   clearTimeout(timeout);walkRequests.delete(request);
 }
}
const walks=solo||typeof AbortController!=='function'?null:walkRelay({
 send:sendWalk,now:renderTime,schedule:setTimeout,cancel:clearTimeout,
 current:()=>token&&!away&&!document.hidden&&!failures&&!travel?
   {...movementAxes(),route:go?.id}:null
});
function endWalk(){
 // No next poll is guaranteed while the page is away or reconnecting.
 walks?.stop(true);
 walks?.reset();
}
function abortSync(){
 clearTimeout(syncTimer);syncTimer=null;
 controller?.abort();controller=null;
}
function clearConnection(){
 abortSync();
 failures=0;retry=null;recoveredUntil=0;
 $('game').inert=false;
 $('reconnect').hidden=true;
}
$('leaveOffline').onclick=()=>exit();
async function sync(query,command,timing){
 if(solo)return solo.sync(query,command);
 const current=typeof AbortController==='function'?new AbortController():null;
 controller=current;
 syncTimer=current?setTimeout(()=>current.abort(),syncTimeout):null;
 try{return await api('/api/sync'+query+(timing?'&timing=1':''),command,token,current?.signal,timing)}
 finally{
   if(controller===current){clearTimeout(syncTimer);syncTimer=null;controller=null}
 }
}
// Repeat only durable actions, with the original sequence in the same session.
// A higher sequence closes the retry window, including for delayed packets.
function durable(cmd){
 const {token,seq,inventory,spend,pet,skill,travel,trade,stall}=cmd;
 return {token,seq,inventory,spend,pet,travel,trade,stall,
   skill:skill?.type==='bind'||skill?.type==='firstLearn'||petProfileCommand(skill)||petCommand(skill)?skill:undefined};
}
function disconnected(){
 skillHistory.finish();
 ping?.reset();
 endWalk();
 failures=Math.min(6,failures+1);
 stopPicking('ขาดการเชื่อมต่อ');
 huntOrder=null;huntUI?.off();meeting?.close();
 reset();suspend();
 // Inputs tapped while the failed request was still pending have no confirmed baseline.
 pendingSkill=socialOrder=stallOrder=tradeOrder=order=null;
 aim=pending=travel=allocation=undefined;
 $('game').inert=true;
 $('reconnect').hidden=false;
 updateText('status','กำลังเชื่อมต่อใหม่');
 updateText('retryText',solo?'เกมสะดุด กำลังลองใหม่ หากยังไม่สำเร็จให้กลับหน้าแรกแล้วเข้าเกมอีกครั้ง':'การเชื่อมต่อขาดหาย · กำลังลองใหม่ใน '+retryDelay()/1000+' วินาที');
}
function retryDelay(){return failures?Math.min(5000,250*2**(failures-1)):80}
let polling=null;
// A fresh press can advance one ordinary sync. Keep a single timer, never
// overlap a request or bypass reconnect backoff, even on a very slow link.
let lastSend=-Infinity,lastNormal=-Infinity,lastPress=-Infinity,pollDue=0,urgent=false;
function schedulePoll(run,deadline){
 const now=renderTime();
 if(urgent&&!failures&&(attack||offensiveCast(pendingSkill))){
   // Do not pull a normal strike forward across its estimated cooldown.
   // The server still checks the actual weapon, status, reach and cooldown.
   const ready=pendingSkill?now:lastNormal+(snapshot?.progress?.cooldown??0);
   deadline=Math.min(deadline,Math.max(now,lastSend+100,ready));
 }
 pollDue=deadline;
 clearTimeout(loopTimer);
 loopTimer=setTimeout(()=>poll(run),Math.max(0,deadline-now));
}
function wakeCombat(){
 if(solo||!snapshot||!token||away||document.hidden||failures||travel||lastSend===-Infinity||
    (retry&&polling!==epoch))return;
 const now=renderTime(),gap=now-lastPress;
 lastPress=now;
 if(gap<350)return;
 urgent=true;
 if(polling!==epoch)schedulePoll(epoch,pollDue);
}
function releaseAttack(){
 held=null;attack=false;keys.delete(' ');
 clearWeaponReach();
 strike.setAttribute('data-down','false');
}
const lifeOf=(s,id)=>s.lives?.[id]??1;
function guardCombat(command){
 const hit=command.skill?offensiveCast(command.skill):command.attack;
 if(isWildMap(snapshot?.world.map)){
   if(Number.isInteger(command.target))command.targetLife=lifeOf(snapshot,command.target);
   else if(hit&&command.target===undefined&&snapshot.target!=null){
     command.expectTarget=snapshot.target;
     command.targetLife=lifeOf(snapshot,snapshot.target);
   }
 }else if(hit&&snapshot?.world.map==='field')command.targetLife=snapshot.monster?.life;
}
function checkLock(s){
 if(snapshot?.world.map==='field'&&s.world.map==='field'&&snapshot.monster?.life!==s.monster?.life){
   // A one-shot tap queued during the respawn reply belongs to the old
   // dummy. Holding the training button is still a continuous instruction.
   attack=false;
   cancelOffensiveCast();
   return;
 }
 if(snapshot?.world.map!==s.world.map||!isWildMap(s.world.map))return;
 // A selection tapped during this request belongs to the *next* sync.
 // Validate it against the old frame before replacing that frame.
 const id=intendedTarget(snapshot);
 if(id==null)return;
 if((aim!==undefined?s.herd.some(row=>row[0]===id):s.target===id)&&lifeOf(snapshot,id)===lifeOf(s,id))return;
 aim=undefined;
 releaseAttack();
 cancelOffensiveCast();
 lostUntil=renderTime()+3000;
}
function pauseGame(){
 skillHistory.finish();
 stopPicking('พักหน้าจอ');
 if(away)return;
 away=true;endWalk();ping?.reset();
 // A frozen page can still receive an earlier response after it is restored.
 ++epoch;polling=null;clearTimeout(loopTimer);abortSync();
 reset();aim=undefined;socialOrder=huntOrder=null;huntUI?.off();suspend();
 if(pendingSkill?.type==='rest'||pendingSkill?.type==='lineage')pendingSkill=null;
 if(retry){
   // Use a fresh sequence to stop a previous walk unless an action needs replay.
   const {token,seq,...actions}=retry.command;
   if(Object.values(actions).every(v=>v===undefined))retry=null;
 }
}
function resumeGame(){
 if(!away||document.hidden)return;
 away=false;
 if(!token)return;
 reset();aim=undefined;
 poll(epoch,true);
}
document.addEventListener('visibilitychange',()=>document.hidden?pauseGame():resumeGame());
window.addEventListener('pagehide',pauseGame);
window.addEventListener('pageshow',resumeGame);
window.addEventListener('online',()=>{
 if(!solo&&token&&failures&&!away&&!document.hidden&&polling!==epoch){
   clearTimeout(loopTimer);poll(epoch);
 }
});
function movementAxes(){
 const x=stick.x+(keys.has('d')||keys.has('arrowright')?1:0)-(keys.has('a')||keys.has('arrowleft')?1:0);
 const y=stick.y+(keys.has('s')||keys.has('arrowdown')?1:0)-(keys.has('w')||keys.has('arrowup')?1:0);
 return {x,y};
}
// Wake a sleeping canvas immediately. The network loop remains single-flight.
function steer(){
 if(!snapshot||failures||away||document.hidden||travel)return;
 const {x,y}=movementAxes();
 if(stickLock)showStickBearing(x,y);
 if(solo)return;
 if(!x&&!y&&!go)walks?.stop();
 poses.input(x,y,renderTime());
 if(poses.active())invalidate();
}
async function poll(run,refresh=false){
 const t=token;
 if(!t||run!==epoch||away||document.hidden||polling===run)return;
 polling=run;
 try{
   const {x,y}=movementAxes();
   if(x||y)cancelWalk();
   const pet=pending;
   // An explicit null recalls a pet. Empty optional actions can be omitted.
   let command={token:t,seq:seq++,target:aim,destination:go??undefined,x:x||undefined,y:y||undefined,
     fromTown:((x||y)&&snapshot?.world.map==='town')||undefined,
     attack:!strike.disabled&&(attack||holdingAttack())||undefined,pet,travel,spend:allocation,
     inventory:order??undefined,skill:pendingSkill??undefined,trade:tradeOrder??undefined,
     stall:stallOrder??undefined,social:socialOrder??undefined};
   if(retry){
     // Never replay old movement, attacks, or chat after an outage.
     command=Date.now()<retry.until?retry.command:{token:t,seq:command.seq};
   }else if(petProfileCommand(pendingSkill)||pendingSkill?.type==='firstLearn'){
     // Independent of the active animal. A pending trip or trade must not
     // swallow this command or redirect it to a newly summoned companion.
     command={token:t,seq:command.seq,skill:pendingSkill};
     pendingSkill=null;
     retry={command:durable(command),until:Date.now()+replayWindow};
   }else if(huntOrder){
     // Keep the next move or inventory command queued. Never replay a mark
     // after a disconnect where the target or party may have changed.
     command={token:t,seq:command.seq,hunt:huntOrder};
     huntOrder=null;
     retry={command:durable(command),until:Date.now()+replayWindow};
   }else{
     // A heal must still work if a simultaneous monster selection expires.
     const deferAim=command.skill?.type==='cast'&&!offensiveCast(command.skill);
     if(deferAim)command.target=undefined;
     guardCombat(command);
     retry={command:durable(command),until:Date.now()+replayWindow};
     attack=false;pendingSkill=socialOrder=stallOrder=tradeOrder=order=null;
     allocation=undefined;pending=undefined;travel=undefined;
     if(!deferAim)aim=undefined;
   }
   const query=failures||refresh?'?frame=0&bag=-1&market=-1&social=-1'+exchangeQuery():
     '?frame='+stream.ack+'&bag='+revision+'&market='+(market?.revision??-1)+
     exchangeQuery()+'&social='+(socialData?.rev??-1);
   // Avoid the initial baseline, replays and foreground refreshes.
   const sample=snapshot&&!failures&&!refresh?ping?.begin():null;
   walks?.watch(command);
   const sentAt=renderTime();
   lastSend=sentAt;urgent=false;
   if(command.attack&&!command.skill)lastNormal=sentAt;
   inFlightAim=command.target;
   // Only ask for exact area targets on a regular sync while aiming. Tie
   // the reply to this finger press, even if the same slot is tapped twice.
   const preview=skillPress?.over&&(skillPress.area&&isWildMap(snapshot?.world.map)||
     skillPress.team&&wantsSupportRange(snapshot,skillPress.key))?skillPress:null;
   if(command.skill?.type==='cast')skillHistory.sent(command.skill,command.seq);
   const packet=await sync(query+'&dropDelta=1&motionDelta=1&herdDelta=1'+
     (preview?'&previewSlot='+preview.slot:''),command,sample);
   if(run!==epoch)return;
   if(command.skill?.type==='cast')skillHistory.finish(packet.castResult);
   walks?.ack(command.seq);
   const s=stream.read(packet);
   const received=renderTime(),elapsed=received-sentAt;
   if(sample&&!away&&!document.hidden)ping.finish(sample,command,elapsed,received);
   retry=null;
   if(failures){
     clearConnection();reset();
     updateText('status','เชื่อมต่อแล้ว · ตรวจรายการล่าสุด');
     recoveredUntil=Date.now()+4000;
   }
   if(snapshot&&snapshot.world.map!==s.world.map){walks?.reset();reset();resetEffects();monitor.pause();aim=undefined}
   else checkLock(s);
   inFlightAim=undefined;
   if(go&&command.destination===go&&s.walking!==go.id)cancelWalk();
   confirmHealing(s,command.skill);
   snapshot=s;
   // A prior inventory reply can arrive after the tap for the next order.
   // Only cancel an unconfirmed cue once its own order has been sent.
   const gearReply=s.bag||command.inventory?.type==='equip';
   if(!packet.base||(gearReply&&order?.type!=='equip'&&!hasSapphireSet(s.bag?.equipped??bag?.equipped)))crystal.stop();
   const action=receiveEffects(s);
   refreshScene(s,packet,elapsed,action);
   const changed=packet.set??s,me=localPlayer(s);
   // A same-tier swap can change only the actor metadata. The bag is a
   // one-shot payload and may not be present on the next frame.
   if(combatLabelsDirty||changed.skills||changed.progress||changed.world||me?.weapon!==displayedWeapon)
     renderSkills(s,me?.weapon);
   else refreshRange(s);
   if(s.bag||changed.drops)inventory(s);
   const settled=savingStats&&(command.spend||(!allocation&&!retry));
   if(settled)finishStats(s.progress);
   if(changed.progress||s.bag||settled||'notice' in changed)progress(s);
   area(s);syncAttackRing(s,!packet.base,elapsed);renderSocial(s);
   if(skillPress?.area||skillPress?.team)syncAreaGuide(s,preview===skillPress);
   if(changed.lineage||s.social||s.lineage?.incoming||s.lineage?.outgoing)renderLineage(s);
   renderTrade(s);renderStalls(s);renderExchange(s);syncDuplicates(s);
   if(changed.team)renderTeam(s.team);
   if(savingName)finishName(s);
   if('companion' in changed||changed.team||s.bag||s.market||'trade' in changed)renderCompanion(s);
   if(s.bag||changed.team||changed.world||'monster' in changed||'hatch' in changed)renderPets(s);
   if(Date.now()>=recoveredUntil)updateText('status',solo?solo.label:'● ออนไลน์ (ทดสอบ)');
   updateText('count',solo?solo.label:'ผู้เล่น '+(s.roster??s.players).length);
   if(go?.mark&&(s.hunt?.serial!==go.mark||s.hunt?.status!=='active'))cancelWalk();
   meeting?.update(s);huntUI?.update(s);
   updateText('who',me?.name||'');
   // Include the final hunt controls and map population in the first measurement.
   syncMendMarker(s);
 }catch(e){
   if(run!==epoch)return;
   if(e.message==='401'){
     exit(false);updateText('error','เซสชันสิ้นสุดแล้ว กรุณาเข้าสู่ระบบใหม่และตรวจรายการล่าสุด');return
   }
   if(e.message==='400'||e.message==='413')retry=null;
   disconnected();
 }
 if(polling===run)polling=null;
 if(run===epoch&&!away&&!document.hidden)schedulePoll(run,renderTime()+retryDelay());
}
function exit(send=true){
 if(duplicateSession)closeDuplicates();
 crystal.close();
 monitor.clear();
 skillHistory.clear();
 ping?.reset();
 endWalk();
 savingName=null;namesKey='';mapPetName='';editName(null);
 clearFilters();setPetSort('');speciesKey='';petPress.clear();
 $('petNames').open=false;nameTarget.replaceChildren();
 huntOrder=null;huntUI?.off();meeting?.close();
 if(solo){++epoch;token=null;clearTimeout(loopTimer);suspend();solo.close();location.replace('../');return}
 petListKey='';petTab('companions');clearComparison();renderCompanion(null);
 for(const id of ['eggItems','petItems'])$(id).replaceChildren();
 $('eggTime').hidden=true;$('petInfo').hidden=false;
 $('eggArt').setAttribute('href','#shell');$('nursery').textContent='ห้องฟักไข่';
 portals?.show(false);
 desktop?.closeAll();lastEffect=0;fxMap=null;aim=undefined;camX=camY=0;clearConnection();suspend();heroes.clear();creatures.clear();buddies.clear();actors=[];animated=false;polling=null;const t=token;token=null;++epoch;clearTimeout(loopTimer);stream.reset();snapshot=null;travel=undefined;allocation=undefined;
 draft={};savingStats=null;statMessage='';firstStatPrompt(null);
 if(desktop)statusTab(false);
 $('petTools').hidden=true;$('claim').hidden=true;
 for(const id of ['petInfo','hunt','hatch'])$(id).textContent='';
 pendingSkill=null;chosen=null;skillSignature='';
 $('spellbook').open=false;renderLineage(null);showFirstLesson(null);
 for(const id of ['library','hotbar','dest'])$(id).replaceChildren();
 $('skillTitle').textContent='คลังสกิล';$('skillHelp').textContent='';
 stopPicking();$('buffReadout').hidden=true;$('ailmentReadout').hidden=true;$('supportDrill').hidden=true;
 renderRewards(null);
 socialData=socialOrder=recipient=null;socialKey=lastChat='';unread=0;socialNames=partyNames([]);
 inviteUntil=0;$('partyRally').hidden=true;$('partyRally').onclick=null;partyKey='';partyRisk=0;partyChannel=null;chatDrafts.clear();clearTimeout(chatPause);chatPause=null;
 if(desktop){
   $('chatBadge').hidden=$('partyHud').hidden=$('inviteAlert').hidden=true;
   $('partyHud').replaceChildren();$('partyMembers').replaceChildren();
   socialTab('messages');
 }
 $('socialPanel').open=false;$('socialPanel').hidden=true;$('chatText').value='';
 for(const id of ['chatLog','friendsList','localList','partyTools','socialRequests','audience','socialNote'])$(id).replaceChildren();
 exchangeData=null;exKey='';exPage=0;$('exchange').open=$('exOwn').open=false;
 if(desktop){townSelection=undefined;townPage('shopPanel',false)}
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
 if(desktop)return desktop.toggle('bagPanel');
 reset();
 $('bagPanel').open=!$('bagPanel').open;
 if($('bagPanel').open)$('bagPanel').scrollIntoView?.({block:'nearest'});
}
$('weapon').onclick=toggleGear;
const joystick=$('stick'),strike=$('attack');
let stickLock='',stickBearing='';
// Display the current control input only. The server still needs a fresh
// movement command after release from root/stun. Never queue a step here.
function showStickBearing(x,y,force=false){
 let bearing='';
 if(stickLock&&(x||y)){
   // Keyboard and touch input can add up. Match the server's per-axis clamp.
   bearing=String(bearingIndex(Math.max(-1,Math.min(1,x)),Math.max(-1,Math.min(1,y))));
 }
 if(!force&&stickBearing===bearing)return;
 stickBearing=bearing;
 joystick.setAttribute('data-bearing',bearing);
 const reason=stickLock?' · '+conditions[stickLock][0]+' เดินไม่ได้':'';
 joystick.setAttribute('aria-label','จอยเดิน'+reason+(bearing?' · กดไปทาง'+compassWords[bearing]:''));
 $('stickBearing').style.transform=bearing?'rotate('+Number(bearing)*45+'deg) translateX(335%)':'';
}
function showStickLock(lock){
 if(stickLock===lock)return;
 stickLock=lock;
 joystick.setAttribute('data-immobile',lock);
 const {x,y}=movementAxes();
 showStickBearing(x,y,true);
}
let held=null,go=null,tapSerial=0,press=null,skillPress=null;
// A quick tap needs to survive the next paint even if the command has
// already left. The visual lifetime never extends the attack input.
let weaponGuide=null,reachPainted=false;
const holdingAttack=()=>held!==null||keys.has(' ');
function clearWeaponReach(){
 if(!weaponGuide)return;
 weaponGuide=null;invalidate();
}
function reachState(s,radius){
 if(s.world.map==='field'){
   if(!(s.monster?.hp>0))return 'neutral';
 }else{
   if(intendedTarget(s)!==s.target)return 'neutral';
   if(s.target!=null){
     if(!s.herd.some(row=>row[0]===s.target&&row[4]>0))return 'neutral';
     if(typeof s.targetInRange==='boolean')return s.targetInRange?'near':'far';
   }
 }
 const distance=targetDistance(s);
 if(distance>radius)return 'far';
 if(isWildMap(s.world.map)&&s.target==null&&!distance){
   // No distance is also sent when the nearest monster is outside the
   // visible herd. Only check for a candidate here, allowing for rounding
   // of both endpoints. The server's distance above decides close calls.
   const p=localPlayer(s);
   if(!p||!s.herd.some(row=>row[4]>0&&Math.hypot(row[2]-p.x,row[3]-p.y)<=radius+2))return 'neutral';
 }
 return 'near';
}
function syncWeaponReach(s){
 if(!weaponGuide)return;
 const radius=s?.progress.attackRange;
 if(away||document.hidden||travel||failures||strike.disabled||!Number.isSafeInteger(radius)||radius<=0||
    !(s.progress.hp>0)||!isCombatMap(s.world.map))return clearWeaponReach();
 const state=reachState(s,radius);
 if(weaponGuide.radius===radius&&weaponGuide.state===state)return;
 weaponGuide.radius=radius;weaponGuide.state=state;invalidate();
}
function endWeaponPress(cancelled){
 if(!weaponGuide||holdingAttack())return;
 if(cancelled||renderTime()>=weaponGuide.until)clearWeaponReach();
 else invalidate();
}
function cancelWalk(){
 if(go){walks?.stop();go=null;invalidate()}
}
function reset(){
 walks?.stop();
 urgent=false;lostUntil=0;
 const reason=away||document.hidden?'พักหน้าจอ':failures?'ขาดการเชื่อมต่อ':travel?'กำลังย้ายแผนที่':'เปลี่ยนหน้าต่างหรือหยุดควบคุม';
 dropCast(reason);
 keys.clear();pointer=null;held=null;press=null;endSkillPress(reason);attack=false;
 clearWeaponReach();
 stick={x:0,y:0};joystick.firstElementChild.style.transform='';
 joystick.setAttribute('data-down','false');
 if(stickLock)showStickBearing(0,0);
 strike.setAttribute('data-down','false');
 cancelWalk();
 poses.input(0,0,renderTime());
 if(poses.active())invalidate();
}
function move(e){
 const r=joystick.getBoundingClientRect(),radius=r.width*.31;
 const x=(e.clientX-r.left-r.width/2)/radius,y=(e.clientY-r.top-r.height/2)/radius;
 const length=Math.hypot(x,y),n=Math.max(1,length);
 stick=length<.12?{x:0,y:0}:{x:x/n,y:y/n};
 joystick.firstElementChild.style.transform='translate('+stick.x*radius+'px,'+stick.y*radius+'px)';
 steer();
}
function capture(el,e){
 e.preventDefault?.();
 try{el.setPointerCapture?.(e.pointerId)}catch{}
}
// Safari can start a page-pinch across two independently captured controls.
// Keep browser gestures off the arena, not the lobby or scrollable menus.
let arenaTouch=false;
const onArena=target=>!!target?.closest?.('#play .arena');
const arenaVisible=()=>!$('game').hidden&&!$('game').inert;
function rememberArenaTouch(e){
 arenaTouch=Array.from(e.touches||[]).some(t=>onArena(t.target));
}
function stopArenaPinch(e){
 rememberArenaTouch(e);
 if(arenaVisible()&&arenaTouch&&e.touches.length>1&&e.cancelable)e.preventDefault();
}
function stopArenaGesture(e){
 if(arenaVisible()&&(arenaTouch||onArena(e.target))&&e.cancelable)e.preventDefault();
}
for(const type of ['touchstart','touchmove'])document.addEventListener(type,stopArenaPinch,{capture:true,passive:false});
for(const type of ['touchend','touchcancel'])document.addEventListener(type,rememberArenaTouch,{capture:true,passive:true});
for(const type of ['gesturestart','gesturechange','gestureend'])document.addEventListener(type,stopArenaGesture,{capture:true,passive:false});
joystick.onpointerdown=e=>{
 if(pointer!==null||!token||failures||e.button>0)return;
 cancelWalk();pointer=e.pointerId;capture(joystick,e);
 joystick.setAttribute('data-down','true');move(e);
};
joystick.onpointermove=e=>{if(e.pointerId===pointer)move(e)};
joystick.onpointerup=joystick.onpointercancel=joystick.onlostpointercapture=e=>{
 if(e.pointerId!==pointer)return;
 pointer=null;stick={x:0,y:0};joystick.firstElementChild.style.transform='';
 joystick.setAttribute('data-down','false');
 steer();
};
function pressAttack(){
 if(strike.disabled||!token||failures||away||document.hidden||travel)return;
 weaponGuide={until:renderTime()+450};
 syncWeaponReach(snapshot);
 attack=true;lostUntil=0;wakeCombat();
}
strike.onpointerdown=e=>{
 if(strike.disabled||held!==null||!token||failures||away||document.hidden||travel||e.button>0)return;
 capture(strike,e);held=e.pointerId;strike.setAttribute('data-down','true');pressAttack();
};
strike.onpointerup=strike.onpointercancel=strike.onlostpointercapture=e=>{
 if(held!==e.pointerId)return;
 if(e.type!=='pointerup')attack=false;
 held=null;strike.setAttribute('data-down','false');
 endWeaponPress(e.type!=='pointerup');
};
// A canceled pointer sequence can still produce a zero-detail click when
// focus returns. Only keyboard and assistive activations need this fallback.
strike.onclick=e=>{if(!e?.detail&&!e?.pointerType&&!(e?.pointerId>0))pressAttack()};
let areaGuide=null,areaPainted=false;
function overlayControls(){
 return [$('hotbar').parentElement,$('stick'),$('vitals'),$('dock'),
   $('gold'),$('pingKey'),$('perfHud'),$('area')?.parentElement,$('socialKey'),$('meetKey'),$('inviteAlert'),
   $('bossPanel'),$('tracking'),$('huntDock'),$('travel').parentElement,$('socialHud'),$('partyHud'),$('supportReady'),
   $('attack'),$('controlAlert'),$('notice'),$('buffReadout'),$('ailmentReadout')];
}
// Share a single measurement across party timers, the gold cross and held
// skills. ResizeObserver runs after layout, including when a panel opens
// or hides. No forced reflow per frame, cooldown tick or alarm transition.
function measureMarkers(){
 if(!markerObserver&&!mendMarkerId&&!heroes.conditions.hasMarkers())return;
 markerLayout=areaLayout(c,overlayControls());
 if(skillPress?.area||skillPress?.team)measureAreaLayout();
 if(mendMarkerId||heroes.conditions.hasMarkers())invalidate();
}
function syncMendMarker(s){
 const id=nextMend&&s?.players.some(p=>p.id===nextMend.id)?nextMend.id:undefined;
 const changed=id!==mendMarkerId;
 mendMarkerId=id;
 if(changed)invalidate();
 const team=s?.world?.map!=='town'&&s?.partyVitals?.length>1;
 if(!s||away||failures||document.hidden||!(team||id||heroes.conditions.hasMarkers())){
   markerObserver?.disconnect();markerObserver=markerLayout=undefined;
   return;
 }
 if(!markerObserver&&window.ResizeObserver){
   markerObserver=new window.ResizeObserver(measureMarkers);
   for(const el of [c,...overlayControls()])if(el)markerObserver.observe(el);
   // A reconnect can enter a fight with counters visible before the first
   // observer callback. Seed their geometry once to avoid a one-frame jump.
   if(id||heroes.conditions.hasMarkers())measureMarkers();
 }
 if(!markerObserver&&(changed||!markerLayout&&heroes.conditions.hasMarkers()))measureMarkers();
}
function measureAreaLayout(){
 if(!skillPress?.area&&!skillPress?.team)return;
 // Keep artwork and side preferences local to the hold, even if the HUD
 // resizes. The renderer checks scale and compact mode on every draw.
 const previous=skillPress.layout;
 const next=markerObserver&&markerLayout?markerLayout:areaLayout(c,overlayControls());
 skillPress.layout=next&&{...next,sides:previous?.sides,tiles:previous?.tiles};
 if(areaGuide)invalidate();
}
window.addEventListener('resize',()=>{
 if(markerObserver)return; // canvas and controls are already observed
 if(mendMarkerId||heroes.conditions.hasMarkers())measureMarkers();
 else measureAreaLayout();
});
function partyGains(guide){
 return guide?.heals??guide?.mana??guide?.shields??guide?.buffs??guide?.cleanses;
}
function showCleansePreview(el,value){
 if(value?.statuses)el.setAttribute('data-cleanse',value.statuses.map(key=>ailmentLabels[key]).join(' '));
 else el.removeAttribute('data-cleanse');
}
function wantsSupportRange(s,key){
 // Watch low allies on both sides of the rim so crossing it needs no extra poll.
 return key==='cleanse'||isHPHeal(key)&&s.partyVitals?.some(v=>
   v.id!==s.self&&v.map===s.world.map&&needsHealGuide(v,key));
}
function showSupportGap(row,id,guide){
 const cue=guide?.outside?.find(v=>v.id===id);
 const heal=cue?.percent!=null;
 const key=heal?'data-heal-gap':'data-cleanse-gap',other=heal?'data-cleanse-gap':'data-heal-gap';
 if(row.getAttribute?.(other)!=null)row.removeAttribute(other);
 const text=cue?partyArrow(cue.code)+(heal?' '+cue.percent+'% ·':'')+' อีก '+cue.gap+(heal?'':' หน่วย'):null;
 if((row.getAttribute?.(key)??null)===text)return;
 if(text)row.setAttribute(key,text);
 else row.removeAttribute(key);
}
function showBuffPreview(el,key,buff){
 if(buff?.active===undefined){
   el.removeAttribute('data-buff-preview');
   el.removeAttribute('data-buff-state');
   return;
 }
 el.setAttribute('data-buff-preview','+'+buff.amount+(buff.active?' เหลือ ':' · ')+buff.seconds+' วิ');
 el.setAttribute('data-buff-state',buff.active?'active':key);
}
function showPartyPreview(row,id,guide){
 const wasBloom=row.getAttribute('data-recipient')==='bloom';
 if(guide?.team&&guide.ids.includes(id))row.setAttribute('data-recipient',guide.key);
 else row.removeAttribute('data-recipient');
 const value=partyGains(guide)?.find(h=>h.id===id),bar=row.children[1];
 if(value?.hp)bar.setAttribute('data-heal',(guide.key==='renew'?'รวม +':'+')+value.hp);
 else bar.removeAttribute('data-heal');
 if(guide?.key==='bloom'&&value?.maxHP){
   row.style.setProperty('--bloom-end',100*(value.current+value.hp)/value.maxHP+'%');
 }else if(wasBloom)row.style.removeProperty('--bloom-end');
 if(value?.warning){
   bar.setAttribute('data-bloom-warning',value.warning);
   bar.setAttribute('role','img');
   bar.setAttribute('aria-label','HP '+value.current+'/'+value.maxHP+' ฟื้น '+value.hp+' หลังฮีลยังวิกฤต '+value.warning);
 }else if(bar.getAttribute('data-bloom-warning')!=null){
   bar.removeAttribute('data-bloom-warning');
   bar.removeAttribute('role');
   bar.removeAttribute('aria-label');
 }
 if(value?.mp)bar.setAttribute('data-mana-gain',(guide.key==='spring'?'รวม +':'+')+value.mp+' MP');
 else bar.removeAttribute('data-mana-gain');
 if(value?.shield)bar.setAttribute('data-shield-gain','+'+value.shield+' โล่');
 else bar.removeAttribute('data-shield-gain');
 if(value?.remaining)row.setAttribute('data-shield-active','true');
 else row.removeAttribute('data-shield-active');
 showBuffPreview(bar,guide?.key,value);
 showCleansePreview(row,value);
 showSupportGap(row,id,guide);
}
function sameStatuses(a,b){
 return a===b||!!(a&&b&&a.length===b.length&&a.every((key,i)=>key===b[i]));
}
function sameGains(a,b){
 return a===b||!!(a&&b&&a.length===b.length&&a.every((h,i)=>h.id===b[i].id&&
   h.hp===b[i].hp&&h.warning===b[i].warning&&h.current===b[i].current&&h.maxHP===b[i].maxHP&&
   h.mp===b[i].mp&&h.shield===b[i].shield&&h.remaining===b[i].remaining&&
   h.amount===b[i].amount&&h.seconds===b[i].seconds&&h.active===b[i].active&&
   sameStatuses(h.statuses,b[i].statuses)));
}
function setAreaGuide(next){
 const old=areaGuide;
 if(old===next)return;
 const sameTargets=old&&next&&old.slot===next.slot&&old.key===next.key&&old.gap===next.gap&&
    old.radius===next.radius&&old.team===next.team&&old.reason===next.reason&&
    old.ids.length===next.ids.length&&old.ids.every((id,i)=>id===next.ids[i])&&
    sameGains(partyGains(old),partyGains(next));
 if(sameTargets&&old.outside===next.outside)return;
 if(sameTargets&&old.outside&&old.outside.length===next.outside?.length&&
    old.outside.every((v,i)=>v.id===next.outside[i].id)){
   // A moving ally changes the arrow and number, not the roster geometry.
   if(old.outside.every((v,i)=>v.code===next.outside[i].code&&v.gap===next.outside[i].gap&&
     v.percent===next.outside[i].percent&&v.name===next.outside[i].name))return;
   for(const row of $('partyHud').children){
     const id=row.getAttribute?.('data-member');
     if(id)showSupportGap(row,id,next);
   }
   areaGuide=next;invalidate();return;
 }
 // Rows can also be rebuilt by drawParty during a hold. Never clear a
 // danger warning, or alter the order of the people under the finger.
 if(old?.team||next?.team)for(const row of $('partyHud').children){
   const id=row.getAttribute?.('data-member');
   if(id)showPartyPreview(row,id,next);
 }
 // The caster has no party row. Keep their own gain visible on small maps.
 if(old?.shields||next?.shields){
   const own=next?.shields?.find(v=>v.id===snapshot.self)?.shield;
   if(own)$('level').setAttribute('data-own-shield','+'+own+' โล่');
   else $('level').removeAttribute('data-own-shield');
 }
 if(old?.buffs||next?.buffs)showBuffPreview($('level'),next?.key,next?.buffs?.find(v=>v.id===snapshot.self));
 if(old?.bloomSummary!==next?.bloomSummary)readiness.previewBloom(next?.bloomSummary);
 if(old?.outside&&isHPHeal(old.key)||next?.outside&&isHPHeal(next.key)){
   if(next?.outside&&isHPHeal(next.key))$('partyHud').setAttribute('data-healing','');
   else $('partyHud').removeAttribute('data-healing');
   if(next)measureAreaLayout();
 }else if(next?.key==='bloom'&&(!old||!!old.bloomSummary!==!!next.bloomSummary||old.ids.length!==next.ids.length||
    !old.ids.every((id,i)=>id===next.ids[i]))){
   // The compact party list can resize as the first or last ally enters range.
   measureAreaLayout();
 }
 if(old?.key==='cleanse'||next?.key==='cleanse'){
   showCleansePreview($('ailmentReadout'),next?.cleanses?.find(v=>v.id===snapshot.self));
   if(next?.key==='cleanse'){
     $('partyHud').setAttribute('data-cleansing','');
     // Measure after compacting the roster, and when the set changes
     // even if the number of affected allies stayed the same.
     measureAreaLayout();
   }else $('partyHud').removeAttribute('data-cleansing');
 }
 areaGuide=next;invalidate();
}
function endSkillPress(reason='หยุดการกด'){
 if(reason&&skillPress?.entry)skillHistory.update(skillPress.entry,'cancelled',reason);
 skillPress=null;setAreaGuide(null);
}
function syncAreaGuide(s,confirmed=false){
 const press=skillPress;
 if(!press?.area&&!press?.team)return setAreaGuide(null);
 const {slot,key,button,team}=press;
 const card=s.skills.known.find(k=>k.key===key);
 const radius=team?card?.range:card?.radius;
 if(!token||away||failures||travel||document.hidden||button.disabled||s.skills.bar[slot]!==key||
    !(s.progress.hp>0)||castBlockKey(s)||card?.wait||!Number.isSafeInteger(radius)||radius<=0||
    mpShortfall(s,card)||missingWeapon(card,localPlayer(s)?.weapon))
   return endSkillPress(castProblem(s,card)||'ช่องสกิลหรือระยะสกิลเปลี่ยน');
 // Never carry a press into another party or a different training kit.
 // Distance and recipient status, however, update throughout the hold.
 if(team){
   const party=socialData?.party;
   if(!party||party.id!==press.group||party.members.map(m=>m.id).join('/')!==press.roster||
      !!s.skills.practice!==press.practice||!teamPreviewCard(card))return endSkillPress('ปาร์ตี้หรือชุดสกิลเปลี่ยน');
   if(!press.over)return setAreaGuide(null);
   // A new or expired buff can change the height of the roster and status
   // readout. Track presence, not every second of a countdown.
   const statusRows=s.partyVitals?.reduce((mask,v)=>
     (mask<<3)|(v?.shield?1:0)|(v?.rally?2:0)|(v?.ward?4:0),0)??0;
   if(press.statusRows!==undefined&&press.statusRows!==statusRows)measureAreaLayout();
   press.statusRows=statusRows;
   const targets=supportTargets(s,party,card,confirmed);
   for(const cue of targets.outside??[]){
     cue.name=party.members.find(m=>m.id===cue.id)?.name||'เพื่อน';
   }
   if(card.target==='ally'&&!targets.heals&&!targets.mana&&!targets.outside)return setAreaGuide(null);
   return setAreaGuide({slot,key,team,radius,...targets});
 }
 if(!press.over||isWildMap(s.world.map)&&intendedTarget(s)!==s.target)return setAreaGuide(null);
 const ids=areaTargets(s,slot,card.radius,confirmed);
 const gap=rangeHint(targetDistance(s),card);
 setAreaGuide(ids.length?{slot,key,radius:card.radius,ids,gap}:null);
}
function insideSkill(b,e){
 const r=b.getBoundingClientRect();
 return e.clientX>=r.left&&e.clientX<=r.right&&e.clientY>=r.top&&e.clientY<=r.bottom;
}
function teamPreviewCard(card){
 return card?.target==='party'||card?.target==='ally'&&(card.key==='mend'||card.key==='flow');
}
function skillButton(b,i){
 b.onpointerdown=e=>{
   if(e.button>0||!snapshot||!token||failures||away||travel||document.hidden)return;
   const key=snapshot.skills.bar[i],card=snapshot.skills.known.find(k=>k.key===key);
   const entry=skillHistory.begin(card,i);
   if(b.disabled||skillPress)return skillHistory.update(entry,'blocked',
     castProblem(snapshot,card)||(skillPress?'กำลังกดอีกสกิล':'ปุ่มยังไม่พร้อม'));
   const offensive=attackSkill(card),party=socialData?.party;
   const team=!solo&&teamPreviewCard(card)&&snapshot.world.map!=='town'&&party?.members.length>1;
   capture(b,e);skillPress={id:e.pointerId,button:b,slot:i,key,entry,offensive,over:true,
     area:offensive&&card.radius>0&&snapshot.world.map!=='town',team};
   if(team){
     skillPress.group=party.id;
     skillPress.roster=party.members.map(m=>m.id).join('/');
     skillPress.practice=!!snapshot.skills.practice;
   }
   if(skillPress.area||team){
     if(key!=='cleanse'&&key!=='bloom')measureAreaLayout();
     syncAreaGuide(snapshot);
   }
 };
 b.onpointermove=e=>{
   if(!(skillPress?.area||skillPress?.team)||skillPress.id!==e.pointerId||skillPress.button!==b)return;
   const over=insideSkill(b,e);
   if(over===skillPress.over)return;
   skillPress.over=over;syncAreaGuide(snapshot);
 };
 b.onpointerup=e=>{
   if(skillPress?.id!==e.pointerId||skillPress.button!==b)return;
   // Hit-test against the button under the finger before removing the
   // preview. Clearing it can reflow the party HUD and the controls.
   const cast=!b.disabled&&skillPress.key===snapshot?.skills.bar[i]&&insideSkill(b,e);
   const entry=skillPress.entry;
   endSkillPress(cast?null:b.disabled?'ปุ่มยังไม่พร้อม':skillPress.key!==snapshot?.skills.bar[i]?'ช่องสกิลเปลี่ยน':'ปล่อยนอกปุ่ม');
   if(cast)useSlot(i,entry);
 };
 b.onpointercancel=b.onlostpointercapture=e=>{if(skillPress?.id===e.pointerId&&skillPress.button===b)endSkillPress('การสัมผัสถูกยกเลิก')};
 b.onclick=e=>{if(!e?.detail&&!e?.pointerType&&!(e?.pointerId>0)&&!b.disabled)useSlot(i)};
}
for(const el of [strike,joystick,$('hotbar'),c])el.oncontextmenu=e=>e.preventDefault();
window.addEventListener('keydown',e=>{
 if(!token||failures||['INPUT','SELECT','TEXTAREA'].includes(e.target?.tagName))return;
 const k=e.key.toLowerCase();
 if(/^[1-8]$/.test(k)&&!e.repeat)useSlot(Number(k)-1);
 if(['w','a','s','d','arrowup','arrowdown','arrowleft','arrowright',' ','e'].includes(k)){
   e.preventDefault();
   // Reset clears held keys on arrival. Wait for a new press in the new map.
   if(e.repeat&&!keys.has(k))return;
   if(k===' '){
     if(e.repeat||keys.has(k)||strike.disabled||away||document.hidden||travel)return;
     pressAttack();
   }
   keys.add(k);
   if(k==='e'){if(!e.repeat)toggleGear()}
   else if(k!==' '){cancelWalk();steer()}
 }
});
window.addEventListener('keyup',e=>{
 const k=e.key.toLowerCase();
 if(!keys.delete(k))return;
 if(k===' ')endWeaponPress(false);
 steer();
});
window.addEventListener('blur',reset);
window.addEventListener('orientationchange',reset);
$('menuJump').onclick=()=>{reset();$('menus').scrollIntoView?.({block:'start'})};
$('backPlay').onclick=()=>$('play').scrollIntoView?.({block:'start'});
function paintEllipse(ctx,x,y,rx,ry,color){
 ctx.fillStyle=color;ctx.beginPath();ctx.ellipse(x,y,rx,ry,0,0,Math.PI*2);ctx.fill();
}
function ellipse(x,y,rx,ry,color){paintEllipse(g,x,y,rx,ry,color)}
function line(x,y,xx,yy,w,color){g.strokeStyle=color;g.lineWidth=w;g.lineCap='round';g.beginPath();g.moveTo(x,y);g.lineTo(xx,yy);g.stroke();}
function paintLabel(ctx,label,x,y,color,font,hit){
 ctx.font=font;ctx.textAlign='center';ctx.strokeStyle=hit?'#182738':'#193438';ctx.lineWidth=hit?4:3;
 ctx.strokeText(label,x,y);ctx.fillStyle=color;ctx.fillText(label,x,y);
}
// Names and floating damage text repeat across most combat frames. Render
// once per label, font and color, preserving Thai vowel marks and pixel alignment.
// At most 48 small transparent tiles, with no per-frame text measurement.
const nameTiles=new Map();
function text(label,x,y,color='#fff',hit=0){
 const font=hit===23?'bold 23px system-ui':hit?'bold 18px system-ui':'13px system-ui';
 const baseline=hit?32:21;
 if(isWildMap(snapshot?.world?.map)&&g.measureText){
   const key=hit+'/'+color+'/'+label;
   let tile=nameTiles.get(key);
   if(!tile){
     if(nameTiles.size>=48){
       const oldest=nameTiles.keys().next().value;
       tile=nameTiles.get(oldest);nameTiles.delete(oldest);
     }else tile=document.createElement('canvas');
     const ctx=tile.getContext('2d');
     ctx.font=font;ctx.textAlign='center';
     const m=ctx.measureText(label);
     const half=Math.ceil(Math.max(m.width/2,m.actualBoundingBoxLeft||0,m.actualBoundingBoxRight||0)+4);
     tile.width=half*2;tile.height=hit?46:32;
     paintLabel(ctx,label,half,baseline,color,font,hit);
     nameTiles.set(key,tile);
   }
   g.drawImage(tile,Math.round(x)-tile.width/2,Math.round(y)-baseline);
   return tile.width/2;
 }
 paintLabel(g,label,x,y,color,font,hit);
 return (g.measureText?.(label)?.width??label.length*9)/2+2;
}
// Only checked for a pending local activation, never for idle sparkles.
function waitForLocalPulse(x,y){
 if(crystal.warming())return true;
 if(!desktop||!desktop.isOpen('bagPanel')&&!desktop.isOpen('outfit'))return false;
 const r=c.getBoundingClientRect();
 const sx=r.left+(x-camX)*r.width/c.width,sy=r.top+(y-camY)*r.height/c.height;
 return desktop.covers('bagPanel',sx,sy)||desktop.covers('outfit',sx,sy);
}
function player(p,now,preview,markerObstacles){
 let {x,y}=p;
 if(snapshot.world.map==='town')y+=15;
 const mount=p.pet==='ม้า';
 let seat;
 heroes.support.paint(g,p,x,y,renderEffects,'ground');
 if(areaGuide?.team&&areaGuide.ids.includes(p.id)){
   paintPartyMarker(g,areaGuide,p);
   if(markerObstacles){
     const side=['rally','ward','cleanse'].includes(areaGuide.key);
     const cy=y+(side?14:31);
     markerObstacles.push({x:x+(side?35:0),half:14,top:cy-14,bottom:cy+14});
   }
 }
 if(mount){
   seat=buddies.draw(g,p,now,renderEffects);
   x=seat.x;y=seat.y;
 }else ellipse(x,y+14,16,5,'#153c3540');
 if(snapshot.hunt?.guard&&p.id===snapshot.self){
   const foot=y+(mount?30:15);
   ellipse(x,foot,25,9,'#86e9ffc9');
   ellipse(x,foot,22,7,'#28617ac4');
 }
 // Use the interpolated pose (including the saddle offset), behind the
 // hero, healing guides and status labels. Offscreen gear never wakes idle.
 if(x>=camX-36&&x<=camX+c.width+36&&y>=camY-20&&y<=camY+c.height+36){
   if(heroes.sparkles(g,p,x,y,now,effectsMode,stillSapphire(),waitForLocalPulse))glinting=true;
 }
 heroes.draw(g,p,x,y,now,renderEffects,creatures.guardFor(p,renderEffects));
 heroes.support.paint(g,p,x,y,renderEffects,'aura');
 heroes.conditions.body(g,p,x,y,renderEffects);
 if(p.pet&&!mount)seat=buddies.draw(g,p,now,renderEffects);
 if(seat&&p.id===snapshot.self&&mapPetName){
   const tx=Math.max(camX+62,Math.min(camX+c.width-62,seat.px));
   const ty=seat.py+22>camY+c.height?seat.py-(mount?94:46):seat.py+17;
   g.font='600 12px system-ui';g.textAlign='center';g.lineWidth=3;g.strokeStyle='#113032';g.fillStyle='#ffebaf';
   g.strokeText(mapPetName,tx,ty,120);g.fillText(mapPetName,tx,ty,120);
   if(markerObstacles)markerObstacles.push({x:tx,half:62,top:ty-16,bottom:ty+6});
 }
 // Record the drawn name position, including the saddle offset.
 if(preview?.avoid)preview.avoid.push(preview.gains?{id:p.id,x,y}:p);
 const party=socialData?.party;
 const teammate=party?.members.some(member=>member.id===p.id);
 const leader=party?.leader===p.id;
 const label=(leader?'★ ':'')+'Lv.'+p.level+' '+p.name;
 const half=text(label,x,y-45,leader?'#ffdf91':p.id===snapshot.self?'#c5ffff':teammate?'#9affc4':'#fff');
 // Include the leader and level prefixes, stacked Thai marks and the outline.
 if(markerObstacles){
   markerObstacles.push({x,half,top:y-61,bottom:y-39});
 }
}
// Use the owner's drawn position in world space. This layer sits under
// actors, drops and boss warnings, and never participates in hit testing.
function drawWeaponReach(me,now){
 if(!weaponGuide)return;
 const {radius:r,state,until}=weaponGuide;
 const held=holdingAttack();
 if(!held&&now>=until){weaponGuide=null;return}
 const {x,y}=me,far=state==='far',near=state==='near';
 const color=far?'#ffca68':near?'#64fff1':'#daeeff';
 const edge=far?'#573012cc':'#0b3b50c4';
 g.save();
 if(!held)g.globalAlpha*=Math.min(1,(until-now)/150);
 g.beginPath();g.ellipse(x,y,r,r,0,0,Math.PI*2);
 g.fillStyle=color+'13';g.fill();
 if(far){
   const step=Math.PI*r/(2*Math.max(6,Math.round(r/14)));
   g.setLineDash?.([step*.62,step*.38]);g.lineDashOffset=step*.31;
 }
 g.lineCap='round';g.lineWidth=6;g.strokeStyle=edge;g.stroke();
 g.lineWidth=2.8;g.strokeStyle=color;g.stroke();
 if(far)g.setLineDash?.([]);
 g.beginPath();
 for(let i=0;i<4;i++){
   const cx=x+(i===0?r:i===2?-r:0),cy=y+(i===1?r:i===3?-r:0);
   g.moveTo(cx,cy-5);g.lineTo(cx+5,cy);g.lineTo(cx,cy+5);g.lineTo(cx-5,cy);g.closePath();
 }
 g.strokeStyle=edge;g.lineWidth=3;g.stroke();g.fillStyle=color;g.fill();
 g.restore();reachPainted=true;
}
function areaPoint(id){
 if(id===0)return snapshot.monster;
 const point=creatures.point(id);
 if(point)return point;
 const row=snapshot.herd?.find(m=>m[0]===id);
 return row&&{kind:row[1],x:row[2],y:row[3]};
}
function draw(now){if(!snapshot)return;
glinting=false;
const owner=snapshot.players.find(p=>p.id===snapshot.self);
if(!owner)return;
poses.frame(now);
const me=poses.actor(owner);
g.save();
camX=Math.round(Math.max(0,Math.min(snapshot.world.width-c.width,me.x-c.width/2)));
camY=Math.round(Math.max(0,Math.min(snapshot.world.height-c.height,me.y-c.height/2)));
g.translate(-camX,-camY);
reachPainted=false;
if(snapshot.world.map==='town'){
 const {width,height}=snapshot.world;
 const x=Math.max(0,Math.min(width-c.width,me.x-c.width/2));
 const y=Math.max(0,Math.min(height-c.height,me.y-c.height/2));

 g.fillStyle='#23473b';g.fillRect(0,0,width,height);
 if(town.naturalWidth)g.drawImage(town,0,0,width,height);
 else text(town.complete?'โหลดภาพเมืองไม่ได้':'กำลังโหลดเมือง',x+c.width/2,y+100);
 portals?.frame(camX,camY,go,me,renderEffects==='off'||renderEffects==='light');
 if(meeting){
   const pin=meeting.point;
   ellipse(pin.x,pin.y+30,21,10,'#21463dcc');
   ellipse(pin.x,pin.y+30,17,7,'#ffe096');
   ellipse(pin.x,pin.y+30,11,4,'#31635b');
   text('จุดนัดพบ',pin.x,pin.y+56,'#fff2ca');
 }
}else{
 if(!field){
   field=document.createElement('canvas');
   field.zone=snapshot.world.map;
   // The coast is one continuous shoreline. The other fields repeat a screen-sized tile.
   const coast=field.zone==='cove';
   field.width=coast?snapshot.world.width:c.width;
   field.height=coast?snapshot.world.height:c.height;
   (coast?paintCove:field.zone==='meadow'?paintMeadow:paintField)(field.getContext('2d'));
 }
 for(let y=Math.floor(camY/field.height)*field.height;y<camY+c.height;y+=field.height)
   for(let x=Math.floor(camX/field.width)*field.width;x<camX+c.width;x+=field.width)g.drawImage(field,x,y);
 drawWeaponReach(me,now);
}
if(go&&go.map===snapshot.world.map){
 const {x,y}=go.mark&&snapshot.hunt?snapshot.hunt:go,foot=y+(go.map==='town'?30:12);
 ellipse(x,foot,14,7,'#0a283e99');
 ellipse(x,foot,11,5,'#a5ffdb');
 ellipse(x,foot,7,3,'#216358');
}
heroes.frame(now,mendMarkerId);creatures.frame(now);buddies.frame(now);
const areaBadge=areaGuide&&(areaGuide.team?
 paintPartyGuide(g,areaGuide,me,camX,camY,c.width,c.height):
 paintAreaGuide(g,areaGuide,areaPoint,camX,camY,c.width,c.height));
areaPainted=!!areaBadge;
const markers=mendMarkerId||heroes.conditions.hasMarkers();
const obstacles=areaBadge?.obstacles??(markers?[]:undefined);
heroes.spells.draw(g,now,me,renderEffects,'ground');
creatures.boss.ground(g,now,renderEffects,effectsMode);
if(snapshot.bossWarning||snapshot.bossStagger)bossStatus(snapshot,now);
heroes.support.frame(floating,now,snapshot.self,renderEffects);
// Depth, labels, mounts and the camera use the same visual coordinates.
// Keep the authoritative actor array and monster references untouched.
for(const actor of creatures.compose(actors,poses.active()?poses.actor:null)){
 if(actor.fall){
   const {id,kind,x,y}=actor.fall;
   creatures.draw(g,id,kind,x,y,now,renderEffects);
 }else if(actor.spec||actor===snapshot.monster)drawCreature(actor,now,obstacles);
 else player(actor,now,areaBadge,markers?obstacles:undefined);
}
drawDrops(snapshot.drops);
if(areaBadge&&!areaBadge.gains){
 const badge=paintAreaBadge(g,areaBadge,skillPress?.layout);
 if(badge&&obstacles)obstacles.push(badge);
}
heroes.arrows(g,now,snapshot.herd,snapshot.monster,creatures.point);
heroes.spells.draw(g,now,me,renderEffects,'impact');
heroes.conditions.counters(g,camX,camY,c.width,c.height,markerLayout,obstacles);
drawEffects(now,me,areaBadge?.obstacles);
if(areaBadge?.gains)paintAreaBadge(g,areaBadge,skillPress?.layout,heroes.conditions.avoid);
heroes.conditions.paintHearts(g);
g.restore();
}
const creatureColors=['#bdf689','#f8d6ff','#ff987b','#ffd282','#d4f5ac','#ffd282'];
const creatureBars=[68,68,62,99,55,69];
function drawCreature(m,now,obstacles){
 const {x,y,hp}=m,id=m.id??0,kind=m.kind??(m.boss?5:4);
 const chosen=!!id&&snapshot.target===id,stag=kind===3;
 const marked=!!id&&snapshot.hunt?.status==='active'&&snapshot.hunt.id===id;
 if(marked){
   const base=y+(stag?17:11),r=stag?56:40;
   ellipse(x,base,r,stag?20:17,'#83ffe2');
   ellipse(x,base,r-4,stag?17:14,'#16514c');
 }
 if(chosen){
   ellipse(x,y+(stag?17:11),stag?49:33,stag?16:14,'#ffdc67');
   ellipse(x,y+(stag?17:11),stag?44:29,stag?12:11,stag?'#473962':'#526b66');
 }
 creatures.draw(g,id,kind,x,y,now,renderEffects);
 const accent=stag&&creatures.boss.phase2()?'#93f4ff':creatureColors[kind],bar=y-creatureBars[kind];
 if(obstacles)obstacles.push({x,half:stag?64:48,top:bar-24,bottom:y+(stag?37:26)});
 const name=m.spec?(stag?'♛ ':m.alert?'! ':'')+m.spec.name:m.boss?'ราชาสไลม์':'สไลม์ทดสอบ';
 healthBar(x,bar,stag?106:m.boss?90:chosen?70:52,hp,m.spec?.hp??m.maxHP,accent);
 text((marked?'◆ ':'')+name,x,bar-8,marked?'#9effde':chosen?'#ffe98d':m.spec?accent:'#fff');
}
function paintField(ctx){
 ctx.fillStyle='#79a987';ctx.fillRect(0,0,960,640);for(let y=0;y<640;y+=40)for(let x=0;x<960;x+=40){ctx.fillStyle=(x+y)%80?'#75a482':'#7cab8a';ctx.fillRect(x,y,40,40);}ctx.fillStyle='#b8c39a';ctx.beginPath();ctx.ellipse(480,320,245,150,0,0,Math.PI*2);ctx.fill();for(const [x,y] of [[72,65],[850,90],[110,540],[870,555],[220,120],[720,520]]){paintEllipse(ctx,x,y+12,31,11,'#416c5255');paintEllipse(ctx,x,y-15,28,31,'#42775f');paintEllipse(ctx,x-10,y-29,17,19,'#54936b');}
}
function paintMeadow(ctx){
 let seed=578;
 const rand=()=>((seed=seed*16807%2147483647)/2147483647);
 const oval=(...a)=>paintEllipse(ctx,...a);
 ctx.fillStyle='#477c72';ctx.fillRect(0,0,960,640);
 for(let i=0;i<140;i++)oval(rand()*960,rand()*640,18+rand()*70,14+rand()*36,i%2?'#77ae821f':'#294f641f');
 for(let x=-10;x<=970;x+=6){
   const y=320+60*Math.sin(Math.PI*x/480);
   oval(x,y,27,36,'#839a76');oval(x,y,22,30,'#adb383');
 }
 for(let i=0;i<640;i++){
   const x=rand()*960,y=rand()*640;
   oval(x,y,rand()*4+1,1.5,i%3?'#cce7a739':'#305c646b');
   if(i%13===0){
     oval(x-2,y-3,2,2,'#b0dfff');oval(x+2,y-4,2,2,'#e1c6ff');oval(x,y-1,1.8,1.8,'#fff1aa');
   }
 }
 for(const [x,y] of [[65,135],[470,440],[812,565],[558,95],[114,508],[851,86]]){
   oval(x,y,43,13,'#22465865');
   for(const d of [-18,14,0]){
     const h=d?-11:-24;
     oval(x+d,y+h,21,18,'#214e55');oval(x+d,y+h-4,18,14,'#31735f');
     oval(x+d-4,y+h-9,12,7,'#56976a');
   }
 }
}
// IDs increase per session. Repeated network baselines must not replay effects.
let floating=[],lastEffect=0,fxMap=null;
function receiveEffects(s){
 if(fxMap!==s.world.map){heroes.clear();nameTiles.clear();floating=[];fxMap=s.world.map}
 let breathAt=null,action;
 for(const [id,at,x,y,amount,kind,radius,hitCode,recipient] of s.fx??[]){
   // Name a dragon cast once. Nearby targets still show their individual damage.
   if(kind==='breath'&&radius)breathAt=at;
   if(id<=lastEffect)continue;
   lastEffect=id;
   const secondary=kind==='breath'&&!radius&&at===breathAt;
   if(document.hidden)continue;
   const delay=kind==='hit'||kind==='crit'?heroes.contactDelay(hitCode):0;
   // A cast can follow another strike without an idle packet in between.
   // One batch restarts the owner's pose once, even for area damage.
   // Arrow impact (delay zero) must never draw the bow again.
   if(delay||kind==='skill')action=kind;
   const support=heroes.support.receive(kind,hitCode,recipient??s.self);
   floating.push({id,x,y,amount,kind,radius,hitCode,secondary,delay,support,start:null});
 }
 if(floating.length>12)floating.splice(0,floating.length-12);
 if(floating.length)invalidate();
 return action;
}
const companionFX={
 fang:['เขี้ยวคู่ −','#a9ebff'],breath:['ลมหายใจเพลิง −','#ffb37f'],
 foxHeal:['แสงหิ่งห้อย +','#b4ff9d',' HP'],horseGuard:['เกราะอาชา +','#ffe7a2'],
 horseBlock:['เกราะอาชารับ ','#ffda82'],petHeal:['ยาสัตว์ +','#a3efcf',' HP']
};
function companionFlash({kind,x,y},t,color){
 if(kind==='fang'){
   for(const offset of [-6,6])line(x-16+offset+18*t,y+6-18*t,x+4+offset+15*t,y-15-15*t,4-3*t,color);
 }else if(kind==='foxHeal'||kind==='petHeal'){
   const h=y-18-22*t;
   line(x-6,h,x+6,h,3,color);line(x,h-6,x,h+6,3,color);
   for(const d of [-1,1])ellipse(x+14*d,h+7*d,2,2,'#fffcc5');
 }else if(kind==='breath'){
   for(const d of [-1,0,1])ellipse(x+d*(5+13*t),y-7-(d?12:24)*t,5-3*t,9-6*t,d?color:'#fff2a5');
 }else{
   const r=kind==='horseGuard'?15+12*t:25-10*t;
   g.beginPath();g.ellipse(x,y-2,r,r*1.3,0,0,Math.PI*2);
   g.lineWidth=3-2*t;g.strokeStyle=color;g.stroke();
 }
}
// Keep the side chosen at contact even if the camera crosses the margin.
// At most 12 effects are alive. Give simultaneous hits separate rows.
function guardLabel(f,me){
 const away=f.incoming>=3&&f.incoming<=5?-1:1;
 const cx=me.x-camX;
 const sign=cx<194?1:cx>c.width-194?-1:away;
 return {x:me.x+sign*(f.kind==='hurt'?58:98),y:me.y-(me.pet==='ม้า'?14:0)-53};
}
function effectRow(rows,x,y,half){
 const overlaps=ty=>rows.some(r=>Math.abs(x-r.x)<150&&Math.abs(ty-r.y)<23)||
   heroes.conditions.avoid(x,ty,camY,half)!==ty;
 let ty=y;
 while(overlaps(ty)){
   ty-=24;
   if(ty<camY+22){
     ty=y;
     while(overlaps(ty))ty+=24;
     break;
   }
 }
 rows.push({x,y:ty});
 return ty;
}
function drawEffects(now,me,obstacles){
 let rows,placed;
 if(!floating.length)return;
 floating=floating.filter(f=>f.start===null||now-f.start<760);
 const detailed=renderEffects!=='off'&&renderEffects!=='light';
 for(const f of floating){
   // The health bar is authoritative immediately. Only matching
   // combat numbers wait for this animation's contact frame.
   if(f.start===null){
     const strike=creatures.strikeFor(f.id);
     f.start=buddies.contactFor(f.id,f.kind)??strike?.contact??now+(f.delay??0);
     if(strike)f.incoming=strike.dir;
   }
   if(now<f.start)continue;
   const guarded=f.incoming!==undefined;
   // Start the numbers beside the visible victim on the contact frame.
   // Leave them at that point as the player continues to run.
   if(guarded&&!f.anchor)f.anchor=guardLabel(f,me??f);
   const age=(now-f.start)/760,crit=f.kind==='crit',lift=1-(1-age)**2;
   const companion=companionFX[f.kind],fire=f.kind==='breath';
   const enemyHit=fire||f.kind==='fang'||['skill','pet','hit','crit'].includes(f.kind);
   // Keep weapon numbers beyond the target's bar, on the far side of
   // the hit when there is room. Critical labels need the wider lane.
   const direct=f.kind==='hit'||crit,offset=crit?134:direct?84:60;
   const margin=companion?105:crit?86:65;
   const west=direct&&Number.isInteger(f.hitCode)&&(f.hitCode&7)>=3&&(f.hitCode&7)<=5;
   const room=offset+margin+10;
   const side=f.x-camX>c.width-room||west&&f.x-camX>=room?-1:1;
   let x=f.x+(enemyHit?side*offset:0)+(f.id%3-1)*10;
   let y=f.y-(enemyHit?25:f.kind==='hurt'?68:55)-lift*45;
   if(f.kind==='skill'){
     placed??=[];
     f.label??=heroes.spells.label(f,me,actors,placed,camX,camY,c.width,c.height);
     placed.push(f.label);
     x=f.label.x;y=f.label.y-lift*35;
   }
   if(f.support){
     const a=f.support;
     if(!a.visible){a.gone=true;continue}
     x=a.x;y=a.y-73-lift*33;
     if(a.y-camY<104){x+=a.x-camX<c.width/2?90:-90;y=a.y+10-lift*33}
   }
   if(guarded){
     x=f.anchor.x;
     y=f.anchor.y-lift*39;
   }
   const color=companion?.[1]??({crit:'#ffe572',hurt:'#ff938f',heal:'#7affb8',mana:'#8ceaff',rally:'#ffdd89',ward:'#a9ceff',shield:'#93eaff',absorb:'#93eaff',cleanse:'#aafbf3',pet:'#a4eaff',skill:'#dfc1ff'})[f.kind]??'#fff';
   if(f.kind==='hit'||crit)heroes.impact(g,f.hitCode,f.x,f.y-5,now-f.start+(f.delay??0),renderEffects);
   g.globalAlpha=Math.min(1,3*(1-age));
   if(companion&&detailed&&age<.4&&!f.secondary&&!guarded)companionFlash(f,age/.4,color);
   if(f.radius&&age<.5&&(!fire||detailed)&&
      (f.kind!=='skill'||f.hitCode===undefined)){
     const r=f.radius*Math.min(1,age*3+.16);
     g.beginPath();g.ellipse(f.x,f.y,r,r,0,0,Math.PI*2);
     g.fillStyle=fire?'#ff9c471e':'#e4d6ff19';g.fill();g.strokeStyle=fire?color:'#e8d5ff';g.lineWidth=2;g.stroke();
   }
   if(crit&&age<.45&&detailed)for(let i=0;i<8;i++){
     const a=i*Math.PI/4,dx=Math.cos(a),dy=Math.sin(a),d=14+age*62;
     line(f.x+dx*d,f.y-8+dy*d,f.x+dx*(d+11),f.y-8+dy*(d+11),3,color);
   }
   const unit=({heal:f.support?' HP':'',mana:' MP',rally:' โจมตี',ward:' ป้องกัน',shield:' โล่'})[f.kind];
   const absorbed=f.kind==='absorb';
   const label=companion&&!f.secondary?companion[0]+f.amount+(companion[2]||''):
     absorbed?'โล่รับ '+f.amount:f.kind==='cleanse'?'ล้าง '+f.amount+' สถานะ':
     (crit?'คริติคอล! ':unit||f.kind==='heal'?'+':'−')+f.amount+(unit||'');
   const tx=Math.max(camX+margin,Math.min(camX+c.width-margin,x));
   // Mount guard, party shield and lost HP may all resolve on one hit.
   const lane=f.kind==='horseBlock'?48:absorbed?24:f.kind==='petHeal'?-50:companion&&!f.secondary?-26:0;
   let ty=Math.max(camY+22+Math.max(0,lane),y+lane);
   // Remember the initial clearance. A poison number must not jump back
   // toward the player as soon as it clears the countdown above the name.
   const half=f.support||companion||crit?62:26;
   f.clearance??=Math.max(0,ty-heroes.conditions.avoid(tx,ty,camY,half));
   ty=Math.max(camY+22,ty-f.clearance);
   ty=heroes.conditions.avoid(tx,ty,camY,half);
   if(guarded||f.support)ty=effectRow(rows??=[],tx,ty,half);
   if(obstacles)obstacles.push({x:tx,half,top:ty-19,bottom:ty+7});
   text(label,tx,ty,color,crit?23:18);
 }
 g.globalAlpha=1;
}
function healthBar(x,y,w,hp,max,color){
 g.fillStyle='#142736';g.fillRect(x-w/2-2,y-2,w+4,10);
 g.fillStyle='#643e4e';g.fillRect(x-w/2,y,w,6);
 const width=w*Math.max(0,Math.min(1,hp/max));
 g.fillStyle=color;g.fillRect(x-w/2,y,width,6);
 g.fillStyle='#ffffff70';g.fillRect(x-w/2,y,width,1.5);
}
// Foundation 2.3 • Keep the live controls and their listeners when docking.
const desktop=document.body?mountWindows():null;
const ping=solo?null:installPing($,()=>desktop?.show('menus'),monitor.network);
function mountWindows(){
 const dock=document.createElement('nav'),windows=new Map();
 dock.id='dock';dock.setAttribute('aria-label','หน้าต่างเกม');
 $('play').append(dock);
 const gearBox=document.createElement('div');
 gearBox.id='outfit';
 gearBox.innerHTML='<p id="gearInfo"></p><button id="removeGear" hidden>ถอดอุปกรณ์</button>';
 gearBox.prepend($('dressing'),$('sapphireSet'));
 gearBox.prepend($('characterTabs'));
 gearBox.append($('panel'));
 gearBox.querySelector('#removeGear').onclick=()=>{if(worn)$('equip').click()};
 mountSocial();townMount();
 $('menus').prepend(document.querySelector('.rate'),$('exit'));
 $('bagPanel').append(document.querySelector('.lootbar'));
 $('vitals').prepend($('who'));
 $('backPlay').hidden=true;
 $('weapon').hidden=true;
 const entries=[
  ['bagPanel','กระเป๋า','M5 9h14l2 12H3z M9 10V6a3 3 0 016 0v4 M8 15h8'],
  ['outfit','ตัวละคร','M8 3l-6 4 3 5 2-1v10h10V11l2 1 3-5-6-4a4 4 0 01-8 0z'],
  ['pets','สัตว์','M6 17q6-12 12 0q2 6-6 3-8 3-6-3z M5 9v2 M10 5v2 M15 5v2 M20 9v2'],
  ['spellbook','สกิล','M12 7Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 2v13'],
  ['menus','เมนู','M4 6h16M4 12h16M4 18h16'],
  ['workshop','ร้านช่าง',''],
  ['townHub',solo?'ร้านค้าและคลัง':'ตลาดและคลัง',''],
  ['socialPanel','แชตและเพื่อน','']
 ];
 function front(w){for(const {box} of windows.values())box.style.zIndex=box===w?9:Math.max(3,+box.style.zIndex-1)}
 function place(w,x,y){
   w.style.left=Math.max(0,Math.min(innerWidth-w.offsetWidth-4,x))+'px';
   w.style.top=Math.max(0,Math.min(innerHeight-w.offsetHeight-4,y))+'px';
 }
 function hide(id){
   if(id==='menus')$('crabGuide').open=$('netPanel').open=$('castHistory').open=$('perfPanel').open=false;
   if(id==='outfit'&&!savingStats){draft={};statMessage=''}
   if(id==='spellbook')chosen=null;
   const {box,key,node}=windows.get(id);
   box.hidden=true;key.setAttribute('aria-expanded','false');
   if(node.tagName==='DETAILS')node.open=false;
 }
 function show(id){
   if(id==='outfit'&&snapshot){
     if(!firstPoints.hidden){
       statusTab(true);
       windows.get(id).box.lastChild.scrollTop=0;
     }else if(!$('panel').hidden)renderStats(snapshot.progress);
   }
   if(id==='pets'&&petPage==='petCompare'&&snapshot)renderComparison(snapshot.team);
   const {box,key,node}=windows.get(id);
   if(id==='spellbook'&&snapshot){
     syncBook(snapshot.skills);
     if(!firstReady.hidden)box.lastChild.scrollTop=0;
   }
   if(node.tagName==='DETAILS')node.open=true;
   box.hidden=false;key.setAttribute('aria-expanded','true');front(box);
   place(box,box.offsetLeft,box.offsetTop);
 }
 function toggle(id){reset();windows.get(id).box.hidden?show(id):hide(id)}
 function closeAll(){for(const id of windows.keys())hide(id)}
 entries.forEach(([id,title,path],i)=>{
   const node=id==='outfit'?gearBox:$(id),box=document.createElement('aside'),key=({menus:$('menuJump'),workshop:$('smith'),townHub:$('townButton'),socialPanel:$('socialKey')})[id]??document.createElement('button');
   if(!['workshop','townHub','socialPanel'].includes(id))key.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+path+'"/></svg>'+title;
   if(id==='outfit')key.prepend(firstPoints);
   if(id==='spellbook')key.prepend(firstReady);
   key.setAttribute('aria-controls',id);key.onclick=()=>toggle(id);if(!['workshop','townHub','socialPanel'].includes(id))dock.append(key);
   box.dataset.window=id;box.className='float';box.setAttribute('aria-label',title);
   box.innerHTML='<div class="handle"><strong>'+title+'</strong><button aria-label="ปิด'+title+'">×</button></div><div class="sheet"></div>';
   box.lastChild.append(node);$('game').append(box);
   windows.set(id,{box,key,node});hide(id);
   if(window.ResizeObserver)new ResizeObserver(()=>{
     if(!box.hidden&&box.offsetTop+box.offsetHeight>innerHeight)place(box,box.offsetLeft,box.offsetTop);
   }).observe(box);
   box.style.left=(i===1?'min(51vw, calc(100vw - 438px))':(i%2?51:6+i*3)+'vw');box.style.top=(i<2?14:14+i*3)+'dvh';
   if(id==='socialPanel'){
     box.style.top='15dvh';box.style.left='max(4px,min(24vw,calc(100vw - 690px)))';
     key.onclick=()=>{
       if(node.open&&unread){front(box);socialTab('messages');return}
       toggle(id);if(node.open)socialTab(unread?'messages':socialPage);
     };
   }
   if(id==='townHub'){box.style.top='10dvh';box.style.left='min(49vw, calc(100vw - 474px))';key.onclick=()=>townPage(townView)}
   if(id==='workshop'){box.style.top='14dvh';box.style.left='min(51vw, calc(100vw - 440px))'}
   if(id==='spellbook'){box.style.left='max(6px, min(24vw, calc(100vw - 700px)))';box.style.top='12dvh'}
   const bar=box.firstChild;
   bar.lastChild.onclick=()=>hide(id);
   box.onpointerdown=()=>front(box);
   let drag;
   bar.onpointerdown=e=>{
     if(e.target.closest('button')||drag)return;
     bar.setPointerCapture(e.pointerId);
     drag={id:e.pointerId,x:e.clientX-box.offsetLeft,y:e.clientY-box.offsetTop};
   };
   bar.onpointermove=e=>{if(drag?.id===e.pointerId)place(box,e.clientX-drag.x,e.clientY-drag.y)};
   bar.onlostpointercapture=()=>{drag=null};
 });
 window.addEventListener('resize',()=>{for(const {box} of windows.values())if(!box.hidden)place(box,box.offsetLeft,box.offsetTop)});
 window.addEventListener('keydown',e=>{if(e.key==='Escape')closeAll()});
 function covers(id,x,y){
   const {box}=windows.get(id);
   if(box.hidden)return false;
   const r=box.getBoundingClientRect();
   return x>=r.left&&x<=r.right&&y>=r.top&&y<=r.bottom;
 }
 return {toggle,show,hide,closeAll,covers,isOpen:id=>!windows.get(id).box.hidden};
}

function attachHunt({installHunt}){
 huntUI=installHunt({
   awardLabel,
   state:()=>snapshot,team:()=>socialData?.party,
   onOpen:()=>{reset();desktop?.closeAll()},
   send:cmd=>{
     if(huntOrder||!token||failures||away||travel||!isWildMap(snapshot?.world.map))return false;
     huntOrder=cmd;
     return true;
   },
   walking:()=>!!go?.mark,stop:cancelWalk,
   walk:(h,party)=>{
     if(huntOrder||travelBlock()||snapshot?.hunt?.serial!==h.serial)return false;
     reset();aim=undefined;
     go={id:++tapSerial,map:snapshot.world.map,mark:h.serial,group:party.id,x:h.x,y:h.y};
     invalidate();return true;
   }
 });
}
function attachMeeting({installMeet}){
 meeting=installMeet({
   getState:()=>snapshot,placeName,
   getSocial:()=>socialData,send:socialSend,inviteSeconds,rallyGoal,rally,bearingLabel,
   canMove:()=>!travelBlock(),travelBlock,
   manage:()=>{desktop.show('socialPanel');socialTab('group')},
   onOpen:()=>{reset();desktop?.closeAll()},
   goTown:()=>$('travel').click(),
   walk:({x,y})=>{reset();go={map:'town',id:++tapSerial,x,y};invalidate()},
   friends:()=>{desktop.show('socialPanel');socialTab('friends')}
 });
 invalidate();
}

if(solo)beginPlaying(solo,solo.token);
if(document.body){
 import('./portals.js?v=5.4.1').then(({installPortals})=>{
   portals=installPortals(c,({x,y})=>{
     if(!token||snapshot?.world.map!=='town'||away||failures||travel||document.hidden)return;
     reset();
     go={map:'town',id:++tapSerial,x,y};
     invalidate();
   });
   portals.show(snapshot?.world.map==='town');
   invalidate();
 }).catch(()=>console.warn('โหลดประตูไม่ได้ ใช้ปุ่มชื่อแผนที่ด้านล่างได้'));
 // Optional presentation modules must never prevent entering the game.
 const triggers=solo?[$('gameUpdates')]:[$('gameUpdates'),$('lobbyUpdates')];
 import('./updates.js?v=5.4.1').then(({installUpdates})=>{
   installUpdates({buttons:triggers,onOpen:reset,onClose:reset});
   for(const el of triggers)el.hidden=false;
 }).catch(()=>console.warn('โหลดข่าวอัปเดตไม่ได้'));
 if(!solo){
   import('./hunt.js?v=5.4.1').then(attachHunt).catch(()=>console.warn('โหลดการล่าเป็นทีมไม่ได้'));
   import('./meet.js?v=5.4.1').then(attachMeeting).catch(()=>console.warn('โหลดหน้าต่างนัดพบไม่ได้'));
   import('./garden.js?v=5.4.1').then(({paintGarden})=>{
     paintGarden($('testGarden').getContext('2d'),0,true);
   }).catch(()=>{$('testGarden').hidden=true});
 }
}

