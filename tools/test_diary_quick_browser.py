"""«Что изменилось» одной строкой: повторный дневник продолжает прошлый, врач пишет только изменения. Только вымышленные данные."""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright

URL = Path(os.getenv('NEOPN_HTML') or Path(__file__).resolve().parents[1] / 'NeoPN_Pro.html').resolve().as_uri()
KID = dict(name='Синтетика Динамика', card='Q1', bd='2026-12-18', weight='1300', bw='1250', ga='29', gad='0', total='140', enteral='')


def start(p):
    p.set_default_timeout(6000); p.clock.install(time='2026-12-22T04:00:00Z'); p.goto(URL)
    p.evaluate("(o)=>{$('bed').value='1';bedOpen('1');for(const [k,v] of Object.entries(o))$(k).value=v;autoDol();render();bedSave();show('diary');DY.store.pt={dx:['rds','preterm']};dySave();dyRender()}", KID)


with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH') or None)
    p = b.new_page(viewport={'width': 1366, 'height': 900}); errors, asked = [], []
    p.on('pageerror', lambda e: errors.append(str(e))); p.on('dialog', lambda d: (asked.append(d.message), d.accept())); start(p)
    text = lambda: p.input_value('#dy-text')
    slot = lambda s: p.click(f'[data-act=slot][data-slot="{s}"]')
    chip = lambda path, v: p.locator(f'.dy-chip[data-ck="{path}"][data-cv="{v}"]')
    # Первая запись — как раньше: весь осмотр открыт.
    slot('08:30'); assert p.locator('[data-ck="f.sev"]').count() == 4 and p.locator('[data-act=wide]').count() == 0
    chip('f.resp.mode', 'cpap').click(); p.fill('[data-dp="f.resp.fio2"]', '30'); p.fill('[data-dp="f.resp.map"]', '6'); p.click('input[data-dp="f.photo"]')
    # Повторная: текст готов, на экране одна строка, четыре кнопки динамики и показатели.
    slot('12:00'); t0 = text()
    assert 'CPAP' in t0 and 'FiO₂ 30%' in t0 and 'Кожные покровы розовые' in t0 and 'Проводится фототерапия' in t0, t0
    assert p.locator('.dy-form .dy-chip').count() == 4 and p.locator('.dy-form input').count() == 5 and p.locator('[data-ck="f.sev"]').count() == 0
    # Пока врач пишет, видно, как программа поняла; запись меняется только по Enter.
    p.click('#dy-q'); p.keyboard.type('стало хуже, кожа мраморная, заинтубировали, дали кровь')
    assert 'кожа с мраморным рисунком · ИВЛ · ДН III' in p.inner_text('#dy-said') and '«дали кровь»' in p.inner_text('#dy-said') and text() == t0
    p.keyboard.press('Enter'); t = text()
    assert 'с отрицательной динамикой' in t and 'с мраморным рисунком' in t and 'инвазивная ИВЛ в режиме ___' in t and 'Дали кровь.' in t and 'CPAP → ИВЛ' in t, t
    assert p.evaluate("document.activeElement.id") == 'dy-q' and p.input_value('#dy-q') == '' and 'on' in chip('f.dyn', 'с отрицательной динамикой').get_attribute('class')
    # Режим не угадан: выбор одной кнопкой, затем параметры.
    chip('f.resp.mode', 'simv').click(); assert 'P/SIMV' in text()
    p.fill('[data-dp="f.resp.fio2"]', '60'); p.fill('[data-dp="f.resp.pip"]', '20'); assert 'FiO₂ 60%; PIP 20' in text() and '___' in text()
    # Строка вносится и без Enter, а нажатие, снявшее фокус, срабатывает.
    p.click('#dy-q'); p.keyboard.type('пеер 5, мап 9'); p.click('#dy-confirm'); assert 'PEEP 5' in text() and 'MAP 9' in text()
    assert 'Подтверждено' in p.inner_text('#dy-state'), p.inner_text('#dy-state')
    p.wait_for_timeout(400); assert 'Подтверждено' in p.inner_text('#dy-state')
    # Подтверждённая запись после новой строки снова черновик; «Отменить» возвращает прежнее и сам текст строки.
    p.fill('#dy-q', 'кожа бледная'); p.press('#dy-q', 'Enter'); assert 'Черновик' in p.inner_text('#dy-state') and 'Кожные покровы бледные' in text()
    p.click('[data-act=unquick]'); assert 'Кожные покровы розовые' in text() and p.input_value('#dy-q') == 'кожа бледная' and 'P/SIMV' in text()
    p.fill('#dy-q', '')
    # Весь осмотр открывается одной кнопкой, правка там и строка вместе не спорят.
    p.click('[data-act=wide]'); chip('f.exam.skin', 'акроцианоз').click(); p.fill('#dy-q', 'кожа бледная'); p.press('#dy-q', 'Enter')
    assert 'бледные' in text() and 'акроцианоз' in text() and 'on' in chip('f.exam.skin', 'кожные покровы бледные').get_attribute('class')
    p.click('.dy-tools [data-act=wide]'); assert p.locator('[data-ck="f.sev"]').count() == 0
    # Следующая запись продолжает находки, но не события; ИВЛ и параметры на месте.
    slot('15:00'); t = text(); assert 'бледные' in t and 'акроцианоз' in t and 'P/SIMV' in t and 'PEEP 5' in t and 'Дали кровь' not in t and 'отрицательной' not in t, t
    chip('f.dyn', 'без динамики').click(); assert 'без динамики' in text()
    # Ручной текст не переписывается, об этом сказано.
    p.fill('#dy-text', 'мой текст'); p.fill('#dy-q', 'живот вздут'); p.press('#dy-q', 'Enter'); assert text() == 'мой текст' and 'Собрать заново' in p.inner_text('#dy-said')
    p.click('[data-act=regen]'); assert 'вздут' in text()
    # Разметка из строки не выполняется; запись переживает перезагрузку.
    p.fill('#dy-q', '<img src=x onerror="window.__x=1">'); p.press('#dy-q', 'Enter'); p.wait_for_timeout(400); assert p.evaluate("window.__x") is None and p.locator('#view-diary img').count() == 0
    p.reload(); p.evaluate("show('diary')"); slot('12:00'); assert 'P/SIMV' in text() and 'Дали кровь.' in text()
    # Картинка и полоска койки понимают «ИВЛ» без режима.
    slot('18:00'); p.fill('#dy-q', 'экстубировали'); p.press('#dy-q', 'Enter'); assert 'Респираторная поддержка: ___' in text() and 'Режим' not in p.inner_text('.dy-quick') and p.locator('.dy-quick [data-ck="f.resp.mode"]').count() == 6
    chip('f.resp.mode', 'cpap').click(); p.fill('#dy-q', 'интубировали'); p.press('#dy-q', 'Enter'); p.wait_for_timeout(300)
    assert p.evaluate("neoLook.support({mode:'ivl',at:'2026-12-22T12:00'},null).kind") == p.evaluate("neoLook.support({mode:'simv',at:'2026-12-22T12:00'},null).kind")
    # Дописал строку и сразу перешёл в поле: курсор и набранное не пропадают.
    slot('21:00'); p.click('#dy-q'); p.keyboard.type('кожа иктеричная, чсс 140'); p.click('[data-dp="f.vit.spo2"]'); p.keyboard.type('9'); p.wait_for_timeout(400); p.keyboard.type('4')
    assert p.evaluate("document.activeElement.dataset.dp") == 'f.vit.spo2' and p.input_value('[data-dp="f.vit.hr"]') == '140' and 'Sat 94%' in text() and 'ЧСС – 140' in text() and 'иктеричные' in text(), text()
    assert 'Изменено: ' in p.inner_text('#dy-said') and 'иктеричные' in p.inner_text('#dy-said')
    # Длинная строка видна целиком, перевод строки с клавиатуры телефона её вносит.
    h = p.locator('#dy-q').bounding_box()['height']; p.fill('#dy-q', 'кожа бледная, мраморная, живот вздут, застойное по зонду, гемодинамика нестабильная, перистальтика вялая, крик слабый')
    assert p.locator('#dy-q').bounding_box()['height'] > h + 10 and p.evaluate("$('dy-q').scrollHeight<=$('dy-q').offsetHeight")
    p.keyboard.insert_text('\n'); assert p.input_value('#dy-q') == '' and 'вздут' in text() and p.locator('#dy-q').bounding_box()['height'] == h
    # Телефон: ничего не выходит за край, строка крупная.
    c = b.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True); m = c.new_page(); m.on('pageerror', lambda e: errors.append(str(e))); start(m)
    m.tap('[data-act=slot][data-slot="08:30"]'); m.tap('[data-act=slot][data-slot="12:00"]'); m.tap('#dy-q'); m.keyboard.type('кожа бледная'); m.tap('.dy-chip[data-ck="f.dyn"][data-cv="без динамики"]'); m.wait_for_timeout(400)
    assert 'бледные' in m.input_value('#dy-text') and 'без динамики' in m.input_value('#dy-text') and 'on' in m.get_attribute('.dy-chip[data-ck="f.dyn"][data-cv="без динамики"]', 'class')
    assert m.evaluate('document.documentElement.scrollWidth') <= 391 and m.locator('#dy-q').bounding_box()['height'] >= 40
    assert not errors, errors
    b.close()
print('Что изменилось: все проверки пройдены')
