import {sender} from './stream.mjs';
import {community} from './social.mjs';
import {stalls} from './stalls.mjs';
import {trading} from './trade.mjs';
import {train,petView} from './pets.mjs';
import {bind,cast,skillView} from './skills.mjs';
import {combat} from './gear.mjs';
import {createLoot,emptyBag} from './loot.mjs';
import {rules,fresh,spend,reward} from './progress.mjs';
import {FD_TOWN_W,FD_TOWN_H,FD_TOWN_DEFAULT,fdTownSlide} from './town.mjs';
function place(p,map,players){
 const offsets=[0,-52,52,-26,26];
 const occupied=new Set([...players.values()].filter(q=>q.map===map).map(q=>q.x));
 const origin=map==='town'?FD_TOWN_DEFAULT:{x:425,y:310};
 const offset=offsets.find(x=>!occupied.has(origin.x+x))??0;
 Object.assign(p,{map,x:origin.x+offset,y:origin.y,vx:0,vy:0});
}
import {storage,selectPet,fight,demoTeam} from './stable.mjs';
import http from 'node:http';
import {randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
export const CONFIG=Object.freeze({width:960,height:640,speed:135,tickMs:50,attackRange:95,monsterHP:60,respawnMs:5000,sessionMs:1800000,inputTimeout:450});
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const safeAxis=v=>typeof v==='number'&&Number.isFinite(v)?clamp(v,-1,1):0;
export function createWorld(save=()=>{},random=Math.random,savePair,exchange,db){
 const social=community(notice,db?.contacts);
 const market=stalls(notice,savePair);
 const loot=createLoot(save,random,market);
 const players=new Map(); const monster={count:0,boss:false,x:570,y:330,hp:CONFIG.monsterHP,maxHP:CONFIG.monsterHP,reviveAt:0};
 const trades=trading(players,notice,savePair,market.open);
 function leave(token){
   social.leave(players.get(token));
   market.close(players.get(token));
   trades.close(players.get(token),Date.now());
   return players.delete(token);
 }
 function join(name,hero,map='field'){
 if(hero)for(const [key,p] of players)if(p.id===hero.id)leave(key);
const token=randomUUID();const p={id:hero?.id??randomUUID(),bag:hero?.bag??emptyBag(),bagVersion:0,nextCollect:0,info:hero?.info??fresh(),message:null,team:hero?.team??demoTeam(),active:null,nextHit:0,name:String(name??'นักเดินทาง').trim().slice(0,20)||'นักเดินทาง',dx:0,dy:1,vx:0,vy:0,lastSeen:Date.now(),inputAt:0,attackAt:0,lastSeq:-1};place(p,map,players);players.set(token,p);social.join(p);return {token,id:p.id};}
 function notice(p,now,text){p.message={until:now+3000,text}}
 function finish(p,now){
   monster.reviveAt=now+CONFIG.respawnMs;
   train(p.active,monster.boss);
   monster.count=monster.boss?0:monster.count+1;
   const members=social.recipients(p,monster,now);
   const share=Math.floor(rules.xp/members.length);
   const drafts=members.map(q=>{
     const xp=share+(q===p?rules.xp%members.length:0);
     const info={...q.info};
     const up=reward(info,xp,q===p?rules.gold:0);
     return {...q,info,xp,up};
   });
   try{
     if(db?.saveGroup&&members.length>1)db.saveGroup(...drafts);
     else for(const draft of drafts)save(draft);
   }catch{
     for(const q of members)notice(q,now,'บันทึกรางวัลไม่ได้');
     return;
   }
   const item=loot.drop(p,monster,now);
   drafts.forEach(({info,xp,up},i)=>{
     const q=members[i];q.info=info;
     notice(q,now,(up?'เลเวลขึ้น! +10 แต้ม · ':'')+'+'+xp+' EXP'+
       (q===p?' · +'+rules.gold+' Gold'+(item?' · ดรอป '+item:''):' · ปาร์ตี้'));
   });
 }
 function get(token){return players.get(token);}
 function input(token,cmd,now=Date.now()){
  const p=get(token); if(!p)return false; social.check(p,now,true);market.check(p,now);trades.check(p,now);p.lastSeen=now;
  if(!Number.isSafeInteger(cmd.seq)||cmd.seq<=p.lastSeq)return true; p.lastSeq=cmd.seq;
  if(cmd.social){
    const msg=social.action(p,cmd.social,now);
    if(msg)notice(p,now,msg);
  }
  if(cmd.stall){
    let msg;
    if(trades.check(p,now))msg='จบการแลกเปลี่ยนก่อนใช้ร้านค้า';
    else if(cmd.stall.channel==='exchange')msg=exchange?.action(p,cmd.stall,market.reserved);
    else msg=market.action(p,cmd.stall,now);
    if(msg)notice(p,now,msg);
    return true;
  }
  if(cmd.trade){trades.action(p,cmd.trade,now);return true}
  if(cmd.inventory){
    const before=p.bagVersion;
    const msg=loot.action(p,cmd.inventory,now);
    if(p.bagVersion!==before)trades.close(p,now,'กระเป๋าเปลี่ยน ยกเลิกการแลกเปลี่ยนแล้ว');
    if(msg)notice(p,now,msg);
  }
  if(spend(p.info,cmd.spend))save(p);
  if(Object.hasOwn(cmd,'pet') && selectPet(p,cmd.pet,now))save(p);
  if(['town','field'].includes(cmd.travel)&&cmd.travel!==p.map){
    trades.close(p,now);
    market.close(p);
    place(p,cmd.travel,players);
    return true;
  }
  let x=safeAxis(cmd.x),y=safeAxis(cmd.y); if(Math.hypot(x,y)>1){const n=Math.hypot(x,y);x/=n;y/=n;}
  p.vx=x;p.vy=y;p.inputAt=now;
  if(x||y){const a=Math.round(Math.atan2(y,x)/(Math.PI/4))*Math.PI/4;p.dx=Math.round(Math.cos(a)*1000)/1000;p.dy=Math.round(Math.sin(a)*1000)/1000;}

  if(cmd.skill){
    const action=cmd.skill;
    if(action.type==='bind'&&bind(p.info,action)){
      save(p);
      notice(p,now,'บันทึกช่องสกิลแล้ว');
    }else if(action.type==='rest'&&p.map==='town'){
      const max=combat(p).maxMP;
      if(p.info.mp<max){p.info.mp=max;save(p)}
      notice(p,now,'ฟื้น MP เต็มแล้ว');
    }else if(action.type==='cast'){
      const result=cast(p,monster,action,now);
      if(result.kill)finish(p,now);
      else notice(p,now,result.error??result.message);
      if(!result.error&&!result.kill)save(p);
    }
    return true;
  }
  if(p.map==='field' && cmd.attack===true && monster.hp>0 && now>=p.attackAt &&
     Math.hypot(monster.x-p.x,monster.y-p.y)<=CONFIG.attackRange){
    const stats=combat(p);
    p.attackAt=now+stats.cooldown;
    p.swingUntil=now+240;
    const critical=Math.random()<stats.crit;
    const damage=Math.min(monster.hp,stats.power*(critical?2:1));
    monster.hp-=damage;
    if(!monster.hp)finish(p,now);
    else{
      p.info.hp-=stats.counter;
      notice(p,now,(critical?'คริติคอล! ':'')+'โจมตี '+damage+' · เสีย '+stats.counter+' HP');
      if(p.info.hp<=0){
        place(p,'town',players);
        p.info.hp=stats.maxHP;
        notice(p,now,'พ่ายแพ้ · กลับเมืองโดยไม่เสีย EXP');
      }
    }
    if(monster.hp)save(p);
  }
  return true;
 }
 function tick(now=Date.now()){
  loot.expire(now);
  for(const [token,p] of players){social.check(p,now);market.check(p,now);trades.check(p,now);if(now-p.lastSeen>CONFIG.sessionMs){leave(token);continue;}
   if(now-p.inputAt>CONFIG.inputTimeout){p.vx=0;p.vy=0;}
   if(p.map==='town'){
     const step=CONFIG.speed*CONFIG.tickMs/1000;
     fdTownSlide(p,p.vx*step,p.vy*step);
     continue;
   }
   p.x=clamp(p.x+p.vx*CONFIG.speed*CONFIG.tickMs/1000,22,CONFIG.width-22);p.y=clamp(p.y+p.vy*CONFIG.speed*CONFIG.tickMs/1000,22,CONFIG.height-22);
   if((p.bag.auto||(p.active&&p.bag.petMin))&&now>=p.nextCollect&&now-p.inputAt<=CONFIG.inputTimeout){
     p.nextCollect=now+700;
     const msg=loot.action(p,{type:'take',byPet:!p.bag.auto},now);
     if(msg&&msg!=='ไม่มีของที่เก็บได้ในระยะ'&&!(p.message?.until>now))notice(p,now,msg);
   }
   if(fight(p,monster,now)){
     if(!monster.hp)finish(p,now);
     else save(p);
   }
  }
  if(monster.hp===0&&now>=monster.reviveAt){
    monster.boss=monster.count>=4;
    monster.maxHP=CONFIG.monsterHP*(monster.boss?3:1);
    monster.hp=monster.maxHP;monster.reviveAt=0;
  }
 }
 function state(token,now=Date.now(),version,marketVersion,params){const p=get(token);if(!p)return null;social.check(p,now,true);market.check(p,now);const marketView=market.view(p,now,marketVersion);const trade=trades.view(p,now);p.lastSeen=now;const {book,...progress}=p.info;const result={self:p.id,social:social.view(p,params?.get('social')),exchange:exchange?.view(p,params),market:marketView,trade,skills:skillView(p.info,now),...loot.view(p,now,version),
 progress:{...progress,stats:{...p.info.stats},...combat(p)},
 notice:p.message?.until>now?p.message.text:'',
 hatch:p.bag.job?{id:p.bag.job.id,name:p.bag.job.name,wait:Math.max(0,Math.ceil((p.bag.job.ready-now)/1000))}:null,
 team:petView(p,now),world:p.map==='town'?{map:p.map,width:FD_TOWN_W,height:FD_TOWN_H}:{map:p.map,width:CONFIG.width,height:CONFIG.height},
 players:[...players.values()].filter(q=>q.map===p.map).map(({id,name,x,y,dx,dy,vx,vy,bag,swingUntil,active,info})=>({level:info.level,pet:active?.name??null,id,name,x,y,dx,dy,moving:!!(vx||vy),weapon:bag.equipped?.weapon?.weapon??"none",attacking:now<swingUntil})),monster:p.map==='town'?null:{boss:monster.boss,count:monster.count,x:monster.x,y:monster.y,hp:monster.hp,maxHP:monster.maxHP}};
   if(!params?.has('frame'))return result;
   p.stream??=sender();
   return p.stream(result,params.get('frame'));
 }
 return {join,input,tick,state,leave};
}
export function createServer(path=':memory:',initialize){
 const db=storage(path),sessions=new Map(),attempts=new Map();
 const world=createWorld(db.save,Math.random,db.savePair,db.exchange,db);
 initialize?.(world,db);
 const cleanup=setInterval(()=>{
   const now=Date.now();
   for(const [id,a] of sessions)if(now>a.until)sessions.delete(id);
   for(const [ip,a] of attempts)if(now>a.until)attempts.delete(ip);
 },60000);
const timer=setInterval(()=>world.tick(),CONFIG.tickMs);const root=fileURLToPath(new URL('./public/',import.meta.url));
 const server=http.createServer(async(req,res)=>{const url=new URL(req.url,'http://localhost'); const json=(code,data)=>{res.writeHead(code,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(data));};
 try{
  if(req.method==='POST'&&['/api/register','/api/login','/api/create','/api/enter','/api/logout','/api/input','/api/leave'].includes(url.pathname)){let data='';for await(const chunk of req){data+=chunk;if(data.length>4096)return json(413,{error:'too large'});}const body=JSON.parse(data||'{}');if(!body||typeof body!=='object')return json(400,{error:'invalid body'});
   const route=url.pathname;
   if(route==='/api/register'||route==='/api/login'){
     const ip=req.socket.remoteAddress;
     let bucket=attempts.get(ip);
     if(!bucket||bucket.until<Date.now())attempts.set(ip,bucket={count:0,until:Date.now()+60000});
     if(++bucket.count>20)return json(429,{});
     const login=await db.auth(body,route==='/api/register');
     if(!login)return json(401,{});
     const session=randomUUID();
     sessions.set(session,{login,until:Date.now()+CONFIG.sessionMs});
     return json(200,{session,heroes:db.list(login)});
   }
   if(route==='/api/logout')return json(200,{ok:sessions.delete(body.session)});
   if(route==='/api/create'||route==='/api/enter'){
     const account=sessions.get(body.session);
     if(!account||Date.now()>account.until)return json(401,{});
     const login=account.login;
     if(route==='/api/create'){
       if(!db.create(login,body))return json(409,{});
       return json(200,{heroes:db.list(login)});
     }
     const hero=db.load(login,body.slot);
     if(!hero)return json(404,{});
     const joined=world.join(hero.name,hero,'town');
     if(!joined)return json(409,{});
     sessions.delete(body.session);
     return json(200,joined);
   }
   if(url.pathname==='/api/leave')return json(200,{ok:world.leave(body.token)});
   return world.input(body.token,body)?json(200,{ok:true}):json(401,{error:'session expired'});
  }
  if(req.method==='GET'&&url.pathname==='/api/state'){const state=world.state(req.headers.authorization?.replace(/^Bearer /,''),Date.now(),url.searchParams.get('bag'),url.searchParams.get('market'),url.searchParams);return state?json(200,state):json(401,{error:'session expired'});}
  if(req.method==='GET'&&url.pathname==='/town.webp'){
    const data=await readFile(new URL('../assets/maps/town-v200.webp',import.meta.url));
    res.writeHead(200,{'Content-Type':'image/webp','Cache-Control':'public, max-age=3600'});
    return res.end(data);
  }
  const files={'/wire.js':['wire.js','text/javascript'],'/':['index.html','text/html'],'/game.js':['game.js','text/javascript'],'/style.css':['style.css','text/css']};const file=files[url.pathname];if(req.method==='GET'&&file){res.writeHead(200,{'Content-Type':file[1]+'; charset=utf-8','Cache-Control':'no-store'});return res.end(await readFile(resolve(root,file[0])));}return json(404,{error:'not found'});
 }catch(e){if(!res.headersSent)json(400,{error:'invalid request'});else res.end();}});server.on('close',()=>{clearInterval(timer);clearInterval(cleanup);db.close()});return server;}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){const port=Number(process.env.PORT||3000);createServer(process.env.DB_PATH||'feed-days.sqlite').listen(port,process.env.HOST||'127.0.0.1',()=>console.log(`FEED DAYS: http://localhost:${port}`));}
