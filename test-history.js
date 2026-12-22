'use strict';
// Курсы, дни ПП и недельная прибавка из сохранённых листов. Синтетические данные.
const assert = require('node:assert/strict');
const { pastCourses, feedingHistory, weekGain } = require('./network/rollover.cjs');
let n = 0; const ok = (name, f) => { try { f(); n++; } catch (e) { e.message = name + ': ' + e.message; throw e; } };
const who = { card: 'Т-1', name: 'Синтетика А.', bd: '2026-12-01' }, D = i => '2026-12-' + String(i).padStart(2, '0');
const day = (names, o = {}) => ({ f: { ...who, weight: '1000', total: '150', enteral: '10', ...o.f }, records: names.map(x => typeof x === 'string' ? { name: x, state: 'ok' } : x), nutrition: { g10: 80, aa: 20, fat: 5 }, ...o.q });
const store = m => ({ v: 1, card: who.card, days: Object.fromEntries(Object.entries(m).map(([i, q]) => [D(i), q])) });
const A = 'Ампициллин', G = 'Гентамицин', ZERO = { g10: 0, g40: 0, w: 0, aa: 0, ca: 0, na: 0, k: 0, mg: 0, fat: 0 };
ok('законченный курс и продолжающийся', () => {
  const s = store({ 5: day([A, G]), 6: day([A, G]), 7: day([A, G]), 8: day([G]), 9: day([G]) });
  assert.deepEqual(pastCourses(s, D(9), who), [{ name: A, from: D(5), to: D(7), n: 3 }]);
  assert.deepEqual(pastCourses(s, D(7), who), []);   // на 7-е число оба ещё идут
});
ok('два курса одного препарата — отдельно, пропуск листа не прерывает', () => {
  const s = store({ 2: day([A]), 4: day([A]), 5: day([]), 6: day([A]), 7: day([A]), 8: day([]) });
  assert.deepEqual(pastCourses(s, D(8), who).map(c => [c.from, c.to, c.n]), [[D(2), D(4), 3], [D(6), D(7), 2]]);
  const gap = store({ 2: day([A]), 7: day([A]), 8: day([]) });
  assert.deepEqual(pastCourses(gap, D(8), who).map(c => c.n), [1, 1]);   // четыре пропущенных листа не додумываются
});
ok('дата начала, указанная врачом', () => {
  const s = store({ 6: day([A], { q: { starts: { ампициллин: D(3) } } }), 7: day([A], { q: { starts: { ампициллин: D(3) } } }), 8: day([]) });
  assert.deepEqual(pastCourses(s, D(8), who), [{ name: A, from: D(3), to: D(7), n: 5 }]);
  const twice = store({ 2: day([A]), 3: day([]), 6: day([A], { q: { starts: { ампициллин: D(2) } } }), 7: day([]) });
  assert.deepEqual(pastCourses(twice, D(7), who).map(c => c.from), [D(2), D(6)]);   // прежняя дата не растягивает второй курс
});
ok('другой ребёнок, дубль и непротивомикробный препарат не попадают', () => {
  const s = store({ 4: day([G], { f: { name: 'Другой Б.' } }), 5: day([A, 'Кофеин', { name: G, state: 'dup' }]), 6: day([]) });
  assert.deepEqual(pastCourses(s, D(6), who).map(c => c.name), [A]);
  assert.deepEqual(pastCourses(s, D(7), who), []);   // листа за этот день нет — вывода нет
  assert.deepEqual(pastCourses(null, D(7), who), []);
});
ok('дни ПП и полное энтеральное', () => {
  const fed = { q: { nutrition: ZERO }, f: { enteral: '150' } };
  const s = store({ 2: day([]), 3: day([]), 4: day([], { q: { nutrition: null } }), 5: day([]), 6: day([], fed), 7: day([], fed) });
  assert.deepEqual(feedingHistory(s, D(7), who), { pn: [{ from: D(2), to: D(5), n: 4 }], full: D(6) });
  assert.equal(feedingHistory(s, D(5), who).full, '');
});
ok('нет доступа и мало энтерально — это не полное энтеральное питание', () => {
  const s = store({ 2: day([]), 3: day([], { q: { nutrition: ZERO }, f: { enteral: '60' } }) });
  assert.equal(feedingHistory(s, D(3), who).full, '');
  const back = store({ 2: day([]), 3: day([], { q: { nutrition: ZERO }, f: { enteral: '150' } }), 4: day([]) });
  assert.deepEqual(feedingHistory(back, D(4), who), { pn: [{ from: D(2), to: D(2), n: 1 }, { from: D(4), to: D(4), n: 1 }], full: '' });
  assert.deepEqual(feedingHistory(store({ 3: day([], { q: { nutrition: ZERO }, f: { enteral: '150' } }) }), D(3), who), { pn: [], full: '' });
});
ok('неполные сутки после поступления', () => {
  const s = store({ 2: day([]), 3: day([], { q: { nutrition: ZERO, admitTime: '21:00' }, f: { enteral: '60' } }) });
  assert.equal(feedingHistory(s, D(3), who).full, D(3));   // 60 из 75 мл за 12 часов
});
ok('прибавка за неделю', () => {
  const h = { [D(8)]: { w: 1150 }, [D(9)]: { w: 1160 }, [D(10)]: { w: null } };
  assert.deepEqual(weekGain(h, D(15), 1280, 15), { from: D(8), w: 1150, span: 7, rate: 15 });
  assert.equal(weekGain(h, D(16), 1280, 16).span, 7); assert.equal(weekGain(h, D(17), 1280, 17), null);   // 8 дней назад — уже не неделя
  assert.equal(weekGain({ [D(8)]: { w: 1300 } }, D(15), 1250, 15).rate, -6);
  assert.equal(weekGain(h, D(15), 1280, 9), null);   // отсчёт со 2-х суток жизни: физиологическая потеря
  assert.equal(weekGain(h, D(15), 0, 15), null); assert.equal(weekGain(null, D(15), 1280, 15), null); assert.equal(weekGain(h, '', 1280, 15), null);
});
console.log('История: ' + n + ' проверок пройдено');
