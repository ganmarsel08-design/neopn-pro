'use strict';
// Синтетические проверки ядра расчёта ПП по схеме отделения. Все дети выдуманные.
const assert = require('node:assert/strict');
const { calculate, phaseIFluid, aaByDay, fatByDay, VERSION } = require('./core');
const { RULES, MILKS } = require('./rules');
const { girTimeline } = require('./gir-timeline');
let count = 0;
let failed = 0;
const test = (s, fn) => { try { fn(); count++; console.log('PASS ' + s); } catch (e) { failed++; console.log('FAIL ' + s + '\n     ' + String(e.message).split('\n')[0]); } };
const close = (a, b, e = 0.01) => assert.ok(Math.abs(a - b) < e, `${a} != ${b}`);
const base = { weightG: 1000, dol: 2, ga: 28, birthWeightG: 1000, total: 100, enteralMl: 8, milk: 'Гр.молоко', access: 'central' };

test('Утреннее поступление из прежней версии сохраняет фактическую дату, КОС и короткий период один раз',()=>{
 const {nextWardBundle}=require('./network/rollover.cjs');
 const old={day:'2026-12-13',admitTime:'06:30',canSign:true,f:{card:'TEST',dol:'3',enteral:'10'},
   samples:[{dt:'2026-12-14T06:45'}],periodCounts:{a:'1'},feedInputs:['10']};
 const parts=nextWardBundle([JSON.stringify(old),null,null],'2026-12-14',1);
 const x=JSON.parse(parts[0]);
 assert.equal(x.f.dol,'3');
 assert.equal(x.f.enteral,'10');
 assert.equal(x.admitTime,'06:30');
 assert.equal(x.canSign,false);
 assert.deepEqual(x.samples,old.samples);
 assert.deepEqual(JSON.parse(parts[1]).days[old.day],old);
 assert.equal(nextWardBundle(parts,'2026-12-14',2),null);
 const y=JSON.parse(nextWardBundle(parts,'2026-12-15',3)[0]);
 assert.equal(y.f.dol,'4');
 assert.equal(y.admitTime,'');
 assert.equal(y.f.enteral,'');
 assert.deepEqual(y.samples,[]);
});

test('Поступление 03:10 и полные сутки той же даты: ночной лист остаётся в архиве отдельно (ревью 14.12.2026)',()=>{
 const {keepNightSheet,nextWardBundle}=require('./network/rollover.cjs');
 const f={card:'TEST-N',name:'Тестовый',bd:'2026-12-14',dol:'1',weight:'3100',enteral:'12'};
 const night={day:'2026-12-14',calendarDate:true,admitTime:'03:10',f};
 const full={day:'2026-12-14',calendarDate:true,admitTime:'',f:{...f,enteral:'60'}};
 const a=keepNightSheet({v:1,card:'TEST-N',days:{'2026-12-14':night}},'2026-12-14',full);
 a.days['2026-12-14']=full;
 assert.deepEqual(a.nights['2026-12-14'],night);
 assert.equal(a.days['2026-12-14'].admitTime,'');
 // повторное сохранение полных суток не затирает ночной лист
 keepNightSheet(a,'2026-12-14',{...full,f:{...full.f,enteral:'62'}});
 assert.deepEqual(a.nights['2026-12-14'],night);
 // время поступления после 09:00, другой ребёнок или правка ночного листа — ничего не переносится
 for(const [prev,x] of [[{...night,admitTime:'20:10'},full],[night,{...full,f:{...full.f,card:'OTHER'}}],[night,{...night,admitTime:'03:30'}]]){
  const b=keepNightSheet({v:1,days:{'2026-12-14':prev}},'2026-12-14',x);assert.equal(b.nights,undefined);
 }
 // переход в полночь берёт полные сутки, ночной лист остаётся в архиве
 const parts=nextWardBundle([JSON.stringify(full),JSON.stringify(a),null],'2026-12-15',1);
 const h=JSON.parse(parts[1]);
 assert.deepEqual(h.nights['2026-12-14'],night);
 assert.equal(JSON.parse(parts[0]).f.enteral,'60');
 const ui=require('node:fs').readFileSync(require('node:path').join(__dirname,'ui.html'),'utf8');
 assert.ok(ui.includes('keepNightSheet(a,day,x);a.days[day]=x')&&ui.includes('if(nightView)return true;'));
});

test('Неонатальная смена 20:10–09:00. Цели и скорости пропорциональны времени, питание и ручные мл фактические', () => {
 const x = {...base, total:160, dol:5, na:2, k:1, mg:0.1, enteralMl:0};
 const full=calculate(x), night=calculate({...x,admitTime:'20:10'});
 assert.equal(night.periodMin,770);
 for(const key of ['g10','aa','fat','ca','na','k','mg']) close(night.ml[key],full.ml[key]*770/1440,1e-8);
 for(const key of ['rateMain','rateFat','gir','osm'])close(night[key],full[key],1e-7);
 const m=calculate({...x,admitTime:'20:10',enteralMl:26,mlCa:1.5,drugs:1.7,mlAa:8});
 close(m.ivMl,160*770/1440-26,1e-8);
 close(m.mainMl+m.ml.fat+1.7,m.ivMl,1e-8);
 assert.equal(m.ml.ca,1.5);assert.equal(m.ml.aa,8);
 assert.equal(m.feedSlots.find(v=>v.ml).time,21);
});
test('Время поступления у границы суток, кормления и длительность носителей', () => {
 const calc=(admitTime,v={})=>calculate({...base,admitTime,enteralMl:0,...v});
 for(const [time,minutes] of [['09:00',1440],['09:01',1439],['23:59',541],['00:00',540],['08:59',1]])assert.equal(calc(time).periodMin,minutes);
 for(const bad of ['29:00','20:60','9:15','-',false])assert.ok(calc(bad).errors);
 assert.ok(calc('06:01',{enteralMl:1}).errors);
 assert.ok(calc('20:10',{fatHours:13}).errors);
 const infusion={rate:0.2,hours:4,glucose:5,start:1};
 assert.ok(calc('20:10',{infusions:[{...infusion,hours:12}]}).errors);
 const m=calc('20:10',{infusions:[infusion]});
 close(m.gir,m.girTimeline.average,1e-8);
 close(m.girCarriers,0.2*4*50/770,1e-8);
 close(m.drugs,0.8,1e-8);
});
test('версия и правила названы', () => { assert.match(VERSION, /^\d+\.\d+\.\d+/); assert.ok(RULES.version && RULES.checked); });
test('дозы по суткам: 1-е 1,5, далее +0,5, потолки 4 и 3,5', () => {
  assert.equal(aaByDay(1), 1.5); assert.equal(fatByDay(1), 1.5); assert.equal(aaByDay(2), 2); assert.equal(fatByDay(3), 2.5);
  assert.equal(aaByDay(6), 4); assert.equal(aaByDay(30), 4); assert.equal(fatByDay(5), 3.5); assert.equal(fatByDay(30), 3.5);
  assert.equal(aaByDay(0), 1.5); assert.equal(aaByDay(undefined), 1.5);
});
test('эталон 1 кг, 2-е сутки, молоко 8 мл: ручной расчёт', () => {
  const r = calculate(base);
  assert.equal(r.error, undefined);
  close(r.ivMl, 92); close(r.ml.fat, 8.6); close(r.mainMl, 83.4); close(r.ml.ca, 2);   // D1: жир 2,0 − 0,28 молока = 1,72 г = 8,6 мл
  close(r.ml.aa, 18.96); close(r.ml.g10, 62.44); close(r.gG, 6.244, 0.001);
  close(r.gir, 4.336, 0.001); close(r.conc, 7.487, 0.001); close(r.osm, 633.4, 0.5); close(r.kcalKg, 46.01, 0.01);
});
test('молоко: белок и жир молока вычитаются (D1)', () => {
  const r = calculate(base);
  close(r.aaG, 1.896, 0.001);                 // 2,0 − 1,3×0,08
  close(r.fatG, 1.72, 0.001);                 // Смофлипид: схема 2,0 − жир молока 0,28
  close(r.intake.fat, 2.0, 0.001);            // всего жиров ровно по схеме
  assert.equal(calculate({ ...base, enteralMl: 0, milk: undefined }).fatG, 2.0);
  assert.equal(calculate({ ...base, enteralMl: 80, milk: 'Гр.молоко', fat: 2 }).fatG, 0);   // молоко покрыло цель — Смофлипид 0
  close(calculate({ ...base, mlFat: 5 }).fatG, 1.0, 1e-9);      // ручная доза в мл не уменьшается
});
test('белок почти покрыт молоком (<0,5 г/кг) — не назначается', () => {
  const r = calculate({ ...base, dol: 1, aa: 1.5, enteralMl: 100, total: 150, milk: 'Nutrilon Пре 0' });
  assert.equal(r.ml.aa, 0); assert.ok(r.notes.some(s => s.includes('Белок')));
});
test('кальций глюконат 2 мл/кг всегда, можно изменить', () => {
  close(calculate({ ...base, weightG: 2000, total: 120 }).ml.ca, 4);
  close(calculate({ ...base, ca: 1 }).ml.ca, 1);
});
test('Na/K/Mg: до 4-х суток не добавляются, с 4-х — да', () => {
  const e = { na: 3, k: 2, mg: 0.2 };
  const early = calculate({ ...base, dol: 3, ...e });
  assert.equal(early.ml.na + early.ml.k + early.ml.mg, 0); assert.ok(early.notes.some(s => s.includes('1–3')));
  const late = calculate({ ...base, dol: 4, ...e });
  close(late.ml.na, 3 / 1.711, 0.001); close(late.ml.k, 2 / 0.537, 0.001); close(late.ml.mg, 0.2 / 1.01, 0.001);
});
test('целевая СУГ добирается глюкозой 40% только если разрешено', () => {
  const no = calculate({ ...base, gir: 8 });
  assert.equal(no.ml.g40, 0); assert.ok(no.notes.some(s => s.includes('недостижима')));
  const yes = calculate({ ...base, gir: 8, glu40: true });
  close(yes.gir, 8, 0.001); assert.ok(yes.ml.g40 > 0); close(yes.ml.g10 + yes.ml.g40 + yes.ml.aa + yes.ml.ca + yes.ml.w, yes.mainMl, 0.001);
});
// Решение врача 13.12.2026: «Убери блокировку, все что нужно я сам исправлю» — вместо ошибки предупреждение, глюкоза не добавляется.
test('не помещается в объём — без ошибки: глюкоза 0, предупреждение с превышением в мл', () => {
  const r = calculate({ ...base, total: 25, enteralMl: 0 });
  assert.equal(r.error, undefined); assert.equal(r.errors, undefined);
  assert.ok(r.noFit && r.noFit.overMl > 0, JSON.stringify(r.noFit));
  assert.equal(r.ml.g10, 0); assert.equal(r.ml.g40, 0); assert.equal(r.ml.w, 0);
  const comps = r.ml.aa + r.ml.ca + r.ml.na + r.ml.k + r.ml.mg;
  assert.ok(Math.abs(r.mainMl - comps) < 1e-9 && r.mainMl > 0);
  assert.ok(Math.abs(r.noFit.overMl - (comps + r.ml.fat + r.drugs - r.ivMl)) < 1e-9);
  assert.ok(r.warn.some((s) => /^Растворы не помещаются в в\/в объём: превышение/.test(s)), JSON.stringify(r.warn));
  assert.ok(!r.blocks.some((s) => /СУГ не достигает/.test(s)));
  assert.equal(calculate(base).noFit, null);
});
test('периферия: глюкоза >12,5% или осмолярность >900 — предупреждение о центральном катетере', () => {
  const r = calculate({ ...base, gir: 10, glu40: true, access: 'peripheral' });
  assert.ok(r.blocks.some(s => s.includes('центральный')));
  assert.ok(!calculate({ ...base, gir: 10, glu40: true }).blocks.some(s => s.includes('центральный')));
});
test('скорость жиров >0,15 г/кг/ч — блокировка (R03), 24 часа — норма', () => {
  assert.ok(!calculate(base).blocks.some(s => s.includes('жиров')));
  assert.ok(calculate({ ...base, dol: 8, fatHours: 12 }).blocks.some(s => s.includes('жиров')));
});
test('подсказки КП РК: жидкость фазы I и белок', () => {
  const r = calculate({ ...base, dol: 8, ga: 28 });
  assert.equal(r.hints.fluid, null);                         // фаза I только 1–5 сутки
  const r2 = calculate({ ...base, dol: 2 });
  assert.equal(r2.hints.fluid.status, 'ok'); assert.deepEqual(r2.hints.fluid.range, [90, 110]);   // 1000–1500 г, 2-е сутки
});
test('фаза I: таблица жидкости КП РК №185, границы весов', () => {
  assert.deepEqual(phaseIFluid({ birthWeight: 999, ga: 26, dayOfLife: 1 }), [80, 100]);
  assert.deepEqual(phaseIFluid({ birthWeight: 1000, ga: 26, dayOfLife: 1 }), [70, 90]);
  assert.deepEqual(phaseIFluid({ birthWeight: 1501, ga: 26, dayOfLife: 1 }), [60, 80]);
  assert.deepEqual(phaseIFluid({ birthWeight: 3000, ga: 39, dayOfLife: 1 }), [40, 60]);
  assert.equal(phaseIFluid({ birthWeight: 800, ga: 26, dayOfLife: 6 }), null);
});
test('строгая проверка ввода: рецепта нет, есть список ошибок', () => {
  const bad = [null, undefined, 5, [], { ...base, weightG: 0 }, { ...base, total: 0 }, { ...base, weightG: 'abc' }, { ...base, weightG: null }, { ...base, aa: true },
    { ...base, weightG: '0x320' }, { ...base, weightG: '8e2' }, { ...base, weightG: 'Infinity' }, { ...base, enteralMl: -1 }, { ...base, dol: 1.5 }, { ...base, dol: 0 },
    { ...base, fatHours: 25 }, { ...base, ga: 10 }, { ...base, milk: 'Выдуманная смесь' }, { ...base, access: 'какой-то' }, { ...base, glu40: 'yes' }, { ...base, infusions: {} }, { ...base, infusions: [null] }];
  for (const x of bad) { const r = calculate(x); assert.ok(r && r.errors && r.errors.length, JSON.stringify(x)); assert.equal(r.ml, undefined); assert.equal(r.clinicalReady, false); }
  assert.equal(calculate({ ...base, weightG: '1000,0' }).errors, undefined);        // запятая допустима
  assert.equal(calculate({ ...base, aa: '' }).errors, undefined);                    // пусто = по суткам
});
test('нет массы и жидкости — только просьба ввести, не ошибка данных', () => {
  const r = calculate({}); assert.equal(r.missing, true); assert.ok(r.errors.length);
});
test('справочник молока: 12 позиций, у каждой ккал/белок/жир/углеводы', () => {
  assert.equal(MILKS.length, 12); MILKS.forEach(m => { assert.equal(m.length, 5); assert.ok(m[1] > 0); });
});
test('1000 детей: сумма компонентов всегда равна объёму основного раствора', () => {
  let ok = 0;
  for (let j = 0; j < 1000; j++) {
    const r = calculate({ ...base, weightG: 500 + j * 4, dol: 1 + j % 12, total: 80 + j % 90, enteralMl: j % 30, drugs: (j % 7) });
    if (r && !r.error) { const s = r.ml.g10 + r.ml.g40 + r.ml.w + r.ml.aa + r.ml.ca + r.ml.na + r.ml.k + r.ml.mg; close(s, r.mainMl, 0.001); assert.ok(r.ml.g10 >= -1e-9); ok++; }
  }
  assert.ok(ok > 400);
});
const inf = (start, hours) => ({ start, hours, rate: 3, glucose: 10 });
test('почасовая СУГ (ЧатГПТ): последовательно и одновременно', () => {
  close(girTimeline(1, [inf(0, 12), inf(12, 12)]).peak, 5); close(girTimeline(1, [inf(0, 12), inf(0, 12)]).peak, 10);
  assert.equal(girTimeline(0, []), null);
});

// ---- Ревью ChatGPT 2026-12-09 ----
test('нормы КП РК относятся к парентеральному, суммарное поступление показано отдельно', () => {
  const r = calculate({ ...base, dol: 8, ga: 28, enteralMl: 80, total: 160 });          // много молока: парентеральный белок мал, суммарный — выше
  assert.ok(r.hints.protein.value < r.intake.prot);
  close(r.hints.protein.value, r.aaG / r.kg, 1e-9);
  close(r.hints.fat.value, r.fatG / r.kg, 1e-9);
  assert.equal(r.intake.norm, undefined);
});
test('расхождения с КП РК показаны отдельно и не меняют схему: 6-е сутки Аминовен 4 г/кг > 3,5', () => {
  const r = calculate({ ...base, dol: 6, ga: 28, enteralMl: 0, total: 140 });
  close(r.aaKg, 4); assert.ok(r.deviations.some(d => d.key === 'protein'));
  close(r.ml.aa, 40, 1e-9);                                                  // доза не урезана
});
test('Смофлипид 3,5 г/кг выше справочного лимита 3 г/кг — расхождение, а не блок', () => {
  const r = calculate({ ...base, dol: 5, enteralMl: 0, total: 140 });
  close(r.fatKg, 3.5); assert.ok(r.deviations.some(d => d.key === 'fatLabel')); assert.ok(!r.blocks.some(b => /Смофлипид/i.test(b)));
});
test('R04 граница: глюкоза ≤12,5% допустима, >12,5% — нет; осмолярность <900 допустима, ≥900 — нет', () => {
  const { needsCentral } = require('./core');
  assert.equal(needsCentral({ conc: 12.5, osm: 899 }), false);
  assert.equal(needsCentral({ conc: 12.5000001, osm: 899 }), true);
  assert.equal(needsCentral({ conc: 10, osm: 900 }), true);
  assert.equal(needsCentral({ conc: 10, osm: 901 }), true);
  assert.equal(needsCentral({ conc: 10, osm: 899.99 }), false);
});
test('осмолярность MgSO4: принято расчётное 2030 (решение врача), Excel 4065 хранится для сравнения', () => {
  const r = calculate({ ...base, dol: 5, mg: 0.2 });
  assert.ok(r.notes.some(s => s.includes('MgSO')));
  assert.equal(r.osm, r.osmLow);
  assert.equal(RULES.sol.osm.mg, 2030); assert.equal(RULES.sol.osmMgTheory, 2030); assert.equal(RULES.sol.osmMgExcel, 4065);
});
test('концентрации растворов привязаны к источникам; не сверенные с инструкцией перечислены', () => {
  const r = calculate({ ...base, dol: 5, na: 3, k: 2, mg: 0.2 });
  assert.ok(r.unverified.length >= 5);
  for (const p of Object.values(RULES.products)) assert.ok(p.source && p.status);
});
test('клинические блокировки: нет кальция, доступ не указан', () => {
  assert.ok(calculate({ ...base, ca: 0 }).blocks.some(s => s.includes('Кальций')));
  const { access, ...noAcc } = base; assert.ok(calculate(noAcc).blocks.some(s => s.includes('доступ')));
});
test('Ca + фосфат: блок; фосфат без подтверждённой концентрации тоже блок', () => {
  const r = calculate({ ...base, p: 0.5 });
  assert.ok(r.blocks.some(s => s.includes('Ca + P'))); assert.ok(r.blocks.some(s => s.includes('Фосфат')));
  assert.equal(r.ready, false);
  assert.equal(calculate(base).ready, true);
});
test('эталон 513 г: две инфузии с глюкозой и электролитами, объём и СУГ с ручной проверкой', () => {
  const inf = [{ name: 'Дофамин', rate: 0.3, hours: 24, glucose: 5, na: 0.154 }, { name: 'Антибиотик', rate: 0.2, hours: 24, glucose: 5, k: 0.1 }];
  const r = calculate({ weightG: 513, dol: 2, total: 100, enteralMl: 0, ga: 26, birthWeightG: 513, access: 'central', infusions: inf });
  close(r.drugs, 12, 1e-9); close(r.perDay, 51.3, 1e-9);
  close(r.medG, 0.6, 1e-9);                                                   // 0,5 мл/ч × 24 × 5% = 0,6 г
  close(r.girCarriers, 0.6 * 1000 / (0.513 * 1440), 1e-6);
  close(r.gir, r.girMain + r.girCarriers, 1e-9);
  close(r.ions.na, (0.3 * 24 * 0.154) / 0.513, 1e-9); close(r.ions.k, (0.2 * 24 * 0.1) / 0.513, 1e-9);
  const sum = r.ml.g10 + r.ml.g40 + r.ml.w + r.ml.aa + r.ml.ca + r.ml.na + r.ml.k + r.ml.mg;
  close(sum, r.mainMl, 1e-9); close(r.mainMl + r.ml.fat + r.drugs, r.ivMl, 1e-9);
});
test('целевая СУГ учитывает глюкозу носителей: основной раствор берёт остаток', () => {
  const inf = [{ name: 'Инфузия', rate: 1, hours: 24, glucose: 10 }];           // 2,4 г глюкозы в сутки
  const r = calculate({ ...base, total: 150, enteralMl: 0, gir: 6, glu40: true, infusions: inf });
  close(r.gir, 6, 1e-9); close(r.girCarriers, 2400 / 1440, 1e-9);
});
test('почасовой GIR: последовательные и перекрывающиеся инфузии', () => {
  const mk = (s1, s2) => calculate({ ...base, total: 150, enteralMl: 0, infusions: [{ rate: 0.5, hours: 12, glucose: 5, start: s1 }, { rate: 0.5, hours: 12, glucose: 5, start: s2 }] });
  const seq = mk(0, 12), over = mk(0, 0);
  assert.equal(seq.errors, undefined); close(seq.girTimeline.average, seq.gir, 1e-9);
  assert.ok(seq.peakActual < seq.peakUpper - 1e-9);
  close(over.peakActual, over.peakUpper, 1e-9); close(over.girTimeline.average, over.gir, 1e-9);
});
test('расписание GIR: неполное или выходящее за сутки — ошибка без рецепта', () => {
  for (const start of [null, 13, -1, 'abc']) { const r = calculate({ ...base, infusions: [{ rate: 0.5, hours: 12, glucose: 5, start }] }); assert.ok(r.errors.length); assert.equal(r.ml, undefined); }
  const mixed = calculate({ ...base, infusions: [{ rate: 0.5, hours: 12, glucose: 5, start: 0 }, { rate: 0.5, hours: 12, glucose: 5 }] });
  assert.ok(mixed.errors.length);
  const legacy = calculate({ ...base, infusions: [{ rate: 0.5, hours: 12, glucose: 5 }] });
  assert.equal(legacy.peakActual, null);                                       // без расписания реального пика не заявляем
});
test('перекрытие нескольких инфузий: эталон 513 г, три носителя (независимый расчёт)', () => {
  const r = girTimeline(0.513, [{ rate: 1.2, glucose: 10, start: 0, hours: 8 }, { rate: 0.6, glucose: 5, start: 4, hours: 8 }, { rate: 0.3, glucose: 20, start: 6, hours: 2 }]);
  const exp = [120, 150, 210, 30, 0].map(mg => mg / (0.513 * 60));
  r.segments.forEach((s, i) => close(s.gir, exp[i], 1e-9)); close(r.peak, 210 / (0.513 * 60), 1e-9);
});
test('все медицинские константы лежат в rules.js: в core.js нет «магических» чисел растворов', () => {
  const src = require('node:fs').readFileSync(require('node:path').join(__dirname, 'core.js'), 'utf8');
  for (const bad of ['1.711', '0.537', '4065', '9.3', '885', '12.5', '900', '[40, 60]']) assert.ok(!src.includes(bad), bad);
});
// ---- R25–R29 (ревью 4620e20) ----
test('R25: молярные массы глюкозы и электролитов лежат в rules.js, значения прежние', () => {
  const src = require('node:fs').readFileSync(require('node:path').join(__dirname, 'core.js'), 'utf8');
  for (const bad of ['39.098', '22.99', '40.078', '24.305', '35.45', '/ 180']) assert.ok(!src.includes(bad), bad);
  assert.equal(RULES.sol.glucoseMolarMass, 180); assert.deepEqual(RULES.atomic, { k: 39.098, na: 22.99, ca: 40.078, mg: 24.305, cl: 35.45 });
});
test('R26: рабочее 2030 снимает порог 900, но доступ помечен неподтверждённым; чувствительный расчёт на 4065 сохранён', () => {
  const r = calculate({ weightG: 1000, dol: 4, ga: 28, birthWeightG: 1000, total: 60, enteralMl: 0, access: 'peripheral', mg: 0.5, na: 2, k: 1 });
  assert.equal(r.error, undefined); assert.ok(r.osm < 900 && r.osmHigh >= 900); assert.equal(r.peripheralUncertain, true);
  assert.equal(r.blocks.some((b) => b.includes('центральный')), false);   // рабочее значение блок не ставит
  assert.ok(r.notes.some((n) => n.includes('Периферический доступ не подтверждён')));
  const c = calculate({ weightG: 1000, dol: 4, ga: 28, birthWeightG: 1000, total: 60, enteralMl: 0, access: 'central', mg: 0.5, na: 2, k: 1 });
  assert.equal(c.peripheralUncertain, false);
  const n = calculate({ weightG: 1000, dol: 4, ga: 28, birthWeightG: 1000, total: 60, enteralMl: 0, access: 'peripheral' });
  assert.equal(n.peripheralUncertain, false);   // без Mg неопределённости нет
});
test('R27: nutrients помечает неполные показатели, если состав носителей неизвестен', () => {
  const ok = calculate(base); assert.equal(ok.nutrients.incomplete.k, false); assert.equal(ok.nutrients.incomplete.kcal, false);
  const d = calculate({ ...base, drugs: 5 });
  for (const k of ['kcal', 'carb', 'k', 'na', 'ca', 'mg', 'cl']) assert.equal(d.nutrients.incomplete[k], true, k);
  assert.ok(d.nutrients.incomplete.reasons.some((x) => x.includes('без состава')));
  assert.equal(d.nutrients.incomplete.prot, false);
});
test('R28: у фосфата явно instructionVerified:false, блокировка Ca/P сохранена', () => {
  assert.equal(RULES.products.p.concentration.instructionVerified, false);
  const r = calculate({ ...base, p: 1 }); assert.ok(r.blocks.some((b) => b.includes('Фосфат')) && r.blocks.some((b) => b.includes('Ca + P')));
});
test('R29: расхождения с инструкциями РК внесены в реестр и показываются, схема не менялась', () => {
  assert.equal(RULES.labelDiscrepancies.length, 4); assert.ok(RULES.labelNote.includes('фармацевт'));
  assert.equal(RULES.scheme.ceil.aa, 4); assert.equal(RULES.scheme.ceil.fat, 3.5); assert.equal(RULES.fatRateMaxGKgH, 0.15);
  const r = calculate({ ...base, dol: 8, ga: 28, fatHours: 24 });
  assert.ok(r.deviations.some((d) => d.key === 'aaLabel'));      // 4 г/кг > 2,5 недоношенным
  assert.ok(r.deviations.some((d) => d.key === 'fatLabel'));     // 3,5 > 3
  assert.ok(r.deviations.some((d) => d.key === 'fatRateLabel'));   // 3,5/24 = 0,146 > 0,125 г/кг/ч
  const slow = calculate({ ...base, dol: 2, fatHours: 24 }); assert.equal(slow.deviations.some((d) => d.key === 'fatRateLabel'), false);
  const t = calculate({ ...base, dol: 8, ga: 39 }); assert.equal(t.deviations.some((d) => d.key === 'aaLabel'), false);
});
test('R26 доп.: обе оценки осмолярности и неподтверждённый доступ попадают в плашку печати', () => {
  const r = calculate({ weightG: 1000, dol: 4, ga: 28, birthWeightG: 1000, total: 60, enteralMl: 0, access: 'peripheral', mg: 0.5, na: 2, k: 1 });
  const w = r.printWarnings.join(' '); assert.ok(w.includes('Периферический доступ не подтверждён') && w.includes('2030') && w.includes('4065'));
  const html = require('node:fs').readFileSync(require('node:path').join(__dirname, 'ui.html'), 'utf8'); assert.ok(/printWarnings[^\n]*class="rp"/.test(html) && !html.includes('ИССЛЕДОВАТЕЛЬСКАЯ ПЕЧАТЬ') && html.includes('Осмолярность основного раствора:.*$'));   // строка про осмолярность в печать не выводится (решение врача 09.12.2026)   // предупреждения печати остаются, общая плашка «исследовательская печать» убрана по решению врача 09.12.2026
  assert.deepEqual(calculate(base).printWarnings, []);
});
test('R27 доп.: энтеральный объём без молока помечает энтеральные показатели неполными', () => {
  const r = calculate({ ...base, milk: undefined });
  for (const k of ['kcal', 'prot', 'fat', 'carb', 'k', 'na', 'ca', 'mg', 'cl']) assert.equal(r.nutrients.incomplete[k], true, k);
  assert.ok(r.nutrients.incomplete.reasons.some((x) => x.includes('без указания молока')));
  const z = calculate({ ...base, milk: undefined, enteralMl: 0 }); assert.equal(z.nutrients.incomplete.prot, false);
});
test('Аминовен: скорость 0,1 г/кг/ч из инструкции — отклонение, доза по схеме не меняется', () => {
  assert.ok(RULES.labelDiscrepancies.some((d) => d.key === 'aaRate')); assert.equal(RULES.labelLimits.aminovenMaxRateGKgH, 0.1);
  const r = calculate({ ...base, dol: 8 }); assert.ok(r.deviations.some((d) => d.key === 'aaRateLabel')); assert.equal(r.aaKg, 4);
  assert.equal(calculate({ ...base, dol: 1, enteralMl: 0 }).deviations.some((d) => d.key === 'aaRateLabel'), false);
});
test('clinicalReady всегда false: ни успешный расчёт, ни ошибка, ни блокировка его не снимают', () => {
  for (const x of [base, { ...base, ca: 0 }, { ...base, weightG: 0 }, { ...base, total: 20, enteralMl: 0 }, {}]) assert.equal(calculate(x).clinicalReady, false);
  assert.equal(calculate(base).ready, true);          // ready — только «нет блокировок», это не клиническая готовность
});

test('ручная правка в мл: строка берётся как ввёл врач, глюкоза пересчитывается из остатка', () => {
  const a = calculate(base), b = calculate({ ...base, mlAa: 12, mlFat: 6, mlCa: 1.5 });
  assert.equal(b.ml.aa, 12); assert.equal(b.ml.fat, 6); assert.equal(b.ml.ca, 1.5);
  close(b.ml.g10 + b.ml.w + b.ml.g40, a.ml.g10 + a.ml.w + a.ml.g40 + (a.ml.aa - 12) + (a.ml.fat - 6) + (a.ml.ca - 1.5), 1e-6);
  assert.ok(b.notes.some((s) => s.includes('вручную')));
  assert.deepEqual(b.manual.sort(), ['aa', 'ca', 'fat']);
  close(b.fatKg, 6 * 0.2 / 1, 1e-9); close(b.hints.fat.value, 1.2, 1e-9);           // жиры для подсказок и бланка — из ручных мл
  const sk = calculate({ ...base, total: 160, enteralMl: 120, mlAa: 5 });                          // молоко почти покрыло белок, но врач назначил
  assert.ok(!sk.notes.some((s) => s.startsWith('Белок парентерально не назначен'))); assert.equal(sk.ml.aa, 5); assert.ok(sk.hints.protein);
});
test('ручная правка: Na/K/Mg в мл ставятся и в 1–3-и сутки (решение врача), пустое = авто', () => {
  const r = calculate({ ...base, dol: 2, mlNa: 1, mlK: '' });
  assert.equal(r.ml.na, 1); assert.equal(r.ml.k, 0);
});
test('ручная правка: некорректное значение — ошибка, расчёта нет', () => {
  for (const v of ['abc', -1, null, '1e3']) assert.ok(calculate({ ...base, mlAa: v }).errors);
});

// Регрессии ревью ChatGPT по SHA 0c08e9c (R01–R07 и дополнительные пункты).
const Z = { na: 0, k: 0, ca: 0, mg: 0 };                       // явный нулевой состав инфузии
const finiteDeep = (x) => typeof x === 'number' ? Number.isFinite(x) : x && typeof x === 'object' ? Object.values(x).every(finiteDeep) : true;
test('R01 переполнение: Na 1e308 в двух инфузиях — ошибка, расчёта и печати нет', () => {
  const r = calculate({ ...base, infusions: [{ rate: 1, hours: 2, glucose: 0, ...Z, na: 1e308 }, { rate: 1, hours: 2, glucose: 0, ...Z, na: 1e308 }] });
  assert.ok(r.errors); assert.equal(r.ready, false);
  for (const v of [1e6, 1e308]) assert.ok(calculate({ ...base, infusions: [{ rate: v, hours: 1, glucose: 0, ...Z }] }).errors);
});
test('R01 все числа результата конечны (успешные расчёты)', () => {
  for (const x of [base, { ...base, dol: 6, na: 3, k: 2, mg: 0.3 }, { ...base, gir: 6, glu40: true, infusions: [{ rate: 0.5, hours: 6, glucose: 10, ...Z }] }]) {
    const r = calculate(x); assert.equal(r.errors, undefined); assert.ok(finiteDeep(r)); }
});
test('R02 глюкоза 40% не используется без разрешения; недостижимая СУГ — сообщение', () => {
  const r = calculate({ ...base, glu10: false, glu40: false, gir: 3 });
  assert.ok(r.error); assert.equal((r.ml || {}).g40 || 0, 0);
  const a = calculate({ ...base, gir: 12 });                                // 10% без 40% не дотягивает
  assert.equal(a.ml.g40, 0); assert.ok(a.notes.some((t) => t.includes('недостижима')));
  const b = calculate({ ...base, gir: 12, glu40: true }); assert.ok(b.ml.g40 > 0);
});
test('R03 скорость жиров > 0,15 г/кг/ч блокирует лист; суточная доза схемы не меняется', () => {
  const r = calculate({ ...base, fatHours: 1 });
  assert.equal(r.ready, false); assert.ok(r.blocks.some((t) => t.includes('жиров'))); assert.equal(r.fatKg, fatByDay(2) - 0.28);
  assert.equal(calculate({ ...base, fatHours: 24 }).ready, true);
});
test('R04 периферический доступ: осмолярность ≥900 блокирует', () => {
  const { needsCentral } = require('./core');
  assert.equal(needsCentral({ conc: 5, osm: 900 }), true);
});
test('R05 инфузия дольше 24 ч — ошибка и без расписания', () => {
  assert.ok(calculate({ ...base, infusions: [{ rate: 0.5, hours: 48, glucose: 0, ...Z }] }).errors);
  assert.ok(calculate({ ...base, infusions: [{ rate: 0.5, hours: 12, start: 13, glucose: 0, ...Z }] }).errors);
  assert.equal(calculate({ ...base, infusions: [{ rate: 0.5, hours: 24, glucose: 0, ...Z }] }).errors, undefined);
});
test('R06 энтеральный объём без выбранного молока блокирует; при 0 мл молоко не нужно', () => {
  const r = calculate({ ...base, milk: '' }); assert.equal(r.ready, false); assert.ok(r.blocks.some((t) => t.includes('молок')));
  assert.equal(calculate({ ...base, milk: '', enteralMl: 0 }).ready, true);
});
test('R07 готовность разделена: математика / исследовательская печать / клинический допуск', () => {
  const r = calculate(base);
  assert.equal(r.mathReady, true); assert.equal(r.researchPrintReady, true); assert.equal(r.clinicalReady, false);
  assert.ok(r.unverifiedUsed.includes('Аминовен 10%') && r.unverifiedUsed.includes('Глюкоза 10%'));
  assert.ok(!r.unverifiedUsed.includes('MgSO₄ 25%'));                       // Mg не назначен — не в списке
  assert.ok(calculate({ ...base, dol: 6, mg: 0.3 }).unverifiedUsed.includes('MgSO₄ 25%'));
  const b = calculate({ ...base, ca: 0 }); assert.equal(b.mathReady, true); assert.equal(b.researchPrintReady, false);
});
test('доп.: неизвестный состав инфузии не считается нулём — блок; препараты без состава — в списке неподтверждённого', () => {
  const r = calculate({ ...base, infusions: [{ rate: 0.5, hours: 4, glucose: 5 }] });
  assert.equal(r.ready, false); assert.ok(r.blocks.some((t) => t.includes('состав')));
  assert.equal(calculate({ ...base, infusions: [{ rate: 0.5, hours: 4, glucose: 5, ...Z }] }).ready, true);
  assert.ok(calculate({ ...base, drugs: 3 }).unverifiedUsed.some((t) => t.includes('Препараты')));
});
test('доп.: противоионы — хлор из NaCl и KCl считается', () => {
  const r = calculate({ ...base, dol: 6, na: 3, k: 2 }); close(r.ions.cl, 5, 1e-9);
});
test('доп.: MgSO₄ 2030 названо расчётным, не подтверждённым листком', () => {
  const r = calculate({ ...base, dol: 6, mg: 0.3 }); assert.ok(r.notes.some((t) => t.includes('2030') && t.includes('не подтвержд') && t.includes('расчётн')));
});

// Лист назначений = копия листа PRINT Excel; мониторинг без writing-mode (iPhone).
const { printCells, printAllowed } = require('./print-fill');
const { PRINT_GRID_HTML } = require('./print-grid');
const { MON_GRID_HTML } = require('./monitor-grid');
const demo = { date: '2026-12-09', name: 'Тестовая', card: 'Э-403', bd: '2026-12-08', ga: 30, bw: 1600, weight: 1530, weightG: 1530, birthWeightG: 1600, dol: 2, total: 150, enteralMl: 46, milk: 'Гр.молоко', access: 'central' };
const num = (s) => Number(String(s).replace(',', '.'));
test('лист назначений: каждое значение попадает в существующую формульную ячейку PRINT', () => {
  const heavy = { ...demo, dol: 5, na: 3, k: 2, mg: 0.3, glu40: true, infusions: [{ name: 'a', rate: 1, hours: 2, glucose: 5, mg: 0.1 }, { name: 'b', rate: 1, hours: 2, na: 0.1 }, { name: 'c', rate: 1, hours: 2 }] };
  for (const x of [demo, heavy]) { const r = calculate(x); assert.equal(r.error, undefined); const { cells } = printCells(x, r);
  const coords = new Set([...PRINT_GRID_HTML.matchAll(/data-c="([A-Z]+\d+)"/g)].map((m) => m[1]));
  assert.ok(coords.size > 300);
  for (const k of Object.keys(cells)) assert.ok(coords.has(k), 'нет формульной ячейки ' + k);
  for (const v of Object.values(cells)) assert.doesNotMatch(v, /NaN|undefined|Infinity|null/); }
});
test('лист назначений: «Получено» = назначенный объём, на кг = мл/кг; СУГ и осмолярность из расчёта', () => {
  const r = calculate(demo), { cells: c } = printCells(demo, r);
  assert.equal(num(c.AP13), Math.round(r.perDay)); assert.equal(num(c.AP15), 150);
  close(num(c.BD33), r.gir, 0.006); assert.equal(num(c.BD35), Math.round(r.osm));
  assert.equal(c.AG8, 'Вода и электролиты'); assert.equal(c.AG9, 'Aminoveni'); assert.equal(c.AG10, 'Smoflipidi 20%');
  assert.equal(c.AI24, 'центральная линия'); assert.equal(c.AG18, '9:00'); assert.equal(c.AM19, '0:00'); close(num(c.AI18), 46 / 8, 0.006);
  close(num(c.AW37), r.ml.fat, 0.06); close(num(c.BJ25), r.mainMl, 0.06);
});
test('лист назначений: больше пяти инфузий не помещаются — overflow', () => {
  const one = { name: 'Тест', rate: 0.5, hours: 2, glucose: 5, na: 0, k: 0, ca: 0, mg: 0 };
  assert.equal(printCells(demo, calculate({ ...demo, infusions: [one, one, one] })).overflow, false);
  assert.equal(printCells(demo, calculate({ ...demo, infusions: [one, one, one, one, one] })).overflow, false);
  assert.equal(printCells(demo, calculate({ ...demo, infusions: [one, one, one, one, one, one] })).overflow, true);
});
test('доп.: старт и дробная длительность инфузии переносятся в лист', () => {
  const x = { ...demo, infusions: [{ name: 'Тест', rate: 0.5, hours: 2.5, start: 3.5, glucose: 0, ...Z }] }, { cells: c } = printCells(x, calculate(x));
  assert.match(c.AQ33, /2,5/); assert.match(c.AN33, /3,5/);
});
test('доп.: позднее начало кормления — часы в листе с заданного времени', () => {
  const x = { ...demo, feedStart: 15 }, r = calculate(x), { cells: c } = printCells(x, r);
  assert.equal(r.feedStart, 15); assert.equal(c.AL17, '15:00'); assert.equal(c.AG18, '9:00'); assert.equal(c.AG20, '15:00'); assert.equal(c.AM21, '6:00');
});
test('доп.: округление объёмов при ЭНМТ 513 г — малые объёмы не печатаются нулём, сумма сходится', () => {
  const x = { ...demo, weight: 513, weightG: 513, bw: 520, birthWeightG: 520, dol: 6, total: 140, enteralMl: 10, na: 2, k: 1, mg: 0.2 }, r = calculate(x), { cells: c } = printCells(x, r);
  assert.equal(r.error, undefined);
  for (const k of ['AW27', 'AW28', 'AW29', 'AW30']) assert.ok(num(c[k]) > 0, k + '=' + c[k]);
  const sum = ['AW24', 'AW25', 'AW26', 'AW27', 'AW28', 'AW29', 'AW30'].reduce((s, k) => s + (c[k] ? num(c[k]) : 0), 0);
  assert.ok(Math.abs(sum - r.mainMl) <= 0.05, sum + ' vs ' + r.mainMl);
});
test('печать разрешена только без блокировок и без переполнения бланка', () => {
  const one = { name: 'Тест', rate: 0.5, hours: 2, glucose: 5, na: 0, k: 0, ca: 0, mg: 0 }, ok = calculate(demo), six = calculate({ ...demo, infusions: [one, one, one, one, one, one] });
  assert.equal(printAllowed(ok, printCells(demo, ok)), true);
  assert.equal(printAllowed(six, printCells(demo, six)), false);
  const blk = calculate({ ...demo, access: 'unknown' }); assert.equal(printAllowed(blk, printCells(demo, blk)), false);
  assert.equal(printAllowed(calculate({}), null), false);
});
test('мониторинг и лист: повёрнутый текст без writing-mode (на iPhone был зеркальным)', () => {
  for (const g of [MON_GRID_HTML, PRINT_GRID_HTML]) { assert.doesNotMatch(g, /writing-mode/); assert.match(g, /class="rot"[^>]*><span class="rv">/); }
  assert.match(MON_GRID_HTML, /<span class="rv">10:00<\/span>/);
});

// ---- Рецензия ChatGPT по SHA 3a66473: R08–R13 ----
test('R08: недостижимая целевая СУГ (12 на глюкозе 10%) блокирует печать, пока врач не подтвердит расхождение', () => {
  const r = calculate({ ...base, gir: 12 });
  assert.equal(r.error, undefined); close(r.gir, 4.336, 0.001);
  assert.ok(r.blocks.some((s) => s.includes('СУГ')), 'нет блокировки'); assert.equal(r.researchPrintReady, false);
  const a = calculate({ ...base, gir: 12, girAccept: true });
  assert.ok(!a.blocks.some((s) => s.includes('СУГ'))); assert.ok(a.notes.some((s) => s.includes('подтвердил')));
});
test('R08: носители уже дают СУГ выше целевой (1 против 1,667) — блокировка; совпадение целевой — нет блокировки', () => {
  const carrier = { name: 'Носитель', rate: 1, hours: 24, glucose: 10, ...Z };
  const hi = calculate({ ...base, gir: 1, infusions: [carrier] });
  assert.ok(hi.blocks.some((s) => s.includes('СУГ')), 'нет блокировки'); close(hi.gir, 1.667, 0.001);
  assert.ok(!calculate({ ...base, gir: 5, glu40: true }).blocks.some((s) => s.includes('СУГ')));
  assert.ok(!calculate(base).blocks.some((s) => s.includes('СУГ')));
});
test('R09: кормление с 15:00 при окне 09:00–09:00 — первые два кормления нулевые, объём на оставшиеся шесть', () => {
  const x = { ...demo, feedStart: 15 }, r = calculate(x), { cells: c } = printCells(x, r);
  assert.equal(r.feedSlots.length, 8); assert.deepEqual(r.feedSlots.map((s) => s.ml > 0), [false, false, true, true, true, true, true, true]);
  close(r.feedSlots.reduce((s, q) => s + q.ml, 0), 46, 1e-9);
  assert.equal(c.AG18, '9:00'); assert.equal(num(c.AI18), 0); assert.equal(c.AG19, '12:00'); assert.equal(num(c.AI19), 0);
  assert.equal(c.AG20, '15:00'); close(num(c.AI20), 46 / 6, 0.01); assert.equal(c.AL17, '15:00');
  assert.equal(calculate(demo).feedSlots.filter((s) => s.ml > 0).length, 8);
});
test('R09: начало кормления вне сетки 3 ч (14:00) — блокировка', () => {
  assert.ok(calculate({ ...demo, feedStart: 14 }).blocks.some((s) => s.includes('кормлен')));
});
test('R10: ЭНМТ 513 г — NaCl 0,004 мл и скорость 0,004 мл/ч печатаются ненулевыми', () => {
  const x = { ...demo, weight: 513, weightG: 513, bw: 520, birthWeightG: 520, dol: 6, total: 140, enteralMl: 10, mlNa: 0.004, infusions: [{ name: 'Микро', rate: 0.004, hours: 24, glucose: 0, ...Z }] };
  const r = calculate(x), pc = printCells(x, r);
  assert.equal(r.error, undefined); assert.equal(pc.cells.AW28, '0,004'); assert.equal(pc.cells.AZ33, '0,004'); assert.equal(pc.lost.length, 0);
  assert.equal(printAllowed(r, pc), true);
});
test('R10: значение, которое нельзя показать с доступной точностью, блокирует печать', () => {
  const x = { ...demo, dol: 6, mlNa: 0.00004 }, r = calculate(x), pc = printCells(x, r);
  assert.ok(pc.lost.length > 0); assert.equal(printAllowed(r, pc), false);
});
test('R11: носитель с Na 0,154 ммоль/мл без хлора — неполный учёт хлора обозначен; с указанным Cl — учтён', () => {
  const car = { name: 'Носитель', rate: 1, hours: 4, glucose: 0, na: 0.154, k: 0, ca: 0, mg: 0 };
  const a = calculate({ ...base, infusions: [car] });
  assert.equal(a.incomplete.chloride, true); close(a.ions.cl, 0, 1e-9); close(a.ions.na, 0.616, 0.001);
  assert.ok(a.notes.some((s) => s.includes('Хлор'))); assert.ok(a.unverifiedUsed.some((s) => /хлор/i.test(s)));
  const b = calculate({ ...base, infusions: [{ ...car, cl: 0.154 }] });
  assert.equal(b.incomplete.chloride, false); close(b.ions.cl, 0.616, 0.001);
  assert.equal(calculate(base).incomplete.chloride, false);
});
test('R12: периферический доступ — проверка каждой инфузии (глюкоза 40%, осмолярность)', () => {
  const g40 = { name: 'Глюкоза 40%', rate: 1, hours: 2, glucose: 40, ...Z };
  const p = calculate({ ...base, access: 'peripheral', infusions: [g40] });
  assert.ok(p.blocks.some((s) => s.includes('Инфузия 1') && /периферич/i.test(s)), 'нет блокировки инфузии'); assert.equal(p.researchPrintReady, false);
  assert.ok(!calculate({ ...base, access: 'central', infusions: [g40] }).blocks.some((s) => s.includes('Инфузия 1')));
  assert.ok(calculate({ ...base, access: 'peripheral', infusions: [{ ...g40, glucose: 0, osm: 1200 }] }).blocks.some((s) => s.includes('Инфузия 1')));
  const ok = calculate({ ...base, access: 'peripheral', infusions: [{ ...g40, glucose: 5, osm: 300 }] });
  assert.ok(!ok.blocks.some((s) => s.includes('Инфузия 1')));
  const unk = calculate({ ...base, access: 'peripheral', infusions: [{ ...g40, glucose: 5 }] });
  assert.ok(unk.blocks.some((s) => /осмолярност/i.test(s)), 'неизвестная осмолярность должна блокировать');
});
test('R13: препараты без состава (поле drugs) — неполнота СУГ и электролитов обозначена, clinicalReady false', () => {
  const r = calculate({ ...base, drugs: 10 });
  assert.equal(r.incomplete.gir, true); assert.equal(r.incomplete.electrolytes, true); assert.equal(r.clinicalReady, false);
  assert.ok(r.notes.some((s) => s.includes('не учтен'))); assert.ok(r.unverifiedUsed.length > 0);
  const n = calculate(base); assert.equal(n.incomplete.gir, false); assert.equal(n.incomplete.electrolytes, false);
});

// ---- Рецензия ChatGPT по SHA 542a71d: R14–R19 ----
const periph = (inf) => calculate({ ...base, access: 'peripheral', infusions: [{ name: 'Н', rate: 1, hours: 2, ...Z, ...inf }] });
const hasBlk = (r, re) => r.blocks.some((s) => re.test(s));
test('R14: осмолярность глюкозы 10% — порядок 505–555 мОсм/л (г/100 мл × 10 × 1000 / молярная масса)', () => {
  assert.ok(hasBlk(periph({ glucose: 10, osm: 400 }), /противореч/i), '400 < 505: противоречие');
  assert.ok(!hasBlk(periph({ glucose: 10, osm: 520 }), /противореч|осмолярност/i), '520 допустимо');
});
test('R14: известный Cl входит в нижнюю оценку осмолярности', () => {
  assert.ok(hasBlk(periph({ na: 0.5, cl: 0.5, osm: 300 }), /противореч/i));
  assert.ok(!hasBlk(periph({ na: 0.15, cl: 0.15, osm: 320 }), /противореч|осмолярност/i));
});
test('R15: неизвестная осмолярность периферической инфузии блокирует; при центральном доступе — нет', () => {
  assert.ok(hasBlk(periph({ glucose: 5 }), /осмолярност/i)); assert.equal(periph({ glucose: 5 }).researchPrintReady, false);
  assert.ok(!calculate({ ...base, access: 'central', infusions: [{ name: 'Н', rate: 1, hours: 2, ...Z, glucose: 5 }] }).blocks.some((s) => /осмолярност/i.test(s)));
});
test('R15: osm: 0 при ненулевых глюкозе и электролитах — противоречие (любой доступ)', () => {
  const inf = [{ name: 'Н', rate: 1, hours: 2, glucose: 10, na: 1, k: 0, ca: 0, mg: 0, cl: 1, osm: 0 }];
  for (const access of ['peripheral', 'central']) assert.ok(calculate({ ...base, access, infusions: inf }).blocks.some((s) => /противореч/i.test(s)), access);
});
test('R16: хлор носителя входит в итоговый хлор печатной таблицы (BJ13), ядро и печать согласованы', () => {
  const x = { ...demo, weight: 1000, weightG: 1000, infusions: [{ name: 'Н', rate: 1, hours: 4, glucose: 0, na: 0.154, k: 0, ca: 0, mg: 0, cl: 0.154 }] };
  const r = calculate(x), { cells: c } = printCells(x, r);
  close(r.ions.cl, 0.616, 0.001); close(num(c.BJ13), r.ions.cl * r.kg, 0.06); assert.ok(num(c.BJ13) > 0.5);
});
test('R17: 0,0051 мл печатается с допустимой относительной погрешностью, значение ≤1e-9 блокирует печать', () => {
  const x = { ...demo, dol: 6, mlNa: 0.0051 }, pc = printCells(x, calculate(x));
  assert.ok(Math.abs(num(pc.cells.AW28) - 0.0051) / 0.0051 <= RULES.print.relTol, pc.cells.AW28); assert.equal(pc.lost.length, 0);
  const y = { ...demo, dol: 6, mlNa: 5e-10 }, ry = calculate(y), py = printCells(y, ry);
  assert.ok(py.lost.length > 0); assert.equal(printAllowed(ry, py), false);
});
test('R17: обычные объёмы не блокируются и не меняют вид (демо-ребёнок печатается)', () => {
  const r = calculate(demo), pc = printCells(demo, r); assert.equal(pc.lost.length, 0); assert.equal(printAllowed(r, pc), true);
});
test('R18: сумма напечатанных кормлений точно равна напечатанному суточному объёму (10 мл на 6 кормлений)', () => {
  const x = { ...demo, enteralMl: 10, feedStart: 15 }, { cells: c } = printCells(x, calculate(x));
  const sum = ['AI', 'AO'].flatMap((col) => [18, 19, 20, 21].map((rw) => num(c[col + rw] || 0))).reduce((s, v) => s + v, 0);
  assert.equal(Math.round(sum * 1e6), Math.round(num(c.BD20) * 1e6)); assert.equal(num(c.BD20), 10);
});
test('R19: подтверждённое расхождение СУГ переносится в результат: целевая, фактическая', () => {
  const r = calculate({ ...base, gir: 12, girAccept: true });
  assert.equal(r.girConfirmed.target, 12); close(r.girConfirmed.actual, 4.336, 0.001); assert.equal(calculate({ ...base, gir: 12 }).girConfirmed, null);
});

// ---- Рецензия ChatGPT по SHA 21166fb: R20–R23 ----
test('R20: скорость липидов после округления печатной скорости не превышает 0,15 г/кг/ч', () => {
  const hrs = 3.5 / 0.15, lim = RULES.fatRateMaxGKgH + 1e-6;
  const x = { ...demo, weight: 530, weightG: 530, bw: 540, birthWeightG: 540, dol: 5, total: 140, enteralMl: 0, milk: '', fatHours: hrs };
  const r = calculate(x), pc = printCells(x, r);
  assert.equal(r.error, undefined); close(r.rateFat, 0.3975, 0.0001);
  if (printAllowed(r, pc)) assert.ok(num(pc.cells.AZ37) * RULES.sol.fat / r.kg <= lim, 'напечатано ' + pc.cells.AZ37);
  for (let w = 500; w <= 1500; w += 37) {
    const y = { ...x, weight: w, weightG: w }, ry = calculate(y), py = printCells(y, ry);
    if (ry.error || !printAllowed(ry, py)) continue;
    assert.ok(num(py.cells.AZ37) * RULES.sol.fat / ry.kg <= lim, `${w} г: напечатано ${py.cells.AZ37}`);
  }
  assert.equal(printAllowed(r, pc), true, 'допустимый случай должен печататься с достаточными знаками');
});
test('R21: каждое напечатанное кормление в допуске, сумма точна; иначе печать заблокирована', () => {
  const slots = (c) => ['AI', 'AO'].flatMap((col) => [18, 19, 20, 21].map((rw) => num(c[col + rw] || 0)));
  const x = { ...demo, enteralMl: 0.2 }, r = calculate(x), pc = printCells(x, r), v = slots(pc.cells);
  assert.equal(Math.round(v.reduce((s, q) => s + q, 0) * 1e6), 200000);
  for (const q of v) assert.ok(Math.abs(q - 0.025) / 0.025 <= RULES.print.relTol, 'слот ' + q);
  const y = { ...demo, enteralMl: 0.0004 }, ry = calculate(y), py = printCells(y, ry);
  assert.equal(printAllowed(ry, py), false);
});
test('R22: препараты без состава (drugs) при периферическом доступе — замечание, печать открыта (решение врача 22.12.2026)', () => {
  const o = { ...base, access: 'peripheral' }, a = calculate(o), p = calculate({ ...o, drugs: 10 }), hit = (r) => r.warn.some((s) => /осмолярность препаратов/.test(s));
  assert.ok(hit(p)); assert.ok(!hit(a)); assert.deepEqual(p.blocks, a.blocks);
  assert.ok(!hit(calculate({ ...base, access: 'central', drugs: 10 })));
  // настоящие превышения по-прежнему закрывают печать
  assert.ok(calculate({ ...o, infusions: [{ name: 'Г15', rate: 1, hours: 24, glucose: 15, na: 0, k: 0, ca: 0, mg: 0, cl: 0, osm: 950 }] }).blocks.length >= 2);
});
test('R23: вкладки «Правила» нет (решение врача 12.12.2026), устаревшей записи «осмолярность >» тоже', () => {
  const ui = require('node:fs').readFileSync(__dirname + '/ui.html', 'utf8');
  assert.doesNotMatch(ui, /осмолярность &gt; \$\{RULES\.peripheral\.osmMax\}/);
  assert.doesNotMatch(ui, /tab-rules|view-rules|rulesRender|rulesbox|data-g="rules"/);
});
// ---- Рецензия ChatGPT по SHA 0b30018: R24 ----
test('R24: каждое напечатанное кормление сравнивается с расчётным (контрпример 0,0314 мл), сумма точна', () => {
  const sl = (c) => ['AI', 'AO'].flatMap((col) => [18, 19, 20, 21].map((rw) => num(c[col + rw] || 0)));
  let checked = 0, blocked = 0;
  for (let k = 1; k <= 3000; k++) {
    const ent = k / 10000 * 3 + 0.0001 * (k % 7), x = { ...demo, enteralMl: ent }, r = calculate(x), pc = printCells(x, r);
    if (r.error) continue;
    if (!printAllowed(r, pc)) { blocked++; continue; }
    const v = sl(pc.cells), per = r.feedSlots.filter((q) => q.ml > 0).map((q) => q.ml);
    assert.equal(Math.round(v.reduce((s, q) => s + q, 0) * 1e6), Math.round(num(pc.cells.BD20) * 1e6), 'сумма при ' + ent);
    v.filter((q) => q > 0).forEach((q, i) => assert.ok(Math.abs(q - per[i]) / per[i] <= RULES.print.relTol + 1e-9, `${ent}: ${q} против ${per[i]}`)); checked++;
  }
  assert.ok(checked > 1000, 'проверено ' + checked);
  const x = { ...demo, enteralMl: 0.0314 }, pc = printCells(x, calculate(x)); assert.ok(pc.cells.AI18 === undefined || num(pc.cells.AI18) > 0);
});
test('раздельный учёт: энтерально + парентерально = всего', () => {
  const x = { ...base, weightG: 1000, dol: 5, total: 140, enteralMl: 50, milk: 'PRE NAN', aa: 3, fat: 2, ca: 2, na: 3, k: 2, mg: 0.3, gir: 5 }, r = calculate(x), n = r.nutrients;
  assert.equal(r.error, undefined);
  close(n.enteral.k, 96 * 0.5 / 39.098, 1e-9); close(n.enteral.na, 34 * 0.5 / 22.99, 1e-9); close(n.enteral.ca, 99 * 0.5 / 40.078, 1e-9); close(n.enteral.mg, 8.3 * 0.5 / 24.305, 1e-9); close(n.enteral.cl, 51 * 0.5 / 35.45, 1e-9);
  close(n.enteral.prot, 2.3 * 0.5, 1e-9); close(n.enteral.fat, 4.2 * 0.5, 1e-9); close(n.enteral.kcal, 40, 1e-9);
  close(n.parenteral.k, 2, 1e-9); close(n.parenteral.na, 3, 1e-9); close(n.parenteral.mg, 0.3, 1e-9); close(n.parenteral.cl, 5, 1e-9); close(n.parenteral.ca, 2 * 0.2321, 1e-9); close(n.parenteral.fat, 0, 1e-9);   // D1: Смофлипид = цель 2 − жир молока 2,1 = 0 (не ниже нуля)
  for (const k of Object.keys(n.enteral)) close(n.total[k], n.enteral[k] + n.parenteral[k], 1e-9);
  const y = calculate({ ...x, enteralMl: 0, milk: undefined });
  close(y.ml.ca, r.ml.ca, 1e-9); close(y.ml.k, r.ml.k, 1e-9);   // дозы электролитов не зависят от молока (D2); жир зависит (D1)
  for (const k of Object.keys(y.nutrients.enteral)) assert.equal(y.nutrients.enteral[k], 0);
  close(n.perKg.k, n.total.k / 1, 1e-9);
});
test('раздельный учёт: носители входят в парентеральную часть', () => {
  const r = calculate({ ...base, enteralMl: 0, milk: undefined, aa: 2, fat: 2, gir: 5, infusions: [{ rate: 0.5, hours: 24, glucose: 10, na: 0.154, k: 0, ca: 0, mg: 0, cl: 0.154, osm: 555 }] });
  assert.equal(r.error, undefined); close(r.nutrients.parenteral.na, 0.5 * 24 * 0.154, 1e-9); close(r.nutrients.parenteral.cl, 0.5 * 24 * 0.154, 1e-9);
  close(r.nutrients.parenteral.carb, r.gG + 0.5 * 24 * 0.1, 1e-9);
});
test('собранный NeoPN_Pro.html разбирается без синтаксических ошибок (в т.ч. дубли объявлений)', () => {
  const html = require('node:fs').readFileSync(require('node:path').join(__dirname, 'NeoPN_Pro.html'), 'utf8'), scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  assert.ok(scripts.length > 0); for (const s of scripts) new (require('node:vm').Script)(s);
});
test('реестр: концентрации подтверждены перечнем, но инструкции не сверены; дорожная карта не влияет на расчёт', () => {
  for (const k of ['g10', 'g40', 'aa', 'fat', 'na', 'k', 'ca', 'mg']) { const p = RULES.products[k]; assert.ok(p.nominal && p.concentration && p.concentration.instructionVerified === false, k); assert.notEqual(p.status, 'instruction', k); assert.ok(p.concentration.toConfirm.includes('осмолярность')); }
  assert.equal(RULES.products.mg.concentration.leafletSeen, true); assert.equal(RULES.products.mg.concentration.osmolarityInLeaflet, false); assert.ok(!RULES.products.mg.concentration.toConfirm.includes('вспомогательные вещества'));
  assert.equal(RULES.products.p.concentration.confirmed, false);
  assert.ok(RULES.roadmap.length >= 4 && RULES.roadmap.some((x) => /Виталипид/.test(x.item)));
  const r = calculate({ ...base }); assert.equal(r.clinicalReady, false); assert.ok(r.unverified.includes('NaCl 10%'));
  assert.ok(!JSON.stringify(r).includes('Виталипид'));
});

// ── Справочник препаратов: тесты вынесены в test-drugs.js (его можно запускать отдельно)
require('./test-drugs').run(test, close);
require('./test-inotropes').run(test, close);
require('./test-drug-matrix').run(test, close);
require('./test-antibiotics').run(test, close);
require('./test-stage3').run(test, close);
require('./test-electrolytes').run(test, close);
require('./test-stage5').run(test, close);
require('./test-e2e-negative').run(test, close);
require('./test-v13').run(test, close);
require('./test-naznach').run(test, close);
require('./test-v132').run(test, close);
require('./test-v133').run(test, close);
require('./test-orders').run(test, close);
require('./test-enteral75').run(test, close);
console.log(`${count} tests passed` + (failed ? `, ${failed} FAILED` : ''));
if (failed) process.exit(1);
