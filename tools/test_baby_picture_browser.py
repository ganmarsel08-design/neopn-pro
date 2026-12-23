"""Рисунок: размер ребёнка по массе и синий свет при фототерапии. Синтетические данные."""
from playwright.sync_api import sync_playwright
from pathlib import Path
import os
H = Path(os.getenv('NEOPN_HTML') or Path(__file__).resolve().parents[1]/'NeoPN_Pro.html').resolve()
SHOT = os.getenv('SHOT_DIR')
# койка: [масса, условия последней записи, смена записи]; запись «раньше» всегда с фототерапией, чтобы проверить снятие
SEED = """()=>{const T='2026-12-22',Y='2026-12-21',O='2026-12-19',M={1:['620',null,T],2:['1500',{env:'kuvez',photo:true,resp:{mode:'cpap'}},T],3:['3600',{env:'crib',photo:true},Y],4:['2200',{env:'kuvez',photo:false},T],5:['2200',{env:'kuvez',photo:true},O],6:['2200',{env:'kuvez',photo:true},T],8:['',null,T]};
 for(const [b,[weight,f,shift]] of Object.entries(M)){const card='Т-'+b;
  const q={v:4,calendarDate:true,day:T,at:Date.parse(T),f:{name:'Синтетика '+b,card,bd:'2026-12-10',ga:'29',gad:'3',bw:'1240',weight,dol:'13',total:'150',enteral:'24',milk:'Гр.молоко'},lipidsOn:true,access:'central',records:[],naz:{},inf:[],ino:{},stp:{},manual:[],advanced:[],clocks:{},lines:{cvc:'',ivl:''}};
  localStorage.setItem('neopn.bed.'+b,JSON.stringify(q));localStorage.setItem('neopn.days.'+b,JSON.stringify({v:1,card,days:{[T]:q}}));
  if(f&&typeof NeoDiary!=='undefined'){const mk=(at,f)=>Object.assign(NeoDiary.makeEntry(shift,'',at),{card,f}),en=[mk(shift+'T09:00',f)];if(b==='4')en.unshift(mk(shift+'T08:20',{env:'kuvez',photo:true}));
   localStorage.setItem(diaryKey(b),JSON.stringify({v:1,card:b==='6'?'Т-другой':card,name:'Синтетика '+b,entries:en,docs:[],epi:[],pt:{}}))}}}"""
BOX = "()=>{const r=e=>document.querySelector('#side .cot '+e).getBoundingClientRect(),b=r('.neo-baby>use'),s=r('svg');return [b.width/s.height,(b.bottom-s.top)/s.height]}"
LIGHT = "()=>[...document.querySelectorAll('#side .cot .neo-photo')].map(e=>getComputedStyle(e).display!=='none')"
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH')); p = b.new_context(viewport={'width': 1440, 'height': 1000}, reduced_motion='reduce', device_scale_factor=2 if SHOT else 1).new_page(); ev = p.evaluate
    p.set_default_timeout(8000); errs = []; p.on('pageerror', lambda e: errs.append(e.stack)); p.on('dialog', lambda d: d.accept())
    p.clock.install(time='2026-12-22T06:00:00Z'); p.goto(H.as_uri()); ev(SEED); p.reload(); p.clock.run_for(600); diary = ev("typeof NeoDiary!=='undefined'")
    p.add_style_tag(content='.cot .neo-baby{transition:none!important}')
    def open_(k, pane='calc'): ev("([k,v])=>{$('bed').value=k;bedOpen(k);show(v)}", [k, pane]); p.clock.run_for(900)
    def lit(): v = ev(LIGHT); assert len(v) == 2 and len(set(v)) == 1, v; return v[0]
    size, low = {}, {}
    for k in '1234578':
        open_(k); size[k], low[k] = ev(BOX)
        assert lit() == (diary and k in '23'), (k, lit())   # 4 — снята позже, 5 — старая запись
        assert ('Фототерапия' in p.get_attribute('#side .cot', 'title')) == lit(), k
        if SHOT: p.locator('#side .cot').screenshot(path=f'{SHOT}/baby-{k}.png')
    open_('6'); assert not lit(), 'дневник другого ребёнка'
    assert size['1'] < size['2'] < size['4'] < size['3'] and size['1'] < size['3']*.6, size
    assert abs(size['7']-size['3']) < .002 and abs(size['8']-size['3']) < .002, 'без массы — обычный размер'
    assert max(low.values())-min(low.values()) < .012, low   # всегда лежит на матрасе (край картинки на 3 единицы ниже спины)
    # ввод массы сразу меняет рисунок, недописанное число — нет
    open_('2'); p.fill('#weight', '15'); p.clock.run_for(300); assert abs(ev(BOX)[0]-size['3']) < .002
    p.fill('#weight', '620'); p.clock.run_for(300); assert abs(ev(BOX)[0]-size['1']) < .002; p.fill('#weight', '1500'); p.clock.run_for(300); assert abs(ev(BOX)[0]-size['2']) < .002
    if diary:
        # отметка в дневнике: одна галочка — свет и строка в тексте; снята — нет ни того, ни другого
        open_('4', 'diary'); ev("()=>{DY.shift='2026-12-22';DY.sel={type:'entry',id:DY.store.entries[1].id};dyRender()}"); p.clock.run_for(300)
        t = p.locator('#view-diary [data-dp="f.photo"]'); assert t.count() == 1 and not t.is_checked() and not lit()
        t.check(); p.clock.run_for(500); assert lit() and 'Проводится фототерапия.' in ev("NeoDiary.composeDiary(DY.store.entries[1],dyCtx(DY.store.entries[1].shift),null)")
        if SHOT: p.screenshot(path=SHOT+'/diary.png')
        p.reload(); p.clock.run_for(900); ev("show('calc')"); p.clock.run_for(300); assert ev("bedCur") == '4' and lit(), 'после перезагрузки'
        open_('4', 'diary'); ev("()=>{DY.sel={type:'entry',id:DY.store.entries[1].id};dyRender()}"); p.locator('#view-diary [data-dp="f.photo"]').uncheck(); p.clock.run_for(500); assert not lit()
        # пустая карточка дневника: ребёнок в кувезе есть
        ev("()=>{DY.sel=null;dyRender()}"); assert ev("[...document.querySelectorAll('.dy-crib use')].map(e=>e.getAttribute('href'))") == ['#neo-icon', '#neo-baby']
    p.emulate_media(media='print'); assert not p.locator('#side').is_visible()
    assert not errs, errs; b.close(); print('OK · baby picture')
