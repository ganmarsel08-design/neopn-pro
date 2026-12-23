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
console.log((failed ? 'FAILED ' + failed + ', ' : '') + n + ' tests passed');
if (failed) process.exit(1);
