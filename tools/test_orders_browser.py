"""Браузерная проверка листа назначений (NeoPN_Pro.html) — сценарии из заключения ChatGPT к коммиту 5b816ff.
Запуск: python3 -I tools/test_orders_browser.py   (нужен playwright и chromium; на выдуманных данных, без сети)
Проверяет в настоящем интерфейсе: очистку дозы и схемы, устаревший расчёт, число введений выше допустимого, массу и пациента у не в/в,
частичную блокировку, гентамицин + амикацин, двойной учёт (ручной объём, Виталипид), надписи вкладок; ошибок консоли нет."""
import os, sys
from playwright.sync_api import sync_playwright

URL = 'file://' + os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'NeoPN_Pro.html')
fails, passed = [], 0


def check(name, cond, extra=''):
    global passed
    if cond:
        passed += 1
        print('ok   ', name)
    else:
        fails.append(name)
        print('FAIL ', name, extra)


def setv(pg, sel, v, *evs):
    for ev in (evs or ('input',)):
        pg.evaluate("([i,v,ev])=>{const e=document.querySelector(i);e.value=v;e.dispatchEvent(new Event(ev,{bubbles:true}))}", [sel, v, ev])
    pg.wait_for_timeout(60)


def states(pg):
    return pg.evaluate("Object.fromEntries(ordLast.list.map(x=>[x.key,x.state]))")


def print_ok(pg):
    return pg.evaluate("printOk")


def genta(pg, dose='6,885'):
    pg.evaluate("show('abx')")
    setv(pg, '#ab-d', 'genta', 'change')
    for i, v in [('#ab-ga', '30'), ('#ab-gd', '2'), ('#ab-pn', '2')]:
        setv(pg, i, v)
    for i, v in [('#ab-i', 'sepsis'), ('#ab-h', '0'), ('#ab-ag', '0'), ('#ab-c', '0'), ('#ab-r', 'normal'), ('#ab-sv', '0'), ('#ab-md', '0'), ('#ab-ps', 'kz')]:
        setv(pg, i, v, 'change', 'input')
    setv(pg, '#ab-pd', dose)
    setv(pg, '#ab-pm', '30')


def times1(pg):
    # гентамицин РК у этого пациента — интервал 36 ч: число введений за сутки вводит врач (допустимо не более 1)
    pg.evaluate("render()")
    setv(pg, '#ords [data-ordt="abx:genta"]', '1')


def fresh(b, errs):
    pg = b.new_page(viewport={'width': 390, 'height': 844})
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
    pg.goto(URL)
    pg.wait_for_timeout(300)
    pg.click('#demo')
    setv(pg, '#access', 'central', 'change', 'input')
    pg.wait_for_timeout(150)
    return pg


def inject(pg, key, expr):
    """Кладёт в лист запись, собранную настоящим адаптером orders.js (расчёт вкладки, которую долго собирать вручную)."""
    pg.evaluate(f"ordSet('{key}',{expr})")
    pg.wait_for_timeout(80)


with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH'))
    errs = []

    # п.1: очистка дозы, схемы; устаревший расчёт
    pg = fresh(b, errs)
    genta(pg)
    check('п.1 интервал 36 ч — число введений вводит врач, до этого не учтено', states(pg).get('abx:genta') == 'pending' and not print_ok(pg), states(pg))
    setv(pg, '#ords [data-ordt="abx:genta"]', '2')
    check('п.1 введено 2 при интервале 36 ч — отказ', states(pg).get('abx:genta') == 'limit', states(pg))
    times1(pg)
    check('п.1 гентамицин из вкладки учтён', states(pg).get('abx:genta') == 'ok', states(pg))
    setv(pg, '#ab-pd', '')
    check('п.1 дозу стёрли — назначение снято', 'abx:genta' not in states(pg), states(pg))
    setv(pg, '#ab-pd', '6,885')
    check('п.1 дозу ввели снова — назначение вернулось, число введений спрашивается заново', states(pg).get('abx:genta') == 'pending', states(pg))
    times1(pg)
    setv(pg, '#ab-ps', '', 'change', 'input')
    check('п.1 схему сняли — назначение снято', 'abx:genta' not in states(pg), states(pg))
    setv(pg, '#ab-ps', 'kz', 'change', 'input')
    times1(pg)
    check('п.1 схему выбрали снова — назначение вернулось', states(pg).get('abx:genta') == 'ok', states(pg))
    setv(pg, '#ab-d', 'amik', 'change')
    setv(pg, '#ab-pn', '5')
    check('п.1 возраст изменили при другом препарате — гентамицин устарел, печать заблокирована',
          states(pg).get('abx:genta') == 'stale' and not print_ok(pg), states(pg))
    pg.evaluate("show('calc')")
    check('п.1 причина показана на вкладке расчёта', 'устарело' in pg.inner_text('#ords') and 'Блок' in pg.inner_text('#msgs'))
    pg.close()

    # п.2: число введений выше допустимого (нагрузочная доза — одно введение)
    pg = fresh(b, errs)
    inject(pg, 'abx:vanco', "ordAbx({id:'vanco',name:'Ванкомицин',prep:{volumeMl:1.8},opt:{label:'x',doseMg:{lo:9,hi:9},intervalH:12,loadingMg:18},doseMg:18,kg:1.53})")
    pg.evaluate("show('calc')")
    check('п.2 кратность не ясна — ожидание числа введений', states(pg).get('abx:vanco') == 'pending' and not print_ok(pg), states(pg))
    setv(pg, '#ords [data-ordt="abx:vanco"]', '2')
    check('п.2 введено 2 при нагрузочной дозе — отказ', states(pg).get('abx:vanco') == 'limit' and not print_ok(pg) and 'больше допустимого' in pg.inner_text('#ords'), states(pg))
    setv(pg, '#ords [data-ordt="abx:vanco"]', '1')
    check('п.2 введено 1 — принято', states(pg).get('abx:vanco') == 'ok', states(pg))
    pg.close()

    # п.3: масса и пациент у не в/в
    pg = fresh(b, errs)
    inject(pg, 's3:ibu', "ordS3({id:'ibu',name:'Ибупрофен',prep:{volumeMl:0.6,doseMg:12},opt:{intervalH:24},route:'oral',kg:1.6})")
    check('п.3 внутрь, масса не совпала — блок', states(pg).get('s3:ibu') == 'weight' and not print_ok(pg), states(pg))
    inject(pg, 's3:ibu', "ordS3({id:'ibu',name:'Ибупрофен',prep:{volumeMl:0.6,doseMg:12},opt:{intervalH:24},route:'oral',kg:1.53})")
    check('п.3 внутрь, масса совпала — только в листе', states(pg).get('s3:ibu') == 'info', states(pg))
    setv(pg, '#card', 'Э-999')
    check('п.3 карта пациента изменилась — назначение другого пациента, блок', states(pg).get('s3:ibu') == 'patient' and not print_ok(pg), states(pg))
    pg.close()

    # п.4: частичная блокировка
    pg = fresh(b, errs)
    inject(pg, 's5:immu', "ordS5({id:'immu',name:'Иммунорел',prep:{volumeMl:3,rateBlocked:'скорость инфузии не рассчитывается'},opt:{unit:'г',route:'iv',intervalH:[12,12]},dose:0.6,kg:1.53})")
    check('п.4 частично заблокированное приготовление не учтено', states(pg).get('s5:immu') == 'partial' and not print_ok(pg), states(pg))
    pg.close()

    # п.5: гентамицин и амикацин
    pg = fresh(b, errs)
    genta(pg)
    times1(pg)
    inject(pg, 'abx:amik', "ordAbx({id:'amik',name:'Амикацин',prep:{volumeMl:1.1},opt:{label:'x',doseMg:{lo:16,hi:16},intervalH:24},doseMg:16,kg:1.53})")
    st = states(pg)
    check('п.5 гентамицин и амикацин вместе — оба не учтены, печать заблокирована',
          st.get('abx:genta') == 'conflict' and st.get('abx:amik') == 'conflict' and not print_ok(pg), st)
    pg.evaluate("show('calc')")
    pg.click('#ords [data-ordx="abx:amik"]')
    pg.wait_for_timeout(100)
    check('п.5 амикацин убрали — гентамицин снова учтён', states(pg).get('abx:genta') == 'ok', states(pg))
    pg.close()

    # п.6: двойной учёт
    pg = fresh(b, errs)
    genta(pg)
    times1(pg)
    pg.evaluate("show('calc')")
    setv(pg, '#drugs', '2')
    check('п.6 ручной объём и объём вкладки — без подтверждения не складываются',
          states(pg).get('abx:genta') == 'dup' and not print_ok(pg) and pg.locator('#ords [data-ordc="manual"]').count() == 1, states(pg))
    pg.check('#ords [data-ordc="manual"]')
    pg.wait_for_timeout(120)
    check('п.6 врач подтвердил, что это другие препараты — объём учтён', states(pg).get('abx:genta') == 'ok', states(pg))
    setv(pg, '#drugs', '2.5')
    check('п.6 ручной объём изменился — подтверждение снято', states(pg).get('abx:genta') == 'dup', states(pg))
    setv(pg, '#drugs', '')
    inject(pg, 's5:vitalip', "ordS5({id:'vitalip',name:'Виталипид',prep:{volumeMl:4.8},opt:{unit:'мл'},dose:4.8,kg:1.53})")
    check('п.6 Виталипид без подтверждения не учитывается', states(pg).get('s5:vitalip') == 'dup' and pg.locator('#ords [data-ordc="s5:vitalip"]').count() == 1, states(pg))
    pg.check('#ords [data-ordc="s5:vitalip"]')
    pg.wait_for_timeout(120)
    check('п.6 Виталипид подтверждён — учтён', states(pg).get('s5:vitalip') == 'ok', states(pg))
    pg.on('dialog', lambda d: d.accept())
    pg.click('#newpt')
    pg.wait_for_timeout(200)
    check('п.6 «Новый пациент» очищает лист и подтверждения', pg.evaluate("ORD.size===0&&Object.keys(ORD_C).length===0"))
    pg.close()

    # п.7: надписи вкладок
    pg = fresh(b, errs)
    txt = pg.evaluate("document.body.textContent")
    check('п.7 устаревших надписей «ничего не передаётся» нет', 'ничего не передаётся' not in txt and 'в расчёт ПП не передаётся' not in txt)
    check('п.7 во вкладках сказано про лист назначений', all('лист назначений' in pg.evaluate(f"document.getElementById('view-{v}').textContent") for v in ('abx', 's3', 's5', 'ely', 'ino')))
    pg.close()

    check('ошибок консоли нет', not errs, errs)
    b.close()

print(f'\n{passed} passed, {len(fails)} failed')
sys.exit(1 if fails else 0)
