"""Законченные курсы и дни ПП в эпикризе, прибавка за неделю, заготовка на смену. Синтетические данные."""
from playwright.sync_api import sync_playwright
from pathlib import Path
from shutil import which
import os, re, subprocess
H = Path(os.getenv('NEOPN_HTML') or Path(__file__).resolve().parents[1]/'NeoPN_Pro.html').resolve()
SHOT = os.getenv('SHOT_DIR')
SEED = """()=>{const N={2:'Синтетика Два',5:'Синтетика Пять',9:'Синтетика Девять'},pad=i=>'2026-12-'+String(i).padStart(2,'0');
 for(const b of [2,5,9]){const days={},hist={};for(let i=10;i<=22;i++){const k=pad(i),w={2:1180,5:1700,9:900}[b]+(i-10)*({2:18,5:0,9:12}[b]),full=b===5&&i>=20;
  const rec=(key,name)=>({key,name,clock:'10:00',schedule:['10:00'],dose:'1 мг',route:'в/в',state:'ok'}),abx=[];
  if(b===2&&i<=17)abx.push(rec('naz:ampi','Ампициллин'));if(b===2)abx.push(rec('naz:genta','Гентамицин'));
  days[k]={v:4,calendarDate:true,day:k,at:Date.parse(k),f:{name:N[b],card:'Т-'+b,bd:'2026-12-08',ga:'30',gad:'1',bw:'1200',weight:String(w),dol:String(i-7),total:'150',enteral:full?'255':'24',milk:'Гр.молоко'},
   lipidsOn:true,access:'central',records:abx,naz:{ampi:{on:b===2&&i<=17,k:''},genta:{on:b===2,k:''}},inf:[],ino:{},stp:{},manual:[],advanced:[],clocks:{'naz:genta':['10:00']},
   nutrition:full?{g10:0,g40:0,w:0,aa:0,ca:0,na:0,k:0,mg:0,fat:0}:{g10:90,g40:0,w:5,aa:25,ca:1,na:1,k:1,mg:0,fat:6}};hist[k]={w,f:150,t:150}}
  localStorage.setItem('neopn.bed.'+b,JSON.stringify(days[pad(22)]));localStorage.setItem('neopn.days.'+b,JSON.stringify({v:1,card:'Т-'+b,days}));localStorage.setItem('neopn.hist.'+b,JSON.stringify({v:1,card:'Т-'+b,days:hist}))}}"""
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH'))
    def page(w, h, **kw):
        p = b.new_context(viewport={'width': w, 'height': h}, **kw).new_page(); p.set_default_timeout(8000); p.errs = []
        p.on('pageerror', lambda e: p.errs.append(str(e))); p.on('dialog', lambda d: d.accept())
        p.clock.install(time='2026-12-22T06:00:00Z'); p.goto(H.as_uri()); p.evaluate(SEED); p.reload(); p.wait_for_timeout(150)
        p.evaluate("()=>{$('bed').value='2';bedOpen('2');show('calc')}"); return p
    p = page(1366, 768, device_scale_factor=2 if SHOT else 1); ev = p.evaluate
    # ── прибавка: рядом с заголовком, одна строка
    # 22.12 — 1396 г, 15.12 — 1270 г: 1000·ln(1396/1270)/7 = 13,5
    assert ev("$('np-card').querySelector('.np-gain').textContent") == '+14 г/кг/сут'
    ev("()=>{$('weight').value='';$('weight').dispatchEvent(new Event('input',{bubbles:true}))}"); assert p.locator('#np-card .np-gain').count() == 0
    ev("()=>{$('weight').value='1396';$('weight').dispatchEvent(new Event('input',{bubbles:true}));bedSave()}"); assert p.locator('#np-card .np-gain').count() == 1
    for w in (1024, 1280, 1366, 1920):
        p.set_viewport_size({'width': w, 'height': 768}); p.wait_for_timeout(80)
        assert ev("(()=>{const h=document.querySelector('#np-card .np-gain').closest('.np-head');return h.scrollWidth<=h.clientWidth&&h.getBoundingClientRect().height<62})()"), w
    p.set_viewport_size({'width': 1366, 'height': 768})
    if SHOT: p.locator('#np-card').screenshot(path=SHOT+'/gain.png')
    # ── эпикриз (в версии без дневников этой части нет)
    if ev("typeof NeoDiary!=='undefined'"):
        ev("show('diary')"); p.click('.dy-menu summary:has-text("Эпикриз")'); p.click('[data-act=newepi][data-kind=transfer]')
        t = p.input_value('#dy-text')
        assert 'Законченные курсы (по листам назначений): Ампициллин 10.12–17.12 (8 суток).' in t, t
        assert 'Парентеральное питание (по листам назначений): с 10.12 (13 суток).' in t, t
        assert 'за неделю +14 г/кг/сут' in t and 'Гентамицин' in t.split('Текущая терапия')[1] and 'Гентамицин' not in t.split('Текущая терапия')[0], t
        if SHOT: p.screenshot(path=SHOT+'/epi.png')
        ev("()=>{$('bed').value='5';bedOpen('5');show('diary')}"); p.click('.dy-menu summary:has-text("Эпикриз")'); p.click('[data-act=newepi][data-kind=transfer]')
        t = p.input_value('#dy-text'); assert '10.12–19.12 (10 суток); полностью энтерально с 20.12.' in t and 'Законченные' not in t and 'undefined' not in t and 'NaN' not in t, t
        ev("()=>{$('bed').value='2';bedOpen('2')}")
    # ── заготовка: галочка в окне печати листов, по умолчанию выключена
    ev("()=>{window.held=null;window.print=()=>{held=[...document.querySelectorAll('#shift-sheets>.sheet:not(.ss-mon)')].map(e=>e.className)};show('shift')}")
    p.click('#sheets-open'); assert not p.is_checked('#ss-prep')
    for k in ('2', '5', '9'): p.check(f'[data-ss="{k}"]')
    assert ev("$('ss-go').getBoundingClientRect().top-document.querySelector('[data-ss-all]').getBoundingClientRect().top") < 5   # всё в одну строку
    if SHOT: p.locator('#sheets-dlg').screenshot(path=SHOT+'/dialog.png')
    p.click('#ss-go'); assert ev("held") == ['sheet ss-rx']*3; ev("()=>{dispatchEvent(new Event('afterprint'))}")
    p.click('#sheets-open'); p.check('#ss-prep'); p.uncheck('#ss-mon'); p.click('#ss-go'); assert ev("held") == ['sheet ss-rx']*3+['sheet ss-prep']
    r = ev("""()=>{const T=document.querySelector('.ss-prep'),g=(k,c)=>document.querySelector('.ss-rx[data-bed="'+k+'"] [data-c="'+c+'"]')?.textContent.trim()||'';
      return {head:[...T.querySelectorAll('thead th')].map(e=>e.textContent),rows:[...T.querySelectorAll('tbody tr')].map(r=>[...r.cells].map(c=>c.textContent)),sum:[...T.querySelectorAll('tfoot td')].map(e=>e.textContent),
       sheet:['2','9'].map(k=>['AW24','AW25','AW26','AW27','AW28','AW29','AW30','AW37'].map(c=>g(k,c)))}}""")
    num = lambda s: float(s.replace(',', '.')) if s else 0
    assert [x[0] for x in r['rows']] == ['2', '9'], r   # койка 5 без инфузии: в заготовке её нет
    names = ['Глюкоза 10%', 'Вода', 'Аминовен 10%', 'Кальций 10%', 'NaCl 10%', 'KCl 4%', 'Магний 25%', 'Смофлипид 20%']
    assert set(r['head'][2:]) <= set(names), r['head']
    for i, row in enumerate(r['rows']):
        for name, cell in zip(names, r['sheet'][i]):
            got = row[r['head'].index(name)] if name in r['head'] else ''
            assert num(got) == num(cell), (row, name, cell)
    for j in range(2, len(r['head'])): assert abs(sum(num(x[j]) for x in r['rows'])-num(r['sum'][j-1])) < 1e-6, (r, j)
    if which('pdftotext'):
        pdf = p.pdf(prefer_css_page_size=True); pages = subprocess.run(['pdftotext', '-layout', '-', '-'], input=pdf, stdout=subprocess.PIPE, check=True).stdout.decode().split('\f')[:-1]
        assert len(pages) == 4 and 'Заготовка на смену 22.12 09:00' in pages[3] and 'Всего' in pages[3], [x[:90] for x in pages]
        if SHOT: Path(SHOT+'/prep.pdf').write_bytes(pdf)
    ev("()=>{dispatchEvent(new Event('afterprint'))}"); assert ev("$('shift-sheets').children.length") == 0
    # полное отделение помещается на одну страницу
    one = ev("()=>{const v=PREP.map((c,i)=>i===8?'20,25':'104,75');$('shift-sheets').innerHTML=prepPage(Array.from({length:22},(_,i)=>({b:String(i+1),name:'Синтетика-Длиннофамильная '+(i+1),edited:i===3,v})));document.body.classList.remove('noprint-all');document.body.classList.add('sheets-mode');$('shift-sheets').hidden=false;return $('shift-sheets').querySelector('tfoot').textContent}")
    p.emulate_media(media='print'); assert ev("$('shift-sheets').querySelector('table').getBoundingClientRect().right<=$('shift-sheets').getBoundingClientRect().right-1"), 'рамка обрезана'; p.emulate_media(media='null')
    assert one == 'Всего'+'2304,5'*8+'445,5', one
    if which('pdftotext'):
        pdf = p.pdf(prefer_css_page_size=True)
        if SHOT: Path(SHOT+'/prep22.pdf').write_bytes(pdf)
        assert subprocess.run(['pdftotext', '-layout', '-', '-'], input=pdf, stdout=subprocess.PIPE, check=True).stdout.decode().count('\f') == 1
    ev("()=>{document.body.classList.remove('sheets-mode');document.body.classList.add('noprint-all');$('shift-sheets').hidden=true;$('shift-sheets').replaceChildren()}")
    # выбор запоминается до конца работы; ручная правка клетки попадает в заготовку и помечается
    ev("()=>{$('bed').value='9';bedOpen('9');show('calc')}"); p.locator('#prn-sheet td[data-c=AW26]').fill('30,5')
    ev("show('shift')"); p.click('#sheets-open'); assert p.is_checked('#ss-prep')
    for k in ('2', '9'): p.check(f'[data-ss="{k}"]')
    p.click('#ss-go'); t = ev("document.querySelector('.ss-prep').innerText"); assert '9 *' in t and '30,5' in t and 'исправлен вручную' in t, t
    ev("()=>{dispatchEvent(new Event('afterprint'))}")
    p.evaluate("()=>{$('bed').value='9';bedOpen('9');show('calc')}"); p.locator('#prn-sheet td[data-c=AW26]').fill('по назначению')
    ev("show('shift')"); p.click('#sheets-open')
    for k in ('2', '9'): p.check(f'[data-ss="{k}"]')
    p.click('#ss-go'); assert ' + ?' in ev("document.querySelector('.ss-prep tfoot').textContent")
    assert not p.errs, p.errs; p.context.close()
    # ── телефон: в подписи графика, ширина экрана не меняется
    p = page(390, 844, is_mobile=True, has_touch=True); t = p.inner_text('#hist figcaption >> nth=0'); assert 'за неделю +14 г/кг/сут' in t, t
    assert p.evaluate("document.documentElement.scrollWidth") <= 390
    if SHOT: p.screenshot(path=SHOT+'/phone.png')
    assert not p.errs, p.errs; b.close()
    print('OK · courses, week gain, shift prep')
