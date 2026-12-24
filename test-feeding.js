'use strict';
// Кормление каждые 3 или каждые 2 часа по выбору врача (решение врача 24.12.2026).
const assert = require('node:assert/strict');
const { calculate } = require('./core'), { printCells } = require('./print-fill'), { ordFeedCells } = require('./orders'), { RULES } = require('./rules');
const { nextWardBundle } = require('./network/rollover.cjs');
let n = 0; const test = (name, f) => { f(); n++; console.log('PASS ' + name); };
const child = (x = {}) => ({ date: '2026-12-24', name: 'Тестовая', card: 'К-2', bd: '2026-12-10', ga: 30, weightG: 1530, birthWeightG: 1600, dol: 15, total: 150, enteralMl: 72, milk: 'Гр.молоко', access: 'central', ...x });
const sheet = (x) => { const o = child(x), r = calculate(o); assert.ok(!r.errors, JSON.stringify(r.errors)); return { r, c: printCells(o, r).cells }; };
const num = (s) => Number(String(s).replace(',', '.'));
const GROUPS = [['AG', 'AI', 'AK'], ['AM', 'AO', 'AQ'], ['AS', 'AU', 'AW']];
const read = (c, k) => GROUPS.flatMap((g) => [18, 19, 20, 21].map((r) => c[g[k] + r]));
const TWO = ['9:00', '11:00', '13:00', '15:00', '17:00', '19:00', '21:00', '23:00', '1:00', '3:00', '5:00', '7:00'];
const THREE = ['9:00', '12:00', '15:00', '18:00', '21:00', '0:00', '3:00', '6:00'];

test('каждые 2 часа: 12 кормлений с 09:00 до 07:00, третья группа клеток правее', () => {
  const { r, c } = sheet({ feedEveryH: 2 });
  assert.deepEqual(read(c, 0), TWO); assert.deepEqual(read(c, 1), Array(12).fill('6')); assert.deepEqual(read(c, 2), Array(12).fill('мл'));
  assert.equal(c.BC18, '2 часа'); assert.equal(c.AL17, '9:00'); assert.equal(c.BD20, '72'); assert.equal(r.feedSlots.length, 12); assert.deepEqual(r.blocks, []);
});
test('без выбора, пусто и 3 — прежний лист, третья группа пустая', () => {
  const base = sheet({}).c;
  for (const v of ['', 3, '3']) assert.deepEqual(sheet({ feedEveryH: v }).c, base);
  assert.deepEqual(read(base, 0), [...THREE, ...Array(4).fill(undefined)]); assert.equal(base.BC18, '3 часа');
});
test('выбор меняет только кормления: растворы, скорость и жидкость прежние', () => {
  const a = sheet({}), b = sheet({ feedEveryH: 2 });
  assert.deepEqual(b.r.ml, a.r.ml); assert.equal(b.r.rateMain, a.r.rateMain); assert.equal(b.r.entMl, a.r.entMl); assert.equal(b.r.ivMl, a.r.ivMl);
  const feed = new Set([...GROUPS.flat().flatMap((q) => [18, 19, 20, 21].map((i) => q + i)), 'BC18']);
  for (const k of new Set([...Object.keys(a.c), ...Object.keys(b.c)])) if (!feed.has(k)) assert.equal(b.c[k], a.c[k], k);
});
test('другой интервал не принимается', () => {
  for (const v of [0, 1, 4, 2.5, 'два', NaN]) assert.ok(calculate(child({ feedEveryH: v })).errors?.some((e) => /каждые 3 или 2 часа/.test(e)), String(v));
});
test('поровну: сумма двенадцати напечатанных кормлений точно равна суточному объёму', () => {
  for (let ml = 1; ml <= 260; ml += 0.7) {
    const v = Math.round(ml * 10) / 10, { c } = sheet({ feedEveryH: 2, enteralMl: v, total: 300 });
    assert.ok(Math.abs(read(c, 1).reduce((a, x) => a + num(x), 0) - num(c.BD20)) < 1e-9, v + ' мл');
    assert.ok(Math.abs(num(c.BD20) - v) < 1e-9);
  }
});
test('ребёнок не кормится: печатаются часы выбранной сетки без объёмов', () => {
  const { c } = sheet({ feedEveryH: 2, enteralMl: '' });
  assert.deepEqual(read(c, 0), TWO); assert.deepEqual(read(c, 1), Array(12).fill(undefined)); assert.deepEqual(read(c, 2), Array(12).fill('мл')); assert.equal(c.BD20, undefined);
});
test('свежий ребёнок: первое кормление — ближайший час сетки после поступления', () => {
  for (const [at, first, k] of [['14:20', '15:00', 9], ['15:00', '15:00', 9], ['15:01', '17:00', 8], ['20:10', '21:00', 6], ['00:30', '1:00', 4], ['06:59', '7:00', 1]]) {
    const { r, c } = sheet({ feedEveryH: 2, admitTime: at, enteralMl: 12 });
    assert.equal(c.AL17, first, at); assert.equal(r.feedSlots.filter((q) => q.ml > 0).length, k, at);
    assert.ok(Math.abs(read(c, 1).reduce((a, x) => a + num(x), 0) - 12) < 1e-9, at);
  }
  assert.match(calculate(child({ feedEveryH: 2, admitTime: '07:01', enteralMl: 5 })).errors[0], /не попадает в сетку/);
  assert.match(calculate(child({ admitTime: '06:30', enteralMl: 5 })).errors[0], /не попадает в сетку/);
  assert.ok(!calculate(child({ feedEveryH: 2, admitTime: '06:30', enteralMl: 5 })).errors);
});
test('начало кормления сверяется с выбранной сеткой', () => {
  const bad = (x) => calculate(child(x)).blocks.find((b) => /не совпадает с сеткой/.test(b));
  assert.match(bad({ feedEveryH: 2, feedStart: 12 }), /каждые 2 ч/); assert.match(bad({ feedStart: 11 }), /каждые 3 ч/);
  assert.equal(bad({ feedEveryH: 2, feedStart: 11 }), undefined); assert.equal(sheet({ feedEveryH: 2, feedStart: 11 }).c.AI18, '0');
});
test('введённые врачом объёмы: 12 ячеек в три группы, чужая длина не печатается', () => {
  const v = [5, 5, 5, 5, 6, 6, 6, 6, 7, 7, 7, 7.5];
  assert.deepEqual(ordFeedCells(v, 72.5), { AI18: '5', AI19: '5', AI20: '5', AI21: '5', AO18: '6', AO19: '6', AO20: '6', AO21: '6', AU18: '7', AU19: '7', AU20: '7', AU21: '7,5' });
  for (const k of [6, 9, 11, 13, 24]) assert.equal(ordFeedCells(Array(k).fill(5), 5 * k), null);
  assert.equal(ordFeedCells(v, 80), null);
});
test('следующий день: выбор «каждые 2 часа» остаётся; после неполных суток объёмы очищаются', () => {
  const card = (x) => ({ v: 4, day: '2026-12-23', calendarDate: true, feedEvery: 2, feedInputs: Array(12).fill('6'), f: { name: 'Т', card: 'К-2', bd: '2026-12-10', dol: '14', enteral: '72', weight: '1530' }, ...x });
  const next = (x) => JSON.parse(nextWardBundle([JSON.stringify(card(x)), null, null], '2026-12-24', 1)[0]);
  assert.equal(next({}).feedEvery, 2); assert.equal(next({}).feedInputs.length, 12);
  const s = next({ admitTime: '15:30' }); assert.equal(s.feedEvery, 2); assert.deepEqual(s.feedInputs, []); assert.equal(s.f.enteral, '');
});
test('в правилах: каждые 3 часа — по умолчанию, выбор только 3 или 2', () => { assert.equal(RULES.scheme.feedEveryH, 3); assert.deepEqual(RULES.scheme.feedEveryChoices, [3, 2]); });
test('резкая прибавка за сутки: больше 30 мл/кг — предупреждение, не блокировка', () => {
  const { pnFeedStep, pnWarnings } = require('./pn-checks');
  assert.equal(pnFeedStep(130, 30, 1.1), 'Проверьте кормление: вчера 30 мл, сегодня 130 мл, прибавка 91 мл/кг.');
  assert.equal(pnFeedStep(60, 30, 1), ''); assert.match(pnFeedStep(60.5, 30, 1), /прибавка/); assert.equal(pnFeedStep(30, 130, 1.1), '');
  for (const v of [null, undefined, 0, NaN]) assert.equal(pnFeedStep(130, v, 1.1), '');
  const o = child({ enteralMl: 130 }), r = calculate(o), before = JSON.stringify(r), w = (prevFeedMl) => pnWarnings(o, r, { prevFeedMl }).filter((x) => x.key === 'feed').length;
  assert.equal(w(30), 1); assert.equal(w(120), 0); assert.equal(w(undefined), 0); assert.equal(JSON.stringify(r), before);
});
console.log(`Кормление: ${n} проверок пройдено`);
