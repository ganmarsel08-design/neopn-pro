"""Disposable profiles. Synthetic data only. Run node build.cjs first."""
from playwright.sync_api import sync_playwright
import os,subprocess,tempfile,pathlib,time,urllib.request,json,shutil,sys
here=pathlib.Path(__file__).resolve().parent
server=str(here/'server.cjs')
port='18787'
base='http://127.0.0.1:'+port
def run(*args):
    return subprocess.check_output(['node',server,*args],cwd=work,text=True).strip()
def request(route,body,token=''):
    r=urllib.request.Request(base+'/api/'+route,data=json.dumps(body).encode(),headers={'Authorization':'Bearer '+token,'Origin':base,'Content-Type':'application/json'})
    try:
        with urllib.request.urlopen(r) as res:return json.load(res)
    except urllib.error.HTTPError as e:return e.code
def login(page,user,pw,reset=False):
    page.goto(base)
    page.fill('#user',user);page.fill('#pw',pw);page.click('#enter')
    if reset:
        page.wait_for_selector('#pw[minlength="12"]')
        page.fill('#pw',second)
        with page.expect_navigation():page.click('#enter')
        return login(page,user,second)
    page.wait_for_selector('#bar')
    if user!='nurse':
        frame=page.frame_locator('#app')
        frame.locator('[data-cot="22"]').wait_for()
        return frame
def add(a,user,role):
    a.fill('#newId',user);a.select_option('#role',role);a.fill('#temporary',first);a.click('#addBtn')
    a.locator('#users div').filter(has_text=user+' ·').wait_for()
def new():
    p=browser.new_page(viewport={'width':1450,'height':920})
    p.set_default_timeout(7500)
    p.on('pageerror',lambda e:(errors.append(str(e)),print('JS error',str(e)[:240])))
    p.on('dialog',lambda d:(print('dialog',d.message[:110]),d.accept()))
    p.on('console',lambda e:print(e.text[:140]) if e.type=='error' else None)
    return p
with tempfile.TemporaryDirectory() as work,sync_playwright() as pw:
    first='initial-test-003';second='unique-test-034';errors=[]
    adminpass=run('init').split()[-1]
    proc=subprocess.Popen(['node',server],cwd=work,env={**os.environ,'NEOPN_PORT':port})
    try:
        browser=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH'))
        a=new();doctor=new();nurse=new()
        fa=login(a,'admin',adminpass,True)
        a.click('#admin');add(a,'doctor','doctor');add(a,'nurse','nurse')
        fd=login(doctor,'doctor',first,True)
        login(nurse,'nurse',first,True)
        print('accounts OK')
        legacy=new()
        legacy.goto((here.parent/'NeoPN_Pro.html').as_uri())
        legacy.evaluate("""()=>{
           const x={day:today(),v:4,f:{card:'synthetic',name:'Архив',dol:'2',weight:'1250',total:'150'},records:[]};
           localStorage.setItem(bedKey('22'),JSON.stringify(x));daysRec('22',x,x.day,false);
           show('shift')
        }""")
        legacy.click('#open-link');legacy.click('#link-backup summary');legacy.fill('#link-pass',second)
        with legacy.expect_download() as down:legacy.click('#link-export')
        npn=pathlib.Path(work)/'backup.neopn'
        down.value.save_as(npn)
        a.set_input_files('#file',npn);a.fill('#secret',second);a.click('#import button')
        fd.locator('[data-cot="22"].filled').wait_for()
        fd.locator('[data-cot="22"]').click()
        assert fd.locator('#name').input_value()=='Архив'
        fd.locator('[data-cot="2"]').click()
        print('migration OK')

        t=request('login',dict(login='nurse',password=second))['token']
        assert request('admin',{},t)==403 and request('sync',{},t)==403
        assert request('nurse',{})==401
        a.click('#admin')
        fa.locator('[data-cot="1"]').click()
        for k,v in dict(name='Синтетика',card='T01',bw='1100',weight='1200',ga='30',dol='3',total='150').items():
            fa.locator('#'+k).fill(v)
        fa.locator('#access').select_option('central')
        fa.locator('[data-naz="ampi"]').check()
        fa.locator('#ords [data-clock]').first.fill('10:00')
        fa.locator('#ords [data-add-time]').click()
        fa.locator('#ords [data-clock]').last.fill('22:00')
        a.wait_for_timeout(900)
        assert request('nurse',{},t)==[]
        a.click('#publish')
        a.wait_for_function("()=>document.querySelector('#state').textContent.includes('передал')")
        nurse.locator("#published article button").first.click()
        nurse.wait_for_function("()=>document.querySelector('#published').textContent.includes('Отметка')")
        r=request('nurse',{},t)[0]
        assert request('done',dict(id=1,rev=r['rev'],hash=r['rows'][0]['slots'][0]['hash']),t)==409
        print('publication OK')
        # The first non-empty display can belong to the earlier draft. Wait for
        # the other doctor's next server poll before opening the signed version.
        with doctor.expect_response(lambda resp:resp.url.endswith('/api/sync') and resp.ok) as poll:
            pass
        poll.value.finished()
        fd.locator('[data-cot="1"].filled').wait_for()
        fd.locator('[data-cot="1"]').click()
        assert fd.locator('#weight').input_value()=='1200'
        assert doctor.evaluate('localStorage.length')==0
        with doctor.expect_response(lambda resp:resp.url.endswith('/api/sync') and resp.request.post_data_json['changes'] and resp.ok) as save:
            fd.locator('#weight').fill('1250')
        save.value.finished()
        assert request('nurse',{},t)==[]
        a.wait_for_selector('#block')
        assert 'изменена' in a.inner_text('#issue')
        print('sync and stale card OK')
        t2=request('login',dict(login='admin',password=second))['token']
        rows=request('sync',dict(known={},changes=[]),t2)['rows']
        assert json.loads(rows[0]['parts'][0])['f']['weight']=='1250'
        assert request('sync',dict(known={},changes=[dict(id=2,rev=0,parts=rows[0]['parts']),dict(id=1,rev=0,parts=[None]*3)]),t2)==409
        assert len(request('sync',dict(known={},changes=[]),t2)['rows'])==2
        backup=request('backup',{},t2)['name']
        src=pathlib.Path(work)/'backups'/backup
        assert 'Синтетика'.encode() not in src.read_bytes()
        run('restore',str(src),str(pathlib.Path(work)/'restore'))
        assert request('disable',dict(login='nurse'),t2)=={}
        assert request('nurse',{},t)==401
        assert request('history',{},t2)[0]['card']=='T01'
        proc.terminate();proc.wait()
        proc=subprocess.Popen(['node',server],cwd=work,env={**os.environ,'NEOPN_PORT':port},stdout=subprocess.PIPE)
        assert b'127.0.0.1' in proc.stdout.readline()
        assert request('nurse',{},t2)==401
        t3=request('login',dict(login='admin',password=second))['token']
        assert request('sync',dict(known={},changes=[]),t3)['rows']==rows
        print('restart and session invalidation OK')
        assert not errors,errors
        print('rollback, revocation and restore OK')
        browser.close()
    finally:
        proc.terminate();proc.wait()
