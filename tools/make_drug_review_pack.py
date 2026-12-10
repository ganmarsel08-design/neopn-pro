#!/usr/bin/env python3
"""Собирает drug-review-pack.zip для независимой проверки справочника препаратов.
Запуск:  python3 -I tools/make_drug_review_pack.py <перечень.docx> <папка_вывода>
Данные берутся из drugs.js (через node), пакет собирается из текущих файлов репозитория."""
import sys, os, re, json, csv, zipfile, hashlib, subprocess, shutil, io

repo = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
docx, out = sys.argv[1], sys.argv[2]
pack = os.path.join(out, 'drug-review-pack'); shutil.rmtree(pack, ignore_errors=True)
os.makedirs(os.path.join(pack, 'data')); os.makedirs(os.path.join(pack, 'tools'))

js = r'''
const { DRUGS, DRUG_SRC, drugStatus, drugDose, drugInfusion } = require(process.argv[1] + '/drugs.js');
const o = DRUGS.map((d) => {
  const st = drugStatus(d), inf = d.inf ? drugInfusion(d, 1) : null;
  return { id: d.id, g: d.g, n: d.n, tn: d.tn, f: d.f, nkz: d.kz.length, nintl: d.intl.length, ndose: (d.dose || []).length, st,
    conc: (d.conc || []).map((c) => ({ l: c.l, ok: c.ok, why: c.why || '' })), inf: d.inf ? { blocked: !!(inf && inf.blocked), src: d.inf.src } : null,
    src: [...d.kz.map((x) => ['kz', x[0]]), ...d.intl.map((x) => ['intl', x[0]])] };
});
console.log(JSON.stringify({ drugs: o, src: DRUG_SRC }));
'''
data = json.loads(subprocess.check_output(['node', '-e', js, repo]).decode())
drugs, SRC = data['drugs'], data['src']
assert len(drugs) == 39

# ── перечень закупок: строки таблицы docx
z = zipfile.ZipFile(docx); x = z.read('word/document.xml').decode()
rows = []
for r in re.findall(r'<w:tr[ >].*?</w:tr>', x, re.S):
    cells = re.findall(r'<w:tc>.*?</w:tc>', r, re.S)
    t = ' | '.join(''.join(re.findall(r'<w:t[^>]*>([^<]*)</w:t>', c)) for c in cells).strip()
    if t: rows.append(t)
MAP = [(r'иммунорел', 'ivig'), (r'маклав|линоклав', 'amoxclav'), (r'makdril|макридил', 'adr'), (r'^адреналин', 'adr'), (r'амикацин', 'amik'),
  (r'амфолип', 'amphol'), (r'бефрон', 'ibupo'), (r'вазостенон', 'pge'), (r'ванкомицин', 'vanco'), (r'виталипид', 'vitalip'), (r'витамин е', 'vite'),
  (r'ганцикловир', 'ganc'), (r'гентамицин', 'genta'), (r'^глюкоза.*10%', 'glu10'), (r'дексаметазон', 'dexa'), (r'добкард', 'dobu'), (r'^допамин', 'dopa'),
  (r'интрафен', 'ibuiv'), (r'калия хлорид', 'kcl'), (r'кальция глюконат', 'cagl'), (r'карденор', 'nor'), (r'куросурф', 'curo'), (r'левофлоксацин', 'levo'),
  (r'магния сульфат', 'mg'), (r'меропенем', 'mero'), (r'метроказ|^метронидазол', 'metro'), (r'мидримакс', 'mydr'), (r'микосан|флуконазол|флукоказ', 'fluc'),
  (r'милринон', 'mil'), (r'^натрия хлорид', 'nacl'), (r'парацетамол', 'para'), (r'пиперациллин|ревотаз', 'piptaz'), (r'пульмикорт', 'bud'), (r'ранибизумаб', 'rani'),
  (r'сурванта', 'surv'), (r'ферровит', 'iron'), (r'фитоменадион|амри-к', 'vitk'), (r'^фуросемид', 'furo'), (r'церукал|церулин', 'metoc'), (r'этамзилат', 'etam')]
NOTCARD = [(r'аминовен', 'считает калькулятор ПП'), (r'смофлипид', 'считает калькулятор ПП'), (r'^глюкоза.*(5%|40%)', 'глюкозу 5% и 40% считает калькулятор ПП'),
  (r'вода для инъекц', 'растворитель, не препарат'), (r'вигексол|визипак', 'контрастное средство'), (r'перекись|хлоргексидин|спирт этил', 'антисептик')]
byid = {}; notcard = []
for i, t in enumerate(rows, 1):
    low = t.lower(); hit = next((d for p, d in MAP if re.search(p, low)), None)
    if hit: byid.setdefault(hit, []).append((i, t))
    else:
        nc = next((why for p, why in NOTCARD if re.search(p, low)), None)
        if nc: notcard.append((i, t, nc))
missing = [d['id'] for d in drugs if d['id'] not in byid]
assert not missing, 'нет строки перечня для: %s' % missing
other = len(rows) - sum(len(v) for v in byid.values()) - len(notcard)
shutil.copy(docx, os.path.join(pack, 'data', 'perechen-zakupok-oritn.docx'))
_srcdir = '/home/claude/drugsrc'
if os.path.isdir(_srcdir):  # тексты источников этапа 4 (конвертация PDF, потери описаны в шапках файлов)
    os.makedirs(os.path.join(pack, 'data', 'source-texts'), exist_ok=True)
    for _f in ['anmf_potassium_chloride.md', 'anmf_calcium_gluconate.md', 'anmf_magnesium.md', 'anmf_sodium_chloride_0.9.md', 'anmf_sodium_chloride_3.md', 'anmf_sodium_chloride_20.md', 'anmf_sodium_chloride_23.4.md', 'anmf_glucose_40.md', 'kz_pn2023.md', 'kz_rds2016.md', 'kz_gbn2019.md', 'kz_diabfet2017.md', 'anmf_vitamin_k.md', 'anmf_furosemide.md', 'anmf_ganciclovir.md', 'anmf_amphotericin_conventional.md', 'anmf_amphotericin_liposomal.md', 'anmf_vitamin_e.md', 'anmf_iron_raw.md']:
        if os.path.exists(os.path.join(_srcdir, _f)): shutil.copy(os.path.join(_srcdir, _f), os.path.join(pack, 'data', 'source-texts', _f))
with open(os.path.join(pack, 'data', 'perechen-oritn.md'), 'w', encoding='utf8') as f:
    f.write('# Перечень закупок ОРИТН: какие строки вошли в справочник\n\nИсточник: `perechen-zakupok-oritn.docx` (строки приведены как в документе, с ценой; цена для проверки не нужна). В справочнике 39 карточек.\n\n')
    f.write('## Строки перечня и карточки справочника (id в drugs.js)\n\n| id | Препарат | Строки перечня (как в документе) |\n|---|---|---|\n')
    for d in drugs: f.write('| %s | %s | %s |\n' % (d['id'], d['n'], '<br>'.join('№%d: %s' % (i, t.replace('|', '/')) for i, t in byid[d['id']])))
    f.write('\n## Лекарственные строки, не вошедшие в справочник\n\n| № | Строка | Причина |\n|---|---|---|\n')
    for i, t, why in notcard: f.write('| %d | %s | %s |\n' % (i, t, why))
    f.write('\nОстальные строки перечня (%d) — расходники, контуры, катетеры, датчики, шприцы, растворы для анализатора и т. п.; в справочник не входят.\n' % other)

# ── матрица статусов
LAB = {'checked': 'подтверждено', 'pending': 'не сверено'}; ST = {'checked': 'проверено', 'pending': 'ждёт проверки', 'nodata': 'дозы в источниках нет'}
with open(os.path.join(pack, 'data', 'status-matrix.csv'), 'w', encoding='utf-8-sig', newline='') as f:
    w = csv.writer(f, delimiter=';'); w.writerow(['id', 'группа', 'препарат', 'торговое имя', 'форма', 'строк РК', 'строк междунар.', 'строк dose (расчёт)',
        'статус: протокол РК', 'статус: междунар. источник', 'статус: инструкция препарата', 'требует согласования', 'причины согласования',
        'концентрации (подтверждено/всего)', 'локальная схема ОРИТН', 'объём в мл заблокирован', 'инфузия: разведение заблокировано', 'не проверено независимо'])
    for d in drugs:
        s = d['st']; ok = sum(1 for c in d['conc'] if c['ok']); n = len(d['conc'])
        w.writerow([d['id'], d['g'], d['n'], d['tn'], d['f'], d['nkz'], d['nintl'], d['ndose'], ST[s['kz']], ST[s['intl']], LAB[s['label']],
            'да' if s['agree'] else 'нет', ' / '.join(s['agree']), '%d/%d' % (ok, n) if n else 'нет концентраций', 'department/pending_validation' if d['id'] in ('adr','dopa','dobu','nor') else 'не внесена',
            ('да' if ok < n else 'нет') if n else 'нет концентраций', ('да' if d['inf']['blocked'] else 'нет') if d['inf'] else 'нет инфузии', 'да' if s['unchecked'] else 'нет'])

# ── источники
used = {}
for d in drugs:
    for kind, k in d['src']: used.setdefault(k, set()).add('%s (%s)' % (d['id'], kind))
    if d['inf']: used.setdefault(d['inf']['src'], set()).add('%s (разведение)' % d['id'])
with open(os.path.join(pack, 'data', 'sources.md'), 'w', encoding='utf8') as f:
    f.write('# Использованные источники\n\nКлюч — как в `DRUG_SRC` (drugs.js). В колонке «Где используется»: id препарата и вид строки (kz — протокол РК, intl — международный источник, разведение — расчёт инфузии).\n\n| Ключ | Документ | Ссылка | Где используется |\n|---|---|---|---|\n')
    for k, (title, url) in SRC.items(): f.write('| %s | %s | %s | %s |\n' % (k, title, url, ', '.join(sorted(used.get(k, []))) or 'не используется'))
    f.write('\n## Известные пробелы\n- Таблица препаратов КП «Асфиксия при рождении» (2023) и доза глюкозы в КП «Диабетическая фетопатия» (2017) опубликованы картинками, не прочитаны.\n- КП РК по РДС (2016) и по критическим ВПС (2015): более новых версий на MedElement не найдено.\n- Этамзилат и левофлоксацин глазной: доз для новорождённых в найденных протоколах РК и ANMF нет.\n- Инструкции конкретных торговых препаратов (кроме Мидримакса и Vitalipid N Infant) не сверялись.\n')

# ── локальная схема инотропов: обратная проверка и расхождения для врача
node2 = r'''
const I = require(process.argv[1] + '/inotropes.js'); const f = (x, k = 4) => String(Math.round(x * 10 ** k) / 10 ** k).replace('.', ',');
let o = '# Локальная схема инотропов ОРИТН: обратная математическая проверка формул\n\nСтатус: department / pending_validation. Формулы введены со слов врача и разработчиком не менялись. Конечный объём 12 мл.\n\nОбратная проверка: из объёма препарата получаем мкг, делим на массу и 1440 мин — должен вернуться множитель формулы (доза при расходе 12 мл за 24 ч). Для каждой массы проверяются также концентрация шприца и скорость, соответствующая множителю (0,5 мл/ч).\n\n';
for (const x of I.INO) {
  o += `## ${x.n}\nФормула: масса × ${x.mult} × 1440 / ${x.stock}; растворитель: ${x.solvent}; 1 мл/ч = ${f(I.inoDoseFromRate(x, 1, 1))} мкг/кг/мин.\n\n| Масса, кг | Препарат, мл | Растворитель, мл | Концентрация, мкг/мл | Обратная проверка, мкг/кг/мин | Скорость 0,5 мл/ч = мкг/кг/мин | Сходится |\n|---|---|---|---|---|---|---|\n`;
  for (const kg of [0.5, 0.8, 1, 1.5, 2, 3, 4]) { const p = I.inoFormula(x, kg), b = I.inoBackCheck(x, kg); o += `| ${f(kg, 2)} | ${f(p.drugMl)} | ${f(p.solventMl)} | ${f(p.concUgMl, 2)} | ${f(b.got)} | ${f(I.inoDoseFromRate(x, kg, 0.5))} | ${b.ok ? 'да' : 'НЕТ'} |\n`; }
  o += '\n';
}
o += '# Расхождения и вопросы для согласования с врачом\n\nСхема не изменена. Решение по каждому пункту принимает врач ОРИТН.\n\n' + I.inoFindings().map((x) => `**${x.id}.** ${x.text}\n`).join('\n');
console.log(o);
'''
ver = subprocess.check_output(['node', '-e', node2, repo]).decode()
head, find = ver.split('# Расхождения и вопросы для согласования с врачом')
open(os.path.join(pack, 'data', 'formula-verification.md'), 'w', encoding='utf8').write(head)
open(os.path.join(pack, 'data', 'findings-for-doctor.md'), 'w', encoding='utf8').write('# Расхождения и вопросы для согласования с врачом' + find)

# ── файлы пакета
for src, dst in [('test-e2e-negative.js', 'test-e2e-negative.js'), ('test.js', 'test.js'), ('NeoPN_Pro.html', 'NeoPN_Pro.html'), ('docs/module-completion-report-2026-12-10.md', 'module-completion-report-2026-12-10.md'), ('docs/acceptance-table.xlsx', 'acceptance-table.xlsx'), ('tools/test_acceptance_xlsx.py', 'tools/test_acceptance_xlsx.py'), ('docs/acceptance-table.csv', 'data/acceptance-table.csv'), ('docs/core-version-registry.md', 'core-version-registry.md'), ('docs/additional-drugs-31-confirmation.md', 'data/additional-drugs-31-confirmation.md'), ('docs/additional-drugs-31-confirmation.csv', 'data/additional-drugs-31-confirmation.csv'), ('docs/unresolved-medical-questions.md', 'data/unresolved-medical-questions.md'), ('docs/unresolved-medical-questions.csv', 'data/unresolved-medical-questions.csv'), ('docs/photo-checklist.md', 'data/photo-checklist.md'), ('docs/photo-checklist.csv', 'data/photo-checklist.csv'), ('drugs.js', 'drugs.js'), ('test-drugs.js', 'test-drugs.js'), ('inotropes.js', 'inotropes.js'), ('test-inotropes.js', 'test-inotropes.js'), ('test-drug-matrix.js', 'test-drug-matrix.js'), ('antibiotics.js', 'antibiotics.js'), ('stage3.js', 'stage3.js'), ('test-stage3.js', 'test-stage3.js'), ('electrolytes.js', 'electrolytes.js'), ('stage5.js', 'stage5.js'), ('test-stage5.js', 'test-stage5.js'), ('docs/s5-issues-register.md', 'data/s5-issues-register.md'), ('docs/s5-issues-register.csv', 'data/s5-issues-register.csv'), ('docs/developer-report-stage5-2026-12-10.md', 'developer-report-stage5-2026-12-10.md'), ('test-electrolytes.js', 'test-electrolytes.js'), ('docs/ely-issues-register.md', 'data/ely-issues-register.md'), ('docs/ely-issues-register.csv', 'data/ely-issues-register.csv'), ('docs/developer-report-electrolytes-2026-12-10.md', 'developer-report-electrolytes-2026-12-10.md'), ('docs/s3-issues-register.md', 'data/s3-issues-register.md'), ('docs/s3-issues-register.csv', 'data/s3-issues-register.csv'), ('docs/developer-report-stage3-2026-12-10.md', 'developer-report-stage3-2026-12-10.md'), ('test-antibiotics.js', 'test-antibiotics.js'), ('test-antibiotics-review.js', 'test-antibiotics-review.js'), ('docs/abx-issues-register.md', 'data/abx-issues-register.md'), ('docs/abx-issues-register.csv', 'data/abx-issues-register.csv'), ('docs/developer-report-antibiotics-2026-12-10.md', 'developer-report-antibiotics-2026-12-10.md'), ('docs/drug-registry.md', 'data/drug-registry.md'), ('docs/drug-registry.csv', 'data/drug-registry.csv'), ('docs/developer-report-drug-module-2026-12-10.md', 'developer-report-2026-12-10.md'), ('ui.html', 'ui.html'), ('build.js', 'build.js'),
                 ('NeoPN_Pro.html', 'NeoPN_Pro_preparaty.html'), ('docs/drug-reference-review-2026-12-09.md', 'drug-reference-review-2026-12-09.md'), ('docs/change-report-v1.2.md', 'change-report-v1.2.md'), ('docs/synthetic-50/README.md', 'synthetic-50/README.md'), ('docs/synthetic-50/NeoPN-synthetic-50.json', 'synthetic-50/NeoPN-synthetic-50.json'), ('docs/synthetic-50/NeoPN-synthetic-50.csv', 'synthetic-50/NeoPN-synthetic-50.csv'), ('docs/synthetic-50/run-report-v1.2.2.md', 'synthetic-50/run-report-v1.2.2.md'), ('docs/synthetic-50/run-report-v1.2.2.csv', 'synthetic-50/run-report-v1.2.2.csv'), ('docs/synthetic-50/run-result-v1.2.2.json', 'synthetic-50/run-result-v1.2.2.json'), ('tools/synthetic/run.js', 'tools/synthetic/run.js'), ('docs/change-report-v1.2.1.md', 'change-report-v1.2.1.md'), ('docs/source-register.md', 'data/source-register.md'), ('docs/source-register.csv', 'data/source-register.csv'), ('docs/medical-validation-journal.md', 'medical-validation-journal.md'), ('docs/final-medical-conclusion.md', 'final-medical-conclusion.md'), ('docs/acceptance-summary.json', 'data/acceptance-summary.json')]:
    os.makedirs(os.path.dirname(os.path.join(pack, dst)), exist_ok=True)
    shutil.copy(os.path.join(repo, src), os.path.join(pack, dst))

# исходники ядра ПП (не менялись; сверка по хэшам) и полный git bundle
os.makedirs(os.path.join(pack, 'core-pn'), exist_ok=True)
for _f in ['rules.js', 'core.js', 'gir-timeline.js', 'print-fill.js', 'monitor-grid.js', 'print-grid.js']:
    shutil.copy(os.path.join(repo, _f), os.path.join(pack, 'core-pn', _f))
subprocess.check_call(['git', '-C', repo, 'bundle', 'create', os.path.join(pack, 'neopn-pro-full.bundle'), '--all'], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
subprocess.check_call(['git', '-C', repo, 'bundle', 'verify', os.path.join(pack, 'neopn-pro-full.bundle')], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
commit = subprocess.check_output(['git', '-C', repo, 'rev-parse', '--short', 'HEAD']).decode().strip()
with open(os.path.join(pack, 'README.md'), 'w', encoding='utf8') as f:
    f.write('''# drug-review-pack: справочник препаратов NeoPN Pro (исследовательский статус)

Пакет для независимой проверки. Основное ядро NeoPN Pro (расчёт ПП) в пакет не входит и не менялось; clinicalReady: false сохраняется. Вкладка «Препараты» на рабочий сайт не выложена. Версия кода: коммит %s репозитория neopn-pro.

## Порядок работы
1. Прочитать `drug-reference-review-2026-12-09.md` (задание, статусы, правила блокировки).
2. Открыть `data/status-matrix.csv`: по одной строке на каждый из 39 препаратов, пять раздельных статусов.
3. Сверять `drugs.js` с источниками из `data/sources.md` и строками перечня `data/perechen-oritn.md`.
4. При желании запустить тесты: `node test-drugs.js`, `node test-inotropes.js`, `node test-drug-matrix.js` `node test-antibiotics.js`, `node test-stage3.js` и `node test-electrolytes.js` и `node test-stage5.js` (нужен только Node.js).
5. `NeoPN_Pro_preparaty.html` открывается в браузере без интернета: вкладка «Препараты», масса вводится вручную.

## Что внутри
| Файл | Что это |
|---|---|
| `drugs.js` | данные 39 препаратов (дозы РК и международные, концентрации, разведения, статусы) и код расчёта: `drugDose`, `drugInfusion`, `drugStatus`, `weightProblem` |
| `inotropes.js` | локальная схема отделения: формулы 12 мл для адреналина, допамина, добутамина, Карденора; скорость ↔ доза, суточный объём, Na/Cl/глюкоза, проверки диапазонов, расхождения для врача |
| `test-drug-matrix.js` | матричные тесты по каждому препарату: малая масса, неверные единицы, превышение, невозможное разведение, реестр, список недостающих |
| `antibiotics.js`, `test-antibiotics.js`, `test-antibiotics-review.js` | этап 2: калькулятор антибиотиков (РК и ANMF раздельно, ТЛМ, восстановление и разведение), 56 тестов, из них по замечаниям независимого ревью AB01–AB12 и A35 |
| `stage3.js`, `test-stage3.js` | этап 3: сурфактанты, дексаметазон (график DART), ибупрофен и парацетамол для ГЗОАП, флуконазол; РК и ANMF раздельно, 16 тестов, исправления S32–S39 по третьему ревью |
| `electrolytes.js`, `test-electrolytes.js` | этап 4: калия хлорид, кальция глюконат, магния сульфат, натрия хлорид, глюкоза; три режима (коррекция, поддерживающее, проверка поступления в ПП), РК и ANMF раздельно, 11 тестов |
| `stage5.js`, `test-stage5.js` | этап 5: витамины, железо, фуросемид, Иммунорел, Амфолип, ганцикловир, глазные и прочие; один путь расчёта, РК/ANMF/IDSA раздельно |
| `developer-report-stage5-2026-12-10.md` | отчёт разработчика по этапу 5 |
| `data/s5-issues-register.md`, `.csv` | реестр S50–S76 по этапу 5 (27 записей; решает врач/фармацевт) |
| `developer-report-electrolytes-2026-12-10.md` | отчёт разработчика по этапу 4 |
| `data/ely-issues-register.md`, `.csv` | реестр E01–E18 по этапу 4 (18 записей) |
| `developer-report-stage3-2026-12-10.md` | отчёт разработчика по этапу 3 |
| `data/s3-issues-register.md`, `.csv` | реестр S01–S40 по этапу 3 (40 записей; решает врач/фармацевт) |
| `developer-report-antibiotics-2026-12-10.md` | отчёт разработчика по этапу 2 |
| `data/abx-issues-register.md`, `.csv` | реестр спорных мест источников и неподтверждённых данных по антибиотикам (решает врач/фармацевт) |
| `developer-report-2026-12-10.md` | отчёт разработчика: что сделано и что нет |
| `data/drug-registry.md`, `.csv` | реестр всех схем и матрица проверки; список препаратов вне перечня |
| `test-drugs.js`, `test-inotropes.js` | тесты: справочник (18) и локальная схема (16) — арифметика, обратная проверка формул, блокировки, статусы, целостность источников |
| `ui.html`, `build.js` | исходник интерфейса (вкладка «Препараты» — функции `drugsList`, `drugCard`) и сборщик; нужны для теста интерфейса |
| `NeoPN_Pro_preparaty.html` | собранное приложение для просмотра |
| `drug-reference-review-2026-12-09.md` | задание на проверку |
| `data/perechen-zakupok-oritn.docx` и `data/perechen-oritn.md` | перечень закупок ОРИТН и разбор по карточкам |
| `data/source-texts/` | тексты источников этапов 4–5 (ANMF по витамину K, фуросемиду, ганцикловиру, амфотерицину, витамину E, железу; ANMF по K, Ca, Mg, NaCl, Glucose 40%% и протоколы РК), конвертация PDF, потери в шапках |
| `data/sources.md` | использованные источники со ссылками и привязкой к препаратам |
| `data/formula-verification.md` | обратная математическая проверка формул отделения на разных массах |
| `data/findings-for-doctor.md` | расхождения и вопросы для согласования врачу (соль/основание, делитель Карденора, режим 0,5 мл/ч, сравнение с ANMF) |
| `data/status-matrix.csv` | матрица статусов по препаратам (открывается в Excel) |
| `neopn-pro-full.bundle` | полный Git bundle всех веток репозитория (`git clone neopn-pro-full.bundle neopn-pro`); последний коммит указан в первой строке README |
| `core-pn/` | исходники ядра ПП (rules.js, core.js, gir-timeline.js, print-fill.js, monitor-grid.js, print-grid.js) — не менялись, сверять с хэшами в MANIFEST |
| `test.js`, `test-e2e-negative.js` | полный набор тестов и сквозные негативные тесты всего модуля (перед `node test.js` и `node build.js --check` скопировать `core-pn/*.js` рядом с остальными файлами: `cp core-pn/*.js .`; затем 239 тестов проходят) |
| `NeoPN_Pro.html` | полная сборка (ядро ПП + модуль) |
| `module-completion-report-2026-12-10.md` | отчёт завершения лекарственного модуля |
| `acceptance-table.xlsx` | единая таблица медицинской и фармацевтической приёмки: предварительные приоритеты P1–P3, ответственные, блоки решений врача и фармацевта (ФИО, дата, подпись), основание закрытия, формулы статуса «Закрыто» только при всех требуемых согласованиях, сводка, 31 препарат, фото (`data/acceptance-table.csv` — то же текстом) |
| `core-version-registry.md` | версии ядра ПП: `core.js` изменён только коммитом 984e043 (D1) относительно ef8cd4d; SHA-256 |
| `data/additional-drugs-31-confirmation.*` | таблица 31 дополнительного препарата для подтверждения отделением |
| `data/unresolved-medical-questions.*` | единый реестр нерешённых медицинских вопросов по препаратам и типам решений |
| `data/photo-checklist.*` | перечень фотографий ампул, упаковок и инструкций |
| `MANIFEST.txt` | контрольные суммы файлов (SHA-256) |

## Статусы (раздельно)
Проверено по протоколу РК · проверено по международному источнику · подтверждено инструкцией конкретного препарата · требует согласования · не проверено. Сейчас независимо не проверено ничего; «проверено» ставится только записью `rev` в данных препарата.

## Локальная схема отделения
Инотропы готовятся по формулам отделения (статус department / pending_validation, не изменялись). Международное разведение на 50 мл только справочно. Вклад в жидкость и СУГ в расчёт ПП не передаётся.

## Блокировка расчёта
Объём в мл и разведение не считаются для неподтверждённых концентраций: адреналин (обе), норадреналин, калия хлорид, кальция глюконат, магния сульфат. Масса не подставляется сама. Подробности в задании.
''' % commit)

# ── манифест и архив
man = []
for root, _, files in os.walk(pack):
    for n in sorted(files):
        p = os.path.join(root, n)
        if n != 'MANIFEST.txt': man.append('%s  %s' % (hashlib.sha256(open(p, 'rb').read()).hexdigest(), os.path.relpath(p, pack)))
open(os.path.join(pack, 'MANIFEST.txt'), 'w', encoding='utf8').write('\n'.join(sorted(man, key=lambda s: s.split('  ')[1])) + '\n')
zp = os.path.join(out, 'drug-review-pack.zip')
if os.path.exists(zp): os.remove(zp)
with zipfile.ZipFile(zp, 'w', zipfile.ZIP_DEFLATED) as zf:
    for root, _, files in os.walk(pack):
        for n in sorted(files):
            p = os.path.join(root, n); zf.write(p, os.path.join('drug-review-pack', os.path.relpath(p, pack)))
print('готово:', zp, os.path.getsize(zp), 'байт; строк перечня:', len(rows), 'карточек:', len(drugs), 'не вошло лекарств:', len(notcard), 'прочих строк:', other)
