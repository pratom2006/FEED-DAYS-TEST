// Loopback only. The measured game server runs in a separate child process.
import {DatabaseSync} from 'node:sqlite';
import {request} from 'node:http';
import {monitorEventLoopDelay} from 'node:perf_hooks';
import {createServer} from './server.mjs';

export const mib=2**20,round=n=>Math.round(n*100)/100;
export function meter(){
  const start=performance.now(),cpu=process.cpuUsage();
  let peak=process.memoryUsage.rss();
  const timer=setInterval(()=>peak=Math.max(peak,process.memoryUsage.rss()),200);
  return ()=>{
    clearInterval(timer);
    const diff=process.cpuUsage(cpu),elapsed=performance.now()-start;
    return {corePct:round((diff.user+diff.system)/elapsed/10),peakMiB:round(Math.max(peak,process.memoryUsage.rss())/mib)};
  };
}
export function host(path,count,prepare,probe){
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
      const extra=prepare(hero,i,db);
      ids.push({...world.join(name,hero,'town'),...extra});
    }
    probe?.attach(world,ids);
  });
  server.listen(0,'127.0.0.1',()=>process.send({port:server.address().port,ids}));
  let stop;
  const lag=monitorEventLoopDelay({resolution:10});
  process.on('message',cmd=>{
    if(cmd==='start'){probe?.start();stop=meter();lag.enable();process.send('started')}
    if(cmd==='end'){
      lag.disable();
      const metrics={...stop(),loopP99ms:round(lag.percentile(99)/1e6),...probe?.finish()};
      // Stop world ticks and close the writer before the parent audits SQLite.
      server.close(()=>process.send(metrics));
    }
  });
  process.on('disconnect',()=>process.exit());
}
export function api(port,path,token,body){
  return new Promise((resolve,reject)=>{
    const payload=body?JSON.stringify(body):undefined;
    const req=request({hostname:'127.0.0.1',port,path:'/api/'+path,method:body?'POST':'GET',
      headers:{authorization:'Bearer '+token,'content-type':'application/json'}},res=>{
      let raw='';res.setEncoding('utf8');res.on('data',s=>raw+=s);res.on('error',reject);
      res.on('end',()=>{
        try{
          if(res.statusCode!==200)throw Error('HTTP '+res.statusCode);
          resolve({data:JSON.parse(raw),bytes:Buffer.byteLength(raw),sent:payload?Buffer.byteLength(payload):0});
        }catch(e){reject(e)}
      });
    });
    req.setTimeout(4000,()=>req.destroy(Error('timeout')));
    req.on('error',reject);req.end(payload);
  });
}
