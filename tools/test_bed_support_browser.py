"""Полоска ИВЛ и CPAP на номерах коек. Синтетические данные."""
from playwright.sync_api import sync_playwright
from pathlib import Path
import os
H = Path(os.getenv('NEOPN_HTML') or Path(__file__).resolve().parents[1]/'NeoPN_Pro.html').resolve()
SHOT = os.getenv('SHOT_DIR')
# койка: [режим, смена записи, время записи, день листа, отметка ИВЛ]
SEED = """()=>{const T='2026-12-22',Y='2026-12-21',O='2026-12-19',M={1:['','','',T,''],2:['cpap',T,T+'T09:00',T,''],3:['simv',T,T+'T09:00',T,''],4:['hfo',T,T+'T09:00',T,''],5:['o2',T,T+'T09:00',T,''],
  8:['bipap',Y,Y+'T21:00',Y,''],9:['cpap',O,O+'T21:00',O,''],10:['cpap',T,T+'T09:00',T,'2026-12-15'],11:['','','',T,'2026-12-20'],12:['','','',O,'2026-12-15'],13:['cpap',T,T+'T09:00',T,'']};
 for(const [b,[mode,shift,at,day,ivl]] of Object.entries(M)){const card='Т-'+b;
  const q={v:4,calendarDate:true,day,at:Date.parse(day),f:{name:'Синтетика '+b,card,bd:'2026-12-10',ga:'29',gad:'3',bw:'1240',weight:'1245',dol:'13',total:'150',enteral:'24',milk:'Гр.молоко'},lipidsOn:true,access:'central',records:[],naz:{},inf:[],ino:{},stp:{},manual:[],advanced:[],clocks:{},lines:{cvc:'',ivl}};
  localStorage.setItem('neopn.bed.'+b,JSON.stringify(q));localStorage.setItem('neopn.days.'+b,JSON.stringify({v:1,card,days:{[day]:q}}));
  if(mode&&typeof NeoDiary!=='undefined'){const e=NeoDiary.makeEntry(shift,'',at);e.card=card;e.f=e.f||{};e.f.resp={mode};localStorage.setItem(diaryKey(b),JSON.stringify({v:1,card:b==='13'?'Т-другой':card,name:'Синтетика '+b,entries:[e],docs:[],epi:[],pt:{}}))}}}"""
MARKS = "()=>Object.fromEntries([...document.querySelectorAll('[data-cot]')].filter(e=>e.dataset.resp).map(e=>[e.dataset.cot,e.dataset.resp]))"
KEY = "()=>[...document.querySelectorAll('#ward-resp span')].map(e=>e.textContent)"
BAR = "k=>{const s=getComputedStyle(document.querySelector('[data-cot=\"'+k+'\"]'),':before');return s.content==='none'?null:[parseFloat(s.width),s.backgroundColor]}"
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH')); p = b.new_context(viewport={'width': 1440, 'height': 900}, device_scale_factor=2 if SHOT else 1).new_page(); ev = p.evaluate
    p.set_default_timeout(8000); errs = []; p.on('pageerror', lambda e: errs.append(e.stack)); p.on('dialog', lambda d: d.accept())
    p.clock.install(time='2026-12-22T06:00:00Z'); p.goto(H.as_uri()); ev(SEED); diary = ev("typeof NeoDiary!=='undefined'")
    def open_(k, pane='calc'): ev("([k,v])=>{$('bed').value=k;bedOpen(k);show(v)}", [k, pane]); p.clock.run_for(900)
    # Сразу после запуска, на любом разделе. 8 — вчерашняя смена, 9 и 12 — старые листы, 10 — уже снят с ИВЛ, 13 — дневник другого ребёнка.
    want = {'2': 'cpap', '3': 'ivl', '4': 'ivl', '8': 'cpap', '10': 'cpap', '11': 'ivl'} if diary else {'10': 'ivl', '11': 'ivl'}
    legend = ['ИВЛ 3', 'CPAP 3'] if diary else ['ИВЛ 2']
    for tab in ('calc', 'shift'):
        ev("t=>{localStorage.setItem('neopn.tab',t);localStorage.setItem('neopn.bedSel','1')}", tab); p.reload(); p.clock.run_for(600)
        assert ev(MARKS) == want, ev(MARKS); assert ev(KEY) == legend, ev(KEY)
        if tab == 'shift' and diary: assert 'ИВЛ SIMV' in ev("$('shift').innerText"), 'в сводке нет поддержки сразу после запуска'
    open_('1'); w3, w2 = ev(BAR, '11'), ev(BAR, '2'); assert w3 and ev(BAR, '1') is None and ev(BAR, '5') is None and ev(BAR, '7') is None
    if diary: assert w2[0] < w3[0]*.7 and w2[1] != w3[1], (w2, w3)   # различаются и цветом, и длиной
    assert 'ИВЛ с 20.12' in p.get_attribute('[data-cot="11"]', 'title')
    if SHOT: p.locator('#side').screenshot(path=SHOT+'/side.png')
    # правка дневника и отметки сразу меняет полоску и счёт
    if diary:
        open_('2', 'diary'); assert ev(MARKS)['2'] == 'cpap'
        ev("()=>{DY.store.entries[0].f.resp.mode='vg';dySave()}"); assert ev(MARKS)['2'] == 'ivl' and ev(KEY) == ['ИВЛ 4', 'CPAP 2']
        ev("()=>{DY.store.entries[0].f.resp.mode='none';dySave()}"); assert '2' not in ev(MARKS); p.clock.run_for(500); ev("wardBeds()"); assert '2' not in ev(MARKS)
        ev("()=>{DY.store.entries[0].f.resp.mode='cpap';dySave()}"); p.clock.run_for(500)
    open_('1'); ev("()=>{lines.ivl='2026-12-22';render()}"); assert ev(MARKS)['1'] == 'ivl'; ev("bedSave()"); assert ev(MARKS)['1'] == 'ivl'
    ev("()=>{lines.ivl='';render();bedSave()}"); assert '1' not in ev(MARKS) and ev(KEY) == legend
    open_('11'); ev("()=>{lines.ivl='';render();bedSave()}"); open_('1'); assert '11' not in ev(MARKS)
    # другой день: полоски того дня, вернулись — сегодняшние
    now = ev(MARKS); ev("()=>{show('shift');chooseDate('2026-12-19')}"); p.clock.run_for(600)
    assert ev(MARKS) == ({'9': 'cpap', '12': 'ivl'} if diary else {'12': 'ivl'}), ev(MARKS)
    ev("chooseDate(activeShift())"); p.clock.run_for(600); assert ev(MARKS) == now, (ev(MARKS), now)
    # на обычных экранах меню с подписью и рисунком помещается без прокрутки, на низком — видны койки, подпись и рисунок
    for w, h in ((1024, 768), (1280, 720), (1366, 640), (1366, 768), (1440, 900), (1536, 864), (1920, 1080)):
        p.set_viewport_size({'width': w, 'height': h}); open_('1'); p.clock.run_for(200)
        r = ev("(()=>{const s=$('side'),g=e=>document.querySelector(e).getBoundingClientRect(),c=g('#side .cot svg');return [s.scrollHeight-s.clientHeight,g('#ward-resp').height,c.height,Math.round(c.bottom)]})()")
        assert 0 < r[1] < 24 and r[2] >= 74 and r[3] <= h and (h < 700 or r[0] <= 0), (w, h, r)
        if SHOT and w == 1366: p.locator('#side').screenshot(path=SHOT+'/side768.png')
    if SHOT:
        p.set_viewport_size({'width': 1440, 'height': 900}); ev("deskMode(true)"); p.clock.run_for(500); p.locator('#side').screenshot(path=SHOT+'/schedule.png'); ev("deskMode(false)")
    p.emulate_media(media='print'); assert not p.locator('#side').is_visible()
    assert not errs, errs; b.close(); print('OK · bed support')
