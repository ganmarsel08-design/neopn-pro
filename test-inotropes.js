'use strict';
// Тесты «Инотропная поддержка ОРИТН»: локальные формулы отделения (статус department/pending_validation).
// Запуск отдельно: node test-inotropes.js · внутри общего набора: node test.js
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { DRUGS, DRUG_SRC, DRUG_LOCAL, DRUG_LOCAL_STATUS } = require('./drugs');
const I = require('./inotropes');
const { INO, inoPrep, inoRun, inoDoseFromRate, inoRateFromDose, inoDoseCheck, inoBackCheck, inoVsIntl, inoFindings } = I;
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
    const v = (id, kg) => inoPrep(get(id), kg);
    close(v('adr', 1).drugMl, 0.4, 1e-9); close(v('dopa', 1).drugMl, 0.18, 1e-9); close(v('dobu', 1).drugMl, 0.576, 1e-9); close(v('nor', 1).drugMl, 0.72, 1e-9);
    close(v('adr', 2.5).drugMl, 1, 1e-9); close(v('dopa', 2.5).drugMl, 0.45, 1e-9); close(v('dobu', 2.5).drugMl, 1.44, 1e-9); close(v('nor', 2.5).drugMl, 1.8, 1e-9);
  });
  test('ино: конечный объём всегда 12 мл; растворитель = 12 − объём препарата; растворители: NaCl 0,9% (адреналин, допамин, добутамин), глюкоза 5% (Карденор)', () => {
    for (const x of INO) for (const kg of [0.5, 1, 1.8, 3, 4.2]) { const r = inoPrep(x, kg); assert.equal(r.finalMl, 12); close(r.drugMl + r.solventMl, 12, 1e-9); }
    assert.deepEqual(INO.map((x) => x.solventKey), ['nacl', 'nacl', 'nacl', 'glu5']); assert.match(get('nor').solvent, /Глюкоза 5%/); assert.match(get('adr').solvent, /NaCl 0,9%/);
  });
  test('ино: конечная концентрация на 1 кг и соответствие скорости дозе (1 мл/ч = 1 мкг/кг/мин у адреналина и Карденора, 10 — у допамина и добутамина)', () => {
    close(inoPrep(get('adr'), 2).concUgMl, 120, 1e-9); close(inoPrep(get('dopa'), 2).concUgMl, 1200, 1e-9); close(inoPrep(get('nor'), 2).concUgMl, 120, 1e-9);
    close(inoDoseFromRate(get('adr'), 2, 1), 1, 1e-9); close(inoDoseFromRate(get('dopa'), 2, 0.5), 5, 1e-9); close(inoDoseFromRate(get('dobu'), 1.2, 1), 10, 1e-9); close(inoDoseFromRate(get('nor'), 3, 0.5), 0.5, 1e-9);
  });
  test('ино: обратный пересчёт мл/ч → мкг/кг/мин → мл/ч возвращает исходное; доза по концентрации шприца не зависит от массы', () => {
    for (const x of INO) for (const kg of [0.6, 1.3, 2.9, 5]) for (const rate of [0.1, 0.25, 0.5, 1.7]) {
      const d = inoDoseFromRate(x, kg, rate); close(inoRateFromDose(x, kg, d), rate, 1e-9);
      const p = inoPrep(x, kg); close(rate * p.concUgMl / 60 / kg, d, 1e-9);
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
  test('ино: суточный объём, длительность шприца, Na и Cl из NaCl 0,9% (154 ммоль/л) — адреналин 1 кг, 0,5 мл/ч', () => {
    const r = inoRun(get('adr'), 1, 0.5);
    close(r.dayMl, 12, 1e-9); close(r.dayMlKg, 12, 1e-9); close(r.hours, 24, 1e-9); close(r.solventDayMl, 11.6, 1e-9);
    close(r.naMmol, 11.6 * 0.154, 1e-9); close(r.clMmol, 11.6 * 0.154, 1e-9); close(r.naMmolKg, 11.6 * 0.154, 1e-9); assert.equal(r.glucoseMg, 0);
    close(inoRun(get('dopa'), 2, 1).hours, 12, 1e-9);
  });
  test('ино: глюкоза из 5% растворителя Карденора — 1 кг, 0,5 мл/ч: 564 мг/сут, СУГ 0,392 мг/кг/мин; натрия нет', () => {
    const r = inoRun(get('nor'), 1, 0.5);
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
    assert.equal(I.INO_CLINICAL_READY, false); assert.equal(I.INO_FEED_TO_PN, false); assert.equal(I.INO_FINAL_ML, 12);
    for (const f of ['core.js', 'rules.js']) if (fs.existsSync(path.join(__dirname, f))) assert.ok(!/inotrop|inoPrep|inoRun/i.test(read(f)), f + ' не должен знать об инотропах');   // в пакете проверки ядра нет
  });
  test('ино: расхождения для врача — соль и основание, делитель Карденора, режим 0,5 мл/ч, сравнение с ANMF; схема не изменена', () => {
    const f = inoFindings(); assert.ok(f.length >= 4 && f.every((x) => x.id && x.text.length > 20));
    const adr = f.find((x) => x.id === 'F1'), nor = f.find((x) => x.id === 'F2');
    close(adr.factor, 1000 / 1800, 1e-9); close(nor.factor, 0.5, 1e-9);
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
