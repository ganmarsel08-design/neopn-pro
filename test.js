'use strict';
// Синтетические проверки ядра расчёта ПП по схеме отделения. Все дети выдуманные.
const assert = require('node:assert/strict');
const { calculate, phaseIFluid, aaByDay, fatByDay, VERSION } = require('./core');
const { RULES, MILKS } = require('./rules');
const { girTimeline } = require('./gir-timeline');
let count = 0;
const test = (s, fn) => { fn(); count++; console.log('PASS ' + s); };
const close = (a, b, e = 0.01) => assert.ok(Math.abs(a - b) < e, `${a} != ${b}`);
const base = { weightG: 1000, dol: 2, ga: 28, birthWeightG: 1000, total: 100, enteralMl: 8, milk: 'Гр.молоко', central: false };

test('версия и правила названы', () => { assert.match(VERSION, /^\d+\.\d+\.\d+/); assert.ok(RULES.version && RULES.checked); });
test('дозы по суткам: 1-е 1,5, далее +0,5, потолки 4 и 3,5', () => {
  assert.equal(aaByDay(1), 1.5); assert.equal(fatByDay(1), 1.5); assert.equal(aaByDay(2), 2); assert.equal(fatByDay(3), 2.5);
  assert.equal(aaByDay(6), 4); assert.equal(aaByDay(30), 4); assert.equal(fatByDay(5), 3.5); assert.equal(fatByDay(30), 3.5);
  assert.equal(aaByDay(0), 1.5); assert.equal(aaByDay(undefined), 1.5);
});
test('эталон 1 кг, 2-е сутки, молоко 8 мл: ручной расчёт', () => {
  const r = calculate(base);
  assert.equal(r.error, undefined);
  close(r.ivMl, 92); close(r.ml.fat, 10); close(r.mainMl, 82); close(r.ml.ca, 2);
  close(r.ml.aa, 18.96); close(r.ml.g10, 61.04); close(r.gG, 6.104, 0.001);
  close(r.gir, 4.239, 0.001); close(r.conc, 7.444, 0.001); close(r.osm, 634.8, 0.5); close(r.kcalKg, 48.34, 0.01);
});
test('молоко: белок вычитается, жир молока не вычитается', () => {
  const r = calculate(base);
  close(r.aaG, 1.896, 0.001);                 // 2,0 − 1,3×0,08
  close(r.fatG, 2.0, 0.001);                  // Смофлипид ровно по схеме
  close(r.total.fat, 2.0 + 3.5 * 0.08, 0.001);
});
test('белок почти покрыт молоком (<0,5 г/кг) — не назначается', () => {
  const r = calculate({ ...base, dol: 1, aa: 1.5, enteralMl: 100, total: 150, milk: 'Nutrilon Пре 0' });
  assert.equal(r.ml.aa, 0); assert.ok(r.notes.some(s => s.includes('Белок')));
});
test('кальций глюконат 2 мл/кг всегда, можно изменить', () => {
  close(calculate({ ...base, weightG: 2000, total: 120 }).ml.ca, 4);
  close(calculate({ ...base, ca: 1 }).ml.ca, 1);
});
test('Na/K/Mg: до 4-х суток не добавляются, с 4-х — да', () => {
  const e = { na: 3, k: 2, mg: 0.2 };
  const early = calculate({ ...base, dol: 3, ...e });
  assert.equal(early.ml.na + early.ml.k + early.ml.mg, 0); assert.ok(early.notes.some(s => s.includes('1–3')));
  const late = calculate({ ...base, dol: 4, ...e });
  close(late.ml.na, 3 / 1.711, 0.001); close(late.ml.k, 2 / 0.537, 0.001); close(late.ml.mg, 0.2 / 1.01, 0.001);
});
test('целевая СУГ добирается глюкозой 40% только если разрешено', () => {
  const no = calculate({ ...base, gir: 8 });
  assert.equal(no.ml.g40, 0); assert.ok(no.notes.some(s => s.includes('недостижима')));
  const yes = calculate({ ...base, gir: 8, glu40: true });
  close(yes.gir, 8, 0.001); assert.ok(yes.ml.g40 > 0); close(yes.ml.g10 + yes.ml.g40 + yes.ml.aa + yes.ml.ca + yes.ml.w, yes.mainMl, 0.001);
});
test('не помещается в объём — ошибка без рецепта', () => {
  const r = calculate({ ...base, total: 25, enteralMl: 0 });
  assert.ok(r.error);
});
test('периферия: глюкоза >12,5% или осмолярность >900 — предупреждение о центральном катетере', () => {
  const r = calculate({ ...base, gir: 10, glu40: true });
  assert.ok(r.warn.some(s => s.includes('центральный')));
  assert.ok(!calculate({ ...base, gir: 10, glu40: true, central: true }).warn.some(s => s.includes('центральный')));
});
test('скорость жиров >0,15 г/кг/ч — предупреждение, 24 часа — норма', () => {
  assert.ok(!calculate(base).warn.some(s => s.includes('жиров')));
  assert.ok(calculate({ ...base, dol: 8, fatHours: 12 }).warn.some(s => s.includes('жиров')));
});
test('подсказки КП РК: жидкость фазы I и белок', () => {
  const r = calculate({ ...base, dol: 8, ga: 28 });
  assert.equal(r.hints.fluid, null);                         // фаза I только 1–5 сутки
  const r2 = calculate({ ...base, dol: 2 });
  assert.equal(r2.hints.fluid.status, 'ok'); assert.deepEqual(r2.hints.fluid.range, [90, 110]);   // 1000–1500 г, 2-е сутки
});
test('фаза I: таблица жидкости КП РК №185, границы весов', () => {
  assert.deepEqual(phaseIFluid({ birthWeight: 999, ga: 26, dayOfLife: 1 }), [80, 100]);
  assert.deepEqual(phaseIFluid({ birthWeight: 1000, ga: 26, dayOfLife: 1 }), [70, 90]);
  assert.deepEqual(phaseIFluid({ birthWeight: 1501, ga: 26, dayOfLife: 1 }), [60, 80]);
  assert.deepEqual(phaseIFluid({ birthWeight: 3000, ga: 39, dayOfLife: 1 }), [40, 60]);
  assert.equal(phaseIFluid({ birthWeight: 800, ga: 26, dayOfLife: 6 }), null);
});
test('неверный ввод не даёт рецепта', () => {
  for (const x of [null, undefined, 5, [], { ...base, weightG: 0 }, { ...base, total: 0 }, { ...base, weightG: 'abc' }])
    assert.equal(calculate(x), null);
});
test('справочник молока: 12 позиций, у каждой ккал/белок/жир/углеводы', () => {
  assert.equal(MILKS.length, 12); MILKS.forEach(m => { assert.equal(m.length, 5); assert.ok(m[1] > 0); });
});
test('1000 детей: сумма компонентов всегда равна объёму основного раствора', () => {
  let ok = 0;
  for (let j = 0; j < 1000; j++) {
    const r = calculate({ ...base, weightG: 500 + j * 4, dol: 1 + j % 12, total: 80 + j % 90, enteralMl: j % 30, drugs: (j % 7) });
    if (r && !r.error) { const s = r.ml.g10 + r.ml.g40 + r.ml.w + r.ml.aa + r.ml.ca + r.ml.na + r.ml.k + r.ml.mg; close(s, r.mainMl, 0.001); assert.ok(r.ml.g10 >= -1e-9); ok++; }
  }
  assert.ok(ok > 400);
});
const inf = (start, hours) => ({ start, hours, rate: 3, glucose: 10 });
test('почасовая СУГ (ЧатГПТ): последовательно и одновременно', () => {
  close(girTimeline(1, [inf(0, 12), inf(12, 12)]).peak, 5); close(girTimeline(1, [inf(0, 12), inf(0, 12)]).peak, 10);
  assert.equal(girTimeline(0, []), null);
});
console.log(`${count} tests passed`);
