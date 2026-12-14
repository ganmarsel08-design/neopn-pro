"""Два врача, сервер и единственный переход смены без вмешательства. Синтетические записи."""
import json, subprocess, tempfile, os, shutil, urllib.request, urllib.error
from pathlib import Path
from playwright.sync_api import sync_playwright

with tempfile.TemporaryDirectory() as d, sync_playwright() as pw:
 root=Path(d)
 for f in ('rollover.cjs','index.html','ward.html','shell.js','ward.js'):
  shutil.copyfile(f,root/f)
 # Only the disposable server reads the test clock. Production API has no date override.
 (root/'server.cjs').write_text(Path('server.cjs').read_text().replace('new Date(Date.now()-9*3600000)',"new Date(Date.parse(fs.readFileSync('clock','utf8'))-9*3600000)"))
 clock=root/'clock'
 clock.write_text('2026-12-14T03:55:00Z')
 tmp=subprocess.check_output(['node','server.cjs','init'],cwd=d,text=True).split()[-1]
 proc=subprocess.Popen(['node','server.cjs'],cwd=d,env={**os.environ,'NEOPN_PORT':'18788'},stdout=subprocess.PIPE)
 try:
  base=proc.stdout.readline().decode().strip()
  def api(op,body,token=''):
   r=urllib.request.Request(base+'/api/'+op,data=json.dumps(body).encode(),headers={'Origin':base,'Content-Type':'application/json','Authorization':'Bearer '+token})
   try:
    with urllib.request.urlopen(r) as a:return json.load(a)
   except urllib.error.HTTPError as e:return e.code
  def login(pw):return api('login',{'login':'admin','password':pw})['token']
  password='Synthetic-20261214!'
  assert api('password',{'password':password},login(tmp))=={}
  t=login(password)
  old='2026-12-13'
  def seed(b):
   x={'day':old,'v':4,'canSign':True,'access':'central','f':{'name':'Тест','card':str(b),'dol':'4','weight':'1350','total':'120','ga':'30'},'naz':{'ampi':{'on':True}},'clocks':{'naz:ampi':['10:00','22:00']},'records':[{'state':'ok','key':'naz:ampi','name':'Тест','dose':'тест','route':'в/в','schedule':['10:00','22:00']}]}
   return dict(id=b,rev=0,parts=[json.dumps(x),json.dumps({'card':str(b),'days':{old:x}}),None])
  assert len(api('sync',dict(known={},changes=[seed(i) for i in range(1,23)]),t)['rows'])==22
  assert api('sign',dict(id=1,rev=1),t)['rev']==2
  assert len(api('nurse',{},t))==1
  browser=pw.chromium.launch(executable_path=os.environ['CHROMIUM_PATH'])
  pages=[];errors=[]
  for i in range(2):
   p=browser.new_page(viewport={'width':1450,'height':910})
   p.set_default_timeout(9500)
   p.on('pageerror',lambda e:errors.append(str(e)))
   p.clock.install(time='2026-12-14T03:55:00Z')
   p.goto(base)
   p.fill('#user','admin');p.fill('#pw',password);p.click('#enter')
   frame=p.frame_locator('#app')
   frame.locator('[data-cot="1"]').click()
   assert frame.locator('#dol').input_value()=='4'
   pages.append((p,frame))
  clock.write_text('2026-12-14T04:01:00Z')
  for p,frame in pages:p.clock.fast_forward(360000)
  for p,frame in pages:
   frame.locator('#carry-label').wait_for()
   assert frame.locator('#dol').input_value()=='5'
   assert frame.locator('#ords [data-clock]').last.input_value()=='22:00'
   assert not p.is_visible('#block')
  assert api('nurse',{},t)==[]
  assert api('sign',dict(id=1,rev=3),t)==400
  rows=api('sync',dict(known={},changes=[]),t)['rows']
  assert len(rows)==22 and all(r['rev']==(3 if r['id']==1 else 2) for r in rows)
  for row in rows:
   x,h=map(json.loads,row['parts'][:2])
   assert not x['canSign'] and x['autoDraft'] and x['day']=='2026-12-14' and x['f']['dol']=='5'
   assert h['days'][old]['f']['dol']=='4'
  assert not errors,errors
  print('OK · 22 network drafts, 2 simultaneous views, prior publication not renewed, archives unchanged')
  browser.close()
 finally:
  proc.terminate();proc.wait()
