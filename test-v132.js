'use strict';
// Тесты v1.3.2 по независимому финальному аудиту (11.12.2026): красные на v1.3.1 (46f456c), зелёные после исправлений.
// Только усиление защитных блокировок; доз, концентраций и схем не добавляется. Запуск отдельно: node test-v132.js
const assert = require('node:assert/strict');
const A = require('./antibiotics'), S3 = require('./stage3'), S5 = require('./stage5'), E = require('./electrolytes');

const P = (o = {}) => ({ kg: 0.9, gaW: 28, gaD: 0, pnaD: 1, indication: 'sepsis', hypothermia: false, cox: false, renal: 'normal', concurrentAminoglycoside: false, ...o });
const T = { infusionEnd: '2026-12-10T08:30', sampleTime: '2026-12-11T07:30', nextDoseTime: '2026-12-11T08:00' };
const IB = (o = {}) => ({ kg: 1.2, gaW: 28, gaD: 0, pnaD: 0, hsPda: true, urineMlKgH: 2, creatinine: 80, urea: 6, thrombocytopenia: false, bleeding: false, nec: false, severeInfection: false, ductDependentChd: false, pulmHtn: false, severeJaundice: false, courseNumber: 1, courseDay: 1, ageHoursAtStart: 10, ...o });
const VL = (o = {}) => ({ kg: 1.0, gaW: 28, gaD: 0, pnaD: 2, lipidEmulsionPrescribed: true, hypervitaminosis: false, hypersensitivity: false, eggSoyPeanutAllergy: false, severeLipidDisorder: false, shock: false, ...o });
const VCF = { stockConfirmed: true, stockSource: 'инструкция, серия 1, проверил фармацевт', stockProduct: S5.S5_PRODUCTS.vitalip.code, stockFormCode: S5.S5_PRODUCTS.vitalip.form, stockManufacturer: 'производитель по упаковке', stockSourceType: 'instruction' };
const IV = (o = {}) => ({ kg: 1.2, gaW: 28, gaD: 0, pnaD: 1, consentObtained: true, ivigIndicationConfirmed: true, doseNumber: 1, givenGKg24h: 0, priorAnaphylaxis: false, igaDeficiencyAntibodies: false, ...o });
const MG = (o = {}) => ({ kg: 3, gaW: 30, gaD: 0, pnaD: 3, scenario: 'correction', indication: 'hypomagnesaemia', heartBlock: false, myocardialDamage: false, renalImpairment: false, ...o });
const MGP = (o = {}) => ({ patient: MG(), scheme: 'anmf', mmol: 0.45, finalVolumeMl: 10, infusionMin: 30, timesPerDay: 1, prevMmolKg24h: 0, product: { saltMgMl: 493, form: 'heptahydrate', fromInstruction: true }, dailyFluidLimitMl: 400, otherInfusionsMlDay: 100, ...o });

function run(test) {
  test('v1.3.2 G18 (AUD-01): гипотермия не укорачивает интервал гентамицина при ПМВ <30+0 — блок', () => {
    assert.equal(A.abxPlan('genta', P()).schemes.anmf.options[0].intervalH, 48);
    const s = A.abxPlan('genta', P({ hypothermia: true })).schemes.anmf;
    assert.equal(s.status, 'blocked'); assert.equal(s.options.length, 0); assert.match(s.reason, /G18/);
    // ПМВ 30–34+6: базовый 36 ч, правило 36 ч его не укорачивает — интервал 36 ч
    const s2 = A.abxPlan('genta', P({ gaW: 32, kg: 1.6, hypothermia: true })).schemes.anmf;
    assert.ok(['ok', 'provisional'].includes(s2.status), s2.status); assert.equal(s2.options[0].intervalH, 36);
    // ПМВ ≥35: 24 → 36 ч (удлинение) — как прежде
    const s3 = A.abxPlan('genta', P({ gaW: 39, kg: 3.4, hypothermia: true })).schemes.anmf;
    assert.equal(s3.options[0].intervalH, 36);
    assert.equal(A.abxPrep('genta', 4.5, { patient: P({ hypothermia: true }), scheme: 'anmf', route: 'iv', infusionMin: 30 }).blocked !== undefined, true);
  });
  test('v1.3.2 G19 (AUD-06): остаточная концентрация «перед 1-й дозой» — неверный ввод', () => {
    for (const id of ['genta', 'amik']) {
      const r = A.abxTdm(id, { patient: P({ pnaD: 3 }), type: 'trough', typeConfirmed: true, value: 1.0, doseNumber: 1, doseNumberKind: 'upcoming', ...T });
      assert.equal(r.status, 'invalid', id); assert.match(r.note, /G19/, id);
      const ok = A.abxTdm(id, { patient: P({ pnaD: 3 }), type: 'trough', typeConfirmed: true, value: 1.0, doseNumber: 2, doseNumberKind: 'upcoming', ...T });
      assert.equal(ok.status, 'ok', id);
    }
  });
  test('v1.3.2 G20 (AUD-03): магний — суточная сумма и число введений проверяются', () => {
    assert.ok(!E.elyPrep('mg', MGP()).blocked);
    assert.match(E.elyPrep('mg', MGP({ timesPerDay: 24 })).blocked, /G20/);
    assert.match(E.elyPrep('mg', MGP({ prevMmolKg24h: 2 })).blocked, /G20/);
    assert.match(E.elyPrep('mg', MGP({ prevMmolKg24h: undefined })).blocked, /24 ч/);
    assert.ok(!E.elyPrep('mg', MGP({ timesPerDay: 3, mmol: 0.6 })).blocked); // 0,2 ммоль/кг × 3 = 0,6 — на пределе
    assert.match(E.elyPrep('mg', MGP({ timesPerDay: 3, prevMmolKg24h: 0.1, mmol: 0.6 })).blocked, /G20/);
  });
  test('v1.3.2 G21 (AUD-07): повторный курс ибупрофена невозможно рано — блок', () => {
    const s = S3.s3Plan('ibu', IB({ courseNumber: 2, ageHoursAtStart: 10, pdaReassessed: true })).schemes.anmf;
    assert.equal(s.status, 'blocked'); assert.match(s.reason, /G21/);
    const s3 = S3.s3Plan('ibu', IB({ courseNumber: 3, pnaD: 3, ageHoursAtStart: 80, pdaReassessed: true })).schemes.anmf;
    assert.equal(s3.status, 'blocked'); assert.match(s3.reason, /G21/);
    const ok = S3.s3Plan('ibu', IB({ courseNumber: 2, pnaD: 3, ageHoursAtStart: 80, pdaReassessed: true })).schemes.anmf;
    assert.notEqual(ok.status, 'blocked', ok.reason);
  });
  test('v1.3.2 G22 (AUD-08): Виталипид — объём только после подтверждения продукта и формы', () => {
    const r = S5.s5Prep('vitalip', 4, { patient: VL(), scheme: 'anmf' });
    assert.ok(r.blocked); assert.match(r.blocked, /S85|S93/);
    assert.ok(S5.s5Prep('vitalip', 4, { patient: VL(), scheme: 'anmf', ...VCF, stockProduct: 'vitalipid-n-adult' }).blocked);
    const ok = S5.s5Prep('vitalip', 4, { patient: VL(), scheme: 'anmf', ...VCF });
    assert.ok(!ok.blocked, ok.blocked); assert.equal(ok.volumeMl, 4); assert.equal(ok.confirmedProduct.code, 'vitalipid-n-infant');
  });
  test('v1.3.2 G23 (AUD-09): Виталипид — аллергия на белок яиц/сои/арахиса, тяжёлое нарушение обмена липидов, шок', () => {
    for (const k of ['eggSoyPeanutAllergy', 'severeLipidDisorder', 'shock']) {
      const pl = S5.s5Plan('vitalip', VL({ [k]: undefined })); assert.ok(pl.missing.includes(k), k);
      const s = S5.s5Plan('vitalip', VL({ [k]: true })).schemes;
      assert.equal(s.kz.status, 'contraindicated', k); assert.equal(s.anmf.status, 'contraindicated', k);
    }
  });
  test('v1.3.2 G24 (AUD-16): Иммунорел — селективный дефицит IgA с антителами', () => {
    assert.ok(S5.s5Plan('ivig', IV({ igaDeficiencyAntibodies: undefined })).missing.includes('igaDeficiencyAntibodies'));
    const s = S5.s5Plan('ivig', IV({ igaDeficiencyAntibodies: true })).schemes;
    assert.equal(s.kz.status, 'contraindicated'); assert.equal(s.anmf.status, 'contraindicated');
    assert.notEqual(S5.s5Plan('ivig', IV()).schemes.kz.status, 'contraindicated');
  });
  test('v1.3.2: записи реестра G18–G25 есть, clinicalReady:false', () => {
    const all = A.ABX_ISSUES.concat(S3.S3_ISSUES, E.ELY_ISSUES, S5.S5_ISSUES).map((x) => x.id);
    for (const g of ['G18', 'G19', 'G20', 'G21', 'G22', 'G23', 'G24', 'G25']) assert.ok(all.includes(g), g);
    assert.equal(A.abxPlan('genta', P()).clinicalReady, false);
  });
}
module.exports = { run };
if (require.main === module) {
  let pass = 0, fail = 0;
  run((name, fn) => { try { fn(); pass++; console.log('PASS', name); } catch (e) { fail++; console.log('FAIL', name, '\n   ', e.message.split('\n')[0]); } });
  console.log(`\n${pass} passed, ${fail} failed`); process.exitCode = fail ? 1 : 0;
}
