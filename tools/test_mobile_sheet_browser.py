"""Read-only mobile view of the existing sheet, using synthetic records only."""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright

with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH'))
    p=b.new_page(viewport={'width':390,'height':844}, is_mobile=True,has_touch=True)
    p.set_default_timeout(4000)
    ev=p.evaluate
    errors=[]
    p.on('pageerror',lambda e:errors.append(e.stack))
    p.clock.install(time='2026-12-14T11:00:00Z')
    p.goto((Path(__file__).resolve().parents[1]/'NeoPN_Pro.html').as_uri())
    p.tap('#tab-rx')
    assert p.is_visible('#rx-notice') and not p.is_visible('#rx-document')
    p.tap('#rx-back')
    ev("""()=>{
     for(const id of ['4','12']){
      $('bed').value=id;bedOpen(id);
      $('iv-fat').click(); // Exercise lipid rate display after an explicit opt-in.
      for(const [k,v] of Object.entries({name:'Тест '+id,card:'Т-'+id,weight:1500,bw:1500,dol:4,total:155,ga:32,gad:1,access:'central',enteral:48,milk:'Гр.молоко'}))$(k).value=v;
      document.querySelector('[data-naz=ampi]').checked=true;
      clocks['naz:ampi']=id==='4'?['11:00']:['10:00','22:00'];render();bedSave();
     }
    }""")
    before=ev("[prnSig(),JSON.stringify(last.r),printOk,bedGet('12')]")
    p.tap('#tab-rx')
    assert p.is_visible('#rx-paper .xp') and not p.is_visible('#print')
    assert not p.locator('#rx-paper [contenteditable]').count()
    assert ev("[prnSig(),JSON.stringify(last.r),printOk,bedGet('12')]")==before
    assert ev("$('rx-paper').textContent===$('prn-sheet').querySelector('.xp').textContent")
    assert p.locator('#rx-drugs-body .rx-times span').all_text_contents()==['10:00','22:00']
    for width in (320,360,390,430,768):
        p.set_viewport_size({'width':width,'height':844})
        p.wait_for_timeout(100)
        for target in ('feed','infusion','drugs'):
            p.tap('#rx-'+target)
            assert ev("document.body.scrollWidth<=innerWidth")
            assert p.is_visible('#rx-'+target+'-body')
        assert ev("$('rx-scroll').scrollWidth<=$('rx-scroll').clientWidth+1")
        p.tap('#rx-more')
        assert ev("$('rx-scroll').scrollWidth>$('rx-scroll').clientWidth")
        p.tap('#rx-fit')
        assert ev("$('rx-scroll').scrollWidth<=$('rx-scroll').clientWidth+1")
    p.set_viewport_size({'width':390,'height':844})
    p.tap('#rx-feed')
    assert '48 мл' in p.inner_text('#rx-feed-body') and '21:00' in p.inner_text('#rx-feed-body')
    p.tap('#rx-infusion')
    assert ev("""()=>{
      const cells=gridMap($('prn-sheet').querySelector('.xp'));
      return ['AW24','AZ24','BJ25','AZ37'].every(k=>$('rx-infusion-body').textContent.includes(cells[k].textContent+' мл'))
    }""")
    p.tap('#rx-paper .xp')
    assert ev("$('rx-scroll').scrollLeft>0")
    p.tap('#card-prev')
    assert p.is_visible('#rx-document') and 'Тест 4' in p.inner_text('#rx-who')
    assert '11:00' in p.inner_text('#rx-list') and '22:00' not in p.inner_text('#rx-list')
    assert ev("$('rx-scroll').scrollLeft===0")
    p.tap('#card-next')
    assert '22:00' in p.inner_text('#rx-list')
    p.tap('[data-g=calc]')
    p.fill('#weight','')
    p.tap('#tab-rx')
    assert not p.is_visible('#rx-document') and not p.text_content('#rx-paper')
    assert not p.text_content('#rx-list').strip()
    p.tap('#card-prev')
    assert p.is_visible('#rx-paper .xp')
    p.set_viewport_size({'width':1366,'height':860})
    p.wait_for_selector('#prn-sheet .xp')
    assert not p.is_visible('#tab-rx')
    ev("gridMap($('prn-sheet').querySelector('table.xp')).H20.dataset.row='custom'")
    p.locator('[data-row=custom]').fill('Вручную')
    p.set_viewport_size({'width':390,'height':844})
    p.tap('#tab-rx')
    assert 'Вручную' in p.inner_text('#rx-list') and ev('prnEd===1')
    p.tap('[data-g=calc]')
    p.fill('#weight','1570')
    p.tap('#tab-rx')
    assert not p.is_visible('#rx-document') and 'изменился' in p.inner_text('#rx-notice')
    p.tap('[data-g=calc]')
    ev("""()=>{
      prnLoad();
      for(let i=0;i<18;i++){
       const name='Синтетический препарат '+i,key='manual:'+ordNorm(name);
       clocks[key]=['10:00','14:00','18:00','22:00'];
       ordSet(key,ordMk({key,module:'manual',id:key,name,kg:1.57,dose:'1 мг',route:'oral',kind:'bolus',times:4}),true)
      }
      render();bedSave()
    }""")
    p.tap('#tab-rx')
    assert p.locator('#rx-drugs-body article').count()==19,p.inner_text('#rx-drugs-body')
    assert 'Синтетический препарат 17' in p.inner_text('#rx-drugs-body')
    assert p.locator('#rx-drugs-body article').filter(has_text='Синтетический препарат 0').locator('.rx-times span').all_text_contents()==['10:00','14:00','18:00','22:00']
    p.clock.fast_forward(10*3600000)
    assert ev("today()==='2026-12-15'") and '15.12.2026' in p.inner_text('#rx-date')
    p.tap('[data-g=calc]')
    p.select_option('#bedday','2026-12-14')
    p.tap('#tab-rx')
    assert '14.12.2026' in p.inner_text('#rx-date') and 'Архив' in p.inner_text('#card-caption')
    assert not errors,errors
    print('OK · mobile orders, time, zoom, feeds, infusions, archive, changes and overflow')
    b.close()
