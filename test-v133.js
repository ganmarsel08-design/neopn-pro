'use strict';
// Тесты v1.3.3 по заключению ChatGPT (11.12.2026) к независимому аудиту Gemini: красные на v1.3.2 (f5e8927), зелёные после исправлений.
// Только предупреждения и валидация: формулы, схемы, дозы и концентрации не менялись. Запуск отдельно: node test-v133.js
const assert = require('node:assert/strict');
const { calculate } = require('./core');
const { printCells } = require('./print-fill');
const I = require('./inotropes');
const A = require('./antibiotics'), S3 = require('./stage3'), S5 = require('./stage5'), E = require('./electrolytes');
const C = require('./pn-checks');

const demo = { date: '2026-12-09', name: 'Тестовая', card: 'Э-403', bd: '2026-12-08', ga: 30, bw: 1600, weight: 1530, weightG: 1530, birthWeightG: 1600, dol: 2, total: 150, enteralMl: 46, milk: 'Гр.молоко', access: 'central' };
const num = (s) => Number(String(s).replace(',', '.'));
const finiteDeep = (x) => (typeof x === 'number' ? Number.isFinite(x) : x && typeof x === 'object' ? Object.values(x).every(finiteDeep) : true);
const item = (id) => I.INO.find((x) => x.id === id);

function run(test) {
  test('v1.3.3 AUD-03b: набор препарата меньше измеримого объёма — приготовление заблокировано', () => {
    // допамин 4 %, 0,4 кг: 0,072 мл — ниже 0,1 мл; блок, без готового рецепта
    const p = I.inoPrep(item('dopa'), 0.4);
    assert.ok(p.blocked && /измерим/.test(p.blocked), JSON.stringify(p)); assert.equal(p.drugMl, undefined);
    assert.ok(I.inoRateForDose(item('dopa'), 0.4, 5).blocked);
    assert.ok(I.inoRun(item('dopa'), 0.4, 0.5).blocked);
    // допамин 1 кг: 0,18 мл — измеримо, расчёт прежний; формула и концентрации не менялись
    const q = I.inoPrep(item('dopa'), 1.0); assert.equal(q.blocked, undefined); assert.ok(Math.abs(q.drugMl - 0.18) < 1e-9);
    // арифметика формулы для ревью не блокируется порогом
    assert.equal(I.inoFormula(item('dopa'), 0.4).blocked, undefined);
    assert.ok(I.inoFindings().some((f) => /измерим/.test(f.text)), 'вопрос к врачу про порог не внесён');
  });

  test('v1.3.3 AUD-05: предупреждение о СУГ выше 12 мг/кг/мин с учётом носителей', () => {
    const w = (o) => C.pnWarnings(o, calculate(o)).map((x) => x.key);
    assert.ok(w({ ...demo, gir: 14, glu40: true, total: 190 }).includes('gir12'), 'целевая СУГ 14');
    assert.ok(!w({ ...demo, gir: 6 }).includes('gir12'));
    // носители: основная СУГ ниже 12, вместе с инфузией — выше
    const base = { ...demo, gir: 4, glu40: true, total: 260, infusions: [{ name: 'глюкоза 10%', rate: 12, hours: 24, glucose: 10 }] };
    const r = calculate(base); assert.equal(r.error, undefined, r.error); assert.ok(r.gir > 12 && r.girCarriers > 12, 'СУГ с носителем ' + r.gir);
    assert.ok(C.pnWarnings(base, r).some((x) => x.key === 'gir12' && /носител|инфуз/.test(x.text)));
    // источник из инотропов (справочно) складывается отдельно
    const r2 = calculate({ ...demo, gir: 10, glu40: true, total: 170 });
    assert.ok(!C.pnWarnings({ ...demo, gir: 10 }, r2).some((x) => x.key === 'gir12'));
    assert.ok(C.pnWarnings({ ...demo, gir: 10 }, r2, { inoGir: 3 }).some((x) => x.key === 'gir12' && /инотроп/.test(x.text)));
    // расчёт и доза не меняются: предупреждение ничего не переписывает
    const before = JSON.stringify(r); C.pnWarnings(base, r); assert.equal(JSON.stringify(r), before);
  });

  test('v1.3.3 AUD-04: предупреждение о риске рефидинг-синдрома у ЭНМТ с контролем P, Ca, Mg, K', () => {
    const o = { ...demo, ga: 26, bw: 600, weight: 600, weightG: 600, birthWeightG: 600, dol: 1, total: 100, aa: 2.5, enteralMl: 0, milk: '' };
    const r = calculate(o); assert.equal(r.error, undefined, r.error);
    const x = C.pnWarnings(o, r).find((y) => y.key === 'refeeding'); assert.ok(x, 'нет предупреждения');
    for (const t of [/фосфор/i, /кальци/i, /магни/i, /кали/i]) assert.match(x.text, t);
    // доношенный 3000 г — предупреждения нет (порог — допущение разработчика, вопрос врачу G26)
    const t = { ...demo, ga: 39, bw: 3200, weight: 3100, weightG: 3100, birthWeightG: 3200, dol: 3, total: 100 };
    assert.ok(!C.pnWarnings(t, calculate(t)).some((y) => y.key === 'refeeding'));
  });

  test('v1.3.3 AUD-12: примечание «Электролиты не добавлены» не выводится для вручную назначенного электролита', () => {
    const o = { ...demo, dol: 1, na: 2, k: 1, mlNa: 3 };
    const r = calculate(o); assert.equal(r.error, undefined, r.error);
    const txt = r.notes.filter((s) => /Электролиты не добавлены/.test(s)).join(' ');
    assert.ok(/K|KCl|калий/i.test(txt) || txt === '', txt); assert.ok(!/NaCl|Na\b/.test(txt), 'Na назначен вручную: ' + txt);
    assert.equal(r.ml.na, 3);
    const r2 = calculate({ ...demo, dol: 1, na: 2 }); assert.ok(r2.notes.some((s) => /Электролиты не добавлены/.test(s)), 'без ручной правки примечание остаётся');
  });

  test('v1.3.3 AUD-11: при ручной дозе аминокислот aaKg в результате — фактическая доза, а не цель', () => {
    const r = calculate({ ...demo, dol: 5, mlAa: '10' }); assert.equal(r.error, undefined, r.error);
    assert.ok(Math.abs(r.aaKg - r.aaG / r.kg) < 1e-9, `aaKg ${r.aaKg} vs фактическое ${r.aaG / r.kg}`);
    const t = calculate({ ...demo, dol: 5 }); assert.ok(t.aaKg > 0 && t.aaKg !== r.aaKg, 'без ручной правки aaKg — цель по дню жизни');
  });

  test('v1.3.3 AUD-13: печатная форма разбирает десятичную запятую так же, как точку', () => {
    const dot = { ...demo, ga: '30.5', bw: '1600.5', weight: '1530.5', weightG: '1530.5', birthWeightG: '1600.5', total: '150.5', enteralMl: '46.5' };
    const com = { ...demo, ga: '30,5', bw: '1600,5', weight: '1530,5', weightG: '1530,5', birthWeightG: '1600,5', total: '150,5', enteralMl: '46,5' };
    const a = printCells(dot, calculate(dot)).cells, b = printCells(com, calculate(com)).cells;
    const nz = (v) => String(v).replace('.', ',');   // ячейки K7, AA7, K10 повторяют введённую строку как есть
    for (const k of Object.keys(a)) assert.equal(nz(b[k]), nz(a[k]), 'ячейка ' + k + ': ' + b[k] + ' vs ' + a[k]);
  });

  test('v1.3.3 AUD-17: пересчёт «скорость ↔ доза» инотропов проверяет массу', () => {
    const it = item('adr');
    for (const bad of [0, -1, NaN, Infinity, '1', null, undefined, 0.1, 50]) {
      assert.ok(Number.isNaN(I.inoDoseFromRate(it, bad, 1)), 'doseFromRate kg=' + String(bad));
      assert.ok(Number.isNaN(I.inoRateFromDose(it, bad, 1)), 'rateFromDose kg=' + String(bad));
    }
    assert.ok(Math.abs(I.inoDoseFromRate(it, 1.5, 1) - 1) < 1e-9, 'для верной массы результат прежний (1 мл/ч = 1 мкг/кг/мин)');
  });

  test('v1.3.3: строгий разбор чисел интерфейса и дат', () => {
    for (const [s, v] of [['1,5', 1.5], ['1.5', 1.5], [' 12 ', 12], ['0', 0], ['', undefined]]) assert.equal(C.numStrict(s), v, s);
    for (const s of ['1,5abc', '1e3', '0x10', '1 000', '--1', 'Infinity', 'NaN', '1,2,3', '١٢']) assert.ok(Number.isNaN(C.numStrict(s)), s);
    assert.ok(C.uiGaErrors('30', '1,5').length > 0);
    assert.equal(C.uiGaErrors('30', '3').length, 0); assert.equal(C.uiGaErrors('30', '').length, 0);
    assert.ok(C.uiGaErrors('30', '7').length > 0); assert.ok(C.uiGaErrors('3o', '0').length > 0); assert.ok(C.uiGaErrors('50', '0').length > 0);
  });

  test('v1.3.3: ручные корректировки аминокислот и электролитов — граничные и неверные значения', () => {
    const key = { mlAa: 'Аминовен', mlFat: 'Смофлипид', mlCa: 'Ca', mlNa: 'NaCl', mlK: 'KCl', mlMg: 'Mg' };
    for (const k of Object.keys(key)) {
      for (const bad of ['-1', 'abc', '1e2', null, NaN, Infinity]) { const r = calculate({ ...demo, dol: 6, [k]: bad }); assert.ok(r.errors && r.errors.length, `${k}=${bad} должно быть ошибкой`); }
      const huge = calculate({ ...demo, dol: 6, [k]: '5000' }); assert.ok(huge.errors || huge.error || (huge.blocks && huge.blocks.length) || (huge.deviations && huge.deviations.length), `${k}=5000 принят без замечаний`);
    }
    // ручной ноль аминокислот при цели >0 — не молчаливое «назначено»
    const z = calculate({ ...demo, dol: 3, mlAa: '0' }); assert.ok(!z.errors); assert.equal(z.ml.aa, 0);
    // дробное с запятой принимается так же, как с точкой
    const a = calculate({ ...demo, dol: 6, mlNa: '1,5' }), b = calculate({ ...demo, dol: 6, mlNa: '1.5' }); assert.equal(a.ml.na, b.ml.na);
  });

  test('v1.3.3: сверка итогов ПП с печатной формой на наборе сценариев', () => {
    const rows = [demo, { ...demo, dol: 5, na: 3, k: 2, mg: 0.3, glu40: true }, { ...demo, gir: 8, glu40: true, total: 170 }, { ...demo, dol: 8, weight: 980, weightG: 980, bw: 900, birthWeightG: 900, ga: 27, total: 160, aa: 3, fat: 2, enteralMl: 0, milk: '' },
      { ...demo, weight: 3300, weightG: 3300, bw: 3400, birthWeightG: 3400, ga: 39, total: 100, enteralMl: 0, milk: '', dol: 4 }];
    for (const o of rows) {
      const r = calculate(o); assert.equal(r.error, undefined, r.error); const { cells: c } = printCells(o, r);
      assert.equal(num(c.AP13), Math.round(r.perDay)); assert.ok(Math.abs(num(c.BD33) - r.gir) <= 0.006, `СУГ ${c.BD33} vs ${r.gir}`);
      assert.ok(Math.abs(num(c.AW37) - r.ml.fat) <= 0.06, 'жир'); assert.ok(Math.abs(num(c.BJ25) - r.mainMl) <= 0.06, 'основной раствор');
      assert.equal(num(c.BD35), Math.round(r.osm));
    }
  });

  test('v1.3.3: предупреждения для печати собираются без потери текста, не затирая прежних', () => {
    const o = { ...demo, gir: 14, glu40: true, total: 190, ga: 26, bw: 600, weight: 600, weightG: 600, birthWeightG: 600, dol: 1, enteralMl: 0, milk: '' };
    const r = calculate(o), before = (r.printWarnings || []).slice();
    const out = C.pnPrintWarnings(o, r); assert.ok(Array.isArray(out));
    for (const w of before) assert.ok(out.includes(w), 'прежнее предупреждение потеряно');
    assert.ok(out.some((w) => /СУГ/.test(w)));
  });

  test('v1.3.3: все расчётные функции устойчивы к мусорному вводу (без исключений, без NaN/Infinity)', () => {
    const garbage = [null, undefined, '', 'abc', NaN, Infinity, -Infinity, -1, 0, 1e9, '1,2', '1e3', {}, [], true];
    const patientKeys = ['kg', 'gaW', 'gaD', 'pnaD'];
    const fns = [
      (p) => A.abxPlan('genta', { kg: 1, gaW: 30, gaD: 0, pnaD: 3, indication: 'sepsis', ...p }),
      (p) => A.abxPrep('genta', 4.5, { patient: { kg: 1, gaW: 30, gaD: 0, pnaD: 3, indication: 'sepsis', ...p }, scheme: 'anmf', route: 'iv', infusionMin: 30 }),
      (p) => S3.s3Plan('ibu', { kg: 1, gaW: 28, gaD: 0, pnaD: 1, ...p }),
      (p) => E.elyPlan('mg', { kg: 3, gaW: 30, gaD: 0, pnaD: 3, scenario: 'correction', ...p }),
      (p) => S5.s5Plan('vitalip', { kg: 1, gaW: 28, gaD: 0, pnaD: 2, ...p }),
      (p) => I.inoPrep(item('adr'), p.kg), (p) => I.inoRun(item('adr'), p.kg, p.gaW), (p) => I.inoRateForDose(item('nor'), p.kg, p.gaW),
      (p) => calculate({ ...demo, weightG: p.kg, total: p.gaW, dol: p.pnaD, ga: p.gaD }),
    ];
    let n = 0;
    for (const fn of fns) for (const k of patientKeys) for (const g of garbage) {
      let r; try { r = fn({ [k]: g }); } catch (e) { assert.fail(`исключение при ${k}=${String(g)}: ${e.message}`); }
      assert.ok(finiteDeep(r), `не конечное число при ${k}=${String(g)}: ${JSON.stringify(r).slice(0, 160)}`); n++;
    }
    assert.ok(n > 500);
  });
}
module.exports = { run };
if (require.main === module) {
  let pass = 0, fail = 0; const test = (name, fn) => { try { fn(); pass++; console.log('ok   ' + name); } catch (e) { fail++; console.log('FAIL ' + name + '\n     ' + String(e.message).split('\n')[0]); } };
  run(test); console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
}
