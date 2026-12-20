"""Дневники: подтверждённый текст не меняется сам, при смене фамилии без № карты врач решает, тот ли это ребёнок,
введённый текст не исполняется как разметка, отложенная правка не теряется. Только вымышленные данные."""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright

URL = (Path(__file__).resolve().parents[1] / "NeoPN_Pro.html").as_uri()
FILL = """([id,v])=>{const e=document.getElementById(id);e.value=v;
 e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}))}"""


def card(p, bed, vals):
    p.evaluate("b=>bedOpen(b)", bed)
    for k, v in vals.items():
        p.evaluate(FILL, [k, v])
    p.wait_for_timeout(300)


def stored(p, bed):
    return p.evaluate("b=>JSON.parse(localStorage.getItem('neopn.diary.'+b)||'null')", bed)


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"))
    p = browser.new_page(viewport={"width": 1440, "height": 900})
    p.set_default_timeout(6000)
    errors, dialogs, answer = [], [], {"v": True}
    p.on("pageerror", lambda e: errors.append(str(e)))
    p.on("dialog", lambda d: (dialogs.append(d.message), d.accept() if answer["v"] else d.dismiss()))
    p.goto(URL)

    # 1. Подтверждённая запись не пересобирается, когда в карте меняется масса.
    card(p, "3", {"name": "Альфа", "card": "A-1", "bd": "2026-12-15", "ga": "30", "bw": "1300", "weight": "1280", "total": "120"})
    p.click("#ward-diary")
    p.click('[data-act="slot"][data-slot="08:30"]')
    p.click('.dy-chip[data-ck="f.sev"][data-cv="тяжелое"]')
    p.click("#dy-confirm")
    before = p.input_value("#dy-text")
    assert "Масса тела 1280 г" in before
    p.evaluate("show('calc')")
    p.evaluate(FILL, ["weight", "1350"])
    p.wait_for_timeout(300)
    p.evaluate("show('diary')")
    p.click('[data-act="slot"][data-slot="08:30"]')
    assert p.input_value("#dy-text") == before, "подтверждённый текст изменился сам"
    assert "Подтверждено" in p.inner_text("#dy-state")
    p.wait_for_timeout(400)
    assert stored(p, "3")["entries"][0]["text"] == before
    # «Исправить» — снова черновик, и только тогда текст собирается заново по карте.
    p.click("#dy-confirm")
    assert "Черновик" in p.inner_text("#dy-state")
    p.click('.dy-chip[data-ck="f.dyn"][data-cv="' + p.evaluate("NeoDiary.DYN[0]") + '"]')
    assert "Масса тела 1350 г" in p.input_value("#dy-text")

    # 3. Нет № карты, фамилия другая: «Отмена» — тот же ребёнок, записи остаются.
    card(p, "5", {"name": "Гамма", "card": "", "bd": "2026-12-16", "ga": "32", "bw": "1600", "weight": "1600"})
    p.evaluate("show('diary')")
    p.click('[data-act="slot"][data-slot="12:00"]')
    p.wait_for_timeout(400)
    p.evaluate("show('calc')")
    p.evaluate(FILL, ["name", "Гамма-исправлено"])
    answer["v"] = False
    dialogs.clear()
    p.evaluate("show('diary')")
    assert dialogs and "другой ребёнок" in dialogs[0], dialogs
    p.wait_for_timeout(400)
    s = stored(p, "5")
    assert s["name"] == "Гамма-исправлено" and len(s["entries"]) == 1
    # повторно не спрашивает
    dialogs.clear()
    p.evaluate("show('calc')")
    p.evaluate("show('diary')")
    assert not dialogs
    # «ОК» — другой ребёнок: записи в архив, дневник новой фамилии пуст.
    p.evaluate("show('calc')")
    p.evaluate(FILL, ["name", "Дельта"])
    answer["v"] = True
    p.evaluate("show('diary')")
    assert dialogs
    p.wait_for_timeout(400)
    assert stored(p, "5") is None or not stored(p, "5")["entries"]
    arch = p.evaluate("JSON.parse(localStorage.getItem('neopn.diary.archive'))")
    assert any(a["name"] == "Гамма-исправлено" for a in arch)

    # 4. Разметка во вводе не исполняется.
    bad = '<img src=x onerror="window.__xss=1">'
    card(p, "6", {"name": bad, "card": bad, "bd": "2026-12-16", "ga": "32", "bw": "1600", "weight": "1600"})
    p.evaluate("show('diary')")
    p.click('[data-act="slot"][data-slot="15:00"]')
    p.fill('input[data-dp="f.reasonText"]', bad)
    p.fill('textarea[data-dp="f.labs"]', bad)
    p.click('[data-act="pt"]')
    p.fill('input[data-dp="pt.dxText"]', bad)
    p.click('[data-act="ptclose"]')
    p.click('[data-act="slot"][data-slot="15:00"]')
    p.wait_for_timeout(300)
    assert p.evaluate("window.__xss") is None
    assert p.query_selector('#view-diary img') is None
    assert bad in p.input_value("#dy-text")

    # 5. Правка и сразу переход в другой раздел и обратно — правка не теряется.
    p.click('.dy-chip[data-ck="f.sev"][data-cv="средней тяжести"]')
    p.evaluate("show('calc');show('diary')")
    p.wait_for_timeout(400)
    e = [x for x in stored(p, "6")["entries"] if x["slot"] == "15:00"][0]
    assert e["f"].get("sev") == "средней тяжести"

    # 6. Новая запись берёт из прошлой линии, но не находку «реакции нет».
    p.click('.dy-tog input[data-dp="f.lines.ok"]')
    p.click('.dy-chip[data-ck="f.lines.via"]')
    p.wait_for_timeout(300)
    p.click('[data-act="slot"][data-slot="18:00"]')
    e = p.evaluate("dySel().f.lines||{}")
    assert e.get("via") and not e.get("ok"), e

    assert not errors, errors
    browser.close()
print("diary safety browser: OK")
