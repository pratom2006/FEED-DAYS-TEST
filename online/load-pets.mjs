// Local paired gameplay test. Each phase gets a new Node process and SQLite DB.
// Usage: node load-pets.mjs [players] [seconds] [off,on|on,off|off,on,on,off|on] [basic|care] [roster size] [--breakdown] [--full-drops] [--pickup] [--legacy-moves] [--full-herd] [--world=local|mixed|slow|sync-only|crowd]
import {fork} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {once} from 'node:events';
import {mkdtempSync,rmSync} from 'node:fs';
import {availableParallelism,cpus,tmpdir,totalmem} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {setTimeout as sleep} from 'node:timers/promises';
import {api,host,meter,mib,round} from './load-local.mjs';
import {worldClients,arrivalProbe,scenarios,combinedChecks} from './load-world.mjs';
import {attributes} from './pets.mjs';
import {petPotion} from './commerce.mjs';
import {receiver} from './public/wire.js';
import {verifyEconomy} from './verify-economy.mjs';

const warmup=15,pickupInterval=25;
function prepare(hero,i,db,care,size){
  // Identical builds in both arms. Enough VIT to avoid measuring a roster
  // of knocked-out starters. The injured owner gives the fox a chance to heal.
  hero.info.level=5;
  hero.info.stats.VIT=40;
  hero.info.hp=220;
  hero.team.push({id:'dragon-'+i,name:'มังกร',mount:false,readyAt:0});
  // Only the original four are candidates for summoning. Extra pets stay in reserve.
  for(let j=4;j<size;j++)hero.team.push({...hero.team[j%4],id:randomUUID()});
  for(const pet of hero.team){
    Object.assign(pet,{level:12,vit:22,autoSkill:true});
    if(care)pet.autoPotion=70;
    pet.hp=attributes(pet).maxHP;
  }
  if(care){
    for(let j=0;j<24;j++)hero.bag.slots[j]={...petPotion,id:'bottle-'+i+'-'+j};
  }
  db.save(hero);
  const pet=hero.team[i%4];
  return {pet:pet.id,species:pet.name,size};
}

export function command(bot,enabled){
  const {i,me,seq,herd=[],world,bossState}=bot;
  // Split 13 ways. When the boss is dead, its group joins nearby packs.
  let pack=bot.pack??i%13;
  if(pack===12&&bossState?.[2]===0)pack=bot.fallbackPack??Math.floor(i/13)%12;
  const group=herd.filter(([id])=>Math.floor((id-1)/3)===pack);
  const target=group.length?group[Math.floor(i/13)%group.length]:null;
  const center=pack===12?[960,440]:[310+440*(pack%4),235+400*Math.floor(pack/4)];
  if(bot.pack!==undefined&&!target){
    center[0]+=60*Math.cos(i+seq/22);
    center[1]+=60*Math.sin(i+seq/22);
  }
  const dx=(target?.[2]??center[0])-(me?.x??235),dy=(target?.[3]??center[1])-(me?.y??235);
  const distance=Math.hypot(dx,dy),close=!!target&&distance<70,angle=i+seq/16;
  return {token:bot.token,seq:bot.seq++,travel:world?.map==='meadow'?undefined:'meadow',
    inventory:bot.pickup&&seq%pickupInterval===i%pickupInterval?{type:'take'}:undefined,
    pet:enabled&&seq===0?bot.pet:undefined,attack:close||undefined,target:close?target[0]:undefined,
    x:close?Math.cos(angle)*.25:dx/Math.max(150,distance),
    y:close?Math.sin(angle)*.25:dy/Math.max(150,distance)};
}
export function observe(bot,s,enabled,measure){
  const me=s.players.find(p=>p.id===bot.id);
  if(!me||s.self!==bot.id||s.team.length!==bot.size)throw Error('Invalid player or team');
  const pet=s.team.find(p=>p.id===bot.pet);
  if(!pet||pet.name!==bot.species)throw Error('Wrong roster');
  const active=pet.active&&s.companion?.petId===bot.pet&&s.companion.enabled;
  if(!enabled&&(s.companion||s.team.some(p=>p.active)))throw Error('Unexpected summon');
  Object.assign(bot,{me,world:s.world,herd:s.herd,bossState:s.bossState,bag:s.bagVersion,
    market:s.market?.revision??bot.market,social:s.social?.rev??bot.social});
  if(s.world.map==='meadow')bot.entered=true;
  const uses=pet.skillUses??0;
  if(measure){
    bot.cycles++;
    if(active)bot.active++;
    if(pet.wait)bot.neededRecovery=true;
    bot.casts+=uses-bot.uses;
  }
  bot.uses=uses;
  // Count confirmed owner effects once. A dragon cast may hit several mobs.
  for(const [seq,,,,,kind] of s.fx??[]){
    if(seq<=bot.fx)continue;
    bot.fx=seq;
    if(!measure)continue;
    if(kind==='hit'||kind==='crit')bot.playerHits++;
    if(['pet','fang','breath'].includes(kind))bot.petHits++;
    if(kind==='petHeal')bot.doses++;
  }
}
function audit(path){
  const db=new DatabaseSync(path,{readOnly:true});
  try{
    const healthy=db.prepare('PRAGMA integrity_check').get().integrity_check==='ok';
    return {healthy,economy:verifyEconomy(path)};
  }finally{db.close()}
}
export function checks(r){
  const c=r.combat;
  return {
    play:r.entered===r.n&&r.monsters===37&&c.playerHits>0,
    pets:r.enabled?c.activeSamples===r.cycles&&c.petHits>0&&c.casts>0:
      c.activeSamples===0&&c.petHits===0&&c.casts===0,
    data:r.healthy&&r.economy.heroes===r.n,
    requests:r.failed===0,frequency:r.minHz>=8,latency:r.p95<=100,
    cpu:r.server.corePct<90,loop:r.server.loopP99ms<50
  };
}
// Count only the serialized field values, leaving names, delimiters and
// all other fields in the difference from the complete response size.
export function measureFields(bucket,packet,bytes,decodedDrops=packet.set?.drops,decodedMoves=packet.move,decodedHerd=packet.set?.herd){
  bucket.cycles++;
  bucket.outBytes+=bytes;
  for(const [key,value] of Object.entries({drops:packet.set?.drops,team:packet.set?.team,
    companion:packet.set?.companion,bag:packet.once?.bag,herd:packet.set?.herd,move:packet.move})){
    if(value===undefined)continue;
    const size=Buffer.byteLength(JSON.stringify(value));
    bucket[key]=(bucket[key]??0)+size;
    if(key==='drops'){
      if(!Array.isArray(decodedDrops))throw Error('Missing decoded drops');
      const patch=!Array.isArray(value);
      bucket.dropFrames=(bucket.dropFrames??0)+1;
      bucket.dropPatches=(bucket.dropPatches??0)+Number(patch);
      bucket.fullDrops=(bucket.fullDrops??0)+(patch?Buffer.byteLength(JSON.stringify(decodedDrops)):size);
    }else if(key==='herd'){
      // An omitted field costs nothing in either protocol. Only a delta
      // needs its reconstructed list serialized for a same-frame comparison.
      if(!Array.isArray(decodedHerd))throw Error('Missing decoded herd');
      const patch=typeof value==='string';
      bucket.herdFrames=(bucket.herdFrames??0)+1;
      bucket.herdPatches=(bucket.herdPatches??0)+Number(patch);
      bucket.fullHerd=(bucket.fullHerd??0)+(patch?Buffer.byteLength(JSON.stringify(decodedHerd)):size);
    }else if(key==='move'){
      // Rebuild the old array only for actors updated in this exact packet.
      if(!Array.isArray(decodedMoves)||decodedMoves.length%2)throw Error('Missing decoded moves');
      const compact=typeof value==='string';
      bucket.moveFrames=(bucket.moveFrames??0)+1;
      bucket.compactFrames=(bucket.compactFrames??0)+Number(compact);
      bucket.moveUpdates=(bucket.moveUpdates??0)+decodedMoves.length/2;
      bucket.legacyMove=(bucket.legacyMove??0)+(compact?Buffer.byteLength(JSON.stringify(decodedMoves)):size);
    }
  }
}
function listTraffic(windows,field,full,prefix){
  const sum=key=>windows.reduce((total,w)=>total+(w[key]??0),0);
  const bytes=sum(field),fullBytes=sum(full),savedBytes=fullBytes-bytes;
  return {bytes,fullBytes,savedBytes,savedPct:fullBytes?round(100*savedBytes/fullBytes):0,
    frames:sum(prefix+'Frames'),patches:sum(prefix+'Patches')};
}
export function dropTraffic(windows){
  return listTraffic(windows,'drops','fullDrops','drop');
}
export function herdTraffic(windows){
  return listTraffic(windows,'herd','fullHerd','herd');
}
export function motionTraffic(windows){
  const sum=key=>windows.reduce((total,w)=>total+(w[key]??0),0);
  const bytes=sum('move'),legacyBytes=sum('legacyMove'),savedBytes=legacyBytes-bytes;
  return {bytes,legacyBytes,savedBytes,savedPct:legacyBytes?round(100*savedBytes/legacyBytes):0,
    frames:sum('moveFrames'),compactFrames:sum('compactFrames'),updates:sum('moveUpdates')};
}
async function stage(n,seconds,enabled,care,size,detail,dropDelta,pickup,motionDelta,herdDelta,scenario){
  const dir=mkdtempSync(join(tmpdir(),'feed-pets-')),path=join(dir,'world.sqlite');
  const child=fork(new URL(import.meta.url),[path,String(n),care?'care':'basic',String(size),scenario??'']);
  const done=once(child,'exit');
  try{
    const receive=()=>new Promise((resolve,reject)=>{
      function cleanup(){child.off('message',message);child.off('exit',exit)}
      function message(value){cleanup();resolve(value)}
      function exit(){cleanup();reject(Error('Server stopped'))}
      child.once('exit',exit);child.once('message',message);
    });
    const {port,ids}=await receive();
    const bots=ids.map((id,i)=>{
      const bot={...id,i,pickup,seq:0,fx:0,uses:0,cycles:0,moves:undefined,
        active:0,casts:0,playerHits:0,petHits:0,doses:0,bag:-1,social:-1,market:-1};
      bot.stream=receiver(detail?moves=>{bot.moves=moves}:undefined);
      return bot;
    });
    const profile=scenario?worldClients(scenario,port,bots):null;
    const times=[],errors={},monsters=new Set();
    const windows=[];
    let failed=0,inBytes=0,outBytes=0,teamBytes=0,teamFrames=0,pickupAttempts=0,pickupSuccesses=0;
    async function play(bot,until,measure){
      await sleep(bot.i*80/n);
      while(performance.now()<until){
        const start=performance.now();
        try{
          const query='sync?frame='+bot.stream.ack+'&bag='+bot.bag+'&social='+bot.social+'&market='+bot.market+
            (dropDelta?'&dropDelta=1':'')+(motionDelta?'&motionDelta=1':'')+(herdDelta?'&herdDelta=1':'');
          const cmd=command(bot,enabled);
          if(measure&&cmd.inventory)pickupAttempts++;
          const {data,bytes,sent}=profile?await profile.sync(bot,query,cmd):await api(port,query,bot.token,cmd);
          if(detail)bot.moves=undefined;
          const s=bot.stream.read(data);
          const latency=performance.now()-start;
          observe(bot,s,enabled,measure);
          profile?.observe(bot,s,data,latency);
          if(pickup){
            // Count only takes confirmed by a previously visible item entering this bag.
            if(measure&&cmd.inventory&&s.bag?.slots.some(item=>item&&bot.drops?.some(d=>d.id===item.id)))pickupSuccesses++;
            bot.drops=s.drops;
          }
          for(const [id] of s.herd??[])monsters.add(id);
          if(measure){
            times.push(latency);
            inBytes+=sent;outBytes+=bytes;
            if(detail){
              const index=Math.floor((start-(until-seconds*1000))/30000);
              const bucket=windows[index]??={start:index*30,cycles:0,outBytes:0};
              measureFields(bucket,data,bytes,s.drops,bot.moves,s.herd);
            }
            if(data.set?.team){
              teamBytes+=Buffer.byteLength(JSON.stringify(data.set.team));
              teamFrames++;
            }
          }
        }catch(e){
          failed++;
          errors[e.message]=(errors[e.message]??0)+1;
        }
        await sleep(80);
      }
    }
    async function run(length,measure){
      const until=performance.now()+length*1000;
      const work=()=>Promise.all(bots.map(bot=>play(bot,until,measure)));
      if(profile)await profile.run(measure,work);else await work();
    }
    await run(warmup,false);
    const ready=receive();child.send('start');await ready;
    const stop=meter(),start=performance.now();
    await run(seconds,true);
    const elapsed=(performance.now()-start)/1000,clients=stop();
    const report=receive();child.send('end');
    const server=await report;
    if(!times.length)throw Error('No valid syncs');
    times.sort((a,b)=>a-b);
    const pct=q=>round(times[Math.ceil(q*times.length)-1]);
    const sum=key=>bots.reduce((s,b)=>s+b[key],0);
    const castsBySpecies={};
    for(const b of bots)castsBySpecies[b.species]=(castsBySpecies[b.species]??0)+b.casts;
    const world=profile?.summary(elapsed);
    if(world){inBytes+=world.extra.inBytes;outBytes+=world.extra.outBytes}
    const result={n,enabled,care,size,detail,dropDelta,motionDelta,herdDelta,pickup,pickupInterval:pickup?pickupInterval:null,
      pickupAttempts,pickupSuccesses,seconds:round(elapsed),cycles:times.length,failed,errors,
      entered:bots.filter(b=>b.entered).length,monsters:monsters.size,
      combat:{playerHits:sum('playerHits'),petHits:sum('petHits'),casts:sum('casts'),castsBySpecies,
        doses:sum('doses'),recovering:bots.filter(b=>b.neededRecovery).length,
        playerHitters:bots.filter(b=>b.playerHits).length,petHitters:bots.filter(b=>b.petHits).length,
        activeSamples:sum('active'),activeOwners:bots.filter(b=>b.active===b.cycles&&b.cycles).length},
      minHz:round(Math.min(...bots.map(b=>b.cycles))/elapsed),p50:pct(.5),p95:pct(.95),p99:pct(.99),
      inBytes,outBytes,teamBytes,teamFrames,bytesPerCycle:round((outBytes-(world?.extra.outBytes??0))/times.length),
      outboundMbps:round(outBytes*8/elapsed/1e6),inboundMbps:round(inBytes*8/elapsed/1e6),
      server,clients,world,...(detail?{windows,dropTraffic:dropTraffic(windows),motionTraffic:motionTraffic(windows),herdTraffic:herdTraffic(windows)}:{}),...audit(path)};
    result.checks=checks(result);
    if(world)result.checks=combinedChecks(result);
    result.pass=Object.values(result.checks).every(Boolean);
    return result;
  }finally{
    child.kill();await done;rmSync(dir,{recursive:true,force:true});
  }
}
if(import.meta.main){
  if(process.send)host(process.argv[2],Number(process.argv[3]),(hero,i,db)=>prepare(hero,i,db,process.argv[4]==='care',Number(process.argv[5]??4)),process.argv[6]?arrivalProbe(process.argv[6]):undefined);
  else{
    const args=process.argv.slice(2),flags=args.filter(arg=>arg.startsWith('--')),pos=args.filter(arg=>!arg.startsWith('--'));
    const n=Number(pos[0]??12),seconds=Number(pos[1]??30);
    const order=(pos[2]??'off,on').split(','),profile=pos[3]??'basic';
    const size=Number(pos[4]??4),care=profile==='care',detail=flags.includes('--breakdown');
    const dropDelta=!flags.includes('--full-drops'),pickup=flags.includes('--pickup');
    const motionDelta=!flags.includes('--legacy-moves'),herdDelta=!flags.includes('--full-herd');
    const modes=flags.filter(x=>x.startsWith('--world='));
    const scenario=modes[0]?.slice(8);
    if(modes.length&&(modes.length>1||!scenarios.includes(scenario)||!pickup||!dropDelta||!motionDelta||order.some(x=>x!=='on')))
      throw Error('Use on with --pickup and --world='+scenarios.join('|'));
    if(pos.length>5||flags.some(flag=>flag!==modes[0]&&!['--breakdown','--full-drops','--pickup','--legacy-moves','--full-herd'].includes(flag))||
      !['basic','care'].includes(profile)||!Number.isInteger(size)||size<4||size>100||
      !Number.isInteger(n)||n<12||n>150||!Number.isInteger(seconds)||seconds<5||seconds>600||
      order.length>4||order.some(s=>!['on','off'].includes(s)))throw Error('Expected 12–150 players, 5–600 seconds, comma-separated off/on, basic or care, 4–100 pets');
    console.log(JSON.stringify({cpu:cpus()[0].model,logical:availableParallelism(),ramMiB:round(totalmem()/mib),
      node:process.version,scenario,warmup,n,seconds,order,care,size,detail,dropDelta,motionDelta,herdDelta,pickup,pickupInterval:pickup?pickupInterval:null}));
    for(const value of order){
      const result=await stage(n,seconds,value==='on',care,size,detail,dropDelta,pickup,motionDelta,herdDelta,scenario);
      console.log(JSON.stringify(result));
      if(!result.pass)process.exitCode=1;
    }
  }
}
