'use strict';
// Вкладка «Назначения» (naznach.js) и её передача в лист назначений (ordNaz). Дозы — по таблицам КП МЗ РК «Бактериальный сепсис новорождённого», 2023.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const N = require('./naznach');
const O = require('./orders');

function run(test) {
  const pt = (weight, ga, gad, dol) => ({ weight: String(weight), ga: String(ga), gad: String(gad), dol: String(dol) });
  const base = (id, v, o) => N.nazCalc(id, v, o).base;

  test('назначения: нужны только масса, гестация и день жизни; без них дозы нет', () => {
    assert.deepEqual(N.nazPatient(pt('', '', '', '')).missing.length, 3);
    assert.ok(N.nazCalc('genta', pt(1000, 28, 0, '')).missing);
    const p = N.nazPatient(pt(1250, 29, 3, 5));
    assert.equal(p.kg, 1.25); assert.equal(p.age, 4); assert.equal(p.pma, 30); assert.equal(p.pmaD, 0);
  });

  test('назначения: гентамицин и амикацин по ГВ и возрасту (КП РК 2023)', () => {
    let x = base('genta', pt(850, 26, 2, 3)); assert.deepEqual([x.perKg[0], x.h, x.mg[0]], [5, 48, 4.25]); assert.equal(x.ml[0], 0.11);
    x = base('genta', pt(850, 26, 2, 9)); assert.deepEqual([x.perKg[0], x.h], [4, 36]);   // возраст 8 сут
    x = base('genta', pt(850, 26, 2, 30)); assert.deepEqual([x.perKg[0], x.h], [4, 24]);
    x = base('genta', pt(1600, 32, 0, 3)); assert.deepEqual([x.perKg[0], x.h], [4.5, 36]);
    x = base('genta', pt(3200, 39, 0, 2)); assert.deepEqual([x.perKg[0], x.h, x.mg[0]], [4, 24, 12.8]);
    x = base('amik', pt(850, 26, 2, 3)); assert.deepEqual([x.perKg[0], x.h], [14, 48]);
    x = base('amik', pt(3200, 39, 0, 2)); assert.deepEqual([x.perKg[0], x.h, x.mg[0]], [12, 24, 38.4]);
  });

  test('назначения: граница первой недели — возраст 0–7 сут (день жизни 1–8), с 8 сут — другая строка', () => {
    assert.equal(base('ampi', pt(1500, 30, 0, 8)).perKg[0], 50);
    assert.equal(base('ampi', pt(1500, 30, 0, 9)).perKg[0], 75);
    assert.equal(base('ampi', pt(2500, 34, 0, 9)).perKg[0], 75, '34 нед относится к строке ≤34');
    assert.deepEqual([base('ampi', pt(2600, 35, 0, 9)).perKg[0], base('ampi', pt(2600, 35, 0, 9)).h], [50, 8]);
  });

  test('назначения: ванкомицин и пиперациллин — интервал по ПКВ; диапазон дозы выбирает врач', () => {
    let x = base('vanco', pt(850, 26, 2, 3)); assert.deepEqual([x.h, x.range], [18, true]);
    x = base('vanco', pt(850, 26, 2, 3), { perKg: 15 }); assert.deepEqual([x.range, x.mg[0]], [false, 12.8]);
    assert.equal(base('vanco', pt(850, 26, 2, 3), { perKg: 20 }).range, true, 'доза вне диапазона протокола не принимается');
    assert.equal(base('vanco', pt(3200, 39, 0, 20)).h, 8);
    assert.equal(base('piptaz', pt(3200, 39, 0, 2)).h, 12); assert.equal(base('piptaz', pt(3200, 39, 0, 20)).h, 8);
  });

  test('назначения: меропенем, цефотаксим, цефтриаксон при менингите', () => {
    assert.deepEqual([base('mero', pt(3200, 39, 0, 20)).perKg[0], base('mero', pt(3200, 39, 0, 20)).h], [30, 8]);
    const m = N.nazCalc('mero', pt(1000, 28, 0, 3)).men; assert.deepEqual([m.perKg[0], m.h], [40, 12]);
    assert.equal(N.nazCalc('cefotax', pt(1000, 28, 0, 3)).men.textOnly, true, 'в протоколе только суточная доза — разовую не придумываем');
    const c = N.nazCalc('ceftri', pt(2000, 36, 0, 3)).men; assert.deepEqual([c.perKg[0], c.loadPerKg, c.loadMg], [80, 100, 200]);
  });

  test('назначения: мл по разведению; у каждого препарата подписан источник', () => {
    const x = base('ampi', pt(1250, 29, 3, 5)); assert.equal(x.mg[0], 62.5); assert.equal(x.ml[0], 0.63); assert.equal(x.mlDay[0], 1.3);
    for (const d of N.NAZ) { const r = N.nazCalc(d.id, pt(1500, 30, 0, 5)); assert.ok(r.src, d.id + ': нет источника'); if (!['phenob', 'sild', 'hydro', 'fent', 'morph', 'midaz'].includes(d.id)) assert.ok(N.nazStock(d), d.id + ': нет концентрации'); }
  });

  test('назначения: Neofax только для сравнения — значок у 6 препаратов и только при расхождении с КП РК', () => {
    const c = (id, v) => N.nazCalc(id, v);
    assert.deepEqual(N.NAZ.filter((d) => d.cmp).map((d) => d.id).sort(), ['amik', 'benz', 'cefep', 'fluc', 'genta', 'metro']);
    let r = c('amik', pt(1000, 28, 0, 10)); assert.equal(r.cmpSame, false); assert.deepEqual([r.base.perKg[0], r.cmp.perKg[0], r.cmp.h], [12, 16, 42], 'КП РК остаётся основной');
    r = c('amik', pt(3400, 39, 0, 20)); assert.deepEqual([r.cmp.perKg[0], r.cmp.h], [18, 20]);
    r = c('genta', pt(1000, 28, 0, 10)); assert.equal(r.cmpSame, true, 'ПКВ 29 и ГВ 28 дают одну строку — значка нет');
    r = c('genta', pt(1200, 28, 0, 20)); assert.deepEqual([r.base.h, r.cmp.h, r.cmpSame], [36, 24, false], 'ПКВ 30 нед: по Neofax 24 ч');
    r = c('benz', pt(3000, 39, 0, 3)); assert.deepEqual([r.cmp.h, r.cmpSame], [12, false]);
    assert.equal(c('benz', pt(3000, 39, 0, 10)).cmpSame, true);
    r = c('fluc', pt(1000, 28, 0, 5)); assert.deepEqual([r.cmp.h, r.cmpSame], [48, false]);
    assert.equal(c('fluc', pt(1000, 28, 0, 20)).cmpSame, true, 'интервал 24 ч совпадает; нагрузочная у Neofax диапазоном — не повод для значка');
    r = c('metro', pt(1500, 30, 0, 5)); assert.deepEqual([r.cmp.loadPerKg, r.cmp.h, r.cmpSame], [15, 12, false]);
    assert.match(N.nazCmpLine(c('amik', pt(1000, 28, 0, 10)).cmp), /16 мг\/кг = 16 мг каждые 42 ч \(801–1200 г, <14 сут\)/);
    for (const id of ['ampi', 'vanco', 'mero', 'cefaz']) assert.equal(c(id, pt(1500, 30, 0, 5)).cmp, null, id + ': совпадает с Neofax, сравнения нет');
  });

  test('назначения: 10 новых препаратов по Neofax подписаны источником, инфузии в лист не передаются', () => {
    const ids = ['colist', 'linez', 'caf', 'phenob', 'levet', 'hydro', 'sild', 'fent', 'morph', 'midaz'];
    for (const id of ids) { const r = N.nazCalc(id, pt(1500, 30, 0, 5)); assert.equal(r.neofax, true, id); assert.match(r.src, /Neofax/); }
    assert.deepEqual(N.NAZ_NO_SOURCE, []);
    let x = base('linez', pt(1500, 30, 0, 5)); assert.deepEqual([x.perKg[0], x.h, x.mg[0], x.ml[0]], [10, 12, 15, 7.5]);
    assert.equal(base('linez', pt(1500, 30, 0, 8)).h, 8, 'с 7 сут каждые 8 ч');
    assert.equal(base('linez', pt(3000, 34, 0, 2)).h, 8, 'ГВ ≥34 нед каждые 8 ч');
    x = base('caf', pt(1200, 29, 0, 2)); assert.deepEqual([x.loadMg, x.loadMl, x.mg[0], x.h], [24, 1.2, 6, 24]);
    x = base('colist', pt(2000, 33, 0, 10), { perKg: 2.5 }); assert.deepEqual([x.mg[0], x.ml[0], x.h], [5, 0.07, 12]);
    x = base('levet', pt(3000, 39, 0, 2), { perKg: 20 }); assert.deepEqual([x.loadMg, x.mg[0], x.h], [120, 60, 8]);
    x = base('midaz', pt(850, 26, 0, 3)); assert.equal(x.textOnly, true); assert.match(N.nazLine(x), /ГВ <32 нед: инфузия 0,02–0,03 мг\/кг\/ч \(0,017–0,026 мг\/ч\)/);
    assert.match(N.nazLine(base('midaz', pt(3000, 39, 0, 3))), /ГВ ≥32 нед: инфузия 0,06 мг\/кг\/ч \(0,18 мг\/ч\)/);
    assert.match(N.nazLine(base('fent', pt(2000, 33, 0, 3))), /инфузия 0,5–3 мкг\/кг\/ч \(1–6 мкг\/ч\)/);
    assert.match(N.nazLine(base('hydro', pt(2000, 33, 0, 3))), /каждые 8–12 ч/); assert.match(N.nazLine(base('hydro', pt(3000, 36, 0, 3))), /каждые 6–8 ч/);
    for (const id of ['fent', 'morph', 'midaz', 'hydro', 'phenob', 'sild']) {
      const r = N.nazCalc(id, pt(2000, 33, 0, 3), { perKg: id === 'phenob' ? 3 : id === 'sild' ? 0.5 : undefined });
      assert.equal(O.ordNaz({ id, name: r.n, calc: r, schema: 'base', ctx: '' }), null, id + ': в лист не передаётся');
    }
  });

  test('назначения → лист назначений: объём болюса входит в «Препараты + растворители», гента + амика — конфликт', () => {
    const v = pt(1250, 29, 3, 5), PN = { weight: '1250' };
    const a = O.ordNaz({ id: 'ampi', name: 'Ампициллин', calc: N.nazCalc('ampi', v), schema: 'base', ctx: 'c' });
    assert.deepEqual([a.key, a.route, a.kind, a.times, a.dayMl], ['naz:ampi', 'iv', 'bolus', 2, 1.26]);
    const r = O.ordApply(PN, [a]); assert.equal(r.list[0].state, 'ok'); assert.equal(r.bolusMl, 1.26);
    const g = O.ordNaz({ id: 'genta', name: 'Гентамицин', calc: N.nazCalc('genta', v), schema: 'base', ctx: 'c' });
    assert.deepEqual([g.times, g.timesFrom], [1, 'наибольшее за сутки'], 'каждые 36 ч: объём как в день введения');
    const k = O.ordNaz({ id: 'amik', name: 'Амикацин', calc: N.nazCalc('amik', v), schema: 'base', ctx: 'c' });
    assert.deepEqual(O.ordApply(PN, [g, k]).list.map((x) => x.state), ['conflict', 'conflict']);
    assert.equal(O.ordNaz({ id: 'vanco', name: 'Ванкомицин', calc: N.nazCalc('vanco', v), schema: 'base', ctx: 'c' }), null, 'без выбранной дозы не передаётся');
    assert.equal(O.ordNaz({ id: 'vanco', name: 'Ванкомицин', calc: N.nazCalc('vanco', v, { perKg: 10 }), schema: 'base', ctx: 'c' }).times, 2);
    assert.equal(O.ordNaz({ id: 'cefotax', name: 'Цефотаксим', calc: N.nazCalc('cefotax', v), schema: 'men', ctx: 'c' }), null);
  });

  test('назначения: вкладка подключена в интерфейсе и сборке, старые вкладки препаратов скрыты, инотропы на месте', () => {
    const ui = fs.readFileSync(path.join(__dirname, 'ui.html'), 'utf8'), b = fs.readFileSync(path.join(__dirname, 'build.js'), 'utf8');
    assert.match(b, /'naznach\.js'/); assert.match(ui, /id="view-naz"/); assert.match(ui, /<button id="tab-naz" hidden>Назначения<\/button><button id="tab-ino" hidden>/); assert.match(ui, /const ONE_PAGE=\['naz','ino'\]/);
    for (const id of ['drugs', 'abx', 's3', 'ely', 's5']) assert.match(ui, new RegExp(`<button id="tab-${id}" hidden>`));
    assert.match(ui, /nazSync\(\);ordLast=ordApply\(/, 'назначения синхронизируются перед расчётом листа');
  });

  test('сводка смены: строка койки из сохранённого ввода, день жизни по дате рождения, старые данные помечены', () => {
    const ui = fs.readFileSync(path.join(__dirname, 'ui.html'), 'utf8');
    const src = ui.match(/const SHIFT_ACC=[^\n]*\n/)[0] + ui.match(/function shiftRow\([^]*?\n(?=function )/)[0] + ui.match(/const bedDays=[^\n]*\n/)[0];
    const vm = require('node:vm'), cx = { NAZ: N.NAZ, n: (v) => Number(String(v).replace(',', '.')) || 0, esc: (t) => String(t).replace(/[&<>"]/g, (c) => '&#' + c.charCodeAt(0) + ';'), weightSince: (x) => x.weightFrom || '', dayDm: (s) => s.split('-').reverse().slice(0, 2).join('.') };
    vm.runInNewContext(src + ';this.shiftRow=shiftRow', cx);
    const x = { day: '2026-12-11', access: 'central', f: { name: 'Тестова', card: '12', bd: '2026-12-01', ga: '30', gad: '2', bw: '1400', weight: '1350', total: '140', enteral: '24', milk: 'Гр.молоко' },
      naz: { ampi: { on: true }, genta: { on: false } }, inf: [{ name: 'Глюкоза 10%', rate: '1.5' }] };
    let r = cx.shiftRow('5', x, '2026-12-11');
    assert.equal(r.old, false);
    for (const t of ['Тестова', '№ 12', '30+2 нед', '1400 г', '>11<', '1350', 'центр.', 'Ампициллин', 'Глюкоза 10% 1,5 мл/ч', 'Гр.молоко']) assert.ok(r.html.includes(t), t);
    assert.ok(!r.html.includes('Гентамицин'));
    r = cx.shiftRow('5', x, '2026-12-12'); assert.equal(r.old, true); assert.ok(r.html.includes('>12<') && r.html.includes('не сегодня'));
    r = cx.shiftRow('6', { day: '2026-12-10', f: { dol: '3' }, naz: {}, inf: [] }, '2026-12-12'); assert.ok(r.html.includes('>5<'));
    assert.ok(cx.shiftRow('5', { ...x, weightFrom: '2026-12-10' }, '2026-12-11').html.includes('1350<br>от 10.12'), 'перенесённая масса подписана днём взвешивания');
    assert.match(ui, /<button id="tab-shift">/); assert.match(ui, /if\(k==='shift'\)shiftRender\(\)/);
  });

  test('график массы и ФПЖ: одна запись в день, новая карта начинает заново, график только с 3 дней', () => {
    const ui = fs.readFileSync(path.join(__dirname, 'ui.html'), 'utf8');
    const src = ui.match(/const HIST_MIN=[^\n]*\n/)[0] + ['histNext', 'histSvg', 'histHtml'].map((k) => ui.match(new RegExp('function ' + k + '\\([^]*?\\n(?=function |\\n|//)'))[0]).join('\n');
    const vm = require('node:vm'), cx = { n: (v) => Number(String(v).replace(',', '.')) || 0 };
    vm.runInNewContext(src + ';this.histNext=histNext;this.histHtml=histHtml;this.HIST_MIN=HIST_MIN', cx);
    assert.equal(cx.HIST_MIN, 3);
    const rec = (h, day, w, t, card = '77') => cx.histNext(h, { f: { weight: w, total: t, card } }, day);
    let h = rec(null, '2026-12-10', '1400', '120');
    h = rec(h, '2026-12-10', '1410', '130');   // тот же день — перезапись
    assert.equal(JSON.stringify(h.days['2026-12-10']), JSON.stringify({ w: 1410, t: 130 }));
    assert.equal(Object.keys(cx.histNext(JSON.parse(JSON.stringify(h)), { f: { weight: '1420', total: '130', card: '78' } }, '2026-12-11', true).days).length, 2, 'исправленный № карты историю не стирает');
    h = rec(h, '2026-12-11', '', '');           // пустой ввод — дня нет
    assert.equal(Object.keys(h.days).length, 1);
    assert.equal(cx.histHtml(rec(h, '2026-12-11', '1390', '140'), 1500), '');   // 2 дня — квартирант, графика нет
    h = rec(rec(h, '2026-12-11', '1390', '140'), '2026-12-13', '1420', '150');
    const g = cx.histHtml(h, 1500);
    assert.match(g, /Масса, г: сейчас 1420 г/); assert.match(g, /ФПЖ, мл\/кг\/сут: сейчас 150/); assert.match(g, /пунктир: при рождении 1500 г/);
    assert.equal((g.match(/<polyline/g) || []).length, 2);
    assert.equal(Object.keys(rec(h, '2026-12-14', '1000', '100', '88').days).length, 1);   // новая карта — история заново
    assert.match(ui, /localStorage\.removeItem\(histKey\(b\)\)/);
  });

  test('анализы: сигналы по глюкозе, калию и натрию без доз, пороги подтверждены врачом', () => {
    const ui = fs.readFileSync(path.join(__dirname, 'ui.html'), 'utf8'), ely = fs.readFileSync(path.join(__dirname, 'electrolytes.js'), 'utf8');
    const src = ely.match(/const GLU_HYPO_MMOL[^;]*;/)[0] + '\n' + ui.match(/const LAB_GLU_HI=[^\n]*\n/)[0] + ['labNum', 'labHints'].map((k) => ui.match(new RegExp('function ' + k + '\\([^]*?\\n(?=function |\\n|//)'))[0]).join('\n');
    const vm = require('node:vm'), cx = {};
    vm.runInNewContext(src + ';this.labHints=labHints', cx);
    const H = (v) => cx.labHints(v).map((x) => x.lvl + ':' + x.text).join(' | ');
    assert.equal(H({}), '');
    assert.match(H({ glu: '2,5' }), /^bad:Глюкоза 2,5 ниже 2,6 ммоль\/л: гипогликемия/);
    assert.match(H({ glu: '2,6' }), /^ok:/);                       // граница — не гипогликемия, как в electrolytes.js
    assert.match(H({ glu: '8' }), /^ok:/); assert.match(H({ glu: '8,1' }), /^amb:Глюкоза 8,1 выше 8/);
    assert.match(H({ glu: '10,5' }), /^bad:Глюкоза 10,5 выше 10 ммоль\/л: если повторно, решение врача о снижении СУГ/);
    assert.match(H({ k: '1,4' }), /^bad:.*критическая гипокалиемия, нужен ЭКГ/); assert.match(H({ k: '3,4' }), /^amb:Калий 3,4 ниже 3,5/);
    assert.match(H({ k: '7' }), /^ok:.*Высокий калий программа не оценивает/);
    assert.match(H({ na: '134' }), /гипонатриемия/); assert.match(H({ na: '146' }), /гипернатриемия/);
    assert.match(H({ na: '135' }), /^ok:/); assert.match(H({ na: '145' }), /^ok:/);
    assert.match(H({ na: 'абв' }), /^bad:Натрий: «абв» вне возможного/); assert.match(H({ glu: '60' }), /проверьте ввод/);
    assert.equal(cx.labHints({ glu: '2', k: '3', na: '150' }).length, 3);
    assert.ok(!/ммоль\/кг|мл\/кг|мг\/кг/.test(H({ glu: '1', k: '1', na: '120' })));   // никаких доз
    assert.match(ui, /id="lab-glu"/); assert.match(ui, /labRender\(\);/);
  });

  test('дозатор: скорость в бланке округляется до 0,1 мл/ч, жиры не выше предела, строки инфузий как введены', () => {
    const ui = fs.readFileSync(path.join(__dirname, 'ui.html'), 'utf8');
    const src = ['pumpR', 'pumpF', 'pumpCells'].map((k) => ui.match(new RegExp('function ' + k + '\\([^]*?\\n(?=function |//)'))[0]).join('\n');
    const vm = require('node:vm'), cx = { S: { fat: 0.2 }, RULES: { fatRateMaxGKgH: 0.15 }, SLOTS: [33, 35, 38] };
    vm.runInNewContext(src + ';this.pumpCells=pumpCells;this.pumpF=pumpF', cx);
    assert.equal(cx.pumpF(8.76), '8,8'); assert.equal(cx.pumpF(0.64), '0,6'); assert.equal(cx.pumpF(0.04), null); assert.equal(cx.pumpF(12), '12,0');
    const c = cx.pumpCells({ AZ24: '8,76', AZ37: '0,64', AZ33: '0,37', AZ35: '0,03' }, { rateMain: 8.76, rateFat: 0.64, infusions: [{ rate: 0.37 }, { rate: 0.03 }] }, 1);
    assert.deepEqual([c.AZ24, c.AZ37, c.AZ33, c.AZ35], ['8,8', '0,6', '0,37', '0,03']);   // строки инфузий — как введены
    // 0,75 мл/ч жиров при 1 кг: 0,8 × 0,2 = 0,16 г/кг/ч > 0,15 → вниз до 0,7
    assert.equal(cx.pumpCells({ AZ37: '0,75' }, { rateMain: 0, rateFat: 0.75, infusions: [] }, 1).AZ37, '0,7');
    assert.match(ui, /pumpCells\(pc\.cells,r,r\.kg\)/);
  });

  test('дни койки: каждый день хранится отдельно, прошлый день правится и удаляется, новый № карты начинает архив заново', () => {
    const ui = fs.readFileSync(path.join(__dirname, 'ui.html'), 'utf8'), vm = require('node:vm');
    const src = ['sameBaby', 'cardFix', 'daysGet', 'daysNext', 'daysPut', 'daysRec'].map((k) => ui.match(new RegExp('function ' + k + '\\([^]*?\\n(?=function |const |\\$\\()'))[0]).join('\n');
    const mem = {}, cx = { keepNightSheet: require('./network/rollover.cjs').keepNightSheet, DAYS_MAX: 3, daysKey: (b) => 'neopn.days.' + b, localStorage: { getItem: (k) => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = String(v) }, removeItem: (k) => { delete mem[k] } } };
    vm.runInNewContext(src + ';this.daysGet=daysGet;this.daysRec=daysRec;this.daysNext=daysNext', cx);
    const x = (day, w, card = '77', naz = {}) => ({ day, f: { card, weight: w }, naz, inf: [] });
    cx.daysRec('3', x('2026-12-11', '1500', '77', { genta: { on: true, k: '' } }), '2026-12-11', false);
    cx.daysRec('3', x('2026-12-12', '1520'), '2026-12-12', false);
    assert.deepEqual(Object.keys(cx.daysGet('3').days).sort(), ['2026-12-11', '2026-12-12']);
    // правка прошлого дня меняет только его
    cx.daysRec('3', x('2026-12-11', '1490', '77', { genta: { on: true, k: '' }, amika: { on: true, k: '' } }), '2026-12-11', false);
    const a = cx.daysGet('3');
    assert.equal(a.days['2026-12-11'].f.weight, '1490'); assert.deepEqual(Object.keys(a.days['2026-12-11'].naz), ['genta', 'amika']); assert.equal(a.days['2026-12-12'].f.weight, '1520');
    // пустой день удаляется; последний день удаляет и сам архив
    cx.daysRec('3', x('2026-12-12', ''), '2026-12-12', true); assert.deepEqual(Object.keys(cx.daysGet('3').days), ['2026-12-11']);
    cx.daysRec('3', x('2026-12-11', ''), '2026-12-11', true); assert.equal(cx.daysGet('3'), null);
    // предел дней: старые уходят первыми
    for (const d of ['01', '02', '03', '04']) cx.daysRec('5', x('2026-12-' + d, '1000'), '2026-12-' + d, false);
    assert.deepEqual(Object.keys(cx.daysGet('5').days).sort(), ['2026-12-02', '2026-12-03', '2026-12-04']);
    // другой ребёнок на койке (новый № карты): архив заново
    cx.daysRec('5', x('2026-12-05', '2100', '99'), '2026-12-05', false); assert.deepEqual(Object.keys(cx.daysGet('5').days), ['2026-12-05']); assert.equal(cx.daysGet('5').card, '99');
    // исправили № карты у того же ребёнка (фамилия, дата и масса при рождении те же): дни остаются и получают новый номер
    const kid = (day, card, f = {}, q = {}) => ({ day, f: { card, name: 'Синтетика', bd: '2026-12-10', bw: '1000', ...f }, ...q });
    const base = () => { delete mem['neopn.days.6']; cx.daysRec('6', kid('2026-12-11', '12345', {}, { manual: [{ key: 'm', sig: 'доза|12345|синтетика|2026-12-10', pt: '12345|синтетика|2026-12-10' }] }), '2026-12-11', false); cx.daysRec('6', kid('2026-12-12', '12345'), '2026-12-12', false); };
    base(); for (const c of ['1234', '', '12346']) cx.daysRec('6', kid('2026-12-12', c), '2026-12-12', false);
    const fixed = cx.daysGet('6');
    assert.deepEqual(Object.keys(fixed.days).sort(), ['2026-12-11', '2026-12-12']); assert.equal(fixed.card, '12346');
    assert.equal(fixed.days['2026-12-11'].f.card, '12346');
    assert.deepEqual({ ...fixed.days['2026-12-11'].manual[0] }, { key: 'm', sig: 'доза|12346|синтетика|2026-12-10', pt: '12346|синтетика|2026-12-10' });
    // двойня с той же фамилией, другая фамилия, неполные данные: это другой ребёнок, архив заново
    for (const f of [{ bw: '1200' }, { name: 'Другая' }, { bd: '2026-12-09' }, { bw: '' }]) { base(); cx.daysRec('6', kid('2026-12-12', '99', f), '2026-12-12', false); assert.deepEqual(Object.keys(cx.daysGet('6').days), ['2026-12-12']); }
    // фамилию вписали поверх прежнего ребёнка и сразу сменили № карты: чужие дни не остаются
    base(); cx.daysRec('6', kid('2026-12-12', '12345', { name: 'Другая' }), '2026-12-12', false); cx.daysRec('6', kid('2026-12-12', '99', { name: 'Другая' }), '2026-12-12', false);
    assert.deepEqual(Object.keys(cx.daysGet('6').days), ['2026-12-12']);
    // интерфейс: выбор дня, удаление, правки прошлого дня не трогают сегодняшнюю запись и сводку смены
    assert.match(ui, /<label>День <select id="bedday"/); assert.match(ui, /<button id="daydel" aria-label="Удалить этот день"[^>]*type="button" hidden><span class="wide-only">Удалить этот день<\/span><svg class="phone-only"/);
    assert.match(ui, /if\(!bedView\)\{if\(e\)localStorage\.removeItem\(bedKey\(bedCur\)\);else localStorage\.setItem\(bedKey\(bedCur\),JSON\.stringify\(x\)\)\}daysRec\(bedCur,x,x\.day,e\)/);
    assert.match(ui, /day:bedView\|\|today\(\)/); assert.match(ui, /\$\('date'\)\.value=past\?x\.day:today\(\)/);
    assert.match(ui, /const KEEP_SEL=\[[^\]]*'bedday'\]/); assert.match(ui, /localStorage\.removeItem\(daysKey\(b\)\)/);   // «Новый пациент» стирает и дни
    // Восстановление на следующий день только в черновик. Мл укороченной смены исключены.
    assert.match(ui, /if\(!old\|\|next\)\{[^]*?if\(x\.ino&&/);
    assert.match(ui, /carryFrom=old\?x\.day/);
    assert.match(ui, /if\(!short\)for\(const \[id,v\] of Object.entries\(x.stp/);
  });

  test('На телефоне лист доступен для просмотра, печать остаётся на ПК, скорости берутся из бланка', () => {
    const ui = fs.readFileSync(path.join(__dirname, 'ui.html'), 'utf8');
    const tb = ui.match(/<nav id="tabbar"[^]*?<\/nav>/)[0];
    assert.deepEqual([...tb.matchAll(/data-g="(\w+)"/g)].map((m) => m[1]), ['calc', 'drugs', 'rx', 'diary', 'shift']);
    assert.match(ui, /#tabbar\{[^}]*grid-template-columns:repeat\(5,minmax\(0,1fr\)\)/);
    assert.match(tb, /data-g="rx" aria-label="Лист назначений"/);
    assert.match(ui, /id="view-rx" class="noprint"/);
    // только для экрана: печать с компьютера (ширина листа A4 при печати тоже меньше 980 px) не задета
    const ph = ui.match(/@media screen and \(max-width:979px\)\{\n #print,#sheet,#shift-go\{display:none!important\}[^]*?\n\}/);
    assert.ok(ph, 'правила телефона только для экрана');
    assert.match(ui, /#phsum,#prnpc\{display:none\}/); assert.match(ph[0], /#phsum:not\(\[hidden\]\)\{display:block/);
    assert.match(ui, /<span id="prnpc">Печать с компьютера<\/span>/);
    assert.match(ui, /function show\(k\)\{let jump='';if\(isPhone\(\)&&PHONE_OFF\.includes\(k\)\)k='calc';/);
    assert.match(ui, /PHONE_OFF=\['mon','prn'\]/); assert.match(ui, /\$\('phsum'\)\.hidden=k!=='calc';/);
    assert.match(ui, /pumpCells\(pc\.cells,r,r\.kg\);phSum\(r,pc\.cells\);/);
    const src = ui.match(/function phSum\([^]*?\n(?=function )/)[0], vm = require('node:vm');
    const el = { innerHTML: '' }, cx = { $: () => el, esc: (x) => String(x), f: (x, k = 1) => (Math.round(x * 10 ** k) / 10 ** k).toString().replace('.', ',') };
    vm.runInNewContext(src + ';this.phSum=phSum', cx);
    cx.phSum({ ivMl: 210.46, entMl: 40, gir: 5.23 }, { AZ24: '8,8', AZ37: '0,6' });
    assert.match(el.innerHTML, /Основной раствор <b>8,8 мл\/ч<\/b><\/span><span>Смофлипид 20% <b>0,6 мл\/ч<\/b>/); assert.match(el.innerHTML, /В\/в 210,5 мл\/сут · Энт. 40 мл\/сут · СУГ 5,2/);
    cx.phSum({ ivMl: 100, entMl: 0, gir: 4 }, { AZ24: '4,2' }); assert.match(el.innerHTML, /Смофлипид 20% <b>нет<\/b>/);
    cx.phSum({ errors: ['x'], missing: true }); assert.match(el.innerHTML, /Введите массу сегодня, день жизни и ФПЖ/);
    cx.phSum({ error: 'x' }); assert.match(el.innerHTML, /Расчёта нет/);
    cx.phSum({ noIv: {}, entMl: 120 }, {}); assert.match(el.innerHTML, /Инфузия ПП не нужна/);
  });

  test('экран: «Растворы не помещаются…» показывается красным (msg err), остальные предупреждения жёлтые', () => {
    const html = require('node:fs').readFileSync(require('node:path').join(__dirname, 'ui.html'), 'utf8');
    assert.match(html, /r\.warn\.map\(s=>`<div class="msg \$\{\/\^Растворы не помещаются\/\.test\(s\)\?'err':'warn'\}">/);
  });

  test('печать: красная рамка предупреждений (.rp) на экране есть, в печать не идёт', () => {
    const fs = require('node:fs'), path = require('node:path');
    const html = fs.readFileSync(path.join(__dirname, 'ui.html'), 'utf8');
    assert.ok(/class="rp"/.test(html), 'рамка на экране осталась');
    const pr = [...html.matchAll(/@media print\{([^@]*?)\}\s*\}/g)].map((m) => m[1]).join(' ');
    assert.match(pr, /\.rp\{display:none!important|,\.rp\{display:none!important|\.rp[,{][^}]*display:none!important/);
  });

  test('печать: лист назначений растянут по высоте А4 (как Excel), на одну страницу помещается', () => {
    const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
    const html = fs.readFileSync(path.join(__dirname, 'ui.html'), 'utf8'), cx = {};
    vm.runInNewContext(fs.readFileSync(path.join(__dirname, 'print-grid.js'), 'utf8').replace('const PRINT_GRID_HTML', 'this.G'), cx);
    const map = {};
    for (const m of html.matchAll(/@media print\{([^@]*?)\}\s*\}/g)) for (const q of m[1].matchAll(/\.sheet \.xp tr\[style\*="height:(\d+)px"\]\{height:([\d.]+)px!important/g)) map[q[1]] = Number(q[2]);
    const hs = [...cx.G.matchAll(/<tr style="height:(\d+)px">/g)].map((m) => m[1]);
    assert.ok(hs.length > 30 && hs.every((h) => map[h] > Number(h)), 'каждая высота строки бланка увеличена в печати: ' + JSON.stringify(map));
    const zoom = Number((html.match(/\.pz\{zoom:([\d.]+)!important\}/) || [])[1]);
    const paper = hs.reduce((s, h) => s + map[h], 0) * zoom, page = 748;   // А4 альбомный, поля 6 мм
    assert.ok(paper >= 690 && paper + 40 <= page, `строки без переносов: ${paper} px из ${page}`);
    // 21.12.2026: таблица растянута на всю высоту А4 (928 px × 0,8 ≈ 742 px); запас строк уходит на переносы в строках препаратов,
    // поэтому 16 длинных препаратов остаются на одной странице (tools/test_print_fill_browser.py).
    const full = Number((html.match(/#prn-sheet table\.xp\{height:(\d+)px\}/) || [])[1]) * zoom;
    assert.ok(full >= 735 && full <= page - 4, `лист по высоте ${full} px из ${page}`);
    assert.ok(Number((cx.G.match(/class="xp" style="width:(\d+)px/) || [])[1]) * zoom <= 1077, 'ширина помещается');
  });

  test('печать: строки под листом (подпись врача, отметка о ручной правке) на бумагу не идут, на экране есть', () => {
    const fs = require('node:fs'), path = require('node:path');
    const html = fs.readFileSync(path.join(__dirname, 'ui.html'), 'utf8');
    assert.ok(/class="ps">[^<]*Назначение подтверждает врач/.test(html) && /class="rv-note" id="prn-note"/.test(html), 'на экране строки есть');
    const pr = [...html.matchAll(/@media print\{([^@]*?)\}\s*\}/g)].map((m) => m[1]).join(' ');
    assert.match(pr, /\.sheet \.ps,\.rv-note\{display:none!important/);
  });

  test('печать: шрифт листа назначений крупнее ≈1,37 раза для всех размеров бланка (решение врача 21.12.2026: «мелко печатает буквы»)', () => {
    const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
    const html = fs.readFileSync(path.join(__dirname, 'ui.html'), 'utf8'), cx = {};
    vm.runInNewContext(fs.readFileSync(path.join(__dirname, 'print-grid.js'), 'utf8').replace('const PRINT_GRID_HTML', 'this.G'), cx);
    const map = {};
    for (const m of html.matchAll(/@media print\{([^@]*?)\}\s*\}/g)) for (const q of m[1].matchAll(/\.sheet \.xp \[style\*="font-size:([\d.]+)px"\]\{font-size:([\d.]+)px!important/g)) map[q[1]] = Number(q[2]);
    const sizes = [...new Set([...cx.G.matchAll(/font-size:([\d.]+)px/g)].map((m) => m[1]))];
    assert.ok(sizes.length >= 5);
    for (const z of sizes) assert.ok(Math.abs(map[z] / Number(z) - 1.37) < 0.015, z + ' → ' + map[z]);
    // Фамилия — отдельно: 23px (≈13 пт на бумаге), длинная уменьшается не ниже прежних 16,5px и переносится.
    assert.match(html, /\.sheet \.xp \[data-c="H2"\]\{font-size:var\(--nm,23px\)!important;font-weight:700!important;white-space:nowrap\}/);
    assert.match(html, /const NM_W=246,NM_MAX=23,NM_MIN=16\.5,/);
  });

  test('лист мониторинга: шрифт всех подписей крупнее не меньше чем в 1,25 раза (решение врача 13.12.2026)', () => {
    const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
    const html = fs.readFileSync(path.join(__dirname, 'ui.html'), 'utf8'), cx = {};
    vm.runInNewContext(fs.readFileSync(path.join(__dirname, 'monitor-grid.js'), 'utf8').replace('const MON_GRID_HTML', 'this.G'), cx);
    const map = {};
    for (const q of html.matchAll(/\.xm \[style\*="font-size:([\d.]+)px"\]\{font-size:([\d.]+)px!important/g)) map[q[1]] = Number(q[2]);
    const withText = [...new Set([...cx.G.matchAll(/font-size:([\d.]+)px;[^"]*">([^<]+|<span[^>]*>[^<]+)</g)].map((m) => m[1]))];
    assert.ok(withText.length >= 3, JSON.stringify(withText));
    for (const z of withText) assert.ok(map[z] / Number(z) >= 1.25 - 1e-9 && map[z] / Number(z) <= 1.31, z + ' → ' + map[z]);
    assert.match(html, /@media print\{\.mh\{font-size:14px!important\}\}/);
  });

  test('лист назначений: серые клетки как в бланке Excel, заливка идёт на печать (решение врача 13.12.2026)', () => {
    const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
    const html = fs.readFileSync(path.join(__dirname, 'ui.html'), 'utf8');
    const src = html.slice(html.indexOf('const ORD_GRAY='), html.indexOf('function ordLayout('));
    const cx = {}; vm.runInNewContext(src + ';this.ordGray=ordGray;this.ORD_GRAY=ORD_GRAY', cx);
    const td = () => { const c = new Set(); return { classList: { add: (x) => c.add(x) }, has: () => c.has('gr') }; };
    const g = {}; for (const k of ['U7', 'AE9', 'T7', 'A16', 'BL16', 'AG13', 'AF13', 'AF16', 'BL6', 'AZ24', 'AI33', 'AH33', 'BJ24', 'BD24', 'A19', 'AI24']) g[k] = td();
    cx.ordGray(g);
    const gray = Object.keys(g).filter((k) => g[k].has()).sort();
    assert.deepEqual(gray, ['A16', 'AE9', 'AG13', 'AI33', 'AZ24', 'BD24', 'U7'].sort());
    assert.match(html, /join\('T'\+r,12\);[\s\S]*?ordGray\(gridMap\(t\)\);/, 'серые клетки ставятся при разметке листа');
    assert.match(html, /\.sheet \.xp td\.gr\{background:#d9d9d9;position:static\}\.sheet \.xp\{-webkit-print-color-adjust:exact;print-color-adjust:exact\}/);
  });
}

if (require.main === module) {
  let ok = 0, bad = 0;
  run((name, fn) => { try { fn(); ok++; console.log('ok   ', name); } catch (e) { bad++; console.log('FAIL ', name, '\n     ', e.message); } });
  console.log(`\n${ok} passed, ${bad} failed`); process.exitCode = bad ? 1 : 0;
}
module.exports = { run };
