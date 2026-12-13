'use strict';
// Тесты листа назначений (решение врача 11.12.2026: результаты вкладок препаратов автоматически попадают в расчёт ПП).
// Перенос идёт только через уже существующие поля ввода ПП: «Препараты + растворители, мл» и таблицу «Инфузии».
// Формулы модулей и ядро ПП не меняются. Запуск отдельно: node test-orders.js
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const { calculate } = require('./core');
const I = require('./inotropes'), A = require('./antibiotics'), E = require('./electrolytes'), S3 = require('./stage3');
const O = require('./orders');

const PN = { date: '2026-12-09', name: 'Тестовая', card: 'Э-403', bd: '2026-12-08', ga: 30, bw: 1600, weight: '1200', weightG: '1200', birthWeightG: 1600, dol: 2, total: 150, enteralMl: 20, milk: 'Гр.молоко', access: 'central', drugs: '', infusions: [] };
const close = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) <= eps, `${a} ≠ ${b}`);
const strip = (r) => JSON.stringify({ ...r, notes: undefined });
const P = (o = {}) => ({ kg: 1.2, gaW: 36, gaD: 0, pnaD: 10, indication: 'sepsis', hypothermia: false, cox: false, renal: 'normal', concurrentAminoglycoside: false, ...o });
const genta = () => { const p = P(), pl = A.abxPlan('genta', p), opt = pl.schemes.kz.options[0]; return { opt, prep: A.abxPrep('genta', opt.doseMg.lo, { patient: p, scheme: 'kz', optionIndex: 0, infusionMin: opt.infusionRange ? opt.infusionRange[0] : 30, access: 'central' }), dose: opt.doseMg.lo }; };
const item = (id) => I.INO.find((x) => x.id === id);

function run(test) {
  test('График с минутами на 24 часа, включая переход на следующие сутки', () => {
    const plan = (intervalH, clock='08:45') => O.ordSchedule({intervalH,clock,kind:'bolus',times:O.ordTimes(intervalH)});
    assert.deepEqual(plan(6),['08:45','14:45','20:45','02:45+1']);
    assert.deepEqual(plan(8),['08:45','16:45','00:45+1']);
    assert.deepEqual(plan(12,'12:00'),['12:00','00:00+1']);
    assert.deepEqual(plan(4,'00:00'),['00:00','04:00','08:00','12:00','16:00','20:00']);
    assert.deepEqual(plan(3,'23:59').slice(-1),['20:59+1']);
    assert.deepEqual(plan(12,''),[]);
    for(const h of [undefined,18,24,36,48,84,[6,12]])assert.deepEqual(plan(h),['08:45']);
    assert.deepEqual(O.ordSchedule({clock:'11:00',kind:'cont',times:4,intervalH:6}),['11:00']);
    assert.deepEqual(O.ordSchedule({clock:'11:00',kind:'bolus',times:1,intervalH:6}),['11:00']);
  });
  test('Фиксированный интервал схемы попадает на печать, время не меняет суточный объём', () => {
    const q=O.ordAbx({id:'test',name:'Тест',kg:1.2,prep:{volumeMl:2},opt:{intervalH:6},doseMg:1});
    for(const clock of ['','09:30']){
      const applied=O.ordApply(PN,[{...q,clock}]);
      assert.equal(applied.bolusMl,8);
      const [r]=O.ordPrintRows(applied.list);
      assert.equal(r.t2,'ч/з 6 ч');assert.equal(r.schedule.length,clock?4:0);
    }
  });
  test('лист назначений: кратность из интервала схемы — только если интервал делит сутки', () => {
    assert.equal(O.ordTimes(24), 1); assert.equal(O.ordTimes(12), 2); assert.equal(O.ordTimes(8), 3); assert.equal(O.ordTimes(6), 4);
    assert.equal(O.ordTimes([6, 6]), 4); assert.equal(O.ordTimes([6, 12]), undefined); assert.equal(O.ordTimes(36), undefined); assert.equal(O.ordTimes(48), undefined);
    for (const x of [null, undefined, 0, -12, 5, 7, NaN, '12', Infinity]) assert.equal(O.ordTimes(x), undefined, String(x));
  });

  test('лист назначений: гентамицин (схема РК, каждые 24 ч) попадает в «Препараты + растворители» как ручной ввод того же объёма', () => {
    const g = genta(); assert.equal(g.prep.blocked, undefined);
    const ord = O.ordAbx({ id: 'genta', name: 'Гентамицин', prep: g.prep, opt: g.opt, doseMg: g.dose, kg: 1.2 });
    assert.equal(ord.key, 'abx:genta'); assert.equal(ord.route, 'iv'); assert.equal(ord.kind, 'bolus'); assert.equal(ord.times, 1);
    close(ord.perDoseMl, g.prep.volumeMl);
    const a = O.ordApply(PN, [ord]); assert.equal(a.list[0].state, 'ok'); assert.deepEqual(a.blockers, []);
    close(a.o.drugs, g.prep.volumeMl); close(a.bolusMl, g.prep.volumeMl);
    assert.equal(strip(calculate(a.o)), strip(calculate({ ...PN, drugs: g.prep.volumeMl })));
    // ручной объём врача не затирается, а складывается — после подтверждения врача, что это другие препараты (иначе возможен двойной учёт, см. п.6 ниже)
    const b0 = O.ordApply({ ...PN, drugs: '1,5' }, [ord]); assert.equal(b0.list[0].state, 'dup');
    const b = O.ordApply({ ...PN, drugs: '1,5' }, [ord], {}, { confirm: { manual: b0.dup.manual.token } }); close(b.o.drugs, 1.5 + g.prep.volumeMl);
    // ничего не назначено — ввод ПП не меняется
    const c = O.ordApply(PN, []); assert.equal(c.o.drugs, ''); assert.deepEqual(c.o.infusions, []);
  });

  test('лист назначений: кратность неясна (нагрузочная доза, интервал по ТЛМ, интервал > 24 ч) — объём не учитывается, печать блокируется, пока врач не введёт число введений', () => {
    const opt = { label: 'x', doseMg: { lo: 9, hi: 9 }, intervalH: 12, loadingMg: 18 };
    const prep = { volumeMl: 1.8, clinicalReady: false };
    const ld = O.ordAbx({ id: 'vanco', name: 'Ванкомицин', prep, opt, doseMg: 18, kg: 1.2 });
    assert.equal(ld.times, undefined);
    let a = O.ordApply(PN, [ld]); assert.equal(a.list[0].state, 'pending'); assert.equal(a.o.drugs, ''); assert.equal(a.blockers.length, 1); assert.match(a.blockers[0], /Ванкомицин.*введений/);
    a = O.ordApply(PN, [ld], { 'abx:vanco': '1' }); assert.equal(a.list[0].state, 'ok'); close(a.o.drugs, 1.8); assert.equal(a.list[0].timesFrom, 'врач');
    for (const bad of ['0', '25', '1,5', 'abc', '']) assert.equal(O.ordApply(PN, [ld], { 'abx:vanco': bad }).list[0].state, 'pending', bad);
    const md = O.ordAbx({ id: 'vanco', name: 'Ванкомицин', prep, opt, doseMg: 9, kg: 1.2 }); assert.equal(md.times, 2);
    assert.equal(O.ordAbx({ id: 'amik', name: 'Амикацин', prep, opt: { ...opt, loadingMg: undefined, intervalNote: 'по ТЛМ' }, doseMg: 9, kg: 1.2 }).times, undefined);
    assert.equal(O.ordAbx({ id: 'x', name: 'X', prep, opt: { ...opt, loadingMg: undefined, intervalH: 36 }, doseMg: 9, kg: 1.2 }).times, undefined);
    // заблокированный модулем расчёт в лист не попадает
    assert.equal(O.ordAbx({ id: 'x', name: 'X', prep: { blocked: 'нет' }, opt, doseMg: 9, kg: 1.2 }), null);
    assert.equal(O.ordAbx({ id: 'x', name: 'X', prep: undefined, opt, doseMg: 9, kg: 1.2 }), null);
  });

  test('лист назначений: масса во вкладке не совпадает с массой в расчёте ПП — не учитывается, печать блокируется', () => {
    const g = genta(), ord = O.ordAbx({ id: 'genta', name: 'Гентамицин', prep: g.prep, opt: g.opt, doseMg: g.dose, kg: 1.25 });
    const a = O.ordApply(PN, [ord]); assert.equal(a.list[0].state, 'weight'); assert.equal(a.o.drugs, ''); assert.match(a.blockers[0], /Гентамицин.*1250.*1200/);
    assert.equal(O.ordApply({ ...PN, weight: '' }, [ord]).list[0].state, 'weight');
    // допуск 0,5 г, как при переносе массы во вкладку инотропов
    assert.equal(O.ordApply({ ...PN, weight: '1249,6' }, [ord]).list[0].state, 'ok');
  });

  test('лист назначений: инотроп идёт строкой «Инфузии» с составом растворителя — расчёт ПП тот же, что при ручном вводе такой строки', () => {
    for (const id of I.INO.map((x) => x.id)) {
      const it = item(id), run = I.inoRun(it, 1.2, 0.5); if (run.blocked) continue;
      const ord = O.ordIno({ item: it, run, rate: 0.5, kg: 1.2 });
      assert.equal(ord.kind, 'infusion'); assert.equal(ord.key, 'ino:' + id);
      const a = O.ordApply(PN, [ord]); assert.equal(a.list[0].state, 'ok', id); assert.equal(a.o.infusions.length, 1); assert.equal(a.o.drugs, '');
      const row = a.o.infusions[0]; close(row.rate, 0.5); close(row.hours, 24);
      close(row.glucose, run.glucoseMg / run.dayMl / 10); close(row.na, run.naMmol / run.dayMl); close(row.cl, run.clMmol / run.dayMl);
      assert.equal(row.k, 0); assert.equal(row.ca, 0); assert.equal(row.mg, 0); assert.equal(row.osm, '');
      const r = calculate(a.o); assert.equal(r.errors, undefined, JSON.stringify(r.errors));
      close(r.infusions[0].volume, 12);
      close(r.girCarriers, run.girMgKgMin, 1e-9);
      assert.equal(strip(r), strip(calculate({ ...PN, infusions: [{ ...row }] })));
    }
    assert.equal(O.ordIno({ item: item('dopa'), run: { blocked: 'вне схемы' }, rate: 9, kg: 1.2 }), null);
  });

  test('лист назначений: ручные строки «Инфузии» со стартом — непрерывные строки из вкладок получают старт 0 ч (идут все сутки)', () => {
    const it = item('dopa'), ord = O.ordIno({ item: it, run: I.inoRun(it, 1.2, 0.5), rate: 0.5, kg: 1.2 });
    const man = { name: 'Глюкоза', rate: '1', hours: '6', glucose: '10', start: '2', na: '0', k: '0', ca: '0', mg: '0', cl: '0', osm: '' };
    const a = O.ordApply({ ...PN, infusions: [man] }, [ord]); assert.equal(a.o.infusions[1].start, 0);
    assert.equal(calculate(a.o).errors, undefined);
    assert.equal(O.ordApply(PN, [ord]).o.infusions[0].start, undefined);
  });

  test('лист назначений: введение не в/в (внутрь, интратрахеально) показывается в листе, но в объём ПП не входит и печать не блокирует', () => {
    const ord = O.ordS3({ id: 'ibu', name: 'Ибупрофен', prep: { volumeMl: 0.6, doseMg: 12, clinicalReady: false }, opt: { intervalH: 24 }, route: 'oral', kg: 1.2 });
    const a = O.ordApply(PN, [ord]); assert.equal(a.list[0].state, 'info'); assert.equal(a.o.drugs, ''); assert.deepEqual(a.blockers, []);
    assert.match(O.ordPrintLine(a.list), /Ибупрофен 12 мг внутрь.*в объём ПП не входит/);
    const sf = O.ordS3({ id: 'curo', name: 'Куросурф', prep: { volumeMl: 3, doseMg: 240 }, opt: { intervalH: null }, route: 'ett', kg: 1.2 });
    assert.equal(O.ordApply(PN, [sf]).list[0].state, 'info');
    // флуконазол в/в: интервал 72 ч — число введений сегодня вводит врач
    const fl = O.ordS3({ id: 'fluc', name: 'Флуконазол', prep: { volumeMl: 7.2, doseMg: 14.4, rateMlH: 14.4 }, opt: { intervalH: 72 }, route: 'iv', kg: 1.2 });
    assert.equal(O.ordApply(PN, [fl]).list[0].state, 'pending');
  });

  test('лист назначений: электролиты — суточный объём из вкладки; 24-часовая инфузия соли на NaCl 0,9 % идёт строкой «Инфузии» с составом', () => {
    const K = (o = {}) => ({ kg: 1.2, gaW: 30, gaD: 0, pnaD: 3, scenario: 'correction', serumK: 2.8, ecgChanges: false, kLabHoursAgo: 0.5, hyperkalaemia: false, oliguriaAzotaemia: false, heartBlockOrVf: false, acuteDehydration: false, otherKContra: false, urineOutputOk: true, fluidContainsK: false, ...o });
    const base = { patient: K(), scheme: 'anmf', mmol: 3.6, finalVolumeMl: 120, infusionMin: 1440, product: { saltMgMl: 74.551, form: 'kcl', fromInstruction: true }, access: 'central', diluent: 'nacl', ecgMonitoring: true, prevMmolKg24h: 0, doctorConfirmed: true, dailyFluidLimitMl: 400, otherInfusionsMlDay: 100 };
    const pr = E.elyPrep('kcl', base); assert.equal(pr.blocked, undefined, pr.blocked);
    const o24 = O.ordEly({ id: 'kcl', name: 'Калия хлорид', prep: pr, diluent: 'nacl', kg: 1.2 });
    assert.equal(o24.kind, 'infusion'); const row = O.ordApply(PN, [o24]).o.infusions[0];
    close(row.rate, pr.rateMlH); close(row.hours, 24); close(row.k, pr.finalConcMmolMl); close(row.na, 0.154 * pr.diluentMl / pr.finalVolumeMl);
    close(row.cl, pr.finalConcMmolMl + 0.154 * pr.diluentMl / pr.finalVolumeMl); assert.equal(row.glucose, 0); assert.equal(row.ca, 0); assert.equal(row.mg, 0);
    // растворитель — глюкоза неизвестной концентрации: состав не выводится, объём уходит в «Препараты + растворители»
    const og = O.ordEly({ id: 'kcl', name: 'Калия хлорид', prep: pr, diluent: 'glucose', kg: 1.2 }); assert.equal(og.kind, 'bolus');
    const ag = O.ordApply(PN, [og]); close(ag.o.drugs, pr.dayVolumeMl); assert.equal(ag.list[0].state, 'ok');
    // кальция глюконат короткой инфузией 4 раза в сутки: суточный объём вкладки (с её числом введений)
    const CA = { kg: 1.2, gaW: 30, gaD: 0, pnaD: 3, scenario: 'correction', indication: 'hypocalcaemia', hrBpm: 140, centralLine: true, renalCardiacImpairment: false, bicarbSameLine: false, cardiacArrest: false, given24hMmolKg: 0 };
    const pc = E.elyPrep('cagl', { patient: CA, scheme: 'anmf', mmol: 0.18, finalVolumeMl: 1.8, infusionMin: 30, timesPerDay: 4, product: { saltMgMl: 100, form: 'monohydrate', fromInstruction: true }, dailyFluidLimitMl: 400, otherInfusionsMlDay: 100 });
    assert.equal(pc.blocked, undefined, pc.blocked);
    const oc = O.ordEly({ id: 'cagl', name: 'Кальция глюконат', prep: pc, kg: 1.2 }); assert.equal(oc.kind, 'bolus'); assert.equal(oc.times, 4);
    close(O.ordApply(PN, [oc]).o.drugs, pc.dayVolumeMl);
    // болюс NaCl 0,9 %: число болюсов за сутки вводит врач
    const nb = O.ordEly({ id: 'nacl', name: 'NaCl 0,9 %', prep: { volumeMl: 12, mlPerKg: 10, mmolNa: 1.848, rateMlH: undefined, dayVolumeMl: 12 }, kg: 1.2 });
    assert.equal(O.ordApply(PN, [nb]).list[0].state, 'pending'); close(O.ordApply(PN, [nb], { 'ely:nacl': '2' }).o.drugs, 24);
    // поддерживающий NaCl 0,9 % на сутки: строкой «Инфузии»
    const nm = O.ordEly({ id: 'nacl', name: 'NaCl 0,9 %', prep: { mmol: 3.7, volumeMl: 24, rateMlH: 1, stockMmolMl: 0.154, dayVolumeMl: 24 }, kg: 1.2 });
    const rn = O.ordApply(PN, [nm]).o.infusions[0]; close(rn.rate, 1); close(rn.hours, 24); close(rn.na, 0.154); close(rn.cl, 0.154); assert.equal(rn.glucose, 0);
    // глюкоза 10 % по СУГ: строкой «Инфузии» с глюкозой и осмолярностью вкладки
    const gl = O.ordEly({ id: 'glu10', name: 'Глюкоза 10 %', prep: { girMgKgMin: 4, concMgMl: 100, osmolarityMosmL: 555, rateMlH: 2.88, dayVolumeMl: 69.12 }, kg: 1.2 });
    const rg = O.ordApply(PN, [gl]).o.infusions[0]; close(rg.glucose, 10); close(rg.rate, 2.88); assert.equal(rg.osm, 555);
    assert.equal(calculate(O.ordApply(PN, [gl]).o).errors, undefined);
    assert.equal(O.ordEly({ id: 'kcl', name: 'K', prep: { blocked: 'x' }, kg: 1.2 }), null);
  });

  test('лист назначений: вкладка «Витамины и прочее» — Виталипид (суточная доза в жировую эмульсию) учитывается, капсулы и в/м — нет, инфузия фуросемида — суточный объём', () => {
    const v = O.ordS5({ id: 'vitalip', name: 'Виталипид', prep: { volumeMl: 4.8 }, opt: { unit: 'мл', lo: 4.8, hi: 4.8 }, dose: 4.8, kg: 1.2 });
    const a = O.ordApply(PN, [v], {}, { confirm: { 's5:vitalip': v.sig } }); assert.equal(a.list[0].state, 'ok'); close(a.o.drugs, 4.8); assert.match(O.ordPrintLine(a.list), /в жировую эмульсию/);
    assert.equal(O.ordApply(PN, [O.ordS5({ id: 'vite', name: 'Витамин E', prep: { capsules: 1 }, opt: { unit: 'ЕД', route: 'oral' }, dose: 25, kg: 1.2 })]).list[0].state, 'info');
    assert.equal(O.ordApply(PN, [O.ordS5({ id: 'vitk', name: 'Витамин K', prep: { volumeMl: 0.1 }, opt: { unit: 'мг', route: 'im' }, dose: 1, kg: 1.2 })]).list[0].state, 'info');
    const fu = O.ordS5({ id: 'furo', name: 'Фуросемид', prep: { rateMlH: 0.2 }, opt: { unit: 'мг/ч', route: 'iv', mode: 'infusion' }, dose: 0.12, kg: 1.2 });
    const af = O.ordApply(PN, [fu]); close(af.o.drugs, 4.8); assert.deepEqual(af.o.infusions, []);
    const am = O.ordS5({ id: 'amphol', name: 'Амфолип', prep: { volumeMl: 1.8 }, opt: { unit: 'мг', route: 'iv', intervalH: 24 }, dose: 9, kg: 1.2 });
    close(O.ordApply(PN, [am]).o.drugs, 1.8);
    // путь введения в схеме не указан — объём не учитывается, решает врач
    const un = O.ordS5({ id: 'zzz', name: 'Z', prep: { volumeMl: 1 }, opt: { unit: 'мг' }, dose: 1, kg: 1.2 });
    assert.equal(O.ordApply(PN, [un]).list[0].state, 'pending');
  });

  test('лист назначений: мусор в ручном поле «Препараты + растворители» не маскируется суммой — ядро выдаёт ошибку', () => {
    const g = genta(), ord = O.ordAbx({ id: 'genta', name: 'Гентамицин', prep: g.prep, opt: g.opt, doseMg: g.dose, kg: 1.2 });
    const a = O.ordApply({ ...PN, drugs: '2а' }, [ord]); assert.equal(a.o.drugs, '2а');
    assert.ok(calculate(a.o).errors.some((e) => /Препараты/.test(e)));
  });

  test('лист назначений: строка для печати — что назначено, путь, кратность, объём; заблокированные в строку не попадают', () => {
    const g = genta(), ord = O.ordAbx({ id: 'genta', name: 'Гентамицин', prep: g.prep, opt: g.opt, doseMg: g.dose, kg: 1.2 });
    const it = item('dopa'), run = I.inoRun(it, 1.2, 0.5), io = O.ordIno({ item: it, run, rate: 0.5, kg: 1.2 });
    const t = O.ordPrintLine(O.ordApply(PN, [ord, io]).list);
    assert.match(t, /^Назначено во вкладках препаратов: /); assert.match(t, /Гентамицин [\d,]+ мг в\/в ×1\/сут — [\d,]+ мл\/сут/); assert.match(t, /Допамин|допамин/i); assert.match(t, /0,5 мл\/ч/);
    assert.equal(O.ordPrintLine([]), '');
    const ld = O.ordAbx({ id: 'vanco', name: 'Ванкомицин', prep: { volumeMl: 1.8 }, opt: { doseMg: { lo: 9, hi: 9 }, intervalH: 12, loadingMg: 18 }, doseMg: 18, kg: 1.2 });
    const pend = O.ordApply(PN, [ld]).list; assert.equal(pend[0].state, 'pending'); assert.equal(O.ordPrintLine(pend), '');
  });

  test('лист назначений: в бланк — таблицы «Парентеральные введения» и «Текущие назначения»; инотропы и растворы остаются в блоке инфузий ПП', () => {
    const g = genta(), ord = O.ordAbx({ id: 'genta', name: 'Гентамицин', prep: g.prep, opt: g.opt, doseMg: g.dose, kg: 1.2 });
    const it = item('dopa'), run = I.inoRun(it, 1.2, 0.5), io = O.ordIno({ item: it, run, rate: 0.5, kg: 1.2 });
    const rows = O.ordPrintRows(O.ordApply(PN, [ord, io]).list);
    assert.equal(rows.length, 1); assert.equal(rows[0].name, 'Гентамицин'); assert.equal(rows[0].par, true); assert.equal(rows[0].route, 'в/в');
    assert.match(rows[0].dose, /^[\d,]+ мг$/); assert.deepEqual([rows[0].t1, rows[0].t2], ['', '1 р/сут']); assert.match(rows[0].dil, /^[\d,]+ мл на введение$/);
    const nz = O.ordPrintRows([{ key: 'naz:f', name: 'Флуконазол', dose: '4,59 мг 2 раза в неделю', route: 'iv', kind: 'bolus', times: 1, perDoseMl: 2.3, state: 'ok' },
      { key: 's3:i', name: 'Ибупрофен', dose: '12 мг', route: 'oral', kind: 'bolus', times: 1, perDoseMl: 0.6, state: 'info' },
      { key: 'x', name: 'Ждёт', dose: '1 мг', route: 'iv', kind: 'bolus', state: 'pending' }]);
    assert.deepEqual(nz.map((x) => [x.name, x.t1, x.t2, x.dose, x.par]), [['Флуконазол', '', '2 р/нед', '4,59 мг', true], ['Ибупрофен', '', '', '12 мг', false]]);
    const ui = fs.readFileSync(path.join(__dirname, 'ui.html'), 'utf8');
    assert.match(ui, /ordFillSheet\(\);monRender\(\)/); assert.match(ui, /ORD_SHEET=\{par:\[19,29\],cur:\[31,35\]\}/);
    assert.doesNotMatch(ui, /const t=ordPrintLine\(ordLast\.list\);return t\?/, 'под бланком снова вся строка назначений');
  });

  test('вкладка «Проверка и печать»: кнопка печати не бывает мёртвой; при блоках печать только после отметки врача; правки не трогают расчёт; другой ребёнок — лист заново', () => {
    const ui = fs.readFileSync(path.join(__dirname, 'ui.html'), 'utf8'), vm = require('node:vm');
    assert.doesNotMatch(ui, /\$\('print'\)\.disabled/, 'кнопка «Печать» снова блокируется намертво');
    assert.match(ui, /\$\('print'\)\.onclick=\(\)=>\{prnEnd\(\);if\(!printOk\)\{show\('prn'\);return\}/);
    assert.match(ui, /prn:\['view-prn','tab-prn'\]/); assert.match(ui, /<button id="tab-prn">/); assert.match(ui, /body\.prn-mode main>\*:not\(#view-prn\)\{display:none!important\}/);
    const code = ui.slice(ui.indexOf("const PRINT_T_BLK="), ui.indexOf('// Печать на весь А4'));
    const E = {}, mk = (id) => E[id] || (E[id] = { id, value: '', checked: false, hidden: false, disabled: false, textContent: '', _h: '', cells: [], msgs: [], on: {},
      get innerHTML() { return this._h; }, set innerHTML(v) { this._h = v; this.cells = v ? [{ contentEditable: '', removeAttribute() {}, classList: { s: new Set(), add(c) { this.s.add(c); }, contains(c) { return this.s.has(c); } }, closest() { return this; } }] : []; },
      querySelectorAll(q) { return q.includes('.msg') ? this.msgs : q.includes('[hidden]') ? [] : this.cells; }, addEventListener(t, f) { this.on[t] = f; } });
    const body = { classList: { s: new Set(), add(...c) { c.forEach((x) => this.s.add(x)); }, remove(...c) { c.forEach((x) => this.s.delete(x)); }, contains(c) { return this.s.has(c); }, toggle(c, v) { v ? this.s.add(c) : this.s.delete(c); } } };
    let printed = 0; const ctx = { $: mk, esc: String, last: null, read: () => ({ name: 'А', card: '1' }), fit() {}, PRINT_GRID_HTML: '<table class="xp"></table>', document: { body }, window: { print() { printed++; } }, addEventListener() {} };
    vm.createContext(ctx); vm.runInContext(code.replace(/^const |^let /gm, 'var ') + ';this.prnOpen=prnOpen;this.ed=()=>prnEd;', ctx);
    // 1) расчёт есть, блоков нет — печать сразу
    ctx.last = { o: { name: 'А', card: '1' }, r: { ok: 1 } }; mk('sheet').innerHTML = '<td>Гентамицин</td>'; mk('sheet').textContent = 'Гентамицин'; mk('monsheet').textContent = 'мон';
    ctx.prnOpen(); assert.equal(mk('prn-go').disabled, false); assert.equal(mk('prn-okl').hidden, true); assert.match(mk('prn-sheet').innerHTML, /Гентамицин/);
    assert.equal(mk('prn-sheet').cells[0].contentEditable, 'true', 'клетки листа не редактируются');
    // 2) блок в расчёте — печать ждёт отметки врача
    mk('msgs').msgs = [{ textContent: 'Блок: периферический доступ, осмолярность выше порога' }];
    ctx.prnOpen(); assert.equal(mk('prn-go').disabled, true); assert.equal(mk('prn-okl').hidden, false); assert.match(mk('prn-msgs').innerHTML, /периферический доступ/);
    mk('prn-go').onclick(); assert.equal(printed, 0, 'напечатано без отметки врача');
    mk('prn-ok').checked = true; mk('prn-ok').onchange(); assert.equal(mk('prn-go').disabled, false); assert.equal(mk('prn-note').hidden, false);
    body.classList.add('noprint-all'); mk('prn-go').onclick(); assert.equal(printed, 1); assert.ok(body.classList.contains('prn-mode') && !body.classList.contains('noprint-all'));
    ctx.prnEnd(); assert.ok(!body.classList.contains('prn-mode') && body.classList.contains('noprint-all'), 'после печати запрет обычной печати не вернулся');
    // 3) правка врача остаётся, пока тот же ребёнок; расчёт не трогается; изменение расчёта — предупреждение
    mk('prn-sheet').on.input({ target: mk('prn-sheet').cells[0] }); assert.equal(ctx.ed(), 1); assert.equal(mk('sheet').textContent, 'Гентамицин');
    mk('sheet').textContent = 'Амикацин'; ctx.prnOpen(); assert.equal(ctx.ed(), 1, 'правки врача стёрты без спроса'); assert.match(mk('prn-msgs').innerHTML, /Расчёт изменился/);
    // 4) другой ребёнок — лист берётся заново, правки прежнего не печатаются
    ctx.last = { o: { name: 'Б', card: '2' }, r: { ok: 1 } }; mk('sheet').innerHTML = '<td>Амикацин</td>'; ctx.prnOpen(); assert.equal(ctx.ed(), 0); assert.match(mk('prn-sheet').innerHTML, /Амикацин/); assert.equal(mk('prn-ok').checked, false);
    // 5) расчёта нет — пустой бланк для ручного заполнения, печать после отметки
    ctx.last = { o: { name: 'Б', card: '2' }, r: { missing: true } }; mk('sheet').innerHTML = ''; mk('sheet').textContent = ''; ctx.prnLoad();
    assert.match(mk('prn-sheet').innerHTML, /class="xp"/); assert.match(mk('prn-msgs').innerHTML, /Лист пустой/); assert.equal(mk('prn-go').disabled, true);
  });

  test('лист назначений: подключён в интерфейсе и сборке; инотропы передаются только через него; ядро ПП не трогает данные модулей', () => {
    const ui = fs.readFileSync(path.join(__dirname, 'ui.html'), 'utf8'), b = fs.readFileSync(path.join(__dirname, 'build.js'), 'utf8');
    assert.match(b, /'orders\.js'/);
    assert.match(ui, /ordApply\(/); assert.match(ui, /ordPrintLine\(/); assert.match(ui, /ORD\.clear\(\)/, '«Новый пациент» не очищает лист назначений');
    assert.match(ui, /okp=printAllowed\(r,pc\)&&!ordLast\.blockers\.length/, 'печать не блокируется при неучтённых назначениях');
    for (const f of ['abxPrepRun', 's3PrepRun', 'elyuPrepRun', 's5PrepRun', 'inoRender']) assert.match(ui, new RegExp('function ' + f + '\\(\\)[\\s\\S]*?ordSet\\('), f + ' не передаёт результат в лист');
    assert.equal(I.INO_FEED_TO_PN, true);
    for (const f of ['core.js', 'rules.js', 'print-fill.js', 'gir-timeline.js']) assert.ok(!/ord[A-Z]|inoRun|inoSummary/.test(fs.readFileSync(path.join(__dirname, f), 'utf8')), f);
  });

  // ── правки по заключению ChatGPT к коммиту 5b816ff (пп. 1–7); формулы, дозы и схемы не затронуты
  const opt = (o = {}) => ({ label: 'x', doseMg: { lo: 9, hi: 9 }, intervalH: 12, ...o });
  const abx = (id, name, o = {}) => O.ordAbx({ id, name, prep: { volumeMl: 1.8 }, opt: opt(o.opt), doseMg: o.doseMg === undefined ? 9 : o.doseMg, kg: o.kg || 1.2, ctx: o.ctx });

  test('лист назначений (п.1): устаревшее назначение — изменились данные пациента во вкладке после расчёта — не учитывается и блокирует печать', () => {
    const ord = abx('vanco', 'Ванкомицин', { ctx: 'A' }); assert.equal(ord.ctx, 'A');
    assert.equal(O.ordApply(PN, [ord], {}, { ctx: { abx: 'A' } }).list[0].state, 'ok');
    const a = O.ordApply(PN, [ord], {}, { ctx: { abx: 'B' } });
    assert.equal(a.list[0].state, 'stale'); assert.equal(a.o.drugs, ''); assert.equal(a.bolusMl, 0); assert.equal(a.blockers.length, 1); assert.match(a.blockers[0], /Ванкомицин.*устарел/);
    assert.equal(O.ordApply(PN, [ord], {}, {}).list[0].state, 'ok', 'без сведений о текущем вводе вкладки состояние не проверяется');
    assert.equal(O.ordPrintLine(a.list), '');
  });

  test('лист назначений (п.2): число введений, введённое врачом, не превышает интервал схемы, нагрузочную дозу и суточный максимум', () => {
    const ld = abx('vanco', 'Ванкомицин', { opt: { loadingMg: 18 }, doseMg: 18 }); assert.equal(ld.maxTimes, 1);
    let a = O.ordApply(PN, [ld], { 'abx:vanco': '2' }); assert.equal(a.list[0].state, 'limit'); assert.equal(a.o.drugs, ''); assert.equal(a.blockers.length, 1); assert.match(a.blockers[0], /Ванкомицин.*больше допустимого/);
    assert.equal(O.ordApply(PN, [ld], { 'abx:vanco': '1' }).list[0].state, 'ok');
    const l36 = abx('x', 'Препарат', { opt: { intervalH: 36 } }); assert.equal(l36.maxTimes, 1);
    assert.equal(O.ordApply(PN, [l36], { 'abx:x': '2' }).list[0].state, 'limit'); assert.equal(O.ordApply(PN, [l36], { 'abx:x': '1' }).list[0].state, 'ok');
    const tlm = abx('amik', 'Амикацин', { opt: { intervalNote: 'по ТЛМ' } }); assert.equal(tlm.maxTimes, 2);
    assert.equal(O.ordApply(PN, [tlm], { 'abx:amik': '3' }).list[0].state, 'limit'); assert.equal(O.ordApply(PN, [tlm], { 'abx:amik': '2' }).list[0].state, 'ok');
    // суточный максимум: 30 мг/кг каждые 6 ч = 4 введения, максимум 90 мг/кг/сут = 3 введения → даже автоматическая кратность блокируется
    const mx = abx('amox', 'Амоксициллин', { opt: { doseMg: { lo: 36, hi: 36 }, intervalH: 6, maxDailyMgKg: 90 }, doseMg: 36 }); assert.equal(mx.times, 4); assert.equal(mx.maxTimes, 3);
    a = O.ordApply(PN, [mx]); assert.equal(a.list[0].state, 'limit'); assert.equal(a.o.drugs, ''); assert.match(a.blockers[0], /Амоксициллин.*максимум/);
    // разовая доза (интервала нет): не более одного введения
    const one = O.ordS3({ id: 'fluc', name: 'Флуконазол', prep: { volumeMl: 7.2, doseMg: 14.4 }, opt: { intervalH: null }, route: 'iv', kg: 1.2 }); assert.equal(one.maxTimes, 1);
    assert.equal(O.ordApply(PN, [one], { 's3:fluc': '2' }).list[0].state, 'limit');
    // схема не задаёт предела (болюс NaCl 0,9 %): прежнее правило — целое от 1 до 24
    const nb = O.ordEly({ id: 'nacl', name: 'NaCl 0,9 %', prep: { volumeMl: 12, mlPerKg: 10, mmolNa: 1.848, dayVolumeMl: 12 }, kg: 1.2 }); assert.equal(nb.maxTimes, undefined);
    assert.equal(O.ordApply(PN, [nb], { 'ely:nacl': '3' }).list[0].state, 'ok');
  });

  test('лист назначений (п.3): масса и принадлежность пациенту проверяются у всех назначений, включая не в/в', () => {
    const oral = (kg) => O.ordS3({ id: 'ibu', name: 'Ибупрофен', prep: { volumeMl: 0.6, doseMg: 12 }, opt: { intervalH: 24 }, route: 'oral', kg });
    assert.equal(O.ordApply(PN, [oral(1.2)]).list[0].state, 'info');
    const a = O.ordApply(PN, [oral(1.25)]); assert.equal(a.list[0].state, 'weight'); assert.equal(a.blockers.length, 1); assert.match(a.blockers[0], /Ибупрофен.*1250.*1200/);
    assert.equal(O.ordPrintLine(a.list), '');
    const im = O.ordS5({ id: 'vitk', name: 'Витамин K', prep: { volumeMl: 0.1 }, opt: { unit: 'мг', route: 'im' }, dose: 1, kg: 1.3 }); assert.equal(O.ordApply(PN, [im]).list[0].state, 'weight');
    const p1 = { ...oral(1.2), pt: 'карта 1' };
    assert.equal(O.ordApply(PN, [p1], {}, { pt: 'карта 1' }).list[0].state, 'info');
    const b = O.ordApply(PN, [p1], {}, { pt: 'карта 2' }); assert.equal(b.list[0].state, 'patient'); assert.equal(b.blockers.length, 1); assert.match(b.blockers[0], /Ибупрофен.*другого пациента|Ибупрофен.*пациент/);
    const iv = { ...abx('vanco', 'Ванкомицин'), pt: 'карта 1' }; const c = O.ordApply(PN, [iv], {}, { pt: 'карта 2' }); assert.equal(c.list[0].state, 'patient'); assert.equal(c.o.drugs, '');
    assert.equal(O.ordApply(PN, [oral(1.2)], {}, { pt: 'карта 2' }).list[0].state, 'info', 'без привязки пациент не проверяется');
  });

  test('лист назначений (п.4): частично заблокированное приготовление (скорость или разведение) не считается готовым назначением', () => {
    const imm = (k, route = 'iv') => O.ordS5({ id: 'immu', name: 'Иммунорел', prep: { volumeMl: 3, [k]: 'скорость инфузии не рассчитывается' }, opt: { unit: 'г', route, intervalH: [12, 12] }, dose: 0.6, kg: 1.2 });
    for (const k of ['rateBlocked', 'dilutionBlocked']) {
      const o = imm(k), a = O.ordApply(PN, [o]); assert.ok(o.partial, k);
      assert.equal(a.list[0].state, 'partial', k); assert.equal(a.o.drugs, ''); assert.equal(a.blockers.length, 1); assert.match(a.blockers[0], /Иммунорел.*не рассчитывается/); assert.equal(O.ordPrintLine(a.list), '');
    }
    assert.equal(O.ordApply(PN, [imm('rateBlocked', 'oral')]).list[0].state, 'partial');
    const full = O.ordS5({ id: 'immu', name: 'Иммунорел', prep: { volumeMl: 3 }, opt: { unit: 'г', route: 'iv', intervalH: [12, 12] }, dose: 0.6, kg: 1.2 }); assert.equal(full.partial, undefined);
    assert.equal(O.ordApply(PN, [full]).list[0].state, 'ok');
  });

  test('лист назначений (п.5): гентамицин и амикацин одновременно — оба не учитываются, печать блокируется', () => {
    const g = abx('genta', 'Гентамицин', { opt: { intervalH: 24 } }), m = abx('amik', 'Амикацин', { opt: { intervalH: 24 } });
    const a = O.ordApply(PN, [g, m]); assert.deepEqual(a.list.map((x) => x.state), ['conflict', 'conflict']); assert.equal(a.o.drugs, ''); assert.equal(a.bolusMl, 0);
    assert.ok(a.blockers.length >= 1); assert.match(a.blockers.join(' '), /гентамицин и амикацин/i); assert.equal(O.ordPrintLine(a.list), '');
    assert.equal(O.ordApply(PN, [g]).list[0].state, 'ok'); assert.equal(O.ordApply(PN, [m]).list[0].state, 'ok');
    const v = abx('vanco', 'Ванкомицин'); assert.deepEqual(O.ordApply(PN, [g, v]).list.map((x) => x.state), ['ok', 'ok'], 'ванкомицин с аминогликозидом — прежнее правило вкладки, лист не меняет');
  });

  test('лист назначений (п.6): объём и растворы, внесённые вручную и из вкладок, не считаются дважды без подтверждения врача, включая Виталипид', () => {
    const g = abx('genta', 'Гентамицин', { opt: { intervalH: 24 } });
    let a = O.ordApply({ ...PN, drugs: '2' }, [g]);
    assert.equal(a.list[0].state, 'dup'); assert.equal(a.o.drugs, '2'); assert.equal(a.bolusMl, 0); assert.ok(a.dup && a.dup.manual && a.dup.manual.token); assert.equal(a.blockers.length, 1); assert.match(a.blockers[0], /вручную/);
    const tok = a.dup.manual.token;
    a = O.ordApply({ ...PN, drugs: '2' }, [g], {}, { confirm: { manual: tok } }); assert.equal(a.list[0].state, 'ok'); close(a.o.drugs, 3.8);
    assert.equal(O.ordApply({ ...PN, drugs: '2,5' }, [g], {}, { confirm: { manual: tok } }).list[0].state, 'dup', 'подтверждение относится к конкретному ручному объёму');
    for (const d of ['', '0', ' ']) assert.equal(O.ordApply({ ...PN, drugs: d }, [g]).list[0].state, 'ok', JSON.stringify(d));
    // строки «Инфузии»
    const it = item('dopa'), io = O.ordIno({ item: it, run: I.inoRun(it, 1.2, 0.5), rate: 0.5, kg: 1.2 });
    const row = (name) => ({ name, rate: '1', hours: '24', glucose: '5', na: '0', k: '0', ca: '0', mg: '0', cl: '0', osm: '' });
    a = O.ordApply({ ...PN, infusions: [row('допамин')] }, [io]); assert.equal(a.list[0].state, 'dup'); assert.equal(a.o.infusions.length, 1); assert.match(a.blockers[0], /Допамин|допамин/);
    assert.equal(O.ordApply({ ...PN, infusions: [row('Глюкоза 10 %')] }, [io]).list[0].state, 'ok');
    assert.equal(O.ordApply({ ...PN, infusions: [row(undefined)] }, [io]).list[0].state, 'ok');
    // Виталипид: добавляется в липидную эмульсию — до подтверждения, что его объём не входит в шаг Смофлипида и не внесён вручную, не учитывается
    const v = O.ordS5({ id: 'vitalip', name: 'Виталипид', prep: { volumeMl: 4.8 }, opt: { unit: 'мл' }, dose: 4.8, kg: 1.2 }); assert.ok(v.needsConfirm);
    a = O.ordApply(PN, [v]); assert.equal(a.list[0].state, 'dup'); assert.equal(a.o.drugs, ''); assert.match(a.blockers[0], /Виталипид.*Смофлипид/);
    a = O.ordApply(PN, [v], {}, { confirm: { 's5:vitalip': v.sig } }); assert.equal(a.list[0].state, 'ok'); close(a.o.drugs, 4.8);
    assert.equal(O.ordApply(PN, [v], {}, { confirm: { 's5:vitalip': 'другой расчёт' } }).list[0].state, 'dup');
    // один и тот же препарат из двух вкладок
    const d1 = abx('x', 'Флуконазол'), d2 = O.ordS3({ id: 'fluc', name: 'Флуконазол', prep: { volumeMl: 1, doseMg: 14 }, opt: { intervalH: 24 }, route: 'iv', kg: 1.2 });
    assert.deepEqual(O.ordApply(PN, [d1, d2]).list.map((x) => x.state), ['dup', 'dup']);
  });

  test('лист назначений (п.1, п.7): вкладки снимают назначение при очистке дозы, схемы и блокировке; устаревших надписей «в расчёт ПП ничего не передаётся» нет', () => {
    const ui = fs.readFileSync(path.join(__dirname, 'ui.html'), 'utf8'), body = (name) => { const i = ui.indexOf('function ' + name + '('); return ui.slice(i, ui.indexOf('\nfunction ', i + 10) > 0 ? Math.min(ui.indexOf('\nfunction ', i + 10), i + 9000) : i + 9000); };
    const nulls = (s) => (s.match(/ordSet\('[a-z0-9]+:'\+id,null\)/g) || []).length;
    assert.ok(nulls(body('abxPrepRun')) >= 3, 'антибиотики: схема, доза, блокировка'); assert.ok(nulls(body('s3PrepRun')) >= 3, 'лёгкие и др.'); assert.ok(nulls(body('elyuPrepRun')) >= 2, 'электролиты: схема, блокировка'); assert.ok(nulls(body('s5PrepRun')) >= 3, 'витамины и др.');
    assert.match(ui, /ordLast=ordApply\(o,\[\.\.\.ORD\.values\(\)\],ORD_T,/, 'в расчёт листа не передаются пациент, данные вкладок и подтверждения');
    const stale = /ничего не передаётся|в расчёт ПП ядра не передаётся|в расчёт ПП не передаётся|в автоматический расчёт ПП не передаются|Вклад в расчёт ПП не передаётся/;
    for (const f of ['ui.html', 'stage3.js', 'stage5.js', 'electrolytes.js', 'antibiotics.js', 'inotropes.js']) assert.ok(!stale.test(fs.readFileSync(path.join(__dirname, f), 'utf8')), f + ': устаревшая надпись о том, что в расчёт ПП ничего не передаётся');
    assert.match(ui, /id="view-abx"[^\n]*лист назначений/i); assert.match(ui, /id="view-ino"[^\n]*лист назначений/i);
  });

  test('разведение для медсестёр: рецепт из данных вкладки, в «Часах» время введений, шприц инотропа под его строкой инфузий', () => {
    const N = require('./naznach'), v = { weight: 1932, ga: 30, gad: 3, dol: 2 };
    const nz = (id) => O.ordPrintRows([{ ...O.ordNaz({ id, name: id, calc: N.nazCalc(id, v), schema: 'base', ctx: '' }), state: 'ok' }])[0];
    const am = nz('ampi'); assert.deepEqual([am.t1, am.t2], ['', 'ч/з 12 ч']); assert.equal(am.dil, 'флакон 1 г + 10 мл → 100 мг/мл; набрать 0,97 мл');
    const ge = nz('genta'); assert.deepEqual([ge.t1, ge.t2], ['', 'ч/з 36 ч']); assert.equal(ge.dil, 'р-р 40 мг/мл; набрать 0,22 мл');
    assert.doesNotMatch(JSON.stringify([am, ge]), /каждые/);
    // антибиотики: готовый раствор с разведением — из рецепта вкладки; без данных — как раньше
    const g = genta();
    const a1 = O.ordAbx({ id: 'genta', name: 'Гентамицин', prep: g.prep, opt: g.opt, doseMg: g.dose, kg: 1.2, stockMgMl: A.ABX.genta.stock.mgMl, recipe: A.ABX.genta.prep.recipe });
    assert.match(a1.prep, /^р-р 40 мг\/мл: 1 мл \+ 19 мл NaCl 0,9 % → 2 мг\/мл; ввести [\d,]+ мл/);
    assert.equal(O.ordAbxPrep({ volumeMl: 0.97, finalConcMgMl: 5, finalMl: 20, rateMlH: 1.94, reconstitute: { vialMg: 1000, addMl: 20, diluent: 'вода для инъекций', concMgMl: 50 }, dilute: { drawMl: 2, addMl: 18, diluent: 'NaCl 0,9 %' } }),
      'флакон 1000 мг + 20 мл вода для инъекций → 50 мг/мл; 2 мл + 18 мл NaCl 0,9 % → 5 мг/мл; ввести 0,97 мл за 30 мин');
    assert.equal(O.ordAbxPrep({ volumeMl: 2, finalConcMgMl: 5, finalMl: 20 }), undefined, 'рецепт придуман без данных вкладки');
    // инотроп: шприц как во вкладке; печатается в пустой строке под слотом инфузии
    const it = item('dobu'), kg = 1.2, run = I.inoRun(it, kg, 0.5), io = O.ordIno({ item: it, run, rate: 0.5, kg, prep: I.inoPrep(it, kg) });
    const p = I.inoPrep(it, kg);
    assert.equal(io.prep, `${O.ordF(p.drugMl,3)} мл + NaCl 0,9% ${O.ordF(p.solventMl,3)} мл · ${O.ordF(run.doseUgKgMin)} мкг/кг/мин`);
    const ap = O.ordApply(PN, [io]), r = calculate(ap.o);
    assert.deepEqual(O.ordInfCells(r.infusions, ap.list), { AI33: io.name+'\n'+io.prep, AN33:'', AQ33:'', AW33:'' });
    assert.equal(O.ordInfCells([{ name: 'Глюкоза 10%' }], ap.list), null);
    const { printCells } = require('./print-fill'); assert.equal(printCells(ap.o, r).cells.AI33, 'Добутамин 1,25%'); assert.equal(printCells(ap.o, r).cells.AI34, undefined, 'строка под слотом в бланке занята');
    // разметка: «Путь/Время» уже, «Разведение» шире; ячейки назначений в новых столбцах
    const ui = fs.readFileSync(path.join(__dirname, 'ui.html'), 'utf8');
    assert.match(ui, /const ORD_COL=\{t1:'A',t2:'C',route:'E',name:'H',dose:'P',dil:'T'\}/); assert.match(ui, /ordLayout\(t\);infLayout\(t\);const g=gridMap\(t\)/);
    assert.match(ui, /ordInfCells\(r\.infusions,ordLast&&ordLast\.list\)/); assert.match(ui, /ordIno\(\{item:x,run:q,rate:r,kg,prep:inoPrep\(x,kg\)\}\)/);
    assert.match(ui, /recipe:ABX\[id\]\.prep&&ABX\[id\]\.prep\.recipe/);
  });


  test('Часы только по вводу врача, интервал сохраняется', () => {
    const b = (name, dose, o = {}) => ({ key: name, name, dose, route: 'iv', kind: 'bolus', times: 1, perDoseMl: 1, state: 'ok', ...o });
    const rows = O.ordPrintRows([b('А', '1 мг каждые 12 ч', { times: 2 }), b('Б', '1 мг каждые 24 ч'), b('В', '1 мг каждые 8 ч', { times: 3 }), b('Г', '1 мг каждые 48 ч'),
      b('Д', '1 мг', { kind: 'cont', rateMlH: 0.5 }), b('Е', '1 мг', { times: 2 }), b('Ж', '1 мг', { times: 5 }), b('З', '1 мг', { times: undefined }),
      b('И', '1 мг', { route: 'oral', times: 4 }), b('К', '1 мг каждые 12 ч', { route: 'oral', times: 2 })]);
    assert.ok(rows.every(x=>x.t1===''));
    assert.deepEqual(rows.map(x=>x.t2),['ч/з 12 ч','1 р/сут','ч/з 8 ч','ч/з 48 ч','24 ч','2 р/сут','5 р/сут','','4 р/сут','ч/з 12 ч']);
    for(const clock of ['00:00','23:55','09:15','25:00','bad']) {
      const [one] = O.ordPrintRows([b('A','1 мг каждые 12 ч',{clock})]);
      assert.equal(one.t1,['25:00','bad'].includes(clock)?'':clock);
      assert.equal(one.t2,'ч/з 12 ч');
    }
    const ui = fs.readFileSync(path.join(__dirname, 'ui.html'), 'utf8');
    assert.match(ui, /\[\[ORD_COL\.t1,x\.t1\],\[ORD_COL\.t2,x\.t2\],/);
    assert.match(ui, /for\(let r=31;r<=35;r\+\+\)for\(const \[a,b\] of \[\['A','B'\],\['C','D'\]\]\)/);
  });

  test('разведение инотропа короче (решение врача 13.12.2026): без слов «шприц» и «препарата», на печати укладывается до столбца скорости', () => {
    const it = item('dobu'), kg = 1.2, p = I.inoPrep(it, kg), io = O.ordIno({ item: it, run: I.inoRun(it, kg, 0.5), rate: 0.5, kg, prep: p });
    assert.match(io.prep, /^[\d,]+ мл \+ NaCl 0,9% [\d,]+ мл · [\d,]+ мкг\/кг\/мин$/); assert.doesNotMatch(io.prep, /шприц|препарата/);
    const ui = fs.readFileSync(path.join(__dirname, 'ui.html'), 'utf8');
    assert.match(ui, /@media print\{\.sheet \.xp \[data-c="AI34"\],\.sheet \.xp \[data-c="AI36"\]\{font-size:12\.5px!important\}\}/);
  });
  test('печать на весь А4: масштаб листа задан в стилях печати, а не считается скриптом в момент печати', () => {
    const ui = fs.readFileSync(path.join(__dirname, 'ui.html'), 'utf8');
    assert.match(ui, /@page\{size:A4 landscape;margin:6mm\}/);
    assert.match(ui, /\.pz\{zoom:\.8!important\}#view-mon \.pz,#prn-monsheet \.pz\{zoom:\.925!important\}/);
    assert.doesNotMatch(ui, /addEventListener\('beforeprint'/, 'масштаб снова пересчитывается при печати');
    const { PRINT_GRID_HTML } = { PRINT_GRID_HTML: fs.readFileSync(path.join(__dirname, 'print-grid.js'), 'utf8') };
    const MON = fs.readFileSync(path.join(__dirname, 'monitor-grid.js'), 'utf8');
    const w = (t) => Number(t.match(/<table class=\\"x[pm]\\" style=\\"width:(\d+)px/)[1]);
    const page = 297 - 12, px = page / 25.4 * 96; // ширина листа без полей, px
    assert.ok(w(PRINT_GRID_HTML) * 0.8 <= px && w(PRINT_GRID_HTML) * 0.8 > px - 20, 'лист назначений не по ширине А4');
    assert.ok(w(MON) * 0.925 <= px && w(MON) * 0.925 > px - 20, 'лист мониторинга не по ширине А4');
  });

  test('кормление по часам: в бланк печатаются введённые объёмы, а не сумма поровну', () => {
    const { printCells } = require('./print-fill');
    const slots = [13, 14, 15, 16, 17, 18, 19, 20], o = { ...PN, weight: '1400', weightG: '1400', birthWeightG: 1600, total: 150, enteralMl: 132, milk: 'Гр.молоко', access: 'central' };
    const r = calculate(o), pc = printCells(o, r);
    assert.equal(pc.cells.AI18, '16,5');                                   // ядро и бланк делят поровну — это и было замечание
    const fc = O.ordFeedCells(slots, r.entMl);
    assert.deepEqual(fc, { AI18: '13', AI19: '14', AI20: '15', AI21: '16', AO18: '17', AO19: '18', AO20: '19', AO21: '20' });
    assert.equal(pc.cells.AG18, '9:00'); assert.equal(pc.cells.AM18, '21:00');   // часы бланка совпадают с сеткой ввода 09:00…06:00
    assert.deepEqual(O.ordFeedCells([12.25, 0, 10, 10, 10, 10, 10, 10], 72.25).AI18, '12,25');
    assert.equal(O.ordFeedCells(slots, 120), null);                          // сетка не совпадает с энтеральным объёмом — печать как раньше
    assert.equal(O.ordFeedCells(null, 132), null); assert.equal(O.ordFeedCells([0, 0, 0, 0, 0, 0, 0, 0], 0), null);
    assert.equal(O.ordFeedCells([1, 2, 3], 6), null); assert.equal(O.ordFeedCells([NaN, 0, 0, 0, 0, 0, 0, 0], 0), null);
    const ui = fs.readFileSync(path.join(__dirname, 'ui.html'), 'utf8');
    assert.ok(/ordFeedCells\(window\.fhSlots\(\),r\.entMl\)/.test(ui) && /window\.fhSlots=/.test(ui), 'сетка кормлений не передаётся в бланк');
  });
}

if (require.main === module) {
  let ok = 0, bad = 0;
  run((name, fn) => { try { fn(); ok++; console.log('ok   ', name); } catch (e) { bad++; console.log('FAIL ', name, '\n     ', e.message); } });
  console.log(`\n${ok} passed, ${bad} failed`); process.exitCode = bad ? 1 : 0;
}
module.exports = { run };
