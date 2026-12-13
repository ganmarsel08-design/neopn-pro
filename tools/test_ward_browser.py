"""Панель ОРИТН и назначения на синтетических данных."""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH'))
    page = browser.new_page(viewport={'width': 1350, 'height': 800})
    page.set_default_timeout(5000)
    errors = []
    page.on('pageerror', lambda err: errors.append(str(err)))
    page.goto((Path(__file__).resolve().parents[1] / 'NeoPN_Pro.html').as_uri())
    assert page.locator('.ward-row').count() == 4
    assert [row.locator('button').count() for row in page.locator('.ward-row').all()] == [7, 7, 7, 1]
    page.click('[data-cot="3"]')
    page.evaluate("""()=>{
        for (const [key,v] of Object.entries({name:'Тест',card:'403',weight:1530,
                dol:5,total:150,ga:30,gad:2,access:'central'})) $(key).value=v;
        document.querySelector('[data-naz=ampi]').checked=true;
        render();bedSave();
    }""")
    assert page.inner_text('#ward-count') == '1 / 22'
    assert '30+2 нед' in page.inner_text('#ward-data')
    assert page.inner_text('#ward-plan') == '229,5 мл'
    assert 'Основной раствор' in page.inner_text('.ward-orders tfoot')
    assert page.locator('.ward-orders tbody tr').count() == 1
    page.fill('#ords [data-clock]', '10:00')
    page.click('#ords [data-add-time]')
    page.locator('#ords [data-clock]').last.fill('14:00')
    page.click('[data-cot="12"]')
    assert page.evaluate("!ORD.size && !weight.value && !card.value")
    assert page.locator('.ward-orders').is_hidden()
    page.click('[data-cot="3"]')
    assert page.evaluate("clocks['naz:ampi'].join()==='10:00,14:00'")
    page.click('#ward-history')
    assert '14:00' in page.inner_text('#ward-panel')
    page.click('#ward-panel button')
    old = page.evaluate("""()=>{
        let date=new Date(today()+'T00:00Z'), day;
        for(let i=0;i<2;i++){
          date.setUTCDate(date.getUTCDate()-1);day=date.toISOString().slice(0,10);
          const x=bedCollect();x.day=day;x.f.weight=String(1505-i*10);
          daysRec('3',x,day,false);histRec('3',x,day);
        }
        dayOpts();render();return day;
    }""")
    assert '+25 г' in page.inner_text('#ward-data')
    page.click('#ward-trend')
    assert page.locator('#ward-panel figure').count() == 2
    page.select_option('#bedday', old)
    assert page.input_value('#weight') == '1495' and 'Архив' in page.inner_text('#ward-date')
    page.click('#ward-now')
    assert page.input_value('#weight') == '1530'
    page.click('#tab-mon')
    assert page.locator('#view-mon').is_visible()
    page.click('#ward-now')
    page.click('[data-jump=add-meds]')
    assert page.locator('#extra-search').is_visible()
    for width in (980, 768, 390, 360):
        page.set_viewport_size({'width':width, 'height':800})
        assert page.evaluate("document.body.scrollWidth<=innerWidth && ords.scrollWidth<=ords.clientWidth+1"), width
    page.emulate_media(media='print')
    for selector in ('#side', '#ward-data', '#ward-tabs', '#ords'):
        assert not page.locator(selector).is_visible()
    assert not errors, errors
    browser.close()
print('Ward scenarios passed')
