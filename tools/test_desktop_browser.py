"""Desktop overview, manual schedule and saved rows. Synthetic data only."""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"))
    p = browser.new_page(viewport={"width": 1366, "height": 768})
    p.set_default_timeout(6000)
    errors = []
    p.on("pageerror", lambda e: errors.append(str(e)))
    p.goto((Path(__file__).resolve().parents[1]/"NeoPN_Pro.html").as_uri())
    p.emulate_media(reduced_motion="no-preference")
    assert p.is_visible(".cot .neo-head") and not p.locator(".cot text").count()
    assert p.evaluate("document.querySelector('.cot').getAnimations({subtree:true}).length") >= 6
    p.emulate_media(reduced_motion="reduce")
    assert not p.evaluate("document.querySelector('.cot').getAnimations({subtree:true}).length")
    p.emulate_media(media="print")
    assert not p.is_visible(".cot")
    p.emulate_media(media="screen")
    p.evaluate("""()=>{
      for(const b of ['8','22']){
       $('bed').value=b;bedOpen(b);
       for(const [k,v] of Object.entries({name:'Тест <b>'+b,card:'test-'+b,
          weight:1500,dol:5,ga:30,total:150,access:'central'}))$(k).value=v;
       document.querySelector('[data-naz=ampi]').checked=true;
       if(b==='8')clocks['naz:ampi']=['10:00','14:00'];
       else carryFrom=addDate(today(),-1);
       render();bedSave();
      }
      show('shift');
    }""")
    p.click('[data-room="8"]')
    assert p.locator(".d-beds tbody tr").count()==2
    p.click('[data-room="5"]')
    assert p.locator(".d-beds tbody tr").count()==1
    p.click('[data-room="4"]')
    assert 'Тест <b>22' in p.inner_text('.d-preview')
    p.click('.d-open')
    p.click('#desk-time')
    assert 'Без времени' in p.inner_text('#desk-hours')
    p.click('#tab-shift')
    p.click('[data-pick="8"]')
    p.click('.d-open')
    assert p.evaluate("bedCur==='8'")
    before=p.evaluate("[JSON.stringify(last.r),$('sheet').innerHTML,JSON.stringify(bedGet('8'))]")
    assert p.is_visible('#np-card') and p.locator('.np-metric').count()==5
    assert '14:00' in p.inner_text('#np-card .np-times')
    p.click('#np-card .np-dose')
    assert p.is_visible('dialog[open]')
    p.keyboard.press('Escape')
    p.click('.cot')
    assert not p.is_visible('.neo-head') and not p.is_visible('.neo-chart')
    assert p.is_visible('.cot .breath') and p.is_visible('.cot .signal')
    assert p.evaluate("[JSON.stringify(last.r),$('sheet').innerHTML,JSON.stringify(bedGet('8'))]")==before
    p.locator('.cot').press('Enter')
    assert p.is_visible('.neo-head') and p.is_visible('.neo-chart')
    p.click('#desk-time')
    assert p.locator('.d-scroll thead th').all_text_contents()==['Препарат','10:00','14:00']
    assert p.evaluate("[JSON.stringify(last.r),$('sheet').innerHTML,JSON.stringify(bedGet('8'))]")==before
    assert p.is_visible('#np-when') and not p.is_visible('#np-card')
    p.locator('.np-slot').last.click()
    assert p.evaluate("document.activeElement.hasAttribute('data-clock')&&document.activeElement.value==='14:00'")
    p.click('[data-desk="orders"]')
    p.locator('#ords [data-clock]').last.fill('15:10')
    assert '15:10' in p.inner_text('#np-card .np-times')
    p.click('#desk-time')
    assert '15:10' in p.inner_text('#desk-hours') and '14:00' not in p.inner_text('#desk-hours')
    assert not p.is_visible('#np-card')
    p.click('[data-cot="22"]')
    assert p.is_visible('#desk-hours') and 'Без времени' in p.inner_text('#desk-hours')
    p.click('[data-cot="8"]')
    assert p.is_visible('#desk-hours') and '15:10' in p.inner_text('#desk-hours')
    p.emulate_media(media='print')
    assert not p.is_visible('#desk-hours') and not p.is_visible('#np-card')
    p.emulate_media(media='screen')
    for w in [980,1120,1280,1440,1920,390]:
        p.set_viewport_size({'width':w,'height':800})
        assert p.evaluate("document.documentElement.scrollWidth<=innerWidth+1"),w
    assert not p.is_visible('#desk-time') and p.is_visible('#mobile-cards')
    p.set_viewport_size({'width':1366,'height':768})
    p.click('#desk-gas')
    assert p.is_visible('#gas-ph')
    p.click('#tab-shift')
    p.click('#shift-calendar [data-step="-1"]')
    assert not p.is_visible('.d-preview')
    assert p.is_disabled('#np-when')
    p.click('#tab-calc')
    p.locator('.cot').press('Space')
    p.reload()
    assert p.locator('.cot').get_attribute('aria-pressed')=='false'
    assert not p.is_visible('.neo-head') and p.is_visible('.cot .breath')
    p.click('.cot')
    assert p.is_visible('.neo-head')
    assert not errors,errors
    browser.close()
    print("OK · desktop filters, separate room, unscheduled orders, print invariance, resize, archive")
