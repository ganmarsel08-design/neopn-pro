"""22 места, смена коек, ручные назначения и печать. Только синтетические данные."""
from playwright.sync_api import sync_playwright
from pathlib import Path
import os,subprocess,shutil

with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH'))
    p=browser.new_page(viewport={'width':1440,'height':940})
    p.set_default_timeout(4500)
    errors=[]
    p.on('pageerror',lambda e:errors.append(e.stack))
    p.on('dialog',lambda d:d.accept())
    p.goto((Path(__file__).resolve().parents[1]/'NeoPN_Pro.html').as_uri())
    p.evaluate("""()=>{
        const d=new Date(today()+'T00:00Z');d.setUTCDate(d.getUTCDate()-1);
        const day=d.toISOString().slice(0,10);
        window.rawRecord=JSON.stringify({day,v:3,f:{name:'Архив',card:'0',weight:'1234',dol:'3',total:'130'}});
        localStorage.setItem(bedKey('8'),rawRecord);
    }""")
    p.click('[data-cot="8"]')
    p.click('[data-cot="1"]')
    assert p.evaluate("localStorage.getItem(bedKey('8'))===rawRecord")

    p.evaluate("""()=>{
        for(const [k,v] of Object.entries({name:'Синтетика',card:'X1',weight:952,bw:970,dol:11,total:180,enteral:144,milk:'Гр.молоко',ga:29,access:'none'}))$(k).value=v;
        render();
    }""")
    assert p.is_visible('#pnMode')
    p.select_option('#pnMode','off')
    assert p.evaluate('printOk && !!last.r.noIv'),p.inner_text('#msgs')
    p.select_option('#pnMode','continue')
    assert p.evaluate('!printOk && last.r.mainMl>0')
    p.select_option('#access','central')
    p.fill('#mlG10','5')
    assert p.evaluate('last.r.ml.g10===5'),p.inner_text('#msgs')
    p.evaluate("bedSave()")
    p.locator('[data-cot="1"]').drag_to(p.locator('[data-cot="22"]'))
    assert p.evaluate("bedCur==='22' && !bedGet('1') && daysGet('22').days[today()].f.name==='Синтетика'")
    p.click('[data-cot="3"]')
    p.fill('#name','Проверка')
    p.evaluate("bedSave()")
    p.locator('[data-cot="3"]').drag_to(p.locator('[data-cot="22"]'))
    assert p.evaluate("bedCur==='22' && bedGet(22).f.name==='Проверка' && bedGet(3).f.name==='Синтетика'")
    p.click('[data-cot="3"]')
    assert p.input_value('#mlG10')=='5' and p.input_value('#pnMode')=='continue'
    p.fill('#mlG10','')
    p.evaluate('''()=>{document.querySelector('[data-naz=ampi]').checked=true;clocks['naz:ampi']=['02:00'];render()}''')
    p.click('#ords .edit-order')
    p.fill('#ed-dose','15')
    p.fill('#ed-ml','0.4')
    p.fill('#ed-count','2')
    p.click('#ed-save button[type=submit]')
    assert p.evaluate("ordLast.list.length===1 && ordLast.list[0].dose==='15 мг' && ordLast.list[0].clock==='02:00' && ordLast.bolusMl===.8"),p.inner_text('#ords')
    p.click('#ords .ord-x:not(.edit-order)')
    assert p.evaluate('!ordLast.list.length')
    p.select_option('#pnMode','off')
    p.select_option('#access','none')
    p.evaluate("$('add-meds').open=true")
    for drug in ['Пульмикорт','Беродуал','Виталипид']:
        assert drug in p.text_content('#med-hits')
    p.click('#med-hits button:has-text("Пульмикорт")')
    p.fill('#extra-dose','1')
    p.select_option('#extra-unit','мл')
    p.select_option('#extra-route','neb')
    p.fill('#extra-count','2')
    p.fill('#extra-clock','10:00')
    p.click('#manual-form button[type=submit]')
    p.click('#ords .edit-order')
    p.fill('#ed-dose','0,5')
    p.click('#ed-save button[type=submit]')
    assert p.evaluate("ordLast.list[0].dose==='0,5 мл' && ordLast.list[0].clock==='10:00' && !ordLast.bolusMl"),p.text_content('#ords')
    p.evaluate("""()=>{
       window.print=()=>{};window.cell=id=>gridMap($('prn-sheet').querySelector('.xp'))[id];
       window.addRow=(i,route='oral')=>{
        const name=['Пиперациллин/тазобактам','Кофеин-бензоат натрия'][i]||'Тестовый '+i;
        const key='manual:'+ordNorm(name);
        clocks[key]=['10:00','14:00'];
        ordSet(key,ordMk({key,module:'manual',id:key,name,kg:.952,dose:'1 мг',route,kind:'bolus',times:2}),true)
       };
       for(let i=0;i<6;i++)addRow(i,i===0?'im':i===1?'rectal':'oral');render();bedSave();
    }""")
    assert p.evaluate("printOk && !cell('H20').textContent.includes('Кофеин') && cell('H20').textContent==='Тестовый 5'"),p.text_content('#ords')
    assert p.evaluate("cell('H19').textContent.includes('тазобактам')&&cell('E19').textContent==='в/м'&&cell('C19').textContent==='14:00'")
    assert p.evaluate("cell('H31').textContent==='Пульмикорт'&&cell('C31').textContent===''")
    p.click('#edit-print')
    p.emulate_media(media='print')
    assert p.evaluate("""()=>[...document.querySelectorAll('#prn-sheet .rx-text')].every(td=>td.scrollWidth<=td.clientWidth+1 && td.scrollHeight<=td.clientHeight+1)""")
    # Тот же кегль, что у названий растворов, в том числе у времени и пустых полей для правок.
    assert p.evaluate("""()=>{
       const ref=getComputedStyle(cell('AJ26')).fontSize;
       const fields=document.querySelectorAll('#prn-sheet .rx-heading,#prn-sheet .rx-text');
       // 21.12.2026: растворы 16,5px; строка препарата тем же кеглем, если помещается в одну строку, иначе прежние 15px.
       return ref==='16.5px' && fields.length===5+16*6 &&
         [...fields].every(td=>getComputedStyle(td).fontSize===(td.classList.contains('rx-big')?ref:'15px')) &&
         [...fields].filter(td=>td.textContent).some(td=>td.classList.contains('rx-big'))
    }""")
    def print_pages(n):
        pdf=p.pdf(prefer_css_page_size=True,print_background=True)
        if shutil.which('pdftotext'):
            text=subprocess.run(['pdftotext','-layout','-','-'],input=pdf,capture_output=True,check=True).stdout.decode()
            assert text.count('\f')==n,repr(text[-420:])
            assert 'Версия расчёта' not in text and 'тазобактам' in text and 'бензоат' in text and 'ч/з' not in text
            if n==2:assert 'продолжение' in text and 'Тестовый 16' in text
    print_pages(1)
    p.emulate_media(media='screen')
    p.evaluate("()=>{prnEnd();for(let i=6;i<17;i++)addRow(i);render();prnRefresh()}")
    assert p.locator('#prn-sheet .ord-p tbody tr').count()==2
    p.click('#edit-print')
    p.emulate_media(media='print')
    print_pages(2)
    assert not errors,errors
    browser.close()
    print('Drag/swap, choice at 84%, glucose, medication editing, overflow and A4 passed')
