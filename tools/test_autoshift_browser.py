"""Автоперенос без открытия карт, переход года, повторный запуск, архив и изоляция коек."""
from playwright.sync_api import sync_playwright
from pathlib import Path
import os

with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH'))
 p=b.new_page(viewport={'width':1380,'height':900})
 p.set_default_timeout(5000)
 errors=[]
 p.on('pageerror',lambda e:errors.append(e.stack))
 p.on('dialog',lambda d:d.accept())
 p.clock.install(time='2026-12-30T18:55:00Z')
 p.goto((Path(__file__).resolve().parents[1]/'NeoPN_Pro.html').as_uri())
 ev=p.evaluate
 ev("""()=>{
  for(const b of bedIds){
   const x={v:4,day:today(),f:{card:'TEST-'+b,name:'Тест '+b,bd:'2026-12-24',ga:'31',dol:'7',weight:'1200',total:'145',enteral:'56',milk:'Гр.молоко'},
     naz:{ampi:{on:true}},records:[{name:'Ампициллин',key:'naz:ampi',dose:'Тест',state:'ok',schedule:['11:00','23:00']}],
     clocks:{'naz:ampi':['11:00','23:00']},stp:{mlNa:'1.2'},access:'central',manual:[],advanced:[],ino:{},inf:[],feedInputs:Array(8).fill('7'),samples:[{dt:'2026-12-30T11:00',kind:'Венозная',vals:{ph:7.31}}],canSign:true};
   localStorage.setItem(bedKey(b),JSON.stringify(x));
   daysRec(b,x,x.day,false)
  }
  show('shift')
 }""")
 assert ev("bedCur===''&&today()==='2026-12-30'")
 p.clock.fast_forward(5*60*1000)
 p.wait_for_function("()=>today()==='2026-12-31'")
 assert ev("""bedIds.every(b=>{
   const x=bedGet(b),a=daysGet(b).days;
   return x.day===today() && x.f.card==='TEST-'+b&&x.autoDraft&&!x.canSign&&x.f.dol==='8'&&
      x.carryFrom==='2026-12-30'&&x.samples.length===0&&x.clocks['naz:ampi'].length===2&&
      a['2026-12-30'].samples.length===1&&a[today()].f.enteral==='56';
 })"""),errors
 assert p.inner_text('#ward-count')=='22 / 22'
 assert p.inner_text('#shift').count('Черновик')==22
 p.click('[data-pick="22"]')
 p.click('.d-open')
 assert ev("!printOk&&last.r.entMl===56&&$('mlNa').value==='1.2'&&ordLast.list[0].clock==='11:00'")
 assert 'Было' in p.inner_text('#ords')
 p.fill('#total','158')
 ev("bedSave();bedDel('2');localStorage.removeItem('neopn.bedSel')")
 p.goto('about:blank')
 p.clock.fast_forward(86400000)
 p.goto((Path(__file__).resolve().parents[1]/'NeoPN_Pro.html').as_uri())
 assert ev("""today()==='2027-01-01'&&!bedGet('2')&&bedGet('22').f.total==='158'&&bedGet('21').f.total==='145'&&
 bedGet('22').f.dol==='9'&&bedGet('1').f.dol==='9'&&daysGet('22').days['2026-12-30'].f.total==='145'"""),errors
 before=ev("bedBundle('22')")
 p.reload()
 assert ev("bedBundle('22')")==before
 p.click('[data-cot="22"]')
 assert p.input_value('#total')=='158'
 assert p.locator('#check-carry').count()==0
 ev("window.print=()=>window.dispatchEvent(new Event('afterprint'))")
 p.click('#edit-print')
 assert ev('printOk&&!bedGet(22).carryFrom')
 p.reload()
 p.wait_for_function('()=>bedCur==="22"')
 assert ev("!carryFrom&&printOk")
 p.click('#daydel')
 p.reload()
 assert ev("bedGet(22).day==='2026-12-31'&&!daysGet(22).days[today()]")
 assert not errors,errors
 print('OK · 22 beds, no manual clicks, new year, archived labs, editing, existing records, deletion')
 b.close()
