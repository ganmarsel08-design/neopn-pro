#!/usr/bin/env python3
"""Вид: ничего не вылезает за экран, вкладки в один ряд, без движения при системной настройке, печать без неба."""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright
HTML = (Path(__file__).resolve().parent.parent / 'NeoPN_Pro.html').as_uri()
SEED = """()=>{const day='2026-12-22',days={},hist={};for(let d=0;d<8;d++){const k='2026-12-'+(15+d),w=[1200,1180,1170,1185,1200,1215,1230,1245][d];
 days[k]={v:4,calendarDate:true,day:k,at:Date.parse(k),f:{name:'Синтетика-Проверочная А.',card:'Т-2',bd:'2026-12-14',ga:'30',gad:'1',bw:'1240',weight:String(w),dol:String(d+2),total:'150',enteral:'24',milk:'Гр.молоко'},
  lipidsOn:true,access:'central',records:[],naz:{ampi:{on:true,k:''}},inf:[],ino:{},stp:{},manual:[],advanced:[],clocks:{'naz:ampi':['10:00','22:00']}};hist[k]={w,f:150}}
 localStorage.setItem('neopn.bed.2',JSON.stringify(days[day]));localStorage.setItem('neopn.days.2',JSON.stringify({v:1,card:'Т-2',days}));localStorage.setItem('neopn.hist.2',JSON.stringify({v:1,card:'Т-2',days:hist}));
 localStorage.setItem('neopn.backupAt',String(Date.now()-36e5))}"""
# Телефонный браузер сам расширяет страницу, поэтому сравниваем с заданной шириной экрана, а не с innerWidth.
OVER = "w=>[document.documentElement.scrollWidth-w,[...document.querySelectorAll('button')].filter(b=>b.offsetParent&&b.closest('.shift-bar,#tabbar,.bed-actions')&&b.getBoundingClientRect().right>w+.5).map(b=>b.textContent)]"

def run():
    n = 0
    with sync_playwright() as pw:
        b = pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH'))
        def page(w, h, phone=False, **kw):
            c = b.new_context(viewport={'width': w, 'height': h}, is_mobile=phone, has_touch=phone, **kw); p = c.new_page(); p.errors = []
            p.on('pageerror', lambda e: p.errors.append(str(e))); p.on('dialog', lambda d: d.accept())
            p.clock.install(time='2026-12-22T11:50:00Z'); p.goto(HTML); p.evaluate(SEED); p.reload(); p.wait_for_timeout(100)
            p.evaluate("$('bed').value='2';bedOpen('2')"); return p
        for w in (360, 390, 430):
            p = page(w, 800, True)
            for v in ('calc', 'naz', 'ino', 'shift', 'diary', 'prn'):
                if not p.evaluate("v=>!!$('view-'+v)", v): continue
                p.evaluate("v=>show(v)", v); p.clock.run_for(1200); r = p.evaluate(OVER, w); assert r[0] <= 0 and not r[1], (w, v, r); n += 1
            assert not p.errors, p.errors; p.context.close()
        for w in (1024, 1280, 1366, 1440, 1920):
            p = page(w, 800); p.evaluate("show('calc')"); p.clock.run_for(1200)
            assert p.evaluate("new Set([...document.querySelectorAll('#ward-tabs button')].filter(x=>x.offsetParent).map(x=>Math.round(x.getBoundingClientRect().top))).size") == 1, w
            assert p.evaluate(OVER, w)[0] <= 0, w
            assert p.locator('#np-card .np-star').inner_text().strip() == 'Набрана масса при рождении'
            assert not p.errors, p.errors; n += 3
            if w == 1440:
                p.emulate_media(media='print'); assert p.evaluate("[...document.querySelectorAll('.sky,.sky-bar')].every(x=>!x.offsetParent&&getComputedStyle(x).display==='none')"); n += 1
            p.context.close()
        p = page(1440, 900, reduced_motion='reduce'); p.evaluate("show('calc')"); p.clock.run_for(1200)
        run_ = p.evaluate("document.getAnimations().filter(a=>a.playState==='running'&&a.effect?.target?.closest('.sky,.sky-bar,.neo-lights,#np-card,.cot')).length"); assert run_ == 0, run_; n += 1
        # Набор текста не должен ничего перерисовывать с анимацией.
        p.context.close(); p = page(1440, 900); p.evaluate("show('calc')"); p.clock.run_for(2500); p.fill('#weight', '1250'); p.clock.run_for(300)
        assert not p.evaluate("document.body.classList.contains('fresh')"); n += 1
        b.close()
    print(f'Вид: {n} проверок пройдено')

if __name__ == '__main__': run()
