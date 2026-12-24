"""Помощник по короткой фразе (tools/assist.py): вводит только названное, считает сама NeoPN, в репозиторий не пишет. Только вымышленные данные."""
import json, os, sys, tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]; sys.path.insert(0, str(ROOT / 'tools'))
from assist import run

PAGE = Path(os.getenv('NEOPN_HTML') or ROOT / 'NeoPN_Pro.html'); CH = os.getenv('CHROMIUM_PATH') or None; NOW = '2026-12-24T07:10:00Z'
JOB = {'bed': '5', 'card': {'name': 'Синтетика К.', 'bd': '2026-12-24', 'ga': '31', 'gad': '3', 'bw': '1490', 'weight': '1490', 'total': '80', 'aa': '2', 'fat': '1', 'access': 'central'}, 'naz': ['ampi', 'genta'],
       'pt': {'sex': 'м', 'dx': ['rds', 'preterm']}, 'primary': {'p': {'apgar': '5/7'}, 'say': 'на сипапе, фио2 30, чсс 148'}}


def refused(job, out):
    try: run(job, out, PAGE, CH, NOW)
    except SystemExit as e: return str(e)
    raise AssertionError('должен был отказаться')


with tempfile.TemporaryDirectory() as t:
    out = Path(t) / 'a'; r = run(JOB, out, PAGE, CH, NOW); one = (out / 'pervichnyj-osmotr.txt').read_text()
    # 80 мл/кг × 1,49 кг = 119,2 мл; дозы и кратность — из схемы самой программы.
    assert r['расчёт'] == {'в/в, мл': 119.2, 'энтерально, мл': 0, 'белок, г/кг': 2, 'жиры, г/кг': 1, 'СУГ, мг/кг/мин': 3.6} and r['лист'] == 'готов' and not r['не названо'] and not r['НЕ СОШЛОСЬ'] and 'ошибки программы' not in r, r
    assert [x.split(' · ')[0] for x in r['препараты']] == ['Ампициллин', 'Гентамицин'] and (out / 'list-naznachenij.pdf').read_bytes()[:4] == b'%PDF'
    assert 'CPAP' in one and 'ЧСС – 148' in one and 'Sat ___' in one.replace('Sat – ___', 'Sat ___') and '5/7' in one and 'Гентамицин' in one, one
    # Следующая фраза продолжает того же ребёнка: меняется только названное.
    r = run({'bed': '5', 'off': ['genta'], 'diary': [{'slot': '12:00', 'say': 'заинтубировали, симв, кожа бледная'}]}, out, PAGE, CH, NOW); two = (out / 'dnevnik-12-00.txt').read_text()
    assert r['карта']['weight'] == '1490' and [x.split(' · ')[0] for x in r['препараты']] == ['Ампициллин'] and 'SIMV' in two and 'Кожные покровы бледные' in two and 'ЧСС – ___' in two, (r, two)
    assert 'другой ребёнок' in refused({'bed': '5', 'card': {'bd': '2026-12-20', 'weight': '900'}}, out)
    # Инотроп: доза названа — скорость считает программа, препарат стоит на листе и в дневнике. Чего нет на листе, о том сказано.
    r = run({'bed': '5', 'ino': {'dopa': 5}, 'naz': ['vanco'], 'diary': [{'slot': '12:00'}]}, out, PAGE, CH, NOW); dopa = next(x for x in r['препараты'] if x.startswith('Допамин'))
    assert len(r['НЕ СОШЛОСЬ']) == 1 and 'Ванкомицин' in r['НЕ СОШЛОСЬ'][0] and 'мл/ч' in dopa and 'допамин' in r['тексты']['dnevnik-12-00']['проверьте'], r
    r = run({'bed': '5', 'off': ['dopa', 'vanco']}, out, PAGE, CH, NOW); assert not r['НЕ СОШЛОСЬ'] and [x.split(' · ')[0] for x in r['препараты']] == ['Ампициллин'], r
    # Не названо — пусто и сказано об этом; лист не печатается, и прошлый не остаётся.
    r = run({'bed': '6', 'card': {'bw': '900'}}, out, PAGE, CH, NOW); assert 'ФПЖ' in r['не названо'] and 'масса сегодня' in r['не названо'] and r['лист'].startswith('закрыт') and not (out / 'list-naznachenij.pdf').exists(), r
    assert 'Не понял' in refused({'bed': '5', 'card': {'вес': '1'}}, out) and 'репозитория' in refused(JOB, ROOT / 'tools' / 'zz') and not (ROOT / 'tools' / 'zz').exists()
    # Файл открывается на другом компьютере; его собственные койки не тронуты.
    word = r['пароль файла']
    with sync_playwright() as pw:
        b = pw.chromium.launch(executable_path=CH); p = b.new_page(); p.set_default_timeout(8000); p.on('dialog', lambda d: d.accept()); p.clock.install(time=NOW); p.goto(PAGE.resolve().as_uri())
        p.evaluate("()=>{$('bed').value='3';bedOpen('3');$('name').value='Свой';$('weight').value='1200';render();bedSave();show('shift');$('open-link').click();$('link-backup').open=true}")
        p.fill('#link-pass', word); p.set_input_files('#link-file', str(out / 'kojka-6.neopn')); p.click('#link-import'); p.wait_for_function("/Восстановлено/.test($('link-result').textContent)")
        assert p.evaluate("[bedGet('3').f.name,bedGet('5').f.name,JSON.parse(localStorage.getItem(diaryKey('5'))).entries.length]") == ['Свой', 'Синтетика К.', 2]; b.close()
print('Assistant: only spoken values, own calculation, transfer file and refusals pass')
