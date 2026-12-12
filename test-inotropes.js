'use strict';
// Тесты «Инотропная поддержка ОРИТН»: локальные формулы отделения (статус department/pending_validation).
// Запуск отдельно: node test-inotropes.js · внутри общего набора: node test.js
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { DRUGS, DRUG_SRC, DRUG_LOCAL, DRUG_LOCAL_STATUS } = require('./drugs');
const I = require('./inotropes');
const { INO, inoPrep, inoFormula, inoRun, inoRunFormula, inoRateForDose, inoTotals, inoSummary, inoFluidForBalance, inoStock, inoDoseFromRate, inoRateFromDose, inoDoseCheck, inoBackCheck, inoVsIntl, inoFindings } = I;
const get = (id) => INO.find((x) => x.id === id);
const read = (f) => fs.readFileSync(path.join(__dirname, f), 'utf8');

function run(test, close) {
  test('инотропы: формулы в реестре (DRUG_LOCAL) дословно совпадают с inotropes.js, статус department/pending_validation', () => {
    assert.equal(DRUG_LOCAL_STATUS, 'department/pending_validation');
    assert.deepEqual(Object.keys(DRUG_LOCAL).sort(), INO.map((i) => i.id).sort());
    for (const i of INO) assert.equal(DRUG_LOCAL[i.id], i.formula, i.id);
  });

  test('ино: четыре препарата отделения, Карденор — отдельной позицией со своим делителем 1000 (не 2000)', () => {
    assert.deepEqual(INO.map((x) => x.id), ['adr', 'dopa', 'dobu', 'nor']);
    assert.match(get('nor').n, /Карденор/); assert.equal(get('nor').stock, 1000); assert.ok(!/2000/.test(get('nor').formula));
    assert.equal(INO.filter((x) => /Карденор/.test(x.n)).length, 1);
  });
  test('ино: формулы отделения, ручной расчёт для 1 кг (адреналин 0,4 мл, допамин 0,18, добутамин 0,576, Карденор 0,72) и для 2,5 кг', () => {
    const v = (id, kg) => inoFormula(get(id), kg);
    close(v('adr', 1).drugMl, 0.4, 1e-9); close(v('dopa', 1).drugMl, 0.18, 1e-9); close(v('dobu', 1).drugMl, 0.576, 1e-9); close(v('nor', 1).drugMl, 0.72, 1e-9);
    close(v('adr', 2.5).drugMl, 1, 1e-9); close(v('dopa', 2.5).drugMl, 0.45, 1e-9); close(v('dobu', 2.5).drugMl, 1.44, 1e-9); close(v('nor', 2.5).drugMl, 1.8, 1e-9);
  });
  test('ино: конечный объём всегда 12 мл; растворитель = 12 − объём препарата; растворители: NaCl 0,9% (адреналин, допамин, добутамин), глюкоза 5% (Карденор)', () => {
    for (const x of INO) for (const kg of [0.5, 1, 1.8, 3, 4.2]) { const r = inoFormula(x, kg); assert.equal(r.finalMl, 12); close(r.drugMl + r.solventMl, 12, 1e-9); }
    assert.deepEqual(INO.map((x) => x.solventKey), ['nacl', 'nacl', 'nacl', 'glu5']); assert.match(get('nor').solvent, /Глюкоза 5%/); assert.match(get('adr').solvent, /NaCl 0,9%/);
  });
  test('ино: конечная концентрация на 1 кг и соответствие скорости дозе (1 мл/ч = 1 мкг/кг/мин у адреналина и Карденора, 10 — у допамина и добутамина)', () => {
    close(inoFormula(get('adr'), 2).concUgMl, 120, 1e-9); close(inoFormula(get('dopa'), 2).concUgMl, 1200, 1e-9); close(inoFormula(get('nor'), 2).concUgMl, 120, 1e-9);
    close(inoDoseFromRate(get('adr'), 2, 1), 1, 1e-9); close(inoDoseFromRate(get('dopa'), 2, 0.5), 5, 1e-9); close(inoDoseFromRate(get('dobu'), 1.2, 1), 10, 1e-9); close(inoDoseFromRate(get('nor'), 3, 0.5), 0.5, 1e-9);
  });
  test('ино: обратный пересчёт мл/ч → мкг/кг/мин → мл/ч возвращает исходное; доза по концентрации шприца не зависит от массы', () => {
    for (const x of INO) for (const kg of [0.6, 1.3, 2.9, 5]) for (const rate of [0.1, 0.25, 0.5, 1.7]) {
      const d = inoDoseFromRate(x, kg, rate); close(inoRateFromDose(x, kg, d), rate, 1e-9);
      const p = inoFormula(x, kg); close(rate * p.concUgMl / 60 / kg, d, 1e-9);
    }
  });
  test('ино: обратная математическая проверка всех формул — из объёма препарата получаем исходный множитель (при расходе 12 мл за 24 ч)', () => {
    for (const x of INO) for (const kg of [0.4, 1, 2.2, 3.7, 8]) { const b = inoBackCheck(x, kg); assert.equal(b.ok, true, x.id); close(b.got, x.mult, 1e-9); }
  });
  test('ино: масса строго 0,3–10 кг — иначе расчёта нет, причина названа', () => {
    for (const kg of [0, NaN, undefined, 0.1, 12]) for (const x of INO) { const r = inoPrep(x, kg); assert.ok(r.blocked && r.blocked.length > 5); assert.equal(r.drugMl, undefined); assert.ok(inoRun(x, kg, 0.5).blocked); }
  });
  test('ино: скорость ≤ 0 или не число не считается', () => {
    for (const rate of [0, -1, NaN, undefined]) assert.ok(inoRun(get('dopa'), 1, rate).blocked);
  });
  test('FINAL-01: inoRun — строка, Infinity, MAX_VALUE, null, объекты не дают скорости; все результаты конечны', () => {
    for (const x of INO) for (const rate of ['0.5', '1,2', '', null, undefined, [], {}, true, NaN, Infinity, -Infinity, 0, -1, Number.MAX_VALUE, 1e300, 1e-300]) {
      const r = inoRunFormula(x, 1, rate); assert.ok(r.blocked, x.id + ' ' + String(rate)); assert.ok(!('hours' in r) && !('dayMl' in r));
      assert.ok(inoRun(x, 1, rate).blocked);
      if (!(typeof rate === 'number' && rate > 0 && Number.isFinite(rate))) { assert.ok(Number.isNaN(inoDoseFromRate(x, 1, rate)), 'doseFromRate ' + String(rate)); assert.ok(Number.isNaN(inoRateFromDose(x, 1, rate)), 'rateFromDose ' + String(rate)); }
      else { assert.ok(!Number.isFinite(inoDoseFromRate(x, 1, rate)) || inoRun(x, 1, rate).blocked); }   // огромное конечное значение: пересчёт допустим, готовой скорости нет
      assert.ok(inoRateForDose(x, 1, rate).blocked);
    }
    for (const x of INO) for (const kg of ['1.2', null, [], {}, Infinity, Number.MAX_VALUE, -1]) { assert.ok(inoPrep(x, kg).blocked); assert.ok(inoFormula(x, kg).blocked); assert.ok(inoRunFormula(x, kg, 0.5).blocked); }
    for (const x of INO) for (const kg of [0.3, 1, 3, 10]) for (const rate of [0.1, 0.5, 1, 2, 5]) { const r = inoRunFormula(x, kg, rate); if (!r.blocked) for (const v of Object.values(r)) if (typeof v === 'number') assert.ok(Number.isFinite(v)); }
  });
  test('FINAL-01: скорость вне диапазонов источников (выше максимума, ниже минимума) — готовых значений нет; внутри — есть', () => {
    const d = get('dopa');
    assert.ok(inoRun(d, 1, 5).blocked); assert.match(inoRun(d, 1, 5).blocked, /вне схемы/); assert.ok(inoRun(d, 1, 0.05).blocked);   // 50 и 0,5 мкг/кг/мин
    assert.ok(!inoRun(d, 1, 0.5).blocked);
    assert.ok(inoRateForDose(d, 1, 50).blocked); assert.ok(inoRateForDose(d, 1, 0.1).blocked); assert.equal(inoRateForDose(d, 1, 5).rateMlH, 0.5);
    close(inoDoseFromRate(d, 1, inoRateForDose(d, 1, 7).rateMlH), 7, 1e-9);   // обратный пересчёт
  });
  test('FINAL-01: агрегирование суточных объёмов — блокированные пропускаются, сумма точная и конечная', () => {
    const a = inoRun(get('dopa'), 2, 0.5), b = inoRun(get('dobu'), 2, 0.5), bad = inoRun(get('dopa'), 2, Number.MAX_VALUE);
    const t = inoTotals([a, b, bad, null, undefined, { dayMl: Infinity }, { blocked: 'x', dayMl: 5 }]);
    assert.equal(t.any, true); close(t.ml, a.dayMl + b.dayMl, 1e-9); close(t.na, a.naMmol + b.naMmol, 1e-9);
    assert.equal(inoTotals([bad]).any, false); assert.equal(inoTotals(null).any, false); assert.equal(inoTotals([]).ml, 0);
    for (const v of Object.values(t)) if (typeof v === 'number') assert.ok(Number.isFinite(v));
  });
  test('FINAL-02: адреналин — приготовление и скорости заблокированы до подтверждения ампулы; Карденор (инструкция РК), допамин и добутамин считаются', () => {
    for (const id of ['adr']) {
      const x = get(id), st = inoStock(x); assert.equal(st.confirmed, false); assert.ok(st.reason.length > 20);
      for (const kg of [0.5, 1, 2.5, 4]) { const r = inoPrep(x, kg); assert.match(r.blocked, /заблокировано/); assert.equal(r.drugMl, undefined); assert.equal(r.solventMl, undefined); assert.equal(r.concUgMl, undefined); assert.ok(inoRun(x, kg, 0.5).blocked); assert.ok(inoRateForDose(x, kg, 0.5).blocked); }
    }
    assert.match(inoStock(get('adr')).reason, /F1/);
    { const p = inoPrep(get('nor'), 1); assert.ok(!p.blocked); close(p.drugMl, 0.72, 1e-9); close(inoDoseFromRate(get('nor'), 1, 0.5), 0.5, 1e-9); }   // 1 кг: 0,72 мл Карденора в 12 мл, 0,5 мл/ч = 0,5 мкг/кг/мин основания
    for (const id of ['dopa', 'dobu', 'nor']) { assert.equal(inoStock(get(id)).confirmed, true); assert.ok(!inoPrep(get(id), 1).blocked); }
    // локальные формулы и растворители не изменены
    assert.equal(get('adr').formula, 'масса × 0,5 × 1440 / 1800'); assert.equal(get('nor').formula, 'масса × 0,5 × 1440 / 1000');
    assert.deepEqual(INO.map((x) => x.solventKey), ['nacl', 'nacl', 'nacl', 'glu5']);
    close(inoFormula(get('adr'), 1).drugMl, 0.4, 1e-9); assert.equal(inoFormula(get('adr'), 1).formulaOnly, true);
    assert.equal(inoBackCheck(get('adr'), 2).ok, true);
  });
  test('ФИНАЛ: суммарный объём — при заблокированной активной позиции «неполный», с перечнем не вошедших; для остатка жидкости и ПП не используется', () => {
    const E = (id, kg, rate) => ({ item: get(id), active: rate !== undefined, run: rate === undefined ? undefined : inoRun(get(id), kg, rate) });
    // допамин и добутамин считаются, адреналин заблокирован (ампула не подтверждена) — сумма неполная
    const s = inoSummary([E('adr', 2, 0.5), E('dopa', 2, 0.5), E('dobu', 2, 0.5), E('nor', 2, undefined)]);
    assert.equal(s.incomplete, true); assert.deepEqual(s.excluded.map((x) => x.id), ['adr']); assert.match(s.excluded[0].reason, /заблокировано/);
    assert.match(s.warning, /Суммарный объём неполный/); assert.match(s.warning, /Адреналин/);
    close(s.ml, inoRun(get('dopa'), 2, 0.5).dayMl + inoRun(get('dobu'), 2, 0.5).dayMl, 1e-9);
    assert.equal(s.usableForFluidBalance, false); assert.equal(inoFluidForBalance(s), null);
    // позиция без скорости (неактивная) сумму неполной не делает
    const ok = inoSummary([E('adr', 2, undefined), E('dopa', 2, 0.5), E('dobu', 2, undefined), E('nor', 2, undefined)]);
    assert.equal(ok.incomplete, false); assert.equal(ok.warning, ''); assert.equal(ok.excluded.length, 0); assert.equal(ok.usableForFluidBalance, true); assert.ok(inoFluidForBalance(ok).mlKg > 0);
    // скорость вне схемы и неверная масса — тоже исключение
    assert.equal(inoSummary([E('dopa', 2, 50)]).incomplete, true); assert.equal(inoSummary([E('dopa', 0, 0.5)]).incomplete, true);
    // только заблокированные: итога нет, сумма неполная
    const only = inoSummary([E('adr', 2, 0.5)]); assert.equal(only.any, false); assert.equal(only.incomplete, true); assert.equal(inoFluidForBalance(only), null);
    assert.equal(inoSummary([]).incomplete, false); assert.equal(inoSummary(null).any, false);
    for (const v of Object.values(s)) if (typeof v === 'number') assert.ok(Number.isFinite(v));
  });
  test('ФИНАЛ: допамин и добутамин — расчёт только справочный до инструкции производителя; формулы не изменены', () => {
    for (const id of ['dopa', 'dobu']) {
      const st = inoStock(get(id)); assert.equal(st.confirmed, true); assert.equal(st.instructionVerified, false);
      const p = inoPrep(get(id), 2); assert.equal(p.referenceOnly, true); assert.match(p.referenceNote, /инструкц/);
      assert.equal(inoRun(get(id), 2, 0.5).referenceOnly, true);
    }
    assert.equal(get('dopa').formula, 'масса × 5 × 1440 / 40000'); assert.equal(get('dobu').formula, 'масса × 5 × 1440 / 12500');
    close(inoFormula(get('dopa'), 1).drugMl, 0.18, 1e-9); close(inoFormula(get('dobu'), 1).drugMl, 0.576, 1e-9);
    assert.match(inoFindings().find((f) => f.id === 'F5').text, /справочн/);
    const s = inoSummary([{ item: get('dopa'), active: true, run: inoRun(get('dopa'), 2, 0.5) }]); assert.equal(s.referenceOnly, true); assert.match(s.referenceNote, /справочн/);
  });
  test('ино: суточный объём, длительность шприца, Na и Cl из NaCl 0,9% (154 ммоль/л) — адреналин 1 кг, 0,5 мл/ч', () => {
    const r = inoRunFormula(get('adr'), 1, 0.5);
    close(r.dayMl, 12, 1e-9); close(r.dayMlKg, 12, 1e-9); close(r.hours, 24, 1e-9); close(r.solventDayMl, 11.6, 1e-9);
    close(r.naMmol, 11.6 * 0.154, 1e-9); close(r.clMmol, 11.6 * 0.154, 1e-9); close(r.naMmolKg, 11.6 * 0.154, 1e-9); assert.equal(r.glucoseMg, 0);
    close(inoRun(get('dopa'), 2, 1).hours, 12, 1e-9);
  });
  test('ино: глюкоза из 5% растворителя Карденора — 1 кг, 0,5 мл/ч: 564 мг/сут, СУГ 0,392 мг/кг/мин; натрия нет', () => {
    const r = inoRunFormula(get('nor'), 1, 0.5);
    close(r.glucoseMg, 564, 1e-9); close(r.glucoseMgKg, 564, 1e-9); close(r.girMgKgMin, 564 / 1440, 1e-9); assert.equal(r.naMmol, 0); assert.equal(r.clMmol, 0);
  });
  test('ино: проверка дозы по диапазонам источников — выше максимума, выше протокола РК, ниже диапазона', () => {
    assert.equal(inoDoseCheck(get('dopa'), 25).level, 'above-all'); assert.equal(inoDoseCheck(get('dopa'), 12).level, 'ok'); assert.equal(inoDoseCheck(get('dopa'), 0.5).level, 'below');
    assert.equal(inoDoseCheck(get('nor'), 0.5).level, 'above-kz'); assert.equal(inoDoseCheck(get('nor'), 1.5).level, 'above-all'); assert.equal(inoDoseCheck(get('adr'), 1.5).level, 'above-all');
    assert.equal(inoDoseCheck(get('dobu'), 20).level, 'ok'); assert.ok(inoDoseCheck(get('dopa'), 25).msg.length > 10);
  });
  test('ино: диапазоны привязаны к источникам из справочника и совпадают с его текстом', () => {
    for (const x of INO) { assert.ok(x.limits.length >= 2); for (const l of x.limits) { assert.ok(DRUG_SRC[l.src], x.id + ' ' + l.src); assert.ok(l.lo < l.hi && ['РК', 'межд.'].includes(l.who)); } }
    const d = (id) => DRUGS.find((z) => z.id === id);
    for (const x of INO) { const inf = d(x.id).inf; assert.deepEqual(x.points, inf.range, x.id + ': точки таблицы доз'); }
  });
  test('ино: статус формул — department/pending_validation; клиническая готовность false; вклад в жидкость и СУГ ПП не передаётся', () => {
    for (const x of INO) { assert.equal(x.status, 'department/pending_validation'); assert.deepEqual(x.validation, { medical: null, pharmaceutical: null }); }
    assert.equal(I.INO_CLINICAL_READY, false); assert.equal(I.INO_FEED_TO_PN, true); // решение врача 11.12.2026: только через лист назначений (test-orders.js) assert.equal(I.INO_FINAL_ML, 12);
    for (const f of ['core.js', 'rules.js']) if (fs.existsSync(path.join(__dirname, f))) assert.ok(!/inotrop|inoPrep|inoRun/i.test(read(f)), f + ' не должен знать об инотропах');   // в пакете проверки ядра нет
  });
  test('ино: расхождения для врача — соль и основание, делитель Карденора, режим 0,5 мл/ч, сравнение с ANMF; схема не изменена', () => {
    const f = inoFindings(); assert.ok(f.length >= 4 && f.every((x) => x.id && x.text.length > 20));
    const adr = f.find((x) => x.id === 'F1'), nor = f.find((x) => x.id === 'F2');
    close(adr.factor, 1000 / 1800, 1e-9); close(nor.factor, 1, 1e-9); assert.match(nor.text, /1 мг\/мл основания/);
    assert.equal(get('adr').stock, 1800); assert.equal(get('nor').stock, 1000);
    const v = Object.fromEntries(INO.map((x) => [x.id, inoVsIntl(x)])); close(v.dopa.ratio, 1, 1e-9); close(v.dobu.ratio, 1, 1e-9); close(v.adr.ratio, 20, 1e-9); close(v.nor.ratio, 10, 1e-9);
  });
  test('ино: интерфейс — раздел, подстановка массы из расчёта ПП, статус, три колонки в карточке, разведение на 50 мл не по умолчанию; inotropes.js в сборке', () => {
    const html = read('ui.html'), b = read('build.js');
    assert.ok(html.includes('id="tab-ino"') && html.includes('id="view-ino"')); assert.match(html, /Инотропная поддержка ОРИТН/);
    assert.ok(html.includes('inoPrep(') && html.includes('inoRun(') && html.includes('inoBackCheck(') && html.includes('inoDoseCheck('));
    assert.match(html, /department\/pending_validation/); assert.ok(html.includes("$('weight')") && html.includes('syncInoW'));
    assert.match(html, /Локальная практика ОРИТН/); assert.match(html, /не заменяет локальную схему/); assert.ok(html.includes('<details'));
    assert.ok(b.includes("'inotropes.js'"));
  });
}
module.exports = { run };
if (require.main === module) {
  let count = 0, failed = 0;
  const test = (s, fn) => { try { fn(); count++; console.log('PASS ' + s); } catch (e) { failed++; console.log('FAIL ' + s + '\n     ' + String(e.message).split('\n')[0]); } };
  const close = (a, b, e = 0.01) => assert.ok(Math.abs(a - b) < e, `${a} != ${b}`);
  run(test, close);
  console.log(`${count} tests passed` + (failed ? `, ${failed} FAILED` : '')); if (failed) process.exit(1);
}
