'use strict';
// Тесты по замечаниям независимого ревью этапа 2 (AB01–AB08). Подключается из test-antibiotics.js.
const assert = require('node:assert/strict');
const { ABX, ABX_ISSUES, abxPlan, abxTdm, abxPrep } = require('./antibiotics');
const P = (o = {}) => ({ kg: 1.2, gaW: 28, gaD: 0, pnaD: 3, indication: 'sepsis', hypothermia: false, cox: false, renal: 'normal', concurrentAminoglycoside: false, ...o });
const sch = (id, p, s) => abxPlan(id, p).schemes[s];
const H = 3600e3, T0 = Date.parse('2026-12-10T08:00:00Z');

function run(test, close) {
  // ── AB08: обработка входов ≠ готовность схемы; clinicalReady:false во всех результатах
  test('AB08: во всех результатах clinicalReady:false; успешная обработка входов (inputStatus) отдельно от готовности схемы (selection)', () => {
    for (const id of Object.keys(ABX)) {
      const r = abxPlan(id, P({ indication: id === 'metro' ? 'nec' : 'sepsis', mdrGramNeg: true }));
      assert.equal(r.clinicalReady, false); assert.equal(r.inputStatus, 'ok');
      for (const s of ['kz', 'anmf']) { assert.equal(r.schemes[s].clinicalReady, false); assert.ok(['candidate', 'needs-choice', 'provisional', 'blocked', 'none'].includes(r.schemes[s].selection), id + s); for (const o of r.schemes[s].options) assert.equal(o.clinicalReady, false); }
    }
    const inc = abxPlan('genta', P({ kg: undefined })); assert.equal(inc.inputStatus, 'incomplete'); assert.equal(inc.clinicalReady, false);
    for (const s of ['kz', 'anmf']) { assert.equal(inc.schemes[s].selection, 'none'); assert.equal(inc.schemes[s].clinicalReady, false); }
    assert.equal(abxPlan('genta', P({ kg: NaN })).inputStatus, 'invalid');
    assert.equal(sch('genta', P(), 'anmf').selection, 'candidate'); assert.equal(sch('genta', P({ gaW: 39, hypothermia: true, cox: true }), 'anmf').selection, 'needs-choice');
  });

  // ── AB05
  test('AB05: гентамицин при НЭК (РК) — противоречие «мг/кг/сут» и интервала 36 ч блокирует дозу и объём до согласования', () => {
    const k = sch('genta', P({ indication: 'nec' }), 'kz');
    assert.equal(k.status, 'blocked'); assert.equal(k.selection, 'blocked'); assert.deepEqual(k.options, []); assert.match(k.reason, /сут/); assert.match(k.reason, /36/);
    assert.ok(k.reference.some((x) => /2,5–4/.test(x))); assert.ok(ABX_ISSUES.some((i) => i.drug === 'genta' && /НЭК/.test(i.text)));
    assert.match(abxPrep('genta', 3, { patient: P({ indication: 'nec' }), scheme: 'kz', infusionMin: 30 }).blocked, /схем|заблокир/i);
  });

  // ── AB07
  test('AB07: пиперациллин/тазобактам (РК) — неподтверждённая единица дозирования блокирует выбор дозы; менингит по РК не распространяется', () => {
    const k = sch('piptaz', P(), 'kz'); assert.equal(k.status, 'blocked'); assert.deepEqual(k.options, []); assert.match(k.reason, /единиц/i); assert.ok(k.reference.length >= 1);
    assert.ok(k.reference.every((x) => !/мг\)/.test(x)));
    const m = sch('piptaz', P({ indication: 'meningitis' }), 'kz'); assert.equal(m.status, 'nodata'); assert.deepEqual(m.options, []); assert.match(m.reason, /менингит/i);
    assert.equal(sch('piptaz', P({ indication: 'meningitis' }), 'anmf').status, 'not-applicable');
    assert.ok(ABX_ISSUES.some((i) => i.drug === 'piptaz' && /единиц|по сумме/i.test(i.text)));
  });

  // ── AB04
  test('AB04: меропенем ANMF — тяжёлая полирезистентная грамотрицательная инфекция есть условие расчёта: без ответа дозы нет, при «нет» — вне показаний', () => {
    const a = sch('mero', P(), 'anmf'); assert.equal(a.status, 'incomplete'); assert.deepEqual(a.options, []); assert.ok(a.missing.includes('mdrGramNeg')); assert.ok(a.questions.length >= 1);
    const n = sch('mero', P({ mdrGramNeg: false }), 'anmf'); assert.equal(n.status, 'not-applicable'); assert.deepEqual(n.options, []);
    const y = sch('mero', P({ mdrGramNeg: true }), 'anmf'); assert.equal(y.status, 'ok'); assert.equal(y.options[0].doseMgKg.lo, 40);
    assert.ok(!abxPlan('mero', P()).missing.includes('mdrGramNeg'));
    assert.equal(sch('mero', P(), 'kz').status, 'ok');
    assert.ok(abxPlan('mero', P({ mdrGramNeg: 'да' })).errors.length);
  });

  // ── AB06
  test('AB06: амоксициллин/клавуланат — противоречие «почки в норме» и КлКр <30 → конфликт; умеренное нарушение: расчёта нет, рассмотреть альтернативу, интервал — отдельное решение', () => {
    const c = sch('amoxclav', P({ indication: 'pneumonia', renal: 'normal', crcl: 20 }), 'anmf'); assert.equal(c.status, 'conflict'); assert.deepEqual(c.options, []); assert.match(c.reason, /противореч/i);
    assert.equal(sch('amoxclav', P({ indication: 'pneumonia', renal: 'impaired', crcl: 20 }), 'anmf').status, 'contraindicated');
    const m = sch('amoxclav', P({ indication: 'pneumonia', renal: 'impaired', crcl: 40 }), 'anmf'); assert.equal(m.status, 'blocked'); assert.deepEqual(m.options, []); assert.match(m.reason, /альтернатив/i); assert.match(m.reason, /интервал.*отдельн/i);
    assert.equal(sch('amoxclav', P({ indication: 'pneumonia', renal: 'normal', crcl: 80 }), 'anmf').status, 'ok');
  });
  test('AB06 (аналог): меропенем — СКФ вне порогов источника или противоречащая функции почек не даёт стандартную дозу молча', () => {
    assert.equal(sch('mero', P({ mdrGramNeg: true, renal: 'impaired', egfr: 60 }), 'anmf').status, 'conflict');
    assert.equal(sch('mero', P({ mdrGramNeg: true, renal: 'normal', egfr: 20 }), 'anmf').status, 'conflict');
    assert.equal(sch('mero', P({ mdrGramNeg: true, renal: 'impaired', egfr: 20 }), 'anmf').status, 'ok');
  });

  // ── AB03
  test('AB03: при нарушении функции почек схемы амикацина, ванкомицина, гентамицина — предварительные: стандартный интервал не окончательный, нужен ТЛМ перед следующей дозой', () => {
    for (const [id, p] of [['amik', P({ gaW: 36, renal: 'impaired' })], ['vanco', P({ renal: 'impaired' })], ['genta', P({ renal: 'impaired' })]]) {
      const r = sch(id, p, 'anmf'); assert.equal(r.status, 'provisional', id); assert.equal(r.selection, 'provisional'); assert.match(r.reason, /ТЛМ/); assert.match(r.reason, /не окончательн/i);
      for (const o of r.options) { assert.equal(o.provisional, true); assert.equal(o.requiresTdmBeforeNextDose, true); }
    }
    for (const id of ['piptaz', 'metro']) { const r = sch(id, P({ renal: 'impaired', indication: id === 'metro' ? 'nec' : 'sepsis' }), 'anmf'); assert.equal(r.status, 'provisional', id); assert.match(r.reason, /почек/i); assert.ok(r.options.every((o) => o.provisional)); }
    for (const id of ['genta', 'amik', 'vanco', 'mero', 'piptaz']) { const r = sch(id, P({ renal: 'impaired', gaW: 36, pnaD: 20 }), 'kz'); assert.ok(['provisional', 'ambiguous', 'blocked', 'nodata'].includes(r.status), id + ' ' + r.status); if (r.status === 'provisional') assert.match(r.reason, /не указан/i); }
    assert.equal(sch('amik', P({ gaW: 36, renal: 'normal' }), 'anmf').status, 'ok'); assert.ok(!sch('amik', P({ gaW: 36, renal: 'normal' }), 'anmf').options[0].provisional);
    assert.equal(sch('mero', P({ mdrGramNeg: true, renal: 'impaired', egfr: 15 }), 'anmf').status, 'ok');
  });

  // ── AB01
  const ctx = (o = {}) => ({ patient: P(), scheme: 'anmf', infusionMin: 30, ...o });
  test('AB01: abxPrep без клинического контекста (пациент, схема), с недействительной схемой или с дозой вне выбранной схемы — блокируется', () => {
    assert.match(abxPrep('genta', 6, { infusionMin: 30 }).blocked, /клиническ/i);
    assert.match(abxPrep('genta', 6, { patient: P({ kg: NaN }), scheme: 'anmf', infusionMin: 30 }).blocked, /входн|пациент/i);
    assert.match(abxPrep('genta', 6, { patient: P(), scheme: 'xx', infusionMin: 30 }).blocked, /схем/i);
    assert.equal(abxPrep('genta', 6, ctx()).blocked, undefined);
    assert.match(abxPrep('genta', 60, ctx()).blocked, /вне схем|не соответств/i);
    assert.match(abxPrep('genta', 1, ctx()).blocked, /вне схем|не соответств/i);
    assert.match(abxPrep('mero', 48, { patient: P(), scheme: 'anmf', infusionMin: 180 }).blocked, /mdrGramNeg|условие|полирезистент|заполнен|не хватает/i);
    assert.match(abxPrep('genta', 6, ctx({ patient: P({ indication: 'nec' }), scheme: 'kz' })).blocked, /схем|заблокир/i);
    assert.match(abxPrep('genta', 6, ctx({ patient: P({ gaW: 39, hypothermia: true, cox: true }) })).blocked, /выбор|вариант/i);
  });
  test('AB01: время инфузии — только внутри окна источника; доза должна соответствовать схеме (поддерживающая или нагрузочная)', () => {
    assert.equal(abxPrep('genta', 6, ctx({ infusionMin: 5 })).blocked, undefined); assert.equal(abxPrep('genta', 6, ctx({ infusionMin: 30 })).blocked, undefined);
    assert.match(abxPrep('genta', 6, ctx({ infusionMin: 1 })).blocked, /время инфузии/i); assert.match(abxPrep('genta', 6, ctx({ infusionMin: 120 })).blocked, /время инфузии/i);
    for (const bad of [NaN, Infinity, -5, 0, 'x', undefined]) assert.match(abxPrep('genta', 6, ctx({ infusionMin: bad })).blocked, /инфуз/i);
    const mp = P({ gaW: 30, pnaD: 0, indication: 'nec' });
    assert.equal(abxPrep('metro', 9, { patient: mp, scheme: 'anmf', infusionMin: 30 }).blocked, undefined);
    assert.equal(abxPrep('metro', 18, { patient: mp, scheme: 'anmf', infusionMin: 30 }).blocked, undefined);
    assert.match(abxPrep('metro', 12, { patient: mp, scheme: 'anmf', infusionMin: 30 }).blocked, /вне схем|не соответств/i);
    assert.match(abxPrep('metro', 9, { patient: mp, scheme: 'anmf', infusionMin: 5 }).blocked, /время инфузии/i);
  });
  test('AB01: объём и скорость должны быть конечными и точно отмеряемыми; иначе расчёт блокируется и просит другую концентрацию', () => {
    const tiny = P({ kg: 0.3, gaW: 40, pnaD: 3, indication: 'nec' });
    const r = abxPrep('metro', 7.5 * 0.3, { patient: tiny, scheme: 'anmf', infusionMin: 30 }); assert.equal(r.blocked, undefined); close(r.volumeMl, 0.45, 1e-9);
    const slow = abxPrep('metro', 7.5 * 0.3, { patient: tiny, scheme: 'anmf', infusionMin: 30 });
    assert.ok(Number.isFinite(slow.rateMlH) && slow.rateMlH > 0); assert.equal(slow.clinicalReady, false);
    const g = abxPrep('genta', 1.5, { patient: P({ kg: 0.3, gaW: 24, pnaD: 2 }), scheme: 'anmf', infusionMin: 30 }); assert.match(g.blocked, /концентрат/); // 1,5 мг при 40 мг/мл = 0,0375 мл концентрата: точно не отмерить
    const g2 = abxPrep('genta', 6, { patient: P({ kg: 1.2 }), scheme: 'anmf', infusionMin: 30 }); assert.equal(g2.blocked, undefined); close(g2.volumeMl, 3, 1e-9);
    const conf = JSON.parse(JSON.stringify(ABX.vanco)); conf.prep.confirmed = true;
    const t = abxPrep(conf, 4.5, { patient: P({ kg: 0.3 }), scheme: 'anmf', infusionMin: 60, recipe: 'std', access: 'peripheral' });
    assert.match(t.blocked, /концентрат/); // 4,5 мг из 50 мг/мл = 0,09 мл концентрата (AB-ревью 2, A35)
    const t2 = abxPrep(conf, 18, { patient: P({ kg: 1.2 }), scheme: 'anmf', infusionMin: 60, recipe: 'std', access: 'peripheral' });
    assert.equal(t2.blocked, undefined); close(t2.volumeMl, 3.6, 1e-9); close(t2.concDrawMl, 0.36, 1e-9);
    const lo = abxPrep(conf, 0.06, { patient: P({ kg: 0.3 }), scheme: 'kz', infusionMin: 60, recipe: 'std', access: 'peripheral' }); assert.ok(lo.blocked);
    const v2 = JSON.parse(JSON.stringify(ABX.metro)); v2.prep.recipe = { drawMl: 1, addMl: 19, finalMl: 20, finalConcMgMl: 0.05, diluent: 'NaCl 0,9 %' };
    assert.match(abxPrep(v2, 2.25, { patient: tiny, scheme: 'anmf', infusionMin: 30 }).blocked, /невозможн|отмер|скорость/i);
    const tinyVol = JSON.parse(JSON.stringify(ABX.metro)); tinyVol.stock = { ok: true, mgMl: 500, l: 'x' }; tinyVol.prep.recipe = null;
    assert.match(abxPrep(tinyVol, 2.25, { patient: tiny, scheme: 'anmf', infusionMin: 30 }).blocked, /отмер/i);
  });
  test('AB01: готовая схема препарата с провизорным статусом (почки) доступна в abxPrep только с пометкой provisional', () => {
    const r = abxPrep('genta', 6, ctx({ patient: P({ renal: 'impaired' }) })); assert.equal(r.blocked, undefined); assert.equal(r.provisional, true); assert.ok(r.warnings.some((w) => /ТЛМ/.test(w)));
  });

  // ── AB02: ТЛМ
  const iso = (ms) => ms;
  const base = (id, type, o = {}) => {
    const x = { type, value: 1, typeConfirmed: true, patient: P(), doseNumberKind: { level22: 'given', peak: 'given', trough: 'upcoming' }[type], ...(id === 'vanco' ? { regimenContext: 'initial' } : {}), ...o };
    if (type === 'level22') Object.assign(x, { doseNumber: 2, doseStart: T0, infusionEnd: T0 + 0.5 * H, sampleTime: T0 + 22 * H }, o);
    if (type === 'trough') Object.assign(x, { doseNumber: 3, doseStart: T0, infusionEnd: T0 + 0.5 * H, nextDoseTime: T0 + 12 * H, sampleTime: T0 + 11.5 * H }, o);
    if (type === 'peak') Object.assign(x, { doseNumber: 3, doseStart: T0, infusionEnd: T0 + (id === 'vanco' ? 1 : 0.5) * H, sampleTime: T0 + (id === 'vanco' ? 2 : 1) * H }, o);
    return x;
  };
  test('AB02: рекомендация по ТЛМ выдаётся только при подтверждённом типе измерения и согласованных номере дозы и времени', () => {
    let r = abxTdm('genta', base('genta', 'level22', { value: 2 })); assert.equal(r.status, 'ok'); assert.match(r.action, /36/); assert.equal(r.clinicalReady, false);
    const nc = abxTdm('genta', base('genta', 'level22', { typeConfirmed: false })); assert.equal(nc.status, 'unconfirmed'); assert.equal(nc.action, undefined);
    const nu = abxTdm('genta', base('genta', 'level22', { typeConfirmed: undefined })); assert.equal(nu.action, undefined);
    r = abxTdm('genta', base('genta', 'level22', { doseNumber: 3 })); assert.equal(r.status, 'timing-mismatch'); assert.equal(r.action, undefined); assert.match(r.note, /2-й/);
    r = abxTdm('genta', base('genta', 'level22', { sampleTime: T0 + 12 * H })); assert.equal(r.status, 'timing-mismatch'); assert.equal(r.action, undefined);
    r = abxTdm('genta', base('genta', 'level22', { sampleTime: T0 + 22.2 * H, value: 2 })); assert.equal(r.status, 'ok');
    for (const k of ['doseStart', 'infusionEnd', 'sampleTime']) { const q = base('genta', 'level22'); delete q[k]; const e = abxTdm('genta', q); assert.equal(e.status, 'incomplete', k); assert.equal(e.action, undefined); }
    for (const bad of [NaN, 'вчера', Infinity]) assert.equal(abxTdm('genta', base('genta', 'level22', { sampleTime: bad })).status, 'invalid');
    assert.equal(abxTdm('genta', base('genta', 'level22', { infusionEnd: T0 - H })).status, 'invalid');
  });
  test('AB02: остаточная концентрация — только перед следующей дозой (в пределах 1 ч), пик — через 30 мин (амикацин, гентамицин) или 1 ч (ванкомицин) после конца инфузии; тип по времени не совпал → рекомендации нет', () => {
    let r = abxTdm('amik', base('amik', 'trough', { value: 4 })); assert.equal(r.status, 'ok');
    r = abxTdm('amik', base('amik', 'trough', { value: 4, sampleTime: T0 + 6 * H })); assert.equal(r.status, 'timing-mismatch'); assert.equal(r.action, undefined);
    r = abxTdm('amik', base('amik', 'trough', { value: 4, nextDoseTime: undefined })); assert.equal(r.status, 'incomplete');
    r = abxTdm('amik', base('amik', 'peak', { value: 30 })); assert.equal(r.status, 'ok');
    r = abxTdm('amik', base('amik', 'peak', { value: 30, sampleTime: T0 + 3 * H })); assert.equal(r.status, 'timing-mismatch'); assert.equal(r.action, undefined);
    r = abxTdm('vanco', base('vanco', 'peak', { value: 30 })); assert.equal(r.status, 'ok');
    r = abxTdm('vanco', base('vanco', 'peak', { value: 30, sampleTime: T0 + 1.5 * H })); assert.equal(r.status, 'timing-mismatch');
    r = abxTdm('genta', base('genta', 'trough', { value: 1.5 })); assert.equal(r.status, 'ok');
  });
  test('AB02: остаточная ванкомицина — перед 3-й дозой (перед 2-й при ПМВ <29+0, гипотермии, почках); без пациента или не тот номер дозы — рекомендации нет; коррекция по таблице только при подтверждённом измерении', () => {
    let r = abxTdm('vanco', base('vanco', 'trough', { value: 4, doseNumber: 3, patient: P({ gaW: 36 }) })); assert.equal(r.status, 'ok'); assert.match(r.action, /50–75/);
    r = abxTdm('vanco', base('vanco', 'trough', { value: 4, doseNumber: 2, patient: P({ gaW: 36 }) })); assert.equal(r.status, 'timing-mismatch'); assert.equal(r.action, undefined);
    r = abxTdm('vanco', base('vanco', 'trough', { value: 4, doseNumber: 2, patient: P({ gaW: 28 }) })); assert.equal(r.status, 'ok');
    r = abxTdm('vanco', base('vanco', 'trough', { value: 4, patient: undefined })); assert.equal(r.status, 'incomplete'); assert.equal(r.action, undefined);
    r = abxTdm('vanco', base('vanco', 'trough', { value: 4, typeConfirmed: false })); assert.equal(r.action, undefined);
    r = abxTdm('vanco', base('vanco', 'trough', { value: 9.95, patient: P({ gaW: 36 }) })); assert.equal(r.status, 'ambiguous');
    assert.equal(abxTdm('metro', base('metro', 'trough')).status, 'nodata');
  });

  const TD = (id, type, value, o = {}) => {
    const x = { type, value, typeConfirmed: true, patient: P(), doseNumberKind: { level22: 'given', peak: 'given', trough: 'upcoming' }[type], ...(id === 'vanco' ? { regimenContext: 'initial' } : {}) };
    if (type === 'level22') Object.assign(x, { doseNumber: 2, doseStart: T0, infusionEnd: T0 + 0.5 * H, sampleTime: T0 + 22 * H });
    return { ...x, ...o };
  };

  // ── AB09–AB12 (повторное ревью)
  test('AB09: если время инфузии в источнике не указано, готовая скорость не выдаётся (даже при 0,001 мин)', () => {
    const r = abxPrep('genta', 6, { patient: P(), scheme: 'kz', infusionMin: 0.001 });
    assert.equal(r.blocked, undefined); assert.equal(r.rateMlH, undefined); assert.ok(r.warnings.some((w) => /скорость не выдаётся/.test(w))); assert.equal(r.clinicalReady, false);
    const a = abxPrep('genta', 6, { patient: P(), scheme: 'anmf', infusionMin: 30 }); assert.ok(Number.isFinite(a.rateMlH));
  });
  test('AB10: ТЛМ без данных пациента или с невыбранным режимом лечения не интерпретируется; level22 при нарушении почек не даёт интервала', () => {
    const q = TD('genta', 'level22', 2); delete q.patient;
    assert.equal(abxTdm('genta', q).status, 'incomplete');
    assert.equal(abxTdm('genta', { ...q, patient: P({ kg: NaN }) }).status, 'invalid');
    const renal = abxTdm('genta', { ...q, patient: P({ renal: 'impaired' }) }); assert.equal(renal.status, 'blocked'); assert.equal(renal.action, undefined); assert.match(renal.note, /почек/);
    assert.equal(abxTdm('genta', { ...q, patient: P({ gaW: 39, hypothermia: true, cox: true }) }).status, 'blocked'); // режим ANMF не выбран (две коррекции)
    const ok = abxTdm('genta', TD('genta', 'level22', 2)); assert.equal(ok.status, 'ok'); assert.equal(ok.tolerancesApproved, false); assert.equal(ok.clinicalReady, false);
  });
  test('AB11: ванкомицин при гипотермии — предварительная схема (provisional), интервал выбранным не считается', () => {
    const s = sch('vanco', P({ hypothermia: true, gaW: 36 }), 'anmf');
    assert.equal(s.status, 'provisional'); assert.equal(s.selection, 'provisional'); assert.ok(s.options.every((o) => o.requiresTdmBeforeNextDose === true));
    assert.equal(sch('vanco', P({ gaW: 36 }), 'anmf').status, 'ok');
  });
  test('A35 (повторное ревью): проверяется и объём концентрата, и конечный раствор', () => {
    const r = abxPrep('genta', 0.3, { patient: P({ kg: 0.3, gaW: 24, pnaD: 2 }), scheme: 'anmf', infusionMin: 30 });
    assert.match(r.blocked || '', /концентрат|в пределах|вне схем/);
  });

  // ── реестр
  test('ревью: допущения разработчика (допуски времени ТЛМ, шаг 0,1 мл и 0,1 мл/ч) внесены в реестр открытых вопросов; прежние 33 записи сохранены', () => {
    for (let n = 1; n <= 33; n++) assert.ok(ABX_ISSUES.some((i) => i.id === 'A' + String(n).padStart(2, '0')), 'A' + n);
    assert.ok(ABX_ISSUES.some((i) => /допуск/i.test(i.text) && /ТЛМ/.test(i.text))); assert.ok(ABX_ISSUES.some((i) => /0,1 мл/.test(i.text) && /шаг|отмер/i.test(i.text)));
    assert.ok(ABX_ISSUES.some((i) => i.drug === 'amoxclav' && /умеренн/i.test(i.text)));
  });
}
module.exports = { run };
