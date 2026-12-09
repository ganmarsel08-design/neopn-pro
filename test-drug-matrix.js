'use strict';
// Матричные тесты лекарственного модуля: каждый препарат перечня проходит одни и те же синтетические проверки —
// экстремально малая масса, неверные единицы, превышение максимума из источников, невозможное разведение.
// Реестр препаратов и список недостающих для неонатальной реанимации. Запуск: node test-drug-matrix.js · внутри node test.js
const assert = require('node:assert/strict');
const { DRUGS, DRUG_MISSING, drugDose, drugInfusion, drugStatus, drugDoseCheck, drugRegistry } = require('./drugs');

function run(test, close) {
  const W = [0.3, 0.5, 0.7]; // экстремально низкая масса, кг

  test('матрица: у каждого из 39 препаратов при массе 0,3/0,5/0,7 кг все числа конечны, объём в мл — только при ok:true', () => {
    for (const d of DRUGS) for (const kg of W) for (const row of d.dose || []) {
      const r = drugDose(row, d.conc, kg);
      assert.ok(r, `${d.id} ${row.l} ${kg}: расчёт не выполнен`);
      assert.ok(r.amount.every(Number.isFinite) && r.amount.every((a) => a > 0), `${d.id} ${row.l} ${kg}: доза не конечна`);
      (d.conc || []).forEach((c, i) => { if (c.ok !== true) assert.equal(r.ml[i], null, `${d.id}: объём при неподтверждённой концентрации`); else if (r.ml[i]) assert.ok(r.ml[i].every((m) => Number.isFinite(m) && m > 0)); });
    }
  });

  test('матрица: у каждого препарата масса 0, отрицательная, NaN, текст и «граммы вместо кг» (1530) не считаются на кг', () => {
    for (const d of DRUGS) for (const row of d.dose || []) {
      if (!/\/кг$/.test(row.u)) continue;
      for (const bad of [0, -1, NaN, undefined, 'abc', 1530, 0.1]) assert.equal(drugDose(row, d.conc, bad), null, `${d.id}: масса ${bad} принята`);
    }
  });

  test('матрица: у каждого препарата доза в неверной единице (мкг вместо мг, на ребёнка вместо на кг) отвергается', () => {
    for (const d of DRUGS) for (const row of d.dose || []) {
      const unit = row.u, mid = (row.v[0] + row.v[1]) / 2;
      const wrong = /\/кг$/.test(unit) ? unit.replace(/\/кг$/, '') : unit + '/кг';
      const has = (u) => d.dose.some((r) => r.u === u); // у витамина K есть и «мг», и «мг/кг» — обе единицы там законны
      if (!has(wrong)) assert.equal(drugDoseCheck(d, mid, wrong).level, 'unit-mismatch', `${d.id}: единица ${wrong} принята`);
      const other = unit.startsWith('мг') ? unit.replace('мг', 'мкг') : unit.startsWith('мкг') ? unit.replace('мкг', 'мг') : null;
      if (other && !has(other)) assert.equal(drugDoseCheck(d, mid, other).level, 'unit-mismatch', `${d.id}: единица ${other} принята`);
    }
  });

  test('матрица: доза выше максимума из источников помечается «above-documented», ниже минимума — «below-documented», в диапазоне — «within»', () => {
    for (const d of DRUGS) {
      const byUnit = {}; for (const row of d.dose || []) (byUnit[row.u] = byUnit[row.u] || []).push(row);
      for (const [u, rows] of Object.entries(byUnit)) {
        const lo = Math.min(...rows.map((r) => r.v[0])), hi = Math.max(...rows.map((r) => r.v[1]));
        assert.equal(drugDoseCheck(d, hi * 1.5, u).level, 'above-documented', `${d.id} ${u}: превышение не замечено`);
        assert.equal(drugDoseCheck(d, hi * 10, u).level, 'above-documented');
        assert.equal(drugDoseCheck(d, lo / 2, u).level, 'below-documented', `${d.id} ${u}: занижение не замечено`);
        assert.equal(drugDoseCheck(d, hi, u).level, 'within');
      }
    }
  });

  test('матрица: ноль, отрицательная и нечисловая доза — invalid; препарат без строк доз — nodata', () => {
    const d = DRUGS.find((x) => x.id === 'genta');
    for (const v of [0, -5, NaN, 'abc', undefined]) assert.equal(drugDoseCheck(d, v, 'мг/кг').level, 'invalid');
    assert.equal(drugDoseCheck({ id: 'x', dose: [] }, 5, 'мг/кг').level, 'nodata');
  });

  test('матрица: невозможное разведение (препарата больше, чем конечный объём) блокируется с причиной, а не выдаётся числом', () => {
    const d = { id: 'syn', conc: [{ ok: true, l: '0,01 мг/мл', mg: 0.01 }], inf: { ci: 0, u: 'мкг/кг/мин', per1: 10, stock: 0.01, range: [1], src: 'x' } };
    const r = drugInfusion(d, 3); assert.ok(r.blocked && /невозможно/i.test(r.blocked), JSON.stringify(r));
    for (const x of DRUGS.filter((y) => y.inf)) for (const kg of [0.3, 1, 3, 5, 10]) { const q = drugInfusion(x, kg); if (!q.blocked) assert.ok(q.stockMl > 0 && q.stockMl < q.total, `${x.id} ${kg} кг: объём препарата ${q.stockMl}`); }
  });

  test('матрица: каждый препарат имеет статус, пять раздельных статусов не смешиваются, независимой проверки нет ни у кого', () => {
    for (const d of DRUGS) { const s = drugStatus(d); assert.ok(['checked', 'pending', 'nodata'].includes(s.kz) && ['checked', 'pending', 'nodata'].includes(s.intl)); assert.ok(['checked', 'pending'].includes(s.label)); assert.equal(s.unchecked, true, `${d.id}: помечен проверенным`); }
  });

  // ── Реестр
  test('реестр: строка на каждую схему каждого препарата — протокол РК, международная, локальная — с источником и статусом, схемы не слиты', () => {
    const reg = drugRegistry();
    assert.ok(reg.length >= DRUGS.length);
    for (const d of DRUGS) {
      const rows = reg.filter((r) => r.id === d.id); assert.ok(rows.length >= 1, `${d.id}: нет в реестре`);
      assert.equal(rows.filter((r) => r.scheme === 'kz').length, (d.kz || []).length, `${d.id}: схемы РК`);
      assert.equal(rows.filter((r) => r.scheme === 'intl').length, (d.intl || []).length, `${d.id}: схемы международные`);
      for (const r of rows) { assert.ok(r.src && r.status && r.group && r.name, `${d.id}: пустая строка реестра`); assert.ok(['kz', 'intl', 'local', 'none'].includes(r.scheme)); }
    }
    for (const id of ['adr', 'dopa', 'dobu', 'nor']) assert.ok(reg.some((r) => r.id === id && r.scheme === 'local' && r.status === 'department/pending_validation'), `${id}: локальной схемы нет`);
    for (const id of ['mil', 'pge']) assert.ok(!reg.some((r) => r.id === id && r.scheme === 'local'), `${id}: локальная схема не должна быть выдумана`);
  });

  // ── Недостающие
  test('недостающие: кофеин цитрат, кофеин-бензоат натрия, силденафил, морфин, фентанил, мидазолам, фенобарбитал, леветирацетам, гидрокортизон — в списке без доз и концентраций', () => {
    const names = DRUG_MISSING.map((m) => m.n.toLowerCase()).join('|');
    for (const w of ['кофеин цитрат', 'кофеин-бензоат натрия', 'силденафил', 'морфин', 'фентанил', 'мидазолам', 'фенобарбитал', 'леветирацетам', 'гидрокортизон']) assert.ok(names.includes(w), w);
    for (const m of DRUG_MISSING) {
      assert.ok(m.g && m.who && m.status === 'не в перечне: форма и концентрация не согласованы', m.n);
      for (const k of ['dose', 'conc', 'kz', 'intl', 'f', 'inf']) assert.ok(!(k in m), `${m.n}: поле ${k} не должно быть выдумано`);
    }
    assert.equal(new Set(DRUG_MISSING.map((m) => m.id)).size, DRUG_MISSING.length);
  });

  test('недостающие: ни один не совпадает с карточкой справочника, расчёт для них невозможен', () => {
    const have = new Set(DRUGS.map((d) => d.id));
    for (const m of DRUG_MISSING) { assert.ok(!have.has(m.id), m.id); assert.equal(drugDose({ v: [1, 1], u: 'мг/кг' }, m.conc, 1.2).ml.length, 0); }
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
