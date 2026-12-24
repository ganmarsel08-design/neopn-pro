"""Дневник заполняет осмотр по диагнозу, врач меняет то, что не сходится. Только вымышленные данные."""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright

URL = Path(os.getenv('NEOPN_HTML') or Path(__file__).resolve().parents[1] / 'NeoPN_Pro.html').resolve().as_uri()
SHOT = os.getenv('SHOT_DIR')
KID = dict(name='Синтетика Осмотр', card='D1', bd='2026-12-18', weight='1300', bw='1250', ga='29', gad='0', total='140', enteral='')

with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH') or None)
    p = b.new_page(viewport={'width': 1440, 'height': 1000}, device_scale_factor=2); errors, asked = [], []
    p.set_default_timeout(6000)
    p.on('pageerror', lambda e: errors.append(str(e))); p.on('dialog', lambda d: (asked.append(d.message), d.accept()))
    p.clock.install(time='2026-12-22T04:00:00Z'); p.goto(URL); p.click('[data-cot="1"]')
    p.evaluate("(o)=>{for(const [k,v] of Object.entries(o))$(k).value=v;autoDol();render();bedSave();show('diary')}", KID)
    text = lambda: p.input_value('#dy-text')
    chip = lambda path, v: p.locator(f'.dy-chip[data-ck="{path}"][data-cv="{v}"]')
    slot = lambda s: p.click(f'[data-act=slot][data-slot="{s}"]')
    on = lambda path: p.evaluate("k=>[...document.querySelectorAll('.dy-chip.on')].filter(c=>c.dataset.ck===k).map(c=>c.dataset.cv)", path)
    # Диагноза нет: ничего не придумано, есть одна подсказка.
    slot('08:30'); assert 'Состояние ребенка ___' in text() and 'ожные покровы' not in text()
    p.click('.dy-tools [data-act=pt]'); chip('pt.dx', 'rds').click(); chip('pt.dx', 'preterm').click(); p.click('[data-act=ptclose]')
    # Пустая запись заполняется сама.
    slot('08:30'); t = text()
    assert 'Состояние ребенка тяжелое, за счет респираторных нарушений с ДН ___ степени на фоне незрелости' in t, t
    assert 'втяжение нижней апертуры' in t and 'Пупочный остаток' in t and 'Т – ___' in t and 'Назначения получает' not in t
    assert 'Черновик' in p.inner_text('#dy-state') and 'предложен по диагнозу' in p.inner_text('.dy-form')
    # Режим поддержки: ДН и «аппаратное дыхание» следуют за ним, свой выбор врача не меняется.
    chip('f.resp.mode', 'cpap').click(); assert 'с ДН II степени' in text() and 'аппаратн' not in text()
    chip('f.resp.mode', 'simv').click(); assert 'с ДН III степени' in text() and 'акте аппаратного дыхания' in text() and 'плачем' not in text()
    chip('f.dn', 'II').click(); chip('f.resp.mode', 'cpap').click(); assert 'с ДН II степени' in text() and 'аппаратн' not in text()
    # Одно нажатие заменяет противоположную фразу, порядок сохраняется.
    chip('f.exam.skin', 'кожные покровы бледные').click(); chip('f.exam.skin', 'конечности прохладные').click()
    assert on('f.exam.skin') == ['кожные покровы бледные', 'конечности прохладные', 'чистые от высыпаний'], on('f.exam.skin')
    assert 'Кожные покровы бледные, конечности прохладные, чистые от высыпаний.' in text()
    chip('f.exam.ausc', 'выслушиваются влажные хрипы').click(); assert 'хрипов нет' not in text()
    if SHOT: p.wait_for_timeout(1900); p.screenshot(path=f'{SHOT}/dx.png')
    p.click('#dy-confirm')
    # Следующая запись берёт поправленное врачом; короткий дневник — без пупка и ПЖК.
    slot('12:00'); t = text()
    assert 'Кожные покровы бледные, конечности прохладные' in t and 'влажные хрипы' in t and 'Пупочный' not in t and 'клетчатка' not in t, t
    assert 'перенесён из записи 22.12.2026 08:30' in p.inner_text('.dy-form') and p.locator('[data-act=carry]').count() == 0
    p.click('[data-act=wide]')
    p.click('input[data-dp="f.full"]'); assert 'Пупочный остаток' in text() and 'клетчатка' in text()
    p.click('input[data-dp="f.full"]'); assert 'Пупочный' not in text()
    # Диагноз изменился: замена осмотра по кнопке, показатели остаются.
    p.fill('[data-dp="f.vit.t"]', '36,8'); p.click('[data-act=pt]'); chip('pt.dx', 'nec').click(); p.click('[data-act=ptclose]')
    slot('12:00'); assert 'Живот мягкий' in text(); asked.clear(); p.click('[data-act=byDx]'); t = text()
    assert len(asked) == 1 and 'Живот вздут, напряжен, болезненный' in t and 'Энтерально не кормится' in t and 'Т – 36,8' in t, t
    assert p.locator('.dy-chip.on[data-cv="напряжен"]').count() == 1
    p.locator('.dy-chip.on[data-cv="напряжен"]').click(); assert 'напряжен,' not in text().split('Неврол')[0]
    # Подтверждённая запись сама не меняется.
    slot('08:30'); assert 'Живот мягкий' in text() and 'Подтверждено' in p.inner_text('#dy-state') and 'предложен' not in p.inner_text('.dy-form')
    p.wait_for_timeout(400); p.reload(); p.evaluate("show('diary')"); slot('08:30'); assert 'Подтверждено' in p.inner_text('#dy-state')
    # Первичный осмотр и запись «сейчас» тоже заполняются.
    p.click('[data-act=extra]'); assert 'Состояние ребенка тяжелое' in text()
    p.set_viewport_size({'width': 390, 'height': 844}); p.wait_for_timeout(200)
    assert p.evaluate('document.documentElement.scrollWidth') <= 391
    if SHOT: p.screenshot(path=f'{SHOT}/dxphone.png')
    assert not errors, errors; b.close()
print('OK · diary exam from diagnosis, one-tap replacement, carried corrections, nothing measured invented')
