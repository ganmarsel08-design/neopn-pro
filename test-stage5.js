'use strict';
// Тесты этапа 5: фитоменадион, Виталипид, витамин E, Ферровит-С, фуросемид, Иммунорел, Амфолип, ганцикловир, офтальмологические и остальные. Запуск отдельно: node test-stage5.js
const assert = require('node:assert/strict');
const { S5_PRODUCTS, S5, S5_IDS, S5_ISSUES, s5Plan, s5Prep: s5PrepRaw, s5Check, s5Keys } = require('./stage5');
const { DRUGS } = require('./drugs');
// v1.3 (S85/S93): подтверждение концентрации — число, равное используемому. Фикстуры старых тестов, где stockConfirmed===true, дополняются
// формой и числом, равным используемой концентрации; тест несоответствия — в test-v13.js. Входы без stockConfirmed не трогаются.
const s5Prep = (id, dose, ctx) => {
  if (!ctx || ctx.stockConfirmed !== true) return s5PrepRaw(id, dose, ctx);
  const c = ((DRUGS.find((d) => d.id === id) || {}).conc || [])[0] || {};
  const pr = S5_PRODUCTS[id] || {};
  const add = { stockProduct: pr.code, stockFormCode: pr.form, stockManufacturer: 'производитель по упаковке', stockSourceType: 'instruction' };
  if (ctx.capsuleIU !== undefined) add.stockConfirmedIU = ctx.capsuleIU;
  else if (ctx.ironMgPerMl !== undefined) add.stockConfirmedMgMl = ctx.ironMgPerMl;
  else if (ctx.pharmacyConcMgMl !== undefined) add.stockConfirmedMgMl = ctx.pharmacyConcMgMl;
  else if (c.g) add.stockConfirmedGMl = c.g; else if (c.mg) add.stockConfirmedMgMl = c.mg;
  return s5PrepRaw(id, dose, { ...add, ...ctx });
};

const B = (o = {}) => ({ kg: 1.2, gaW: 28, gaD: 0, pnaD: 20, ...o });
const safe = { severeHypoK: false, severeHypoNa: false, hypovolaemia: false, hypotension: false, severeJaundice: false, hypersensitivity: false };
const mk = {
  vitk: (o) => B({ birthKg: 2, indication: 'prophylaxis', route: 'im', givenMg24h: 0, prophylaxisGiven: false, ...o }),
  vitalip: (o) => B({ lipidEmulsionPrescribed: true, hypervitaminosis: false, hypersensitivity: false, eggSoyPeanutAllergy: false, severeLipidDisorder: false, shock: false, ...o }),
  vite: (o) => B({ route: 'oral', ...o }),
  iron: (o) => B({ indication: 'prophylaxis', ferritin: 100, multipleTransfusions: false, transfusionLast7d: false, birthKg: 1.2, dietIronKnown: true, dietIronMgKgDay: 0, ...o }),
  furo: (o) => B({ indication: 'other', route: 'iv', mode: 'bolus', firstDose: true, ...safe, ...o }),
  ivig: (o) => B({ pnaD: 1, consentObtained: true, ivigIndicationConfirmed: true, doseNumber: 1, givenGKg24h: 0, priorAnaphylaxis: false, igaDeficiencyAntibodies: false, ...o }),
  amphol: (o) => B({ formLipidComplex: true, ampIndicationConfirmed: true, candidiasisSite: 'systemic', renalFunctionChecked: true, monitoringPlanned: true, ...o }),
  ganc: (o) => B({ kg: 2.5, birthKg: 2.4, cmvForm: 'congenital', gaW: 36, anc: 2, platelets: 150, hbGL: 150, hypersensitivity: false, symptomatic: true, cmvIndicationConfirmed: true, cmvSeverityConfirmed: true, renalFunctionNormal: true, liverChecked: true, cbcCurrentConfirmed: true, previousDosesChecked: true, courseDays: 0, cbcHoursAgo: 12, ...o }),
  mydr: (o) => B({ ophthalmologistOrder: true, ...o }), rani: (o) => B({ ophthalmologistOrder: true, ...o }),
  levo: (o) => B(o), bud: (o) => B({ cldConfirmed: true, courseDay: 3, hypersensitivity: false, ...o }), metoc: (o) => B(o), etam: (o) => B(o),
};
const C = { stockConfirmed: true, stockSource: 'инструкция препарата, серия 1, проверил фармацевт' };
const FB = { fluidBudgetMlKgDay: 150 };
const sc = (id, p, s) => s5Plan(id, p).schemes[s];

function run(test, close) {
  test('этап 5: пустые и неверные входы — расчёта нет, clinicalReady:false везде, все 14 препаратов', () => {
    assert.equal(S5_IDS.length, 14);
    for (const id of S5_IDS) {
      const keys = s5Keys(id);
      const inc = s5Plan(id, {}); assert.equal(inc.inputStatus, 'incomplete'); assert.equal(inc.clinicalReady, false);
      for (const s of keys) { assert.equal(inc.schemes[s].status, 'none'); assert.equal(inc.schemes[s].options.length, 0); assert.equal(inc.schemes[s].clinicalReady, false); }
      const ok = s5Plan(id, mk[id]()); assert.equal(ok.inputStatus, 'ok', id + ' ' + ok.errors + ok.missing);
      for (const s of keys) { assert.equal(ok.schemes[s].clinicalReady, false); for (const o of ok.schemes[s].options) assert.equal(o.clinicalReady, false); }
      for (const bad of [{ kg: NaN }, { kg: 1200 }, { kg: -1 }, { gaW: 21 }, { gaD: 7 }, { pnaD: 1.5 }, { kg: Infinity }, { kg: Number.MAX_VALUE }]) assert.equal(s5Plan(id, mk[id](bad)).inputStatus, 'invalid', id + JSON.stringify(bad));
      for (const k of Object.keys(mk[id]())) { const p = mk[id](); delete p[k]; assert.equal(s5Plan(id, p).inputStatus, 'incomplete', id + ' ' + k); assert.match(s5Plan(id, p).schemes[keys[0]].reason, new RegExp(k)); }
    }
    assert.throws(() => s5Plan('xx', {}));
    assert.deepEqual(s5Check('vitk', null).errors, ['нет данных пациента']);
    assert.equal(s5Plan('vitk', mk.vitk({ route: 'oral' })).inputStatus, 'invalid');
    assert.equal(s5Plan('vitk', mk.vitk({ prophylaxisGiven: 'нет' })).inputStatus, 'invalid');
    assert.equal(s5Plan('amphol', mk.amphol()).schemes.idsa.status, 'provisional'); assert.deepEqual(s5Keys('amphol'), ['kz', 'anmf', 'idsa']);
  });

  test('фитоменадион: ANMF в/м 1 мг только при массе при рождении ≥1,5 кг; <1,5 кг блокируется (строка источника искажена); форма Амри-К не подтверждена — мл блок', () => {
    const a = sc('vitk', mk.vitk({ birthKg: 2 }), 'anmf'); assert.equal(a.status, 'provisional'); assert.equal(a.options[0].lo, 1);
    const lw = sc('vitk', mk.vitk({ birthKg: 1.2 }), 'anmf'); assert.equal(lw.status, 'provisional'); assert.equal(lw.options[0].lo, 0.5); assert.equal(lw.options[0].hi, 0.5); // S54: <1500 г — 0,5 мг в/м
    assert.equal(sc('vitk', mk.vitk({ birthKg: 1.5 }), 'anmf').options[0].lo, 1);
    assert.match(s5Prep('vitk', 0.5, { patient: mk.vitk({ birthKg: 1.2 }), scheme: 'anmf', formConfirmed: true, ...C }).blocked, /меньше 0,1 мл/);
    assert.match(s5Prep('vitk', 1, { patient: mk.vitk({ birthKg: 2 }), scheme: 'anmf', formConfirmed: true, stockConfirmed: true }).blocked, /stockSource/);
    assert.match(s5Prep('vitk', 1, { patient: mk.vitk({ birthKg: 2 }), scheme: 'anmf', formConfirmed: true }).blocked, /stockConfirmed/);
    assert.equal(sc('vitk', mk.vitk({ givenMg24h: 0.5 }), 'anmf').status, 'blocked'); // S86
    const vk = { indication: 'vkdb', route: 'iv', doctorPresent: true, cannotUseImOral: true };
    assert.equal(sc('vitk', mk.vitk({ ...vk, doseNumber: 1, givenMg24h: 1 }), 'anmf').status, 'blocked');
    assert.equal(sc('vitk', mk.vitk({ ...vk, doseNumber: 2, hoursSincePrev: 5, givenMg24h: 0 }), 'anmf').status, 'blocked');
    assert.equal(sc('vitk', mk.vitk({ ...vk, doseNumber: 2, hoursSincePrev: 5, givenMg24h: 1 }), 'anmf').status, 'provisional');
    assert.equal(sc('vitk', mk.vitk({ prophylaxisGiven: true }), 'anmf').status, 'blocked');
    const pt = mk.vitk();
    assert.match(s5Prep('vitk', 1, { patient: pt, scheme: 'anmf' }).blocked, /форма/);
    const r = s5Prep('vitk', 1, { patient: pt, scheme: 'anmf', formConfirmed: true, ...C }); assert.equal(r.blocked, undefined); close(r.volumeMl, 0.1, 1e-9); assert.equal(r.clinicalReady, false);
    assert.match(s5Prep('vitk', 1.05, { patient: pt, scheme: 'anmf', formConfirmed: true, ...C }).blocked, /превышает максимум/); // допуск 1 % только вниз
    assert.match(s5Prep('vitk', 0.995, { patient: pt, scheme: 'anmf', formConfirmed: true, ...C }).blocked, /меньше 0,1 мл/); // допуск 1 % вниз не позволяет уйти ниже мерного объёма
    assert.match(s5Prep('vitk', 0.5, { patient: pt, scheme: 'anmf', formConfirmed: true, ...C }).blocked, /ниже варианта/);
  });

  test('фитоменадион в/в: нужны невозможность в/м и присутствие врача; разведение 0,2+1,8=1 мг/мл, не быстрее 1 мг/мин, максимум 1 мг', () => {
    const base = { kg: 3, birthKg: 3, gaW: 38, gaD: 0, pnaD: 3 };
    assert.equal(sc('vitk', mk.vitk({ ...base, route: 'iv', cannotUseImOral: false, doctorPresent: true }), 'anmf').status, 'blocked');
    assert.equal(sc('vitk', mk.vitk({ ...base, route: 'iv', cannotUseImOral: true, doctorPresent: false }), 'anmf').status, 'blocked');
    const p = mk.vitk({ ...base, route: 'iv', cannotUseImOral: true, doctorPresent: true });
    const a = sc('vitk', p, 'anmf'); assert.equal(a.status, 'provisional'); close(a.options[0].lo, 0.6, 1e-9); close(a.options[0].hi, 1.2, 1e-9);
    assert.match(s5Prep('vitk', 0.9, { patient: p, scheme: 'anmf', formConfirmed: true, ...C }).blocked, /растворитель/);
    const r = s5Prep('vitk', 0.9, { patient: p, scheme: 'anmf', formConfirmed: true, ...C, diluent: 'nacl09' }); close(r.volumeMl, 0.9, 1e-9); close(r.minInjectionMin, 0.9, 1e-9); assert.equal(r.stockMl, undefined); assert.equal(r.standardSolution.concentrateMl, 0.2); assert.equal(r.standardSolution.totalMl, 2); assert.equal(r.drawMl, 0.9); // S81
    assert.match(s5Prep('vitk', 1.1, { patient: p, scheme: 'anmf', formConfirmed: true, ...C, diluent: 'nacl09' }).blocked, /максимум 1 мг/);
    const t = mk.vitk({ ...base, indication: 'vkdb', route: 'iv', doctorPresent: true, cannotUseImOral: true, doseNumber: 2, hoursSincePrev: 3, givenMg24h: 1 });
    assert.match(sc('vitk', t, 'anmf').reason, /4–6/);
    assert.equal(sc('vitk', { ...t, hoursSincePrev: 5 }, 'anmf').status, 'provisional');
  });

  test('фитоменадион РК: ГБН 0,1 мг/кг только в/м, объём ниже 0,1 мл блокируется; РДС 1 мг/кг — путь не указан, объём не считается', () => {
    const h = mk.vitk({ kg: 3.5, birthKg: 3.5, gaW: 39, indication: 'hdn', route: 'im' });
    assert.equal(sc('vitk', h, 'kz').status, 'provisional'); close(sc('vitk', h, 'kz').options[0].lo, 0.35, 1e-9);
    assert.match(s5Prep('vitk', 0.35, { patient: h, scheme: 'kz', formConfirmed: true, ...C }).blocked, /меньше 0,1 мл/);
    assert.equal(sc('vitk', { ...h, route: 'iv', cannotUseImOral: true, doctorPresent: true }, 'kz').status, 'blocked');
    const r = mk.vitk({ kg: 3.5, birthKg: 3.5, gaW: 39, indication: 'rds', route: 'im' });
    assert.equal(sc('vitk', r, 'kz').status, 'provisional'); assert.match(s5Prep('vitk', 3.5, { patient: r, scheme: 'kz', formConfirmed: true, ...C }).blocked, /путь введения/);
    assert.equal(sc('vitk', mk.vitk({ indication: 'prophylaxis' }), 'kz').status, 'not-applicable');
  });

  test('Виталипид: только в липидную эмульсию; РК 4 мл/кг без предела против 10 мл/сут — конфликт; мл — доза, концентрация не нужна', () => {
    assert.equal(sc('vitalip', mk.vitalip({ lipidEmulsionPrescribed: false }), 'anmf').status, 'blocked');
    const big = mk.vitalip({ kg: 3.5, gaW: 39, pnaD: 5 });
    assert.equal(sc('vitalip', big, 'kz').status, 'conflict'); assert.equal(sc('vitalip', big, 'kz').options.length, 0);
    const a = sc('vitalip', big, 'anmf'); assert.equal(a.options[0].lo, 10);
    const sm = mk.vitalip({ kg: 2 }); close(sc('vitalip', sm, 'anmf').options[0].lo, 8, 1e-9); close(sc('vitalip', sm, 'kz').options[0].lo, 8, 1e-9);
    const VC = { stockConfirmed: true, stockSource: 'инструкция, серия 1', stockProduct: 'vitalipid-n-infant', stockFormCode: 'emulsion-ampoule', stockManufacturer: 'производитель', stockSourceType: 'instruction' }; // v1.3.2 G22
    assert.ok(s5Prep('vitalip', 8, { patient: sm, scheme: 'anmf' }).blocked);
    const r = s5Prep('vitalip', 8, { patient: sm, scheme: 'anmf', ...VC }); close(r.volumeMl, 8, 1e-9); close(r.tocopherolMg, 5.12, 1e-9);
    assert.match(s5Prep('vitalip', 11, { patient: big, scheme: 'anmf' }).blocked, /превышает максимум/);
    assert.ok(sc('vitalip', sm, 'anmf').warnings.some((x) => /токоферол/.test(x)));
  });

  test('витамин E: единицы ЕД и мг не смешиваются; парентерально блок; капсулы — только при подтверждённом содержании, доли не считаются', () => {
    for (const s of ['kz', 'anmf']) assert.equal(sc('vite', mk.vite({ route: 'parenteral' }), s).status, 'blocked');
    assert.equal(sc('vite', mk.vite(), 'kz').status, 'not-applicable');
    const p = mk.vite({ kg: 2.5, gaW: 32, pnaD: 10 }), a = sc('vite', p, 'anmf'); assert.equal(a.options[0].unit, 'ЕД'); close(a.options[0].lo, 15, 1e-9); close(a.options[0].hi, 30, 1e-9);
    assert.match(s5Prep('vite', 20, { patient: p, scheme: 'anmf' }).blocked, /не подтверждено/);
    assert.match(s5Prep('vite', 20, { patient: p, scheme: 'anmf', capsuleIU: 10 }).blocked, /не подтверждено/);
    assert.equal(s5Prep('vite', 20, { patient: p, scheme: 'anmf', capsuleIU: 10, capsuleConfirmed: true, ...C }).capsules, 2);
    assert.match(s5Prep('vite', 20, { patient: p, scheme: 'anmf', capsuleIU: 15, capsuleConfirmed: true, ...C }).blocked, /доли капсулы/);
    const sm1 = mk.vite({ kg: 1.2 }); // S82
    assert.match(s5Prep('vite', 14.4, { patient: sm1, scheme: 'anmf', capsuleIU: 14.5, capsuleConfirmed: true, ...C }).blocked, /вверх не округляется/);
    assert.equal(s5Prep('vite', 14.4, { patient: sm1, scheme: 'anmf', capsuleIU: 14.4, capsuleConfirmed: true, ...C }).capsules, 1);
    assert.match(s5Prep('vite', 20, { patient: p, scheme: 'anmf', capsuleIU: 10, capsuleConfirmed: true }).blocked, /stockConfirmed/);
    assert.match(s5Prep('vite', 31, { patient: p, scheme: 'anmf', capsuleIU: 31, capsuleConfirmed: true, ...C }).blocked, /превышает максимум/);
  });

  test('Ферровит-С: по элементарному железу; ферритин, трансфузии, возраст; мл только при подтверждённом содержании; РК данных нет', () => {
    assert.equal(sc('iron', mk.iron(), 'kz').status, 'nodata');
    assert.equal(sc('iron', mk.iron({ pnaD: 10 }), 'anmf').status, 'blocked');
    const p = mk.iron(), a = sc('iron', p, 'anmf'); assert.equal(a.status, 'ok'); close(a.options[0].lo, 2.4, 1e-9);
    for (const o of [{ ferritin: 400 }, { multipleTransfusions: true }, { transfusionLast7d: true }]) assert.equal(sc('iron', mk.iron(o), 'anmf').status, 'blocked');
    assert.equal(sc('iron', mk.iron({ gaW: 40, kg: 3.2, birthKg: 3.2 }), 'anmf').status, 'not-applicable');
    assert.match(s5Prep('iron', 2.4, { patient: p, scheme: 'anmf' }).blocked, /содержание элементарного железа/);
    assert.match(s5Prep('iron', 2.4, { patient: p, scheme: 'anmf', ironMgPerMl: 5 }).blocked, /содержание элементарного железа/);
    close(s5Prep('iron', 2.4, { patient: p, scheme: 'anmf', ironMgPerMl: 6, contentConfirmed: true, ...C, ...FB }).volumeMl, 0.4, 1e-9);
    assert.match(s5Prep('iron', 2.4, { patient: p, scheme: 'anmf', ironMgPerMl: 6, contentConfirmed: true, ...C }).blocked, /остаток жидкости/); // S78
    assert.match(s5Prep('iron', 2.4, { patient: p, scheme: 'anmf', ironMgPerMl: 0.001, contentConfirmed: true, ...C, ...FB }).blocked, /остатка жидкости/);
    assert.match(s5Prep('iron', 2.4, { patient: p, scheme: 'anmf', ironMgPerMl: 6, contentConfirmed: true, ...FB }).blocked, /stockConfirmed/);
    const an = mk.iron({ indication: 'anemia' }); close(sc('iron', an, 'anmf').options[0].hi, 7.2, 1e-9);
    assert.match(s5Prep('iron', 7.4, { patient: an, scheme: 'anmf', ironMgPerMl: 6, contentConfirmed: true, ...C, ...FB }).blocked, /превышает максимум/);
  });

  test('фуросемид: противопоказания блокируют обе схемы; интервал по ГВ и возрасту; болюс и инфузия по ANMF; внутрь не считается', () => {
    for (const k of ['severeHypoK', 'severeHypoNa', 'hypovolaemia', 'hypotension', 'severeJaundice', 'hypersensitivity']) for (const s of ['kz', 'anmf']) assert.equal(sc('furo', mk.furo({ [k]: true }), s).status, 'contraindicated', k + s);
    assert.deepEqual(sc('furo', mk.furo(), 'anmf').options[0].intervalH, 24);
    assert.deepEqual(sc('furo', mk.furo({ gaW: 33, kg: 2.2 }), 'anmf').options[0].intervalH, [12, 24]);
    assert.deepEqual(sc('furo', mk.furo({ gaW: 25, kg: 1.5, pnaD: 70 }), 'anmf').options[0].intervalH, [12, 24]); // S79: по ПМВ, не по ГВ
    assert.deepEqual(sc('furo', mk.furo({ gaW: 30, kg: 2.5, pnaD: 70 }), 'anmf').options[0].intervalH, 12);
    assert.ok(sc('furo', mk.furo({ gaW: 30, kg: 2.5, pnaD: 70 }), 'anmf').warnings.some((x) => /ПМВ/.test(x)));
    assert.deepEqual(sc('furo', mk.furo({ gaW: 39, kg: 3.2, pnaD: 10 }), 'anmf').options[0].intervalH, 12);
    assert.deepEqual(sc('furo', mk.furo({ gaW: 39, kg: 3.2, pnaD: 40 }), 'anmf').options[0].intervalH, [8, 12]);
    const rep = mk.furo({ firstDose: false, hoursSincePrev: 10 }); assert.equal(sc('furo', rep, 'anmf').status, 'blocked'); assert.equal(sc('furo', rep, 'kz').status, 'blocked');
    assert.equal(sc('furo', mk.furo({ firstDose: false }), 'anmf') && s5Plan('furo', mk.furo({ firstDose: false })).inputStatus, 'incomplete');
    const p = mk.furo(), r = s5Prep('furo', 1.2, { patient: p, scheme: 'anmf', route: 'iv', ...C }); close(r.volumeMl, 0.12, 1e-9); assert.ok(r.minInjectionMin >= 2);
    const sm = mk.furo({ kg: 0.8, gaW: 26 });
    assert.match(s5Prep('furo', 0.8, { patient: sm, scheme: 'anmf', route: 'iv', ...C }).blocked, /меньше 0,1 мл/);
    const dl = s5Prep('furo', 0.8, { patient: sm, scheme: 'anmf', route: 'iv', diluted: true, ...C }); close(dl.volumeMl, 1.6, 1e-9); close(dl.drawMl, 1.6, 1e-9); assert.equal(dl.stockMl, undefined); assert.equal(dl.standardSolution.totalMl, 10); assert.equal(dl.standardSolution.concentrateMl, 0.5); // S81
    assert.match(s5Prep('furo', 1.2, { patient: p, scheme: 'anmf', route: 'oral', ...C }).blocked, /не совпадает/);
    const po = mk.furo({ route: 'oral' }); assert.match(s5Prep('furo', 1.2, { patient: po, scheme: 'anmf', route: 'iv', ...C }).blocked, /не совпадает|только в\/в/); // S80
    assert.match(s5Prep('furo', 1.2, { patient: p, scheme: 'anmf', ...C }).blocked, /явно указан/);
    assert.match(s5Prep('furo', 2.5, { patient: p, scheme: 'anmf', route: 'iv', ...C }).blocked, /превышает максимум/);
    const inf = mk.furo({ mode: 'infusion' }), ia = sc('furo', inf, 'anmf'); close(ia.options[0].hi, 0.24, 1e-9);
    assert.match(s5Prep('furo', 0.12, { patient: inf, scheme: 'anmf', route: 'iv', ...C }).blocked, /крепость/);
    close(s5Prep('furo', 0.12, { patient: inf, scheme: 'anmf', route: 'iv', strength: 'single', ...C }).rateMlH, 0.2, 1e-9);
    assert.match(s5Prep('furo', 0.3, { patient: inf, scheme: 'anmf', route: 'iv', strength: 'single', ...C }).blocked, /превышает максимум/); // выше 0,2 мг/кг/ч не считается
    const ol = mk.furo({ indication: 'oliguria', urineMlKgH: 0.5 }); assert.equal(sc('furo', ol, 'kz').status, 'provisional'); assert.equal(sc('furo', mk.furo({ indication: 'oliguria', urineMlKgH: 2 }), 'kz').status, 'not-applicable');
    assert.match(s5Prep('furo', 1.2, { patient: ol, scheme: 'kz', route: 'oral', ...C }).blocked, /не совпадает|путь введения|только в\/в/);
  });

  test('Иммунорел: скорости Privigen не переносятся; согласие; РК первые 3 суток и 12 ч; максимум 2 г/кг/сут; объём — из подтверждённой концентрации 0,1 г/мл', () => {
    assert.equal(sc('ivig', mk.ivig({ consentObtained: false }), 'kz').status, 'blocked');
    assert.equal(sc('ivig', mk.ivig({ pnaD: 3 }), 'kz').status, 'blocked');
    const p = mk.ivig({ kg: 3 }), k = sc('ivig', p, 'kz'); assert.equal(k.status, 'ok'); close(k.options[0].lo, 1.5, 1e-9); close(k.options[0].hi, 3, 1e-9);
    const r = s5Prep('ivig', 2.4, { patient: p, scheme: 'kz', ...C, ...FB }); close(r.volumeMl, 24, 1e-9); close(r.mlPerKg, 8, 1e-9);
    assert.equal(r.rateMlH, undefined); assert.match(r.rateBlocked, /Privigen/); assert.ok(!JSON.stringify(r).includes('25 мл/ч') || /не переносятся/.test(r.rateBlocked));
    assert.equal(sc('ivig', mk.ivig({ doseNumber: 2, hoursSincePrev: 8, repeatNeeded: true }), 'kz').status, 'blocked');
    const a = sc('ivig', mk.ivig({ kg: 3, givenGKg24h: 1.2 }), 'anmf'); assert.equal(a.status, 'provisional'); close(a.options[0].hi, 0.8 * 3, 1e-9);
    assert.equal(sc('ivig', mk.ivig({ givenGKg24h: 2 }), 'anmf').status, 'blocked');
    assert.match(s5Prep('ivig', 3.4, { patient: mk.ivig({ kg: 3, givenGKg24h: 1.2 }), scheme: 'anmf', ...C, ...FB }).blocked, /превышает максимум/);
    assert.equal(sc('ivig', mk.ivig({ ivigIndicationConfirmed: false }), 'kz').status, 'blocked'); // S83
    assert.equal(sc('ivig', mk.ivig({ doseNumber: 2, hoursSincePrev: 13, repeatNeeded: false }), 'kz').status, 'blocked');
    assert.equal(s5Plan('ivig', mk.ivig({ doseNumber: 2, hoursSincePrev: 13 })).inputStatus, 'incomplete');
    const rm = sc('ivig', mk.ivig({ kg: 3, givenGKg24h: 1.6 }), 'anmf'); assert.equal(rm.status, 'blocked'); assert.equal(rm.options.length, 0);
    assert.match(s5Prep('ivig', 2.4, { patient: p, scheme: 'kz', ...C }).blocked, /остаток жидкости/); // S78
    assert.match(s5Prep('ivig', 2.4, { patient: p, scheme: 'kz', ...C, fluidBudgetMlKgDay: 0 }).blocked, /больше 0/);
    assert.match(s5Prep('ivig', 2.4, { patient: p, scheme: 'kz', ...C, fluidBudgetMlKgDay: 301 }).blocked, /не более 300/); assert.match(s5Prep('ivig', 2.4, { patient: p, scheme: 'kz', ...C, fluidBudgetMlKgDay: 'много' }).blocked, /остаток жидкости/);
    assert.ok(S5_ISSUES.find((i) => i.id === 'S66').text.includes('Privigen'));
  });

  test('Амфолип: только липидный комплекс; ANMF-схемы нет; монографии других форм не используются; разведение и скорость заблокированы; объём — из 5 мг/мл', () => {
    assert.equal(sc('amphol', mk.amphol({ formLipidComplex: false }), 'idsa').status, 'blocked');
    assert.equal(sc('amphol', mk.amphol(), 'anmf').status, 'nodata'); assert.equal(sc('amphol', mk.amphol(), 'kz').status, 'nodata');
    const p = mk.amphol({ kg: 3 }), s = sc('amphol', p, 'idsa'); assert.equal(s.options[0].lo, 9); assert.equal(s.options[0].hi, 15);
    const joined = JSON.stringify(s5Plan('amphol', p));
    for (const bad of ['0,5–1 мг/кг/сут', '7 мг/кг', '1 мг/мл в глюкозе']) assert.ok(!s.options.some((o) => o.label.includes(bad)), bad);
    void joined;
    for (const [k, v] of [['ampIndicationConfirmed', false], ['renalFunctionChecked', false], ['monitoringPlanned', false], ['candidiasisSite', 'urinary']]) assert.equal(sc('amphol', mk.amphol({ [k]: v }), 'idsa').status, 'blocked', k); // S84
    assert.match(sc('amphol', mk.amphol({ candidiasisSite: 'urinary' }), 'idsa').reason, /мочевыводящих/);
    const r = s5Prep('amphol', 9, { patient: p, scheme: 'idsa', ...C, ...FB }); close(r.volumeMl, 1.8, 1e-9); assert.equal(r.rateMlH, undefined); assert.match(r.dilutionBlocked, /инструкции производителя/);
    assert.match(s5Prep('amphol', 9, { patient: p, scheme: 'anmf' }).blocked, /не выбрана/);
    assert.match(s5Prep('amphol', 16, { patient: p, scheme: 'idsa', ...C, ...FB }).blocked, /превышает максимум/);
    assert.match(s5Prep('amphol', 9, { patient: p, scheme: 'idsa', ...C }).blocked, /остаток жидкости/);
  });

  test('ганцикловир: противопоказания ANMF блокируют обе схемы; тромбоциты — решение врача; цитотоксик — объём только по аптечной концентрации ≤10 мг/мл', () => {
    for (const o of [{ anc: 0.3 }, { hbGL: 70 }, { hypersensitivity: true }]) for (const s of ['kz', 'anmf']) assert.equal(sc('ganc', mk.ganc(o), s).status, 'contraindicated');
    const pl = sc('ganc', mk.ganc({ platelets: 20 }), 'anmf'); assert.equal(pl.status, 'blocked'); assert.equal(pl.requiresDoctorDecision, true);
    assert.equal(sc('ganc', mk.ganc({ gaW: 30 }), 'kz').status, 'not-applicable'); assert.equal(sc('ganc', mk.ganc({ symptomatic: false }), 'kz').status, 'blocked'); assert.equal(sc('ganc', mk.ganc({ symptomatic: false }), 'anmf').status, 'blocked');
    for (const k of ['cmvIndicationConfirmed', 'cmvSeverityConfirmed', 'renalFunctionNormal', 'liverChecked', 'cbcCurrentConfirmed', 'previousDosesChecked']) for (const s of ['kz', 'anmf']) { const g = sc('ganc', mk.ganc({ [k]: false }), s); assert.equal(g.status, 'blocked', k + s); assert.equal(g.options.length, 0); } // S77 assert.equal(sc('ganc', mk.ganc({ kg: 1.7, gaW: 36 }), 'kz').status, 'not-applicable');
    const p = mk.ganc(), a = sc('ganc', p, 'anmf'); close(a.options[0].lo, 15, 1e-9); assert.equal(a.options[0].intervalH, 12);
    assert.match(s5Prep('ganc', 15, { patient: p, scheme: 'anmf' }).blocked, /аптека/);
    assert.match(s5Prep('ganc', 15, { patient: p, scheme: 'anmf', pharmacyPrepared: true, pharmacyConcMgMl: 12, ...C, ...FB }).blocked, /выше 10/);
    assert.match(s5Prep('ganc', 15, { patient: p, scheme: 'anmf', pharmacyPrepared: true, pharmacyConcMgMl: 0.001, ...C, ...FB }).blocked, /остатка жидкости/); // S78
    assert.match(s5Prep('ganc', 15, { patient: p, scheme: 'anmf', pharmacyPrepared: true, pharmacyConcMgMl: 10, ...C }).blocked, /остаток жидкости/);
    assert.match(s5Prep('ganc', 15, { patient: p, scheme: 'anmf', pharmacyPrepared: true, pharmacyConcMgMl: 10, ...FB }).blocked, /stockConfirmed/);
    const r = s5Prep('ganc', 15, { patient: p, scheme: 'anmf', pharmacyPrepared: true, pharmacyConcMgMl: 10, ...C, ...FB }); close(r.volumeMl, 1.5, 1e-9); close(r.rateMlH, 1.5, 1e-9); assert.equal(r.infusionMin, 60);
    assert.ok(sc('ganc', mk.ganc({ pnaD: 28, courseDays: 25 }), 'kz').warnings.some((x) => /21 дня/.test(x)));
  });

  test('офтальмологические и остальные: мидримакс — конфликт концентраций; ранибизумаб — объём не выдаётся; левофлоксацин, этамзилат — нет данных; метоклопрамид — противопоказан; будесонид — 2 мл', () => {
    assert.equal(sc('mydr', mk.mydr({ ophthalmologistOrder: false }), 'kz').status, 'blocked');
    assert.equal(sc('mydr', mk.mydr(), 'kz').status, 'conflict'); assert.equal(sc('mydr', mk.mydr(), 'anmf').status, 'blocked'); assert.equal(sc('mydr', mk.mydr(), 'kz').options.length, 0);
    assert.equal(sc('rani', mk.rani(), 'kz').status, 'provisional'); assert.match(s5Prep('rani', 0.2, { patient: mk.rani(), scheme: 'kz' }).blocked, /специализированн/);
    assert.equal(sc('rani', mk.rani({ ophthalmologistOrder: false }), 'kz').status, 'blocked');
    for (const id of ['levo', 'etam']) for (const s of ['kz', 'anmf']) assert.equal(sc(id, mk[id](), s).status, 'nodata');
    assert.equal(sc('metoc', mk.metoc({ pnaD: 10 }), 'anmf').status, 'contraindicated'); assert.equal(sc('metoc', mk.metoc({ pnaD: 10 }), 'anmf').options.length, 0);
    const b = mk.bud(), a = sc('bud', b, 'anmf'); assert.equal(a.status, 'provisional'); close(s5Prep('bud', 0.5, { patient: b, scheme: 'anmf', ...C }).volumeMl, 2, 1e-9); assert.match(s5Prep('bud', 0.5, { patient: b, scheme: 'anmf' }).blocked, /stockConfirmed/);
    assert.match(s5Prep('bud', 0.6, { patient: b, scheme: 'anmf', ...C }).blocked, /превышает максимум/);
    assert.equal(sc('bud', mk.bud({ courseDay: 15 }), 'anmf').status, 'blocked'); assert.equal(sc('bud', mk.bud({ cldConfirmed: false }), 'anmf').status, 'not-applicable');
    for (const id of ['mydr', 'levo', 'etam', 'metoc']) assert.match(s5Prep(id, 1, { patient: mk[id](), scheme: 'anmf' }).blocked, /не выбрана|не рассчитывается/);
  });

  test('конечность и защита: нечисловые и бесконечные дозы, чужая схема, несколько вариантов без выбора — блок; объёмы конечны; clinicalReady:false', () => {
    const p = mk.vitk();
    for (const d of [NaN, Infinity, -1, 0, '1', null, Number.MAX_VALUE]) assert.ok(s5Prep('vitk', d, { patient: p, scheme: 'anmf', formConfirmed: true, ...C }).blocked, String(d));
    assert.match(s5Prep('vitk', 1, { patient: p, scheme: 'xx' }).blocked, /неизвестная схема/);
    assert.match(s5Prep('vitk', 1, { patient: p }).blocked, /клинического контекста/);
    assert.match(s5Prep('vitk', 1, { patient: {}, scheme: 'anmf' }).blocked, /не заполнены/);
    assert.throws(() => s5Prep('zz', 1, {}));
    const tw = mk.ivig({ pnaD: 1, kg: 3 }); assert.equal(s5Prep('ivig', 1.5, { patient: tw, scheme: 'kz', ...C, ...FB }).blocked, undefined); // единственный вариант — выбор не нужен
    assert.match(s5Prep('ivig', 1.5, { patient: tw, scheme: 'kz', optionIndex: 4, ...C, ...FB }).blocked, /неверный номер/);
  });

  test('реестр этапа 5: номера S50–S95 уникальны; все препараты и ключевые решения отражены; источники — у каждого препарата', () => {
    const ids = S5_ISSUES.map((i) => i.id); assert.equal(new Set(ids).size, ids.length); assert.equal(ids[0], 'S50'); assert.ok(ids.includes('S95')); assert.deepEqual(ids.slice(-7), ['G8', 'G15', 'G16', 'G17', 'G22', 'G23', 'G24']); for (let n = 77; n <= 87; n++) assert.ok(ids.includes('S' + n), 'S' + n);
    for (const id of S5_IDS) assert.ok(S5[id] && S5[id].name, id);
    for (const re of [/Конвентиональн|конвенциональн/, /Privigen/, /1500 г|1,5 кг/, /Амри-К/, /капсул/, /Ферровит/, /тромбоцит/i, /Мидримакс/, /метоклопрамид/i, /ЕД/]) assert.ok(S5_ISSUES.some((i) => re.test(i.text)), String(re));
    const texts = S5_ISSUES.map((i) => i.text).join(' '); assert.match(texts, /прошёл/);
    const { DRUGS } = require('./drugs'); assert.equal(DRUGS.length, 39);
  });

  // ── пакет v1.2: исправления по итоговому заключению (часть А)
  test('G1 / S88 ганцикловир РК: критерий «масса >1800 г» — масса при рождении; тяжёлая постнатальная ЦМВ блокируется отдельно', () => {
    const low = sc('ganc', mk.ganc({ kg: 2.5, birthKg: 1.5, gaW: 36 }), 'kz'); assert.equal(low.status, 'not-applicable'); assert.match(low.reason, /масса при рождении/);
    assert.equal(sc('ganc', mk.ganc({ kg: 1.5, birthKg: 1.9, gaW: 36 }), 'kz').status, 'provisional');
    assert.equal(sc('ganc', mk.ganc({ birthKg: 1.8 }), 'kz').status, 'not-applicable');
    assert.equal(s5Plan('ganc', (() => { const p = mk.ganc(); delete p.birthKg; return p; })()).inputStatus, 'incomplete');
    assert.equal(s5Plan('ganc', mk.ganc({ birthKg: 1200 })).inputStatus, 'invalid');
    for (const s of ['kz', 'anmf']) { const g = sc('ganc', mk.ganc({ cmvForm: 'severePostnatal' }), s); assert.equal(g.status, 'blocked', s); assert.equal(g.options.length, 0); assert.equal(g.requiresDoctorDecision, true); assert.match(g.reason, /консилиум/); assert.match(g.reason, /не распространяются/); }
    assert.equal(s5Plan('ganc', mk.ganc({ cmvForm: 'other' })).inputStatus, 'invalid');
    assert.equal(sc('ganc', mk.ganc({ cmvForm: 'severePostnatal', anc: 0.3 }), 'kz').status, 'contraindicated');
    assert.ok(sc('ganc', mk.ganc(), 'kz').warnings.some((x) => /текущая масса/.test(x)));
  });
  test('G6 / S94 железо: питание не складывается с профилактической добавкой; выбранная лечебная доза + питание проверяется в s5Prep', () => {
    const pr = sc('iron', mk.iron({ dietIronMgKgDay: 2 }), 'anmf'); assert.equal(pr.status, 'blocked'); assert.equal(pr.options.length, 0); assert.equal(pr.requiresDoctorDecision, true);
    assert.equal(sc('iron', mk.iron({ dietIronMgKgDay: 0 }), 'anmf').status, 'ok'); // питание 0 подтверждено — профилактика 2 мг/кг/сут
    const p = mk.iron({ indication: 'anemia', dietIronMgKgDay: 2 }); const t = sc('iron', p, 'anmf'); assert.equal(t.status, 'ok');
    const conf = { ironMgPerMl: 6, contentConfirmed: true, ...C, ...FB };
    const r = s5Prep('iron', 7.2, { patient: p, scheme: 'anmf', ...conf }); // 6 мг/кг × 1,2 кг + питание 2 = 8 > 6
    assert.match(r.blocked || '', /не решено/); assert.equal(r.volumeMl, undefined);
    assert.ok(s5Prep('iron', 4.8, { patient: p, scheme: 'anmf', ...conf }).volumeMl > 0); // 4 + 2 = 6 ≤ 6
    assert.ok(s5Prep('iron', 7.2, { patient: mk.iron({ indication: 'anemia', dietIronMgKgDay: 0 }), scheme: 'anmf', ...conf }).volumeMl > 0);
    assert.ok(S5_ISSUES.some((i) => i.id === 'S94'));
  });
  test('G7 / S95 ганцикловир РК: начало курса позже 30 суток жизни — блок; продолжение отделено', () => {
    const late = sc('ganc', mk.ganc({ pnaD: 45, courseDays: 0 }), 'kz'); assert.equal(late.status, 'blocked'); assert.equal(late.options.length, 0); assert.equal(late.requiresDoctorDecision, true); assert.match(late.reason, /30 сутками/);
    assert.equal(sc('ganc', mk.ganc({ pnaD: 30, courseDays: 0 }), 'kz').status, 'provisional');
    assert.equal(sc('ganc', mk.ganc({ pnaD: 45, courseDays: 14 }), 'kz').status, 'blocked'); // начало ≈31 сут > 30
    assert.equal(sc('ganc', mk.ganc({ pnaD: 45, courseDays: 20 }), 'kz').status, 'provisional'); // начало ≈25 сут; продолжение
    assert.equal(sc('ganc', mk.ganc({ pnaD: 45, courseDays: 0 }), 'anmf').status, 'provisional'); // ограничение РК на ANMF не переносится
  });
  test('G7 / S95 ганцикловир: невозможная хронология (дней курса больше возраста) блокирует обе схемы', () => {
    for (const k of ['kz', 'anmf']) { const r = sc('ganc', mk.ganc({ pnaD: 45, courseDays: 100 }), k); assert.equal(r.status, 'blocked', k); assert.equal(r.options.length, 0); assert.match(r.reason, /хронолог/); }
    assert.equal(sc('ganc', mk.ganc({ pnaD: 20, courseDays: 20 }), 'kz').status, 'provisional'); // равенство возможно
  });
  test('G2 / S89 железо: критерий профилактики по массе при рождении; неизвестное поступление из питания не считается нулевым', () => {
    assert.equal(sc('iron', mk.iron({ gaW: 38, kg: 2.6, birthKg: 2.2 }), 'anmf').status, 'ok');
    assert.equal(sc('iron', mk.iron({ gaW: 38, kg: 2.2, birthKg: 2.8 }), 'anmf').status, 'not-applicable');
    const unk = sc('iron', mk.iron({ dietIronKnown: false }), 'anmf'); assert.equal(unk.status, 'blocked'); assert.equal(unk.options.length, 0); assert.equal(unk.requiresDoctorDecision, true); assert.match(unk.reason, /не принимается за нулевое/);
    assert.equal(s5Plan('iron', (() => { const p = mk.iron(); delete p.dietIronKnown; return p; })()).inputStatus, 'incomplete');
    assert.equal(s5Plan('iron', (() => { const p = mk.iron(); delete p.dietIronMgKgDay; return p; })()).inputStatus, 'incomplete');
    for (const bad of [-1, NaN, Infinity, 25, '1']) assert.equal(s5Plan('iron', mk.iron({ dietIronMgKgDay: bad })).inputStatus, 'invalid', String(bad));
    const w = sc('iron', mk.iron({ dietIronMgKgDay: 1.5 }), 'anmf'); assert.equal(w.status, 'blocked'); assert.equal(w.options.length, 0); assert.match(w.reason, /питанием или препаратом/);
    const over = sc('iron', mk.iron({ dietIronMgKgDay: 3.5 }), 'anmf'); assert.equal(over.status, 'blocked');
    assert.equal(sc('iron', mk.iron({ indication: 'anemia', dietIronMgKgDay: 4 }), 'anmf').status, 'blocked');
    assert.equal(sc('iron', mk.iron({ indication: 'anemia', dietIronMgKgDay: 2 }), 'anmf').status, 'ok');
    assert.ok(sc('iron', mk.iron({ indication: 'anemia', dietIronMgKgDay: 2 }), 'anmf').warnings.some((x) => /Верхняя граница/.test(x)));
    assert.equal(sc('iron', mk.iron({ dietIronKnown: false, indication: 'anemia' }), 'anmf').status, 'blocked');
  });
  test('G5 / S92 Луцентис: блокировка сохранена, основание — специализированное оборудование, а не универсальный минимум 0,1 мл', () => {
    const b = s5Prep('rani', 0.2, { patient: mk.rani(), scheme: 'kz' }); assert.ok(b.blocked); assert.doesNotMatch(b.blocked, /ниже минимального/); assert.match(b.blocked, /специализированн/);
    for (const k of ['kz', 'anmf']) { const r = sc('rani', mk.rani(), k); assert.equal(r.status, 'provisional'); assert.doesNotMatch(r.reason, /минимального мерного/); }
    assert.equal(s5Prep('rani', 0.2, { patient: mk.rani(), scheme: 'kz', ...C, ...FB }).volumeMl, undefined);
  });
  test('S72 Мидримакс: фенилэфрин 5 % — в 2 раза, тропикамид 0,8 % — в 1,6 раза выше; блокировка и конфликт сохранены', () => {
    const k = sc('mydr', mk.mydr(), 'kz'); assert.equal(k.status, 'conflict'); assert.match(k.reason, /в 2 раза выше 2,5 %/); assert.match(k.reason, /в 1,6 раза выше 0,5 %/); assert.doesNotMatch(k.reason, /вдвое/);
    assert.equal(sc('mydr', mk.mydr(), 'anmf').status, 'blocked'); assert.equal(k.options.length, 0);
    const t = S5_ISSUES.find((i) => i.id === 'S72').text; assert.match(t, /1,6 раза/); assert.doesNotMatch(t, /вдвое крепче/);
  });
  test('реестр v1.2: S88–S93 (G1–G5 и Иммунорел) внесены, у каждой записи препарат, тип и текст', () => {
    const m = Object.fromEntries(S5_ISSUES.map((i) => [i.id, i]));
    for (const [id, tag] of [['S88', 'G1'], ['S89', 'G2'], ['S90', 'G3'], ['S91', 'G4'], ['S92', 'G5']]) { assert.ok(m[id], id); assert.ok(m[id].text.includes('[журнал ' + tag + ']'), id); }
    assert.equal(m.S93.drug, 'ivig'); assert.match(m.S93.text, /10 %/); assert.match(m.S93.text, /5 %/); assert.match(m.S93.text, /P1/); assert.match(m.S93.text, /не заменять/);
  });
}
module.exports = { run };
if (require.main === module) {
  let count = 0, failed = 0;
  const test = (name, fn) => { try { fn(); count++; console.log('PASS', name); } catch (e) { failed++; console.log('FAIL', name, '\n    ', e.message.split('\n').slice(0, 4).join(' | ')); } };
  const close = (a, b, eps) => assert.ok(Math.abs(a - b) <= eps, `${a} ≠ ${b}`);
  run(test, close);
  console.log(`${count} tests passed` + (failed ? `, ${failed} FAILED` : ''));
  if (failed) process.exit(1);
}
