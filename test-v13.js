'use strict';
// Тесты исследовательской версии v1.3: красные на baseline (drug-module-research-v1.2.2), зелёные после исправлений.
// Дефекты G8–G17, S85/S93 (подтверждение формы и концентрации), АМГ-2 (два аминогликозида). Запуск отдельно: node test-v13.js
// Эталоны не подгоняются под результат программы: ожидания взяты из согласованного плана docs/correction-plan-v1.3.md.
const assert = require('node:assert/strict');
const S3 = require('./stage3'), S5 = require('./stage5'), E = require('./electrolytes'), A = require('./antibiotics');
const { s3Plan, s3Prep } = S3, { s5Plan, s5Prep } = S5, { elyPrep } = E, { abxPlan, abxTdm, abxPrep } = A;

// ── этап 5
const B5 = (o = {}) => ({ kg: 1.2, gaW: 28, gaD: 0, pnaD: 20, ...o });
const safe = { severeHypoK: false, severeHypoNa: false, hypovolaemia: false, hypotension: false, severeJaundice: false, hypersensitivity: false };
const mk5 = {
  vitk: (o) => B5({ birthKg: 2, indication: 'prophylaxis', route: 'im', givenMg24h: 0, prophylaxisGiven: false, ...o }),
  vitalip: (o) => B5({ lipidEmulsionPrescribed: true, hypervitaminosis: false, hypersensitivity: false, eggSoyPeanutAllergy: false, severeLipidDisorder: false, shock: false, ...o }),
  vite: (o) => B5({ route: 'oral', ...o }),
  iron: (o) => B5({ indication: 'prophylaxis', ferritin: 100, multipleTransfusions: false, transfusionLast7d: false, birthKg: 1.2, dietIronKnown: true, dietIronMgKgDay: 0, ...o }),
  furo: (o) => B5({ indication: 'other', route: 'iv', mode: 'bolus', firstDose: true, ...safe, ...o }),
  ivig: (o) => B5({ pnaD: 1, consentObtained: true, ivigIndicationConfirmed: true, doseNumber: 1, givenGKg24h: 0, priorAnaphylaxis: false, igaDeficiencyAntibodies: false, ...o }),
  amphol: (o) => B5({ formLipidComplex: true, ampIndicationConfirmed: true, candidiasisSite: 'systemic', renalFunctionChecked: true, monitoringPlanned: true, ...o }),
  ganc: (o) => B5({ kg: 2.5, birthKg: 2.4, cmvForm: 'congenital', gaW: 36, anc: 2, platelets: 150, hbGL: 150, hypersensitivity: false, symptomatic: true, cmvIndicationConfirmed: true, cmvSeverityConfirmed: true, renalFunctionNormal: true, liverChecked: true, cbcCurrentConfirmed: true, previousDosesChecked: true, courseDays: 0, cbcHoursAgo: 12, ...o }),
  bud: (o) => B5({ cldConfirmed: true, courseDay: 3, hypersensitivity: false, ...o }),
};
const C0 = { stockConfirmed: true, stockSource: 'инструкция препарата, серия 1, проверил фармацевт' }; // как в v1.2.2
const FB = { fluidBudgetMlKgDay: 150 };
const sc5 = (id, p, s) => s5Plan(id, p).schemes[s];
// подтверждение v1.3: форма + число, равное используемой концентрации
const { S5_PRODUCTS } = require('./stage5');
const CF = (id, num) => ({ ...C0, stockProduct: S5_PRODUCTS[id].code, stockFormCode: S5_PRODUCTS[id].form, stockManufacturer: 'производитель по упаковке', stockSourceType: 'instruction', ...num });

// ── этап 3
const B3 = (o = {}) => ({ kg: 1.2, gaW: 28, gaD: 0, pnaD: 1, ...o });
const IB = (o = {}) => B3({ hsPda: true, urineMlKgH: 2, creatinine: 80, urea: 6, thrombocytopenia: false, bleeding: false, nec: false, severeInfection: false, ductDependentChd: false, pulmHtn: false, severeJaundice: false, courseNumber: 1, courseDay: 1, ageHoursAtStart: 30, ...o });
const PA = (o = {}) => B3({ purpose: 'analgesia', liverDisease: false, liverInjurySigns: false, renalImpairment: false, hypothermia: false, sepsis: false, dehydration: false, given24hMgKg: 0, courseState: 'start', ...o });
const FL = (o = {}) => B3({ indication: 'treatment', doseNumber: 1, creatinine: 90, arrhythmia: false, qtDrugs: false, postCandidaSepsisTreated: true, hypersensitivity: false, ...o });
const sc3 = (id, p, s) => s3Plan(id, p).schemes[s];

// ── электролиты
const CA = (o = {}) => ({ kg: 3, gaW: 30, gaD: 0, pnaD: 3, scenario: 'correction', indication: 'hypocalcaemia', hrBpm: 140, centralLine: true, renalCardiacImpairment: false, bicarbSameLine: false, cardiacArrest: false, given24hMmolKg: 0, ...o });
const FLE = { dailyFluidLimitMl: 400, otherInfusionsMlDay: 100 };
const CP = (o = {}) => ({ patient: CA(), scheme: 'anmf', mmol: 0.45, finalVolumeMl: 4.5, infusionMin: 30, timesPerDay: 4, product: { saltMgMl: 100, form: 'monohydrate', fromInstruction: true }, ...FLE, ...o });

// ── антибиотики
const P = (o = {}) => ({ kg: 1.2, gaW: 28, gaD: 0, pnaD: 3, indication: 'sepsis', hypothermia: false, cox: false, renal: 'normal', concurrentAminoglycoside: false, ...o });
const H = 3600e3, T0 = Date.parse('2026-12-10T08:00:00Z');
const KIND = { level22: 'given', peak: 'given', trough: 'upcoming' };
const TD = (id, type, value, o = {}) => {
  const x = { type, value, typeConfirmed: true, patient: P(), doseNumberKind: KIND[type], ...(id === 'vanco' ? { regimenContext: 'initial' } : {}) };
  if (type === 'level22') Object.assign(x, { doseNumber: 2, doseStart: T0, infusionEnd: T0 + 0.5 * H, sampleTime: T0 + 22 * H });
  if (type === 'trough') Object.assign(x, { doseNumber: 3, doseStart: T0, infusionEnd: T0 + 0.5 * H, nextDoseTime: T0 + 12 * H, sampleTime: T0 + 11.5 * H });
  if (type === 'peak') Object.assign(x, { doseNumber: 3, doseStart: T0, infusionEnd: T0 + (id === 'vanco' ? 1 : 0.5) * H, sampleTime: T0 + (id === 'vanco' ? 2 : 1) * H });
  return { ...x, ...o };
};
const without = (o, k) => { const c = { ...o }; delete c[k]; return c; };

function run(test, close) {
  // ───────────── S85/S93: числовое совпадение необходимо, но недостаточно
  test('v1.3 S93: IVIG — нужны форма и число, равное 0,1 г/мл; 0,05 г/мл не подставляется и не проходит', () => {
    const p = mk5.ivig({ kg: 3 }), go = (c) => s5Prep('ivig', 2.4, { patient: p, scheme: 'kz', ...c, ...FB });
    const ok = go(CF('ivig', { stockConfirmedGMl: 0.1 })); assert.equal(ok.blocked, undefined, ok.blocked); close(ok.volumeMl, 24, 1e-9);
    assert.match(go(C0).blocked, /форм|концентрац|продукт/); // v1.2.2: достаточно флага и источника — это и есть дефект
    assert.match(go(CF('ivig', { stockConfirmedGMl: 0.05 })).blocked, /не совпада/);
    assert.match(go({ ...C0, stockConfirmedGMl: 0.1 }).blocked, /продукт/); // число есть, продукта и формы нет: недостаточно
    assert.match(go({ ...C0, stockForm: 'любой текст не короче трёх символов', stockConfirmedGMl: 0.1 }).blocked, /продукт/); // v1.3.1: произвольный текст не подтверждает идентичность
    assert.match(go({ ...CF('ivig', { stockConfirmedGMl: 0.1 }), stockProduct: 'furosemide-1pct' }).blocked, /продукт не подтверждён/); // чужой код продукта
    assert.match(go({ ...CF('ivig', { stockConfirmedGMl: 0.1 }), stockFormCode: 'solution-ampoule' }).blocked, /форма не подтверждена/);
    assert.match(go({ ...CF('ivig', { stockConfirmedGMl: 0.1 }), stockFormCode: undefined }).blocked, /форма не подтверждена/);
    assert.match(go({ ...CF('ivig', { stockConfirmedGMl: 0.1 }), stockManufacturer: '' }).blocked, /производител/);
    assert.match(go({ ...CF('ivig', { stockConfirmedGMl: 0.1 }), stockManufacturer: undefined }).blocked, /производител/);
    assert.match(go({ ...CF('ivig', { stockConfirmedGMl: 0.1 }), stockSourceType: 'своими словами' }).blocked, /тип источника/);
    assert.match(go({ ...CF('ivig', { stockConfirmedGMl: 0.1 }), stockSource: '' }).blocked, /источник/);
    assert.equal(go({ ...CF('ivig', { stockConfirmedGMl: 0.1 }), stockConfirmed: false }).blocked !== undefined, true);
    assert.match(go(CF('ivig', { stockConfirmedGMl: '0,1' })).blocked, /число|концентрац/); // строка не число
    assert.match(go(CF('ivig', { stockConfirmedGMl: 0.1 + 1e-6 })).blocked, /не совпада/); // допуска нет
  });
  test('v1.3 S93: фуросемид, будесонид, амфолип — число в мг/мл должно совпасть с используемым', () => {
    const f = (c) => s5Prep('furo', 1.2, { patient: mk5.furo(), scheme: 'anmf', route: 'iv', ...c });
    assert.equal(f(CF('furo', { stockConfirmedMgMl: 10 })).blocked, undefined); assert.match(f(CF('furo', { stockConfirmedMgMl: 5 })).blocked, /не совпада/); assert.match(f(C0).blocked, /форм|концентрац|продукт/);
    const b = (c) => s5Prep('bud', 0.5, { patient: mk5.bud(), scheme: 'anmf', ...c });
    assert.equal(b(CF('bud', { stockConfirmedMgMl: 0.25 })).blocked, undefined); assert.match(b(CF('bud', { stockConfirmedMgMl: 0.05 })).blocked, /не совпада/); assert.match(b(C0).blocked, /форм|концентрац|продукт/);
    const a = (c) => s5Prep('amphol', 9, { patient: mk5.amphol({ kg: 3 }), scheme: 'idsa', ...c, ...FB });
    assert.equal(a(CF('amphol', { stockConfirmedMgMl: 5 })).blocked, undefined); assert.match(a(CF('amphol', { stockConfirmedMgMl: 4 })).blocked, /не совпада/);
  });
  test('v1.3 S93: витамин Е, железо, ганцикловир — число подтверждения равно введённому в расчёте', () => {
    const e = (c, ci = 10) => s5Prep('vite', 20, { patient: mk5.vite({ kg: 2 }), scheme: 'anmf', capsuleIU: ci, capsuleConfirmed: true, ...c });
    assert.equal(e(CF('vite', { stockConfirmedIU: 10 })).capsules, 2); assert.match(e(CF('vite', { stockConfirmedIU: 15 })).blocked, /не совпада/); assert.match(e(C0).blocked, /форм|концентрац|содержан|продукт/);
    const i = (c) => s5Prep('iron', 2.4, { patient: mk5.iron(), scheme: 'anmf', ironMgPerMl: 6, contentConfirmed: true, ...c, ...FB });
    assert.equal(i(CF('iron', { stockConfirmedMgMl: 6 })).blocked, undefined); assert.match(i(CF('iron', { stockConfirmedMgMl: 5 })).blocked, /не совпада/); assert.match(i(C0).blocked, /форм|концентрац|продукт/);
    const g = (c) => s5Prep('ganc', 15, { patient: mk5.ganc(), scheme: 'anmf', pharmacyPrepared: true, pharmacyConcMgMl: 10, ...c, ...FB });
    assert.equal(g(CF('ganc', { stockConfirmedMgMl: 10 })).blocked, undefined); assert.match(g(CF('ganc', { stockConfirmedMgMl: 5 })).blocked, /не совпада/); assert.match(g(C0).blocked, /форм|концентрац|продукт/);
  });
  test('v1.3 S93: фитоменадион — форма и число 10 мг/мл обязательны, формула формы не подменяется флагом', () => {
    const v = (c) => s5Prep('vitk', 1, { patient: mk5.vitk(), scheme: 'anmf', formConfirmed: true, ...c });
    assert.equal(v(CF('vitk', { stockConfirmedMgMl: 10 })).blocked, undefined); assert.match(v(CF('vitk', { stockConfirmedMgMl: 2 })).blocked, /не совпада/); assert.match(v(C0).blocked, /форм|концентрац|продукт/);
  });

  // ───────────── G8: порог тромбоцитов ганцикловира раздельно по источникам
  test('v1.3 G8: ганцикловир — РК: тромбоциты <50 блок; ANMF: <25 блок; пороги не смешиваются', () => {
    const g = (plt, s) => sc5('ganc', mk5.ganc({ platelets: plt }), s);
    for (const plt of [30, 49]) { const r = g(plt, 'kz'); assert.equal(r.status, 'blocked', 'kz ' + plt); assert.equal(r.requiresDoctorDecision, true); assert.match(r.reason, /РК|КП/); assert.equal(r.options.length, 0); }
    assert.notEqual(g(50, 'kz').status, 'blocked'); assert.equal(g(50, 'kz').options.length > 0, true);
    assert.equal(g(25, 'anmf').status !== 'blocked', true); assert.equal(g(24, 'anmf').status, 'blocked'); assert.match(g(24, 'anmf').reason, /ANMF/);
    assert.equal(g(30, 'anmf').status !== 'blocked', true); // ANMF не берёт порог РК
    const prep = s5Prep('ganc', 15, { patient: mk5.ganc({ platelets: 30 }), scheme: 'kz', pharmacyPrepared: true, pharmacyConcMgMl: 10, ...CF('ganc', { stockConfirmedMgMl: 10 }), ...FB });
    assert.match(prep.blocked, /тромбоцит/i);
  });

  // ───────────── G14: флуконазол — гиперчувствительность
  test('v1.3 G14: флуконазол — hypersensitivity обязателен; true → противопоказание в обеих схемах и обоих показаниях', () => {
    for (const ind of [{}, { indication: 'prophylaxis', birthKg: 0.9, highFungalRateUnit: true }]) {
      const p = FL(ind), miss = without(p, 'hypersensitivity');
      assert.equal(s3Plan('fluc', miss).inputStatus, 'incomplete'); assert.match(s3Plan('fluc', miss).schemes.anmf.reason, /hypersensitivity/);
      for (const s of ['kz', 'anmf']) { const r = sc3('fluc', FL({ ...ind, hypersensitivity: true }), s); assert.equal(r.status, 'contraindicated', s); assert.equal(r.options.length, 0); }
      assert.equal(s3Plan('fluc', FL({ ...ind, hypersensitivity: 'нет' })).inputStatus, 'invalid');
      for (const s of ['kz', 'anmf']) assert.notEqual(sc3('fluc', p, s).status, 'contraindicated');
    }
    assert.match(s3Prep('fluc', 30, { patient: FL({ hypersensitivity: true }), scheme: 'anmf', route: 'iv', infusionMin: 30 }).blocked, /не выбрана|contraindicated/);
  });

  // ───────────── G15: Виталипид — гипервитаминоз и гиперчувствительность
  test('v1.3 G15: Виталипид — hypervitaminosis и hypersensitivity обязательны; true → противопоказание до проверки липидной эмульсии', () => {
    for (const k of ['hypervitaminosis', 'hypersensitivity']) {
      assert.equal(s5Plan('vitalip', without(mk5.vitalip(), k)).inputStatus, 'incomplete', k);
      for (const s of ['kz', 'anmf']) { assert.equal(sc5('vitalip', mk5.vitalip({ [k]: true }), s).status, 'contraindicated', k + s); assert.equal(sc5('vitalip', mk5.vitalip({ [k]: true, lipidEmulsionPrescribed: false }), s).status, 'contraindicated', k + s + 'без эмульсии'); }
      assert.equal(s5Plan('vitalip', mk5.vitalip({ [k]: 1 })).inputStatus, 'invalid', k);
    }
    for (const s of ['kz', 'anmf']) assert.notEqual(sc5('vitalip', mk5.vitalip(), s).status, 'contraindicated');
  });

  // ───────────── G16: будесонид — гиперчувствительность вне зависимости от схемы
  test('v1.3 G16: будесонид — hypersensitivity обязателен; true → противопоказание, в т.ч. для РК, где схемы нет', () => {
    assert.equal(s5Plan('bud', without(mk5.bud(), 'hypersensitivity')).inputStatus, 'incomplete');
    for (const s of ['kz', 'anmf']) assert.equal(sc5('bud', mk5.bud({ hypersensitivity: true }), s).status, 'contraindicated', s);
    assert.equal(sc5('bud', mk5.bud({ hypersensitivity: true, cldConfirmed: false }), 'anmf').status, 'contraindicated');
    assert.equal(sc5('bud', mk5.bud(), 'kz').status, 'nodata'); assert.equal(sc5('bud', mk5.bud(), 'anmf').status, 'provisional');
    assert.match(s5Prep('bud', 0.5, { patient: mk5.bud({ hypersensitivity: true }), scheme: 'anmf', ...CF('bud', { stockConfirmedMgMl: 0.25 }) }).blocked, /не выбрана|contraindicated|противопоказ/i);
  });

  // ───────────── G17: IVIG — анафилаксия на препараты крови/иммуноглобулин в анамнезе
  test('v1.3 G17: Иммунорел — priorAnaphylaxis обязателен; true → противопоказание (до согласия и схемы), расчёт объёма закрыт', () => {
    assert.equal(s5Plan('ivig', without(mk5.ivig(), 'priorAnaphylaxis')).inputStatus, 'incomplete');
    for (const s of ['kz', 'anmf']) { assert.equal(sc5('ivig', mk5.ivig({ priorAnaphylaxis: true }), s).status, 'contraindicated', s); assert.equal(sc5('ivig', mk5.ivig({ priorAnaphylaxis: true, consentObtained: false }), s).status, 'contraindicated', s + ' без согласия'); assert.equal(sc5('ivig', mk5.ivig({ priorAnaphylaxis: true }), s).options.length, 0); }
    assert.equal(s5Plan('ivig', mk5.ivig({ priorAnaphylaxis: 'нет' })).inputStatus, 'invalid');
    assert.ok(s5Prep('ivig', 2.4, { patient: mk5.ivig({ priorAnaphylaxis: true }), scheme: 'kz', ...CF('ivig', { stockConfirmedGMl: 0.1 }), ...FB }).blocked);
    assert.notEqual(sc5('ivig', mk5.ivig(), 'kz').status, 'contraindicated');
  });

  // ───────────── G12: хронология курса ибупрофена
  test('v1.3 G12: возраст при начале курса согласован с pnaD — полуоткрытый диапазон [pnaD×24; (pnaD+1)×24)', () => {
    const st = (o) => sc3('ibu', IB(o), 'anmf').status;
    assert.equal(st({ pnaD: 1, ageHoursAtStart: 24 }), 'provisional'); assert.equal(st({ pnaD: 1, ageHoursAtStart: 47.9 }), 'provisional');
    for (const h of [23.9, 48, 72, 0]) assert.equal(st({ pnaD: 1, ageHoursAtStart: h }), 'blocked', 'pnaD1 ' + h);
    assert.match(sc3('ibu', IB({ pnaD: 1, ageHoursAtStart: 48 }), 'anmf').reason, /хронолог/);
    assert.equal(st({ pnaD: 0, ageHoursAtStart: 0 }), 'provisional'); assert.equal(st({ pnaD: 0, ageHoursAtStart: 24 }), 'blocked');
    assert.equal(st({ pnaD: 3, ageHoursAtStart: 72 }), 'ambiguous'); // ≥72 ч — две схемы ANMF, выбор врача (не изменилось)
    assert.match(s3Prep('ibu', 12, { patient: IB({ pnaD: 1, ageHoursAtStart: 60 }), scheme: 'anmf', route: 'oral' }).blocked, /не выбрана|хронолог/);
  });
  test('v1.3 G12: день курса >1 — нужны фактические часы с первого введения; условный график 24 ч не подставляется', () => {
    const cd2 = (o) => IB({ courseDay: 2, prevDosesMgKg: [10], hoursSincePrev: 24, ageHoursAtStart: 30, pnaD: 2, hoursSinceCourseStart: 24, ...o });
    assert.equal(sc3('ibu', cd2(), 'anmf').status, 'provisional'); // 30 + 24 = 54 ч → 3-и сутки жизни? pnaD 2 → [48;72) верно
    assert.equal(s3Plan('ibu', without(cd2(), 'hoursSinceCourseStart')).inputStatus, 'incomplete');
    assert.match(s3Plan('ibu', without(cd2(), 'hoursSinceCourseStart')).schemes.anmf.reason, /hoursSinceCourseStart/);
    assert.equal(sc3('ibu', cd2({ pnaD: 1 }), 'anmf').status, 'blocked'); // 54 ч не лежат в [24;48)
    assert.equal(sc3('ibu', cd2({ hoursSinceCourseStart: 20, hoursSincePrev: 24 }), 'anmf').status, 'blocked'); // от старта прошло меньше, чем от предыдущей дозы
    assert.equal(sc3('ibu', cd2({ hoursSinceCourseStart: 42, pnaD: 3 }), 'anmf').status, 'provisional'); // 30 + 42 = 72 ч → ровно 3-и завершённые сутки: нижняя граница включается
    assert.equal(sc3('ibu', cd2({ hoursSinceCourseStart: 41.9, pnaD: 3 }), 'anmf').status, 'blocked'); // 71,9 ч — ещё 2-е сутки
  });

  // ───────────── G13: парацетамол — начало курса / продолжение
  test('v1.3 G13: парацетамол — courseState обязателен; нулевое поступление за 24 ч само по себе не доказывает новый курс', () => {
    assert.equal(s3Plan('para', without(PA(), 'courseState')).inputStatus, 'incomplete');
    assert.equal(s3Plan('para', PA({ courseState: 'maybe' })).inputStatus, 'invalid');
    assert.equal(sc3('para', PA({ courseState: 'start', given24hMgKg: 10 }), 'anmf').status, 'blocked'); // начало курса, но уже введено — противоречие
    assert.equal(s3Plan('para', PA({ courseState: 'continuation' })).inputStatus, 'incomplete'); // нужны часы с предыдущей дозы
    assert.equal(sc3('para', PA({ courseState: 'continuation', hoursSincePrev: 5, given24hMgKg: 20 }), 'anmf').status, 'blocked'); // <6 ч, допуск не вводится
    assert.equal(sc3('para', PA({ courseState: 'continuation', hoursSincePrev: 12, given24hMgKg: 0 }), 'anmf').status, 'blocked'); // продолжение при нулевом поступлении за 24 ч — противоречие
    const cont = sc3('para', PA({ courseState: 'continuation', hoursSincePrev: 6, given24hMgKg: 20 }), 'anmf'); assert.notEqual(cont.status, 'blocked'); assert.equal(cont.options[0].loadingMg, undefined);
    const st = sc3('para', PA({ courseState: 'start' }), 'anmf'); assert.notEqual(st.status, 'blocked'); close(st.options[0].loadingMg, 18, 1e-9);
  });
  test('v1.3 G13: нагрузочная доза парацетамола не выбирается автоматически — только при loadingDoseApproved:true', () => {
    const ctx = (o = {}) => ({ patient: PA(), scheme: 'anmf', route: 'oral', ...o });
    assert.match(s3Prep('para', 18, ctx()).blocked, /нагрузоч/);
    const ok = s3Prep('para', 18, ctx({ loadingDoseApproved: true })); assert.equal(ok.blocked, undefined, ok.blocked);
    assert.equal(s3Prep('para', 9, ctx()).blocked, undefined); // поддерживающая не требует решения о нагрузочной
    assert.match(s3Prep('para', 18, ctx({ patient: PA({ courseState: 'continuation', hoursSincePrev: 6, given24hMgKg: 20 }), loadingDoseApproved: true })).blocked, /нагрузоч|не совпада/); // при продолжении нагрузочной нет
    assert.match(s3Prep('para', 18, ctx({ loadingDoseApproved: 'да' })).blocked, /нагрузоч/); // только строгое true
  });

  // ───────────── G11: суточная сумма кальция при нескольких введениях
  test('v1.3 G11: кальций — суточная сумма учитывает число введений; альтернативные режимы не обходят предел', () => {
    const rep = (o) => elyPrep('cagl', CP({ patient: CA({ kg: 1.25, given24hMmolKg: 2.8 }), mmol: 0.1875, finalVolumeMl: 2, timesPerDay: 2, ...o }));
    assert.match(rep().blocked, /суточная сумма/); // 2,8 + 2×0,15 = 3,1 > 3
    assert.equal(rep({ patient: CA({ kg: 1.25, given24hMmolKg: 2.7 }) }).blocked, undefined); // 2,7 + 0,3 = 3,0 — не выше предела
    assert.match(rep({ timesPerDay: 3, patient: CA({ kg: 1.25, given24hMmolKg: 2.6 }) }).blocked, /суточная сумма/); // 2,6 + 0,45
    for (const t of [0, 2.5, -1, 25, '2', NaN]) assert.match(rep({ timesPerDay: t }).blocked, /число введений|суточная сумма/, String(t));
    assert.match(rep({ timesPerDay: undefined }).blocked, /число введений/);
    const m = (o) => CA({ scenario: 'maintenance', group: 'early', ...o });
    assert.match(elyPrep('cagl', CP({ patient: m({ given24hMmolKg: 2.5 }), scheme: 'kz', mmol: 3, finalVolumeMl: 30, infusionMin: 1440 })).blocked, /суточная сумма/); // непрерывная суточная инфузия: проверка сохранена
    assert.equal(elyPrep('cagl', CP()).blocked, undefined); // v1.2.2-позитив не изменился
  });

  // ───────────── G9, G10: ТЛМ
  test('v1.3 G9: гентамицин, уровень через 22 ч — при гипотермии интервал по таблице не выдаётся', () => {
    const r = abxTdm('genta', TD('genta', 'level22', 1.2, { patient: P({ hypothermia: true }) })); assert.equal(r.status, 'blocked'); assert.equal(r.action, undefined); assert.match(r.note, /гипотерм/);
    assert.equal(abxTdm('genta', TD('genta', 'level22', 1.2, { patient: P({ renal: 'impaired' }) })).status, 'blocked');
    assert.equal(abxTdm('genta', TD('genta', 'level22', 1.2)).status, 'ok'); assert.match(abxTdm('genta', TD('genta', 'level22', 1.2)).action, /24/);
    assert.notEqual(abxTdm('genta', TD('genta', 'trough', 1, { patient: P({ hypothermia: true, gaW: 39, kg: 3.4 }) })).status, 'blocked'); // trough при гипотермии определяется в таблице отдельно (v1.3.2: доношенный — при ПМВ <30 гипотермия блокирует режим, G18)
  });
  test('v1.3 G10: ТЛМ — номер дозы с явным смыслом (предстоящая/введённая); неизвестная хронология не даёт рекомендации', () => {
    for (const [id, type, v] of [['genta', 'level22', 1.2], ['genta', 'trough', 1], ['amik', 'peak', 25], ['vanco', 'trough', 12]]) {
      const r = abxTdm(id, without(TD(id, type, v), 'doseNumberKind')); assert.equal(r.status, 'incomplete', id + type); assert.ok(r.missing.includes('doseNumberKind'), id + type);
      assert.ok(['ok', 'ambiguous', 'out-of-target'].includes(abxTdm(id, TD(id, type, v)).status), id + type);
    }
    assert.equal(abxTdm('genta', TD('genta', 'level22', 1.2, { doseNumberKind: 'upcoming' })).status, 'invalid'); // 22 ч — номер уже введённой дозы
    assert.equal(abxTdm('genta', TD('genta', 'trough', 1, { doseNumberKind: 'given' })).status, 'invalid'); // остаточная — номер предстоящей дозы
    assert.equal(abxTdm('genta', TD('genta', 'peak', 8, { doseNumberKind: 'upcoming' })).status, 'invalid');
    assert.equal(abxTdm('genta', TD('genta', 'trough', 1, { doseNumberKind: 'sometimes' })).status, 'invalid');
  });
  test('v1.3 G10: ванкомицин — после смены режима правило номера дозы не согласовано: блок, коэффициент не выдаётся', () => {
    const v = (o) => abxTdm('vanco', TD('vanco', 'trough', 12, o));
    assert.equal(v().status, 'ok'); assert.match(v().action, /без изменений/);
    assert.equal(abxTdm('vanco', without(TD('vanco', 'trough', 12), 'regimenContext')).status, 'incomplete');
    assert.equal(v({ regimenContext: 'другое' }).status, 'invalid');
    assert.equal(v({ regimenContext: 'changed' }).status, 'incomplete'); assert.ok(v({ regimenContext: 'changed' }).missing.includes('dosesSinceChange'));
    for (const n of [0, 1.5, '2']) assert.equal(v({ regimenContext: 'changed', dosesSinceChange: n }).status, 'invalid', String(n));
    const ch = v({ regimenContext: 'changed', dosesSinceChange: 2 }); assert.equal(ch.status, 'blocked'); assert.equal(ch.action, undefined); assert.match(ch.note, /не согласован/);
  });

  // ───────────── АМГ-2: два аминогликозида одновременно
  test('v1.3 АМГ-2: гентамицин и амикацин — concurrentAminoglycoside обязателен; true блокирует план, приготовление и ТЛМ', () => {
    for (const id of ['genta', 'amik']) {
      assert.equal(abxPlan(id, without(P(), 'concurrentAminoglycoside')).status, 'incomplete', id); assert.ok(abxPlan(id, without(P(), 'concurrentAminoglycoside')).missing.includes('concurrentAminoglycoside'), id);
      assert.equal(abxPlan(id, P({ concurrentAminoglycoside: 'нет' })).status, 'invalid', id);
      const plan = abxPlan(id, P({ concurrentAminoglycoside: true }));
      for (const s of ['kz', 'anmf']) { assert.equal(plan.schemes[s].status, 'blocked', id + s); assert.deepEqual(plan.schemes[s].options, [], id + s); assert.match(plan.schemes[s].reason, /аминогликозид/); }
      const base = abxPlan(id, P()); const dose = base.schemes.anmf.options[0].doseMg.lo;
      if (id === 'genta') assert.equal(abxPrep(id, dose, { patient: P(), scheme: 'anmf', infusionMin: 30, access: 'central' }).blocked, undefined, id); // у амикацина порошок отделения не подтверждён — не относится к G-дефекту
      assert.match(abxPrep(id, dose, { patient: P({ concurrentAminoglycoside: true }), scheme: 'anmf', infusionMin: 30, access: 'central' }).blocked, /аминогликозид|не выбрана|не прошли/, id);
      const type = id === 'genta' ? 'level22' : 'peak', val = id === 'genta' ? 1.2 : 25;
      assert.equal(abxTdm(id, TD(id, type, val, { patient: P({ concurrentAminoglycoside: true }) })).status, 'blocked', id);
      assert.equal(abxTdm(id, without(TD(id, type, val), 'patient')).status, 'incomplete', id);
    }
    assert.equal(abxPlan('vanco', without(P(), 'concurrentAminoglycoside')).status, 'ok'); // для остальных антибиотиков поле не требуется
    assert.notEqual(abxPlan('vanco', P({ concurrentAminoglycoside: true })).schemes.anmf.status, 'blocked');
  });

  // ───────────── текстовые уточнения реестров (поведение не меняется)
  test('v1.3 тексты реестров: A26, S26, S75, S60 уточнены, поведение расчёта прежнее', () => {
    const t = (reg, id) => (reg.find((x) => x.id === id) || {}).text || '';
    assert.match(t(A.ABX_ISSUES, 'A26'), /16\.11\.2020/); assert.match(t(A.ABX_ISSUES, 'A26'), /26\.07\.2023/); assert.match(t(A.ABX_ISSUES, 'A26'), /Y-site|Y-узл/); assert.match(t(A.ABX_ISSUES, 'A26'), /16\.11\.2025/);
    assert.match(t(S3.S3_ISSUES, 'S26'), /флуканозол/); assert.match(t(S3.S3_ISSUES, 'S26'), /5–10 мг\/кг/); assert.match(t(S3.S3_ISSUES, 'S26'), /324/);
    assert.match(sc3('fluc', FL(), 'kz').reason, /флуканозол|опечат/);
    assert.match(t(S5.S5_ISSUES, 'S75'), /№166|166/); assert.match(t(S5.S5_ISSUES, 'S75'), /239–240/); assert.match(t(S5.S5_ISSUES, 'S75'), /этамзилат/i);
    assert.match(t(S5.S5_ISSUES, 'S60'), /9,48/); assert.match(t(S5.S5_ISSUES, 'S60'), /237/);
    assert.equal(S5.S5.iron.stock, null);
    assert.equal(s5Prep('iron', 2.4, { patient: mk5.iron(), scheme: 'anmf', ...CF('iron', { stockConfirmedMgMl: 9.48 }), ...FB }).blocked !== undefined, true); // без ironMgPerMl объём по «документальной» концентрации не считается
  });

  // ───────────── реестры содержат записи новых дефектов
  test('v1.3 реестры: G8–G17 и АМГ-2 внесены в реестры кода', () => {
    const all = [].concat(A.ABX_ISSUES, S3.S3_ISSUES, E.ELY_ISSUES, S5.S5_ISSUES).map((x) => x.id).join('\n');
    for (const g of ['G8', 'G9', 'G10', 'G11', 'G12', 'G13', 'G14', 'G15', 'G16', 'G17', 'АМГ-2']) assert.ok(all.includes(g), g);
  });
  // ───────────── v1.3.1 (заключительные замечания независимой проверки)
  test('v1.3.1 G12: третье введение — интервалы между более ранними введениями не короче 20 ч; нехватка истории — блок', () => {
    const cd3 = (o) => IB({ courseDay: 3, prevDosesMgKg: [10, 5], hoursSincePrev: 24, hoursSinceCourseStart: 48, ageHoursAtStart: 30, pnaD: 3, ...o });
    assert.equal(sc3('ibu', cd3(), 'anmf').status, 'provisional'); // 30 + 48 = 78 ч → 3-и сутки; 48 ≥ 20 + 24 — возможно
    const imp = sc3('ibu', cd3({ hoursSinceCourseStart: 30, hoursSincePrev: 24 }), 'anmf'); // 30 ч от первого, 24 ч от предыдущего → между 1-м и 2-м введением только 6 ч
    assert.equal(imp.status, 'blocked'); assert.match(imp.reason, /Невозможная хронология/); assert.equal(imp.options.length, 0);
    assert.equal(sc3('ibu', cd3({ hoursSinceCourseStart: 43.9 }), 'anmf').status, 'blocked'); // 20 + 24 = 44: граница
    assert.equal(sc3('ibu', cd3({ hoursSinceCourseStart: 44 }), 'anmf').status, 'provisional');
    assert.equal(sc3('ibu', cd3({ prevDosesMgKg: [10] }), 'anmf').status, 'blocked'); // история короче нужной
    assert.equal(sc3('ibu', cd3({ prevDosesMgKg: [10, 5, 5] }), 'anmf').status, 'blocked'); // история длиннее нужной
    assert.equal(s3Plan('ibu', without(cd3(), 'hoursSinceCourseStart')).inputStatus, 'incomplete');
    assert.equal(s3Plan('ibu', without(cd3(), 'hoursSincePrev')).inputStatus, 'incomplete');
    for (const k of ['kg', 'courseDay']) assert.ok(!sc3('ibu', without(cd3(), k), 'anmf').options.length, k);
  });
  test('v1.3.1 G13: парацетамол — при продолжении курса нагрузочной дозы нет ни в карточке, ни в описании варианта; при начале есть', () => {
    const cont = sc3('para', PA({ courseState: 'continuation', hoursSincePrev: 6, given24hMgKg: 20 }), 'anmf'), o = cont.options[0];
    assert.equal(o.loadMgPerKg, undefined); assert.equal(o.loadingMg, undefined); assert.equal(o.loadingVolumeMl, undefined); assert.equal(o.first24hMgKg, undefined);
    assert.doesNotMatch(o.label, /нагрузоч/i); assert.match(o.label, /продолжение курса/); assert.doesNotMatch(JSON.stringify(o), /нагрузоч/i);
    const st = sc3('para', PA({ courseState: 'start' }), 'anmf').options[0]; assert.match(st.label, /нагрузочная/); assert.ok(st.loadMgPerKg > 0 && st.loadingMg > 0);
    // нагрузочная доза не проходит приготовление при продолжении: объём нагрузочной не совпадает ни с одним вариантом
    const pt = PA({ courseState: 'continuation', hoursSincePrev: 6, given24hMgKg: 20 });
    const loadMg = 15 * pt.kg; const r = s3Prep('para', loadMg, { patient: pt, scheme: 'anmf', route: 'oral', loadingDoseApproved: true });
    assert.ok(r.blocked, 'нагрузочная доза при продолжении не должна выбираться'); assert.equal(r.volumeMl, undefined);
  });
  test('v1.3.1 S93: произвольный текст не подтверждает идентичность препарата — нужны код продукта, код формы, производитель, тип источника', () => {
    const p = mk5.ivig({ kg: 3 }), go = (c) => s5Prep('ivig', 2.4, { patient: p, scheme: 'kz', ...c, ...FB });
    const full = CF('ivig', { stockConfirmedGMl: 0.1 }); assert.equal(go(full).blocked, undefined);
    const ok = go(full); assert.equal(ok.confirmedProduct.code, 'immunorel-10pct'); assert.equal(ok.confirmedProduct.manufacturer, 'производитель по упаковке');
    for (const [k, v, re] of [['stockProduct', 'Иммунорел 10 %, флакон, серия 1', /продукт не подтверждён/], ['stockProduct', undefined, /продукт не подтверждён/], ['stockProduct', 'ampholip', /продукт не подтверждён/], ['stockFormCode', 'solution-vial ', /форма не подтверждена/], ['stockFormCode', 'раствор', /форма не подтверждена/], ['stockManufacturer', ' ', /производител/], ['stockManufacturer', 5, /производител/], ['stockSourceType', undefined, /тип источника/], ['stockSource', 'ab', /источник/], ['stockConfirmed', 'true', /не подтверждены/]]) {
      const r = go({ ...full, [k]: v }); assert.match(r.blocked || '', re, k + '=' + v); assert.equal(r.volumeMl, undefined, k);
    }
    // для каждого препарата код продукта другого препарата не принимается
    const { S5_PRODUCTS: PR } = require('./stage5');
    for (const [id, num, ctx] of [['furo', { stockConfirmedMgMl: 10 }, { route: 'iv' }], ['bud', { stockConfirmedMgMl: 0.25 }, {}], ['amphol', { stockConfirmedMgMl: 5 }, {}]]) {
      const pat = mk5[id](id === 'amphol' ? { kg: 3 } : undefined); const good = s5Prep(id, id === 'bud' ? 0.5 : id === 'furo' ? 1.2 : 9, { patient: pat, scheme: id === 'amphol' ? 'idsa' : id === 'bud' ? 'anmf' : 'anmf', ...ctx, ...CF(id, num), ...FB });
      const other = Object.keys(PR).find((k) => k !== id);
      const bad = s5Prep(id, id === 'bud' ? 0.5 : id === 'furo' ? 1.2 : 9, { patient: pat, scheme: id === 'amphol' ? 'idsa' : 'anmf', ...ctx, ...CF(id, num), stockProduct: PR[other].code, ...FB });
      assert.match(bad.blocked || '', /продукт не подтверждён/, id); assert.equal(bad.volumeMl, undefined, id); assert.ok(good.blocked === undefined || !/продукт|форма не/.test(good.blocked), id + ' ' + good.blocked);
    }
  });
  test('v1.3.1 таблица приёмки: G8–G17 сохраняют предварительный приоритет P1', () => {
    const fs = require('node:fs'), path = require('node:path'), f = path.join(__dirname, 'docs', 'acceptance-table.csv');
    if (!fs.existsSync(f)) return;
    const rows = fs.readFileSync(f, 'utf8').split('\n').map((l) => l.replace(/^\uFEFF/, '').split('";"'));
    for (const g of ['G8', 'G9', 'G10', 'G11', 'G12', 'G13', 'G14', 'G15', 'G16', 'G17']) { const r = rows.find((x) => x[6] === g); assert.ok(r, g); assert.equal(r[1], 'P1', g); }
  });
}
module.exports = { run };
if (require.main === module) {
  let n = 0, f = 0;
  const test = (s, fn) => { try { fn(); n++; console.log('PASS ' + s); } catch (e) { f++; console.log('FAIL ' + s + '\n     ' + String(e.message).split('\n')[0]); } };
  const close = (a, b, e = 0.01) => assert.ok(Math.abs(a - b) < e, `${a} != ${b}`);
  run(test, close); console.log(`${n} passed, ${f} failed`); if (f) process.exit(1);
}
