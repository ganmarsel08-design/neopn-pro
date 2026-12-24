"""Дневники в зашифрованной копии: копия с дневниками (NPN2) восстанавливает карты, дневники и архив;
копия без дневников пишется в прежнем формате NPN1 и открывается как раньше; занятая койка и её дневник
не перезаписываются. Только вымышленные данные."""
import os
import tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright

URL = (Path(__file__).resolve().parents[1] / "NeoPN_Pro.html").as_uri()
FILL = """([id,v])=>{const e=document.getElementById(id);e.value=v;
 e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}))}"""
PASS = "test-password-diary"


def page(browser, errors):
    p = browser.new_context(viewport={"width": 1440, "height": 900}, accept_downloads=True).new_page()
    p.set_default_timeout(8000)
    p.on("pageerror", lambda e: errors.append(str(e)))
    p.on("dialog", lambda d: d.accept())
    p.goto(URL)
    return p


def kid(p, bed, name, card):
    p.evaluate("b=>bedOpen(b)", bed)
    for k, v in {"name": name, "card": card, "bd": "2026-12-15", "ga": "30", "bw": "1300", "weight": "1280"}.items():
        p.evaluate(FILL, [k, v])
    p.wait_for_timeout(300)


def entry(p, slot, sev, confirm):
    p.evaluate("show('diary')")
    p.click(f'[data-act="slot"][data-slot="{slot}"]')
    if p.locator('[data-ck="f.sev"]').count() == 0: p.click('[data-act=wide]')
    p.click(f'.dy-chip[data-ck="f.sev"][data-cv="{sev}"]')
    if confirm:
        p.click("#dy-confirm")
    p.wait_for_timeout(400)


def export(p, dest):
    p.evaluate("show('shift')")
    p.click("#open-link")
    p.evaluate("$('link-backup').open=true")
    p.fill("#link-pass", PASS)
    with p.expect_download() as down:
        p.click("#link-export")
    down.value.save_as(dest)
    t = p.text_content("#link-result")
    p.click("#link-close")
    return t


def restore(p, src):
    p.evaluate("show('shift')")
    p.click("#open-link")
    p.evaluate("$('link-backup').open=true")
    p.set_input_files("#link-file", str(src))
    p.fill("#link-pass", PASS)
    p.click("#link-import")
    p.wait_for_function("$('link-result').textContent.length>0")
    t = p.text_content("#link-result")
    p.evaluate("$('link-result').textContent=''")
    p.click("#link-close")
    return t


with sync_playwright() as pw, tempfile.TemporaryDirectory() as tmp:
    browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"))
    errors = []

    # Источник: два ребёнка с дневниками, один без; выписанный ребёнок — в архиве дневников.
    a = page(browser, errors)
    kid(a, "3", "Копия-Альфа", "К-1")
    entry(a, "08:30", "тяжелое", True)
    entry(a, "12:00", "средней тяжести", False)
    kid(a, "4", "Копия-Бета", "К-2")
    kid(a, "5", "Копия-Гамма", "К-3")
    entry(a, "12:00", "тяжелое", True)
    a.evaluate("bedOpen('4');bedDel('5')")
    a.wait_for_timeout(300)
    assert a.evaluate("!bedGet('5') && JSON.parse(localStorage.getItem('neopn.diary.archive'))[0].name") == "Копия-Гамма"
    kid(a, "6", "Копия-Дельта", "К-4")
    entry(a, "15:00", "тяжелое", False)
    alpha = a.evaluate("JSON.parse(localStorage.getItem('neopn.diary.3'))")
    assert len(alpha["entries"]) == 2
    f2 = Path(tmp) / "with-diary.neopn"
    msg = export(a, f2)
    raw = f2.read_bytes()
    assert raw[:4] == b"NPN2", raw[:4]
    assert "Копия-Альфа".encode() not in raw and "тяжелое".encode() not in raw, "копия не зашифрована"
    assert "дневников — 2" in msg and "архив" in msg, msg

    # Новое устройство: восстанавливаются карты, дневники, архив и подпись врача.
    b = page(browser, errors)
    b.evaluate("localStorage.setItem('neopn.diary.doctor','')")
    msg = restore(b, f2)
    assert "Восстановлено коек — 3" in msg and "дневников — 2" in msg and "в архив дневников — 1" in msg, msg
    got = b.evaluate("JSON.parse(localStorage.getItem('neopn.diary.3'))")
    assert got == alpha, "дневник восстановлен не полностью"
    assert b.evaluate("localStorage.getItem('neopn.diary.4')") is None
    arch = b.evaluate("JSON.parse(localStorage.getItem('neopn.diary.archive'))")
    assert [x["name"] for x in arch] == ["Копия-Гамма"]
    b.evaluate("bedOpen('3');show('diary')")
    b.wait_for_selector('[data-act="slot"][data-slot="08:30"].ok')
    assert "Копия-Альфа" in b.inner_text(".dy-who")
    # повторное восстановление того же файла: койки заняты — ничего не дублируется
    msg = restore(b, f2)
    assert "Свободных мест" in msg, msg
    assert len(b.evaluate("JSON.parse(localStorage.getItem('neopn.diary.archive'))")) == 1

    # Занятая койка: её карта и дневник не перезаписываются, остальные восстанавливаются.
    c = page(browser, errors)
    kid(c, "3", "Своя-Омега", "О-1")
    entry(c, "18:00", "крайне тяжелое", True)
    own = c.evaluate("localStorage.getItem('neopn.diary.3')")
    msg = restore(c, f2)
    assert "Пропущены занятые койки 3" in msg and "дневников — 1" in msg, msg
    assert c.evaluate("localStorage.getItem('neopn.diary.3')") == own
    assert c.evaluate("bedGet('3').f.name") == "Своя-Омега"
    assert c.evaluate("JSON.parse(localStorage.getItem('neopn.diary.6')).name") == "Копия-Дельта"

    # Без дневников — прежний формат NPN1, открывается как раньше.
    d = page(browser, errors)
    kid(d, "8", "Без-Дневника", "Б-1")
    f1 = Path(tmp) / "plain.neopn"
    msg = export(d, f1)
    assert f1.read_bytes()[:4] == b"NPN1" and "дневник" not in msg, msg
    e = page(browser, errors)
    msg = restore(e, f1)
    assert "Восстановлено коек — 1." in msg, msg
    assert e.evaluate("bedGet('8').f.name") == "Без-Дневника"

    # Испорченный файл с дневниками — отказ целиком, ничего не записано.
    bad = Path(tmp) / "bad.neopn"
    bad.write_bytes(raw[:-5] + b"xxxxx")
    g = page(browser, errors)
    msg = restore(g, bad)
    assert "Не удалось" in msg, msg
    assert g.evaluate("bedIds.every(i=>!bedGet(i)) && !localStorage.getItem('neopn.diary.3')")

    assert not errors, errors
    browser.close()
print("diary backup browser: OK")
