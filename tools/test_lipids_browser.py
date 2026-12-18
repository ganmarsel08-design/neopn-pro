"""Opt-in IV lipid emulsion. Synthetic cards only, local and packaged web UI."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import os

with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH'))
    page=browser.new_page(viewport={'width':1366,'height':844},is_mobile=True,has_touch=True)
    errors=[]
    page.on('pageerror',lambda err:errors.append(err.stack))
    page.set_default_timeout(5000)
    page.clock.install(time='2026-12-18T14:00:00Z')
    ev=page.evaluate
    page.goto((Path(__file__).resolve().parents[1]/'NeoPN_Pro.html').as_uri())
    page.wait_for_timeout(100)
    assert ev('!hasPatientData()&&!lipidsOn')
    def choose(bed):
        page.select_option('#bed',str(bed))
    def fill():
        ev("""()=>{
          for(const [k,v] of Object.entries({name:'Тест '+bedCur,card:'T-'+bedCur,weight:2359,bw:2359,
            dol:4,total:140,ga:33,gad:1,access:'peripheral',enteral:136,milk:'Гр.молоко'}))$(k).value=v;
          document.querySelectorAll('[data-fh]').forEach((e,i)=>e.value=10+i*2);
          $('fh').classList.add('on');render();bedSave();
        }""")
    def off():
        assert ev("""!lipidsOn&&$('fat').disabled&&$('mlFat').disabled&&$('fatHours').disabled&&
          last.r.ml.fat===0&&last.r.fatG===0&&last.r.rateFat===0&&last.r.nutrients.parenteral.fat===0&&
          !$('prn-sheet').textContent.match(/smof/i)&&!$('ward-iv').textContent.includes('NaN')"""),page.inner_text('#msgs')
    choose(1)
    choose(2)
    assert ev("!bedGet('1')&&!bedGet('2')")
    fill()
    off()
    assert ev("""printOk&&last.r.entMl===136&&Math.abs(last.r.ent.fat-4.76)<1e-9&&
      Math.abs(last.r.mainMl-194.26)<1e-8&&Math.abs(last.r.ml.aa-53.09)<1e-8&&
      Math.abs(last.r.intake.fat*last.r.kg-last.r.ent.fat)<1e-9&&$('phsum').textContent.includes('20% нет')""")
    without=ev("JSON.stringify(last.r)")
    page.click('#step-fat')
    assert ev("lipidsOn&&Math.abs(last.r.ml.fat-11.585)<1e-8&&last.r.rateFat>0&&$('prn-sheet').textContent.includes('Smoflipidi')")
    assert ev("Math.abs(last.r.mainMl+last.r.ml.fat-194.26)<1e-8")
    ev("$('fatHours').value='12'")
    page.fill('#fat','3.2')
    page.fill('#mlFat','9')
    assert ev('last.r.ml.fat===9&&last.r.rateFat===0.75')
    page.once('dialog',lambda d:d.dismiss())
    page.click('#iv-fat')
    assert ev('lipidsOn&&last.r.ml.fat===9')
    page.once('dialog',lambda d:d.accept())
    page.click('#step-fat')
    off()
    assert ev("JSON.stringify(last.r)")==without
    assert ev("bedSave()&&bedGet('2').f.fat==='0'&&!bedGet('2').stp.mlFat&&!bedGet('2').f.fatHours")
    choose(3)
    fill()
    page.click('#iv-fat')
    page.fill('#mlFat','8')
    assert ev("bedSave()&&bedGet('3').lipidsOn&&last.r.ml.fat===8")
    choose(2)
    off()
    choose(3)
    assert ev("lipidsOn&&last.r.ml.fat===8")
    # Legacy records had neither the new flag nor a required target. Opening must not rewrite them.
    ev("""()=>{
       for(const [b,dose,ml] of [['5','',''],['6','0','7'],['7','0','']]){
        const x=bedGet('3');delete x.lipidsOn;x.f.fat=dose;x.stp=ml?{mlFat:ml}:{};
        x.f.name='Тест '+b;x.f.card='T-'+b;localStorage.setItem(bedKey(b),JSON.stringify(x));
       }
    }""")
    choose(5)
    assert ev("lipidsOn&&Math.abs(last.r.ml.fat-11.585)<1e-8")
    choose(6)
    assert ev("!('lipidsOn' in bedGet('5'))&&lipidsOn&&last.r.ml.fat===7")
    choose(7)
    off()
    choose(2)
    page.reload()
    page.wait_for_function("bedCur==='2'")
    off()
    for w in (320,390,768):
        page.set_viewport_size({'width':w,'height':820})
        page.tap('#step-fat')
        assert ev("lipidsOn&&last.r.ml.fat>0&&document.body.scrollWidth<=innerWidth")
        page.tap('#iv-fat')
        off()
        page.tap('#tab-rx')
        assert page.is_visible('#rx-document') and not ev("/smof/i.test($('rx-infusion-body').textContent)")
        page.tap('[data-g=calc]')
    page.clock.fast_forward(6*3600000)
    assert ev("today()==='2026-12-19'&&bedGet('2').lipidsOn===false&&bedGet('3').lipidsOn===true")
    off()
    choose(3)
    assert ev("lipidsOn&&last.r.ml.fat===8")
    page.once('dialog',lambda d:d.accept())
    page.click('#newpt')
    assert ev("!lipidsOn&&!bedGet('3')&&!hasPatientData()")
    assert not errors,errors
    print('OK · default, manual inputs, milk, balance, archive, legacy, mobile sheet and rollover')
    browser.close()
