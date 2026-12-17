"""The dedicated link must not load the last patient or change stored orders."""
from pathlib import Path
import os
from playwright.sync_api import sync_playwright

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH'))
    for w,h in [(320,568),(390,844),(768,1024),(1366,768)]:
        page=browser.new_page(viewport={'width':w,'height':h},is_mobile=w<800,has_touch=w<800)
        errors=[]
        page.on('pageerror',lambda e:errors.append(e.stack))
        page.set_default_timeout(4500)
        url=(Path(__file__).resolve().parents[1]/'NeoPN_Pro.html').as_uri()
        page.goto(url)
        page.wait_for_timeout(100)
        ev=page.evaluate
        assert not page.locator('#bed-start').count()
        ev("""()=>{
          for(const b of ['8','22']){
           $('bed').value=b;bedOpen(b);
           for(const [k,v] of Object.entries({name:'Тест '+b,card:'T'+b,weight:1500,dol:5,ga:30,total:150,access:'central'}))$(k).value=v;
           document.querySelector('[data-naz=ampi]').checked=true;
           clocks['naz:ampi']=[b==='8'?'10:00':'14:00'];
           render();bedSave();
          }
          show('shift')
        }""")
        stored="[localStorage.getItem(bedKey('8')),localStorage.getItem(bedKey('22'))]"
        before=ev(stored)
        assert all(before)
        page.goto(url+'?start=beds')
        page.wait_for_timeout(150)
        assert page.is_visible('#bed-start') and page.locator('[data-start-bed]').count()==22
        assert page.locator('#bed-start .has-card').count()==2
        assert 'Тест' not in page.inner_text('#bed-start')
        assert ev("!bedCur&&!$('name').value&&localStorage.getItem('neopn.tab')==='shift'&&localStorage.getItem('neopn.bedSel')==='22'")
        assert ev("$('bed-start').scrollWidth===$('bed-start').clientWidth")
        assert before==ev(stored)
        page.goto(url)
        page.wait_for_timeout(180)
        assert ev("bedCur==='22'&&document.body.dataset.pane==='shift'&&$('name').value==='Тест 22'")
        page.goto(url+'?start=beds')
        for bed,clock in [('8','10:00'),('22','14:00'),('2',None)]:
            page.click('[data-start-bed="'+bed+'"]')
            assert ev('bedCur')==bed and ev("document.body.dataset.pane==='calc'")
            assert ev("$('name').value")==('Тест '+bed if clock else '')
            assert ev("clocks['naz:ampi']||[]")==([clock] if clock else [])
            assert before==ev(stored)
            page.reload()
            page.wait_for_timeout(130)
            assert page.is_visible('#bed-start') and ev('!bedCur')
        page.click('.bs-foot button')
        page.wait_for_timeout(70)
        assert not page.is_visible('#bed-start') and ev("!bedCur&&!$('name').value") and page.is_visible('#weight')
        assert before==ev(stored)
        assert not errors,errors
        print(w,h,'OK',flush=True)
        page.close()
    browser.close()
