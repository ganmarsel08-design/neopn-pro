"""Печать листов всей смены, перенесённая масса, печать с замечаниями, интервал врача. Синтетические данные."""
from playwright.sync_api import sync_playwright
from pathlib import Path
from shutil import which
import os, subprocess, time
H=Path(os.getenv('NEOPN_HTML') or Path(__file__).resolve().parents[1]/'NeoPN_Pro.html').resolve()
SHOT=os.getenv('SHOT_DIR')
FILL="""(list)=>{for(const [b,f,naz] of list){$('bed').value=b;bedOpen(b);
  for(const [k,v] of Object.entries({bd:'2026-12-14',weight:1500,bw:1450,total:140,enteral:48,milk:'Гр.молоко',ga:32,gad:1,access:'central',...f}))$(k).value=v;
  autoDol();for(const id of naz||[])document.querySelector('[data-naz='+id+']').checked=true;
  $('weight').dispatchEvent(new Event('input',{bubbles:true}));bedSave()}}"""
with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH'))
    p=b.new_page(viewport={'width':1440,'height':940},device_scale_factor=2 if SHOT else 1);p.set_default_timeout(8000);errors=[];msgs=[]
    p.on('pageerror',lambda e:errors.append(str(e)));p.on('dialog',lambda d:(msgs.append(d.message),d.accept()))
    p.clock.install(time='2026-12-20T06:00:00Z');p.goto(H.as_uri());ev=p.evaluate
    ev("()=>{window.printed=[];window.print=()=>{printed.push({mode:document.body.className,pages:[...document.querySelectorAll('#shift-sheets .ss-rx')].map(e=>e.dataset.bed+'|'+e.querySelector('[data-c=H2]').textContent),mon:document.querySelectorAll('#shift-sheets .ss-mon').length,one:$('prn-sheet').textContent});dispatchEvent(new Event('afterprint'))}}")
    ev(FILL,[['1',{'name':'Синтетика Один','card':'T-1'},['genta','ampi']],['5',{'name':'Синтетика Пять','card':'T-5','weight':1720}],
             ['9',{'name':'Синтетика Девять','card':'T-9','access':'unknown'}],['12',{'name':'Синтетика Двенадцать','card':'T-12','weight':''}]])
    hist=lambda k:ev("b=>histGet(b)?.days",k)
    assert hist('1')['2026-12-20']['w']==1500
    # ── перенос: масса прошлой смены подписана днём взвешивания и не считается сегодняшней
    p.clock.fast_forward(24*3600*1000);p.wait_for_function("()=>today()==='2026-12-21'")
    ev("()=>{$('bed').value='5';bedOpen('5');show('calc')}")
    assert ev("[weightFrom,$('weight').value,$('weight-from').hidden,$('weight-day').textContent]")==['2026-12-20','1720',False,'от 20.12']
    assert 'Масса от 20.12' in p.inner_text('#np-card') and 'Масса сегодня' not in p.inner_text('#np-card')
    if SHOT:p.screenshot(path=SHOT+'/weight.png')
    ev("()=>{$('total').value='145';$('total').dispatchEvent(new Event('input',{bubbles:true}));bedSave()}")
    assert hist('5')['2026-12-21']=={'w':None,'t':145} and ev("sheetReady")
    p.click('#weight-same');p.wait_for_timeout(400)
    assert ev("[weightFrom,$('weight-from').hidden]")==['',True] and hist('5')['2026-12-21']['w']==1720 and 'Масса сегодня' in p.inner_text('#np-card')
    ev("()=>{$('bed').value='1';bedOpen('1')}");assert ev("weightFrom")=='2026-12-20'
    p.fill('#weight','1540');assert ev("weightFrom")=='' and p.locator('#weight-from').is_hidden();ev("bedSave()")
    assert hist('1')['2026-12-21']['w']==1540
    # ── интервал: врач капает гентамицин раз в 24 ч
    note=lambda:ev("()=>{const x=ordLast.list.find(q=>q.key==='naz:genta');return {w:timeWarning(x),d:x.dose,c:ordSchedule(x),ml:x.dayMl}}")
    g0=note();assert 'каждые 36 ч' in g0['d'] or 'каждые 48 ч' in g0['d'],g0
    ev("()=>{clocks['naz:genta']=['10:00'];render();bedSave()}")
    sel=p.locator('#ords [data-interval="naz:genta"]');sel.select_option('24');p.wait_for_timeout(400)
    g=note();assert g['w']=='' and 'каждые 24 ч' in g['d'] and g['ml']==g0['ml'],g
    assert ev("bedGet('1').intervals")=={'naz:genta':24} and p.locator('#ords [data-interval="naz:ampi"]').count()==0
    assert 'каждые' not in ev("calcSheet.textContent")
    # ── список листов смены
    ev("show('shift')");p.click('#sheets-open')
    row=lambda k:p.locator(f'#sheets-dlg .ss-row:has([data-ss="{k}"])')
    t={k:row(k).inner_text() for k in ('1','5','9','12')}
    assert 'Сверьте перенос с 20.12' in t['1'] and 'Есть замечания' in t['9'] and 'Не печатается' in t['12'] and row('12').locator('input').is_disabled(),t
    assert ev("bedCur")=='1' and p.locator('#ss-go').is_disabled() and p.locator('#sheets-dlg input[data-ss]:checked').count()==0
    p.click('[data-ss-all]');assert p.inner_text('#ss-go')=='Печать · 2' and not row('9').locator('input').is_checked()
    if SHOT:p.locator('#sheets-dlg').screenshot(path=SHOT+'/sheets.png')
    ev("document.querySelector('#ss-go').click()");assert ev("printed.length")==0   # только нажатие врача
    row('9').locator('input').check();p.click('#ss-go')
    r=ev("printed.at(-1)");assert r['pages']==['1|Синтетика Один','5|Синтетика Пять','9|Синтетика Девять'] and r['mon']==3 and 'sheets-mode' in r['mode'] and 'noprint-all' not in r['mode'],r
    assert ev("['1','5','9','12'].map(b=>bedGet(b).carryFrom)")==['','','','2026-12-20'] and ev("bedCur")=='1' and ev("$('shift-sheets').children.length")==0
    assert ev("daysGet('9').days['2026-12-21'].carryFrom")=='' and ev("daysGet('9').days['2026-12-20'].carryFrom")==''
    # повторно: теперь листы готовы и отмечены сами; масса, перенесённая с 20.12, подписана
    p.click('#sheets-open');assert 'Готов' in row('1').inner_text() and 'Готов' in row('5').inner_text() and 'от 20.12' in row('9').inner_text() and p.inner_text('#ss-go')=='Печать · 2'
    # карта изменилась в другой вкладке: не печатается ничего
    ev("()=>{const x=bedGet('5');x.f.total='150';localStorage.setItem(bedKey('5'),JSON.stringify(x))}");p.click('#ss-go')
    assert ev("printed.length")==1 and 'койки 5' in p.inner_text('#ss-note');p.click('[data-ss-close]')
    # ручные правки листа открытой карты сохраняются и печатаются
    ev("()=>{$('bed').value='1';bedOpen('1');show('calc')}");p.locator('#prn-sheet td[data-c=H2]').fill('Синтетика Правка')
    ev("show('shift')");p.click('#sheets-open');assert 'ручными правками' in row('1').inner_text();p.click('#ss-go')
    assert ev("printed.at(-1).pages[0]")=='1|Синтетика Правка' and ev("prnEd")==1 and ev("$('prn-sheet').querySelector('[data-c=H2]').textContent")=='Синтетика Правка'
    # страницы на бумаге: лист назначений + мониторинг на каждого
    if which('pdftotext'):
        ev("()=>{window.print=()=>{window.held=1}}");p.click('#sheets-open');p.click('#ss-go');pdf=p.pdf(prefer_css_page_size=True)
        pages=subprocess.run(['pdftotext','-layout','-','-'],input=pdf,stdout=subprocess.PIPE,check=True).stdout.decode().split('\f')[:-1]
        assert len(pages)==4 and 'T-1' in pages[0] and 'T-5' in pages[2] and 'T-5' not in pages[0],[len(pages),[x[:80] for x in pages]]
        if SHOT:Path(SHOT+'/shift.pdf').write_bytes(pdf)
        ev("()=>{dispatchEvent(new Event('afterprint'))}")
    # ── следующий день: интервал 24 ч переносится вместе со временем
    p.clock.fast_forward(24*3600*1000);p.wait_for_function("()=>today()==='2026-12-22'")
    ev("()=>{$('bed').value='1';bedOpen('1');show('calc')}");g=note();assert g['c']==['10:00'] and g['w']=='' and 'каждые 24 ч' in g['d'],g
    sel.select_option('48');assert 'Раньше интервала' in note()['w']
    sel.select_option('');assert ev("Object.keys(intervals).length")==0
    # ── перенесённая карта с замечанием: галочка врача открывает печать
    ev("()=>{$('access').value='unknown';render();show('prn')}")
    assert ev("!!carryFrom") and p.locator('#prn-go').is_disabled() and p.locator('#prn-okl').is_visible()
    if SHOT:p.screenshot(path=SHOT+'/tick.png')
    p.check('#prn-ok');assert p.locator('#prn-go').is_enabled()
    ev("()=>{printed.length=0;window.print=()=>{printed.push(document.body.className);dispatchEvent(new Event('afterprint'))}}");p.click('#prn-go')
    assert ev("printed.length")==1 and ev("carryFrom")=='' and ev("bedGet('1').carryFrom")=='',msgs
    ev("()=>{$('bed').value='12';bedOpen('12');show('prn')}");assert ev("!!carryFrom") and p.locator('#prn-okl').is_hidden() and p.locator('#prn-go').is_disabled()
    # ── карта, перенесённая прежней версией без пометки
    ev("()=>{for(const k of [bedKey('9'),daysKey('9')]){const x=JSON.parse(localStorage.getItem(k));for(const q of x.days?Object.values(x.days):[x]){delete q.weightFrom}localStorage.setItem(k,JSON.stringify(x))}$('bed').value='9';bedOpen('9')}")
    assert ev("weightFrom")=='2026-12-21'
    # ── полная смена, 22 койки
    ev(FILL,[[str(i),{'name':f'Синтетика {i}','card':f'F-{i}','weight':1000+20*i},['ampi']] for i in range(1,23)])
    ev("show('shift')");t0=time.time();p.click('#sheets-open');p.wait_for_selector('#ss-go');dt=time.time()-t0
    assert p.locator('#sheets-dlg .ss-row').count()==22 and p.inner_text('#ss-go').startswith('Печать · ')
    ev("()=>{printed.length=0;window.print=()=>{printed.push(document.querySelectorAll('#shift-sheets .ss-rx').length);dispatchEvent(new Event('afterprint'))}}")
    k=int(p.inner_text('#ss-go').split('· ')[1]);t1=time.time();p.click('#ss-go');assert ev("printed[0]")==k
    if SHOT:ev("show('shift')");p.screenshot(path=SHOT+'/shiftview.png')
    assert not errors,errors
    print(f'OK · shift print: list {dt:.1f}s, print {time.time()-t1:.1f}s, {k} sheets; carried weight, tick on carried card, own interval');b.close()
