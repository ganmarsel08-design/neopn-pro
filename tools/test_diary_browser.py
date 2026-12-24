"""Дневники в карте ребёнка: данные из карты, текст, подтверждение, перезагрузка, перемещение и обмен коек,
архив при освобождении койки, другой ребёнок на койке, телефон. Только вымышленные данные."""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright

URL = (Path(__file__).resolve().parents[1] / "NeoPN_Pro.html").as_uri()
FILL = """([id,v])=>{const e=document.getElementById(id);e.value=v;
 e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}))}"""


def kid(p, bed, name, card, bd):
    p.evaluate("b=>bedOpen(b)", bed)
    for k, v in {"name": name, "card": card, "bd": bd, "ga": "30", "bw": "1300", "weight": "1280", "total": "120"}.items():
        p.evaluate(FILL, [k, v])
    p.wait_for_timeout(300)


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"))
    p = browser.new_page(viewport={"width": 1440, "height": 900})
    p.set_default_timeout(6000)
    errors = []
    p.on("pageerror", lambda e: errors.append(str(e)))
    p.on("dialog", lambda d: d.accept())
    p.goto(URL)

    kid(p, "3", "Альфа", "A-1", "2026-12-15")
    p.click("#ward-diary")
    assert "Альфа" in p.inner_text(".dy-who") and "№ A-1" in p.inner_text(".dy-who")
    p.click('[data-act="slot"][data-slot="08:30"]')
    text = p.input_value("#dy-text")
    assert text.startswith("Совместный осмотр.") and "Альфа" in text
    # без выбора врача — ни одной придуманной находки, только пропуски
    assert "Т – ___" in text and "Состояние ребенка ___" in text and "удовлетвор" not in text
    p.click('.dy-chip[data-ck="f.sev"][data-cv="тяжелое"]')
    assert "Состояние ребенка тяжелое" in p.input_value("#dy-text")
    p.click("#dy-confirm")
    assert "Подтверждено" in p.inner_text("#dy-state")

    # перезагрузка на открытом разделе «Дневники» не ломает запуск и восстанавливает койку
    p.reload()
    p.wait_for_selector('[data-act="slot"][data-slot="08:30"].ok')
    assert p.evaluate("bedCur") == "3"

    # правка и сразу перемещение — запись уезжает с ребёнком, не остаётся на прежней койке
    p.click('[data-act="slot"][data-slot="12:00"]')
    p.click('[data-act=wide]')  # повторная запись: осмотр свёрнут
    p.click('.dy-chip[data-ck="f.sev"][data-cv="средней тяжести"]')
    p.evaluate("moveBed('3','9')")
    p.wait_for_timeout(400)
    s = p.evaluate("JSON.parse(localStorage.getItem('neopn.diary.9'))")
    assert p.evaluate("localStorage.getItem('neopn.diary.3')") is None
    assert s["name"] == "Альфа" and len(s["entries"]) == 2
    assert any(e["f"].get("sev") == "средней тяжести" for e in s["entries"])

    # обмен двух занятых коек — дневники меняются вместе с детьми
    kid(p, "4", "Бета", "B-2", "2026-12-18")
    p.evaluate("show('diary')")
    p.click('[data-act="slot"][data-slot="15:00"]')
    p.wait_for_timeout(400)
    p.evaluate("moveBed('4','9')")
    p.wait_for_timeout(400)
    assert p.evaluate("JSON.parse(localStorage.getItem('neopn.diary.4')).name") == "Альфа"
    assert p.evaluate("JSON.parse(localStorage.getItem('neopn.diary.9')).name") == "Бета"

    # освобождение койки — дневники в архиве, не удалены
    p.evaluate("bedDel('4')")
    arch = p.evaluate("JSON.parse(localStorage.getItem('neopn.diary.archive'))")
    assert arch[0]["name"] == "Альфа" and arch[0]["reason"] == "Койка освобождена"

    # другой ребёнок на той же койке (другие № карты и фамилия) — записи прежнего уходят в архив
    p.evaluate("bedOpen('9')")
    p.evaluate(FILL, ["card", "G-3"])
    p.evaluate(FILL, ["name", "Гамма"])
    p.evaluate("show('diary')")
    assert p.evaluate("DY.store.name") == "Гамма" and p.evaluate("DY.store.entries.length") == 0
    assert p.evaluate("JSON.parse(localStorage.getItem('neopn.diary.archive'))[0].name") == "Бета"

    # телефон: вкладка «Дневник», все интервалы смены видны без прокрутки вбок
    m = browser.new_page(**pw.devices["iPhone 13"])
    m.on("pageerror", lambda e: errors.append(str(e)))
    m.goto(URL)
    m.evaluate("bedOpen('5')")
    m.evaluate(FILL, ["name", "Дельта"])
    m.tap('#tabbar [data-g="diary"]')
    m.wait_for_selector('[data-act="slot"][data-slot="06:00"]')
    vw = m.evaluate("innerWidth")
    for slot in ["08:30", "21:00", "06:00"]:
        box = m.locator(f'[data-act="slot"][data-slot="{slot}"]').bounding_box()
        assert box["x"] >= 0 and box["x"] + box["width"] <= vw, slot
    assert m.evaluate("document.documentElement.scrollWidth") <= vw

    assert not errors, errors
    browser.close()
print("OK · diary from card, no invented findings, confirm, reload, move, swap, archive, other child, phone")
