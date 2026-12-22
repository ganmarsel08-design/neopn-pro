"""Ребёнок на рисунке: CPAP, ИВЛ, ВЧО по записи дневника или отметке «ИВЛ». Синтетические данные."""
from playwright.sync_api import sync_playwright
from pathlib import Path
import os
H = Path(os.getenv('NEOPN_HTML') or Path(__file__).resolve().parents[1]/'NeoPN_Pro.html').resolve()
SHOT = os.getenv('SHOT_DIR')
SEED = """()=>{const M={1:'',2:'cpap',3:'simv',4:'hfo',5:'o2',6:'none'};
 for(const b of [1,2,3,4,5,6]){const k='2026-12-22',card='Т-'+b;
  localStorage.setItem('neopn.bed.'+b,JSON.stringify({v:4,calendarDate:true,day:k,at:Date.parse(k),f:{name:'Синтетика '+b,card,bd:'2026-12-10',ga:'29',gad:'3',bw:'1240',weight:'1245',dol:'13',total:'150',enteral:'24',milk:'Гр.молоко'},lipidsOn:true,access:'central',records:[],naz:{},inf:[],ino:{},stp:{},manual:[],advanced:[],clocks:{}}));
  if(M[b]&&typeof NeoDiary!=='undefined'){const s=NeoDiary.newStore?NeoDiary.newStore(card,'Синтетика '+b):{v:1,card,name:'Синтетика '+b,entries:[],docs:[],epi:[],pt:{}},e=NeoDiary.makeEntry(k,'','2026-12-22T09:00');e.card=card;e.f=e.f||{};e.f.resp={mode:M[b]};s.card=card;s.entries.push(e);localStorage.setItem(diaryKey(String(b)),JSON.stringify(s))}}}"""
VIS = "()=>[...document.querySelectorAll('#side .cot :is(.resp-o2,.resp-cpap,.resp-ivl,.resp-wave,.w-own)')].filter(e=>getComputedStyle(e).display!=='none').map(e=>e.classList[e.classList.length-1])"
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH')); p = b.new_context(viewport={'width': 1440, 'height': 900}, device_scale_factor=3 if SHOT else 1).new_page()
    p.set_default_timeout(8000); errs = []; p.on('pageerror', lambda e: errs.append(str(e))); p.on('dialog', lambda d: d.accept())
    p.clock.install(time='2026-12-22T06:00:00Z'); p.goto(H.as_uri()); p.evaluate(SEED); p.reload(); p.clock.run_for(500)
    diary = p.evaluate("typeof NeoDiary!=='undefined'")
    def open_(k): p.evaluate("k=>{$('bed').value=k;bedOpen(k);show('calc')}", k); p.clock.run_for(1200); return p.evaluate(VIS), p.get_attribute('#side .cot', 'title')
    want = {'1': ['w-own'], '2': ['w-cpap', 'resp-cpap'], '3': ['w-ivl', 'resp-ivl'], '4': ['w-hfo', 'resp-ivl'], '5': ['w-own', 'resp-o2'], '6': ['w-own'], '7': ['w-own']}
    if diary:
        for k, w in want.items():
            v, t = open_(k); assert sorted(v) == sorted(w), (k, v)
            assert ('22.12' in t) == (k in '2345'), (k, t)
            if SHOT and k in '12345': p.locator('#side .cot').screenshot(path=f'{SHOT}/cot-{k}.png')
        # смена режима в дневнике сразу видна на рисунке
        open_('2'); p.evaluate("show('diary')"); p.clock.run_for(300)
        p.evaluate("()=>{DY.store.entries[0].f.resp.mode='vg';dySave()}"); assert 'resp-ivl' in p.evaluate(VIS)
        p.evaluate("()=>{DY.store.entries[0].f.resp.mode='cpap';dySave()}"); p.clock.run_for(500)
        if SHOT: open_('2'); p.screenshot(path=SHOT+'/app.png')
    # запуск сразу на сводке и сразу на карте: без ошибок, рисунок уже верный
    for tab in ('shift', 'calc'):
        open_('2'); p.evaluate("t=>show(t)", tab); p.clock.run_for(600); p.reload(); p.clock.run_for(900)
        assert not errs, errs; assert p.evaluate("bedCur") == '2' and p.evaluate("document.body.dataset.pane") == tab, tab
        p.evaluate("show('calc')"); assert ('resp-cpap' in p.evaluate(VIS)) == diary
    # отметка «ИВЛ» в карте без записи дневника; снята — рисунок прежний
    v, _ = open_('1'); assert v == ['w-own']
    p.evaluate("()=>{lines.ivl='2026-12-20';render()}"); assert 'resp-ivl' in p.evaluate(VIS) and 'ИВЛ с 20.12' in p.get_attribute('#side .cot', 'title')
    p.evaluate("()=>{lines.ivl='';render()}"); assert p.evaluate(VIS) == ['w-own']
    # пустая койка — без поддержки; на печати рисунка нет
    v, _ = open_('7'); assert v == ['w-own']
    p.emulate_media(media='print'); assert not p.locator('#side').is_visible()
    assert not errs, errs; b.close(); print('OK · support picture')
