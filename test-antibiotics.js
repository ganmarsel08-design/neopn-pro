'use strict';
// Тесты калькулятора антибиотикотерапии (antibiotics.js): схемы РК и ANMF раздельно, без подстановки умолчаний,
// спорные границы источников не разрешаются молча, ТЛМ, восстановление порошка и разведение.
// Запуск отдельно: node test-antibiotics.js · внутри общего набора: node test.js
const assert = require('node:assert/strict');
const A = require('./antibiotics');
const { ABX, ABX_ISSUES, abxPlan, abxTdm, abxPrep, abxPatientCheck } = A;

// Базовый пациент: все обязательные ответы даны явно
const P = (o = {}) => ({ kg: 1.2, gaW: 28, gaD: 0, pnaD: 3, indication: 'sepsis', hypothermia: false, cox: false, renal: 'normal', ...o });
const sch = (id, p, s) => abxPlan(id, p).schemes[s];

function run(test, close) {
  // ── вход: строгая проверка
  test('антибиотики: нет массы, ГВ, возраста, показания, гипотермии, ибупрофена или функции почек — расчёта нет, перечислено, чего не хватает', () => {
    for (const k of ['kg', 'gaW', 'pnaD', 'indication', 'hypothermia', 'cox', 'renal']) {
      const p = P(); delete p[k]; const r = abxPlan('genta', p);
      assert.equal(r.status, 'incomplete', k); assert.ok(r.missing.includes(k), k);
      for (const s of ['kz', 'anmf']) assert.deepEqual(r.schemes[s].options, [], `${k}: схема ${s} выдала дозу`);
    }
  });
  test('антибиотики: NaN, Infinity, отрицательные, ноль, текст, граммы вместо кг, ГВ вне 22–44, возраст вне 0–365 — отвергаются с причиной', () => {
    for (const bad of [NaN, Infinity, -1, 0, 'abc', 1200, 0.1, 25]) assert.ok(abxPatientCheck(P({ kg: bad })).errors.some((e) => /масса/i.test(e)), 'kg ' + bad);
    for (const bad of [NaN, Infinity, -3, 0, 'x', 15, 50]) assert.ok(abxPatientCheck(P({ gaW: bad })).errors.some((e) => /ГВ/.test(e)), 'ga ' + bad);
    for (const bad of [NaN, Infinity, -1, 'x', 400, 2.5]) assert.ok(abxPatientCheck(P({ pnaD: bad })).errors.some((e) => /возраст/i.test(e)), 'pna ' + bad);
    for (const bad of [-1, 7, NaN]) assert.ok(abxPatientCheck(P({ gaD: bad })).errors.some((e) => /дни/i.test(e)), 'gaD ' + bad);
    assert.equal(abxPlan('genta', P({ kg: NaN })).status, 'invalid');
    assert.deepEqual(abxPatientCheck(P()).errors, []);
  });
  test('антибиотики: неизвестный препарат, показание или ответ «да/нет» не принимаются', () => {
    assert.throws(() => abxPlan('nope', P()));
    assert.ok(abxPatientCheck(P({ indication: 'xxx' })).errors.length);
    assert.ok(abxPatientCheck(P({ hypothermia: 'yes' })).errors.length);
    assert.ok(abxPatientCheck(P({ renal: 'maybe' })).errors.length);
  });

  // ── схемы РК и ANMF раздельно
  test('антибиотики: результат содержит две раздельные схемы (РК и ANMF) и никогда общий диапазон', () => {
    for (const id of ['genta', 'amik', 'vanco', 'mero', 'piptaz', 'amoxclav', 'metro']) {
      const r = abxPlan(id, P({ indication: id === 'metro' ? 'nec' : 'sepsis', renal: 'normal', egfr: undefined }));
      assert.deepEqual(Object.keys(r.schemes).sort(), ['anmf', 'kz']);
      assert.ok(r.schemes.kz.src && r.schemes.anmf.src && r.schemes.kz.src !== r.schemes.anmf.src);
      assert.ok(!('range' in r) && !('merged' in r) && !('allowed' in r));
    }
  });

  // ── гентамицин
  test('гентамицин ANMF: ПМВ 28+0 → 5 мг/кг каждые 48 ч; 1,2 кг = 6 мг = 0,15 мл (40 мг/мл)', () => {
    const o = sch('genta', P(), 'anmf').options[0];
    assert.equal(o.intervalH, 48); close(o.doseMgKg.lo, 5); close(o.doseMg.lo, 6); close(o.volumeMl.lo, 0.15, 1e-9);
  });
  test('гентамицин ANMF: интервал по ПМВ, а не по возрасту; 30–34+6 → 36 ч, ≥35 → 24 ч', () => {
    assert.equal(sch('genta', P({ gaW: 30, pnaD: 20 }), 'anmf').options[0].intervalH, 36);
    assert.equal(sch('genta', P({ gaW: 34, gaD: 6, pnaD: 0 }), 'anmf').options[0].intervalH, 36);
    assert.equal(sch('genta', P({ gaW: 35, pnaD: 0 }), 'anmf').options[0].intervalH, 24);
    assert.equal(sch('genta', P({ gaW: 29, gaD: 6, pnaD: 0 }), 'anmf').options[0].intervalH, 48);
  });
  test('гентамицин ANMF: ибупрофен → +12 ч (48→60); гипотермия → 36 ч; оба сразу — комбинация не описана, варианты показаны, выбор не делается', () => {
    assert.equal(sch('genta', P({ cox: true }), 'anmf').options[0].intervalH, 60);
    assert.equal(sch('genta', P({ gaW: 39, hypothermia: true }), 'anmf').options[0].intervalH, 36);
    const b = sch('genta', P({ gaW: 39, hypothermia: true, cox: true }), 'anmf');
    assert.equal(b.status, 'ambiguous'); assert.ok(b.options.length >= 2); assert.match(b.reason, /комбинац/i);
  });
  test('гентамицин РК: ГВ 28, 3 сут → 5 мг/кг/48 ч; ГВ 32, 3 сут → 4,5 мг/кг/36 ч; ГВ 32, 10 сут → 4 мг/кг/24 ч; ГВ 38 → 4/24', () => {
    let o = sch('genta', P({ pnaD: 3 }), 'kz').options[0]; close(o.doseMgKg.lo, 5); assert.equal(o.intervalH, 48);
    o = sch('genta', P({ gaW: 32, pnaD: 3 }), 'kz').options[0]; close(o.doseMgKg.lo, 4.5); assert.equal(o.intervalH, 36);
    o = sch('genta', P({ gaW: 32, pnaD: 10 }), 'kz').options[0]; close(o.doseMgKg.lo, 4); assert.equal(o.intervalH, 24);
    o = sch('genta', P({ gaW: 38, pnaD: 1 }), 'kz').options[0]; close(o.doseMgKg.lo, 4); assert.equal(o.intervalH, 24);
  });
  test('гентамицин РК: 28-е сутки у ≤29 нед попадают в две строки источника, 7-е сутки у 30–34 нед — ни в одну: схема не выбирается молча', () => {
    const a = sch('genta', P({ pnaD: 28 }), 'kz'); assert.equal(a.status, 'ambiguous'); assert.equal(a.options.length, 2); assert.match(a.reason, /перекры/i);
    const b = sch('genta', P({ gaW: 32, pnaD: 7 }), 'kz'); assert.equal(b.status, 'ambiguous'); assert.ok(b.options.length >= 1); assert.match(b.reason, /не отнесен|не входит|пропуск/i);
  });
  test('гентамицин РК при НЭК: 2,5–4 мг/кг, интервал 36 ч, но «в сутки» при 36-часовом интервале противоречиво — пометка и запись в реестр проблем', () => {
    const k = sch('genta', P({ indication: 'nec' }), 'kz'); assert.ok(k.options.length >= 1);
    assert.ok(k.warnings.some((w) => /сут/.test(w)));
    assert.ok(ABX_ISSUES.some((i) => i.drug === 'genta' && /НЭК/.test(i.text)));
  });
  test('гентамицин: ТЛМ ANMF — концентрация через 22 ч: ≤1,2 → 24 ч; 1,3–2,6 → 36; 2,7–3,5 → 48; ≥3,6 → пропустить дозу; значение между границами — неоднозначно', () => {
    assert.match(abxTdm('genta', { type: 'level22', value: 1.2 }).action, /24/);
    assert.match(abxTdm('genta', { type: 'level22', value: 2 }).action, /36/);
    assert.match(abxTdm('genta', { type: 'level22', value: 3.5 }).action, /48/);
    assert.match(abxTdm('genta', { type: 'level22', value: 3.6 }).action, /пропустить|не вводить/i);
    assert.equal(abxTdm('genta', { type: 'level22', value: 1.25 }).status, 'ambiguous');
    assert.equal(abxTdm('genta', { type: 'trough', value: 1.9 }).status, 'ok');
    assert.match(abxTdm('genta', { type: 'trough', value: 2 }).action, /не вводить|пропустить/i);
    for (const bad of [NaN, Infinity, -1, 'x']) assert.equal(abxTdm('genta', { type: 'trough', value: bad }).status, 'invalid');
    assert.equal(abxTdm('genta', { type: 'bad', value: 1 }).status, 'invalid');
  });
  test('гентамицин: при гипотермии, нарушении функции почек или лечении ≥7 сут — остаточная концентрация перед каждой дозой (ANMF)', () => {
    assert.ok(sch('genta', P({ gaW: 39, hypothermia: true }), 'anmf').tdm.some((t) => /перед каждой/i.test(t)));
    assert.ok(sch('genta', P({ renal: 'impaired' }), 'anmf').tdm.some((t) => /перед каждой/i.test(t)));
    assert.ok(sch('genta', P(), 'anmf').tdm.some((t) => /22 ч/.test(t)));
    assert.ok(sch('genta', P(), 'kz').tdm.some((t) => /нет числовых/i.test(t)));
  });

  // ── амикацин
  test('амикацин ANMF: ПМВ <30: 0–7 сут 14/48; 8–28 сут 12/36; ≥29 сут 12/24; 30–34+6: 0–7 сут 12/36, ≥8 сут 12/24; ≥35: 12/24', () => {
    const f = (o) => { const x = sch('amik', P(o), 'anmf').options[0]; return [x.doseMgKg.lo, x.intervalH]; };
    assert.deepEqual(f({ pnaD: 3 }), [14, 48]); assert.deepEqual(f({ pnaD: 8 }), [12, 36]); assert.deepEqual(f({ gaW: 25, pnaD: 28 }), [12, 36]); assert.deepEqual(f({ pnaD: 28 }), [12, 24]); /* ГВ 28 + 28 сут = ПМВ 32 → строка 30–34+6 */
    assert.deepEqual(f({ gaW: 25, pnaD: 29 }), [12, 24]); assert.deepEqual(f({ gaW: 31, pnaD: 7 }), [12, 36]); assert.deepEqual(f({ gaW: 31, pnaD: 8 }), [12, 24]); assert.deepEqual(f({ gaW: 36, pnaD: 1 }), [12, 24]);
  });
  test('амикацин: гипотермия или ибупрофен +12 ч; ANMF ≥29 сут против РК ≥28 сут — на 28-е сутки схемы расходятся и это видно', () => {
    assert.equal(sch('amik', P({ gaW: 36, cox: true }), 'anmf').options[0].intervalH, 36);
    assert.equal(sch('amik', P({ gaW: 36, hypothermia: true }), 'anmf').options[0].intervalH, 36);
    const a = sch('amik', P({ gaW: 25, pnaD: 28 }), 'anmf'), k = sch('amik', P({ gaW: 25, pnaD: 28 }), 'kz');
    assert.equal(a.status, 'ok'); assert.equal(a.options[0].intervalH, 36); assert.equal(k.status, 'ambiguous');
    assert.ok(ABX_ISSUES.some((i) => i.drug === 'amik' && /28|29/.test(i.text)));
  });
  test('амикацин: целевые концентрации ANMF v3.0 — остаточная <5; пик 24–35 в разделе мониторинга и 20–35 (до 40) в практических указаниях — расхождение показано', () => {
    const t = abxTdm('amik', { type: 'peak', value: 22 }); assert.equal(t.status, 'ambiguous'); assert.match(t.action, /24–35/); assert.match(t.action, /20–35/);
    assert.equal(abxTdm('amik', { type: 'peak', value: 30 }).status, 'ok');
    assert.match(abxTdm('amik', { type: 'trough', value: 5 }).action, /не вводить|пропустить/i);
    assert.equal(abxTdm('amik', { type: 'trough', value: 4.9 }).status, 'ok');
    assert.ok(ABX_ISSUES.some((i) => i.drug === 'amik' && /24–35/.test(i.text) && /20–35/.test(i.text)));
    assert.ok(sch('amik', P(), 'anmf').warnings.some((w) => /гентамицин/i.test(w)));
  });
  test('амикацин: нарушение функции почек — интервал +12–24 ч и остаточная перед каждой дозой, число не выбирается', () => {
    const r = sch('amik', P({ gaW: 36, renal: 'impaired' }), 'anmf');
    assert.ok(r.warnings.some((w) => /12–24/.test(w))); assert.ok(r.tdm.some((t) => /перед каждой/i.test(t))); assert.equal(r.options[0].intervalH, 24); assert.equal(r.options[0].intervalNote, 'продлить на 12–24 ч по остаточной концентрации');
  });

  // ── ванкомицин
  test('ванкомицин ANMF: ПМВ <30: 0–2 сут 18 ч, ≥3 сут 12 ч; 30–36+6: ≤14 сут 12 ч, ≥15 — 8 ч; 37–44+6: ≤7 сут 12 ч, ≥8 — 8 ч; ≥45 — 6 ч; 15 мг/кг', () => {
    const f = (o) => sch('vanco', P(o), 'anmf').options[0].intervalH;
    assert.equal(f({ gaW: 29, pnaD: 1 }), 18); assert.equal(f({ gaW: 29, pnaD: 3 }), 12); assert.equal(f({ gaW: 31, pnaD: 14 }), 12); assert.equal(f({ gaW: 31, pnaD: 15 }), 8);
    assert.equal(f({ gaW: 38, pnaD: 7 }), 12); assert.equal(f({ gaW: 38, pnaD: 8 }), 8); assert.equal(f({ gaW: 40, pnaD: 40 }), 6);
    close(sch('vanco', P({ gaW: 38, pnaD: 1 }), 'anmf').options[0].doseMgKg.lo, 15);
  });
  test('ванкомицин ANMF: нагрузочная 20 мг/кг — только при подтверждённом тяжёлом сепсисе/менингите/эндокардите (ответ обязателен); без ответа — вопрос, а не доза', () => {
    const q = sch('vanco', P({ gaW: 38, pnaD: 1 }), 'anmf'); assert.ok(q.questions.some((x) => /тяжёл/i.test(x)));
    const y = sch('vanco', P({ gaW: 38, pnaD: 1, severe: true }), 'anmf'); assert.equal(y.options[0].loadingMgKg, 20);
    const n = sch('vanco', P({ gaW: 38, pnaD: 1, severe: false }), 'anmf'); assert.equal(n.options[0].loadingMgKg, undefined);
  });
  test('ванкомицин: ПМВ <29+0, гипотермия или почки — остаточная до 2-й дозы; почки — рассмотреть нефротоксичные альтернативы; цель 10–20 мг/л; инфузия 1 ч', () => {
    const r = sch('vanco', P({ renal: 'impaired' }), 'anmf');
    assert.ok(r.tdm.some((t) => /2-й дозой/.test(t))); assert.ok(r.warnings.some((w) => /нефротоксичн/i.test(w))); assert.equal(r.options[0].infusionMin, 60);
    assert.ok(sch('vanco', P({ gaW: 38, hypothermia: true }), 'anmf').tdm.some((t) => /2-й дозой/.test(t)));
    assert.ok(sch('vanco', P({ gaW: 38 }), 'anmf').tdm.some((t) => /3-й дозой/.test(t)));
  });
  test('ванкомицин РК: 10–15 мг/кг (диапазон выбирает врач), ГВ ≤29 <14 сут 18 ч; ГВ 37–44 и ПМВ >45 перекрываются; пневмония — 15 мг/кг, затем 10 мг/кг/12 ч, 1 ч', () => {
    const o = sch('vanco', P({ gaW: 28, pnaD: 5 }), 'kz').options[0]; assert.equal(o.doseMgKg.lo, 10); assert.equal(o.doseMgKg.hi, 15); assert.equal(o.intervalH, 18);
    assert.equal(sch('vanco', P({ gaW: 40, pnaD: 60 }), 'kz').status, 'ambiguous'); /* ГВ 37–44 и ПМВ >45 одновременно */
    const p = sch('vanco', P({ indication: 'pneumonia' }), 'kz').options[0]; assert.equal(p.loadingMgKg, 15); assert.equal(p.doseMgKg.lo, 10); assert.equal(p.intervalH, 12); assert.equal(p.infusionMin, 60);
  });
  test('ванкомицин: ТЛМ по таблице ANMF — остаточная <5: +50–75 %; 5–9,9: +25–50 %; 10–20: без изменений; 20,1–25: −25–50 %; >25: не вводить; предпочтительнее менять частоту', () => {
    assert.match(abxTdm('vanco', { type: 'trough', value: 4 }).action, /50–75/); assert.match(abxTdm('vanco', { type: 'trough', value: 7 }).action, /25–50/);
    assert.match(abxTdm('vanco', { type: 'trough', value: 15 }).action, /без изменений/); assert.match(abxTdm('vanco', { type: 'trough', value: 22 }).action, /25–50/);
    assert.match(abxTdm('vanco', { type: 'trough', value: 26 }).action, /не вводить|пропустить/i); assert.match(abxTdm('vanco', { type: 'trough', value: 15 }).note, /частот/);
    assert.equal(abxTdm('vanco', { type: 'trough', value: 9.95 }).status, 'ambiguous'); assert.equal(abxTdm('vanco', { type: 'trough', value: 20.05 }).status, 'ambiguous');
    assert.equal(abxTdm('vanco', { type: 'peak', value: 30 }).status, 'ok'); assert.equal(abxTdm('vanco', { type: 'peak', value: 50 }).status, 'out-of-target');
  });

  // ── меропенем
  test('меропенем ANMF: 40 мг/кг каждые 8 ч независимо от ГВ и возраста; инфузия 3 ч; ограничение по показаниям; натрий 3,92 ммоль/г', () => {
    const r = sch('mero', P({ indication: 'sepsis' }), 'anmf'); const o = r.options[0];
    assert.equal(o.doseMgKg.lo, 40); assert.equal(o.intervalH, 8); assert.equal(o.infusionMin, 180); assert.ok(r.warnings.some((w) => /ограничен|резерв/i.test(w))); assert.ok(r.warnings.some((w) => /3,92/.test(w)));
    assert.equal(sch('mero', P({ indication: 'pneumonia' }), 'anmf').status, 'not-applicable');
  });
  test('меропенем ANMF: при нарушении функции почек нужна СКФ; 30–50 → 20–40 мг/кг/12 ч; 10–29 → 10–20/12 ч; <10 → 10–20/24 ч; без СКФ расчёта нет', () => {
    assert.equal(sch('mero', P({ renal: 'impaired' }), 'anmf').status, 'incomplete');
    const f = (e) => { const x = sch('mero', P({ renal: 'impaired', egfr: e }), 'anmf').options[0]; return [x.doseMgKg.lo, x.doseMgKg.hi, x.intervalH]; };
    assert.deepEqual(f(40), [20, 40, 12]); assert.deepEqual(f(15), [10, 20, 12]); assert.deepEqual(f(5), [10, 20, 24]); assert.deepEqual(f(60), [40, 40, 8]);
    assert.ok(sch('mero', P({ renal: 'impaired', egfr: 15 }), 'anmf').warnings.some((w) => /тяжёл.*сепсис/i.test(w)));
    for (const bad of [NaN, -5, 0, 'x', 300]) assert.equal(sch('mero', P({ renal: 'impaired', egfr: bad }), 'anmf').options.length, 0, 'egfr ' + bad);
  });
  test('меропенем РК: без менингита ГВ<32 <14 сут 20 мг/кг/12 ч; >14 сут 20/8 ч; ГВ>32 <14 сут 20/8; >14 сут 30/8; менингит 40 мг/кг; ровно 32 нед и 14 сут не отнесены', () => {
    const f = (o) => { const x = sch('mero', P(o), 'kz').options[0]; return [x.doseMgKg.lo, x.intervalH]; };
    assert.deepEqual(f({ gaW: 30, pnaD: 5 }), [20, 12]); assert.deepEqual(f({ gaW: 30, pnaD: 20 }), [20, 8]); assert.deepEqual(f({ gaW: 36, pnaD: 5 }), [20, 8]); assert.deepEqual(f({ gaW: 36, pnaD: 20 }), [30, 8]);
    assert.deepEqual(f({ gaW: 30, pnaD: 5, indication: 'meningitis' }), [40, 12]); assert.deepEqual(f({ gaW: 36, pnaD: 5, indication: 'meningitis' }), [40, 8]);
    assert.equal(sch('mero', P({ gaW: 32, pnaD: 5 }), 'kz').status, 'ambiguous'); assert.equal(sch('mero', P({ gaW: 30, pnaD: 14 }), 'kz').status, 'ambiguous');
    assert.ok(sch('mero', P({ renal: 'impaired' }), 'kz').warnings.some((w) => /почек.*не указ|нет данных.*почек/i.test(w)));
  });

  // ── пиперациллин/тазобактам
  test('пиперациллин/тазобактам ANMF (по пиперациллину): ПМВ <30 → 100 мг/кг/8 ч; ≥30 → 80 мг/кг/6 ч; ≥36 при доказанном сепсисе — рассмотреть 4 ч; инфузия 30 мин', () => {
    let o = sch('piptaz', P({ gaW: 28, pnaD: 5 }), 'anmf').options[0]; assert.equal(o.doseMgKg.lo, 100); assert.equal(o.intervalH, 8); assert.equal(o.infusionMin, 30);
    o = sch('piptaz', P({ gaW: 31 }), 'anmf').options[0]; assert.equal(o.doseMgKg.lo, 80); assert.equal(o.intervalH, 6);
    assert.ok(sch('piptaz', P({ gaW: 38 }), 'anmf').warnings.some((w) => /4 ч/.test(w)));
    assert.equal(sch('piptaz', P({ indication: 'meningitis' }), 'anmf').status, 'not-applicable');
    assert.ok(sch('piptaz', P(), 'anmf').warnings.some((w) => /ванкомицин/i.test(w)));
  });
  test('пиперациллин/тазобактам РК: 100 мг/кг; ГВ ≤29 <28 сут 12 ч, >28 сут 8 ч; 28-е сутки не отнесены', () => {
    let o = sch('piptaz', P({ pnaD: 10 }), 'kz').options[0]; assert.equal(o.intervalH, 12); o = sch('piptaz', P({ pnaD: 40 }), 'kz').options[0]; assert.equal(o.intervalH, 8);
    assert.equal(sch('piptaz', P({ pnaD: 28 }), 'kz').status, 'ambiguous');
  });

  // ── амоксициллин/клавуланат
  test('амоксициллин/клавуланат ANMF: в/в 25 мг/кг (по амоксициллину) каждые 12 ч, инфузия 30–40 мин; внутрь 15–20 мг/кг/12 ч, макс. 90 мг/кг/сут; РК — доз нет', () => {
    const r = sch('amoxclav', P({ indication: 'pneumonia', crcl: 80 }), 'anmf'); const iv = r.options.find((x) => x.route === 'iv'), po = r.options.find((x) => x.route === 'po');
    assert.equal(iv.doseMgKg.lo, 25); assert.equal(iv.intervalH, 12); assert.deepEqual(iv.infusionMin, [30, 40]); assert.equal(po.doseMgKg.lo, 15); assert.equal(po.doseMgKg.hi, 20); assert.equal(po.maxDailyMgKg, 90);
    assert.equal(sch('amoxclav', P({ indication: 'pneumonia', crcl: 80 }), 'kz').status, 'nodata');
  });
  test('амоксициллин/клавуланат: КлКр <30 — противопоказание, без КлКр при нарушении функции почек расчёта нет; показания ограничены', () => {
    assert.equal(sch('amoxclav', P({ indication: 'pneumonia', renal: 'impaired', crcl: 20 }), 'anmf').status, 'contraindicated');
    assert.equal(sch('amoxclav', P({ indication: 'pneumonia', renal: 'impaired' }), 'anmf').status, 'incomplete');
    assert.equal(sch('amoxclav', P({ indication: 'meningitis' }), 'anmf').status, 'not-applicable');
    assert.ok(sch('amoxclav', P({ indication: 'pneumonia', renal: 'impaired', crcl: 40 }), 'anmf').warnings.some((w) => /интервал/i.test(w)));
  });

  // ── метронидазол
  test('метронидазол ANMF: нагрузочная 15 мг/кг, затем 7,5 мг/кг: ПМВ <27 → через 24 ч каждые 24 ч; 27–33+6 → 12/12; 34–40+6 → 8/8; ≥41 → 6/6; 1,2 кг: 18 мг = 3,6 мл (5 мг/мл)', () => {
    const f = (g) => { const x = sch('metro', P({ gaW: g, pnaD: 0, indication: 'nec' }), 'anmf').options[0]; return [x.loadingMgKg, x.doseMgKg.lo, x.firstMaintenanceAfterH, x.intervalH]; };
    assert.deepEqual(f(26), [15, 7.5, 24, 24]); assert.deepEqual(f(30), [15, 7.5, 12, 12]); assert.deepEqual(f(36), [15, 7.5, 8, 8]); assert.deepEqual(f(41), [15, 7.5, 6, 6]);
    const o = sch('metro', P({ gaW: 30, pnaD: 0, indication: 'nec' }), 'anmf').options[0]; close(o.loadingMg, 18); close(o.loadingVolumeMl, 3.6, 1e-9); close(o.volumeMl.lo, 1.8, 1e-9);
    assert.equal(o.infusionMin, 30);
  });
  test('метронидазол РК: только при НЭК 7,5 мг/кг 2 раза в сутки; для других показаний схемы РК нет; ANMF для сепсиса — вне показаний', () => {
    const o = sch('metro', P({ indication: 'nec' }), 'kz').options[0]; assert.equal(o.doseMgKg.lo, 7.5); assert.equal(o.intervalH, 12);
    assert.equal(sch('metro', P({ indication: 'sepsis' }), 'kz').status, 'nodata'); assert.equal(sch('metro', P({ indication: 'sepsis' }), 'anmf').status, 'not-applicable');
  });

  // ── порошок: восстановление, разведение, конечный объём
  test('порошки: пока инструкция препарата отделения не подтверждена, объём в мл не считается; рецепт ANMF показан справочно с пометкой', () => {
    for (const id of ['amik', 'vanco', 'mero', 'piptaz', 'amoxclav']) {
      const r = abxPrep(id, 18, { access: 'central' }); assert.ok(r.blocked, id); assert.match(r.blocked, /восстановлен|инструкц/i); assert.ok(r.reference.length >= 1, id + ': справочный рецепт'); assert.equal(r.volumeMl, undefined);
    }
    for (const id of ['amik', 'vanco', 'mero', 'piptaz', 'amoxclav']) assert.equal(ABX[id].prep.confirmed, false);
  });
  test('порошки: различаются первичное восстановление (стартовая концентрация), последующее разведение и конечный объём; у каждого шага своя концентрация', () => {
    const v = ABX.vanco.prep.recipes.find((r) => r.key === 'std'); assert.ok(v.reconstitute && v.dilute);
    assert.equal(v.reconstitute.vialMg, 1000); assert.equal(v.reconstitute.addMl, 20); close(v.reconstitute.concMgMl, 50);
    assert.equal(v.dilute.drawMl, 2); assert.equal(v.dilute.finalMl, 20); close(v.dilute.finalConcMgMl, 5);
    const m = ABX.mero.prep.recipes; assert.ok(m.some((r) => r.cond && r.cond.kgLt === 1) && m.some((r) => r.cond && r.cond.kgGte === 1));
  });
  test('порошки (с условно подтверждённой инструкцией): объём к введению = доза / конечная концентрация; скорость = объём / время инфузии; доза больше конечного объёма — невозможное разведение', () => {
    const conf = JSON.parse(JSON.stringify(ABX.vanco)); conf.prep.confirmed = true;
    const r = abxPrep(conf, 18, { recipe: 'std', access: 'peripheral', infusionMin: 60 }); assert.equal(r.blocked, undefined);
    close(r.volumeMl, 3.6, 1e-9); close(r.rateMlH, 3.6, 1e-9); assert.equal(r.finalMl, 20); close(r.finalConcMgMl, 5);
    const big = abxPrep(conf, 150, { recipe: 'std', access: 'peripheral', infusionMin: 60 }); assert.match(big.blocked, /невозможн/i);
    const c10 = abxPrep(conf, 18, { recipe: 'conc', access: 'peripheral', infusionMin: 60 }); assert.match(c10.blocked, /центральн/i);
    assert.match(abxPrep(conf, 18, { recipe: 'conc', infusionMin: 60 }).blocked, /доступ/i);
    assert.ok(abxPrep(conf, 18, { recipe: 'conc', access: 'central', infusionMin: 60 }).blocked === undefined);
    assert.ok(abxPrep(conf, 0.3, { recipe: 'std', access: 'peripheral', infusionMin: 60 }).warnings.some((w) => /0,1 мл/.test(w)));
    for (const bad of [NaN, Infinity, -1, 0, 'x']) assert.match(abxPrep(conf, bad, { recipe: 'std', access: 'central', infusionMin: 60 }).blocked, /доз/i);
    for (const bad of [NaN, 0, -5]) assert.match(abxPrep(conf, 18, { recipe: 'std', access: 'central', infusionMin: bad }).blocked, /инфуз/i);
  });
  test('готовые растворы: гентамицин 40 мг/мл — 1 мл + 19 мл NaCl 0,9 % = 20 мл, 2 мг/мл (ANMF), мл считаются; метронидазол 5 мг/мл — без разведения', () => {
    const g = abxPrep('genta', 6, { infusionMin: 30 }); assert.equal(g.blocked, undefined); close(g.stockMl, 0.15, 1e-9); close(g.volumeMl, 3, 1e-9); close(g.finalConcMgMl, 2); assert.equal(g.finalMl, 20);
    const m = abxPrep('metro', 9, { infusionMin: 30 }); close(m.volumeMl, 1.8, 1e-9); close(m.rateMlH, 3.6, 1e-9);
  });

  // ── матрица по всем семи препаратам
  test('матрица: 7 препаратов × массы 0,3/0,5/0,7 кг × ПМВ 24/30/40 — все числа конечны и положительны, мл только при подтверждённой концентрации', () => {
    for (const id of Object.keys(ABX)) for (const kg of [0.3, 0.5, 0.7]) for (const ga of [24, 30, 40]) for (const ind of ['sepsis', 'nec', 'pneumonia', 'meningitis']) {
      const r = abxPlan(id, P({ kg, gaW: ga, pnaD: 5, indication: ind, renal: 'normal', crcl: 80, severe: false }));
      for (const s of ['kz', 'anmf']) for (const o of r.schemes[s].options) {
        assert.ok(Number.isFinite(o.doseMg.lo) && o.doseMg.lo > 0, `${id} ${s} ${kg}`); assert.ok(Number.isFinite(o.intervalH) && o.intervalH > 0);
        const confirmed = ABX[id].stock && ABX[id].stock.ok === true; if (!confirmed) assert.equal(o.volumeMl, undefined, `${id}: мл без концентрации`);
      }
    }
  });
  test('реестр противоречий и вопросов: у каждой записи препарат, источник и тип; найдены перекрытия, пропуски, просроченные пересмотры ANMF', () => {
    assert.ok(ABX_ISSUES.length >= 10);
    for (const i of ABX_ISSUES) { assert.ok(i.id && i.drug && i.src && i.text && ['source-conflict', 'gap', 'overlap', 'outdated', 'product', 'question'].includes(i.kind), JSON.stringify(i)); }
    assert.ok(ABX_ISSUES.some((i) => i.kind === 'outdated' && i.drug === 'metro')); assert.ok(ABX_ISSUES.some((i) => i.kind === 'overlap')); assert.ok(ABX_ISSUES.some((i) => i.kind === 'gap'));
    assert.equal(new Set(ABX_ISSUES.map((i) => i.id)).size, ABX_ISSUES.length);
  });
  test('антибиотики: ядро и справочник не затронуты; clinicalReady false; статус исследовательский', () => {
    assert.equal(A.ABX_CLINICAL_READY, false); assert.match(A.ABX_STATUS, /pending_validation|исследоват/i);
    const fs = require('node:fs'); for (const f of ['core.js', 'rules.js']) if (fs.existsSync(f)) assert.ok(!/ABX|antibiotics/.test(fs.readFileSync(f, 'utf8')), f);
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
