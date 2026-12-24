"""Помощники дневника: питание из карты, «Проверьте», показатели вне нормы, голос, этапный эпикриз. Только вымышленные данные; распознавание речи подменено."""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright

URL = Path(os.getenv('NEOPN_HTML') or Path(__file__).resolve().parents[1] / 'NeoPN_Pro.html').resolve().as_uri()
KID = dict(name='Синтетика Помощник', card='Q1', bd='2026-12-14', weight='1300', bw='1250', ga='29', gad='0', total='140', aa='3', milk='PRE NAN', enteral='80')
FAKE = """window.SR={avail:'unavailable',log:[]};class R{constructor(){SR.cur=this;SR.log.push('new')}start(){SR.log.push(this.processLocally?'local':'net')}
stop(){SR.log.push('stop');setTimeout(()=>this.onend(),0)}abort(){SR.log.push('abort');setTimeout(()=>this.onend(),0)}}
R.available=async()=>SR.avail;R.install=async()=>{SR.log.push('install');SR.avail='available';return true};window.SpeechRecognition=window.webkitSpeechRecognition=R;
window.hear=(...a)=>SR.cur.onresult({results:a.map(t=>Object.assign([{transcript:t}],{isFinal:true}))})"""


def start(b, asked, errors, fake=FAKE, **o):
    c = b.new_context(**(o or dict(viewport={'width': 1366, 'height': 900}))); p = c.new_page(); p.set_default_timeout(6000)
    p.on('pageerror', lambda e: errors.append(str(e))); p.on('dialog', lambda d: (asked.append(d.message), d.accept() if asked.ok else d.dismiss()))
    p.add_init_script(fake); p.clock.install(time='2026-12-24T05:00:00Z'); p.goto(URL)
    p.evaluate("(o)=>{$('bed').value='1';bedOpen('1');for(const [k,v] of Object.entries(o))$(k).value=v;autoDol();render();bedSave();show('diary');DY.store.pt={dx:['rds','preterm']};dySave();dyRender()}", KID)
    return p


class Asked(list): ok = True


with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH') or None); errors, asked = [], Asked()
    p = start(b, asked, errors)
    text = lambda: p.input_value('#dy-text')
    slot = lambda s: p.click(f'[data-act=slot][data-slot="{s}"]')
    chip = lambda path, v: p.locator(f'.dy-chip[data-ck="{path}"][data-cv="{v}"]')
    check = lambda: p.inner_text('#dy-check')
    card = lambda js: p.evaluate("(js)=>{show('calc');new Function(js)();render();bedSave();show('diary')}", js)
    hush = lambda: (p.clock.run_for(2600), p.wait_for_timeout(60), p.clock.run_for(400), p.wait_for_timeout(60))

    # 1. Питание приходит из карты само; противоречий нет — плашки нет.
    slot('08:30'); assert 'по 10 мл смеси PRE NAN через ___ каждые 3 часа (80 мл/сут)' in text() and 'На частичном парентеральном' in text(), text()
    assert not p.is_visible('#dy-check') and p.locator('.dy-off').count() == 0
    chip('f.resp.mode', 'simv').click(); chip('f.feed.route', 'ж/зонд').click()
    # Изменили в карте объём: следующая запись берёт новый, а эта подсказывает разницу и меняется одной кнопкой.
    card("$('enteral').value='96'"); assert 'в карте кормление 96 мл/сут, а в дневнике — 80' in check() and '80 мл/сут' in text()
    slot('12:00'); assert 'по 12 мл смеси PRE NAN через ж/зонд' in text() and '(96 мл/сут)' in text() and 'питание — из карты' in p.inner_text('.dy-form')
    slot('08:30'); p.click('[data-act=takeCard]'); assert '(96 мл/сут)' in text() and not p.is_visible('#dy-check')
    # Объёмы по часам и «каждые 2 часа» — как набрано в карте.
    card("fhSet(2);document.querySelectorAll('[data-fh]').forEach((i,n)=>i.value=n<2?'0':'4+1,5');document.querySelector('[data-fh]').dispatchEvent(new Event('input',{bubbles:true}))")
    slot('15:00'); assert 'по 4+1,5 мл' in text() and 'каждые 2 часа (55 мл/сут)' in text(), text()

    # 2. Противоречие с картой видно сразу и не мешает подтвердить.
    card("lines.ivl='2026-12-22'"); assert not p.is_visible('#dy-check')
    p.fill('#dy-q', 'экстубировали на сипап'); p.press('#dy-q', 'Enter'); assert check() == 'Проверьте: в карте отмечена ИВЛ, а в дневнике — CPAP.' and p.locator('#dy-check button').count() == 0
    assert 'отмечена ИВЛ' not in text()
    chip('f.dyn', 'с положительной динамикой').click(); p.click('#dy-confirm'); assert 'Подтверждено' in p.inner_text('#dy-state') and not p.is_visible('#dy-check')
    card("lines.ivl=''")

    # 3. Вне нормы: поле цветом и норма под ним; при вводе не мигает, после исправления пропадает.
    slot('18:00'); p.click('[data-dp="f.vit.hr"]'); p.keyboard.type('190'); assert p.locator('.dy-off').count() == 0
    p.keyboard.press('Tab'); assert p.evaluate("[...document.querySelectorAll('.dy-off')].map(e=>e.dataset.n)") == ['100–180']
    p.fill('[data-dp="f.vit.hr"]', '150'); p.keyboard.press('Tab'); assert p.locator('.dy-off').count() == 0
    p.fill('#dy-q', 'сатурация 85'); p.press('#dy-q', 'Enter'); assert p.evaluate("document.querySelector('.dy-off').dataset.n") == '≥ 90' and 'Sat 85%' in text() and '≥ 90' not in text()
    p.fill('[data-dp="f.vit.t"]', '63'); p.keyboard.press('Tab'); assert 'опечатка?' in p.evaluate("[...document.querySelectorAll('.dy-off')].map(e=>e.dataset.n)")

    # 4. Голос: без распознавания на устройстве — сначала вопрос; отказ — микрофон не включается.
    asked.clear(); asked.ok = False; p.click('.dy-mic'); p.wait_for_timeout(60); assert len(asked) == 1 and 'Не называйте фамилию' in asked[0] and p.evaluate("SR.log.length") == 0
    asked.ok = True; p.click('.dy-mic'); p.wait_for_timeout(60); assert p.evaluate("SR.log") == ['new', 'net'] and 'on' in p.get_attribute('.dy-mic', 'class') and p.inner_text('#dy-said') == 'Говорите…'
    before = text(); p.evaluate("hear('кожа бледная')"); p.evaluate("hear('кожа бледная живот вздут','фио два тридцать пять')")
    assert p.input_value('#dy-q') == 'кожа бледная живот вздут, FiO2 35' and 'живот вздут' in p.inner_text('#dy-said') and text() == before
    hush(); assert 'Кожные покровы бледные' in text() and 'FiO₂ 35%' in text() and 'on' not in p.get_attribute('.dy-mic', 'class') and p.input_value('#dy-q') == ''
    p.click('[data-act=unquick]'); assert p.input_value('#dy-q') == 'кожа бледная живот вздут, FiO2 35' and text() == before; p.fill('#dy-q', '')
    # Второй раз не спрашивает; набранное не теряется; тишина — понятный ответ.
    n = len(asked); p.fill('#dy-q', 'тонус снижен'); p.click('.dy-mic'); p.wait_for_timeout(400); assert len(asked) == n
    p.evaluate("SR.cur&&SR.cur.onresult&&hear('стул два раза')"); hush(); assert 'Стул 2 раза' in text() and 'гипотония' in text(), text()
    p.click('.dy-mic'); p.wait_for_timeout(60); p.clock.run_for(8100); p.wait_for_timeout(60); assert 'Ничего не услышал' in p.inner_text('#dy-said')
    # «Вчера … сегодня …» вслух, без запятых: показателем становится только сегодняшнее.
    p.click('.dy-mic'); p.wait_for_timeout(60); p.evaluate("hear('вчера сатурация восемьдесят пять сегодня девяносто четыре')"); hush(); assert 'Sat 94%' in text() and 'Вчера сатурация 85.' in text() and p.input_value('[data-dp="f.vit.spo2"]') == '94', text()
    # Ушли в другую запись или вкладку — микрофон выключен, сказанное никуда не вписано.
    p.click('.dy-mic'); p.wait_for_timeout(60); p.evaluate("window.old=SR.cur"); slot('21:00'); t = text(); assert p.evaluate("SR.log.at(-1)") == 'abort'
    p.evaluate("old.onresult({results:[Object.assign([{transcript:'судороги'}],{isFinal:true})]})"); hush(); assert text() == t
    p.click('.dy-mic'); p.wait_for_timeout(60); p.evaluate("show('calc')"); p.evaluate("hear('судороги')"); assert p.evaluate("SR.log.at(-1)") == 'abort'; p.evaluate("show('diary')"); assert 'удорог' not in text()
    p.click('.dy-mic'); p.wait_for_timeout(60); p.evaluate("SR.cur.onerror({error:'not-allowed'});SR.cur.onend()"); assert 'Нет доступа к микрофону' in p.inner_text('#dy-said')
    # Язык можно распознавать на устройстве: один раз загрузить, дальше звук никуда не уходит.
    p.evaluate("SR.avail='downloadable';SR.log=[]"); p.click('.dy-mic'); p.wait_for_timeout(60); assert 'голос никуда не отправляется' in asked[-1] and p.evaluate("SR.log") == ['install'] and 'Готово' in p.inner_text('#dy-said')
    p.click('.dy-mic'); p.wait_for_timeout(60); assert p.evaluate("SR.log.at(-1)") == 'local'; p.click('.dy-mic'); p.wait_for_timeout(60)

    # 5. Этапный эпикриз на сегодня — одной кнопкой, из дневников.
    p.click('summary:has-text("Эпикриз")'); assert p.locator('[data-act=newepi]').all_inner_texts() == ['Этапный эпикриз (11 сутки)', 'Этапный эпикриз (3 сутки)', 'Переводной эпикриз', 'Выписной эпикриз']
    p.click('[data-act=newepi][data-kind=stage]'); t = text()
    assert t.startswith('Этапный эпикриз (11 сутки)') and '24.12.2026 – состояние тяжелое; энтеральное кормление' in t and 'Получает энтеральное кормление' in t and not p.is_visible('#dy-check'), t
    p.wait_for_timeout(100); p.clock.run_for(600); p.reload(); p.evaluate("show('diary')"); slot('12:00'); assert '(96 мл/сут)' in text()
    # Прошлая смена с сегодняшней картой не сверяется.
    p.click('[data-act=day][data-n="-1"]'); slot('12:00'); assert 'энтеральное' not in text() and not p.is_visible('#dy-check'), text()

    # Браузер без распознавания: микрофона нет, строка работает как раньше.
    q = start(b, asked, errors, 'delete window.SpeechRecognition;delete window.webkitSpeechRecognition'); q.click('[data-act=slot][data-slot="08:30"]'); assert q.locator('#dy-q').count() == 1 and q.locator('.dy-mic').count() == 0
    # Телефон: всё помещается в ширину.
    m = start(b, asked, errors, viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True); m.click('[data-act=slot][data-slot="08:30"]'); m.click('[data-act=slot][data-slot="12:00"]')
    m.fill('[data-dp="f.vit.bp"]', '35/18'); m.fill('[data-dp="f.vit.spo2"]', '80'); m.press('[data-dp="f.vit.spo2"]', 'Tab')
    assert m.locator('.dy-off').count() == 2 and m.is_visible('.dy-mic') and m.evaluate("document.documentElement.scrollWidth<=innerWidth")
    assert not errors, errors; b.close(); print('Diary helpers: card feed, checks, norms, voice and staged epicrisis pass')
