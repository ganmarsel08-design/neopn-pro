"""Печать листа назначений на весь А4 (замечание врача 21.12.2026: «мелко печатает буквы, фамилию мелко видно»).
Лист занимает ширину и высоту страницы, фамилия крупная и помещается в ячейку, полный лист препаратов — одна страница.
Только синтетические данные."""
from pathlib import Path
import os, shutil, subprocess
from playwright.sync_api import sync_playwright

html = Path(os.getenv('NEOPN_HTML', Path(__file__).resolve().parents[1]/'NeoPN_Pro.html')).resolve()
PAGE_W, PAGE_H = 1077, 748          # А4 альбомный без полей 6 мм, CSS px


def sheet(p, name, rows):
    p.evaluate("""([name,rows])=>{
      window.print=()=>{};
      const id='4';$('bed').value=id;bedOpen(id);
      for(const [k,v] of Object.entries({name,card:'TEST-4',weight:1500,bw:1500,dol:4,total:155,ga:32,gad:1,
        access:'central',enteral:48,milk:'Гр.молоко'}))$(k).value=v;
      ORD.clear();
      for(let i=0;i<rows;i++){
        const n=(i%2?'Пиперациллин/тазобактам ':'Кофеин-бензоат натрия ')+(i+1),key='manual:'+ordNorm(n);
        clocks[key]=['10:00','22:00'];
        ordSet(key,ordMk({key,module:'manual',id:key,name:n,kg:1.5,dose:'1 мг',route:i%3?'oral':'iv',kind:'bolus',times:2}),true);
      }
      render();bedSave();prnLoad();doPrintSheet(false);
    }""", [name, rows])
    p.emulate_media(media='print')
    return p.evaluate("""()=>{const t=document.querySelector('#prn-sheet .xp'),r=t.getBoundingClientRect(),n=t.querySelector('[data-c="H2"]');
      return {w:r.width,h:r.height,font:parseFloat(getComputedStyle(n).fontSize),fits:n.scrollWidth<=n.clientWidth+1,
        text:n.textContent,spill:!!document.querySelector('#prn-sheet .ord-p:not(:empty)')}}""")


def pages(p):
    pdf = p.pdf(prefer_css_page_size=True, print_background=True)
    if not shutil.which('pdfinfo'):
        return None
    info = subprocess.run(['pdfinfo', '-'], input=pdf, capture_output=True, check=True).stdout.decode()
    return int(next(l for l in info.splitlines() if l.startswith('Pages:')).split()[1])


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH'))
    for name, rows in [('Синтетикова Анна', 1), ('Абдуалиева Айгерим', 6),
                       ('Мухамеджанова-Сейткалиева Айгерим Нурлановна, двойня 2', 0)]:
        p = browser.new_page(viewport={'width': 1366, 'height': 860})
        p.set_default_timeout(5000)
        errors = []
        p.on('pageerror', lambda e: errors.append(str(e)))
        p.on('dialog', lambda d: d.accept())
        p.clock.install(time='2026-12-14T11:00:00Z')
        p.goto(html.as_uri())
        m = sheet(p, name, rows)
        assert m['text'] == name, m
        assert PAGE_W - 20 <= m['w'] <= PAGE_W, f'ширина листа {m}'
        assert 715 <= m['h'] <= PAGE_H, f'высота листа {m}'          # раньше ≈674 px: низ страницы пустовал
        assert m['fits'], f'фамилия выходит за ячейку {m}'
        assert m['font'] >= (23 if len(name) < 20 else 16.5), m       # прежде 16,5px для всех
        n = pages(p)
        assert n in (None, 1), f'{name}: {n} стр.'
        assert not errors, errors
        p.close()
        print('OK', len(name), 'симв.', rows, 'строк', round(m['w']), '×', round(m['h']), 'px, фамилия', m['font'], 'px')

    # 16 препаратов с длинными названиями, которые переносятся на вторую строку: лист всё равно одна страница.
    # (При 20 и больше таких строках лист не помещался и раньше, до 21.12.2026, — это прежний предел бланка.)
    p = browser.new_page(viewport={'width': 1366, 'height': 860})
    p.on('dialog', lambda d: d.accept())
    p.clock.install(time='2026-12-14T11:00:00Z')
    p.goto(html.as_uri())
    m = sheet(p, 'Синтетикова Анна', 16)
    assert m['h'] <= PAGE_H and not m['spill'], m
    big = p.evaluate("""()=>[...document.querySelectorAll('#prn-sheet .rx-text,#prn-sheet .rx-heading')].map(td=>
      [td.classList.contains('rx-big'),getComputedStyle(td).fontSize,td.textContent.includes('\\n'),td.scrollWidth<=td.clientWidth+1])""")
    assert all((b and f == '16.5px') or (not b and f == '15px') for b, f, _, _ in big), big
    assert not any(b and nl for b, _, nl, _ in big), 'многострочные часы остаются 15px'
    assert all(fit for *_, fit in big), 'текст в строках препаратов не выходит за ячейку'
    n = pages(p)
    assert n in (None, 1), f'16 строк: {n} стр.'
    print('OK 16 строк препаратов:', round(m['h']), 'px из', PAGE_H, '— одна страница;', sum(b for b, *_ in big), 'полей 16,5px')
    browser.close()
