'use strict';
/* Дневники: случайные заполнения (тысячи) — текст не содержит того, чего врач не выбрал и не ввёл.
   Проверяется: фразы осмотра и оценки — только отмеченные; назначенное не выдаётся за выполненное;
   пустые показатели — «___»; нет «undefined/NaN/null»; масса записи — на её дату.
   Генератор детерминированный (seed), только вымышленные данные. */
const assert = require('node:assert');
const D = require('./diary.js');
const K = D.K;

let seed = 20261220;
const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
const pick = a => a[Math.floor(rnd() * a.length)];
const some = (a, p) => a.filter(() => rnd() < (p || 0.25));
const maybe = (v, p) => (rnd() < (p || 0.5) ? v : undefined);
const FREE = ['свободный текст альфа', 'заметка бета', 'комментарий гамма'];   // не совпадает ни с одной фразой каталога

const ctx0 = { name: 'Тестовый Ф', card: 'Ф-1', bed: '7', bd: '2026-12-10', bt: '04:10', ga: 29, gad: 2, bw: 1210,
  weight: 1300, weightPrev: 1290, weights: [{ day: '2026-12-12', w: 1180 }, { day: '2026-12-13', w: 1175 }], doctor: 'Тестов Ф.Ф.',
  orders: [{ name: 'Ампициллин', dose: '50 мг/кг', route: 'в/в', times: 2 }, { name: 'Кофеин', dose: '5 мг/кг', route: 'в/в', times: 1 }], ordersPrev: [], dx: [] };

// Все фразы, которые программа может вставить только по выбору врача.
const GROUPS = { sev: D.SEV, dyn: D.DYN, neuro: D.NEURO, hemo: D.HEMO, plan: D.PLAN, respExtra: D.RESP_EXTRA };
D.EXAM.forEach(g => { GROUPS['exam.' + g.id] = g.opts; });
GROUPS['feed.tol'] = D.FEED_TOL; GROUPS['urine.q'] = D.URINE; GROUPS['stool.q'] = D.STOOL; GROUPS['lines.via'] = D.LINES_Q;
const get = (o, p) => p.split('.').reduce((x, k) => (x == null ? x : x[k]), o);
const ALL = [].concat(...Object.values(GROUPS));
const norm = s => String(s).toLowerCase();

function randomF() {
  const f = {};
  if (rnd() < 0.6) f.sev = pick(D.SEV);
  if (rnd() < 0.4) f.dyn = pick(D.DYN);
  f.reasons = some(D.REASONS, 0.15);
  if (rnd() < 0.3) f.dn = pick(D.DN);
  f.immature = rnd() < 0.2;
  f.vit = { t: maybe('36,7'), rr: maybe('48'), hr: maybe('152'), bp: maybe('58/30'), spo2: maybe('94') };
  if (rnd() < 0.7) { const m = pick(D.MODES); f.resp = { mode: m }; ((K.SUPPORT[m] || {}).params || []).forEach(p => { if (rnd() < 0.5) f.resp[p] = String(Math.round(rnd() * 40 + 1)); }); }
  f.respExtra = some(D.RESP_EXTRA, 0.2);
  if (rnd() < 0.5) f.env = pick(['kuvez', 'ors', 'crib']);
  if (rnd() < 0.5) f.pnMode = pick(['full', 'partial', 'none']);
  f.feed = { npo: rnd() < 0.2, milk: maybe('смесь «Тест»', 0.3), vol: maybe('4', 0.4), route: maybe(pick(D.FEED_ROUTE), 0.4), tol: some(D.FEED_TOL, 0.2) };
  f.exam = {}; D.EXAM.forEach(g => { f.exam[g.id] = some(g.opts, 0.15); });
  f.hemo = some(D.HEMO, 0.2); f.neuro = some(D.NEURO, 0.15);
  if (rnd() < 0.3) f.neuroText = pick(FREE);
  f.urine = { ml: maybe('30', 0.4), h: maybe('6', 0.4), q: some(D.URINE, 0.2) };
  f.stool = { q: some(D.STOOL, 0.2), n: maybe('2', 0.3) };
  f.lines = { via: some(D.LINES_Q, 0.2), ok: rnd() < 0.3, ett: maybe('3', 0.2), ettDepth: maybe('7', 0.2) };
  if (rnd() < 0.3) f.labs = pick(FREE);
  f.given = rnd() < 0.4; f.showOrders = rnd() < 0.4; f.full = rnd() < 0.4;
  f.plan = some(D.PLAN, 0.15);
  return f;
}

function checkDiary(text, f, e) {
  const sel = [].concat(...Object.keys(GROUPS).map(k => [].concat(get(f, k) || [])));
  sel.push(...(f.reasons || []));
  const free = [f.neuroText, f.labs, f.reasonText].filter(Boolean);
  const T = norm(text);
  for (const ph of ALL) {
    if (!T.includes(norm(ph))) continue;
    const ok = sel.some(s => norm(s).includes(norm(ph))) || free.some(s => norm(s).includes(norm(ph))) ||
      // устойчивые части шаблонов, не являющиеся находками
      (ph === 'стул' );
    assert.ok(ok, 'фраза без выбора врача: «' + ph + '»\n' + text);
  }
  assert.ok(!/undefined|NaN|\bnull\b|\[object/.test(text), 'служебные значения в тексте:\n' + text);
  assert.ok(!/\.\.(?!\.)/.test(text), 'двойная точка:\n' + text);
  // назначено ≠ выполнено
  assert.strictEqual(/Назначения получает/.test(text), !!(f.given && (e.kind === 'joint' || f.full || f.showOrders)), '«получает» только по отметке врача');
  // показатели: не введено — «___», введено — ровно введённое
  const v = f.vit;
  assert.ok(v.t ? text.includes('Т – ' + v.t) : text.includes('Т – ___'), 'температура');
  assert.ok(v.hr ? text.includes('ЧСС – ' + v.hr) : text.includes('ЧСС – ___'), 'ЧСС');
  assert.ok(v.spo2 ? text.includes('Sat ' + v.spo2 + '%') : text.includes('Sat ___%'), 'Sat');
  if (!f.sev) assert.ok(text.includes('Состояние ребенка ___'), 'тяжесть не выбрана');
  if (!(f.lines.ok && f.lines.via.length)) assert.ok(!text.includes('реакции нет'), '«реакции нет» без отметки');
}

let n = 0;
for (let i = 0; i < 3000; i++) {
  const slot = pick(D.SLOTS), shift = pick(['2026-12-12', '2026-12-13', '2026-12-14']);
  const e = D.makeEntry(shift, rnd() < 0.15 ? '' : slot, rnd() < 0.15 ? shift + 'T10:40' : undefined);
  e.f = randomF();
  const text = D.composeDiary(e, ctx0, null);
  try { checkDiary(text, e.f, e); } catch (er) { console.log('FAIL #' + i + ' ' + er.message.slice(0, 1500)); process.exit(1); }
  // масса — на дату записи; у записи прошлого дня без массы в истории — не выводится
  if (D.isFull ? D.isFull(e) : (e.kind === 'joint' || e.f.full)) {
    const day = e.at.slice(0, 10), w = (ctx0.weights.find(x => x.day === day) || {}).w;
    if (w) assert.ok(text.includes('Масса тела ' + w + ' г'), 'масса дня записи ' + day + '\n' + text);
    else assert.ok(!text.includes('Масса тела 1300 г'), 'сегодняшняя масса во вчерашней записи\n' + text);
  }
  n++;
}

// Протоколы: тяжесть, обоснование и результаты — только введённые.
const KINDS = D.PROTOCOLS.map(p => p.id);
for (let i = 0; i < 2000; i++) {
  const kind = pick(KINDS), d = {};
  if (rnd() < 0.4) d.sev = pick(D.SEV);
  if (rnd() < 0.4) d.whyQ = [pick(FREE)];
  if (rnd() < 0.3) d.mode = pick(['simv', 'cpap', 'hfnc']);
  if (rnd() < 0.3) d.fio2 = '35';
  if (rnd() < 0.3) d.drug = pick(D.SURF);
  if (rnd() < 0.3) d.dose = '200';
  if (rnd() < 0.3) d.sevAfter = pick(D.SEV);
  const text = D.composeProtocol({ kind, at: '2026-12-13T11:15', d }, ctx0);
  const used = [d.sev, d.sevAfter].filter(Boolean).map(norm);
  for (const s of D.SEV) if (norm(text).includes(norm(s) + ' состояние') || norm(text).includes('состояние ребенка ' + norm(s)))
    assert.ok(used.some(u => u.includes(norm(s))), kind + ': тяжесть «' + s + '» без выбора\n' + text);
  if (!d.whyQ) assert.ok(!/Учитывая (положительную|появление)/.test(text), kind + ': обоснование без выбора\n' + text);
  assert.ok(!/undefined|NaN|\bnull\b|\[object/.test(text), kind + ': служебные значения\n' + text);
  if (/\(\d+(,\d+)? мг\)/.test(text)) assert.ok(d.dose, 'мг без дозы');
  n++;
}
// Осмотр по диагнозу: заполняется только клиника; показатели, анализы, выполненное и план не появляются; противоречий нет.
const clash = a => D.ONE_OF.some(g => a.filter(x => g.includes(x)).length > 1);
for (let i = 0; i < 4000; i++) {
  const dx = some(K.DIAGNOSES.map(d => d.id), 0.04); if (!dx.length) dx.push(pick(K.DIAGNOSES).id);
  dx.sort(() => rnd() - 0.5);
  const ctx = { ...ctx0, dx, ga: pick(['', 26, 34, 40]), enteral: pick(['', '40']), orders: some([{ name: 'Допамин 4%' }, { name: 'Адреналин 0,18%' }, { name: 'Фентанил' }], 0.3) };
  const store = { entries: [] }, modes = ['', ...D.MODES];
  const fresh = (shift, slot) => { const e = D.makeEntry(shift, slot), m = pick(modes); if (m) e.f.resp = { mode: m }; assert.ok(D.prefill(e, store, ctx)); store.entries.push(e); return e; };
  const e1 = fresh('2026-12-13', pick(D.SLOTS)), check = e => {
    const f = e.f, all = [...Object.entries(f.exam), ['neuro', f.neuro], ['hemo', f.hemo]];
    for (const [k, a] of all) assert.ok(!clash(a) && new Set(a).size === a.length, dx + ' ' + k + ': ' + a.join(', '));
    for (const k of ['vit', 'labs', 'instr', 'urine', 'stool', 'lines', 'given', 'plan', 'respExtra', 'dyn', 'changes']) assert.ok(f[k] === undefined, dx + ': заполнено ' + k);
    assert.ok(!(f.feed && (f.feed.vol || f.feed.day || f.feed.milk)), 'объём кормления');
    assert.strictEqual(f.sev === undefined, false);
    const t = D.composeDiary(e, ctx, null);
    assert.ok(!/undefined|NaN|\bnull\b|\{\w+\}|\[сторона\]|  /.test(t), dx + '\n' + t);
    assert.ok(/Т – ___/.test(t) && !/Назначения получает|Дренаж|дренаж|Лабораторно|Диурез/.test(t), t);
    if (/аппаратного дыхания|аппаратное/.test(t)) assert.ok((K.SUPPORT[(f.resp || {}).mode] || {}).invasive, 'аппаратное дыхание без ИВЛ\n' + t);
  };
  check(e1); assert.strictEqual(e1.f.auto, 'dx');
  // врач поправил — следующая запись берёт поправленное, а не типичное
  e1.f.exam.skin = D.toggle('f.exam.skin', e1.f.exam.skin, 'акроцианоз'); if (!e1.f.exam.skin.includes('акроцианоз')) throw Error('toggle');
  e1.f.sev = 'крайне тяжелое'; e1.f.given = true; e1.f.vit = { t: '36,9' }; e1.f.labs = 'СРБ 10'; e1.f.plan = [D.PLAN[0]];
  const e2 = fresh('2026-12-14', pick(D.SLOTS)); check(e2);
  assert.ok(e2.f.carried === e1.at && !e2.f.auto && e2.f.sev === 'крайне тяжелое' && e2.f.exam.skin.includes('акроцианоз'), dx + '');
  if (D.isFull(e2)) assert.ok(e2.f.exam.ppc.length && e2.f.exam.umb.length);
  else assert.ok(!e2.f.exam.ppc && !e2.f.exam.umb);
  // смена поддержки меняет только слова об аппаратном дыхании
  e2.f.resp = { mode: pick(D.MODES) }; D.fitSupport(e2.f); check(e2);
  n++;
}
// Без диагноза и без прошлой записи ничего не подставляется; запись старше прошлой смены не переносится.
{ const e = D.makeEntry('2026-12-14', '08:30'), old = D.makeEntry('2026-12-11', '08:30'); old.f.sev = 'тяжелое';
  assert.ok(!D.prefill(e, { entries: [old] }, { ...ctx0, dx: [] }) && !Object.keys(e.f).length); }
/* «Что изменилось»: случайные строки. Каждая цифра в понятом есть у врача, «Отменить» возвращает всё, непонятое не теряется. */
{ const W = 'вчера сегодня сейчас была утром кожа живот дыхание слизистые стул моча родничок тонус перистальтика зрачки тоны бледная мраморная желтый мягкий вздут напряжен вялая ослаблено жесткое глухие не нет без прошла сняли отменили планируем эпизод заинтубировали экстубировали сипап ивл симв вчо фио2 40 пип 18 пеер 5 чсс 150 сат 94 т 37,2 ад 60/32 кормим по 10 мл хуже лучше стабильно тяжелый судороги хрипы влажные цианоз кровь рвота губы ночью умеренно после и а'.split(' ');
  const c = { ...ctx0, dx: ['rds', 'preterm'] }, sorted = f => JSON.stringify(Object.entries(f).filter(([, v]) => !(v && typeof v === 'object' && !Object.keys(v).length)).sort());
  for (let i = 0; i < 4000; i++) {
    const f = { resp: { mode: pick(D.MODES) } }; Object.assign(f, D.clinic(c, f, '2026-12-14T12:00', rnd() < 0.3), { carried: '2026-12-14T08:30' }); const was = sorted(f);
    const text = Array.from({ length: 1 + Math.floor(rnd() * 9) }, () => pick(W) + (rnd() < 0.3 ? ',' : '')).join(' '), r = D.quick(f, text, c), said = r.said.filter(x => !/белого пятна|Б\.р\./.test(x)).join(' ');
    for (const d of (said.replace(/SpO2|FiO₂/g, '').match(/\d+(?:,\d+)?/g) || [])) assert.ok(text.includes(d), text + ' → ' + said);
    for (const s of r.rest) assert.ok(text.includes(s), text);
    for (const [k, v] of Object.entries(f.exam)) for (const x of v) assert.ok(!v.some(y => y !== x && D.ONE_OF.some(g => g.includes(x) && g.includes(y))), text + ' → ' + k + ': ' + v);
    const t2 = D.composeDiary(Object.assign(D.makeEntry('2026-12-14', '12:00'), { f }), c, null); assert.ok(!/undefined|NaN|null|\[object/.test(t2), text); for (const s of r.rest) assert.ok(norm(t2).includes(norm(s)), text);
    D.unquick(f); assert.equal(sorted(f), was, text); n++;
  } }
/* Подсказки: на любых значениях не падают, ничего не меняют в записи, речь не теряет цифр. */
{ const V = ['', '0', '36,8', '190', '60/32', '60 / 32 (41)', '32/60', '145-150', 'нет', '1e9', '<b>', '-5', null, 7], cx = () => ({ ...ctx0, now: rnd() < 0.7, enteral: pick(V), milk: pick(['', 'Гр.молоко', 'NAN 1']), feedEvery: pick(['', 2, 3]), ivlDays: pick([0, 4]),
    feeds: rnd() < 0.5 ? [] : [9, 12, 15, 18, 21, 0, 3, 6].map(h => ({ h, vol: pick(['', '5', '10']), inc: pick(['', '2']) })), pn: rnd() < 0.3 ? {} : { total: pick(V), aa: pick(V), ent: pick(V), noIv: rnd() < 0.1 }, orders: rnd() < 0.5 ? [] : [{ name: pick(['Допамин', 'Ампициллин', null]) }] });
  const mk = () => { const e = D.makeEntry('2026-12-14', pick(D.SLOTS)); e.f = { sev: pick(D.SEV.concat('')), dyn: pick(D.DYN.concat('')), dn: pick(D.DN), reasons: [D.REASONS[0]], resp: { mode: pick(D.MODES), fio2: pick(V) }, hemo: [pick(D.HEMO)], pnMode: pick(['', 'full', 'partial', 'none']),
    feed: rnd() < 0.3 ? undefined : { npo: rnd() < 0.3, vol: pick(V), day: pick(V), every: pick(V) }, urine: { ml: pick(V), h: pick(V), q: [pick(D.URINE)] }, stool: { n: pick(V), q: [pick(D.STOOL)] }, vit: { t: pick(V), hr: pick(V), rr: pick(V), bp: pick(V), spo2: pick(V) } }; return e; };
  for (let i = 0; i < 4000; i++) {
    const e = mk(), c = cx(), st = { entries: [mk()] }, was = JSON.stringify(e); if (rnd() < 0.3) { e.manual = true; e.text = D.composeDiary(e, c, null); }
    const o = D.checks(e, c, st.entries[0]), m = D.norms(e.f, c, e.at); assert.ok(!/undefined|NaN|null|\[object/.test(JSON.stringify([o, m])), JSON.stringify([o, m])); if (!e.manual) assert.equal(JSON.stringify(e), was);
    if (!c.now) assert.ok(!o.some(x => /в карте/.test(x.t)));
    // «Взять из карты» убирает всё, что обещала убрать.
    if (o.some(x => x.fix)) { e.manual = false; D.takeCard(e, c); assert.ok(!D.checks(e, c, null).some(x => x.fix), JSON.stringify([e.f, c, D.checks(e, c, null)])); }
    const k = mk(); D.fromCard(k, st, c); assert.ok(!/undefined|NaN|null|\[object/.test(D.composeDiary(k, c, null)));
    const nums = Array.from({ length: 3 }, () => Math.floor(rnd() * 200)), sp = D.spoken('чсс ' + nums.join(' кожа ')); for (const q of nums) assert.ok(sp.includes(String(q)), sp); n++;
  } }
console.log(n + ' random fills passed');
