"""Гентамицин 1 раз в 48 ч при смене суток и напоминание о прошлом введении. Синтетические данные."""
from playwright.sync_api import sync_playwright
from pathlib import Path
import os
H=os.getenv('NEOPN_HTML') or str(Path(__file__).resolve().parents[1]/'NeoPN_Pro.html')
with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH'));p=b.new_page(viewport={'width':1440,'height':940});errors=[]
    p.on('pageerror',lambda e:errors.append(str(e)));p.on('dialog',lambda d:d.accept())
    p.clock.install(time='2026-12-20T06:00:00Z');p.goto('file://'+H);p.click('[data-cot="1"]')
    p.evaluate("""()=>{for(const [k,v] of Object.entries({name:'Синтетика',card:'X1',bd:'2026-12-18',weight:900,bw:930,total:110,enteral:16,milk:'Гр.молоко',ga:28,gad:0,access:'central'}))$(k).value=v;autoDol();
      for(const id of ['genta','caf'])document.querySelector('[data-naz='+id+']').checked=true;clocks['naz:genta']=['10:00'];clocks['naz:caf']=['11:00'];render();bedSave()}""")
    row=lambda k:p.evaluate("k=>{const x=ordLast.list.find(q=>q.key===k);return {c:ordSchedule(x),w:timeWarning(x)}}",k)
    assert row('naz:genta')=={'c':['10:00'],'w':''}
    ml=p.evaluate("ordLast.bolusMl")
    p.clock.fast_forward(24*3600*1000);p.wait_for_timeout(300)
    assert p.evaluate("today()")=='2026-12-21'
    g=row('naz:genta');assert g['c']==[] and '20.12 10:00' in g['w'] and '22.12 10:00' in g['w'] and 'введения нет' in g['w'],g
    assert row('naz:caf')['c']==['11:00'] and p.evaluate("ordLast.bolusMl")==ml
    p.evaluate("clocks['naz:genta']=['10:00'];render()");g=row('naz:genta');assert 'Раньше интервала' in g['w'] and '24 ч из 48' in g['w'],g
    p.evaluate("delete clocks['naz:genta'];render();bedSave()")
    p.clock.fast_forward(24*3600*1000);p.wait_for_timeout(300)
    g=row('naz:genta');assert g['c']==[] and 'Срок следующего 22.12 10:00' in g['w'],g
    p.evaluate("clocks['naz:genta']=['10:00'];render()");assert row('naz:genta')['w']==''
    # правка дозы врачом не снимает напоминание
    p.evaluate("delete clocks['naz:genta'];render();editOrder('naz:genta')");p.fill('#ed-dose','5')
    if p.is_visible('#ed-ml'):p.fill('#ed-ml','0.13')
    if p.is_visible('#ed-count'):p.fill('#ed-count','1')
    p.click('#ed-save button[type=submit]');g=p.evaluate("ordLast.list.filter(x=>x.name==='Гентамицин').map(x=>({dose:x.dose,longH:x.longH,w:timeWarning(x)}))")
    assert len(g)==1 and g[0]['dose']=='5 мг' and g[0]['longH']==48 and '20.12 10:00' in g[0]['w'],g
    # другой ребёнок на той же койке: прошлые листы не используются
    p.evaluate("$('card').value='X2';$('name').value='Другой';document.querySelector('[data-naz=genta]').checked=true;render()");assert row('naz:genta')['w']==''
    assert not errors,errors
    print('OK · rare interval: no carried time, last sheet time shown, early dose flagged, other child ignored');b.close()
