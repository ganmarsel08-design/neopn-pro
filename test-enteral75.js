'use strict';
// Правило отделения «энтерально от 75% потребности — инфузия не нужна» (решение врача 11.12.2026).
// Масса при рождении от 1000 г: растворы ПП не рассчитываются. Меньше 1000 г (экстремалы): расчёт прежний. Запуск отдельно: node test-enteral75.js
const assert = require('node:assert/strict');
const { calculate } = require('./core');
const { printCells, printAllowed } = require('./print-fill');

const finiteDeep = (x) => (typeof x === 'number' ? Number.isFinite(x) : x && typeof x === 'object' ? Object.values(x).every(finiteDeep) : true);
// Случай со скриншотов врача: 1392 г, ГВ 32+2, 4-е сутки, ФПЖ 110 → 153,1 мл, энтерально 180 мл.
const ex = (x = {}) => Object.assign({ date: '2026-12-11', name: 'Тестовая', card: 'Э-75', bd: '2026-12-08', ga: 32 + 2 / 7, weightG: 1392, birthWeightG: 1392, dol: 4, total: 110, enteralMl: 180, milk: 'Гр.молоко', feedStart: 9, access: 'peripheral' }, x);
const PN = ['g10', 'g40', 'w', 'aa', 'ca', 'na', 'k', 'mg', 'fat'];

function run(test) {
  test('75%: 1392 г, энтерально 180 из 153,1 мл — инфузия не нужна, без красной ошибки', () => {
    const r = calculate(ex());
    assert.equal(r.errors, undefined); assert.equal(r.error, undefined);
    assert.ok(r.noIv && r.noIv.share > 1, JSON.stringify(r.noIv));
    for (const k of PN) assert.equal(r.ml[k], 0, k);
    assert.equal(r.mainMl, 0); assert.equal(r.rateMain, 0); assert.equal(r.rateFat, 0);
    assert.match(r.notes[0], /^Инфузия не нужна: энтерально 118% потребности/);
    assert.ok(!r.blocks.some((s) => /Кальций/.test(s)), 'блок «Кальций не назначен» при ненужной инфузии');
    assert.ok(r.ready && r.researchPrintReady);
    assert.ok(finiteDeep(r));
    const pc = printCells(ex(), r);
    assert.deepEqual(pc.problems, []); assert.deepEqual(pc.lost, []); assert.ok(printAllowed(r, pc));
  });

  test('печать без кормления: часы кормлений 9:00…6:00 с «мл» остаются, объёмов нет', () => {
    const o = ex({ enteralMl: 0, milk: '' }), r = calculate(o), c = printCells(o, r).cells;
    const L = ['9:00', '12:00', '15:00', '18:00'], R = ['21:00', '0:00', '3:00', '6:00'];
    for (let i = 0; i < 4; i++) {
      assert.equal(c['AG' + (18 + i)], L[i]); assert.equal(c['AK' + (18 + i)], 'мл'); assert.equal(c['AI' + (18 + i)], undefined);
      assert.equal(c['AM' + (18 + i)], R[i]); assert.equal(c['AQ' + (18 + i)], 'мл'); assert.equal(c['AO' + (18 + i)], undefined);
    }
    for (const k of ['AL17', 'BD17', 'BD20', 'BH20', 'BD21']) assert.equal(c[k], undefined, k);
    const f = printCells(ex(), calculate(ex())).cells;   // с кормлением как было
    assert.equal(f.AG18, '9:00'); assert.equal(f.AK18, 'мл'); assert.ok(Number(f.AI18.replace(',', '.')) > 0);
  });

  test('75%: масса при рождении < 1000 г (экстремалы), энтерально 80% — расчёт прежний', () => {
    const r = calculate(ex({ birthWeightG: 950, enteralMl: 0.8 * 110 * 1.392 }));
    assert.equal(r.noIv, null); assert.equal(r.error, undefined);
    assert.ok(r.ml.aa > 0 && r.ml.ca > 0 && r.mainMl > 0);
  });

  // Решение врача 13.12.2026 («Почему инфузия назначается? Убери блокировку»): энтерально не меньше всей потребности —
  // в/в объёма нет, инфузия не нужна при любой массе при рождении, печать не блокируется.
  test('в/в объёма нет (энтерально ≥ потребности): инфузия не нужна и у экстремалов, и без массы при рождении', () => {
    for (const bw of [950, 600, undefined]) {
      const o = ex({ birthWeightG: bw }), r = calculate(o);
      assert.equal(r.error, undefined, String(bw)); assert.equal(r.errors, undefined, String(bw));
      assert.ok(r.noIv, String(bw)); for (const k of PN) assert.equal(r.ml[k], 0, k + ' ' + bw);
      assert.match(r.notes[0], /^Инфузия не нужна: энтерально 180 мл, это не меньше всей потребности 153,1 мл/);
      assert.ok(r.ready && r.researchPrintReady, String(bw)); assert.ok(finiteDeep(r));
      const pc = printCells(o, r); assert.deepEqual(pc.problems, []); assert.ok(printAllowed(r, pc), String(bw));
    }
    // ровно столько же, сколько потребность, — тоже без инфузии; ручные объёмы — прежнее поведение (ошибка остаётся)
    assert.ok(calculate(ex({ birthWeightG: 950, enteralMl: 110 * 1.392 })).noIv);
    const man = calculate(ex({ birthWeightG: 950, mlCa: 2 }));   // ручной объём при нулевом в/в: печать не блокируется, превышение показано
    assert.equal(man.error, undefined); assert.equal(man.noIv, null); assert.ok(man.noFit && man.noFit.overMl >= 2 - 1e-9);
  });

  test('75%: граница — ровно 75% правило применяется, ниже 75% расчёт не зависит от правила', () => {
    const perDay = 110 * 1.392;
    const at = calculate(ex({ enteralMl: 0.75 * perDay }));
    assert.ok(at.noIv); for (const k of PN) assert.equal(at.ml[k], 0, k);
    const below = calculate(ex({ enteralMl: 0.74 * perDay })), extreme = calculate(ex({ enteralMl: 0.74 * perDay, birthWeightG: 950 }));
    assert.equal(below.noIv, null); assert.ok(below.ml.aa > 0 && below.ml.ca > 0 && below.mainMl > 0);
    assert.deepEqual(below.ml, extreme.ml); assert.equal(below.mainMl, extreme.mainMl);
  });

  test('75%: масса при рождении не указана — расчёт прежний и подсказка указать её', () => {
    const r = calculate(ex({ birthWeightG: undefined, enteralMl: 0.8 * 110 * 1.392 }));
    assert.equal(r.noIv, null);
    assert.ok(r.notes.some((s) => /укажите массу при рождении/.test(s)), JSON.stringify(r.notes));
  });

  test('75%: объёмы растворов заданы врачом вручную — правило не применяется, об этом сказано', () => {
    const r = calculate(ex({ enteralMl: 0.8 * 110 * 1.392, mlCa: 2 }));
    assert.equal(r.noIv, null); assert.equal(r.ml.ca, 2);
    assert.ok(r.notes.some((s) => /не применено/.test(s)), JSON.stringify(r.notes));
  });

  test('75%: препараты в/в остаются, без доступа блок; целевая СУГ не блокирует', () => {
    const inf = [{ name: 'Ампициллин', rate: 1, hours: 2, glucose: 0, na: 0, k: 0, ca: 0, mg: 0, cl: 0, osm: 300 }];
    const r = calculate(ex({ access: 'unknown', infusions: inf, gir: 6 }));
    assert.ok(r.noIv); assert.equal(r.drugs, 2); assert.equal(r.infusions.length, 1);
    assert.ok(r.blocks.includes('Тип венозного доступа не указан.'));
    assert.ok(!r.blocks.some((s) => /СУГ/.test(s))); assert.equal(r.girTarget, null);
    const r2 = calculate(ex({ access: 'unknown' }));
    assert.ok(r2.noIv && !r2.blocks.length, JSON.stringify(r2.blocks));
  });
  test('84% у ребёнка с массой при рождении < 1000 г — выбор врача и печать', () => {
    const o = ex({weightG:952,birthWeightG:970,dol:11,total:180,enteralMl:144,access:'none',pnMode:'off'});
    const r=calculate(o),pc=printCells(o,r);
    assert.ok(r.noIv && r.ready && printAllowed(r,pc));
    assert.equal(pc.cells.BD21,'84'); assert.equal(pc.cells.I14,'144');assert.equal(pc.cells.A17,undefined);
    for(const k of PN) assert.equal(r.ml[k],0);
    for(const pnMode of ['auto','continue']){
      const c=calculate({...o,pnMode,access:'central'});
      assert.ok(!c.noIv && Math.abs(c.mainMl+c.ml.fat-27.36)<1e-8);
    }
    assert.ok(calculate({...o,drugs:1.7}).blocks.length);
    assert.ok(calculate({...o,enteralMl:110,access:'central'}).errors);   // ниже 75% «Без ПП» при наличии доступа — ошибка
    assert.ok(calculate({...o,mlG10:4}).errors);
    assert.ok(calculate({...o,access:'unknown'}).ready);
    assert.equal(calculate({...o,access:'central',drugs:1.7}).drugs,1.7);
  });
  // Ревью 14.12.2026: нет венозного доступа и энтерально меньше 75% — раньше лист нельзя было напечатать ни в одном режиме.
  test('нет доступа, энтерально 32%: «Без ПП по решению врача» печатается с предупреждением о недоборе', () => {
    const o = ex({ weightG: 3100, birthWeightG: 3100, ga: 39, dol: 1, total: 60, enteralMl: 60, access: 'none', pnMode: 'off' });
    const r = calculate(o), pc = printCells(o, r);
    assert.equal(r.errors, undefined); assert.equal(r.error, undefined);
    assert.ok(r.noIv && r.ready && printAllowed(r, pc), JSON.stringify(r.blocks));
    for (const k of PN) assert.equal(r.ml[k], 0, k);
    assert.equal(r.mainMl, 0); assert.ok(finiteDeep(r));
    assert.ok(r.warn.some((w) => /Нет венозного доступа.*32%.*не восполняется 126 мл/.test(w)), JSON.stringify(r.warn));
    assert.ok(r.printWarnings.some((w) => /Нет венозного доступа/.test(w)));
    // «По правилу отделения» без доступа: понятная блокировка с подсказкой, что выбрать
    const auto = calculate({ ...o, pnMode: 'auto' });
    assert.ok(!auto.ready && auto.blocks.some((b) => /ПП вводить некуда.*Без ПП по решению врача/.test(b)), JSON.stringify(auto.blocks));
    // в/в препараты без доступа по-прежнему блокируют печать
    assert.ok(calculate({ ...o, drugs: 1 }).blocks.some((b) => /Нет доступа/.test(b)));
    // ручные объёмы ПП при «Без ПП» — по-прежнему ошибка
    assert.ok(calculate({ ...o, mlCa: 2 }).errors);
    // доступ есть: «Без ПП» ниже 75% — по-прежнему ошибка
    for (const access of ['peripheral', 'central', 'unknown']) assert.ok(calculate({ ...o, access }).errors, access);
  });

  test('Объём глюкозы 10% меняет СУГ, скорость, фактический итог и не подменяется водой',()=>{
    const o=ex({enteralMl:0,access:'central'}),a=calculate(o),r=calculate({...o,mlG10:20});
    assert.equal(r.ml.g10,20);assert.equal(r.ml.w,0);assert.equal(r.gG,2);
    assert.ok(Math.abs(a.mainMl-r.mainMl-(a.ml.g10-20))<1e-8);
    assert.ok(r.rateMain<a.rateMain && r.gir<a.gir && r.warn.some(w=>w.includes('ФПЖ')));
    assert.ok(calculate({...o,mlG10:500}).error);
    assert.ok(calculate({...o,mlG10:-1}).errors);
    assert.ok(!calculate({...o,mlG10:500}).ready);
  });

}

module.exports = { run };
if (require.main === module) {
  let pass = 0, fail = 0; const test = (name, fn) => { try { fn(); pass++; console.log('ok   ' + name); } catch (e) { fail++; console.log('FAIL ' + name + '\n     ' + String(e.message).split('\n')[0]); } };
  run(test); console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
}
