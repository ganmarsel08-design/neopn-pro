"""Standalone desktop review: stale + access blocker, preserve clinician edits."""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright

html = Path(os.getenv('NEOPN_HTML', Path(__file__).resolve().parents[1] / 'NeoPN_Pro.html')).resolve()
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH'))
    p = browser.new_page(viewport={'width': 1366, 'height': 768})
    errors = []
    p.on('pageerror', lambda e: errors.append(str(e)))
    p.clock.install(time='2026-12-14T11:00:00Z')
    p.goto(html.as_uri())
    ev = p.evaluate
    ev("""()=>{
      window.printed=[];
      window.print=()=>{printed.push($('prn-sheet').innerText);dispatchEvent(new Event('afterprint'))};
      $('bed').value='4';bedOpen('4');
      for(const [k,v] of Object.entries({name:'Synthetic',card:'COMPACT-TEST-4',weight:1500,bw:1500,
        dol:4,total:155,ga:32,gad:1,access:'central',enteral:48,milk:'Гр.молоко'}))$(k).value=v;
      render();bedSave();
    }""")
    # Real desktop entry from the day card when the source calculation needs review.
    ev("$('access').value='unknown';$('drugs').value=8;render()")
    p.click('#print')
    go = p.locator('#prn-go')
    assert p.locator('#view-prn').is_visible() and go.is_disabled()
    assert not p.locator('#prn-msgs').evaluate('(el)=>el.open')
    p.locator('#prn-sheet td[contenteditable]').first.fill('SYNTHETIC MANUAL EDIT')
    p.locator('#prn-ok').check()
    assert go.is_enabled()  # Existing non-carry manual override unchanged.
    ev("$('weight').value=1510;render()")
    assert ev("prnEd>0&&prnSrc!==prnSig()&&$('prn-ok').checked")
    assert go.is_disabled() and p.locator('#prn-ok').is_hidden()
    assert p.locator('#prn-msgs .msg').count() == 0
    assert 'Расчёт изменился' in p.inner_text('#prn-status')
    p.locator('#prn-msgs summary').click()
    assert 'Тип венозного доступа не указан' in p.inner_text('#prn-reasons')
    ev("$('prn-go').click()")
    assert ev("printed.length===0")
    p.click('#prn-copy')
    assert ev("""$('prn-edits').value.includes('SYNTHETIC MANUAL EDIT') &&
      $('prn-edits').selectionEnd-$('prn-edits').selectionStart===$('prn-edits').value.length""")
    p.once('dialog', lambda d: d.dismiss())
    p.click('#prn-reload')
    assert go.is_disabled() and 'SYNTHETIC MANUAL EDIT' in p.inner_text('#prn-sheet')
    p.once('dialog', lambda d: d.accept())
    p.click('#prn-reload')
    assert 'SYNTHETIC MANUAL EDIT' not in p.inner_text('#prn-sheet')
    assert p.locator('#prn-edits').is_hidden() and p.locator('#prn-edits').input_value() == ''
    assert go.is_disabled() and p.locator('#prn-ok').is_visible()
    assert p.inner_text('#prn-status') == 'Тип венозного доступа не указан.'
    ev("$('access').value='central';$('drugs').value='';render()")
    assert go.is_enabled() and p.locator('#prn-msgs').is_hidden() and p.locator('#prn-status').is_hidden()
    go.click()
    assert ev("printed.length===1&&printed[0].includes('COMPACT-TEST-4')")
    # препараты при периферическом доступе: замечание есть, печать открыта (решение врача 22.12.2026)
    ev("$('access').value='peripheral';$('drugs').value='1.1';render()")
    assert 'осмолярность препаратов (1,1 мл) неизвестна' in p.text_content('#msgs')
    if ev("prnSrc!==prnSig()"):p.click('#prn-reload')
    assert go.is_enabled() and p.locator('#prn-msgs').is_hidden(), p.inner_text('#prn-reasons')
    go.click(); assert ev("printed.length===2&&printOk"); ev("printed.pop();$('access').value='central';$('drugs').value='';render()")
    if ev("prnSrc!==prnSig()"):p.click('#prn-reload')
    ev("workDay='2026-12-13';prnState();$('prn-go').click()")
    assert go.is_disabled() and ev("printed.length===1")
    ev("workDay=activeShift();prnWho='another-sheet';prnState();$('prn-go').click()")
    assert go.is_disabled() and ev("printed.length===1")
    assert not errors, errors
    print('OK · compact review, synthetic fixture, stale protection, osmolarity, manual selection and reload confirmation', html.name)
    browser.close()
