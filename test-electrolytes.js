'use strict';
// Тесты этапа 4: электролиты и инфузионные растворы. Запуск отдельно: node test-electrolytes.js
const assert = require('node:assert/strict');
const { ELY_IDS, ELY_ISSUES, elyConv, elyPlan, elyPrep, elyPnCheck, elyCheck } = require('./electrolytes');

const B = (o = {}) => ({ kg: 3, gaW: 30, gaD: 0, pnaD: 3, scenario: 'correction', ...o });
const K = (o = {}) => B({ serumK: 2.8, ecgChanges: false, kLabHoursAgo: 0.5, hyperkalaemia: false, oliguriaAzotaemia: false, heartBlockOrVf: false, acuteDehydration: false, otherKContra: false, urineOutputOk: true, fluidContainsK: false, ...o });
const CA = (o = {}) => B({ indication: 'hypocalcaemia', hrBpm: 140, centralLine: true, renalCardiacImpairment: false, bicarbSameLine: false, cardiacArrest: false, given24hMmolKg: 0, ...o });
const MG = (o = {}) => B({ indication: 'hypomagnesaemia', heartBlock: false, myocardialDamage: false, renalImpairment: false, ...o });
const NA = (o = {}) => B({ renalOliguria: false, cardiacFailureOrOedema: false, hypovolaemiaConfirmed: true, prevBolusMlKg: 0, ...o });
const GL = (o = {}) => B({ gaW: 36, symptomatic: true, glucoseMmol: 1.8, ...o });
const mk = { kcl: K, cagl: CA, mg: MG, nacl: NA, glu10: GL };
const PRODK = { saltMgMl: 74.551, form: 'kcl', fromInstruction: true }; // 1 ммоль/мл
const FL = { dailyFluidLimitMl: 400, otherInfusionsMlDay: 100 }; // допустимый суточный объём и другие инфузии вводит врач
const KP = (o = {}) => ({ patient: K(), scheme: 'anmf', mmol: 9, finalVolumeMl: 300, infusionMin: 1440, product: PRODK, access: 'peripheral', diluent: 'nacl', ecgMonitoring: true, prevMmolKg24h: 0, doctorConfirmed: true, ...FL, ...o });
const CP = (o = {}) => ({ patient: CA(), scheme: 'anmf', mmol: 0.45, finalVolumeMl: 4.5, infusionMin: 30, timesPerDay: 4, product: { saltMgMl: 100, form: 'monohydrate', fromInstruction: true }, ...FL, ...o });

function run(test, close) {
  test('этап 4: пустые и неверные входы — расчёта нет, clinicalReady:false везде', () => {
    for (const id of ELY_IDS) {
      const inc = elyPlan(id, {}); assert.equal(inc.inputStatus, 'incomplete'); assert.equal(inc.clinicalReady, false);
      for (const s of ['kz', 'anmf']) { assert.equal(inc.schemes[s].status, 'none'); assert.equal(inc.schemes[s].options.length, 0); }
      const ok = elyPlan(id, mk[id]()); assert.equal(ok.inputStatus, 'ok', id + ok.missing);
      for (const s of ['kz', 'anmf']) { assert.equal(ok.schemes[s].clinicalReady, false); for (const o of ok.schemes[s].options) assert.equal(o.clinicalReady, false); }
      for (const bad of [{ kg: NaN }, { kg: 3000 }, { gaW: 21 }, { pnaD: 1.5 }]) assert.equal(elyPlan(id, mk[id](bad)).inputStatus, 'invalid');
    }
    assert.throws(() => elyPlan('xx', {}));
  });
  test('этап 4: конвертер — соль/элемент, мг, ммоль, мЭкв строго раздельно; E26 конечность результатов', () => {
    const k = elyConv('kcl', { unit: 'mgSalt', value: 74.551 }); close(k.mmol, 1, 1e-9); close(k.mEq, 1, 1e-9); close(k.mgElem, 39.0983, 1e-6);
    const c = elyConv('cagl', { unit: 'mmol', value: 1, form: 'anhydrous' }); close(c.mEq, 2, 1e-9); close(c.mgElem, 40.078, 1e-6); close(c.mgSalt, 430.372, 1e-6);
    assert.ok(elyConv('cagl', { unit: 'mgSalt', value: 100 }).blocked);
    const m = elyConv('mg', { unit: 'mgSalt', value: 1000, form: 'heptahydrate' }); close(m.mmol, 4.0575, 1e-3); close(m.mgElem, 98.6, 0.2);
    assert.ok(elyConv('mg', { unit: 'mg', value: 1 }).blocked); assert.ok(elyConv('kcl', { unit: 'mmol', value: -1 }).blocked); assert.ok(elyConv('glu10', { unit: 'mmol', value: 1 }).blocked);
    assert.match(elyConv('kcl', { unit: 'mmol', value: Number.MAX_VALUE }).blocked, /не конечное/);
    assert.match(elyConv('kcl', { unit: 'mgSalt', value: Infinity }).blocked, /конечное/);
  });
  test('этап 4: KCl болюс не рассчитывается, концентрация без инструкции мл не выдаёт', () => {
    assert.match(elyPrep('kcl', KP({ administration: 'bolus' })).blocked, /болюс/);
    assert.match(elyPrep('kcl', KP({ product: undefined })).blocked, /не подтверждена/);
    assert.match(elyPrep('kcl', KP({ product: { saltMgMl: 40, form: 'kcl' } })).blocked, /не подтверждена/);
  });
  test('этап 4: KCl ANMF — коррекция, критическая (врач, ЭКГ, давность анализа), K≥3,5, противопоказания, поддерживающая по Evidence (E05)', () => {
    const a = (p) => elyPlan('kcl', p).schemes.anmf;
    assert.equal(a(K()).status, 'provisional'); close(a(K()).options[0].mmol.lo, 6, 1e-9); close(a(K()).options[0].mmol.hi, 15, 1e-9);
    assert.equal(a(K({ serumK: 3.6 })).status, 'not-applicable');
    const cr = a(K({ serumK: 1.2 })); assert.equal(cr.requiresDoctorDecision, true); assert.equal(cr.options.length, 2);
    assert.equal(a(K({ serumK: 1.2, kLabHoursAgo: 3 })).status, 'blocked');
    for (const k of ['hyperkalaemia', 'oliguriaAzotaemia', 'heartBlockOrVf', 'acuteDehydration', 'otherKContra']) assert.equal(a(K({ [k]: true })).status, 'contraindicated', k);
    assert.equal(a(K({ urineOutputOk: false })).status, 'contraindicated'); assert.equal(a(K({ fluidContainsK: true })).status, 'contraindicated');
    assert.equal(elyPlan('kcl', K({ hyperkalaemia: true })).schemes.kz.status, 'contraindicated'); // запреты для любой схемы
    assert.equal(elyPlan('kcl', K()).schemes.kz.status, 'nodata');
    const m = (o) => a(K({ scenario: 'maintenance', phase: 'III', ...o }));
    assert.deepEqual([m({ kg: 1.2 }).options[0].mmolPerKg.lo, m({ kg: 1.2 }).options[0].mmolPerKg.hi], [2, 5]);
    assert.deepEqual([m({ kg: 1.5 }).options[0].mmolPerKg.lo, m({ kg: 1.5 }).options[0].mmolPerKg.hi], [1.5, 3]);
    assert.deepEqual([m({ phase: 'I' }).options[0].mmolPerKg.lo, m({ phase: 'I' }).options[0].mmolPerKg.hi], [0, 3]);
    assert.deepEqual([m({ phase: 'II' }).options[0].mmolPerKg.lo, m({ phase: 'II' }).options[0].mmolPerKg.hi], [1, 3]);
    assert.equal(m({ hyperkalaemia: true }).status, 'contraindicated');
  });
  test('этап 4: KCl расчёт мл — 40 ммоль/л периферически, подтверждения E24, суточная доза только суточной инфузией E20', () => {
    const r = elyPrep('kcl', KP({ optionIndex: undefined })); assert.ok(!r.blocked, r.blocked);
    assert.equal(r.clinicalReady, false); close(r.stockMl, 9, 1e-9); close(r.finalConcMmolL, 30, 1e-9); close(r.rateMlH, 12.5, 1e-9); close(r.mgElem, 9 * 39.0983, 1e-6); close(r.dayVolumeMl, 300, 1e-9);
    assert.match(elyPrep('kcl', KP({ finalVolumeMl: 100 })).blocked, /выше 40/);
    assert.match(elyPrep('kcl', KP({ mmol: 4 })).blocked, /ниже варианта/);
    assert.match(elyPrep('kcl', KP({ infusionMin: 5 })).blocked, /непрерывная суточная/); // короткая инфузия суточной дозы
    assert.match(elyPrep('kcl', KP({ infusionMin: 0.001 })).blocked, /непрерывная суточная/);
    for (const [k, re] of [['access', /доступ/], ['diluent', /растворител/], ['ecgMonitoring', /мониторинг/], ['prevMmolKg24h', /24 ч/], ['dailyFluidLimitMl', /суточный объём/], ['otherInfusionsMlDay', /других инфузий/]]) assert.match(elyPrep('kcl', KP({ [k]: undefined })).blocked, re, k);
    assert.match(elyPrep('kcl', KP({ doctorConfirmed: false, patient: K({ serumK: 1.2 }), optionIndex: 0, mmol: 1.5, finalVolumeMl: 50, infusionMin: 60, timesPerDay: 1 })).blocked, /решения врача|doctorConfirmed/);
    assert.match(elyPrep('kcl', KP({ prevMmolKg24h: 4 })).blocked, /суточная сумма/);
    const pc = K({ serumK: 1.2 }), cr = (o) => elyPrep('kcl', KP({ patient: pc, optionIndex: 0, mmol: 1.5, finalVolumeMl: 50, infusionMin: 120, timesPerDay: 1, ...o }));
    assert.match(cr({ timesPerDay: 24 }).blocked, /один эпизод/); assert.match(cr({ timesPerDay: 2 }).blocked, /один эпизод/); // E29
    assert.match(cr({ ecgMonitoring: false }).blocked, /ЭКГ/);
    assert.match(cr({ diluent: 'glucose' }).blocked, /глюкоз/);
    assert.ok(!cr({}).blocked, cr({}).blocked); // 1,5 ммоль/50 мл = 30 ммоль/л ≤ 40
    assert.match(cr({ finalVolumeMl: 20 }).blocked, /выше допустимой 40/); // 75 ммоль/л периферически
    assert.ok(!cr({ access: 'central', finalVolumeMl: 3, infusionMin: 60 }).blocked);
    assert.match(elyPrep('kcl', KP({ finalVolumeMl: 500, dailyFluidLimitMl: 400 })).blocked, /превышает допустимый/); // E19
    assert.match(elyPrep('kcl', KP({ finalVolumeMl: 1e6, mmol: 9 })).blocked, /превышает допустимый/);
    assert.match(elyPrep('kcl', KP({ mmol: Number.MAX_VALUE })).blocked, /.+/);
    const nc = elyPrep('kcl', { ...KP(), patient: K({ serumK: 1.2 }), optionIndex: 0, mmol: 1.5, finalVolumeMl: 20, infusionMin: 60, timesPerDay: 1 }); assert.match(nc.blocked, /выше допустимой/);
  });
  test('этап 4: кальций — суточная доза не разовая, ЧСС<100 для любой схемы, бикарбонат, мл только по форме, объём жидкости', () => {
    const a = (p, s = 'anmf') => elyPlan('cagl', p).schemes[s];
    assert.equal(a(CA()).status, 'ok'); close(a(CA()).options[0].mmol.lo, 0.45, 1e-9);
    for (const s of ['anmf', 'kz']) { assert.equal(a(CA({ hrBpm: 90 }), s).status, 'blocked', s); assert.equal(a(CA({ bicarbSameLine: true }), s).status, 'contraindicated', s); assert.equal(a(CA({ cardiacArrest: true }), s).status, 'contraindicated', s); }
    assert.equal(a(CA({ centralLine: false })).status, 'provisional'); assert.equal(a(CA({ indication: 'exchange' })).options[0].mmolPerKg.lo, 0.23);
    assert.match(elyPrep('cagl', CP({ product: undefined })).blocked, /не подтверждена/);
    assert.match(elyPrep('cagl', CP({ product: { saltMgMl: 100, fromInstruction: true } })).blocked, /форма/);
    const r = elyPrep('cagl', CP()); assert.ok(!r.blocked, r.blocked); close(r.stockMl, 0.45 / (100 / 448.387), 1e-9); close(r.finalConcMmolMl, 0.1, 1e-9); close(r.dayVolumeMl, 18, 1e-9);
    assert.match(elyPrep('cagl', CP({ patient: CA({ given24hMmolKg: 2.95 }) })).blocked, /суточная сумма/);
    assert.match(elyPrep('cagl', CP({ infusionMin: 5 })).blocked, /быстрое/);
    assert.match(elyPrep('cagl', CP({ timesPerDay: undefined })).blocked, /число введений/);
    assert.match(elyPrep('cagl', CP({ timesPerDay: 6, finalVolumeMl: 70, dailyFluidLimitMl: 400 })).blocked, /превышает допустимый|выше 0,1/);
    const m = (o) => CA({ scenario: 'maintenance', group: 'early', ...o });
    const mp = (o) => elyPrep('cagl', CP({ patient: m(), scheme: 'kz', mmol: 3, finalVolumeMl: 30, ...o }));
    assert.equal(a(m(), 'kz').status, 'ok'); assert.equal(a(m(), 'kz').options[0].perDay, true);
    assert.match(mp({ infusionMin: 0.001 }).blocked, /непрерывная суточная/); assert.match(mp({ infusionMin: 30 }).blocked, /непрерывная суточная/);
    const ok = mp({ infusionMin: 1440 }); assert.ok(!ok.blocked, ok.blocked); close(ok.rateMlH, 30 / 24, 1e-9);
    assert.equal(a(CA(), 'kz').status, 'nodata');
  });
  test('этап 4: магний — элементарный Mg, противопоказания, РК без пересчёта мг', () => {
    const a = (p, s = 'anmf') => elyPlan('mg', p).schemes[s];
    assert.equal(a(MG()).status, 'ok'); close(a(MG()).options[0].mmol.lo, 0.3, 1e-9); close(a(MG()).options[0].mgElem.hi, 0.6 * 24.305, 1e-9);
    assert.equal(a(MG({ heartBlock: true })).status, 'contraindicated'); assert.equal(a(MG({ myocardialDamage: true }), 'kz').status, 'contraindicated');
    assert.equal(a(MG({ renalImpairment: true })).status, 'provisional'); assert.equal(a(MG(), 'kz').status, 'nodata');
    const m = (o) => B({ scenario: 'maintenance', heartBlock: false, myocardialDamage: false, renalImpairment: false, ...o });
    assert.equal(a(m({ group: 'term' }), 'kz').status, 'nodata'); assert.equal(a(m({ group: 'early' }), 'kz').status, 'provisional');
    const P = (o) => ({ patient: MG(), scheme: 'anmf', mmol: 0.45, finalVolumeMl: 10, infusionMin: 30, timesPerDay: 1, prevMmolKg24h: 0, product: { saltMgMl: 493, form: 'heptahydrate', fromInstruction: true }, ...FL, ...o });
    const r = elyPrep('mg', P()); assert.ok(!r.blocked, r.blocked); close(r.stockMl, 0.45 / (493 / 246.466), 1e-9);
    assert.match(elyPrep('mg', P({ finalVolumeMl: 0.5 })).blocked, /200 мг\/мл/);
    assert.match(elyPrep('mg', P({ patient: m({ group: 'early' }), scheme: 'kz', mmol: 0.3, infusionMin: 5 })).blocked, /непрерывная суточная/);
  });
  test('этап 4: NaCl — РК по фазе и группе, масса 1,5 кг, E21: подтверждение гиповолемии, без числовой скорости болюса, суточная только суточной инфузией', () => {
    const m = (o) => NA({ scenario: 'maintenance', phase: 'II', kg: 2, ...o });
    const k = elyPlan('nacl', m()).schemes.kz; assert.equal(k.status, 'ok'); assert.equal(k.options[0].mmolPerKg.lo, 2); assert.equal(k.options[0].mmolPerKg.hi, 5);
    assert.equal(elyPlan('nacl', m({ kg: 1.5 })).schemes.kz.status, 'ambiguous'); assert.equal(elyPlan('nacl', m({ kg: 1.2, phase: 'III' })).schemes.kz.options[0].extHiMmolKg, 7);
    assert.equal(elyPlan('nacl', NA()).schemes.anmf.status, 'provisional'); close(elyPlan('nacl', NA()).schemes.anmf.options[0].mmol.lo, 10 * 3 * 0.154, 1e-9);
    assert.equal(elyPlan('nacl', NA({ hypovolaemiaConfirmed: false })).schemes.anmf.status, 'not-applicable');
    const pb = elyPlan('nacl', NA({ prevBolusMlKg: 20 })).schemes.kz; assert.equal(pb.requiresDoctorDecision, true); assert.equal(pb.status, 'provisional');
    assert.equal(elyPlan('nacl', NA({ renalOliguria: true })).schemes.kz.status, 'provisional');
    const P = (o) => ({ patient: NA(), scheme: 'anmf', volumeMl: 45, doctorConfirmed: true, ...FL, ...o });
    const r = elyPrep('nacl', P()); assert.ok(!r.blocked, r.blocked); assert.equal(r.rateMlH, undefined); assert.match(r.rateNote, /не задана/);
    assert.match(elyPrep('nacl', P({ volumeMl: 120 })).blocked, /вне диапазона/); assert.match(elyPrep('nacl', P({ volumeMl: 45, dailyFluidLimitMl: 100 })).blocked, /превышает допустимый/);
    assert.match(elyPrep('nacl', P({ patient: NA({ prevBolusMlKg: 20 }), doctorConfirmed: false })).blocked, /решения врача/); assert.ok(!elyPrep('nacl', P({ patient: NA({ prevBolusMlKg: 20 }) })).blocked);
    const mp = (o) => elyPrep('nacl', { patient: m(), scheme: 'kz', mmol: 8, ...FL, ...o });
    assert.match(mp({ infusionMin: 1 }).blocked, /суточная/); assert.ok(!mp({ infusionMin: 1440 }).blocked);
  });
  test('этап 4: глюкоза — GIR, подтверждения E23, популяция и согласованность симптомов E22', () => {
    const g = (o) => GL({ scenario: 'maintenance', gaW: 30, ...o });
    const pl = elyPlan('glu10', g()).schemes.kz; assert.equal(pl.status, 'provisional'); assert.equal(pl.options[0].girMgKgMin.lo, 8);
    const P = (o) => ({ patient: g(), scheme: 'kz', girMgKgMin: 6, otherGirMgKgMin: 3, concMgMl: 100, concConfirmed: true, access: 'peripheral', ...FL, dailyFluidLimitMl: 600, ...o });
    const r = elyPrep('glu10', P()); assert.ok(!r.blocked, r.blocked); close(r.rateMlH, (6 * 3 * 60) / 100, 1e-9); close(r.totalGirMgKgMin, 9, 1e-9); close(r.osmolarityMosmL, 650, 1e-9);
    assert.match(elyPrep('glu10', P({ girMgKgMin: 10 })).blocked, /суммарный GIR.*максимума/);
    assert.match(elyPrep('glu10', P({ girMgKgMin: 1, otherGirMgKgMin: 1 })).blocked, /минимума/);
    for (const [k, re] of [['concConfirmed', /не подтверждена/], ['access', /доступ/], ['otherGirMgKgMin', /других источников/], ['dailyFluidLimitMl', /суточный объём/]]) assert.match(elyPrep('glu10', P({ [k]: undefined })).blocked, re, k);
    assert.match(elyPrep('glu10', P({ concMgMl: 150 })).blocked, /периферического/); assert.ok(!elyPrep('glu10', P({ concMgMl: 150, access: 'central' })).blocked);
    assert.match(elyPrep('glu10', P({ concMgMl: 1e9 })).blocked, /≤500/);
    assert.equal(elyPlan('glu10', GL()).schemes.kz.status, 'nodata');
    assert.equal(elyPlan('glu10', GL({ symptomatic: false })).schemes.anmf.status, 'not-applicable');
    assert.equal(elyPlan('glu10', GL({ gaW: 30 })).schemes.anmf.status, 'blocked'); // AAP — поздние недоношенные и доношенные
    assert.equal(elyPlan('glu10', GL({ glucoseMmol: 20 })).schemes.anmf.status, 'conflict');
    const b = (o) => elyPrep('glu10', { patient: GL(), scheme: 'anmf', doseMg: 600, concConfirmed: true, doctorConfirmed: true, ...FL, ...o }); close(b().volumeMl, 6, 1e-9);
    assert.match(b({ doseMg: 700 }).blocked, /вне схемы/); assert.match(b({ concConfirmed: undefined }).blocked, /не подтверждена/); assert.match(b({ doctorConfirmed: undefined }).blocked, /решения врача/);
    assert.match(elyPrep('glu10', { patient: GL({ glucoseMmol: 20 }), scheme: 'anmf', doseMg: 600, concConfirmed: true, ...FL }).blocked, /conflict|не выбрана/);
  });
  test('этап 4: поступление в составе ПП — E25 агрегирование статусов, пустой ввод, нули не подставляются, фаза', () => {
    const p = { kg: 2, gaW: 30, gaD: 0, pnaD: 5, phase: 'II' };
    const ok = elyPnCheck(p, { Na: { pn: 3, extra: 0 }, K: { pn: 2, extra: 0 }, Cl: { pn: 4, extra: 0 } }); assert.equal(ok.status, 'ok'); assert.equal(ok.clinicalReady, false); assert.equal(ok.chlorideBalance.ok, true);
    const hi = elyPnCheck(p, { Na: { pn: 4, extra: 2 }, K: { pn: 2, extra: 0 }, Cl: { pn: 4, extra: 0 } }); assert.equal(hi.items.Na.status, 'above-max'); assert.equal(hi.status, 'blocked');
    const bad = elyPnCheck(p, { Na: { pn: 3, extra: 0 }, K: { pn: 2, extra: 0 }, Cl: { pn: 1, extra: 0 } }); assert.equal(bad.chlorideBalance.ok, false); assert.equal(bad.status, 'provisional');
    assert.ok(elyPnCheck(p, {}).blocked); assert.ok(elyPnCheck(p, null).blocked);
    assert.match(elyPnCheck(p, { Na: { pn: 3 } }).blocked, /extra/); assert.match(elyPnCheck(p, { Na: { extra: 1 } }).blocked, /оба числа/);
    assert.ok(elyPnCheck(p, { Ca: { pn: 1, extra: 0 } }).blocked);
    const ca = elyPnCheck({ ...p, group: 'early' }, { Ca: { pn: 1.2, extra: 0.3 }, Mg: { pn: 0.15, extra: 0 } }); assert.equal(ca.items.Ca.status, 'within'); assert.equal(ca.items.Mg.status, 'within');
    assert.ok(elyPnCheck({ ...p, phase: 'IV' }, { Na: { pn: 1, extra: 0 } }).blocked);
    const d1 = elyPnCheck({ ...p, pnaD: 8, phase: 'I' }, { Na: { pn: 1, extra: 0 } }); assert.equal(d1.items.Na.status, 'nodata'); assert.equal(d1.status, 'incomplete');
    const am = elyPnCheck({ ...p, kg: 1.5 }, { Na: { pn: 3, extra: 0 } }); assert.equal(am.status, 'ambiguous');
    const e = elyPnCheck({ ...p, phase: 'II', pnaD: 0 }, { Na: { pn: 3, extra: 0 } }); assert.ok(e.warnings.some((w) => /E27/.test(w)));
    assert.ok(elyPnCheck(p, { Na: { pn: Infinity, extra: 0 } }).blocked);
  });
  test('этап 4: реестр E01–E28, G11 и проверка единицы значений', () => {
    assert.equal(ELY_ISSUES.length, 33); ELY_ISSUES.forEach((x, i) => { assert.equal(x.id, i < 28 ? 'E' + String(i + 1).padStart(2, '0') : ['G11', 'G20', 'G25', 'G26', 'G27'][i - 28]); assert.ok(x.text.length > 20); });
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
