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
    p.wait_for_function("document.querySelector('#area').textContent==='เมือง'")
    p.evaluate("""new MutationObserver(ms=>{n.writes+=ms.length;for(const m of ms){const k=m.target.id+'.'+m.attributeName;n.ids[k]=(n.ids[k]||0)+1}}).observe(document.querySelector('#game'),{attributes:true,childList:true,subtree:true})""")
    def measure(label):
     p.wait_for_timeout(450);p.evaluate("window.n={frames:0,sync:0,writes:0,ids:{}}");p.wait_for_timeout(2000)
     data=p.evaluate('n');print(w,label,json.dumps(data),flush=True)
     if label=='hidden':assert not data['frames'] and not data['sync']
     else:
      assert data['sync']>0
      if label=='town':assert data['writes']==0,data
      else:assert data['frames']>0 and set(data['ids'])<={'bossInfo.null'},data
    measure('town')
    p.tap('#meadow');p.wait_for_function("document.querySelector('#area').textContent==='ทุ่งแสงจันทร์'")
    measure('meadow')
    p.evaluate("""Object.defineProperty(document,'hidden',{configurable:true,value:true});document.dispatchEvent(new Event('visibilitychange'))""")
    measure('hidden')
    p.evaluate("delete document.hidden;document.dispatchEvent(new Event('visibilitychange'))")
    p.wait_for_function('n.sync>0&&n.frames>0');assert not errors,errors
    p.close()
  finally:proc.terminate();proc.wait()
 b.close()
