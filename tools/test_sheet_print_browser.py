
"""Browser regression: one strict print action from the sheet, synthetic cards only."""
from pathlib import Path
import os
from shutil import which
import subprocess
from playwright.sync_api import sync_playwright

html = Path(os.getenv('NEOPN_HTML', Path(__file__).resolve().parents[1]/'NeoPN_Pro.html')).resolve()
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH'))
    for mobile in (False, True):
        p = browser.new_page(viewport={'width':390 if mobile else 1366, 'height':860},
                             is_mobile=mobile, has_touch=mobile)
        p.set_default_timeout(5000)
        errors=[]
        p.on('pageerror', lambda e: errors.append(str(e)))
        p.on('dialog', lambda d: d.accept())
        p.clock.install(time='2026-12-14T11:00:00Z')
        p.goto(html.as_uri())
        ev=p.evaluate
        btn='#rx-print' if mobile else '#prn-go'
        def sheet():
            if mobile: p.tap('#tab-rx')
            else: p.click('#print')
        ev("""()=>{
          window.printed=[];
          window.print=()=>{
            printed.push({sheet:$('prn-sheet').textContent,mode:document.body.className});
            dispatchEvent(new Event('afterprint'));
          };
          for(const id of ['4','12']){
            $('bed').value=id;bedOpen(id);
            for(const [k,v] of Object.entries({name:'Синтетика '+id,card:'TEST-'+id,
              weight:1500,bw:1500,dol:4,total:155,ga:32,gad:1,access:'central',
              enteral:48,milk:'Гр.молоко'}))$(k).value=v;
            document.querySelector('[data-naz=ampi]').checked=true;
            clocks['naz:ampi']=[id==='4'?'11:00':'22:00'];render();bedSave();
          }
        }""")
        prev=ev("JSON.stringify(daysGet('12').days[today()])")
        p.clock.fast_forward(10*3600000)
        p.wait_for_function("()=>today()==='2026-12-15'&&carryFrom==='2026-12-14'")
        assert p.locator('#check-carry').count()==0
        assert ev("document.body.classList.contains('noprint-all')&&!printOk&&sheetReady")
        assert ev("$('carry-prev').textContent.includes('22:00')")
        ev("show('prn'); $('prn-ok').checked=true;prnState();$('prn-go').click(); show('calc')")
        assert ev("!printed.length&&!!carryFrom"),errors
        sheet()
        if not mobile:
            assert p.locator('#prn-okl').is_hidden()
            assert 'Новый день' not in p.inner_text('#prn-msgs')
            p.locator('#prn-sheet td[contenteditable]').first.fill('Временная ручная правка')
            # Ручная правка на перенесённой карте печать не закрывает: правило одно для всех карт.
            assert p.locator(btn).is_enabled() and p.locator('#edit-reset').count()==1
            p.click('#prn-reload')
            assert p.locator(btn).is_enabled()
            assert p.locator('#prn-mon').is_checked()
        assert p.locator(btn).is_enabled()
        assert 'подтверждает' in p.locator('#rx-attest' if mobile else '#prn-attest').inner_text()
        ev(f"document.querySelector('{btn}').click()")
        assert ev("!printed.length&&!!carryFrom")
        # Corrupt a visible snapshot without invalidating the button (e.g. before refresh).
        ev("prnSrc='stale'")
        p.locator(btn).click()
        assert ev("!printed.length&&!!carryFrom")
        if not mobile:
            assert p.locator(btn).is_disabled()
            p.click('#prn-reload')
        # A storage failure restores the draft and cannot reach the print API.
        ev("window._bedSave=bedSave;bedSave=()=>false")
        p.locator(btn).click()
        assert ev("!printed.length&&!!carryFrom&&document.body.classList.contains('noprint-all')")
        ev("""()=>{
          bedSave=window._bedSave;const write=Storage.prototype.setItem;
          Storage.prototype.setItem=function(k,v){
            if(k===daysKey('12')){Storage.prototype.setItem=write;throw Error('test write failure');}
            return write.call(this,k,v);
          };
        }""")
        p.locator(btn).click()
        assert ev("!printed.length&&!!carryFrom&&!!bedGet('12').carryFrom&&!!daysGet('12').days[today()].carryFrom"),errors
        p.locator(btn).click()
        assert ev("""printed.length===1&&!carryFrom&&!bedGet('12').carryFrom&&
          printed[0].sheet.includes('TEST-12')&&!printed[0].sheet.includes('TEST-4')&&
          printed[0].mode.includes('prn-mode')"""),errors
        assert ev("JSON.stringify(daysGet('12').days['2026-12-14'])")==prev
        if mobile: p.tap('#rx-back')
        else: ev("show('calc')")
        ev("$('bed').value='4';bedOpen('4');$('weight').value='';render()")
        sheet()
        assert p.locator(btn).is_disabled()
        assert ev("printed.length===1&&!!carryFrom&&!printOk")
        if mobile: p.tap('#rx-back')
        else: ev("show('calc')")
        ev("$('weight').value='1510';render()")
        sheet()
        p.locator(btn).click()
        assert ev("""printed.length===2&&printed[1].sheet.includes('TEST-4')&&
          !printed[1].sheet.includes('TEST-12')&&!carryFrom"""),errors
        if which('pdftotext'):
            ev("window.print=()=>{window.nativePrintEntered=true}")
            if not mobile: ev("show('prn')")
            p.locator(btn).click()
            assert ev("window.nativePrintEntered&&document.body.classList.contains('prn-mode')")
            pdf=p.pdf(prefer_css_page_size=True)
            page_text=subprocess.run(['pdftotext','-','-'],input=pdf,stdout=subprocess.PIPE,check=True).stdout
            assert b'TEST-4' in page_text and b'TEST-12' not in page_text
            assert page_text.count(b'\f') == (1 if mobile else 2), page_text
        assert not errors,errors
        p.close()
        print('OK', 'mobile' if mobile else 'desktop', html.name)
    browser.close()

