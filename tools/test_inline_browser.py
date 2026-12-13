"""Ручные правки на нижнем бланке, общий лист и печать. Только вымышленные данные."""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH'))
    p = browser.new_page(viewport={'width': 1440, 'height': 950})
    p.set_default_timeout(6000)
    errors = []
    p.on('pageerror', lambda err: errors.append(str(err)))
    p.goto((Path(__file__).resolve().parents[1] / 'NeoPN_Pro.html').as_uri())
    p.click('[data-cot="4"]')
    p.evaluate("""()=>{
        for(const [k,v] of Object.entries({name:'Тест',card:'999',weight:950,bw:930,dol:3,
              total:145,ga:27,gad:1,access:'central'}))$(k).value=v;
        document.querySelector('[data-naz=ampi]').checked=true;
        render();
        window.calls=0;window.print=()=>{window.calls++};
        window.cell=k=>gridMap($('prn-sheet').querySelector('table.xp'))[k];
        window.markCells=()=>{for(const key of ['H19','H20','H31'])cell(key).dataset.testCell=key};
        markCells();
    }""")
    assert p.evaluate('printOk'),p.inner_text('#msgs')
    assert p.locator('[data-pnw=refeeding]').count()==1
    assert 'рефидинг' not in p.inner_text('#sheet')
    assert p.locator('#sheet .rp').count()==0
    assert p.evaluate("cell('H20').colSpan===8 && cell('P31').colSpan===4 && cell('A37').colSpan===31")
    before = p.evaluate("JSON.stringify(last)")
    def box(key):
        return p.locator('[data-test-cell="'+key+'"]')
    assert 'Ампи' in box('H19').inner_text()
    box('H19').click()
    p.keyboard.press('Control+a')
    p.keyboard.press('Backspace')
    assert box('H19').inner_text().strip()==''
    box('H20').click()
    p.keyboard.insert_text('Дополнение')
    box('H31').fill('Строка')
    assert p.evaluate("JSON.stringify(last)")==before
    assert p.evaluate("calcSheet.textContent.includes('Ампи') && !calcSheet.textContent.includes('Дополнение')")
    assert p.evaluate("prnEd===3")
    p.click('#tab-prn')
    assert 'Дополнение' in p.inner_text('#prn-sheet')
    box('H31').fill('Уточнение')
    p.click('#ward-now')
    assert 'Уточнение' in p.inner_text('#sheet')
    p.click('#edit-print')
    assert p.evaluate("calls===1 && document.body.classList.contains('prn-mode')")
    p.emulate_media(media='print')
    assert p.locator('#prn-sheet').is_visible() and p.locator('#prn-monsheet').is_visible()
    assert p.locator('.sheet-tools').is_hidden()
    assert box('H19').inner_text().strip()=='' and box('H20').inner_text()=='Дополнение'
    assert box('H20').evaluate("c=>getComputedStyle(c).backgroundColor!=='rgb(255, 243, 176)'")
    if os.getenv('CHECK_PDF'):
        p.pdf(path=os.environ['CHECK_PDF'], prefer_css_page_size=True, print_background=True)
    p.emulate_media(media='screen')
    p.evaluate("dispatchEvent(new Event('afterprint'))")
    assert 'Дополнение' in p.inner_text('#sheet')
    p.click('#print')
    assert p.evaluate('calls===2')
    p.evaluate("dispatchEvent(new Event('afterprint'))")
    p.fill('#weight','980')
    assert 'изменился' in p.inner_text('#edit-status')
    p.click('#print')
    assert p.evaluate("calls===2 && $('prn-go').disabled")
    p.once('dialog', lambda dialog:dialog.accept())
    p.click('#prn-reload')
    p.click('#ward-now')
    assert 'Ампи' in p.inner_text('#sheet') and 'Дополнение' not in p.inner_text('#sheet')
    p.evaluate('markCells()')
    box('H20').fill('Временная')
    p.click('[data-cot="5"]')
    assert 'Временная' not in p.text_content('#prn-sheet')
    p.click('[data-cot="4"]')
    assert 'Временная' not in p.inner_text('#sheet')
    p.evaluate('markCells()')
    box('H20').fill('Проверка')
    p.once('dialog', lambda dialog:dialog.dismiss())
    p.click('#edit-reset')
    assert box('H20').inner_text()=='Проверка'
    p.once('dialog', lambda dialog:dialog.accept())
    p.click('#edit-reset')
    assert 'Проверка' not in p.inner_text('#prn-sheet')
    assert not errors,errors
    browser.close()
print('Inline editing and print scenarios passed')
