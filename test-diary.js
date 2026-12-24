'use strict';
// Проверки НеоДневника внутри NeoPN: время смены, сутки жизни, текст без выдуманных данных, назначено ≠ выполнено,
// защита от смешивания детей. Только вымышленные данные.
const assert = require('node:assert');
const D = require('./diary.js');
let n = 0, failed = 0;
function t(name, fn) { try { fn(); n++; console.log('PASS ' + name); } catch (e) { failed++; console.log('FAIL ' + name + '\n  ' + e.message); } }

const ctx = { name: 'Тестовый А', card: 'Т-001', bed: '3', bd: '2026-12-18', bt: '02:27', ga: 31, gad: 3, bw: 1490, weight: 1460, weightPrev: 1475, weights: [{ day: '2026-12-19', w: 1475 }, { day: '2026-12-20', w: 1460 }], sex: 'м',
  adm: '2026-12-18T03:00', doctor: 'Тестов Т.Т.',
  orders: [{ name: 'Ампициллин', dose: '75 мг', route: 'в/в', times: 2 }, { name: 'Кофеина цитрат', dose: '7,5 мг', route: 'в/в', times: 1 }],
  pn: { mode: 'partial', total: 140, aa: 3, fat: 2, gir: 6.1, iv: 150 } };

t('смена: 07:59 относится к прошлому дню, 08:30 — к новому', () => {
  assert.strictEqual(D.shiftOf('2026-12-20T07:59'), '2026-12-19');
  assert.strictEqual(D.shiftOf('2026-12-20T08:29'), '2026-12-19');
  assert.strictEqual(D.shiftOf('2026-12-20T08:30'), '2026-12-20');
  assert.strictEqual(D.shiftOf('2026-12-20T23:59'), '2026-12-20');
});
t('слоты после полуночи лежат в следующей календарной дате', () => {
  assert.strictEqual(D.slotAt('2026-12-20', '00:00'), '2026-12-21T00:00');
  assert.strictEqual(D.slotAt('2026-12-20', '06:00'), '2026-12-21T06:00');
  assert.strictEqual(D.slotAt('2026-12-20', '21:00'), '2026-12-20T21:00');
  assert.strictEqual(D.slotEnd('2026-12-20', '06:00'), '2026-12-21T08:30');
  assert.strictEqual(D.slotRange('06:00'), '06:00-08:30');
});
t('текущий интервал в 02:10 — 00:00 прошлой смены', () => {
  assert.deepStrictEqual(D.currentSlot('2026-12-21T02:10'), { shift: '2026-12-20', slot: '00:00' });
  assert.deepStrictEqual(D.currentSlot('2026-12-20T08:31'), { shift: '2026-12-20', slot: '08:30' });
});
t('сутки жизни с 1, ПКВ', () => {
  assert.strictEqual(D.dayOfLife('2026-12-18', '2026-12-18T23:00'), 1);
  assert.strictEqual(D.dayOfLife('2026-12-18', '2026-12-20T00:10'), 3);
  assert.strictEqual(D.pca(31, 3, '2026-12-18', '2026-12-25').text, '32+3 нед');
});
t('пустой дневник: показатели «___», находки не выдумываются', () => {
  const e = D.makeEntry('2026-12-20', '12:00');
  const s = D.composeDiary(e, ctx, null);
  assert.match(s, /Т – ___ ЧД – ___ ЧСС – ___ АД – ___ мм\.рт\.ст\. Sat ___%/);
  for (const w of ['розовые', 'хрипов нет', 'стабильная', 'мягкий', 'получает', 'усваивает', 'реакции нет']) assert.ok(!s.includes(w), 'выдумано: ' + w);
  assert.match(s, /Дежурный врач ОИТН: Тестов Т\.Т\./);
});
t('заголовок дневника: дата, интервал, сутки жизни, ребёнок', () => {
  const e = D.makeEntry('2026-12-20', '00:00');
  assert.ok(D.composeDiary(e, ctx, null).startsWith('21.12.2026 г. 00:00-03:00 - 4 - Тестовый А'));
});
t('выбранные фразы собираются в связный текст в стиле дневников', () => {
  const e = D.makeEntry('2026-12-20', '08:30');
  e.f = { vit: { t: '36,8', rr: 54, hr: 150, bp: '60/32(42)', spo2: '92-95' }, sev: 'тяжелое', dyn: 'без динамики', reasons: ['респираторных нарушений с ДН {dn} степени'], dn: 'II', immature: true,
    env: 'kuvez', hum: 60, resp: { mode: 'cpap', fio2: 30, map: 6, flow: 8 }, pnMode: 'partial',
    feed: { milk: 'грудное молоко', vol: 3, inc: 0.5, route: 'ж/зонд', every: 3, tol: ['в заданном объеме', 'усваивает'] },
    exam: { skin: ['кожные покровы розовые', 'конечности теплые'], ausc: ['дыхание проводится по всем полям равномерно', 'хрипов нет'] },
    hemo: ['гемодинамика стабильная без инотропной поддержки'], neuro: ['ребенок в сознании', 'угнетен'], urine: { ml: 105, h: 24, q: ['свободный'] }, plan: ['контроль КОС, электролитов'], jointDone: true };
  const s = D.composeDiary(e, ctx, null);
  assert.match(s, /^Совместный осмотр\.\n20\.12\.2026 г\. 08:30-12:00 - 3 - Тестовый А/);
  assert.match(s, /Т – 36,8 ЧД – 54 ЧСС – 150 АД – 60\/32\(42\) мм\.рт\.ст\. Sat 92-95%\. Масса тела 1460 г \(за сутки −15 г\)\./);
  assert.match(s, /Состояние ребенка тяжелое, без динамики, за счет респираторных нарушений с ДН II степени на фоне незрелости органов и систем\./);
  assert.match(s, /Проводится респираторная поддержка – CPAP со следующими параметрами: FiO₂ 30%; MAP 6 см\.вод\.ст\.; Flow 8 л\/мин\./);
  assert.match(s, /Кожные покровы розовые, конечности теплые\. /);
  assert.match(s, /Аускультативно дыхание проводится по всем полям равномерно, хрипов нет\./);
  assert.match(s, /Диурез свободный, за 24 ч – 105 мл \(3 мл\/кг\/ч\)\./);
  assert.match(s, /Неврологический статус: Ребенок в сознании, угнетен\./);
  assert.match(s, /На частичном парентеральном питании: ФПЖ 140 мл\/кг\/сут/);
});
t('назначено по листу ≠ получает: «получает» только по отметке врача', () => {
  const e = D.makeEntry('2026-12-20', '08:30');
  let s = D.composeDiary(e, ctx, null);
  assert.match(s, /Назначено по листу назначений: Ампициллин 75 мг в\/в 2 р\/сут; Кофеина цитрат 7,5 мг в\/в 1 р\/сут\./);
  assert.ok(!/Назначения получает/.test(s));
  e.f.given = true; s = D.composeDiary(e, ctx, null);
  assert.match(s, /Назначения получает\./);
});
t('неполные параметры режима отмечаются «___»', () => {
  assert.match(D.respText({ mode: 'simv', fio2: 40, rate: 40 }), /FiO₂ 40%; ЧД 40 в мин; PIP ___ см\.вод\.ст\.; PEEP ___ см\.вод\.ст\.; MAP ___ см\.вод\.ст\./);
});
t('перенос осмотра из прошлой записи: без показателей, диуреза и анализов', () => {
  const prev = { at: '2026-12-20T12:00', f: { sev: 'тяжелое', vit: { hr: 150 }, urine: { ml: 40 }, labs: 'КОС норма', exam: { skin: ['кожные покровы розовые'] } } };
  const f = D.carryFrom(prev);
  assert.strictEqual(f.sev, 'тяжелое'); assert.deepStrictEqual(f.exam.skin, ['кожные покровы розовые']);
  assert.strictEqual(f.vit, undefined); assert.strictEqual(f.urine, undefined); assert.strictEqual(f.labs, undefined);
  f.exam.skin.push('x'); assert.strictEqual(prev.f.exam.skin.length, 1, 'копия, а не ссылка');
});
t('динамика: только записанное', () => {
  const a = D.dynamics({ f: { resp: { mode: 'cpap', fio2: 40 }, sev: 'тяжелое' } }, { resp: { mode: 'cpap', fio2: 30 }, sev: 'тяжелое' });
  assert.deepStrictEqual(a, ['FiO₂ снижен с 40% до 30%']);
});
t('изменения листа назначений по сравнению с прошлым днём', () => {
  const a = D.ordersDiff([{ name: 'Меропенем', dose: '30 мг' }, { name: 'Кофеина цитрат', dose: '10 мг' }], [{ name: 'Ампициллин', dose: '75 мг' }, { name: 'Кофеина цитрат', dose: '7,5 мг' }]);
  assert.deepStrictEqual(a, ['назначен Меропенем 30 мг', 'Кофеина цитрат: доза изменена с 7,5 мг на 10 мг', 'отменен Ампициллин']);
});
t('защита от смешивания: другой № карты на койке — прежние записи в архив', () => {
  const s = D.newStore('Т-001', 'А'); s.entries.push(D.makeEntry('2026-12-20', '12:00'));
  const r = D.adopt(s, 'Т-002', 'Б');
  assert.strictEqual(r.archived, s); assert.strictEqual(r.store.entries.length, 0); assert.strictEqual(r.store.card, 'Т-002');
  const r2 = D.adopt(s, 'Т-001', 'А'); assert.strictEqual(r2.archived, null); assert.strictEqual(r2.store, s);
  const r3 = D.adopt(D.newStore('', ''), 'Т-003', 'В'); assert.strictEqual(r3.store.card, 'Т-003');
});
t('подтверждение сохраняет версию, правка открывает новую', () => {
  const e = D.makeEntry('2026-12-20', '12:00'); e.text = 'v1'; D.confirm(e, 'Тестов');
  assert.strictEqual(e.status, 'confirmed'); assert.strictEqual(e.versions.length, 1);
  D.reopen(e); e.text = 'v2'; D.confirm(e); assert.deepStrictEqual(e.versions.map(v => v.text), ['v1', 'v2']);
});
t('протоколы: интубация, сурфактант LISA, инотроп, катетер — с обоснованием и «___» без данных', () => {
  const at = '2026-12-19T14:30';
  let s = D.composeProtocol({ kind: 'intubation', at, d: { whyQ: ['нарастание ДН'], ett: '3,0', depth: '7,5', mode: 'simv', fio2: 50, pip: 18, peep: 5, rate: 50, ti: 0.35, result: 'Sat 94%' } }, ctx);
  assert.match(s, /^Интубация трахеи\n\n19\.12\.2026 г\. 14:30 - 2 - Тестовый А/);
  assert.match(s, /Учитывая нарастание ДН, в возрасте 01 суток 12 часов 03 минут жизни ребенок интубирован ЭТТ №3,0 на глубине 7,5 см и переведен на инвазивную ИВЛ в режиме P\/SIMV/);
  assert.match(s, /Результат: Sat 94%\./);
  s = D.composeProtocol({ kind: 'lisa', at, d: { drug: 'Куросурф', dose: 200, vials: 2, fio2: 40, whyQ: ['РДС'] } }, Object.assign({}, ctx, { weights: [{ day: '2026-12-19', w: 1460 }] }));
  assert.match(s, /методом LISA/); assert.match(s, /из расчета 200 мг\/кг \(292 мг\), 2 фл\./);
  s = D.composeProtocol({ kind: 'inotrope', at, d: { drug: 'dobutamine', dose: 5, bp: '38/20(26)', whyQ: ['гипотензия'] } }, ctx);
  assert.match(s, /подключена инотропная терапия добутамина из расчета 5 мкг\/кг\/мин методом титрования/);
  s = D.composeProtocol({ kind: 'line', at, d: { kind: 'uvc', size: 'Fr 5', depth: 8, whyQ: ['необходимость инфузионной терапии'] } }, ctx);
  assert.match(s, /пупочного венозного катетера Fr 5 на глубину 8 см/); assert.match(s, /Осложнения: ___\./);
  s = D.composeProtocol({ kind: 'abx', at, d: {} }, ctx);
  assert.match(s, /\[укажите обоснование\]/);
});
t('все протоколы без данных: нет undefined, NaN и пустых подстановок', () => {
  for (const p of D.PROTOCOLS) {
    const s = D.composeProtocol({ kind: p.id, at: '2026-12-20T10:00', d: {} }, ctx);
    assert.ok(!/undefined|NaN|\{\w+\}|\.\./.test(s), p.id + ': ' + s);
  }
});
t('эпикризы из истории; положенные по суткам жизни', () => {
  const st = D.newStore('Т-001', 'А');
  const e = D.makeEntry('2026-12-19', '12:00'); e.f = { sev: 'тяжелое', resp: { mode: 'cpap' }, labs: 'СРБ 4 мг/л' }; e.status = 'confirmed'; st.entries.push(e);
  st.docs.push({ id: 'x', kind: 'surfactant', at: '2026-12-18T04:00', d: { drug: 'Куросурф' } });
  const s = D.composeEpicrisis('e3', st, Object.assign({ dx: ['rds', 'preterm'] }, ctx), '2026-12-20T10:00');
  assert.match(s, /^Этапный эпикриз \(3 сутки\)/);
  assert.match(s, /18\.12\.2026 04:00 – введение сурфактанта \(Куросурф\)\./);
  assert.match(s, /Респираторная терапия: CPAP с 19\.12\.2026 12:00\./);
  assert.match(s, /19\.12\.2026: СРБ 4 мг\/л/);
  assert.match(s, /Основной: Синдром дыхательного расстройства у новорожденного \(P22\.0\)/);
  assert.ok(!/undefined|NaN/.test(s));
  assert.deepStrictEqual(D.dueEpicrises(ctx, '2026-12-20'), ['e3']);
  assert.deepStrictEqual(D.dueEpicrises(ctx, '2026-12-31'), ['e14']);
  for (const k of D.EPI) assert.ok(!/undefined|NaN/.test(D.composeEpicrisis(k.id, D.newStore(), {}, '2026-12-20T10:00')), k.id);
});
t('первичный осмотр собирается из карты NeoPN без повторного ввода', () => {
  const e = D.makeEntry('2026-12-18', '', '2026-12-18T03:00'); e.kind = 'primary'; e.p = { apgar: '5/7', mother: 'ОАА' };
  const s = D.composePrimary(e, Object.assign({ dx: ['rds'] }, ctx));
  assert.match(s, /Ребенок Тестовый А \(мальчик\) родился 18\.12\.2026 г\. в 02:27 в сроке 31 неделя 3 дня\. Вес: 1490 г\. Оценка по шкале Апгар 5\/7 баллов\./);
  assert.match(s, /Предварительный диагноз:\nОсновной: Синдром дыхательного расстройства/);
  assert.ok(!/undefined|NaN/.test(s));
});
t('стул: число раз всегда со словом «стул» (найдено в браузерной проверке)', () => {
  const e = D.makeEntry('2026-12-20', '12:00');
  e.f.stool = { n: '1' }; assert.match(D.composeDiary(e, ctx, null), /Стул 1 раз\./);
  e.f.stool = { n: '2', q: ['стул переходный'] }; assert.match(D.composeDiary(e, ctx, null), /Стул переходный, 2 раза\./);
  e.f.stool = {}; assert.ok(!/[Сс]тул/.test(D.composeDiary(e, ctx, null)), 'без данных о стуле — ни слова о стуле');
});
t('исправление № карты при той же фамилии не уносит записи в архив', () => {
  const s = D.newStore('Т-001', 'Тестовый А'); s.entries.push(D.makeEntry('2026-12-20', '12:00'));
  const r = D.adopt(s, 'Т-0011', 'Тестовый А');
  assert.strictEqual(r.archived, null); assert.strictEqual(r.store.entries.length, 1); assert.strictEqual(r.store.card, 'Т-0011');
  assert.deepStrictEqual(r.store.idLog[0].card, ['Т-001', 'Т-0011']);
  const r2 = D.adopt(r.store, 'Т-999', 'Другой Б');
  assert.strictEqual(r2.archived, r.store); assert.strictEqual(r2.store.entries.length, 0);
});
t('доза в протоколе — по массе на момент записи, а не по сегодняшней', () => {
  const c = Object.assign({}, ctx, { bd: '2026-12-14', bw: 1240, weight: 1190, weights: [{ day: '2026-12-16', w: 1180 }] });
  const doc = (at, d) => ({ kind: 'surfactant', at, d: Object.assign({ drug: 'Куросурф', method: 'INSURE', dose: '200' }, d || {}) });
  assert.match(D.composeProtocol(doc('2026-12-14T05:10'), c), /вес 1240 гр\..*200 мг\/кг \(248 мг\)/s, 'сутки рождения — масса при рождении');
  assert.match(D.composeProtocol(doc('2026-12-16T10:00'), c), /вес 1180 гр\..*\(236 мг\)/s, 'масса того дня из истории');
  const s = D.composeProtocol(doc('2026-12-15T10:00'), c);
  assert.match(s, /вес ___ гр\./); assert.ok(!/\(\d+ мг\)/.test(s), 'массы за тот день нет — мг не считаются');
  assert.match(D.composeProtocol(doc('2026-12-15T10:00', { w: '1210' }), c), /вес 1210 гр\..*\(242 мг\)/s, 'масса, введённая врачом');
});
t('нет № карты для сравнения, а фамилия другая — спросить врача, не смешивать молча', () => {
  const mk = (card, name) => { const s = D.newStore(card, name); s.entries.push(D.makeEntry('2026-12-19', '12:00')); return s; };
  let r = D.adopt(mk('', 'Тестовый А'), 'Т-5', 'Другой Б');
  assert.ok(r.ask, 'у записей нет № карты'); assert.strictEqual(r.store.name, 'Тестовый А', 'до ответа ничего не меняется');
  r = D.adopt(mk('Т-1', 'Тестовый А'), '', 'Другой Б'); assert.ok(r.ask, 'в карте № стёрт');
  const o = D.adopt(r.store, '', 'Другой Б', 'other'); assert.strictEqual(o.archived, r.store); assert.strictEqual(o.store.entries.length, 0);
  const same = D.adopt(mk('', 'Тестовый А'), '', 'Тестовая А', 'same');
  assert.ok(!same.ask && !same.archived); assert.strictEqual(same.store.name, 'Тестовая А'); assert.deepStrictEqual(same.store.idLog[0].name, ['Тестовый А', 'Тестовая А']);
  assert.ok(!D.adopt(mk('', 'Тестовый  ё'), '', 'тестовый е').ask, 'регистр, пробелы и ё не считаются другой фамилией');
  assert.ok(!D.adopt(D.newStore('', 'Тестовый А'), 'Т-5', 'Другой Б').ask, 'пустой дневник — спрашивать не о чем');
});
t('масса: перенесённая пишется с датой взвешивания, без сегодняшней не подставляется масса при рождении', () => {
  const now = D.nowIso(), day = now.slice(0, 10), y = D.addDays(day, -1);
  const base = Object.assign({}, ctx, { bd: D.addDays(day, -9), weights: [{ day: y, w: 1500 }], weightPrev: 1500, weight: 1500 });
  const e = Object.assign(D.makeEntry(day, '', now), { f: { full: true } }), txt = (c) => D.composeDiary(e, c, null);
  assert.match(txt(Object.assign({}, base, { weightFrom: y })), new RegExp('Масса тела 1500 г \\(от ' + D.dateRu(y).replace(/\./g, '\\.') + '\\)\\.'));
  assert.ok(!/за сутки/.test(txt(Object.assign({}, base, { weightFrom: y }))));
  assert.match(txt(Object.assign({}, base, { weight: 1520 })), /Масса тела 1520 г \(за сутки \+20 г\)\./);
  assert.ok(!/Масса тела/.test(txt(Object.assign({}, base, { weight: '' }))), 'масса не введена — строки нет');
  const ep = D.composeEpicrisis('e10', D.newStore(), Object.assign({}, base, { weightFrom: y }), now);
  assert.ok(!/текущая 1500/.test(ep) && /последняя 1500 г \(от /.test(ep), ep);
});
t('фототерапия: только по отметке врача, переносится вместе с условиями', () => {
  const at = '2026-12-22T09:00', mk = f => Object.assign(D.makeEntry('2026-12-22', '', at), { f }), txt = f => D.composeDiary(mk(f), ctx, null);
  assert.match(txt({ env: 'kuvez', hum: '60', photo: true }), /в условиях кувеза с влажностью 60%\. Проводится фототерапия\./);
  assert.match(txt({ photo: true }), /Проводится фототерапия\./);
  for (const f of [{ env: 'kuvez' }, { env: 'kuvez', photo: false }, {}]) assert.ok(!/фототерап/i.test(txt(f)));
  assert.equal(D.carryFrom(mk({ photo: true })).photo, true); assert.ok(!('photo' in D.carryFrom(mk({ env: 'ors' }))));
  const e = D.makeEntry('2026-12-22', '', at); D.prefill(e, D.newStore(), Object.assign({}, ctx, { dx: ['jaundice'] }));
  assert.ok(e.f.photo == null && !/фототерап/i.test(D.composeDiary(e, ctx, null)), 'диагноз «желтуха» сам фототерапию не ставит');
});
/* «Что изменилось» одной строкой. base — запись, перенесённая из прошлой: CPAP, осмотр по диагнозу РДС. */
const QC = { ...ctx, dx: ['rds', 'preterm'], ga: 28, orders: [] };
const qbase = (mode = 'cpap') => { const f = { resp: { mode, fio2: '30' } }; return Object.assign(f, D.clinic(QC, f, '2026-12-22T12:00', false), { carried: '2026-12-22T08:30' }); };
const q = (text, mode, tune) => { const f = qbase(mode); if (tune) tune(f); const was = JSON.stringify(f), r = D.quick(f, text, QC), now = JSON.stringify({ ...f, quick: undefined }); return { f, r, same: was === now, said: r.said.join(' · '), rest: r.rest.join(' / ') }; };
const skin = x => x.f.exam.skin[0];
t('что изменилось: меняется только названное', () => {
  let x = q('кожа бледная, мраморная'); assert.deepEqual(x.f.exam.skin.slice(0, 2), ['кожные покровы бледные', 'с мраморным рисунком']); assert.equal(x.rest, '');
  const b = qbase(); for (const k of ['chest', 'ausc', 'heart', 'abd']) assert.deepEqual(x.f.exam[k], b.exam[k]); assert.deepEqual(x.f.resp, b.resp); assert.deepEqual(x.f.neuro, b.neuro);
  x = q('заинтубировали, симв, фио2 0,4, пип 18, пеер 5, чд 40'); assert.deepEqual(x.f.resp, { mode: 'simv', fio2: '40', pip: '18', peep: '5', rate: '40' }); assert.equal(x.f.dn, 'III'); assert.ok(x.f.exam.ausc.includes('аппаратное') && !x.f.vit);
  x = q('экстубировали на сипап, фио2 30', 'simv', f => { f.lines = { ett: '3', ettDepth: '8', via: ['ЦВК'] }; }); assert.deepEqual(x.f.resp, { mode: 'cpap', fio2: '30' }); assert.deepEqual(x.f.lines, { via: ['ЦВК'] }); assert.ok(!x.f.exam.ausc.includes('аппаратное')); assert.equal(x.f.dn, 'II');
  x = q('чсс 140, сат 94, ад 60/32, т 36,8, чд 45'); assert.deepEqual(x.f.vit, { hr: '140', spo2: '94', bp: '60/32', t: '36,8', rr: '45' });
  x = q('живот вздут, застойное по зонду, кормим по 10 мл каждые 3 часа'); assert.ok(x.f.exam.abd.includes('живот вздут') && !x.f.exam.abd.includes('не вздут')); assert.equal(x.f.feed.vol + '/' + x.f.feed.every, '10/3');
  x = q('СРБ 12, НСГ: ВЖК 1 ст'); assert.equal(x.f.labs + '|' + x.f.instr, 'СРБ 12|НСГ: ВЖК 1 ст');
  x = q('кожа бледная заинтубировали живот мягкий'); assert.ok(skin(x) === 'кожные покровы бледные' && x.f.resp.mode === 'ivl' && x.rest === '');
  for (const [s, v] of [['все так же', D.DYN[0]], ['все по-прежнему', D.DYN[0]], ['без изменений', D.DYN[0]], ['стало хуже', D.DYN[2]], ['ребенок стабилен', D.DYN[3]], ['лучше', D.DYN[1]]]) { x = q(s); assert.equal(x.f.dyn, v, s); assert.equal(x.rest, '', s); }
  assert.equal(q('кожа бледная, остальное без изменений').f.dyn, undefined);
  for (const s of ['все так же, заинтубировали', 'все так же заинтубировали кожа бледная', 'без изменений, судороги в 14:20']) assert.equal(q(s).f.dyn, undefined, s);
  assert.equal(q('все так же, чсс 140').f.dyn, D.DYN[0]); assert.equal(q('без динамики, кожа бледная').f.dyn, D.DYN[0]);
});
t('что изменилось: живая речь — порядок слов, «с … на …», диапазоны', () => {
  for (const [s, m] of [['перевели с сипапа на ивл', 'ivl'], ['с сипапа перевели на канюли', 'o2'], ['сняли с сипапа на канюли', 'o2'], ['перевели с ивл симв на вчо', 'hfo'], ['самоэкстубировался, реинтубирован, симв', 'simv']]) { const x = q(s); assert.equal(x.f.resp.mode, m, s); assert.ok(!/CPAP|не указана/.test(x.said), s + ' → ' + x.said); }
  for (const s of ['увеличили фио2 с 30 до 50', 'фио2 увеличили до 50', 'фио 2 50%', 'fio2 0,5']) assert.equal(q(s).f.resp.fio2, '50', s);
  for (const s of ['сатурация 94-96', 'температура 36 и 8', 'диурез 2,5 мл/кг/ч', 'чсс 140-150', 'мраморность уменьшилась', 'мраморность кожи уменьшилась']) { const x = q(s); assert.ok(x.same, s + ' → ' + x.said); assert.equal(x.rest, s); }
  let x = q('чсс 145 в минуту сатурация 95 процентов давление 55 на 30'); assert.deepEqual(x.f.vit, { hr: '145', spo2: '95', bp: '55/30' }); assert.equal(x.rest, '');
  assert.equal(q('лампы убрали', 'cpap', f => { f.photo = true; }).f.photo, false); assert.ok(q('ивл продолжается', 'simv').same); assert.equal(q('кормление увеличили до 15 мл').f.feed.vol, '15');
});
t('что изменилось: режим и цифры, которых врач не назвал, не угадываются', () => {
  const x = q('заинтубировали'), e = Object.assign(D.makeEntry('2026-12-22', '12:00'), { f: x.f }), s = D.composeDiary(e, QC, { f: qbase(), at: '2026-12-22T08:30' });
  assert.deepEqual(x.f.resp, { mode: 'ivl' }); assert.match(s, /Проводится инвазивная ИВЛ в режиме ___ со следующими параметрами: ___\./); assert.match(s, /CPAP → ИВЛ\./);
  const y = q('экстубировали', 'simv'); assert.deepEqual(y.f.resp, { mode: 'ext' }); assert.match(D.composeDiary(Object.assign(D.makeEntry('2026-12-22', '12:00'), { f: y.f }), QC, null), /Респираторная поддержка: ___\./);
  assert.ok(!D.MODES.includes('ivl') && !D.MODES.includes('ext'));
  for (const s2 of ['сат 940', 'т 368', 'фио2 5', 'чсс 5']) { const z = q(s2); assert.ok(z.same || !z.f.vit && z.f.resp.fio2 === '30', s2); assert.equal(z.rest, s2); }
});
t('что изменилось: отрицание, план, эпизод и чужое слово осмотр не меняют', () => {
  for (const s of ['кожа не бледная', 'планируем экстубацию', 'готовим к экстубации', 'возможно заинтубируем', 'экстубация под вопросом', 'попытка экстубации не удалась', 'эпизоды апноэ с брадикардией до 80', 'сат падает до 70', 'желтый стул', 'моча красная', 'губы бледные', 'нарастает кислородозависимость',
    'мекониальная аспирация', 'поставили периферическую канюлю', 'кровь из зонда', 'рвота желчью', 'лежит на животе', 'кал зеленый', 'переливали кровь', 'риск судорог', 'перед интубацией премедикация', 'вчера был цианоз', 'дыхание самостоятельное', 'физраствор по 10 мл', 'пип 18']) {
    const x = q(s); assert.ok(x.same, s + ' → ' + x.said); assert.equal(x.rest, s); }
  assert.ok(q('кормим по 10 мл, физраствор по 20 мл').f.feed.vol === '10'); assert.equal(q('дыхание жесткое, проводится терапия').f.exam.ausc.includes('дыхание проводится по всем полям равномерно'), true);
  // «судороги» — свои слова врача, а «судорог нет» из осмотра уходит
  const z = q('судороги в 14:20', 'cpap', f => { f.neuro.push('судорог нет'); }); assert.ok(!z.f.neuro.includes('судорог нет')); assert.equal(z.rest, 'судороги в 14:20');
  // «прошло», «нет», «сняли» снимает находку, которая была
  const sick = f => { f.exam.skin = ['кожные покровы бледные', 'с мраморным рисунком']; f.exam.heart.push('брадикардия'); f.neuro.push('тремор подбородка и конечностей'); };
  for (const [s, k, v] of [['бледность прошла', 'skin', 'кожные покровы бледные'], ['мраморности нет', 'skin', 'с мраморным рисунком'], ['брадикардии нет', 'heart', 'брадикардия']]) { const x = q(s, 'cpap', sick); assert.ok(!x.f.exam[k].includes(v), s); assert.equal(x.rest, '', s); }
  assert.ok(!q('нет тремора', 'cpap', sick).f.neuro.includes('тремор подбородка и конечностей')); assert.equal(q('сипап сняли').f.resp.mode, 'ext');
});
t('что изменилось: слова врача попадают в текст, «Отменить» возвращает прежнее', () => {
  const x = q('стало хуже, кожа мраморная, заинтубировали в 14:20, подключили добутамин 5 мкг/кг/мин'), s = D.composeDiary(Object.assign(D.makeEntry('2026-12-22', '15:00'), { f: x.f }), QC, null);
  assert.match(s, /с отрицательной динамикой/); assert.match(s, /гемодинамических нарушений/); assert.ok(!/гемодинамика стабильная/i.test(s)); assert.match(s, /Заинтубировали в 14:20\. Подключили добутамин 5 мкг\/кг\/мин\./);
  const f = qbase('simv'); f.lines = { ett: '3', ettDepth: '8' }; const was = JSON.stringify(Object.entries(f).sort()); D.quick(f, 'экстубировали на сипап фио2 30, кожа бледная, чсс 150', QC); f.sev = 'крайне тяжелое'; D.unquick(f);
  assert.equal(f.sev, 'крайне тяжелое'); f.sev = 'тяжелое'; delete f.vit; assert.equal(JSON.stringify(Object.entries(f).sort()), was);
  const e = Object.assign(D.makeEntry('2026-12-22', '12:00'), { f: q('кожа бледная, рвота в 13:00').f }), n2 = D.makeEntry('2026-12-22', '15:00'); D.prefill(n2, { entries: [e] }, QC);
  assert.equal(n2.f.exam.skin[0], 'кожные покровы бледные'); assert.ok(!n2.f.quick && !/рвота/i.test(D.composeDiary(n2, QC, e)), 'следующая запись продолжает находки, но не события');
});

/* ---------- помощники: цифры из карты, вне нормы, противоречия, этапный эпикриз, голос ---------- */
const FEEDS = (v, inc = '') => [9, 12, 15, 18, 21, 0, 3, 6].map(h => ({ h, vol: v, inc }));
const now = (o = {}) => Object.assign({}, ctx, { now: true, enteral: '80', milk: 'PRE NAN', feedEvery: 3, feeds: FEEDS('10'), ivlDays: 0, orders: [], pn: { total: 140, aa: 3, fat: 2, gir: 6, iv: 100, ent: 80 } }, o);
const entry = (slot, f = {}, shift = '2026-12-20') => Object.assign(D.makeEntry(shift, slot), { f });
const said = (e, c, prev) => D.checks(e, c, prev || null).map(x => x.t).join('; ');
t('питание берётся из карты; прошлая смена и пустая карта ничего не дают', () => {
  const st = D.newStore(); let e = entry('12:00');
  assert.ok(D.fromCard(e, st, now())); assert.strictEqual(e.f.pnMode, 'partial');
  assert.match(D.composeDiary(e, now(), null), /Получает энтеральное кормление по 10 мл смеси PRE NAN через ___ каждые 3 часа \(80 мл\/сут\)\./);
  e = entry('12:00'); assert.ok(!D.fromCard(e, st, now({ now: false }))); assert.deepStrictEqual(e.f, {});
  e = entry('12:00'); D.fromCard(e, st, now({ enteral: '', feeds: [], pn: {} })); assert.ok(!e.f.feed && !e.f.pnMode);
  e = entry('12:00'); D.fromCard(e, st, now({ enteral: '', feeds: [], pn: { total: 140, aa: 3, ent: 0 } })); assert.ok(!e.f.feed && e.f.pnMode === 'full');
});
t('объём — на час записи: ещё не начатое и отменённое кормление не пишется', () => {
  const st = D.newStore(), late = FEEDS('10').map(x => x.h === 9 || x.h === 12 ? { h: x.h, vol: '' } : x.h === 21 ? { h: 21, vol: '12', inc: '2' } : x);
  let e = entry('12:00'); assert.ok(!D.fromCard(e, st, now({ feeds: late }))); assert.ok(!e.f.feed);
  e = entry('21:00'); D.fromCard(e, st, now({ feeds: late })); assert.match(D.composeDiary(e, now(), null), /по 12\+2 мл/);
  e = entry('08:30'); D.fromCard(e, st, now()); assert.strictEqual(e.f.feed.vol, '10');
  const two = Array.from({ length: 12 }, (_, i) => ({ h: (9 + i * 2) % 24, vol: String(i + 1) }));
  for (const [slot, v] of [['08:30', '1'], ['12:00', '2'], ['15:00', '4'], ['00:00', '8'], ['06:00', '11']]) { e = entry(slot); D.fromCard(e, st, now({ feeds: two, feedEvery: 2 })); assert.strictEqual(e.f.feed.vol, v, slot); }
});
t('написанное врачом картой не переписывается, нетронутое обновляется', () => {
  const st = D.newStore(), a = entry('12:00'); D.fromCard(a, st, now()); a.f.feed.route = 'ж/зонд'; st.entries.push(a);
  let b = entry('15:00', D.carryFrom(a)); D.fromCard(b, st, now({ enteral: '96', feeds: FEEDS('12') })); assert.strictEqual(b.f.feed.vol, '12'); assert.strictEqual(b.f.feed.route, 'ж/зонд');
  a.f.feed.vol = '7'; b = entry('15:00', D.carryFrom(a)); D.fromCard(b, st, now({ enteral: '96', feeds: FEEDS('12') })); assert.strictEqual(b.f.feed.vol, '7');
  assert.match(said(b, now({ enteral: '96' })), /в карте кормление 96 мл\/сут, а в дневнике — 80/);
  D.takeCard(b, now({ enteral: '96', feeds: FEEDS('12') })); assert.strictEqual(b.f.feed.vol, '12'); assert.strictEqual(said(b, now({ enteral: '96', feeds: FEEDS('12') })), '');
  const n = entry('15:00', { feed: { npo: true, tol: ['по ж/зонду застойное отделяемое'] } }); D.fromCard(n, D.newStore(), now()); assert.ok(n.f.feed.npo && !n.f.feed.vol);
  assert.match(said(n, now()), /в карте кормление 80 мл\/сут, а в дневнике — не кормится/);
});
t('противоречия: находятся настоящие и молчат, когда всё сходится', () => {
  const ok = { sev: 'тяжелое', dyn: 'без динамики', resp: { mode: 'simv' }, reasons: ['респираторных нарушений с ДН {dn} степени'], dn: 'III', hemo: [D.HEMO[0]], pnMode: 'partial', feed: { vol: '10', day: '80', every: '3' } };
  assert.strictEqual(said(entry('12:00', ok), now({ ivlDays: 3 }), entry('08:30', ok)), '');
  const f = (o) => entry('12:00', Object.assign({}, ok, o));
  assert.match(said(f({ resp: { mode: 'cpap' } }), now({ ivlDays: 3 })), /в карте отмечена ИВЛ, а в дневнике — CPAP/);
  assert.match(said(f({ resp: { mode: 'none' } }), now()), /ДН III степени, а дыхательной поддержки нет/);
  assert.match(said(f({}), now({ orders: [{ name: 'Допамин', dose: '5 мкг' }] })), /в листе назначений допамин, а в дневнике — без инотропной поддержки/);
  assert.match(said(f({ hemo: [D.HEMO[1]] }), now({ orders: [{ name: 'Ампициллин' }] })), /инотропов нет/);
  assert.match(said(f({ pnMode: 'none' }), now()), /парентеральное питание: в карте — частичное, в дневнике — не проводится/);
  assert.match(said(f({ sev: 'крайне тяжелое' }), now(), f({})), /состояние тяжелее прошлой записи, а отмечено «без динамики»/);
  assert.match(said(f({ dyn: D.DYN[1] }), now(), f({ resp: { mode: 'cpap' } })), /перевели на ИВЛ, а динамика положительная/);
  assert.match(said(f({ stool: { q: [D.STOOL[0]], n: '2' } }), now()), /стула не было, а указан стул 2 раза/);
  assert.match(said(f({ urine: { q: ['свободный'], ml: '6', h: '12' } }), now()), /диурез свободный, а по объёму 0,3 мл\/кг\/ч/);
  // Прошлая смена с сегодняшней картой не сверяется; без расчёта ПП — тоже.
  assert.strictEqual(said(f({ resp: { mode: 'cpap' }, pnMode: 'none' }), now({ now: false, ivlDays: 3 })), '');
});
t('правленный вручную текст сверяется по тексту, а не по кнопкам', () => {
  const e = entry('12:00', { resp: { mode: 'cpap' }, hemo: [D.HEMO[0]] }); e.manual = true; e.text = 'Ребенок дышит самостоятельно.';
  const c = now({ ivlDays: 3, orders: [{ name: 'Добутамин' }] });
  assert.strictEqual(said(e, c), 'в карте отмечена ИВЛ, а в тексте — дышит самостоятельно');
  e.text = 'Продолжается ИВЛ.'; assert.strictEqual(said(e, c), '');
  e.manual = false; assert.match(said(e, c), /CPAP.*добутамин/);
});
t('вне нормы: границы, опечатки, пустые поля и поддержка', () => {
  const at = '2026-12-20T12:00', n = (vit, o = {}, c = {}) => D.norms(Object.assign({ vit }, o), Object.assign({}, ctx, c), at);
  assert.deepStrictEqual(n({ t: '36,5', rr: '30', hr: '180', bp: '60/32', spo2: '90' }), {});
  assert.deepStrictEqual(n({}), {}); assert.deepStrictEqual(n({ hr: 'не определяется', bp: 'не определяется' }), {});
  assert.deepStrictEqual(n({ t: '36,4', hr: '181', rr: '61', spo2: '89' }), { 'vit.t': '36,5–37,5', 'vit.hr': '100–180', 'vit.rr': '30–60', 'vit.spo2': '≥ 90' });
  assert.deepStrictEqual(n({ hr: '1450', t: '63', spo2: '101', bp: '32/60' }), { 'vit.hr': 'опечатка?', 'vit.t': 'опечатка?', 'vit.spo2': 'опечатка?', 'vit.bp': 'опечатка?' });
  assert.deepStrictEqual(n({ hr: '145–150', rr: '45-70' }), { 'vit.rr': '30–60' });
  assert.deepStrictEqual(n({ rr: '70' }, { resp: { mode: 'simv' } }), {});
  assert.deepStrictEqual(n({ spo2: '98' }, { resp: { mode: 'cpap', fio2: '21' } }), {}); assert.deepStrictEqual(n({ spo2: '98' }, { resp: { mode: 'cpap', fio2: '30' } }), { 'vit.spo2': '90–95' });
  assert.deepStrictEqual(n({ spo2: '98' }, { resp: { mode: 'cpap', fio2: '30' } }, { ga: 39 }), {});
  assert.deepStrictEqual(n({ bp: '40/20' }), { 'vit.bp': 'ср. ≥ 31' }); assert.deepStrictEqual(n({ bp: '40/20 (33)' }), {}); assert.deepStrictEqual(n({ bp: '40/20' }, {}, { ga: '' }), {});
  assert.deepStrictEqual(n({}, { urine: { ml: '10', h: '12' } }), { 'urine.ml': '≥ 1 мл/кг/ч' }); assert.deepStrictEqual(n({}, { urine: { ml: '10' } }), {});
  assert.deepStrictEqual(D.norms({ urine: { ml: '10', h: '12' } }, ctx, '2026-12-18T12:00'), {}, 'первые сутки не оцениваются');
});
t('подсказки не попадают в текст дневника', () => {
  const e = entry('12:00', { vit: { hr: '190' }, resp: { mode: 'cpap' } }), c = now({ ivlDays: 3 }); assert.ok(said(e, c));
  assert.ok(!/опечатка|100–180|отмечена ИВЛ|Проверьте/.test(D.composeDiary(e, c, null)));
});
t('этапный эпикриз на любые сутки: период после прошлого, течение из дневников', () => {
  const st = D.newStore('Т-001', 'А'), add = (shift, slot, f) => { const e = entry(slot, f, shift); st.entries.push(e); return e; };
  add('2026-12-19', '12:00', { sev: 'крайне тяжелое', feed: { npo: true }, photo: true, labs: 'СРБ 40' });
  const q = add('2026-12-21', '12:00', { sev: 'крайне тяжелое', feed: { npo: true }, photo: true }); D.quick(q.f, 'был эпизод апноэ', ctx);
  add('2026-12-22', '12:00', { sev: 'тяжелое', feed: { vol: '2', day: '16', every: '3', route: 'ж/зонд' }, photo: false, changes: ['отменён гентамицин'], labs: 'СРБ 12' });
  add('2026-12-22', '15:00', { sev: 'тяжелое', feed: { vol: '2', day: '16', every: '3', route: 'ж/зонд' } });
  const all = D.composeEpicrisis('stage', st, ctx, '2026-12-23T10:00');
  assert.match(all, /^Этапный эпикриз \(6 сутки\)/);
  assert.match(all, /Течение заболевания \(по записям\):\n19\.12\.2026 – состояние крайне тяжелое; энтерально не кормится; проводится фототерапия\.\n21\.12\.2026 – был эпизод апноэ\.\n22\.12\.2026 – состояние тяжелое; начато энтеральное кормление; фототерапия прекращена; отменён гентамицин\./);
  assert.match(all, /Состояние на момент эпикриза: тяжелое.*Получает энтеральное кормление по 2 мл через ж\/зонд/);
  st.epi = [{ id: 'p', kind: 'e3', at: '2026-12-20T10:00' }];
  const part = D.composeEpicrisis('stage', st, ctx, '2026-12-23T10:00');
  assert.match(part, /Течение после эпикриза от 20\.12\.2026 \(по записям\):\n21\.12\.2026 – состояние крайне тяжелое; был эпизод апноэ\.\n22/); assert.ok(!/СРБ 40/.test(part) && /СРБ 12/.test(part));
  assert.match(D.composeEpicrisis('discharge', st, ctx, '2026-12-23T10:00'), /Течение заболевания \(по записям\):\n19/);
  assert.match(D.composeEpicrisis('stage', D.newStore(), ctx, '2026-12-23T10:00'), /Течение заболевания \(по записям\):\n___/);
});
t('речь: числа и названия записываются как в дневнике', () => {
  for (const [a, b] of [['фио два сорок', 'FiO2 40'], ['сатурация девяносто два чсс сто пятьдесят', 'сатурация 92 ЧСС 150'], ['температура тридцать шесть и восемь', 'температура 36,8'], ['давление шестьдесят на тридцать два', 'давление 60 на 32'],
    ['перевели на си пап', 'перевели на CPAP'], ['кормим по двенадцать миллилитров', 'кормим по 12 мл'], ['кожа бледная запятая живот вздут точка', 'кожа бледная, живот вздут,'], ['всё так же', 'всё так же'], ['', '']]) assert.strictEqual(D.spoken(a), b);
  const f = { resp: { mode: 'cpap' } }; D.quick(f, D.spoken('фио два тридцать пять температура тридцать шесть и девять давление шестьдесят на тридцать два'), ctx);
  assert.strictEqual(f.resp.fio2, '35'); assert.strictEqual(f.vit.t, '36,9'); assert.strictEqual(f.vit.bp, '60/32');
});
/* «Вчера» и «сегодня» в одной фразе, как говорят вслух, — без запятых. */
t('вчерашнее остаётся словами врача, сегодняшнее меняет осмотр', () => {
  for (const s of ['вчера заинтубировали', 'заинтубировали вчера', 'заинтубировали вчера вечером', 'заинтубировали вчера в 14:20', 'вчера вечером экстубировали на сипап', 'накануне заинтубировали', 'позавчера кожа мраморная', 'вчера сатурация 85', 'сатурация была 80 вчера', 'вчера стул с кровью', 'утром сатурация 80', 'ночью температура 38', 'судороги как вчера', 'лучше чем вчера дышит', 'кожа лучше чем вчера'])
    { const x = q(s); assert.ok(x.same, s + ' → ' + x.said); assert.equal(x.rest, s); }
  for (const [s, k, v, rest] of [['вчера сатурация 85 сегодня 94', 'spo2', '94', 'вчера сатурация 85'], ['вчера температура 38, сейчас 36,8', 't', '36,8', 'вчера температура 38'], ['ночью сатурация падала до 75 сейчас 92', 'spo2', '92', 'ночью сатурация падала до 75'], ['вчера ад 40 на 20 а сегодня 55 на 30', 'bp', '55/30', 'вчера ад 40 на 20']])
    { const x = q(s); assert.deepEqual(x.f.vit, { [k]: v }, s); assert.equal(x.rest, rest); }
  const pale = f => { f.exam.skin = ['кожные покровы бледные']; };
  for (const s of ['вчера кожа была бледная, сегодня розовая', 'вчера кожа была бледная а сегодня розовая', 'кожа вчера была бледная сегодня розовая']) { const x = q(s, 'cpap', pale); assert.equal(skin(x), 'кожные покровы розовые', s); assert.ok(!x.f.exam.skin.includes('кожные покровы бледные')); assert.match(x.rest, /^(вчера кожа|кожа вчера) была бледная$/); }
  let x = q('вчера был на ивл сегодня на сипапе', 'simv'); assert.equal(x.f.resp.mode, 'cpap'); assert.equal(x.rest, 'вчера был на ивл');
  x = q('вчера кормили по 5 мл сегодня по 7 мл'); assert.equal(x.f.feed.vol, '7'); assert.equal(x.rest, 'вчера кормили по 5 мл');
  x = q('вчера фио2 было 50 сейчас 35'); assert.equal(x.f.resp.fio2, '35');
  assert.equal(q('со вчерашнего дня на симв').f.resp.mode, 'simv'); assert.equal(q('ночью заинтубировали').f.resp.mode, 'ivl');
  // Непонятое про сегодня не теряется.
  assert.equal(q('вчера кожа бледная сегодня так же').rest, 'вчера кожа бледная / сегодня так же'); assert.equal(q('вчера срб 40 сегодня 12').rest, 'вчера срб 40 / сегодня 12');
  x = q('вчера кожа бледная сегодня хуже'); assert.equal(x.f.dyn, undefined); assert.equal(x.rest, 'вчера кожа бледная / сегодня хуже');
});
t('сравнение со вчерашним днём — это динамика', () => {
  for (const [s, v] of [['всё как вчера', D.DYN[0]], ['всё так же, как вчера', D.DYN[0]], ['без изменений со вчерашнего дня', D.DYN[0]], ['лучше, чем вчера', D.DYN[1]], ['стало хуже чем вчера', D.DYN[2]], ['хуже по сравнению со вчерашним днём', D.DYN[2]], ['лучше чем вчера кожа розовая', D.DYN[1]]]) { const x = q(s); assert.equal(x.f.dyn, v, s); assert.equal(x.rest, '', s); }
});
console.log((failed ? 'FAILED ' + failed + ', ' : '') + n + ' tests passed');
if (failed) process.exit(1);
