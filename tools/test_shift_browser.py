"""Synthetic shift, print, time and history scenarios. Run with Python and Playwright."""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright

url = (Path(__file__).resolve().parents[1] / 'NeoPN_Pro.html').as_uri()
with sync_playwright() as playwright:
    browser = playwright.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH'))
    page = browser.new_page(viewport={'width': 1440, 'height': 960})
    errors = []
    page.on('pageerror', lambda err: errors.append(str(err)))
    page.set_default_timeout(6000)
    page.goto(url)
    page.select_option('#bed', '3')
    page.evaluate("""()=>{
      for(const [k,v] of Object.entries({name:'Тест',card:'Э-403',weight:1530,dol:1,total:150,ga:30,gad:2,access:'central'}))$(k).value=v;
      syncInoW();
      for(const x of INO)$('ir-'+x.id).value='0,5';
      inoRender();
      document.querySelector('[data-naz=ampi]').checked=true;
      render(); bedSave();
    }""")
    assert page.evaluate('printOk && ordLast.list.length===5')
    assert page.locator('#sheet .inf-recipe').count() == 4
    assert page.evaluate("gridMap(sheet.querySelector('table.xp')).A19.textContent")== ''
    fluid = page.evaluate('last.r.drugs')
    page.locator('[data-clock="naz:ampi"]').last.fill('08:45')
    page.locator('[data-clock="ino:adr"]').last.fill('00:10')
    page.click('#add-meds summary')
    page.fill('#extra-search','Fortumi')
    page.select_option('#extra-name','naz:ceftaz')
    assert not page.locator('[data-naz="ceftaz"]').is_checked()
    assert page.evaluate('ORD.size===5')
    page.fill('#extra-search','Biogaja')
    page.select_option('#extra-name', label='БиоГая')
    page.fill('#extra-form','Тестовая форма')
    page.fill('#extra-dose','1')
    page.select_option('#extra-unit', label='кап.')
    page.select_option('#extra-route','oral')
    page.fill('#extra-count','2')
    page.fill('#extra-clock','10:00')
    page.click('#extra-hours [data-add-time]')
    page.locator('#extra-hours input').last.fill('14:00')
    page.click('#manual-form button[type=submit]')
    assert page.evaluate('printOk && ordLast.list.length===6')
    assert page.evaluate('last.r.drugs') == fluid
    assert page.evaluate("""()=>{const g=gridMap(sheet.querySelector('table.xp'));return [g.A19,g.C19,g.A31,g.C31].map(x=>x.textContent)}""")==['08:45','ч/з 12 ч','10:00','14:00']
    assert page.evaluate("""()=>[...sheet.querySelectorAll('.inf-recipe')].every(td=>td.scrollWidth<=td.clientWidth+1 && td.textContent.includes('мкг/кг/мин') && !/24 ч|мл\\/ч|= 12/.test(td.textContent))""")
    assert '00:10' in page.inner_text('#sheet [data-c="AI33"]')
    assert page.evaluate("fentonClip(nazPatient(nazPtV()),'Девочка','26,5','')").splitlines()[-1]=='30 2/7,1530,26.5,'
    page.click('#tab-prn')
    assert '08:45' in page.inner_text('#prn-sheet')
    page.click('#tab-shift')
    page.click('[data-bed-action=history]')
    for term in ['ПМВ 30+2','БиоГая','Адреналин','08:45','10:00','14:00','00:10']:
        assert term in page.inner_text('#shift-detail')
    page.click('[data-bed-action=open]')
    page.reload()
    page.wait_for_function("bedCur==='3' && ORD.size===6")
    assert page.evaluate("clocks['naz:ampi'][0]==='08:45' && clocks['ino:adr'][0]==='00:10' && clocks['manual:биогая'].join()==='10:00,14:00'")
    page.locator('[data-hours="manual:биогая"] [data-remove-time="0"]').click()
    assert page.evaluate("gridMap(sheet.querySelector('table.xp')).A31.textContent==='14:00'")
    page.select_option('#bed','4')
    assert page.evaluate("ORD.size===0 && !Object.keys(clocks).length")
    page.select_option('#bed','3')
    page.locator('[data-clock="naz:ampi"]').first.fill('')
    assert page.evaluate("printOk && gridMap(sheet.querySelector('table.xp')).A19.textContent===''")
    page.click('#tab-shift')
    page.set_viewport_size({'width':390,'height':844})
    page.click('[data-bed-action=delete]')  # dismissed by default
    assert page.evaluate("!!bedGet('3')")
    page.once('dialog',lambda dialog: dialog.accept())
    page.click('[data-bed-action=delete]')
    page.evaluate('bedSave()')
    assert page.evaluate("!bedGet('3')&&!daysGet('3')&&!histGet('3')&&!bedCur&&!ORD.size")
    assert not errors, errors
    browser.close()
print('Shift and print scenarios passed')
