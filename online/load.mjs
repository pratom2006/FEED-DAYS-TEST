import {verifyEconomy} from './verify-economy.mjs';
import {makeGear} from './gear.mjs';
const bows=process.argv.includes('--bows');
import {study} from './skills.mjs';
import {receiver} from './public/wire.js';
const meadow=process.argv.includes('--meadow');
const legacy=process.argv.includes('--legacy');
const split=legacy||process.argv.includes('--split');
const mixed=process.argv.includes('--mixed');
if(mixed&&(!meadow||bows))throw Error('Use --mixed with --meadow and without --bows');
const loadouts={none:null,sword:0,staff:1,dagger:11,dual:12,greatsword:13,spear:14,bow:15};
const weapons=Object.keys(loadouts);
const weaponFor=i=>weapons[i%weapons.length];
// Count the camera itself, excluding the extra network visibility margin.
function attackingInView(s,me){
  const left=Math.round(Math.max(0,Math.min(s.world.width-960,me.x-480)));
  const top=Math.round(Math.max(0,Math.min(s.world.height-640,me.y-320)));
  let count=0;
  for(const p of s.players)if(p.attacking&&p.x>=left&&p.x<left+960&&p.y>=top&&p.y<top+640)count++;
  return count;
}
// Local-only gameplay load test. Bot identities are provisioned before measurement.
import {fork} from 'node:child_process';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir,cpus,totalmem,availableParallelism} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {once} from 'node:events';
import {setTimeout as sleep} from 'node:timers/promises';
import {request} from 'node:http';
import {monitorEventLoopDelay} from 'node:perf_hooks';
import {createServer} from './server.mjs';

const mib=2**20,round=n=>Math.round(n*100)/100;
function meter(){
  const start=performance.now(),cpu=process.cpuUsage();
  let peak=process.memoryUsage.rss();
  const timer=setInterval(()=>peak=Math.max(peak,process.memoryUsage.rss()),200);
  return ()=>{
    clearInterval(timer);
    const diff=process.cpuUsage(cpu),elapsed=performance.now()-start;
    return {corePct:round((diff.user+diff.system)/elapsed/10),peakMiB:round(Math.max(peak,process.memoryUsage.rss())/mib)};
  };
}
function host(path,count){
  const ids=[];
  const server=createServer(path,(world,db)=>{
    const seed=new DatabaseSync(path);
    seed.exec('BEGIN');
    const user=seed.prepare('INSERT INTO users(login) VALUES(?)');
    for(let i=0;i<count;i++)user.run('bot'+i);
    seed.exec('COMMIT');seed.close();
    for(let i=0;i<count;i++){
      const name='bot'+i;
      db.create(name,{slot:0,name,gender:'ชาย'});
      const hero=db.load(name,0);
      if(meadow&&!mixed)hero.info=study(hero.info,'quake').info;
      if(bows||mixed){
        const weapon=bows?'bow':weaponFor(i);
        if(weapon!=='none')hero.bag.equipped.weapon={...makeGear(loadouts[weapon],1),id:'training-'+weapon+'-'+i};
        db.save(hero);
      }
      ids.push({...world.join(name,hero,'town'),pet:hero.team[0].id});
    }
  });
  server.listen(0,'127.0.0.1',()=>process.send({port:server.address().port,ids}));
  let stop;
  const lag=monitorEventLoopDelay({resolution:10});
  process.on('message',cmd=>{
    if(cmd==='start'){stop=meter();lag.enable();process.send('started')}
    if(cmd==='end'){
      lag.disable();process.send({...stop(),loopP99ms:round(lag.percentile(99)/1e6)});
    }
  });
  process.on('disconnect',()=>process.exit());
}
function api(port,path,token,body){
  return new Promise((resolve,reject)=>{
    const req=request({hostname:'127.0.0.1',port,path:'/api/'+path,method:body?'POST':'GET',
      headers:{authorization:'Bearer '+token,'content-type':'application/json'}},res=>{
      let raw='';res.setEncoding('utf8');res.on('data',s=>raw+=s);res.on('error',reject);
      res.on('end',()=>{
        try{
          if(res.statusCode!==200)throw Error('HTTP '+res.statusCode);
          resolve({data:JSON.parse(raw),bytes:Buffer.byteLength(raw)});
        }catch(e){reject(e)}
      });
    });
    req.setTimeout(4000,()=>req.destroy(Error('timeout')));
    req.on('error',reject);req.end(body?JSON.stringify(body):undefined);
  });
}
async function stage(n,seconds){
  const dir=mkdtempSync(join(tmpdir(),'feed-load-')),path=join(dir,'test.db');
  const child=fork(new URL(import.meta.url),[path,String(n),...(meadow?['--meadow']:[]),...(bows?['--bows']:[]),...(mixed?['--mixed']:[])]);
  const done=once(child,'exit');
  try{
    const [{port,ids}]=await Promise.race([once(child,'message'),done.then(()=>{throw Error('host exited')})]);
    async function signal(cmd){const reply=once(child,'message');child.send(cmd);return (await reply)[0]}
    const times=[],errors={},counts=Array(n).fill(0);
    const observedSwings=Object.fromEntries(weapons.map(w=>[w,0]));
    let peakVisibleAttackers=0;
    // Count each sampled event once, separately from copies delivered to observers.
    const observedReactions=new Set(),observedFalls=new Set(),strongHits=new Set();
    let reactionCopies=0,duplicateCopies=0;
    let bytes=0,failed=0,attacks=0,releases=0;let bossDefeated=false,areas=0;const seen=new Set(),visited=new Set();
    const bots=ids.map(({id,token,pet},i)=>({id,token,pet,i,stream:receiver(),seq:0,bag:-1,social:-1,market:-1}));
    async function player(bot,until,measure){
      const {id,token,i,pet}=bot;
      await sleep(i*80/n);
      while(performance.now()<until){
        const start=performance.now(),seq=bot.seq++;
        try{
          const me=bot.me;
          const pack=i%13;
          const center=pack===12?[960,440]:[310+440*(pack%4),235+400*Math.floor(pack/4)];
          // Spread the mixed group over the living monsters in its own pack.
          const group=mixed?bot.herd?.filter(([id])=>Math.floor((id-1)/3)===pack):null;
          const prey=mixed?(group?.length?group[Math.floor(i/13)%group.length]:null)
            :bot.herd?.find(([id])=>Math.floor((id-1)/3)===pack);
          const dx=(meadow?prey?.[2]??center[0]:570)-(me?.x??425);
          const dy=(meadow?prey?.[3]??center[1]:330)-(me?.y??310);
          const near=mixed?!!prey&&Math.hypot(dx,dy)<bot.range*.9:Math.hypot(dx,dy)<(bows&&prey?212:65);
          const angle=i+seq/16;
          const cmd={token,seq,travel:bot.field?undefined:meadow?'meadow':'field',target:near?prey?.[0]:undefined,
            x:near?Math.cos(angle)*.25:dx/Math.max(150,Math.hypot(dx,dy)),y:near?Math.sin(angle)*.25:dy/Math.max(150,Math.hypot(dx,dy)),
            attack:near,skill:!mixed&&meadow&&prey&&near&&seq%55===i%55?{type:'cast',slot:0,key:'quake'}:undefined,pet:!mixed&&seq===0?pet:undefined,
            inventory:seq%25===i%25?{type:'take'}:undefined,
            social:i%10===0&&seq%60===i%60?{type:'map',text:'ทดสอบ '+seq}:undefined};
          const r=split?await api(port,'input',token,cmd):null;
          const v=await api(port,(split?'state':'sync')+'?bag='+bot.bag+'&social='+bot.social+'&market='+bot.market+(legacy?'':'&frame='+bot.stream.ack),token,split?undefined:cmd);
          const s=bot.stream.read(v.data);
          bot.me=s.players.find(x=>x.id===id);bot.field=s.world.map===(meadow?'meadow':'field');
          bot.herd=s.herd;
          if(meadow&&bot.field){
            if(!Array.isArray(s.herd))throw Error('Missing meadow state');
            for(const [id] of s.herd)seen.add(id);
            visited.add(i);
            if(s.bossState?.[3]>0)bossDefeated=true;
            for(const event of s.fx??[])if(event[0]>(bot.fx??0)){
              bot.fx=event[0];if(event[6])areas++;
            }
          }
          if(!bot.me||s.self!==id||(split&&!r.data.ok))throw Error('invalid state');
          bot.bag=s.bagVersion;bot.social=s.social?.rev??bot.social;bot.market=s.market?.revision??bot.market;
          if(bows&&bot.field&&bot.me.weapon!=='bow')throw Error('Missing bow');
          if(mixed&&bot.field){
            if(bot.me.weapon!==weaponFor(i))throw Error('Unexpected bot weapon');
            bot.range=s.progress.attackRange;
            bot.seenReactions??=new Map();
            for(const [seq,id,,,,,power,dead] of s.reactions??[]){
              if(measure){
                reactionCopies++;
                if(bot.seenReactions.get(id)===seq)duplicateCopies++;
                observedReactions.add(seq);
                if(dead)observedFalls.add(seq);
                else if(power)strongHits.add(seq);
              }
              bot.seenReactions.set(id,seq);
            }
            if(measure){
              // Only count the owner's observed rising edge, never each peer's copy or a button press.
              if(bot.me.attacking&&!me?.attacking)observedSwings[bot.me.weapon]++;
              peakVisibleAttackers=Math.max(peakVisibleAttackers,attackingInView(s,bot.me));
            }
          }
          if(measure&&bot.me.shot?.[5]&&bot.me.shot[0]!==bot.lastShot){
            releases++;bot.lastShot=bot.me.shot[0];
          }
          if(measure){
            counts[i]++;bytes+=(r?.bytes??0)+v.bytes;attacks+=Number(near);
            times.push(performance.now()-start);
          }
        }catch(e){failed++;errors[e.message]=(errors[e.message]??0)+1}
        await sleep(80);
      }
    }
    async function run(ms,measure){
      const until=performance.now()+ms;
      await Promise.all(bots.map(bot=>player(bot,until,measure)));
    }
    await run(3000,false);
    await signal('start');
    const stop=meter(),start=performance.now();
    await run(seconds*1000,true);
    const duration=(performance.now()-start)/1000,clients=stop(),server=await signal('end');
    times.sort((a,b)=>a-b);
    const pct=q=>round(times[Math.ceil(q*times.length)-1]);
    const check=new DatabaseSync(path,{readOnly:true});
    const healthy=check.prepare('PRAGMA integrity_check').get().integrity_check==='ok';
    const kills=check.prepare("SELECT count(*) AS n FROM economy_log WHERE action='reward' AND balance>prior").get().n;
    check.close();
    const economy=verifyEconomy(path);
    const minHz=round(Math.min(...counts)/duration);
    const activeMix=!mixed||(weapons.every(w=>observedSwings[w]>0)&&peakVisibleAttackers>0&&releases>0&&observedFalls.size>0&&(legacy||!duplicateCopies));
    const pass=activeMix&&(!bows||releases>0)&&(!meadow||(visited.size===n&&seen.size===37&&kills>0))&&healthy&&!failed&&minHz>=8&&pct(.95)<=100&&server.corePct<90&&server.loopP99ms<50;
    return {economy,...(mixed?{observedSwings,peakVisibleAttackers,observedReleases:releases,
       reactions:{distinct:observedReactions.size,falls:observedFalls.size,strongSurviving:strongHits.size,reactionCopies,duplicateCopies}}:{}),
      ...(bows?{bows:n,observedReleases:releases}:{}),bossDefeated,areas,rewardBatchesIncludingWarmup:kills,map:meadow?'meadow':'field',playersEntered:visited.size,monstersSeen:seen.size,mode:legacy?'legacy':split?'delta':'sync',n,seconds:round(duration),cycles:times.length,failed,errors,attacks,minHz,p50:pct(.5),p95:pct(.95),p99:pct(.99),
      bytesPerCycle:round(bytes/times.length),outboundMbps:round(bytes*8/1e6/duration),server,clients,healthy,pass};
  }finally{
    child.kill();await done;rmSync(dir,{recursive:true,force:true});
  }
}
if(process.send)host(process.argv[2],Number(process.argv[3]));
else{
  console.log(JSON.stringify({cpu:cpus()[0].model,logical:availableParallelism(),ramMiB:round(totalmem()/mib),node:process.version}));
  const full=process.argv.includes('--full');
  const focus=process.argv.includes('--focus');
  const soak=process.argv.includes('--soak');
  const stages=soak?[[100,120]]:focus?[[100,30]]:[[10,300],[30,600],[50,900],[100,1800],[150,300]];
  for(const [n,seconds] of stages){
    const result=await stage(n,(full||focus||soak)?seconds:15);
    console.log(JSON.stringify(result));
    if(!result.pass){process.exitCode=1;break}
  }
}
