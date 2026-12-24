"""Заполнить NeoPN по короткой фразе врача: карта, расчёт, лист назначений, первичка, дневники и файл для переноса.

    python3 tools/assist.py ребёнок.json --out ПАПКА

Считает и пишет тексты сама NeoPN в браузере, через те же поля и кнопки, что у врача. Здесь нет ни формул, ни доз:
скрипт только вводит названное врачом и отдельно показывает, чего не назвали и о чём предупредила программа.
Данные детей в репозиторий не попадают: папка внутри любого git-репозитория не принимается.

ребёнок.json (всё, кроме bed, можно не указывать; неназванное остаётся пустым):
 {"bed":"5", "card":{"name","bd","ga","gad","bw","weight","total","aa","fat","gir","enteral","milk","ca","na","k","mg","access"},
  "every":3, "ivl":"2026-12-24", "naz":["ampi"], "nazk":{"vanco":10}, "clocks":{"naz:ampi":["10:00","22:00"]}, "ino":{"dopa":5},   инотроп: доза, мкг/кг/мин
  "off":["ampi"],                                     отменить препарат или инотроп
  "pt":{"sex":"м","bt":"02:27","adm":"2026-12-24T03:00","dx":["rds","preterm"],"dxText":""},
  "primary":{"p":{"apgar":"5/7","length":"","mother":"","birth":""},"say":"на сипапе, фио2 30","f":{"sev":"тяжелое"}},
  "diary":[{"slot":"08:30","say":"всё так же, чсс 140","f":{}}], "doctor":""}
Повторный запуск с той же папкой продолжает того же ребёнка (память — в файле state.json этой папки).
"""
import argparse, json, os, secrets, subprocess, sys
from pathlib import Path
from playwright.sync_api import sync_playwright

NEED = [('bd', 'дата рождения'), ('ga', 'гестация'), ('bw', 'масса при рождении'), ('weight', 'масса сегодня'), ('total', 'ФПЖ'), ('aa', 'белок (взят по дню жизни)'),
        ('fat', 'жиры'), ('access', 'венозный доступ')]
CARD = {'name', 'card', 'bd', 'ga', 'gad', 'bw', 'weight', 'total', 'aa', 'fat', 'gir', 'enteral', 'milk', 'ca', 'na', 'k', 'mg', 'p', 'access', 'fatHours'}
TOP = {'bed', 'card', 'every', 'ivl', 'naz', 'nazk', 'clocks', 'ino', 'off', 'pt', 'primary', 'diary', 'doctor'}

PUT = """([sel,v])=>{const e=document.querySelector(sel);if(!e)throw Error('нет поля '+sel);if(e.type==='checkbox')e.checked=v;else{e.value=String(v);if(e.tagName==='SELECT'&&e.value!==String(v))throw Error('в списке нет значения: '+v)}
 for(const t of ['input','change'])e.dispatchEvent(new Event(t,{bubbles:true}));return e.type==='checkbox'?e.checked:e.value}"""
WARN = "()=>[...document.querySelectorAll('#msgs .msg')].map(e=>e.textContent.replace(/\\s+/g,' ').trim()).filter(Boolean)"
FILL_ENTRY = """([id,say,f])=>{const x=DY.store.entries.find(e=>e.id===id),c=()=>dyCtx(x.shift);Object.assign(x.f,f||{});const q=say?NeoDiary.quick(x.f,say,c()):{said:[],rest:[]};
 dySave();dyRender();const k=$('dy-check');return {check:k&&!k.hidden&&k.offsetParent?k.innerText.replace(/\\s+/g,' ').trim():'',said:q.said||[],rest:q.rest||[],text:$('dy-text').value}}"""


def outside_git(folder):
    r = subprocess.run(['git', '-C', str(folder), 'rev-parse', '--is-inside-work-tree'], capture_output=True, text=True)
    if r.stdout.strip() == 'true': sys.exit('Папка внутри git-репозитория. Данные детей туда не пишем: ' + str(folder))


def run(job, out, page_file, chromium=None, now=None):
    odd = (set(job) - TOP) | (set(job.get('card', {})) - CARD)
    if odd or 'bed' not in job: raise SystemExit('Не понял поля: ' + ', '.join(sorted(odd)) if odd else 'Не указана койка')
    out = Path(out).resolve(); near = out
    while not near.exists(): near = near.parent
    outside_git(near); out.mkdir(parents=True, exist_ok=True)
    keep = out / 'state.json'; res = {'НЕ СОШЛОСЬ': [], 'предупреждения': [], 'не названо': [], 'окна': []}; errors = []
    with sync_playwright() as pw:
        b = pw.chromium.launch(executable_path=chromium)
        c = b.new_context(viewport={'width': 1440, 'height': 1000}, device_scale_factor=2, accept_downloads=True, timezone_id='Asia/Almaty', locale='ru-RU'); p = c.new_page(); p.set_default_timeout(10000)
        p.on('pageerror', lambda e: errors.append(str(e))); p.on('dialog', lambda d: (res['окна'].append(d.message), d.accept()))
        if now: p.clock.install(time=now)
        p.goto(Path(page_file).resolve().as_uri())
        if keep.exists(): p.evaluate("o=>{localStorage.clear();for(const [k,v] of Object.entries(o))localStorage.setItem(k,v)}", json.loads(keep.read_text())); p.reload()
        put = lambda sel, v: p.evaluate(PUT, [sel, v]); bed = str(job['bed'])
        p.evaluate("b=>{$('bed').value=b;bedOpen(b);show('calc')}", bed)
        if keep.exists() and f'neopn.bed.{bed}' in json.loads(keep.read_text()) and not p.evaluate("$('weight').value"): raise SystemExit('Прошлая карта этой койки не открылась. Ничего не записано.')
        old = p.evaluate("$('bd').value"); new = job.get('card', {}).get('bd')
        if keep.exists() and old and new and old != new: raise SystemExit(f'На койке {bed} в этой папке другой ребёнок (родился {old}). Для нового ребёнка нужна новая папка. Ничего не записано.')
        card = {k: str(v).replace(',', '.') if k not in ('name', 'card', 'milk', 'access', 'bd') else v for k, v in job.get('card', {}).items()}
        if 'every' in job: p.evaluate("n=>fhSet(n)", int(job['every']))
        for k, v in card.items(): put('#' + k, v)
        if 'fat' in card: p.evaluate("on=>{if(typeof lipidsOn!=='undefined'&&lipidsOn!==on)$('step-fat').click()}", float(card['fat'] or 0) > 0)
        if 'ivl' in job: p.evaluate("d=>{lines.ivl=d||''}", job['ivl'])
        for k in job.get('naz', []): put(f'[data-naz="{k}"]', True)
        for k, v in job.get('nazk', {}).items(): put(f'[data-nazk="{k}"]', v)
        for k in job.get('off', []): put(f'[data-naz="{k}"],[data-ino="{k}"]', False)
        # Инотроп попадает на лист по скорости: её для названной дозы считает сама программа, с шагом дозатора 0,1 мл/ч.
        for k, v in job.get('ino', {}).items():
            put(f'[data-ino="{k}"]', True); put(f'#id-{k}', str(v).replace('.', ','))
            rate = p.evaluate("([id,d])=>{const r=pumpR(inoRateForDose(INO.find(x=>x.id===id),n($('iw').value)/1000,d).rateMlH);return r===null?'':pumpF(r)}", [k, float(str(v).replace(',', '.'))])
            if rate: put(f'#ir-{k}', rate)
        p.evaluate("o=>{Object.assign(clocks,o);render();bedSave()}", job.get('clocks', {}))
        val = lambda k: p.evaluate("k=>$(k)?.value||''", k)
        res['не названо'] = [t for k, t in NEED if not val(k)]
        res['карта'] = {k: val(k) for k in ['name', 'bd', 'dol', 'ga', 'gad', 'bw', 'weight', 'total', 'aa', 'fat', 'enteral', 'milk', 'access'] if val(k)}
        res['предупреждения'] = p.evaluate(WARN)
        res['расчёт'] = p.evaluate("()=>{const r=last&&last.r;if(!r||r.error||r.errors)return null;const n=x=>x==null?null:Math.round(x*100)/100;return {'в/в, мл':n(r.ivMl),'энтерально, мл':n(r.entMl),'белок, г/кг':n(r.aaKg),'жиры, г/кг':lipidsOn?n(r.fatKg):0,'СУГ, мг/кг/мин':n(r.gir)}}")
        res['препараты'] = p.evaluate("()=>ordLast.list.map(x=>[x.name||x.n,x.dose,x.route,x.times||x.periodCount||'',x.state].filter(v=>v!=null&&v!=='').join(' · '))")
        # Лист назначений — печать самой программы.
        p.evaluate("()=>{window.print=()=>{window.printing=1};show('prn')}"); p.wait_for_timeout(300); go = p.locator('#prn-go')
        # Сверка: всё названное врачом обязано стоять на листе, отменённое — нет; введённые цифры прочитаны программой без изменений.
        named = ['naz:' + k for k in job.get('naz', [])] + ['ino:' + k for k in job.get('ino', {})]; gone = [x + k for k in job.get('off', []) for x in ('naz:', 'ino:')]
        res['НЕ СОШЛОСЬ'] = p.evaluate("""([named,gone])=>{const L=ordLast.list,s=$('prn-sheet').textContent.toLowerCase(),out=[],t=k=>k.startsWith('ino:')?INO.find(x=>x.id===k.slice(4))?.n:document.querySelector('[data-naz="'+k.slice(4)+'"]')?.closest('label')?.textContent.trim();
          for(const k of named){const x=L.find(q=>q.key===k);if(!x||x.state!=='ok'||!s.includes(x.name.toLowerCase().split(/[ (]/)[0]))out.push('назван, но не попал на лист: '+(t(k)||k)+(x&&x.state!=='ok'?' ('+(x.reason||x.msg||x.state)+')':''))}
          for(const k of gone)if(L.some(q=>q.key===k))out.push('отменён, но остался: '+(t(k)||k));return out}""", [named, gone]) + [f'в поле {k} вместо {v} стоит {val(k)}' for k, v in card.items() if str(val(k)) != str(v)]
        pdf = out / 'list-naznachenij.pdf'; pdf.unlink(missing_ok=True)   # прошлый лист не должен выглядеть сегодняшним
        res['лист'] = 'готов' if go.is_enabled() else 'закрыт: ' + ' '.join(p.evaluate("$('prn-msgs').textContent").split())[:600]
        if go.is_enabled():
            go.click(); p.wait_for_function('window.printing===1'); p.pdf(path=str(pdf), prefer_css_page_size=True, print_background=True); p.evaluate("dispatchEvent(new Event('afterprint'))")
        # Дневники (в сборке без них этот шаг пропускается).
        if p.evaluate("typeof NeoDiary==='object'") and (job.get('pt') or job.get('primary') or job.get('diary')):
            p.evaluate("([pt,doc])=>{show('diary');Object.assign(DY.store.pt=DY.store.pt||{},pt);if(doc)localStorage.setItem(DIARY_DOC,doc);dySave();dyRender()}", [job.get('pt', {}), job.get('doctor', '')]); res['тексты'] = {}
            def entry(name, spec):
                if not p.evaluate("()=>/энтеральн/i.test($('dy-text').value)") and p.locator('[data-act=feedFromCard]').count() and val('enteral') not in ('', '0'): p.locator('[data-act=feedFromCard]').first.click()
                r = p.evaluate(FILL_ENTRY, [p.evaluate("DY.sel.id"), spec.get('say', ''), spec.get('f', {})]); (out / (name + '.txt')).write_text(r['text'] + '\n', encoding='utf-8')
                res['тексты'][name] = {'понято': r['said'], 'словами': r['rest'], 'проверьте': r['check'], 'пустых мест': r['text'].count('___')}
            if 'primary' in job:
                old = p.evaluate("DY.store.entries.find(e=>e.kind==='primary')?.id||''")
                if old: p.evaluate("id=>{const e=DY.store.entries.find(x=>x.id===id);DY.shift=e.shift;DY.sel={type:'entry',id};dyRender()}", old)
                else: p.click('summary:has-text("Протокол")'); p.click('[data-act=newdoc][data-kind=primary]')
                p.evaluate("o=>{Object.assign(dySel().p,o)}", job['primary'].get('p', {})); entry('pervichnyj-osmotr', job['primary'])
            for d in job.get('diary', []): p.click(f'[data-act=slot][data-slot="{d["slot"]}"]'); entry('dnevnik-' + d['slot'].replace(':', '-'), d)
            p.evaluate("diaryFlush()")
        # Файл для переноса на компьютер врача: занятые там койки он не трогает.
        p.evaluate("bedSave()"); word = 'neopn-' + ''.join(secrets.choice('0123456789') for _ in range(6)); p.evaluate("$('open-link').click();$('link-backup').open=true"); p.fill('#link-pass', word)
        with p.expect_download() as d: p.click('#link-export')
        d.value.save_as(str(out / f'kojka-{bed}.neopn')); res['пароль файла'] = word
        keep.write_text(json.dumps(p.evaluate("()=>{const P=window.NEOPN_STORE||'';return Object.fromEntries(Object.entries(localStorage).map(([k,v])=>[k.startsWith(P)?k.slice(P.length):k,v]))}"), ensure_ascii=False)); b.close()
    if errors: res['ошибки программы'] = errors
    (out / 'itog.json').write_text(json.dumps(res, ensure_ascii=False, indent=1), encoding='utf-8')
    return res


if __name__ == '__main__':
    a = argparse.ArgumentParser(); a.add_argument('job'); a.add_argument('--out', required=True); a.add_argument('--page', default=str(Path(__file__).resolve().parents[1] / 'NeoPN_Pro.html')); a.add_argument('--now'); o = a.parse_args()
    print(json.dumps(run(json.loads(Path(o.job).read_text(encoding='utf-8')), o.out, o.page, os.getenv('CHROMIUM_PATH'), o.now), ensure_ascii=False, indent=1))
