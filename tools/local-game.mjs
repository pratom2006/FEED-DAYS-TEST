// Disposable development server. Never use hosted configuration, save paths
// or account data from the caller's environment.
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {access,readFile} from 'node:fs/promises';

const args=process.argv.slice(2);
const check=args[0]==='--check';
const port=check?0:Number(args[0]??3000);
if(args.length>1||(!check&&(!Number.isInteger(port)||port<1||port>65535))){
  throw Error('Use npm run dev [-- PORT] or npm run codex:check');
}
if(!process.versions.node.startsWith('24.')||typeof import.meta.main!=='boolean'){
  throw Error('Use an up-to-date Node.js 24.x with import.meta.main and node:sqlite. See .nvmrc');
}

const root=new URL('../',import.meta.url);
const {version}=JSON.parse(await readFile(new URL('package.json',root),'utf8'));
if(check){
  // Presence on disk does not prove what a separate Codex session loaded.
  for(const file of ['AGENTS.md','PROJECT_CONTEXT.md','docs/CODEX.md']){
    assert.ok((await readFile(new URL(file,root),'utf8')).trim(),file+' is empty');
  }
  console.log('FEED DAYS · AGENTS.md, PROJECT_CONTEXT.md and docs/CODEX.md readable (automatic loading not tested)');
  // The solo parity test also supports source-only exports. A working checkout
  // needs the generated browser engine on disk.
  await access(new URL('play/engine.js',root));
}
const {prepareTown}=await import('../online/navigation.mjs');
const {createServer}=await import('../online/server.mjs');
prepareTown();
const server=createServer(':memory:');
let ready=false;
try{
  server.listen(port,'127.0.0.1');
  await once(server,'listening');
  const origin='http://127.0.0.1:'+server.address().port;
  const get=async path=>{
    const res=await fetch(origin+path,{redirect:'error',signal:AbortSignal.timeout(5000)});
    assert.equal(res.status,200,path);
    return res;
  };
  assert.deepEqual(await (await get('/health')).json(),{ok:true,version,mode:'local'});
  if(check){
    assert.match(await (await get('/')).text(),/id="lobby"/);
    const map=await (await get('/town.webp')).arrayBuffer();
    assert.equal(Buffer.from(map).toString('ascii',8,12),'WEBP','Check assets/maps/town-v200.webp');
    console.log('FEED DAYS',version,process.version,'local health, lobby and town map OK');
  }else{
    console.log('FEED DAYS',version,origin,'· temporary game · saves disappear on exit');
  }
  ready=true;
}finally{
  if(check||!ready)server.close();
}
