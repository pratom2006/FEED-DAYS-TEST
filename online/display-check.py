from playwright.sync_api import sync_playwright
import subprocess,sys,json,os
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=os.getenv('CHROMIUM_BIN'),args=['--no-sandbox','--disable-gpu','--no-zygote','--disable-dev-shm-usage'])
 for folder in sys.argv[1:] or ['.']:
  proc=subprocess.Popen(['node','--input-type=module','-e',"import {createServer} from './server.mjs';const s=createServer().listen(0,'127.0.0.1',()=>console.log(s.address().port))"],cwd=folder,stdout=subprocess.PIPE,text=True)
  try:
   port=int(proc.stdout.readline())
   for w,h in [(1024,768),(844,390)]:
    p=b.new_page(viewport={'width':w,'height':h},has_touch=True)
    errors=[]
    p.on('pageerror',lambda e:errors.append(e.stack))
    p.add_init_script("""window.n={frames:0,sync:0,writes:0,ids:{}};const f=fetch;window.fetch=(u,...a)=>{if(u.startsWith('/api/sync'))n.sync++;return f(u,...a)};
    const proto=CanvasRenderingContext2D.prototype,save=proto.save;proto.save=function(...args){if(this.canvas.id==='map')n.frames++;return save.apply(this,args)};""")
    p.goto('http://127.0.0.1:'+str(port));p.set_default_timeout(5500)
    p.fill('#login','test'+str(w));p.fill('#pass','test-only')
    p.tap('#authToggle');p.tap('[value=register]');p.tap('#grid button');p.fill('#hero','ปุกปุย');p.tap('#make button');p.tap('#grid button')
    p.locator('#area').filter(has_text='เมือง').wait_for()
    p.evaluate("""new MutationObserver(ms=>{n.writes+=ms.length;for(const m of ms){const k=m.target.id+'.'+m.attributeName;n.ids[k]=(n.ids[k]||0)+1}}).observe(document.querySelector('#game'),{attributes:true,childList:true,subtree:true})""")
    def measure(label):
     p.wait_for_timeout(450);p.evaluate("window.n={frames:0,sync:0,writes:0,ids:{}}");p.wait_for_timeout(2000)
     data=p.evaluate('n');print(w,label,json.dumps(data),flush=True)
     if label=='hidden':assert not data['frames'] and not data['sync']
     else:
      assert data['sync']>0
      # Live ping changes independently of the world. Check its bounded
      # indicator separately, keeping the map and the gate layer idle.
      network={'pingValue.null','pingKey.data-speed'}
      assert all(data['ids'].get(k,0)<=6 for k in network),data
      world_writes=set(data['ids'])-network
      if label=='town':assert not data['frames'] and not world_writes,data
      else:
       # A wandering slime can move in and out of attack range. Each
       # range update must change the label and title together, at most once per sync.
       reach={'attack.data-range','attack.data-blocked-by','attack.aria-label','attack.title'}
       counts={data['ids'].get(k,0) for k in reach}
       assert len(counts)==1 and max(counts)<=data['sync']+1,data
       assert data['frames']>0 and world_writes-reach<={'bossInfo.null'},data
    p.locator('#townGates .townGate').nth(1).wait_for()
    measure('town')
    p.tap('.townGate[data-map="meadow"] span')
    p.locator('#area').filter(has_text='ทุ่งแสงจันทร์').wait_for()
    assert not p.locator('#townGates').is_visible()
    # Let the server's arrival message expire before measuring idle DOM writes.
    # Its four mirrors clear together, sometimes inside the two-second sample.
    p.locator('#notice:empty').wait_for(state='attached')
    measure('meadow')
    p.evaluate("""Object.defineProperty(document,'hidden',{configurable:true,value:true});document.dispatchEvent(new Event('visibilitychange'))""")
    measure('hidden')
    p.evaluate("delete document.hidden;document.dispatchEvent(new Event('visibilitychange'))")
    for attempt in range(50):
     if p.evaluate('n.sync>0&&n.frames>0'):break
     p.wait_for_timeout(100)
    else:raise AssertionError('Game did not resume')
    assert not errors,errors
    p.close()
  finally:proc.terminate();proc.wait()
 b.close()
