"""Схема залов в сводке: дети на своих местах, поддержка видна, выбор, свободная койка, перенос, список. Только вымышленные данные."""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright

URL = Path(os.getenv('NEOPN_HTML') or Path(__file__).resolve().parents[1] / 'NeoPN_Pro.html').resolve().as_uri()
KID = """([b,name,w,ivl])=>{$('bed').value=b;bedOpen(b);for(const [k,v] of Object.entries({name,card:'П-'+b,bd:'2026-12-18',ga:30,bw:w,weight:w,total:140}))$(k).value=v;if(ivl)lines.ivl=ivl;autoDol();render();bedSave()}"""

def drag(p, a, z):   # настоящими движениями мыши: drag_to сам прокручивает страницу и хватает соседнюю койку
    A, Z = (p.locator(f'[data-plan="{n}"]').bounding_box() for n in (a, z))
    p.mouse.move(A['x'] + 40, A['y'] + 40); p.mouse.down(); p.mouse.move(A['x'] + 60, A['y'] + 42)
    p.mouse.move(Z['x'] + 40, Z['y'] + 40, steps=4); p.mouse.up()

with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH') or None)
    p = b.new_page(viewport={'width': 1366, 'height': 900}); errors, asked, answer = [], [], {'ok': True}
    p.set_default_timeout(6000)
    p.on('pageerror', lambda e: errors.append(str(e)))
    p.on('dialog', lambda d: (asked.append(d.message), d.accept() if answer['ok'] else d.dismiss()))
    p.clock.install(time='2026-12-22T06:00:00Z'); p.goto(URL)
    bad = '<img src=x onerror="window.__x=1">'
    for k in (['1', 'С. Первый', 800, '2026-12-20'], ['9', 'С. Девятый', 3300, ''], ['22', bad, 1900, '']): p.evaluate(KID, k)
    p.click('#tab-shift'); cot = lambda n: p.locator(f'[data-plan="{n}"]')
    # Три зала по 7 и септическая палата; каждая койка один раз и в своём зале.
    rooms = p.evaluate("[...document.querySelectorAll('.pl-room')].map(r=>[r.querySelector('b').textContent,[...r.querySelectorAll('[data-plan]')].map(x=>+x.dataset.plan).sort((a,b)=>a-b)])")
    assert rooms == [['Зал 1', list(range(1, 8))], ['Зал 2', list(range(8, 15))], ['Зал 3', list(range(15, 22))], ['Септическая палата', [22]]], rooms
    assert p.locator('.pl-cot:not(.pl-free)').count() == 3 and p.locator('.pl-free').count() == 19
    assert 'С. Первый' in cot(1).inner_text() and '800 г' in cot(1).inner_text() and p.evaluate("window.__x") is None and p.locator('.pl-ward img').count() == 0
    # ИВЛ видно и на кувезе, и в шапке зала; у свободной койки ребёнка нет.
    assert cot(1).get_attribute('data-resp') == 'ivl' and 'ИВЛ 1' in p.inner_text('.pl-room >> nth=0') and 'ИВЛ' not in p.inner_text('.pl-room >> nth=1')
    assert cot(3).locator('.pl-baby').count() == 0 and cot(9).locator('.pl-baby').count() == 1
    size = lambda n: cot(n).locator('.pl-baby').evaluate("e=>+/scale\\(([\\d.]+)/.exec(e.getAttribute('style'))[1]"); assert size(1) < size(9) <= 1
    # Нажатие показывает ребёнка справа, зал отдельно крупнее.
    cot(9).click(); assert 'С. Девятый' in p.inner_text('.d-preview') and 'pl-on' in cot(9).get_attribute('class') and p.evaluate("document.activeElement.dataset.plan") == '9'
    w = cot(9).bounding_box()['width']; p.click('[data-room="2"]'); assert p.locator('.pl-room').count() == 1 and cot(9).bounding_box()['width'] > w * 1.6
    p.click('[data-room="0"]')
    # Перенос мышью: спрашивает, как и раньше; «Отмена» ничего не меняет.
    answer['ok'] = False; drag(p, 1, 5); p.wait_for_timeout(200); assert len(asked) == 1 and 'койку 5' in asked[0] and cot(1).locator('.pl-baby').count() == 1, asked
    answer['ok'] = True; drag(p, 1, 5); cot(5).locator('.pl-baby').wait_for(); assert len(asked) == 2 and cot(1).locator('.pl-baby').count() == 0 and 'С. Первый' in cot(5).inner_text()
    # Список прежний и запоминается; со списка обратно на схему.
    p.click('[data-room="8"]'); assert p.locator('.d-beds tbody tr').count() == 3 and p.locator('.pl-ward').count() == 0 and p.locator('.np-freebed').count() == 19
    p.reload(); p.click('#tab-shift'); assert p.locator('.d-beds').count() == 1; p.click('[data-room="7"]'); assert p.locator('.pl-ward').count() == 1
    # Прошлый день — только просмотр: ни переноса, ни новой карты.
    p.click('#shift-calendar button >> nth=0'); assert p.evaluate("calendarDay") == '2026-12-21'
    assert p.locator('.pl-free:not([disabled])').count() == 0 and p.locator('[data-plan][draggable=true]').count() == 0
    p.click('#shift-calendar button:has-text("Сегодня")'); assert p.evaluate("calendarDay") == '' and p.locator('.pl-free:not([disabled])').count() == 19
    # Свободный кувез открывает новую карту этой койки.
    cot(12).click(); assert p.evaluate("$('bed').value") == '12' and p.is_visible('#name') and p.input_value('#name') == ''
    # В печать сводки схема не попадает; на телефоне сводка прежняя.
    p.click('#tab-shift'); p.evaluate("document.body.classList.remove('noprint-all');document.body.classList.add('shift-mode')"); p.emulate_media(media='print')
    assert not p.locator('.pl-ward').is_visible() and p.locator('#shift .shift-t').is_visible()
    p.emulate_media(media='screen'); p.evaluate("document.body.classList.remove('shift-mode')")
    p.set_viewport_size({'width': 390, 'height': 844}); p.wait_for_timeout(300); assert p.locator('.pl-ward').count() == 0 and p.locator('#shift .shift-t').is_visible()
    assert not errors, errors
    b.close()
print('Схема залов: все проверки пройдены')
