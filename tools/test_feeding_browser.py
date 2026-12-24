"""Кормление каждые 3 или каждые 2 часа: выбор врача, сетка, лист, история, следующий день, свежий ребёнок, печать смены, телефон."""
from playwright.sync_api import sync_playwright
from pathlib import Path
import os
URL=(Path(__file__).resolve().parents[1]/'NeoPN_Pro.html').as_uri()
TWO=['09:00','11:00','13:00','15:00','17:00','19:00','21:00','23:00','01:00','03:00','05:00','07:00']
THREE=['09:00','12:00','15:00','18:00','21:00','00:00','03:00','06:00']
SHEET="""()=>{const c=k=>calcSheet.querySelector('[data-c="'+k+'"]')?.textContent.trim()||'';
 return [['AG','AI','AK'],['AM','AO','AQ'],['AS','AU','AW']].flatMap(g=>[18,19,20,21].map(r=>g.map(k=>c(k+r)).join(' ').trim()))}"""
def fill(p,vals):
 for i,v in enumerate(vals):p.fill(f'[data-fh="{i}"]',v)
def labels(p):return p.evaluate("[...document.querySelectorAll('#fh .g label')].map(l=>l.textContent.trim())")
def values(p):return p.evaluate("[...document.querySelectorAll('[data-fh]')].map(e=>e.value)")
def card(p,bed,**x):
 v=dict(name='Синтетика '+bed,card='К-'+bed,bd='2026-12-10',ga='30',bw='1600',weight='1530',total='150');v.update(x)
 p.evaluate("b=>{$('bed').value=b;bedOpen(b);show('calc')}",bed)
 for k,q in v.items():p.fill('#'+k,q)
 p.select_option('#access','central');p.select_option('#milk','Гр.молоко')
def reopen(p,bed):p.evaluate("b=>{$('bed').value=b;bedOpen(b);show('calc')}",bed)
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH'))
 p=b.new_page(viewport={'width':1360,'height':850});p.set_default_timeout(4000);errors=[]
 p.on('pageerror',lambda e:errors.append(e.stack));p.on('dialog',lambda d:d.accept())
 p.clock.install(time='2026-12-23T06:00:00Z');p.goto(URL);ev=p.evaluate
 # По умолчанию прежняя сетка на 3 часа.
 card(p,'3');p.click('#enteral')
 assert labels(p)==THREE and p.get_attribute('[data-fe="3"]','aria-pressed')=='true'
 fill(p,['5']*4+['6']*4)
 assert ev("last.r.entMl===44&&printOk")
 before=ev(SHEET);assert before[0]=='9:00 5 мл' and before[7]=='6:00 6 мл' and before[8:]==['']*4,before
 record=ev("(bedSave(),bedGet('3'))");assert 'feedEvery' not in record and len(record['feedInputs'])==8
 # Каждые 2 часа: другие часы, набранное не переезжает в чужие часы, суточный объём остаётся.
 p.click('[data-fe="2"]')
 assert labels(p)==TWO and values(p)==['']*12 and p.input_value('#enteral')=='44'
 assert 'Поровну: 12 × 3,67 мл' in p.inner_text('#fhT')
 s=ev(SHEET);assert all(x.endswith('мл') for x in s) and s[8].startswith('1:00') and s[11].startswith('7:00')
 assert abs(sum(float(x.split()[1].replace(',','.')) for x in s)-44)<1e-9
 fill(p,['5']*4+['6']*4+['6+1','7','7','7,5'])
 assert p.input_value('#enteral') in('72.5','72,5') and ev("last.r.entMl===72.5&&printOk&&!last.r.blocks.length")
 s=ev(SHEET);assert s==['9:00 5 мл','11:00 5 мл','13:00 5 мл','15:00 5 мл','17:00 6 мл','19:00 6 мл','21:00 6 мл','23:00 6 мл','1:00 7 мл','3:00 7 мл','5:00 7 мл','7:00 7,5 мл'],s
 assert ev("""calcSheet.querySelector('[data-c="BC18"]').textContent""")=='2 часа'
 # Туда и обратно: набранное для каждой сетки возвращается вместе со своим итогом.
 p.click('[data-fe="3"]');assert values(p)==['5']*4+['6']*4 and p.input_value('#enteral')=='44' and ev(SHEET)==before
 p.click('[data-fe="2"]');assert values(p)[8]=='6+1' and ev("last.r.entMl")==72.5
 # Врач вписал суточный объём сам: прежние черновики обеих сеток больше не возвращаются.
 p.fill('#enteral','60');assert values(p)==['']*12
 p.click('[data-fe="3"]');assert values(p)==['']*8 and p.input_value('#enteral')=='60'
 p.click('[data-fe="2"]');fill(p,['5']*4+['6']*4+['6+1','7','7','7,5'])
 # Сохранение, другая койка, перезагрузка.
 ev('bedSave()');card(p,'4');assert labels(p)==THREE and values(p)==['']*8 and not p.is_visible('#fh')
 p.click('#enteral');p.click('[data-fe="2"]');p.click('[data-fe="3"]');assert values(p)==['']*8,'объёмы другого ребёнка'
 p.fill('#enteral','40');ev('bedSave()')
 reopen(p,'3');assert labels(p)==TWO and values(p)[11]=='7,5' and p.is_visible('#fh') and ev("last.r.entMl")==72.5
 ev('bedSave()');p.reload();p.wait_for_function("bedCur==='3'")
 assert labels(p)==TWO and values(p)[8]=='6+1' and ev(SHEET)==s and ev("bedGet('3').feedEvery")==2
 # Старый лист без поля — каждые 3 часа.
 reopen(p,'4');assert labels(p)==THREE and ev(SHEET)[0]=='9:00 5 мл'
 # Расписание.
 reopen(p,'3');p.click('#desk-time');rows=p.inner_text('.np-feeds');assert rows.count(' мл')==12 and '7,5 мл' in rows,rows
 ev("show('calc')")
 # Дневник (если он есть в сборке): частота берётся из карты вместе с объёмом, только по кнопке.
 if ev("typeof NeoDiary==='object'"):
  p.click('#ward-diary');p.locator('[data-act="slot"]').first.click();assert 'каждые' not in p.input_value('#dy-text')
  p.click('[data-act="feedFromCard"]');t=p.input_value('#dy-text');assert 'каждые 2 часа (72,5 мл/сут)' in t,t
  ev("show('calc')")
 # Печать: один лист и вся смена дают одну и ту же третью группу кормлений.
 ev("window.print=()=>{};show('shift')");p.click('#sheets-open');p.click('#ss-go')
 pages=ev("""[...document.querySelectorAll('td[data-c="AU21"]')].filter(e=>!calcSheet.contains(e)).map(e=>e.textContent.trim())""");assert '7,5' in pages and '' in pages,pages
 ev("dispatchEvent(new Event('afterprint'))")
 # Следующий день: выбор и объёмы переходят черновиком; прошлый день открывается со своей сеткой.
 p.keyboard.press('Escape');reopen(p,'3');p.clock.fast_forward(24*3600*1000);p.wait_for_timeout(200);p.reload();p.wait_for_function("bedCur==='3'")
 assert ev("today()")=='2026-12-24' and labels(p)==TWO and values(p)[11]=='7,5' and ev("bedGet('3').feedEvery")==2
 p.click('#fh [data-fe="3"]');ev('bedSave()');assert 'feedEvery' not in ev("bedGet('3')")
 ev("dayLoad('2026-12-23')");assert labels(p)==TWO and values(p)[0]=='5'
 ev("dayLoad('')");assert labels(p)==THREE
 # Свежий ребёнок: до поступления ячейки закрыты, первое кормление в ближайший час выбранной сетки.
 card(p,'5');p.fill('#admit','14:20');p.click('[data-fe="2"]')
 assert ev("[...document.querySelectorAll('[data-fh]')].map(e=>e.disabled)")==[True]*3+[False]*9
 p.fill('[data-fh="3"]','4');p.fill('[data-fh="4"]','4')
 assert ev("last.r.entMl===8&&printOk&&last.r.feedStart===15"),p.inner_text('#msgs')
 s=ev(SHEET);assert s[2]=='13:00 0 мл' and s[3]=='15:00 4 мл' and s[11]=='7:00 0 мл',s
 ev('bedSave()');p.clock.fast_forward(24*3600*1000);p.wait_for_timeout(200);reopen(p,'4');reopen(p,'5')
 assert labels(p)==TWO and values(p)==['']*12 and p.input_value('#enteral')=='' and not p.input_value('#admit')
 # Начало на листе — час первого ненулевого кормления; расписание идёт с 09:00.
 START="calcSheet.querySelector('[data-c=\"AL17\"]').textContent.trim()"
 card(p,'6');p.click('#enteral');fill(p,['0','0']+['5']*6);assert ev(START)=='15:00' and ev(SHEET)[0]=='9:00 0 мл'
 p.fill('[data-fh="0"]','5');assert ev(START)=='9:00'
 ev("document.querySelector('[data-naz=ampi]').checked=true;clocks['naz:ampi']=['08:00','20:00'];render()")
 p.click('#desk-time');assert p.locator('#desk-hours thead th').all_inner_texts()[1:]==['09:00','12:00','15:00','18:00','20:00','21:00','00:00','03:00','06:00','08:00'];ev("show('calc')")
 # Enter повторяет объём только в пустых часах; ноль и вписанное врачом остаются.
 card(p,'7');p.click('#enteral');p.click('[data-fe="2"]');p.press('[data-fh="0"]','Enter');assert values(p)==['']*12
 p.fill('[data-fh="0"]','5');p.press('[data-fh="0"]','Enter');assert values(p)==['5']*12 and p.input_value('#enteral')=='60' and ev('last.r.entMl')==60
 p.fill('[data-fh="4"]','6');p.press('[data-fh="4"]','Enter');assert values(p)==['5']*4+['6']+['5']*7
 fill(p,['']*12);p.fill('[data-fh="1"]','0');p.fill('[data-fh="2"]','5');p.fill('[data-fh="5"]','0');p.fill('[data-fh="8"]','6+1')
 p.press('[data-fh="8"]','Enter');assert values(p)==['','0','5','5','5','0','5','5','6+1','6+1','6+1','6+1'],values(p)
 assert p.input_value('#enteral')=='53' and ev(START)=='13:00' and not p.is_visible('.ff')
 fill(p,['']*12);p.fill('[data-fh="0"]','5,');p.fill('[data-fh="0"]','5а');p.press('[data-fh="0"]','Enter');assert values(p)[1:]==['']*11
 # Прибавка за сутки: вчера 60, сегодня 200 мл — одна строка, печать открыта; тот же объём или другой ребёнок — тихо.
 fill(p,['5']*12);ev('bedSave()');FEED='#msgs [data-pnw="feed"]';assert not p.locator(FEED).count()
 p.clock.fast_forward(24*3600*1000);p.wait_for_timeout(200);reopen(p,'6');reopen(p,'7')
 assert p.input_value('#enteral')=='60' and not p.locator(FEED).count()
 p.fill('#enteral','200');t=p.inner_text(FEED);assert 'вчера 60 мл, сегодня 200 мл, прибавка 92 мл/кг' in t,t
 assert 'прибавка' not in ev("calcSheet.textContent"),'на лист не печатается'
 shut=ev("JSON.stringify([printOk,sheetReady,prnBlocks()])")
 p.fill('#enteral','100');assert not p.locator(FEED).count() and ev("JSON.stringify([printOk,sheetReady,prnBlocks()])")==shut,'предупреждение не закрывает печать'
 p.fill('#enteral','200');p.fill('#admit','14:20');assert not p.locator(FEED).count();p.fill('#admit','')
 p.fill('#name','Другая');assert not p.locator(FEED).count();p.fill('#name','Синтетика 7');assert p.locator(FEED).count()==1
 # Исправили № карты: прошлые дни и история массы на месте, предупреждение не пропадает.
 kept="()=>JSON.stringify([daysGet('7').card,Object.values(daysGet('7').days).map(q=>q.f.card),Object.keys(histGet('7').days).length])"
 p.fill('#card','К-');ev('bedSave()');p.fill('#card','К-8');ev('bedSave()');p.wait_for_timeout(100)
 assert p.evaluate(kept)=='["К-8",["К-8","К-8"],2]',p.evaluate(kept);assert p.locator(FEED).count()==1
 # Новый пациент — снова каждые 3 часа.
 ev("clearAll()");assert labels(p)==THREE and ev('feedEvery')==3
 # Телефон: сетка по 4 в ряд, ничего не выходит за край, кнопки под палец.
 c=b.new_context(viewport={'width':390,'height':844},is_mobile=True,has_touch=True);q=c.new_page();q.on('pageerror',lambda e:errors.append(e.stack));q.goto(URL)
 card(q,'3');q.tap('#enteral');q.tap('[data-fe="2"]')
 box=q.evaluate("""()=>{const r=[...document.querySelectorAll('[data-fh]')].map(e=>e.getBoundingClientRect()),f=$('fh').getBoundingClientRect(),h=document.querySelector('[data-fe]').getBoundingClientRect().height;
  return {rows:new Set(r.map(x=>Math.round(x.top))).size,out:r.some(x=>x.right>f.right||x.left<f.left)||f.right>innerWidth,h,wide:document.documentElement.scrollWidth>innerWidth}}""")
 assert box['rows']==3 and not box['out'] and not box['wide'] and box['h']>=38,box
 # Телефон, вкладка «Лист»: видны все двенадцать кормлений.
 assert not q.is_visible('.ff');q.fill('[data-fh="0"]','5');assert q.is_visible('.ff');q.tap('.ff');assert values(q)==['5']*12 and not q.is_visible('.ff')
 fill(q,['5']*11+['5,5']);q.tap('#tab-rx')
 q.tap('#rx-feed');t=q.inner_text('#rx-feed-body');assert all(h.lstrip('0') in t or h=='00:00' for h in TWO) and '5,5 мл' in t and '60,5 мл' in t,t
 assert not errors,errors
 b.close();print('Кормление каждые 2 часа: все проверки пройдены')
