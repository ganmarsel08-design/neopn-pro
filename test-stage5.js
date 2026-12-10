'use strict';
// Тесты этапа 5: фитоменадион, Виталипид, витамин E, Ферровит-С, фуросемид, Иммунорел, Амфолип, ганцикловир, офтальмологические и остальные. Запуск отдельно: node test-stage5.js
const assert = require('node:assert/strict');
const { S5, S5_IDS, S5_ISSUES, s5Plan, s5Prep, s5Check, s5Keys } = require('./stage5');

const B = (o = {}) => ({ kg: 1.2, gaW: 28, gaD: 0, pnaD: 20, ...o });
const safe = { severeHypoK: false, severeHypoNa: false, hypovolaemia: false, hypotension: false, severeJaundice: false, hypersensitivity: false };
const mk = {
  vitk: (o) => B({ birthKg: 2, indication: 'prophylaxis', route: 'im', givenMg24h: 0, prophylaxisGiven: false, ...o }),
  vitalip: (o) => B({ lipidEmulsionPrescribed: true, ...o }),
  vite: (o) => B({ route: 'oral', ...o }),
  iron: (o) => B({ indication: 'prophylaxis', ferritin: 100, multipleTransfusions: false, transfusionLast7d: false, ...o }),
  furo: (o) => B({ indication: 'other', route: 'iv', mode: 'bolus', firstDose: true, ...safe, ...o }),
  ivig: (o) => B({ pnaD: 1, consentObtained: true, doseNumber: 1, givenGKg24h: 0, ...o }),
  amphol: (o) => B({ formLipidComplex: true, ...o }),
  ganc: (o) => B({ kg: 2.5, gaW: 36, anc: 2, platelets: 150, hbGL: 150, hypersensitivity: false, symptomatic: true, courseDays: 0, cbcHoursAgo: 12, ...o }),
  mydr: (o) => B({ ophthalmologistOrder: true, ...o }), rani: (o) => B({ ophthalmologistOrder: true, ...o }),
  levo: (o) => B(o), bud: (o) => B({ cldConfirmed: true, courseDay: 3, ...o }), metoc: (o) => B(o), etam: (o) => B(o),
};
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
    assert.equal(sc('vitk', mk.vitk({ birthKg: 1.2 }), 'anmf').status, 'blocked'); assert.match(sc('vitk', mk.vitk({ birthKg: 1.2 }), 'anmf').reason, /искажена/);
    assert.equal(sc('vitk', mk.vitk({ prophylaxisGiven: true }), 'anmf').status, 'blocked');
    const pt = mk.vitk();
    assert.match(s5Prep('vitk', 1, { patient: pt, scheme: 'anmf' }).blocked, /форма/);
    const r = s5Prep('vitk', 1, { patient: pt, scheme: 'anmf', formConfirmed: true }); assert.equal(r.blocked, undefined); close(r.volumeMl, 0.1, 1e-9); assert.equal(r.clinicalReady, false);
    assert.match(s5Prep('vitk', 1.05, { patient: pt, scheme: 'anmf', formConfirmed: true }).blocked, /превышает максимум/); // допуск 1 % только вниз
    assert.match(s5Prep('vitk', 0.995, { patient: pt, scheme: 'anmf', formConfirmed: true }).blocked, /меньше 0,1 мл/); // допуск 1 % вниз не позволяет уйти ниже мерного объёма
    assert.match(s5Prep('vitk', 0.5, { patient: pt, scheme: 'anmf', formConfirmed: true }).blocked, /ниже варианта/);
  });

  test('фитоменадион в/в: нужны невозможность в/м и присутствие врача; разведение 0,2+1,8=1 мг/мл, не быстрее 1 мг/мин, максимум 1 мг', () => {
    const base = { kg: 3, birthKg: 3, gaW: 38, gaD: 0, pnaD: 3 };
    assert.equal(sc('vitk', mk.vitk({ ...base, route: 'iv', cannotUseImOral: false, doctorPresent: true }), 'anmf').status, 'blocked');
    assert.equal(sc('vitk', mk.vitk({ ...base, route: 'iv', cannotUseImOral: true, doctorPresent: false }), 'anmf').status, 'blocked');
    const p = mk.vitk({ ...base, route: 'iv', cannotUseImOral: true, doctorPresent: true });
    const a = sc('vitk', p, 'anmf'); assert.equal(a.status, 'provisional'); close(a.options[0].lo, 0.6, 1e-9); close(a.options[0].hi, 1.2, 1e-9);
    assert.match(s5Prep('vitk', 0.9, { patient: p, scheme: 'anmf', formConfirmed: true }).blocked, /растворитель/);
    const r = s5Prep('vitk', 0.9, { patient: p, scheme: 'anmf', formConfirmed: true, diluent: 'nacl09' }); close(r.volumeMl, 0.9, 1e-9); close(r.minInjectionMin, 0.9, 1e-9); assert.equal(r.stockMl, 0.2);
    assert.match(s5Prep('vitk', 1.1, { patient: p, scheme: 'anmf', formConfirmed: true, diluent: 'nacl09' }).blocked, /максимум 1 мг/);
    const t = mk.vitk({ ...base, indication: 'vkdb', route: 'iv', doctorPresent: true, cannotUseImOral: true, doseNumber: 2, hoursSincePrev: 3 });
    assert.match(sc('vitk', t, 'anmf').reason, /4–6/);
    assert.equal(sc('vitk', { ...t, hoursSincePrev: 5 }, 'anmf').status, 'provisional');
  });

  test('фитоменадион РК: ГБН 0,1 мг/кг только в/м, объём ниже 0,1 мл блокируется; РДС 1 мг/кг — путь не указан, объём не считается', () => {
    const h = mk.vitk({ kg: 3.5, birthKg: 3.5, gaW: 39, indication: 'hdn', route: 'im' });
    assert.equal(sc('vitk', h, 'kz').status, 'provisional'); close(sc('vitk', h, 'kz').options[0].lo, 0.35, 1e-9);
    assert.match(s5Prep('vitk', 0.35, { patient: h, scheme: 'kz', formConfirmed: true }).blocked, /меньше 0,1 мл/);
    assert.equal(sc('vitk', { ...h, route: 'iv', cannotUseImOral: true, doctorPresent: true }, 'kz').status, 'blocked');
    const r = mk.vitk({ kg: 3.5, birthKg: 3.5, gaW: 39, indication: 'rds', route: 'im' });
    assert.equal(sc('vitk', r, 'kz').status, 'provisional'); assert.match(s5Prep('vitk', 3.5, { patient: r, scheme: 'kz', formConfirmed: true }).blocked, /путь введения/);
    assert.equal(sc('vitk', mk.vitk({ indication: 'prophylaxis' }), 'kz').status, 'not-applicable');
  });

  test('Виталипид: только в липидную эмульсию; РК 4 мл/кг без предела против 10 мл/сут — конфликт; мл — доза, концентрация не нужна', () => {
    assert.equal(sc('vitalip', mk.vitalip({ lipidEmulsionPrescribed: false }), 'anmf').status, 'blocked');
    const big = mk.vitalip({ kg: 3.5, gaW: 39, pnaD: 5 });
    assert.equal(sc('vitalip', big, 'kz').status, 'conflict'); assert.equal(sc('vitalip', big, 'kz').options.length, 0);
    const a = sc('vitalip', big, 'anmf'); assert.equal(a.options[0].lo, 10);
    const sm = mk.vitalip({ kg: 2 }); close(sc('vitalip', sm, 'anmf').options[0].lo, 8, 1e-9); close(sc('vitalip', sm, 'kz').options[0].lo, 8, 1e-9);
    const r = s5Prep('vitalip', 8, { patient: sm, scheme: 'anmf' }); close(r.volumeMl, 8, 1e-9); close(r.tocopherolMg, 5.12, 1e-9);
    assert.match(s5Prep('vitalip', 11, { patient: big, scheme: 'anmf' }).blocked, /превышает максимум/);
    assert.ok(sc('vitalip', sm, 'anmf').warnings.some((x) => /токоферол/.test(x)));
  });

  test('витамин E: единицы ЕД и мг не смешиваются; парентерально блок; капсулы — только при подтверждённом содержании, доли не считаются', () => {
    for (const s of ['kz', 'anmf']) assert.equal(sc('vite', mk.vite({ route: 'parenteral' }), s).status, 'blocked');
    assert.equal(sc('vite', mk.vite(), 'kz').status, 'not-applicable');
    const p = mk.vite({ kg: 2.5, gaW: 32, pnaD: 10 }), a = sc('vite', p, 'anmf'); assert.equal(a.options[0].unit, 'ЕД'); close(a.options[0].lo, 15, 1e-9); close(a.options[0].hi, 30, 1e-9);
    assert.match(s5Prep('vite', 20, { patient: p, scheme: 'anmf' }).blocked, /не подтверждено/);
    assert.match(s5Prep('vite', 20, { patient: p, scheme: 'anmf', capsuleIU: 10 }).blocked, /не подтверждено/);
    assert.equal(s5Prep('vite', 20, { patient: p, scheme: 'anmf', capsuleIU: 10, capsuleConfirmed: true }).capsules, 2);
    assert.match(s5Prep('vite', 20, { patient: p, scheme: 'anmf', capsuleIU: 15, capsuleConfirmed: true }).blocked, /доли капсулы/);
    assert.match(s5Prep('vite', 31, { patient: p, scheme: 'anmf', capsuleIU: 31, capsuleConfirmed: true }).blocked, /превышает максимум/);
  });

  test('Ферровит-С: по элементарному железу; ферритин, трансфузии, возраст; мл только при подтверждённом содержании; РК данных нет', () => {
    assert.equal(sc('iron', mk.iron(), 'kz').status, 'nodata');
    assert.equal(sc('iron', mk.iron({ pnaD: 10 }), 'anmf').status, 'blocked');
    const p = mk.iron(), a = sc('iron', p, 'anmf'); assert.equal(a.status, 'ok'); close(a.options[0].lo, 2.4, 1e-9);
    for (const o of [{ ferritin: 400 }, { multipleTransfusions: true }, { transfusionLast7d: true }]) assert.equal(sc('iron', mk.iron(o), 'anmf').status, 'blocked');
    assert.equal(sc('iron', mk.iron({ gaW: 40, kg: 3.2 }), 'anmf').status, 'not-applicable');
    assert.match(s5Prep('iron', 2.4, { patient: p, scheme: 'anmf' }).blocked, /содержание элементарного железа/);
    assert.match(s5Prep('iron', 2.4, { patient: p, scheme: 'anmf', ironMgPerMl: 5 }).blocked, /содержание элементарного железа/);
    close(s5Prep('iron', 2.4, { patient: p, scheme: 'anmf', ironMgPerMl: 6, contentConfirmed: true }).volumeMl, 0.4, 1e-9);
    const an = mk.iron({ indication: 'anemia' }); close(sc('iron', an, 'anmf').options[0].hi, 7.2, 1e-9);
    assert.match(s5Prep('iron', 7.4, { patient: an, scheme: 'anmf', ironMgPerMl: 6, contentConfirmed: true }).blocked, /превышает максимум/);
  });

  test('фуросемид: противопоказания блокируют обе схемы; интервал по ГВ и возрасту; болюс и инфузия по ANMF; внутрь не считается', () => {
    for (const k of ['severeHypoK', 'severeHypoNa', 'hypovolaemia', 'hypotension', 'severeJaundice', 'hypersensitivity']) for (const s of ['kz', 'anmf']) assert.equal(sc('furo', mk.furo({ [k]: true }), s).status, 'contraindicated', k + s);
    assert.deepEqual(sc('furo', mk.furo(), 'anmf').options[0].intervalH, 24);
    assert.deepEqual(sc('furo', mk.furo({ gaW: 35, kg: 2.2 }), 'anmf').options[0].intervalH, [12, 24]);
    assert.deepEqual(sc('furo', mk.furo({ gaW: 39, kg: 3.2, pnaD: 10 }), 'anmf').options[0].intervalH, 12);
    assert.deepEqual(sc('furo', mk.furo({ gaW: 39, kg: 3.2, pnaD: 40 }), 'anmf').options[0].intervalH, [8, 12]);
    const rep = mk.furo({ firstDose: false, hoursSincePrev: 10 }); assert.equal(sc('furo', rep, 'anmf').status, 'blocked'); assert.equal(sc('furo', rep, 'kz').status, 'blocked');
    assert.equal(sc('furo', mk.furo({ firstDose: false }), 'anmf') && s5Plan('furo', mk.furo({ firstDose: false })).inputStatus, 'incomplete');
    const p = mk.furo(), r = s5Prep('furo', 1.2, { patient: p, scheme: 'anmf', route: 'iv' }); close(r.volumeMl, 0.12, 1e-9); assert.ok(r.minInjectionMin >= 2);
    const sm = mk.furo({ kg: 0.8, gaW: 26 });
    assert.match(s5Prep('furo', 0.8, { patient: sm, scheme: 'anmf', route: 'iv' }).blocked, /меньше 0,1 мл/);
    close(s5Prep('furo', 0.8, { patient: sm, scheme: 'anmf', route: 'iv', diluted: true }).volumeMl, 1.6, 1e-9);
    assert.match(s5Prep('furo', 1.2, { patient: p, scheme: 'anmf', route: 'oral' }).blocked, /только в\/в/);
    assert.match(s5Prep('furo', 2.5, { patient: p, scheme: 'anmf', route: 'iv' }).blocked, /превышает максимум/);
    const inf = mk.furo({ mode: 'infusion' }), ia = sc('furo', inf, 'anmf'); close(ia.options[0].hi, 0.24, 1e-9);
    assert.match(s5Prep('furo', 0.12, { patient: inf, scheme: 'anmf', route: 'iv' }).blocked, /крепость/);
    close(s5Prep('furo', 0.12, { patient: inf, scheme: 'anmf', route: 'iv', strength: 'single' }).rateMlH, 0.2, 1e-9);
    assert.match(s5Prep('furo', 0.3, { patient: inf, scheme: 'anmf', route: 'iv', strength: 'single' }).blocked, /превышает максимум/); // выше 0,2 мг/кг/ч не считается
    const ol = mk.furo({ indication: 'oliguria', urineMlKgH: 0.5 }); assert.equal(sc('furo', ol, 'kz').status, 'provisional'); assert.equal(sc('furo', mk.furo({ indication: 'oliguria', urineMlKgH: 2 }), 'kz').status, 'not-applicable');
    assert.match(s5Prep('furo', 1.2, { patient: ol, scheme: 'kz', route: 'oral' }).blocked, /путь введения|только в\/в/);
  });

  test('Иммунорел: скорости Privigen не переносятся; согласие; РК первые 3 суток и 12 ч; максимум 2 г/кг/сут; объём — из подтверждённой концентрации 0,1 г/мл', () => {
    assert.equal(sc('ivig', mk.ivig({ consentObtained: false }), 'kz').status, 'blocked');
    assert.equal(sc('ivig', mk.ivig({ pnaD: 3 }), 'kz').status, 'blocked');
    const p = mk.ivig({ kg: 3 }), k = sc('ivig', p, 'kz'); assert.equal(k.status, 'ok'); close(k.options[0].lo, 1.5, 1e-9); close(k.options[0].hi, 3, 1e-9);
    const r = s5Prep('ivig', 2.4, { patient: p, scheme: 'kz' }); close(r.volumeMl, 24, 1e-9); close(r.mlPerKg, 8, 1e-9);
    assert.equal(r.rateMlH, undefined); assert.match(r.rateBlocked, /Privigen/); assert.ok(!JSON.stringify(r).includes('25 мл/ч') || /не переносятся/.test(r.rateBlocked));
    assert.equal(sc('ivig', mk.ivig({ doseNumber: 2, hoursSincePrev: 8 }), 'kz').status, 'blocked');
    const a = sc('ivig', mk.ivig({ kg: 3, givenGKg24h: 1.2 }), 'anmf'); assert.equal(a.status, 'provisional'); close(a.options[0].hi, 0.8 * 3, 1e-9);
    assert.equal(sc('ivig', mk.ivig({ givenGKg24h: 2 }), 'anmf').status, 'blocked');
    assert.match(s5Prep('ivig', 3.4, { patient: mk.ivig({ kg: 3, givenGKg24h: 1.2 }), scheme: 'anmf' }).blocked, /превышает максимум/);
    assert.ok(S5_ISSUES.find((i) => i.id === 'S66').text.includes('Privigen'));
  });

  test('Амфолип: только липидный комплекс; ANMF-схемы нет; монографии других форм не используются; разведение и скорость заблокированы; объём — из 5 мг/мл', () => {
    assert.equal(sc('amphol', mk.amphol({ formLipidComplex: false }), 'idsa').status, 'blocked');
    assert.equal(sc('amphol', mk.amphol(), 'anmf').status, 'nodata'); assert.equal(sc('amphol', mk.amphol(), 'kz').status, 'nodata');
    const p = mk.amphol({ kg: 3 }), s = sc('amphol', p, 'idsa'); assert.equal(s.options[0].lo, 9); assert.equal(s.options[0].hi, 15);
    const joined = JSON.stringify(s5Plan('amphol', p));
    for (const bad of ['0,5–1 мг/кг/сут', '7 мг/кг', '1 мг/мл в глюкозе']) assert.ok(!s.options.some((o) => o.label.includes(bad)), bad);
    void joined;
    const r = s5Prep('amphol', 9, { patient: p, scheme: 'idsa' }); close(r.volumeMl, 1.8, 1e-9); assert.equal(r.rateMlH, undefined); assert.match(r.dilutionBlocked, /инструкции производителя/);
    assert.match(s5Prep('amphol', 9, { patient: p, scheme: 'anmf' }).blocked, /не выбрана/);
    assert.match(s5Prep('amphol', 16, { patient: p, scheme: 'idsa' }).blocked, /превышает максимум/);
  });

  test('ганцикловир: противопоказания ANMF блокируют обе схемы; тромбоциты — решение врача; цитотоксик — объём только по аптечной концентрации ≤10 мг/мл', () => {
    for (const o of [{ anc: 0.3 }, { hbGL: 70 }, { hypersensitivity: true }]) for (const s of ['kz', 'anmf']) assert.equal(sc('ganc', mk.ganc(o), s).status, 'contraindicated');
    const pl = sc('ganc', mk.ganc({ platelets: 20 }), 'anmf'); assert.equal(pl.status, 'blocked'); assert.equal(pl.requiresDoctorDecision, true);
    assert.equal(sc('ganc', mk.ganc({ gaW: 30 }), 'kz').status, 'not-applicable'); assert.equal(sc('ganc', mk.ganc({ symptomatic: false }), 'kz').status, 'not-applicable'); assert.equal(sc('ganc', mk.ganc({ kg: 1.7, gaW: 36 }), 'kz').status, 'not-applicable');
    const p = mk.ganc(), a = sc('ganc', p, 'anmf'); close(a.options[0].lo, 15, 1e-9); assert.equal(a.options[0].intervalH, 12);
    assert.match(s5Prep('ganc', 15, { patient: p, scheme: 'anmf' }).blocked, /аптека/);
    assert.match(s5Prep('ganc', 15, { patient: p, scheme: 'anmf', pharmacyPrepared: true, pharmacyConcMgMl: 12 }).blocked, /выше 10/);
    const r = s5Prep('ganc', 15, { patient: p, scheme: 'anmf', pharmacyPrepared: true, pharmacyConcMgMl: 10 }); close(r.volumeMl, 1.5, 1e-9); close(r.rateMlH, 1.5, 1e-9); assert.equal(r.infusionMin, 60);
    assert.ok(sc('ganc', mk.ganc({ courseDays: 25 }), 'kz').warnings.some((x) => /21 дня/.test(x)));
  });

  test('офтальмологические и остальные: мидримакс — конфликт концентраций; ранибизумаб — объём не выдаётся; левофлоксацин, этамзилат — нет данных; метоклопрамид — противопоказан; будесонид — 2 мл', () => {
    assert.equal(sc('mydr', mk.mydr({ ophthalmologistOrder: false }), 'kz').status, 'blocked');
    assert.equal(sc('mydr', mk.mydr(), 'kz').status, 'conflict'); assert.equal(sc('mydr', mk.mydr(), 'anmf').status, 'blocked'); assert.equal(sc('mydr', mk.mydr(), 'kz').options.length, 0);
    assert.equal(sc('rani', mk.rani(), 'kz').status, 'provisional'); assert.match(s5Prep('rani', 0.2, { patient: mk.rani(), scheme: 'kz' }).blocked, /минимального мерного/);
    assert.equal(sc('rani', mk.rani({ ophthalmologistOrder: false }), 'kz').status, 'blocked');
    for (const id of ['levo', 'etam']) for (const s of ['kz', 'anmf']) assert.equal(sc(id, mk[id](), s).status, 'nodata');
    assert.equal(sc('metoc', mk.metoc({ pnaD: 10 }), 'anmf').status, 'contraindicated'); assert.equal(sc('metoc', mk.metoc({ pnaD: 10 }), 'anmf').options.length, 0);
    const b = mk.bud(), a = sc('bud', b, 'anmf'); assert.equal(a.status, 'provisional'); close(s5Prep('bud', 0.5, { patient: b, scheme: 'anmf' }).volumeMl, 2, 1e-9);
    assert.match(s5Prep('bud', 0.6, { patient: b, scheme: 'anmf' }).blocked, /превышает максимум/);
    assert.equal(sc('bud', mk.bud({ courseDay: 15 }), 'anmf').status, 'blocked'); assert.equal(sc('bud', mk.bud({ cldConfirmed: false }), 'anmf').status, 'not-applicable');
    for (const id of ['mydr', 'levo', 'etam', 'metoc']) assert.match(s5Prep(id, 1, { patient: mk[id](), scheme: 'anmf' }).blocked, /не выбрана|не рассчитывается/);
  });

  test('конечность и защита: нечисловые и бесконечные дозы, чужая схема, несколько вариантов без выбора — блок; объёмы конечны; clinicalReady:false', () => {
    const p = mk.vitk();
    for (const d of [NaN, Infinity, -1, 0, '1', null, Number.MAX_VALUE]) assert.ok(s5Prep('vitk', d, { patient: p, scheme: 'anmf', formConfirmed: true }).blocked, String(d));
    assert.match(s5Prep('vitk', 1, { patient: p, scheme: 'xx' }).blocked, /неизвестная схема/);
    assert.match(s5Prep('vitk', 1, { patient: p }).blocked, /клинического контекста/);
    assert.match(s5Prep('vitk', 1, { patient: {}, scheme: 'anmf' }).blocked, /не заполнены/);
    assert.throws(() => s5Prep('zz', 1, {}));
    const tw = mk.ivig({ pnaD: 1, kg: 3 }); assert.equal(s5Prep('ivig', 1.5, { patient: tw, scheme: 'kz' }).blocked, undefined); // единственный вариант — выбор не нужен
    assert.match(s5Prep('ivig', 1.5, { patient: tw, scheme: 'kz', optionIndex: 4 }).blocked, /неверный номер/);
  });

  test('реестр этапа 5: номера S50–S76 уникальны; все препараты и ключевые решения отражены; источники — у каждого препарата', () => {
    const ids = S5_ISSUES.map((i) => i.id); assert.equal(new Set(ids).size, ids.length); assert.equal(ids[0], 'S50'); assert.equal(ids[ids.length - 1], 'S76');
    for (const id of S5_IDS) assert.ok(S5[id] && S5[id].name, id);
    for (const re of [/Конвентиональн|конвенциональн/, /Privigen/, /1500 г|1,5 кг/, /Амри-К/, /капсул/, /Ферровит/, /тромбоцит/i, /Мидримакс/, /метоклопрамид/i, /ЕД/]) assert.ok(S5_ISSUES.some((i) => re.test(i.text)), String(re));
    const texts = S5_ISSUES.map((i) => i.text).join(' '); assert.match(texts, /прошёл/);
    const { DRUGS } = require('./drugs'); assert.equal(DRUGS.length, 39);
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
