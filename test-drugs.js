'use strict';
// Тесты справочника препаратов ОРИТН (drugs.js): расчёт доз и разведений, блокировка неподтверждённых концентраций, статусы проверки.
// Запуск отдельно: node test-drugs.js   · внутри общего набора: node test.js
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { DRUGS, DRUG_SRC, DRUG_REVIEW, drugDose, drugInfusion, drugStatus, weightProblem } = require('./drugs');
const D = (id) => DRUGS.find((d) => d.id === id);

function run(test, close) {
  // ── арифметика доз (подтверждённые концентрации)
  test('препараты: гентамицин 5 мг/кг при 1,2 кг = 6 мг = 0,15 мл (40 мг/мл)', () => {
    const r = drugDose({ v: [5, 5], u: 'мг/кг' }, D('genta').conc, 1.2); close(r.amount[0], 6); assert.equal(r.unit, 'мг'); close(r.ml[0][0], 0.15, 1e-9);
  });
  test('препараты: без массы доза на кг не считается; фиксированная (витамин K 1 мг) считается и без массы', () => {
    assert.equal(drugDose({ v: [5, 5], u: 'мг/кг' }, D('genta').conc, 0), null);
    const r = drugDose({ v: [1, 1], u: 'мг' }, D('vitk').conc, 0); close(r.amount[0], 1); close(r.ml[0][0], 0.1, 1e-9);
  });
  test('препараты: масса вне 0,3–10 кг не подставляется и не считается; причина называется', () => {
    assert.equal(weightProblem(0), 'нет массы'); assert.equal(weightProblem(NaN), 'нет массы'); assert.match(weightProblem(0.1), /вне/); assert.match(weightProblem(25), /вне/); assert.equal(weightProblem(1.2), null);
    assert.equal(drugDose({ v: [5, 5], u: 'мг/кг' }, D('genta').conc, 25), null);
    assert.equal(drugInfusion(D('dopa'), 0.1), null);
  });
  test('препараты: мкг/кг в мл (дексаметазон 75 мкг/кг, 2 кг = 0,15 мг = 0,0375 мл)', () => {
    const r = drugDose({ v: [75, 75], u: 'мкг/кг' }, D('dexa').conc, 2); close(r.amount[0], 150); assert.equal(r.unit, 'мкг'); close(r.ml[0][0], 0.0375, 1e-9);
  });
  test('препараты: граммы (ИВИГ 1 г/кг × 2 кг = 20 мл 10%)', () => {
    close(drugDose({ v: [1, 1], u: 'г/кг' }, D('ivig').conc, 2).ml[0][0], 20, 1e-9);
  });
  test('препараты: мл/кг не пересчитывается в объём формы (NaCl 10–20 мл/кг)', () => {
    const r = drugDose({ v: [10, 20], u: 'мл/кг' }, [], 1.5); assert.deepEqual(r.amount, [15, 30]); assert.deepEqual(r.ml, []);
  });

  // ── блокировка неподтверждённых концентраций
  test('блок: неподтверждённая концентрация — объём не считается, дозу в мг видно, причина названа', () => {
    for (const id of ['cagl', 'mg', 'kcl']) {
      const d = D(id), x = d.dose[0], r = drugDose(x, d.conc, 1);
      assert.ok(r.amount.every((a) => a > 0), id); assert.ok(r.ml.every((m) => m === null), id + ': объём должен быть заблокирован');
      assert.ok(r.block.every((b) => typeof b === 'string' && b.length > 10), id + ': нужна причина');
    }
    const a = drugDose({ v: [0.01, 0.03], u: 'мг/кг' }, D('adr').conc, 3); close(a.amount[0], 0.03, 1e-9);
    assert.deepEqual(a.ml, [null, null]); assert.equal(a.block.length, 2);
  });
  test('блок: концентрация без явного ok:true блокируется (по умолчанию закрыто), с ok:true считается', () => {
    const x = { v: [1, 1], u: 'мг' };
    const closed = drugDose(x, [{ l: '10 мг/мл', mg: 10 }], 1); assert.equal(closed.ml[0], null); assert.ok(closed.block[0]);
    const open = drugDose(x, [{ l: '10 мг/мл', mg: 10, ok: true }], 1); close(open.ml[0][0], 0.1, 1e-9); assert.equal(open.block[0], null);
  });
  test('блок: набор неподтверждённых концентраций зафиксирован — адреналин, KCl, Ca, Mg (Карденор подтверждён инструкцией 12.12.2026)', () => {
    const blocked = DRUGS.filter((d) => (d.conc || []).some((c) => c.ok !== true)).map((d) => d.id).sort();
    assert.deepEqual(blocked, ['adr', 'cagl', 'kcl', 'mg']);
    for (const d of DRUGS) for (const c of d.conc || []) { assert.equal(typeof c.ok, 'boolean', d.id + ': ok задан явно'); if (!c.ok) assert.ok(c.why && c.why.length > 10, d.id + ': нужна причина'); }
  });

  // ── инфузии
  test('инфузии как в ANMF (подтверждённые концентрации): допамин 30 мг/кг до 50 мл (0,75 мл/кг 4%), добутамин 2,4 мл/кг, милринон 1 мл/кг, Вазостенон', () => {
    let r = drugInfusion(D('dopa'), 1); close(r.mg, 30); close(r.stockMl, 0.75); assert.equal(r.total, 50);
    assert.deepEqual(r.rates.find((x) => x[0] === 5), [5, 0.5]);
    close(drugInfusion(D('dobu'), 1).stockMl, 2.4); close(drugInfusion(D('mil'), 1).stockMl, 1, 1e-9); close(drugInfusion(D('pge'), 2).stockMl, 3, 1e-9);
    assert.equal(drugInfusion(D('dopa'), 0), null);
  });
  test('блок: разведение адреналина не считается, пока концентрация ампулы не подтверждена; Карденор 1 мг/мл основания считается', () => {
    const n = drugInfusion(D('nor'), 1); assert.ok(n && !n.blocked); assert.ok(n.stockMl > 0);
    for (const id of ['adr']) {
      const r = drugInfusion(D(id), 1); assert.ok(r && typeof r.blocked === 'string' && r.blocked.length > 10, id);
      assert.equal(r.stockMl, undefined); assert.equal(r.mg, undefined); assert.equal(r.rates, undefined);
    }
  });

  // ── статусы проверки (раздельно)
  test('статусы: пять раздельных признаков; независимо проверенного нет ни у одного препарата', () => {
    assert.equal(DRUG_REVIEW.independent, false);
    for (const d of DRUGS) {
      const s = drugStatus(d);
      assert.ok(['checked', 'pending', 'nodata'].includes(s.kz) && ['checked', 'pending', 'nodata'].includes(s.intl) && ['checked', 'pending'].includes(s.label), d.id);
      assert.ok(Array.isArray(s.agree) && typeof s.unchecked === 'boolean', d.id);
      assert.notEqual(s.kz, 'checked', d.id); assert.notEqual(s.intl, 'checked', d.id); assert.notEqual(s.label, 'checked', d.id); assert.equal(s.unchecked, true, d.id);
    }
  });
  test('статусы: «нет данных» там, где источников нет; «ждёт проверки», где дозы извлечены', () => {
    assert.equal(drugStatus(D('levo')).kz, 'nodata'); assert.equal(drugStatus(D('levo')).intl, 'nodata');
    assert.equal(drugStatus(D('etam')).kz, 'nodata'); assert.equal(drugStatus(D('mil')).kz, 'nodata'); assert.equal(drugStatus(D('mil')).intl, 'pending');
    assert.equal(drugStatus(D('genta')).kz, 'pending'); assert.equal(drugStatus(D('genta')).intl, 'pending');
  });
  test('статусы: РК, международный источник и инструкция отмечаются независимо друг от друга', () => {
    const d = { kz: [['kzSepsis', 'x']], intl: [['aGenta', 'y']], conc: [], rev: { kz: { by: 'ChatGPT', date: '2026-12-11' } } };
    const s = drugStatus(d); assert.equal(s.kz, 'checked'); assert.equal(s.intl, 'pending'); assert.equal(s.label, 'pending'); assert.equal(s.unchecked, true);
    const all = drugStatus({ ...d, rev: { kz: {}, intl: {}, label: {} } }); assert.equal(all.unchecked, false);
  });
  test('статусы: «требует согласования» — расхождения, неподтверждённые концентрации и открытые вопросы по упаковке', () => {
    assert.ok(drugStatus(D('mydr')).agree.length >= 1); assert.ok(drugStatus(D('adr')).agree.some((x) => /Makdril|Макридил/.test(x)) && drugStatus(D('adr')).agree.some((x) => /онцентрац/.test(x)));
    assert.ok(drugStatus(D('nor')).agree.length >= 1); assert.ok(drugStatus(D('iron')).agree.length >= 1); assert.ok(drugStatus(D('vite')).agree.length >= 1);
    assert.deepEqual(drugStatus({ kz: [], intl: [], conc: [{ l: 'x', ok: true }] }).agree, []);
  });

  // ── целостность данных и интерфейс
  test('препараты: 39 карточек (все лекарства перечня, кроме ПП-основы, воды и контрастов); у каждого источник из списка, группа и форма; дозы с единицей', () => {
    assert.equal(DRUGS.length, 39);
    const ids = new Set();
    for (const d of DRUGS) {
      assert.ok(d.id && d.g && d.n && d.f, d.id); assert.ok(!ids.has(d.id), 'дубль ' + d.id); ids.add(d.id);
      for (const [s, t] of [...d.kz, ...d.intl]) { assert.ok(DRUG_SRC[s], d.id + ': нет источника ' + s); assert.ok(t.length > 5); }
      for (const x of d.dose || []) { assert.ok(Array.isArray(x.v) && x.v.length === 2 && x.u && x.l, d.id); }
      if (d.inf) assert.ok(DRUG_SRC[d.inf.src] && d.inf.per1 > 0 && d.inf.stock > 0 && Number.isInteger(d.inf.ci) && d.conc[d.inf.ci], d.id);
    }
    for (const [, u] of Object.values(DRUG_SRC)) assert.match(u, /^https:\/\//);
  });
  test('препараты: Мидримакс помечен как более концентрированный (в 2 и в 1,6 раза), метоклопрамид — противопоказан до 1 года', () => {
    assert.match(D('mydr').diff, /в 2 раза/); assert.match(D('mydr').diff, /в 1,6 раза/); assert.doesNotMatch(D('mydr').diff, /вдвое/); assert.match(D('metoc').intl[0][1], /до 1 года/);
  });
  test('препараты: вкладка, статусы и исследовательская плашка есть в интерфейсе; масса сама не подставляется; drugs.js входит в сборку', () => {
    const html = fs.readFileSync(path.join(__dirname, 'ui.html'), 'utf8'), b = fs.readFileSync(path.join(__dirname, 'build.js'), 'utf8');
    assert.ok(html.includes('id="tab-drugs"') && html.includes('id="view-drugs"')); assert.ok(b.includes("'drugs.js'"));
    assert.ok(html.includes('drugStatus(') && html.includes('drugInfusion(d,kg)') && html.includes('weightProblem('));
    assert.match(html, /Исследовательский справочник/);
    assert.ok(!/\$\('dw'\)\.value\s*=\s*\$\('weight'\)/.test(html), 'масса из расчёта ПП не должна подставляться автоматически');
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
