"""Сутки курса, катетера и ИВЛ; давность копии; передача смены; баланс в дневнике; работа без интернета. Только вымышленные данные."""
import http.server, os, shutil, tempfile, threading, functools
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
FILE = Path(os.getenv('NEOPN_HTML') or ROOT / 'NeoPN_Pro.html').resolve()
SHOT = os.getenv('SHOT_DIR')
SET = """(o)=>{for(const [k,v] of Object.entries(o))$(k).value=v;autoDol()}"""
KID = dict(name='Синтетика Курс', card='C1', bd='2026-12-12', weight='1300', bw='1200', total='150', enteral='40', milk='Гр.молоко', ga='30', gad='0', access='central')

def chip(p, sel, value=None, drop=False):
    p.locator(sel).first.click()
    box = p.locator('.day-edit')
    if drop: box.locator('[data-chip-drop]').click()
    else:
        box.locator('input').fill(value); box.locator('input').press('Enter')

with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH') or None)
    c = b.new_context(viewport={'width': 1440, 'height': 1000}, device_scale_factor=2, accept_downloads=True); p = c.new_page(); errors = []
    p.on('pageerror', lambda e: errors.append(str(e))); p.on('dialog', lambda d: d.accept())
    p.clock.install(time='2026-12-18T06:00:00Z'); p.goto(FILE.as_uri()); p.click('[data-cot="1"]')
    diary = p.evaluate("typeof NeoDiary!=='undefined'")
    p.evaluate(SET, KID)
    p.evaluate("""()=>{for(const id of ['genta','ampi','caf'])document.querySelector('[data-naz='+id+']').checked=true;clocks['naz:ampi']=['10:00','22:00'];render();bedSave()}""")
    shot = lambda n: SHOT and p.screenshot(path=f'{SHOT}/{n}.png')
    day = lambda n: (p.clock.fast_forward(n * 24 * 3600 * 1000), p.wait_for_timeout(200))
    course = lambda name: p.evaluate("n=>[...document.querySelectorAll('#np-card .np-meds tbody tr')].find(r=>r.textContent.includes(n))?.querySelector('.day-chip')?.textContent||''", name)
    # 1. Сутки считаются по листам, у кофеина их нет.
    assert course('Ампициллин') == '1-е сутки' and course('Кофеин') == ''
    day(1); day(1); assert course('Ампициллин') == '3-и сутки' and course('Гентамицин') == '3-и сутки', course('Ампициллин')
    # Врач указал настоящее начало; оно переживает перенос на следующий день. Дата позже листа не принимается.
    chip(p, '#np-card .day-chip[data-chip-key="ампициллин"]', '2026-12-15'); assert course('Ампициллин') == '6-е сутки'
    chip(p, '#np-card .day-chip[data-chip-key="ампициллин"]', '2026-12-25'); assert course('Ампициллин') == '6-е сутки'
    dose = p.evaluate("ordLast.list.map(x=>[x.key,x.dose,x.perDoseMl])")
    day(1); assert course('Ампициллин') == '7-е сутки' and course('Гентамицин') == '4-е сутки'
    assert p.evaluate("ordLast.list.map(x=>[x.key,x.dose,x.perDoseMl])") == dose
    # Отмена и новое назначение через день: новый курс.
    p.evaluate("""()=>{const c=document.querySelector('[data-naz=genta]');c.checked=false;c.dispatchEvent(new Event('input',{bubbles:true}));c.dispatchEvent(new Event('change',{bubbles:true}));render();bedSave()}"""); day(1)
    p.evaluate("""()=>{document.querySelector('[data-naz=genta]').checked=true;render();bedSave()}"""); assert course('Гентамицин') == '1-е сутки', course('Гентамицин')
    p.fill('#weight', '1300'); p.fill('#weight', '1310'); p.wait_for_timeout(400)
    # 2. Катетер и ИВЛ (лист от 22.12).
    assert p.inner_text('#line-days').split('\n') and 'Катетер' in p.inner_text('#line-days') and 'ИВЛ' in p.inner_text('#line-days')
    chip(p, '#line-days [data-chip-key=cvc]', '2026-12-17'); chip(p, '#line-days [data-chip-key=ivl]', '2026-12-20')
    assert 'катетер 6-е сут.' in p.inner_text('#np-id') and 'ИВЛ 3-и сут.' in p.inner_text('#np-id'), p.inner_text('#np-id')
    p.wait_for_timeout(400); p.evaluate("window.scrollTo(0,0)"); shot('card')
    p.evaluate("$('access').scrollIntoView({block:'center'})"); shot('access')
    day(1); assert 'катетер 7-е сут.' in p.inner_text('#np-id') and 'ИВЛ 4-е сут.' in p.inner_text('#np-id')
    p.reload(); p.evaluate("bedCur||(($('bed').value='1'),bedOpen('1'));show('calc')"); assert 'ИВЛ 4-е сут.' in p.inner_text('#np-id')
    # 3. Дневник: сутки по картe, баланс только по введённому объёму.
    if diary:
        p.evaluate("show('diary')"); p.locator('[data-act=slot][data-slot="08:30"]').click()
        text = lambda: p.input_value('#dy-text')
        assert 'Ампициллин' in text() and '9-е сутки' in text() and 'Кофеин' in text(), text()
        assert 'Центральный катетер 7-е сутки.' in text() and 'ИВЛ 4-е' not in text() and 'Введено' not in text() and 'баланс' not in text()
        p.locator('[data-ck="f.resp.mode"][data-cv=simv]').click(); assert 'ИВЛ 4-е сутки, центральный катетер 7-е сутки.' in text()
        p.fill('[data-dp="f.urine.ml"]', '96'); p.fill('[data-dp="f.urine.h"]', '24'); assert 'баланс' not in text()
        p.fill('[data-dp="f.urine.got"]', '200,5'); assert 'Введено за 24 ч – 200,5 мл, баланс (введено минус моча) +104,5 мл.' in text(), text()
        shot('diary'); p.wait_for_timeout(400); p.evaluate("show('calc')")
    # 4. Сводка: сутки, поддержка, место для пометок только на бумаге; карта из сводки открывается.
    p.fill('#weight', '1340'); p.wait_for_timeout(500)
    p.evaluate("show('shift')"); row = p.inner_text('#shift tr:nth-child(2)')
    assert 'Ампициллин (9-е сут.)' in row.replace('\n', ' ') and '+30 г' in row and 'катетер 7-е сут.' in row and 'ИВЛ 4-е сут.' in row, row
    assert not diary or 'ИВЛ SIMV (23.12 08:30)' in row, row
    assert not p.locator('#shift td.hand').first.is_visible()
    assert 'копии нет' in p.inner_text('#open-link') and p.locator('#open-link[data-stale]').count() == 1
    shot('shift')
    p.evaluate("window.print=()=>{}"); p.click('#shift-go')
    p.emulate_media(media='print'); assert p.evaluate("getComputedStyle(document.querySelector('#shift td.hand')).display") == 'table-cell'
    if SHOT: p.pdf(path=f'{SHOT}/hand.pdf', prefer_css_page_size=True)
    p.emulate_media(media='screen')
    p.evaluate("dispatchEvent(new Event('afterprint'))")
    # 5. Копия: время появляется на кнопке, через сутки кнопка снова напоминает.
    p.click('#open-link'); assert p.evaluate("$('link-backup').open")
    p.fill('#link-pass', 'synthetic-password-1')
    with p.expect_download(): p.click('#link-export')
    p.wait_for_function("$('open-link').textContent.includes('сегодня')"); p.click('#link-close')
    assert p.locator('#open-link[data-stale]').count() == 0
    p.clock.fast_forward(26 * 3600 * 1000); p.wait_for_timeout(200); p.evaluate("show('shift')")
    assert 'вчера' in p.inner_text('#open-link') and p.locator('#open-link[data-stale]').count() == 1
    p.click('#desk-list .d-open'); assert p.locator('#inputs').is_visible()
    # Снят с ИВЛ, катетер удалён вместе со сменой доступа.
    chip(p, '#line-days [data-chip-key=ivl]', drop=True); assert 'ИВЛ' not in p.inner_text('#np-id')
    p.select_option('#access', 'peripheral'); assert 'атетер' not in p.inner_text('#line-days') + p.inner_text('#np-id')
    p.select_option('#access', 'central'); assert '+ Катетер' in p.inner_text('#line-days')
    # Телефон: подписи есть, ширина не ломается.
    p.set_viewport_size({'width': 390, 'height': 844}); p.evaluate("show('calc')"); p.wait_for_timeout(200)
    assert p.evaluate("document.documentElement.scrollWidth") <= 391; shot('phone')
    assert not errors, errors; c.close()

    # 6. Без интернета: первый заход с сетью, затем сервер выключен.
    tmp = Path(tempfile.mkdtemp()); site = tmp / 'neopn'; (site / 'dnevnik').mkdir(parents=True)
    shutil.copy(FILE, site / 'index.html'); shutil.copy(FILE, site / 'dnevnik/index.html'); shutil.copy(ROOT / 'sw.js', site / 'sw.js')
    class H(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a): pass
    srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(H, directory=str(tmp))); srv.daemon_threads = True
    threading.Thread(target=srv.serve_forever, daemon=True).start(); base = f'http://localhost:{srv.server_port}/neopn/'
    c = b.new_context(); p = c.new_page()
    p.goto(base); p.wait_for_function("caches.open('neopn-pages').then(c=>c.keys()).then(k=>k.length===1)")
    p.wait_for_function("navigator.serviceWorker.controller!==null")
    # Новая версия на сайте видна сразу, а не после второго захода.
    page = (site / 'index.html').read_text(encoding='utf-8'); (site / 'index.html').write_text(page.replace('</body>', '<i id="new-build" hidden></i></body>'), encoding='utf-8')
    p.goto(base + '?v=2'); assert p.locator('#new-build').count() == 1
    p.goto(base + 'dnevnik/'); p.wait_for_function("caches.open('neopn-pages').then(c=>c.keys()).then(k=>k.length===2)")
    srv.shutdown(); srv.server_close(); c.set_offline(True)
    for url in (base, base + 'index.html', base + '?start=beds'):
        p.goto(url); assert p.locator('#new-build').count() == 1 and p.locator('#side').count() == 1, url
    p.goto(base + 'dnevnik/'); assert p.locator('#side').count() == 1
    shutil.rmtree(tmp); b.close()
print('OK · course days, lines, backup age, handover, balance, offline' + ('' if diary else ' (без дневников)'))
