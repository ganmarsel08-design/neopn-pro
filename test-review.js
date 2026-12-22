'use strict';
// Ревью 22.12.2026: препараты реже одного раза в сутки при смене суток, цефтриаксон с кальцием, малый объём, опечатка в массе.
const assert = require('node:assert/strict');
const { calculate } = require('./core');
const R = require('./network/rollover.cjs'), C = require('./pn-checks');
let n = 0; const test = (name, f) => { try { f(); n++; } catch (e) { console.error('FAIL', name, e); process.exit(1); } };

const f = { card: 'T1', name: 'Тест', bd: '2026-12-18', weight: '900', dol: '3' };
const rec = (key, name, dose, schedule, extra) => ({ key, name, dose, schedule, clock: schedule[0] || '', ...extra });
const card = (day, extra) => ({ day, v: 4, f: { ...f }, calendarDate: true, clocks: { 'naz:genta': ['10:00'], 'naz:ampi': ['10:00', '22:00'] },
  records: [rec('naz:genta', 'Гентамицин', '4,5 мг каждые 48 ч', ['10:00']), rec('naz:ampi', 'Ампициллин', '45 мг каждые 12 ч', ['10:00', '22:00'])], ...extra });

test('интервал: только больше суток', () => {
  assert.equal(R.rareHours({ dose: '4,5 мг каждые 48 ч' }), 48); assert.equal(R.rareHours({ dose: '4,5 мг каждые 36 ч' }), 36);
  assert.equal(R.rareHours({ dose: '2,7 мг 2 раза в неделю' }), 84); assert.equal(R.rareHours({ dose: '5 мг', longH: 36 }), 36);
  for (const x of [null, {}, { dose: '45 мг каждые 24 ч' }, { dose: '10 мг каждые 18 ч' }, { dose: '5 мг', intervalH: 12 }]) assert.equal(R.rareHours(x), 0);
});
test('смена суток: время гентамицина 48 ч не переносится, ампициллин прежний, архив цел', () => {
  const old = card('2026-12-20'), src = JSON.stringify(old), p = R.nextWardBundle([src, null, null], '2026-12-21', 1);
  const x = JSON.parse(p[0]), h = JSON.parse(p[1]);
  assert.deepEqual(x.clocks, { 'naz:ampi': ['10:00', '22:00'] });
  assert.deepEqual(x.records.map((r) => r.schedule), [[], ['10:00', '22:00']]);
  assert.deepEqual(h.days['2026-12-20'].clocks['naz:genta'], ['10:00']); assert.equal(JSON.stringify(old), src);
});
test('ночной лист до 09:00 продолжается с прежним временем', () => {
  const old = card('2026-12-20', { calendarDate: false, admitTime: '02:00' });
  assert.deepEqual(JSON.parse(R.nextWardBundle([JSON.stringify(old), null, null], '2026-12-21', 1)[0]).clocks['naz:genta'], ['10:00']);
});
test('прошлое введение: последнее время этого ребёнка, чужая карта не берётся', () => {
  const x = { key: 'naz:genta', name: 'Гентамицин' }, days = { '2026-12-19': card('2026-12-19'), '2026-12-20': card('2026-12-20', { records: [rec('naz:genta', 'Гентамицин', '4,5 мг каждые 48 ч', [])] }) };
  assert.equal(new Date(R.lastRareDose({ days }, '2026-12-21', x, f, '').at).toISOString().slice(0, 16), '2026-12-19T10:00');
  assert.equal(R.lastRareDose({ days }, '2026-12-21', x, { ...f, card: 'T2' }, ''), null);
  assert.deepEqual(R.lastRareDose({ days: { '2026-12-20': days['2026-12-20'] } }, '2026-12-21', x, f, ''), { day: '2026-12-20' });
  // 03:00 в листе от 20.12 — это ночь на 21.12
  assert.equal(new Date(R.doseMoment('2026-12-20', '03:00', '')).toISOString().slice(0, 13), '2026-12-21T03');
  assert.equal(new Date(R.doseMoment('2026-12-20', '03:00', '02:00')).toISOString().slice(0, 13), '2026-12-20T03');
});

test('масса при переносе: хранит день взвешивания, пока врач не введёт новую', () => {
  const next = (x, day) => JSON.parse(R.nextWardBundle([JSON.stringify(x), null, null], day, 1)[0]);
  const a = next(card('2026-12-20'), '2026-12-21'); assert.equal(a.weightFrom, '2026-12-20');
  assert.equal(next(a, '2026-12-22').weightFrom, '2026-12-20', 'два дня без взвешивания: дата первого');
  assert.equal(next({ ...a, weightFrom: '' }, '2026-12-22').weightFrom, '2026-12-21', 'взвесили 21-го');
  assert.equal(next(card('2026-12-20', { f: { ...f, weight: '' } }), '2026-12-21').weightFrom, '');
  assert.equal(next(card('2026-12-20', { calendarDate: false, admitTime: '02:00' }), '2026-12-21').weightFrom, '', 'поступил этой ночью');
});
test('интервал врача 24 ч: время гентамицина переносится, выбор сохраняется', () => {
  const x = JSON.parse(R.nextWardBundle([JSON.stringify(card('2026-12-20', { intervals: { 'naz:genta': 24 }, records: [rec('naz:genta', 'Гентамицин', '4,5 мг каждые 24 ч', ['10:00'], { intervalH: 24 })] })), null, null], '2026-12-21', 1)[0]);
  assert.deepEqual(x.clocks['naz:genta'], ['10:00']); assert.deepEqual(x.intervals, { 'naz:genta': 24 }); assert.deepEqual(x.records[0].schedule, ['10:00']);
});

const o = { date: '2026-12-20', name: 'Т', card: 'T1', bd: '2026-12-14', ga: 34, bw: 2000, weight: 2000, weightG: 2000, birthWeightG: 2000, dol: 7, total: 140, enteralMl: 40, milk: 'Гр.молоко', access: 'central' };
const keys = (orders, over = {}, prevWeight) => { const q = { ...o, ...over }; return C.pnWarnings(q, calculate(q), { orders, prevWeight }).map((x) => x.key); };
const iv = (name, perDoseMl, route = 'iv') => ({ name, perDoseMl, route, kind: 'bolus', state: 'ok' });
test('цефтриаксон: предупреждение только вместе с кальцием в/в', () => {
  assert.ok(calculate(o).ml.ca > 0);
  assert.ok(keys([iv('Цефтриаксон', 1)]).includes('cefca')); assert.ok(!keys([iv('Цефотаксим', 1)]).includes('cefca'));
  const q = { ...o, access: 'none', pnMode: 'off', total: 140, enteralMl: 280 }, r = calculate(q);
  assert.ok(!(r.ml && r.ml.ca > 0)); assert.ok(!C.pnWarnings(q, r, { orders: [iv('Цефтриаксон', 1)] }).some((x) => x.key === 'cefca'));
});
test('малый объём: меньше 0,1 мл в/в', () => {
  assert.ok(keys([iv('Гентамицин', 0.05)]).includes('tiny')); assert.ok(!keys([iv('Гентамицин', 0.1)]).includes('tiny'));
  assert.ok(!keys([iv('Капли', 0.05, 'po')]).includes('tiny'));
});
test('масса: лишняя или пропущенная цифра видна, обычная динамика нет', () => {
  assert.ok(C.pnWeightOdd(9000, 930, 7)); assert.ok(C.pnWeightOdd(360, 930, 7)); assert.ok(C.pnWeightOdd(1900, 930, 7, { g: 910, gap: 1, label: '19.12' }));
  assert.equal(C.pnWeightOdd(840, 930, 4), ''); assert.equal(C.pnWeightOdd(2100, 930, 45), ''); assert.equal(C.pnWeightOdd(940, 930, 8, { g: 905, gap: 1 }), '');
  assert.equal(C.pnWeightOdd(undefined, 930, 4), '');
});
test('предупреждения не меняют расчёт', () => { const r = calculate(o), s = JSON.stringify(r); C.pnWarnings(o, r, { orders: [iv('Цефтриаксон', 0.05)], prevWeight: { g: 500, gap: 1, label: 'x' } }); assert.equal(JSON.stringify(r), s); });
console.log(n + ' tests passed');
