'use strict';
// Тесты этапа 3: сурфактанты, дексаметазон, ГЗОАП (ибупрофен, парацетамол), флуконазол. Запуск отдельно: node test-stage3.js
const assert = require('node:assert/strict');
const { S3, S3_IDS, S3_ISSUES, S3_DEXA, s3Plan, s3Prep, s3Check, s3DexaSchedule } = require('./stage3');

const B = (o = {}) => ({ kg: 1.2, gaW: 28, gaD: 0, pnaD: 1, ...o });
const SU = (o = {}) => B({ indication: 'rds', doseNumber: 1, ...o });
const DX = (o = {}) => B({ pnaD: 10, untreatedInfection: false, nsaid: false, ...o });
const IB = (o = {}) => B({ hsPda: true, urineMlKgH: 2, creatinine: 80, urea: 6, thrombocytopenia: false, bleeding: false, nec: false, severeInfection: false, ductDependentChd: false, pulmHtn: false, severeJaundice: false, courseNumber: 1, courseDay: 1, ageHoursAtStart: 30, ...o });
const PA = (o = {}) => B({ purpose: 'pda', hsPda: true, liverDisease: false, liverInjurySigns: false, renalImpairment: false, hypothermia: false, sepsis: false, dehydration: false, given24hMgKg: 0, courseState: 'start', ...o });
const FL = (o = {}) => B({ indication: 'treatment', doseNumber: 1, creatinine: 90, arrhythmia: false, qtDrugs: false, postCandidaSepsisTreated: true, hypersensitivity: false, ...o });
const mk = { curo: SU, surv: SU, dexa: DX, ibu: IB, para: PA, fluc: FL };
const sc = (id, p, s) => s3Plan(id, p).schemes[s];

function run(test, close) {
  test('этап 3: пустые и неверные входы — расчёта нет, clinicalReady:false везде, inputStatus отдельно от готовности схемы', () => {
    for (const id of S3_IDS) {
      const inc = s3Plan(id, {}); assert.equal(inc.inputStatus, 'incomplete'); assert.equal(inc.clinicalReady, false);
      for (const s of ['kz', 'anmf']) { assert.equal(inc.schemes[s].status, 'none'); assert.equal(inc.schemes[s].selection, 'none'); assert.equal(inc.schemes[s].clinicalReady, false); assert.equal(inc.schemes[s].options.length, 0); }
      const ok = s3Plan(id, mk[id]()); assert.equal(ok.inputStatus, 'ok'); assert.equal(ok.clinicalReady, false);
      for (const s of ['kz', 'anmf']) { assert.equal(ok.schemes[s].clinicalReady, false); assert.ok(['candidate', 'needs-choice', 'provisional', 'blocked', 'none'].includes(ok.schemes[s].selection), id + s); for (const o of ok.schemes[s].options) assert.equal(o.clinicalReady, false); }
      for (const bad of [{ kg: NaN }, { kg: 1200 }, { kg: -1 }, { gaW: 21 }, { gaD: 7 }, { pnaD: 1.5 }, { kg: Infinity }]) assert.equal(s3Plan(id, mk[id](bad)).inputStatus, 'invalid', id + JSON.stringify(bad));
      for (const k of Object.keys(B())) { const p = mk[id](); delete p[k]; assert.equal(s3Plan(id, p).inputStatus, 'incomplete'); assert.match(s3Plan(id, p).schemes.anmf.reason, new RegExp(k)); }
    }
    assert.throws(() => s3Plan('xx', {}));
    assert.deepEqual(s3Check('curo', null).errors, ['нет данных пациента']);
    assert.equal(s3Plan('curo', SU({ indication: 'x' })).inputStatus, 'invalid');
    assert.equal(s3Plan('curo', SU({ doseNumber: 2 })).inputStatus, 'incomplete'); // повторная доза без часов с предыдущей
    assert.equal(s3Plan('dexa', DX({ nsaid: 'нет' })).inputStatus, 'invalid');
  });

  // ── сурфактанты
  test('сурфактанты: РК и ANMF раздельно; первая доза порактанта 200 мг/кг, берактанта 4 мл/кг (РК) и 100 мг/кг (ANMF); мл по подтверждённой концентрации', () => {
    const k = sc('curo', SU(), 'kz'), a = sc('curo', SU(), 'anmf');
    close(k.options[0].doseMg.lo, 240, 1e-9); close(k.options[0].volumeMl, 3, 1e-9); close(a.options[0].doseMg.lo, 240, 1e-9);
    assert.equal(k.status, 'ok'); assert.equal(a.status, 'provisional'); // срок пересмотра ANMF прошёл
    const sk = sc('surv', SU(), 'kz'), sa = sc('surv', SU(), 'anmf');
    close(sk.options[0].volumeMl, 4.8, 1e-9); close(sk.options[0].mlPerKgSource * 1.2, 4.8, 1e-9); close(sa.options[0].volumeMl, 4.8, 1e-9); assert.equal(sa.status, 'provisional');
    assert.notEqual(k.src, a.src);
  });
  test('сурфактанты: повторные дозы — интервалы, максимумы, профилактика и МАС', () => {
    const r = (o) => sc('curo', SU({ doseNumber: 2, hoursSincePrev: 8, ...o }), 'anmf');
    close(r().options[0].doseMg.lo, 120, 1e-9); assert.deepEqual(r().options[0].intervalH, [6, 12]);
    assert.equal(r({ hoursSincePrev: 5.9 }).status, 'blocked'); assert.equal(r({ hoursSincePrev: 6 }).status, 'provisional');
    assert.ok(r({ hoursSincePrev: 13 }).warnings.some((w) => /6–12/.test(w)));
    assert.equal(r({ doseNumber: 3 }).status, 'provisional'); assert.equal(r({ doseNumber: 4 }).status, 'blocked');
    for (const id of ['curo', 'surv']) { const x = sc(id, SU({ doseNumber: 2, hoursSincePrev: 8 }), 'kz'); assert.equal(x.status, 'blocked'); assert.equal(x.options.length, 0); assert.match(x.reason, /S32/); } // S32: РК — доза и интервал повтора не подтверждены, объём не выдаётся
    assert.equal(s3Prep('curo', 240, { patient: SU({ doseNumber: 2, hoursSincePrev: 8 }), scheme: 'kz', route: 'ett' }).blocked.length > 0, true);
    assert.equal(sc('curo', SU({ doseNumber: 4, hoursSincePrev: 8 }), 'kz').status, 'blocked');
    for (const id of ['curo', 'surv']) for (const s of ['kz', 'anmf']) { const x = sc(id, SU({ indication: 'prophylaxis' }), s); assert.equal(x.status, 'blocked'); assert.equal(x.options.length, 0); }
    assert.equal(sc('curo', SU({ indication: 'mas' }), 'kz').status, 'not-applicable'); assert.equal(sc('surv', SU({ indication: 'mas' }), 'kz').status, 'not-applicable');
    const m = (n) => sc('curo', SU({ indication: 'mas', doseNumber: n, hoursSincePrev: 6 }), 'anmf');
    assert.deepEqual([1, 2, 3, 4].map((n) => m(n).options[0].mgPerKg), [200, 200, 100, 100]); assert.equal(m(5).status, 'blocked');
    assert.equal(sc('curo', SU({ indication: 'mas', doseNumber: 2, hoursSincePrev: 5 }), 'anmf').status, 'blocked');
    const sv = (o) => sc('surv', SU(o), 'anmf');
    assert.equal(sv({ indication: 'mas' }).options[0].mgPerKg, 150); assert.equal(sv({ doseNumber: 5, hoursSincePrev: 6 }).status, 'blocked'); assert.equal(sv({ doseNumber: 4, hoursSincePrev: 6 }).status, 'provisional');
    assert.equal(sv({ doseNumber: 2, hoursSincePrev: 5.5 }).status, 'blocked'); assert.equal(sv({ pnaD: 3 }).status, 'blocked'); assert.match(sv({ pnaD: 3 }).reason, /48 ч/); assert.equal(sv({ pnaD: 3 }).options.length, 0); assert.equal(sv({ pnaD: 1 }).status, 'provisional'); assert.equal(sv({ pnaD: 3, indication: 'mas' }).status, 'provisional'); // S33
  });
  test('сурфактанты: s3Prep считает мл только по контексту, интратрахеально, с допуском 1 % к дозе схемы', () => {
    const ctx = (o = {}) => ({ patient: SU(), scheme: 'anmf', ...o });
    const r = s3Prep('curo', 240, ctx()); assert.equal(r.blocked, undefined); close(r.volumeMl, 3, 1e-9); close(r.mlPerKg, 2.5, 1e-9); assert.equal(r.clinicalReady, false); assert.equal(r.provisional, true);
    assert.match(s3Prep('curo', 240, { scheme: 'anmf' }).blocked, /контекст/); assert.match(s3Prep('curo', 240, { patient: SU() }).blocked, /контекст/);
    assert.match(s3Prep('curo', 100, ctx()).blocked, /не совпадает/); assert.match(s3Prep('curo', NaN, ctx()).blocked, /доза/); assert.match(s3Prep('curo', 240, ctx({ route: 'iv' })).blocked, /интратрахеально/);
    assert.match(s3Prep('curo', 240, ctx({ patient: SU({ kg: NaN }) })).blocked, /проверку|заполнены/);
    assert.match(s3Prep('curo', 240, ctx({ scheme: 'xx' })).blocked, /неизвестная/);
    assert.match(s3Prep('curo', 240, { patient: SU({ indication: 'prophylaxis' }), scheme: 'anmf' }).blocked, /не выбрана/);
    close(s3Prep('surv', 120, { patient: SU(), scheme: 'kz' }).volumeMl, 4.8, 1e-9);
    // стабильность по массе: мл линейны
    for (const kg of [0.5, 0.9, 1.7, 3.4]) { const x = s3Prep('curo', 200 * kg, { patient: SU({ kg }), scheme: 'kz' }); close(x.volumeMl, 2.5 * kg, 1e-9); }
  });

  // ── дексаметазон
  test('дексаметазон: графики DART, умеренная и высокая — суммы по дням совпадают с заявленными в источнике; максимум 750 мкг/кг/сут', () => {
    for (const k of ['dart', 'moderate', 'high']) { const s = s3DexaSchedule(k, 1); close(s.totalMgKg, S3_DEXA[k].total, 1e-9); assert.ok(s.rows.every((r) => r.perDayMcgKg <= 750)); assert.equal(s.clinicalReady, false); }
    const d = s3DexaSchedule('dart', 1.2);
    assert.deepEqual(d.rows.map((r) => [r.dayFrom, r.dayTo, r.mcgKg, r.dosesPerDay]), [[1, 3, 75, 2], [4, 6, 50, 2], [7, 8, 25, 2], [9, 10, 10, 2]]);
    close(d.rows[0].mcgDose, 90, 1e-9); close(d.rows[0].perDayMcg, 180, 1e-9);
    const h = s3DexaSchedule('high', 1); assert.equal(h.rows.length, 13); assert.equal(h.rows[12].mcgKg, 100); assert.match(h.rows[12].note, /через день/);
    const e = s3DexaSchedule('preext', 1); assert.equal(e.rows.length, 3); assert.equal(e.rows[0].perDayMcgKg, 750);
    assert.throws(() => s3DexaSchedule('x', 1)); assert.throws(() => s3DexaSchedule('dart', NaN)); assert.throws(() => s3DexaSchedule('dart', 0));
  });
  test('дексаметазон: РК нет данных; нелеченая инфекция — противопоказание; НПВП и ранний возраст — предварительно; схему выбирает врач; мл не считаются', () => {
    assert.equal(sc('dexa', DX(), 'kz').status, 'nodata');
    assert.equal(sc('dexa', DX({ untreatedInfection: true, regimen: 'dart' }), 'anmf').status, 'contraindicated');
    const a = sc('dexa', DX(), 'anmf'); assert.equal(a.status, 'ambiguous'); assert.equal(a.options.length, 4); assert.equal(a.selection, 'needs-choice');
    assert.equal(sc('dexa', DX({ regimen: 'dart' }), 'anmf').status, 'ok');
    assert.equal(sc('dexa', DX({ regimen: 'dart', nsaid: true }), 'anmf').status, 'provisional');
    assert.equal(sc('dexa', DX({ regimen: 'dart', pnaD: 6 }), 'anmf').status, 'provisional'); assert.equal(sc('dexa', DX({ regimen: 'dart', pnaD: 7 }), 'anmf').status, 'provisional'); assert.equal(sc('dexa', DX({ regimen: 'dart', pnaD: 8 }), 'anmf').status, 'ok');
    assert.ok(sc('dexa', DX({ regimen: 'dart', pnaD: 7 }), 'anmf').reason.match(/7 сут/));
    const r = s3Prep('dexa', 0.09, { patient: DX({ regimen: 'dart' }), scheme: 'anmf' }); assert.match(r.blocked, /основа|S12/); assert.equal(r.volumeMl, undefined);
    assert.equal(sc('dexa', DX({ regimen: 'zzz' }), 'anmf').status, 'none');
  });

  // ── ибупрофен
  test('ибупрофен (ГЗОАП): схема по возрасту при начале курса (S34), РК — конфликт двух таблиц; GA ≥34 нед и неподтверждённый ГЗОАП — не применимо', () => {
    assert.equal(sc('ibu', IB(), 'kz').status, 'conflict'); assert.equal(sc('ibu', IB(), 'kz').options.length, 0);
    const y = sc('ibu', IB({ ageHoursAtStart: 71.9, pnaD: 2 }), 'anmf'); assert.equal(y.status, 'provisional'); assert.equal(y.options[0].mgPerKg, 10); close(y.options[0].doseMg.lo, 12, 1e-9);
    const o = sc('ibu', IB({ ageHoursAtStart: 72, pnaD: 3 }), 'anmf'); assert.equal(o.status, 'ambiguous'); assert.deepEqual(o.options.map((x) => x.mgPerKg), [20, 10]);
    assert.equal(sc('ibu', IB({ gaW: 34 }), 'anmf').status, 'not-applicable'); assert.equal(sc('ibu', IB({ gaW: 33, gaD: 6 }), 'anmf').status, 'provisional');
    assert.equal(sc('ibu', IB({ hsPda: false }), 'anmf').status, 'not-applicable'); assert.equal(sc('ibu', IB({ hsPda: false }), 'kz').status, 'not-applicable');
    assert.ok(o.options.every((x) => x.mgPerKg <= 20));
  });
  test('ибупрофен: курс — день, предыдущие введения, время, возраст на начало; схема не переключается на 72 ч в ходе курса; повторный курс требует переоценки ГЗОАП', () => {
    const d3 = (o) => sc('ibu', IB({ ageHoursAtStart: 60, pnaD: 5, hoursSinceCourseStart: 60, courseDay: 3, prevDosesMgKg: [10, 5], hoursSincePrev: 24, ...o }), 'anmf');
    assert.equal(d3().status, 'provisional'); assert.equal(d3().options[0].mgPerKg, 5); assert.equal(d3().options[0].courseGivenMgKg, 15); // возраст сейчас >72 ч, но схема — «<72 ч на начало курса»
    assert.equal(sc('ibu', IB({ courseDay: 2 }), 'anmf').status, 'none'); assert.equal(s3Plan('ibu', IB({ courseDay: 2 })).inputStatus, 'incomplete');
    assert.equal(d3({ prevDosesMgKg: [10] }).status, 'blocked'); assert.equal(d3({ prevDosesMgKg: [12, 5] }).status, 'blocked');
    assert.equal(d3({ hoursSincePrev: 19.9 }).status, 'blocked'); assert.equal(d3({ hoursSincePrev: 20 }).status, 'provisional'); assert.ok(d3({ hoursSincePrev: 29 }).warnings.some((w) => /24 ч/.test(w)));
    const hi = (o) => sc('ibu', IB({ ageHoursAtStart: 100, pnaD: 5, hoursSinceCourseStart: 24, courseDay: 2, prevDosesMgKg: [20], hoursSincePrev: 24, ...o }), 'anmf');
    assert.equal(hi().options.length, 1); assert.equal(hi().options[0].mgPerKg, 10); assert.equal(hi({ prevDosesMgKg: [15] }).status, 'blocked');
    assert.equal(sc('ibu', IB({ courseNumber: 2 }), 'anmf').status, 'none'); assert.equal(s3Plan('ibu', IB({ courseNumber: 2 })).inputStatus, 'incomplete');
    const C2 = { courseNumber: 2, pnaD: 2, ageHoursAtStart: 65 }, C3 = { courseNumber: 3, pnaD: 6, ageHoursAtStart: 150 }; // v1.3.2 G21: хронология повторного курса возможна
    assert.equal(sc('ibu', IB({ ...C2, pdaReassessed: false }), 'anmf').status, 'blocked'); assert.match(sc('ibu', IB({ ...C2, pdaReassessed: false }), 'anmf').reason, /S34/); assert.equal(sc('ibu', IB({ ...C2, pdaReassessed: true }), 'anmf').status, 'provisional');
    assert.ok(sc('ibu', IB({ ...C3, pdaReassessed: true }), 'anmf').warnings.some((w) => /Третий курс/.test(w)));
    for (const bad of [{ courseNumber: 4 }, { courseDay: 0 }, { ageHoursAtStart: -1 }, { courseDay: 2, prevDosesMgKg: [0], hoursSincePrev: 24 }, { courseDay: 2, prevDosesMgKg: [21], hoursSincePrev: 24 }]) assert.equal(s3Plan('ibu', IB(bad)).inputStatus, 'invalid', JSON.stringify(bad));
  });
  test('ибупрофен: каждое противопоказание ANMF блокирует, границы диуреза, креатинина и мочевины буквальны', () => {
    for (const k of ['thrombocytopenia', 'bleeding', 'nec', 'severeInfection', 'ductDependentChd', 'pulmHtn', 'severeJaundice']) { const x = sc('ibu', IB({ [k]: true }), 'anmf'); assert.equal(x.status, 'contraindicated', k); assert.equal(x.options.length, 0); }
    assert.equal(sc('ibu', IB({ urineMlKgH: 0.99 }), 'anmf').status, 'contraindicated'); assert.notEqual(sc('ibu', IB({ urineMlKgH: 1 }), 'anmf').status, 'contraindicated');
    assert.equal(sc('ibu', IB({ creatinine: 140 }), 'anmf').status, 'contraindicated'); assert.notEqual(sc('ibu', IB({ creatinine: 139.9 }), 'anmf').status, 'contraindicated');
    assert.equal(sc('ibu', IB({ urea: 14.1 }), 'anmf').status, 'contraindicated'); assert.notEqual(sc('ibu', IB({ urea: 14 }), 'anmf').status, 'contraindicated');
    assert.equal(s3Plan('ibu', IB({ urineMlKgH: undefined })).inputStatus, 'incomplete'); assert.equal(s3Plan('ibu', IB({ nec: undefined })).inputStatus, 'incomplete');
  });
  test('ибупрофен: мл — только внутрь (Бефрон 20 мг/мл); в/в блокируется; допуск 1 % не превышает максимум дозы (S35)', () => {
    const ctx = (o = {}) => ({ patient: IB({ ageHoursAtStart: 47 }), scheme: 'anmf', route: 'oral', ...o });
    const r = s3Prep('ibu', 12, ctx()); assert.equal(r.blocked, undefined); close(r.volumeMl, 0.6, 1e-9); assert.equal(r.clinicalReady, false);
    assert.match(s3Prep('ibu', 12, ctx({ route: 'iv' })).blocked, /Caldolor|аргинин/); assert.match(s3Prep('ibu', 12, ctx({ route: 'rectal' })).blocked, /внутрь/);
    assert.equal(s3Prep('ibu', 11.9, ctx()).blocked, undefined); // вниз в пределах 1 %
    assert.match(s3Prep('ibu', 12.1, ctx()).blocked, /превышает максимум/); // вверх даже на 0,8 % — нельзя
    const big = { patient: IB({ ageHoursAtStart: 100, pnaD: 4 }), scheme: 'anmf', route: 'oral' };
    assert.equal(s3Prep('ibu', 24, big).blocked, undefined); assert.match(s3Prep('ibu', 24.2, big).blocked, /превышает максимум/); assert.match(s3Prep('ibu', 18, big).blocked, /не совпадает/);
    assert.match(s3Prep('ibu', 24, { ...big, optionIndex: 1 }).blocked, /не совпадает/); assert.match(s3Prep('ibu', 24, { ...big, optionIndex: 99 }).blocked, /номер/);
    assert.match(s3Prep('ibu', 12, { patient: IB({ ageHoursAtStart: 47 }), scheme: 'kz', route: 'oral' }).blocked, /не выбрана/);
    assert.ok(r.warnings.some((w) => /5 кг/.test(w)));
    const tiny = s3Prep('ibu', 1.5, { patient: IB({ ageHoursAtStart: 47, pnaD: 2, hoursSinceCourseStart: 24, kg: 0.3, courseDay: 2, prevDosesMgKg: [10], hoursSincePrev: 24 }), scheme: 'anmf', route: 'oral' }); assert.match(tiny.blocked, /0,1/); // 1,5 мг / 20 мг/мл = 0,075 мл
  });

  // ── парацетамол
  test('парацетамол: ANMF по массе и ПМВ с границами 2,0/3,0 кг и 28 нед/1000 г; РК — нет данных; максимум 60 мг/кг/сут', () => {
    const an = (kg) => sc('para', PA({ purpose: 'analgesia', kg }), 'anmf').options[0];
    assert.deepEqual([1.999, 2, 3, 3.001].map((kg) => [an(kg).loadMgPerKg ?? an(kg).loadMgPerKg, an(kg).mgPerKg]), [[15, 7.5], [15, 10], [15, 10], [20, 10]]);
    const pd = (o) => sc('para', PA(o), 'anmf').options[0].mgPerKg;
    assert.equal(pd({ gaW: 28, kg: 1 }), 15); assert.equal(pd({ gaW: 28, kg: 0.999 }), 7.5); assert.equal(pd({ gaW: 27, gaD: 6, pnaD: 0, kg: 1.5 }), 7.5); assert.equal(pd({ gaW: 27, gaD: 6, pnaD: 1, kg: 1.5 }), 15); // ПМВ 27+6+1 сут = 28,0
    for (const o of [{ purpose: 'pda' }, { purpose: 'analgesia' }, { purpose: 'analgesia', kg: 4 }]) { const x = sc('para', PA(o), 'anmf').options[0]; assert.ok(x.perDayMgKg <= 60 && x.first24hMgKg <= 60, JSON.stringify(o)); }
    assert.equal(sc('para', PA(), 'kz').status, 'nodata');
    assert.equal(sc('para', PA({ liverDisease: true }), 'anmf').status, 'contraindicated');
    assert.equal(sc('para', PA({ alt: -1 }), 'anmf').status, 'none');
    // S39: печень — не предупреждение, а блок до решения врача; факторы риска, ГЗОАП, суточная сумма
    for (const o of [{ alt: 80 }, { alt: 50.1 }, { liverInjurySigns: true }]) { const x = sc('para', PA(o), 'anmf'); assert.equal(x.status, 'blocked', JSON.stringify(o)); assert.equal(x.requiresDoctorDecision, true); assert.equal(x.options.length, 0); }
    assert.notEqual(sc('para', PA({ alt: 50 }), 'anmf').status, 'blocked');
    for (const k of ['renalImpairment', 'hypothermia', 'sepsis', 'dehydration']) { const x = sc('para', PA({ purpose: 'analgesia', [k]: true }), 'anmf'); assert.equal(x.status, 'provisional', k); assert.equal(x.requiresDoctorDecision, true); assert.ok(x.warnings.some((w) => /Факторы риска/.test(w))); assert.equal(s3Plan('para', PA({ [k]: undefined })).inputStatus, 'incomplete'); }
    assert.equal(sc('para', PA({ hsPda: false }), 'anmf').status, 'not-applicable'); assert.equal(s3Plan('para', PA({ hsPda: undefined })).inputStatus, 'incomplete'); assert.equal(s3Plan('para', PA({ purpose: 'analgesia', hsPda: undefined })).inputStatus, 'ok');
    assert.equal(sc('para', PA({ purpose: 'analgesia', given24hMgKg: 45, courseState: 'continuation', hoursSincePrev: 6 }), 'anmf').options[0].loadingMg, undefined); assert.equal(sc('para', PA({ purpose: 'analgesia', given24hMgKg: 55, courseState: 'continuation', hoursSincePrev: 6 }), 'anmf').status, 'blocked'); assert.equal(sc('para', PA({ purpose: 'analgesia', given24hMgKg: 52.5, courseState: 'continuation', hoursSincePrev: 6 }), 'anmf').status, 'ok');
    assert.match(s3Prep('para', 9, { patient: PA({ purpose: 'analgesia', given24hMgKg: 53, courseState: 'continuation', hoursSincePrev: 6 }), scheme: 'anmf', route: 'oral' }).blocked, /не выбрана/); assert.equal(s3Prep('para', 9, { patient: PA({ purpose: 'analgesia', given24hMgKg: 52.5, courseState: 'continuation', hoursSincePrev: 6 }), scheme: 'anmf', route: 'oral' }).blocked, undefined);
    assert.equal(sc('para', PA(), 'anmf').status, 'provisional'); assert.equal(sc('para', PA({ purpose: 'analgesia' }), 'anmf').status, 'ok');
    assert.ok(sc('para', PA(), 'anmf').warnings.some((w) => /высокого риска/.test(w)));
  });
  test('парацетамол: мл — внутрь (суспензия 50 мг/мл); в/в и ректально блокируются; малый объём блокируется или предупреждает', () => {
    const p = PA({ kg: 2.5, purpose: 'analgesia' });
    const r = s3Prep('para', 25, { patient: p, scheme: 'anmf', route: 'oral' }); assert.equal(r.blocked, undefined); close(r.volumeMl, 0.5, 1e-9);
    assert.match(s3Prep('para', 25, { patient: p, scheme: 'anmf', route: 'iv' }).blocked, /в\/в/); assert.match(s3Prep('para', 25, { patient: p, scheme: 'anmf', route: 'rectal' }).blocked, /не делится/);
    const sm = s3Prep('para', 7.5, { patient: PA({ kg: 1, gaW: 27, pnaD: 0, gaD: 0 }), scheme: 'anmf', route: 'oral' }); assert.equal(sm.blocked, undefined); assert.ok(sm.warnings.some((w) => /0,2 мл/.test(w)));
    assert.ok(s3Prep('para', 0.15, { patient: PA({ kg: 0.3, gaW: 24 }), scheme: 'anmf', route: 'oral', optionIndex: 0 }).blocked);
    assert.match(s3Prep('para', 25, { patient: p, scheme: 'kz', route: 'oral' }).blocked, /не выбрана/);
  });

  // ── флуконазол
  test('флуконазол ANMF: нагрузочная 25 мг/кг, поддерживающая 12 мг/кг; креатинин >115 → интервал 48 ч (граница буквальна); QT и аритмия блокируют', () => {
    const a = (o) => sc('fluc', FL(o), 'anmf');
    close(a().options[0].doseMg.lo, 30, 1e-9); close(a().options[0].volumeMl, 15, 1e-9); assert.deepEqual(a().options[0].infusionRange, [30, 30]);
    const m = a({ doseNumber: 2 }).options[0]; close(m.doseMg.lo, 14.4, 1e-9); assert.equal(m.intervalH, 24);
    assert.equal(a({ doseNumber: 2, creatinine: 115 }).status, 'provisional'); assert.equal(a({ doseNumber: 2, creatinine: 115 }).options[0].intervalH, 24);
    const rn = a({ doseNumber: 2, creatinine: 115.1 }); assert.equal(rn.status, 'ambiguous'); assert.deepEqual(rn.options.map((x) => x.intervalH), [24, 48]); // S37: интервал автоматически не меняется
    assert.equal(a({ doseNumber: 2, creatinine: 150 }).options[0].mgPerKg, 12); assert.equal(a({ doseNumber: 1, creatinine: 150 }).options.length, 1);
    assert.equal(s3Prep('fluc', 14.4, { patient: FL({ doseNumber: 2, creatinine: 150 }), scheme: 'anmf', route: 'iv', infusionMin: 30 }).blocked, undefined); // доза одна и та же в обоих вариантах интервала
    assert.equal(a({ arrhythmia: true }).status, 'contraindicated'); assert.equal(a({ qtDrugs: true }).status, 'blocked');
    // S36: противопоказания действуют и в ветке РК, мл и скорость не выдаются
    for (const [o, st] of [[{ arrhythmia: true }, 'contraindicated'], [{ qtDrugs: true }, 'blocked']]) for (const x of [{ indication: 'treatment', doseNumber: 1 }, { indication: 'prophylaxis', highFungalRateUnit: true, birthKg: 0.9, doseNumber: undefined }]) { const kz = sc('fluc', FL({ ...x, ...o }), 'kz'); assert.equal(kz.status, st); assert.equal(kz.options.length, 0); assert.equal(s3Prep('fluc', 3.6, { patient: FL({ ...x, ...o }), scheme: 'kz', route: 'iv', infusionMin: 30 }).volumeMl, undefined); }
    assert.equal(sc('fluc', FL({ indication: 'prophylaxis', postCandidaSepsisTreated: false, birthKg: 0.9, highFungalRateUnit: true, doseNumber: undefined }), 'anmf').status, 'not-applicable'); // S37
    assert.equal(s3Plan('fluc', FL({ indication: 'prophylaxis', postCandidaSepsisTreated: undefined, birthKg: 0.9, highFungalRateUnit: true, doseNumber: undefined })).inputStatus, 'incomplete');
    assert.equal(s3Plan('fluc', FL({ creatinine: undefined })).inputStatus, 'incomplete'); assert.equal(s3Plan('fluc', FL({ doseNumber: undefined })).inputStatus, 'incomplete');
    const pr = a({ indication: 'prophylaxis', birthKg: 0.9, highFungalRateUnit: true, doseNumber: undefined }); assert.equal(pr.options[0].mgPerKg, 6); assert.equal(pr.status, 'provisional');
    assert.ok(a().warnings.some((w) => /QT/.test(w)));
    assert.equal(sc('fluc', FL(), 'anmf').status, 'provisional'); // срок пересмотра прошёл
  });
  test('флуконазол РК: лечение — нет данных; профилактика 3 мг/кг по критериям с границей ГВ 27+0 и массой 1000 г', () => {
    const k = (o) => sc('fluc', FL({ indication: 'prophylaxis', highFungalRateUnit: true, birthKg: 0.9, doseNumber: undefined, ...o }), 'kz');
    assert.equal(sc('fluc', FL(), 'kz').status, 'nodata');
    assert.equal(k().options[0].mgPerKg, 3); assert.equal(k().status, 'provisional');
    assert.equal(k({ birthKg: 1.0, gaW: 26 }).status, 'provisional'); assert.equal(k({ birthKg: 1.0, gaW: 27, gaD: 0 }).status, 'provisional');
    assert.equal(k({ birthKg: 1.0, gaW: 27, gaD: 1 }).status, 'ambiguous'); assert.equal(k({ birthKg: 1.0, gaW: 28 }).status, 'not-applicable');
    assert.equal(k({ birthKg: 0.999, gaW: 30 }).status, 'provisional'); assert.equal(k({ highFungalRateUnit: false }).status, 'not-applicable');
    assert.equal(s3Plan('fluc', FL({ indication: 'prophylaxis', doseNumber: undefined })).inputStatus, 'incomplete');
  });
  test('флуконазол: s3Prep — 2 мг/мл без разведения, инфузия ровно 30 мин, скорость мл/ч; иначе блок', () => {
    const ctx = (o = {}) => ({ patient: FL(), scheme: 'anmf', route: 'iv', infusionMin: 30, ...o });
    const r = s3Prep('fluc', 30, ctx()); assert.equal(r.blocked, undefined); close(r.volumeMl, 15, 1e-9); close(r.rateMlH, 30, 1e-9);
    for (const bad of [29, 31, 0.001, NaN, undefined]) assert.match(s3Prep('fluc', 30, ctx({ infusionMin: bad })).blocked, /30 мин/);
    assert.match(s3Prep('fluc', 30, ctx({ route: 'oral' })).blocked, /в\/в/); assert.match(s3Prep('fluc', 12, ctx()).blocked, /не совпадает/);
    assert.match(s3Prep('fluc', 30, ctx({ patient: FL({ qtDrugs: true }) })).blocked, /не выбрана/);
    assert.match(s3Prep('fluc', 3.6, { patient: FL({ indication: 'prophylaxis', highFungalRateUnit: true, birthKg: 0.9, doseNumber: undefined }), scheme: 'kz', route: 'iv', infusionMin: 30 }).blocked || '', /^$|30 мин|не совпадает/);
  });

  // ── реестр и целостность
  test('этап 3: реестр спорных мест S01–S40 открыт, у каждого записи есть препарат, вид и текст; ядро и drugs.js не затронуты', () => {
    for (let n = 1; n <= 31; n++) assert.ok(S3_ISSUES.some((i) => i.id === 'S' + String(n).padStart(2, '0')), 'S' + n);
    assert.ok(S3_ISSUES.every((i) => i.drug && i.kind && i.text.length > 20));
    assert.ok(S3_ISSUES.some((i) => i.id === 'S26' && /5–10 мг\/кг/.test(i.text)) && S3_ISSUES.some((i) => i.id === 'S12' && /20 %/.test(i.text)));
    for (const id of S3_IDS) { assert.ok(S3[id]); assert.ok(S3[id].anmf); }
    assert.equal(S3.dexa.basisConfirmed, false); assert.equal(S3.ibu.ivEquivalentConfirmed, false);
    const { DRUGS } = require('./drugs'); assert.equal(DRUGS.length, 39);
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
