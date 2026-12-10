'use strict';
// Тесты этапа 4: электролиты и инфузионные растворы. Запуск отдельно: node test-electrolytes.js
const assert = require('node:assert/strict');
const { ELY_IDS, ELY_ISSUES, elyConv, elyPlan, elyPrep, elyPnCheck, elyCheck } = require('./electrolytes');

const B = (o = {}) => ({ kg: 3, gaW: 30, gaD: 0, pnaD: 3, scenario: 'correction', ...o });
const K = (o = {}) => B({ serumK: 2.8, ecgChanges: false, hyperkalaemia: false, oliguriaAzotaemia: false, heartBlockOrVf: false, acuteDehydration: false, otherKContra: false, urineOutputOk: true, fluidContainsK: false, ...o });
const CA = (o = {}) => B({ indication: 'hypocalcaemia', hrBpm: 140, centralLine: true, renalCardiacImpairment: false, bicarbSameLine: false, cardiacArrest: false, given24hMmolKg: 0, ...o });
const MG = (o = {}) => B({ indication: 'hypomagnesaemia', heartBlock: false, myocardialDamage: false, renalImpairment: false, ...o });
const NA = (o = {}) => B({ renalOliguria: false, cardiacFailureOrOedema: false, ...o });
const GL = (o = {}) => B({ symptomatic: true, glucoseMmol: 1.8, ...o });
const mk = { kcl: K, cagl: CA, mg: MG, nacl: NA, glu10: GL };
const PRODK = { saltMgMl: 74.551, form: 'kcl', fromInstruction: true }; // 1 ммоль/мл

function run(test, close) {
  test('этап 4: пустые и неверные входы — расчёта нет, clinicalReady:false везде', () => {
    for (const id of ELY_IDS) {
      const inc = elyPlan(id, {}); assert.equal(inc.inputStatus, 'incomplete'); assert.equal(inc.clinicalReady, false);
      for (const s of ['kz', 'anmf']) { assert.equal(inc.schemes[s].status, 'none'); assert.equal(inc.schemes[s].options.length, 0); }
      const ok = elyPlan(id, mk[id]()); assert.equal(ok.inputStatus, 'ok');
      for (const s of ['kz', 'anmf']) { assert.equal(ok.schemes[s].clinicalReady, false); for (const o of ok.schemes[s].options) assert.equal(o.clinicalReady, false); }
      for (const bad of [{ kg: NaN }, { kg: 3000 }, { gaW: 21 }, { pnaD: 1.5 }]) assert.equal(elyPlan(id, mk[id](bad)).inputStatus, 'invalid');
    }
    assert.throws(() => elyPlan('xx', {}));
  });
  test('этап 4: конвертер — соль/элемент, мг, ммоль, мЭкв строго раздельно', () => {
    const k = elyConv('kcl', { unit: 'mgSalt', value: 74.551 }); close(k.mmol, 1, 1e-9); close(k.mEq, 1, 1e-9); close(k.mgElem, 39.0983, 1e-6);
    const c = elyConv('cagl', { unit: 'mmol', value: 1, form: 'anhydrous' }); close(c.mEq, 2, 1e-9); close(c.mgElem, 40.078, 1e-6); close(c.mgSalt, 430.372, 1e-6);
    assert.ok(elyConv('cagl', { unit: 'mgSalt', value: 100 }).blocked); // форма не выбрана
    const m = elyConv('mg', { unit: 'mgSalt', value: 1000, form: 'heptahydrate' }); close(m.mmol, 4.0575, 1e-3); close(m.mgElem, 98.6, 0.2);
    assert.ok(elyConv('mg', { unit: 'mg', value: 1 }).blocked); assert.ok(elyConv('kcl', { unit: 'mmol', value: -1 }).blocked); assert.ok(elyConv('glu10', { unit: 'mmol', value: 1 }).blocked);
  });
  test('этап 4: KCl болюс не рассчитывается, концентрация без инструкции мл не выдаёт', () => {
    const p = K(); const base = { patient: p, scheme: 'anmf', mmol: 9, finalVolumeMl: 100, infusionMin: 1440 };
    assert.match(elyPrep('kcl', { ...base, administration: 'bolus' }).blocked, /болюс/);
    assert.match(elyPrep('kcl', base).blocked, /не подтверждена/);
    assert.match(elyPrep('kcl', { ...base, product: { saltMgMl: 40, form: 'kcl' } }).blocked, /не подтверждена/);
  });
  test('этап 4: KCl ANMF — коррекция лёгкая, критическая (врач, ЭКГ), K≥3,5 вне показания, противопоказания', () => {
    const a = (p) => elyPlan('kcl', p).schemes.anmf;
    assert.equal(a(K()).status, 'provisional'); close(a(K()).options[0].mmol.lo, 6, 1e-9); close(a(K()).options[0].mmol.hi, 15, 1e-9);
    assert.equal(a(K({ serumK: 3.6 })).status, 'not-applicable');
    const cr = a(K({ serumK: 1.2 })); assert.equal(cr.requiresDoctorDecision, true); assert.equal(cr.options.length, 2);
    for (const k of ['hyperkalaemia', 'oliguriaAzotaemia', 'heartBlockOrVf', 'acuteDehydration', 'otherKContra']) assert.equal(a(K({ [k]: true })).status, 'contraindicated', k);
    assert.equal(a(K({ urineOutputOk: false })).status, 'contraindicated'); assert.equal(a(K({ fluidContainsK: true })).status, 'contraindicated');
    assert.equal(elyPlan('kcl', K({ hyperkalaemia: true })).schemes.kz.status, 'nodata'); // коррекции в РК нет
  });
  test('этап 4: KCl расчёт мл — предел 40 ммоль/л периферически, критическая — ЭКГ, не глюкоза', () => {
    const p = K();
    const r = elyPrep('kcl', { patient: p, scheme: 'anmf', mmol: 9, finalVolumeMl: 300, infusionMin: 1440, product: PRODK, optionIndex: undefined });
    assert.equal(r.clinicalReady, false); close(r.stockMl, 9, 1e-9); close(r.finalConcMmolL, 30, 1e-9); close(r.rateMlH, 12.5, 1e-9); close(r.mgElem, 9 * 39.0983, 1e-6);
    assert.match(elyPrep('kcl', { patient: p, scheme: 'anmf', mmol: 9, finalVolumeMl: 100, infusionMin: 1440, product: PRODK }).blocked, /выше допустимой/);
    assert.match(elyPrep('kcl', { patient: p, scheme: 'anmf', mmol: 4, finalVolumeMl: 300, infusionMin: 1440, product: PRODK }).blocked, /вне варианта/);
    const pc = K({ serumK: 1.2 });
    assert.match(elyPrep('kcl', { patient: pc, scheme: 'anmf', optionIndex: 0, mmol: 1.5, finalVolumeMl: 50, infusionMin: 60, product: PRODK }).blocked, /ЭКГ|выше допустимой|скорость/);
    assert.match(elyPrep('kcl', { patient: pc, scheme: 'anmf', optionIndex: 0, mmol: 1.5, finalVolumeMl: 50, infusionMin: 120, product: PRODK, ecgMonitoring: true, diluent: 'glucose', central: true }).blocked, /глюкоз/);
    const ok = elyPrep('kcl', { patient: pc, scheme: 'anmf', optionIndex: 0, mmol: 1.5, finalVolumeMl: 50, infusionMin: 120, product: PRODK, ecgMonitoring: true, central: true }); assert.ok(!ok.blocked, ok.blocked);
  });
  test('этап 4: кальций — ммоль на кг, ЧСС<100, бикарбонат, суточный максимум, мл только по форме соли', () => {
    const a = (p) => elyPlan('cagl', p).schemes.anmf;
    assert.equal(a(CA()).status, 'ok'); close(a(CA()).options[0].mmol.lo, 0.45, 1e-9);
    assert.equal(a(CA({ hrBpm: 90 })).status, 'blocked'); assert.equal(a(CA({ bicarbSameLine: true })).status, 'contraindicated'); assert.equal(a(CA({ cardiacArrest: true })).status, 'contraindicated');
    assert.equal(a(CA({ centralLine: false })).status, 'provisional'); assert.equal(a(CA({ indication: 'exchange' })).options[0].mmolPerKg.lo, 0.23);
    const base = { patient: CA(), scheme: 'anmf', mmol: 0.45, finalVolumeMl: 4.5, infusionMin: 30 };
    assert.match(elyPrep('cagl', base).blocked, /не подтверждена/);
    assert.match(elyPrep('cagl', { ...base, product: { saltMgMl: 100, fromInstruction: true } }).blocked, /форма/);
    const r = elyPrep('cagl', { ...base, product: { saltMgMl: 100, form: 'monohydrate', fromInstruction: true } }); assert.ok(!r.blocked, r.blocked); close(r.stockMl, 0.45 / (100 / 448.387), 1e-9); close(r.finalConcMmolMl, 0.1, 1e-9);
    assert.match(elyPrep('cagl', { ...base, patient: CA({ given24hMmolKg: 2.95 }), product: { saltMgMl: 100, form: 'monohydrate', fromInstruction: true } }).blocked, /суточная сумма/);
    assert.match(elyPrep('cagl', { ...base, infusionMin: 5, product: { saltMgMl: 100, form: 'monohydrate', fromInstruction: true } }).blocked, /быстрое/);
    assert.equal(elyPlan('cagl', CA()).schemes.kz.status, 'nodata');
  });
  test('этап 4: магний — элементарный Mg, противопоказания, РК без пересчёта мг', () => {
    const a = (p, s = 'anmf') => elyPlan('mg', p).schemes[s];
    assert.equal(a(MG()).status, 'ok'); close(a(MG()).options[0].mmol.lo, 0.3, 1e-9); close(a(MG()).options[0].mgElem.hi, 0.6 * 24.305, 1e-9);
    assert.equal(a(MG({ heartBlock: true })).status, 'contraindicated'); assert.equal(a(MG({ myocardialDamage: true }), 'kz').status, 'contraindicated');
    assert.equal(a(MG({ renalImpairment: true })).status, 'provisional');
    assert.equal(a(MG(), 'kz').status, 'nodata');
    const m = (o) => B({ scenario: 'maintenance', heartBlock: false, myocardialDamage: false, renalImpairment: false, ...o });
    assert.equal(a(m({ group: 'term' }), 'kz').status, 'nodata'); assert.equal(a(m({ group: 'early' }), 'kz').status, 'provisional');
    const r = elyPrep('mg', { patient: MG(), scheme: 'anmf', mmol: 0.45, finalVolumeMl: 10, infusionMin: 30, product: { saltMgMl: 493, form: 'heptahydrate', fromInstruction: true } });
    assert.ok(!r.blocked, r.blocked); close(r.stockMl, 0.45 / (493 / 246.466), 1e-9); close(r.finalConcSaltMgMl, (0.45 * 246.466) / 10, 1e-9);
    assert.match(elyPrep('mg', { patient: MG(), scheme: 'anmf', mmol: 0.45, finalVolumeMl: 0.5, infusionMin: 30, product: { saltMgMl: 493, form: 'heptahydrate', fromInstruction: true } }).blocked, /200 мг\/мл/);
  });
  test('этап 4: натрия хлорид — РК по фазе и группе, масса 1,5 кг неоднозначна, ANMF просрочен → provisional', () => {
    const m = (o) => NA({ scenario: 'maintenance', phase: 'II', kg: 2, ...o });
    const k = elyPlan('nacl', m()).schemes.kz; assert.equal(k.status, 'ok'); assert.equal(k.options[0].mmolPerKg.lo, 2); assert.equal(k.options[0].mmolPerKg.hi, 5);
    assert.equal(elyPlan('nacl', m({ kg: 1.5 })).schemes.kz.status, 'ambiguous');
    assert.equal(elyPlan('nacl', m({ kg: 1.2, phase: 'III' })).schemes.kz.options[0].extHiMmolKg, 7);
    assert.equal(elyPlan('nacl', NA()).schemes.anmf.status, 'provisional'); // срок пересмотра 21/05/2026 прошёл
    close(elyPlan('nacl', NA()).schemes.anmf.options[0].mmol.lo, 10 * 3 * 0.154, 1e-9);
    assert.equal(elyPlan('nacl', NA({ renalOliguria: true })).schemes.kz.status, 'provisional');
    const r = elyPrep('nacl', { patient: NA(), scheme: 'anmf', volumeMl: 45, infusionMin: 30 }); assert.ok(!r.blocked, r.blocked); close(r.rateMlH, 90, 1e-9);
    assert.match(elyPrep('nacl', { patient: NA(), scheme: 'anmf', volumeMl: 120, infusionMin: 30 }).blocked, /вне диапазона/);
  });
  test('этап 4: глюкоза — GIR только в границах РК, болюс 200 мг/кг без пересчёта, допуск вниз', () => {
    const g = (o) => GL({ scenario: 'maintenance', ...o });
    const pl = elyPlan('glu10', g()).schemes.kz; assert.equal(pl.status, 'provisional'); assert.equal(pl.options[0].girMgKgMin.lo, 8); // недоношенный, сутки 4: целевые 8–10
    const r = elyPrep('glu10', { patient: g(), scheme: 'kz', girMgKgMin: 6, concMgMl: 100 }); close(r.rateMlH, (6 * 3 * 60) / 100, 1e-9); assert.ok(r.warnings.some((w) => /вне ориентировочного/.test(w)));
    assert.match(elyPrep('glu10', { patient: g(), scheme: 'kz', girMgKgMin: 13, concMgMl: 100 }).blocked, /максимум/);
    assert.match(elyPrep('glu10', { patient: g(), scheme: 'kz', girMgKgMin: 3, concMgMl: 100 }).blocked, /минимум/);
    assert.equal(elyPlan('glu10', GL()).schemes.kz.status, 'nodata');
    assert.equal(elyPlan('glu10', GL({ symptomatic: false })).schemes.anmf.status, 'not-applicable');
    const b = elyPrep('glu10', { patient: GL(), scheme: 'anmf', doseMg: 600 }); close(b.volumeMl, 6, 1e-9);
    assert.match(elyPrep('glu10', { patient: GL(), scheme: 'anmf', doseMg: 700 }).blocked, /вне схемы/);
  });
  test('этап 4: поступление в составе ПП — только проверка чисел врача, ядро ПП не вызывается', () => {
    const p = { kg: 2, gaW: 30, gaD: 0, pnaD: 5, phase: 'II' };
    const ok = elyPnCheck(p, { Na: { pn: 3 }, K: { pn: 2 }, Cl: { pn: 4 } }); assert.equal(ok.status, 'ok'); assert.equal(ok.clinicalReady, false); assert.equal(ok.chlorideBalance.ok, true);
    const hi = elyPnCheck(p, { Na: { pn: 4, extra: 2 }, K: { pn: 2 }, Cl: { pn: 4 } }); assert.equal(hi.items.Na.status, 'above-max'); assert.equal(hi.status, 'blocked');
    const bad = elyPnCheck(p, { Na: { pn: 3 }, K: { pn: 2 }, Cl: { pn: 1 } }); assert.equal(bad.chlorideBalance.ok, false);
    assert.ok(elyPnCheck(p, { Ca: { pn: 1 } }).blocked); // нужна группа таблицы 6
    const ca = elyPnCheck({ ...p, group: 'early' }, { Ca: { pn: 1.2, extra: 0.3 }, Mg: { pn: 0.15 } }); assert.equal(ca.items.Ca.status, 'within'); assert.equal(ca.items.Mg.status, 'within');
    assert.ok(elyPnCheck({ ...p, phase: 'IV' }, { Na: { pn: 1 } }).blocked); assert.ok(elyPnCheck(p, null).blocked);
    const d1 = elyPnCheck({ ...p, pnaD: 8, phase: 'I' }, { Na: { pn: 1 } }); assert.equal(d1.items.Na.status, 'nodata');
  });
  test('этап 4: реестр E01–E18 и проверка единицы значений', () => {
    assert.equal(ELY_ISSUES.length, 18); ELY_ISSUES.forEach((x, i) => { assert.equal(x.id, 'E' + String(i + 1).padStart(2, '0')); assert.ok(x.text.length > 20); });
    assert.deepEqual(elyCheck('kcl', null).errors, ['нет данных пациента']);
    assert.equal(elyPlan('cagl', CA({ indication: 'xx' })).inputStatus, 'invalid');
    assert.equal(elyPlan('kcl', K({ urineOutputOk: 'да' })).inputStatus, 'invalid');
  });
}
module.exports = { run };
if (require.main === module) {
  let count = 0, failed = 0;
  const test = (name, fn) => { try { fn(); count++; console.log('PASS', name); } catch (e) { failed++; console.log('FAIL', name, '\n    ', e.message.split('\n').slice(0, 3).join(' | ')); } };
  const close = (a, b, eps) => assert.ok(Math.abs(a - b) <= eps, `${a} ≠ ${b}`);
  run(test, close);
  console.log(`${count} tests passed` + (failed ? `, ${failed} FAILED` : ''));
  if (failed) process.exit(1);
}
