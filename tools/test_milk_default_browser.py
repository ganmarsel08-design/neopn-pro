"""Synthetic desktop/mobile checks for the ordinary breast-milk UI default."""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright

html=Path(os.getenv('NEOPN_HTML', Path(__file__).resolve().parents[1]/'NeoPN_Pro.html')).resolve()
with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH'))
    for mobile in (False, True):
        p=b.new_page(viewport={'width': 390 if mobile else 1366, 'height':860},
                     is_mobile=mobile,has_touch=mobile)
        p.set_default_timeout(4000)
        p.clock.install(time='2026-12-14T11:00:00Z')
        errors=[]
        p.on('pageerror', lambda e:errors.append(str(e)))
        p.on('dialog',lambda d:d.accept())
        p.goto(html.as_uri())
        ev=p.evaluate

        def bed(i):
            ev("""id=>{$('bed').value=id;$('bed').dispatchEvent(new Event('change',{bubbles:true}))}""",str(i))
        def verify(choice,volume):
            assert p.locator('#milk').is_visible()
            assert p.input_value('#milk')==choice,(choice,p.input_value('#milk'))
            assert p.input_value('#enteral')==volume,(volume,p.input_value('#enteral'))

        verify('Гр.молоко','')
        assert ev("$('milk').selectedOptions[0].textContent==='Грудное молоко'")
        bed(1)
        verify('Гр.молоко','')
        p.wait_for_timeout(400)
        assert ev("!bedGet('1')&&!daysGet('1')"),errors
        bed(2)
        verify('Гр.молоко','')
        bed(1)
        ev("""()=>{
          for(const [k,v] of Object.entries({name:'Тест № 1',card:'TEST-1',weight:1500,bw:1500,
            bd:'2026-12-11',dol:4,total:155,ga:32,gad:1,access:'central'}))$(k).value=v;
          render();
        }""")
        assert ev("last.r.entMl===0&&last.r.ent.prot===0&&bedCollect().f.milk===''")
        p.fill('#enteral','0')
        assert ev("last.r.entMl===0&&last.r.ent.prot===0&&bedCollect().f.milk===''")
        verify('Гр.молоко','0')
        p.fill('#enteral','48')
        assert ev("last.r.entMl===48&&last.r.ent.prot>0&&last.r.ml.aa>0&&bedCollect().f.milk==='Гр.молоко'")
        default_calc=ev("JSON.stringify(last.r)")
        ev("window.regressionAa=last.r.ml.aa")
        p.select_option('#milk','')
        assert ev("last.o.milk===''&&last.r.ent.prot===0&&last.r.nutrients.incomplete.prot")
        p.select_option('#milk','Гр.молоко')
        assert ev("JSON.stringify(last.r)")==default_calc
        p.select_option('#milk','PRE NAN')
        assert ev("last.o.milk==='PRE NAN'&&last.r.ml.aa<window.regressionAa")
        assert ev("bedSave()")
        p.reload()
        verify('PRE NAN','48')
        assert ev("bedGet('1').f.milk==='PRE NAN'")

        # Existing records: a historical type must never be inferred from unknown intake.
        ev("""()=>{
          const data=bedGet('1');
          for(const id of ['2','3','4']){
            const x=structuredClone(data);
            x.f.name='Тест № '+id;x.f.card='TEST-'+id;
            x.f.milk='';
            x.f.enteral=id==='2'?'0':id==='3'?'48':'';
            x.feedInputs=id==='4'?['0','3+4']:x.feedInputs;
            localStorage.setItem(bedKey(id),JSON.stringify(x));daysRec(id,x,x.day,false);
          }
          const old=structuredClone(data);
          old.day='2026-12-13';old.f.milk='';
          daysRec('1',old,old.day,false);
        }""")
        bed(2)
        verify('Гр.молоко','0')
        assert ev("bedSave()&&!bedGet('2').f.milk")
        bed(3)
        verify('','48')
        assert ev("last.r.entMl===48&&last.r.nutrients.incomplete.prot")
        bed(4)
        verify('','')
        assert ev("bedGet('4').f.milk===''&&$('fh').querySelector('[data-fh=\"1\"]').value==='3+4'")
        bed(1)
        verify('PRE NAN','48')
        p.select_option('#bedday','2026-12-13')
        verify('','48')
        assert ev("daysGet('1').days['2026-12-13'].f.milk===''")
        p.select_option('#bedday','')
        verify('PRE NAN','48')
        p.clock.fast_forward(10*3600000)
        p.wait_for_function("()=>today()==='2026-12-15'&&carryFrom==='2026-12-14'")
        verify('PRE NAN','48')
        assert ev("bedGet('1').f.milk==='PRE NAN'&&daysGet('1').days['2026-12-14'].f.milk==='PRE NAN'")
        bed(5)
        verify('Гр.молоко','')
        p.select_option('#milk','PRE NAN')
        p.click('#newpt')
        verify('Гр.молоко','')
        assert ev("!bedGet('5')&&!daysGet('5')")
        bed(6)
        ev("""()=>{
          for(const [k,v] of Object.entries({name:'Почасовой тест',card:'TEST-6',weight:1500,bw:1500,
            bd:'2026-12-12',dol:4,total:155,ga:32,gad:1,access:'central'}))$(k).value=v;
          render();
        }""")
        p.fill('#admit','20:10')
        p.click('#enteral')
        p.fill('[data-fh="4"]','5')
        p.fill('[data-fh="5"]','6+1')
        verify('Гр.молоко','12')
        assert ev("last.r.entMl===12&&last.r.ent.prot>0&&bedSave()&&bedGet('6').f.milk==='Гр.молоко'")
        p.reload()
        verify('Гр.молоко','12')
        assert ev("last.r.entMl===12&&last.r.ent.prot>0&&bedGet('6').f.milk==='Гр.молоко'")
        assert not errors,errors
        print('OK', 'mobile' if mobile else 'desktop', html.name)
        p.close()
    b.close()
