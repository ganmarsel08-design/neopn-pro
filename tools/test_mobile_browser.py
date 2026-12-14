"""Mobile card navigation, early orders and calendar dates. Synthetic patients only."""
from playwright.sync_api import sync_playwright
from pathlib import Path
import os

with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH'))
 p=b.new_page(viewport={'width':360,'height':800},is_mobile=True,has_touch=True,timezone_id='UTC')
 p.set_default_timeout(5000)
 errors=[]
 p.on('pageerror',lambda e:errors.append(e.stack))
 allow_full_day = False
 def handle_prompt(d):
  if allow_full_day and d.type=='confirm' and 'Перейти на полные сутки' in d.message:
   d.accept()
  else:
   d.dismiss()
 p.on('dialog',handle_prompt)
 p.clock.install(time='2026-12-14T02:00:00Z')
 p.goto((Path(__file__).resolve().parents[1]/'NeoPN_Pro.html').as_uri())
 ev=p.evaluate
 assert p.is_visible('#mobile-cards') and p.is_disabled('#card-next'),errors
 for k in ('2','8','22'):
  p.select_option('#bed',k)
  for key,value in dict(name='Тест '+k,card='T-'+k,bd='2026-12-12',ga='33',bw='1800',weight='1800',total='140').items():
   p.fill('#'+key,value)
  p.select_option('#access','central')
  ev('bedSave()')
 assert ev("today()==='2026-12-14'&&$('date').value===today()&&$('dol').value==='3'"),errors
 p.fill('#weight','1812')
 p.tap('#card-next')
 assert ev("bedCur==='2'&&$('name').value==='Тест 2'&&$('weight').value==='1800'")
 p.tap('#card-prev')
 assert ev("bedCur==='22'&&$('weight').value==='1812'")
 p.select_option('#card-jump','8')
 assert 'Тест 8' in p.inner_text('#card-caption')
 p.evaluate("window.scrollTo(0,1300)")
 assert p.locator('#mobile-cards').bounding_box()['y']==0
 p.tap('#card-prev')
 assert ev("bedCur==='2'")
 p.tap('#kos > summary')
 p.select_option('#gas-kind','Артериальная')
 p.fill('#gas-time','2026-12-14T06:45')
 p.fill('#gas-na','130')
 p.tap('#card-next')
 assert ev("bedCur==='2'&&$('gas-na').value==='130'")
 p.tap('#gas-save')
 assert ev('samples.length===1'),p.inner_text('#gas-msg')
 p.tap('#card-next')
 assert ev("bedCur==='8'&&!samples.length")
 p.set_viewport_size({'width':390,'height':844})
 p.evaluate('scrollTo(0,0)')
 if os.getenv('SNAP_MOBILE'):p.screenshot(path='/tmp/mobile14.png')
 assert not p.is_visible('#view-naz') and not p.is_visible('#prnpc')
 p.tap('[data-g="drugs"]')
 assert p.is_visible('#view-naz') and not p.is_visible('#inputs')
 assert not p.is_visible('#nz-v-ampi')
 p.tap('#nz-r-ampi .med-more')
 assert p.is_visible('#nz-v-ampi') and not p.is_checked('[data-naz="ampi"]')
 p.tap('[data-k="ino"]')
 assert p.is_visible('#view-ino') and not p.is_visible('#view-naz')
 p.tap('[data-k="naz"]')
 p.tap('#card-next')
 assert ev("bedCur==='22'")
 p.tap('[data-g="calc"]')
 p.fill('#admit','06:30')
 assert ev("$('date').value===today()&&last.r.periodMin===150")
 p.tap('#full-day')
 assert ev("last.r.periodMin===150 && $('admit').value==='06:30'")
 allow_full_day = True
 p.tap('#full-day')
 allow_full_day = False
 assert ev("last.r.periodMin===1440")
 p.clock.fast_forward(500)
 assert ev("daysGet(bedCur).nights[today()].admitTime==='06:30'")
 p.tap('[data-jump="add-meds"]')
 assert p.is_visible('#extra-search')
 p.fill('#extra-search','Ампициллин')
 p.tap('#med-hits button:first-child')
 assert p.is_visible('#nz-v-ampi') and not p.is_checked('[data-naz="ampi"]')
 p.check('[data-naz="ampi"]')
 assert p.is_visible('#nz-s-ampi')
 p.tap('[data-g="calc"]')
 p.fill('#ords [data-clock]','07:30')
 p.tap('#weight')
 assert ev("printOk&&bedSave()"),p.inner_text('#msgs')
 p.clock.fast_forward(3*3600000)
 assert ev("ordLast.list[0].clock==='07:30'&&printOk")
 assert ev("today()==='2026-12-14'&&!carryFrom&&$('weight').value==='1812'")
 p.clock.fast_forward(14*3600000)
 assert ev("today()==='2026-12-15'&&carryFrom==='2026-12-14'&&$('dol').value==='4'")
 p.select_option('#bedday','2026-12-14')
 p.tap('#card-next')
 assert ev("bedCur==='2'&&bedView==='2026-12-14'&&samples.length===1")
 p.tap('[data-g="shift"]')
 assert not p.is_visible('#mobile-cards')
 for width in (320,360,390,430):
  p.set_viewport_size({'width':width,'height':844})
  for pane in ('calc','naz','ino','shift'):
   ev('pane=>show(pane)',pane)
   assert ev('document.body.scrollWidth<=innerWidth'),(width,pane)
 assert not errors,errors
 print('OK · mobile cards, draft edits, early KOS, 09:00 unchanged, midnight, archive')
 b.close()
