'use strict';
// NeoPN Pro — расчёт парентерального питания по схеме ОРИТН. Инструмент расчёта для врача: результат проверяет и назначает врач.
const { RULES, MILKS } = require('./rules');
const VERSION = '1.0.0';
const S = RULES.sol, SC = RULES.scheme;
const num = (x) => { const v = parseFloat(String(x ?? '').replace(',', '.')); return Number.isFinite(v) ? v : 0; };
const empty = (x) => x === undefined || x === null || String(x).trim() === '';
const day = (dol) => Math.max(1, Math.floor(num(dol)) || 1);
const byDay = (dol, k) => Math.min(SC.ceil[k], SC.start[k] + SC.step[k] * (day(dol) - 1));
const aaByDay = (dol) => byDay(dol, 'aa'), fatByDay = (dol) => byDay(dol, 'fat');

// КП РК №185, табл. 3 — жидкость фазы I (1–5 сутки), мл/кг/сут: [мин, макс]; строки: доношенные, >1500 г, 1000–1500 г, <1000 г.
const PHASE1 = [[[40, 60], [50, 70], [60, 80], [60, 100], [100, 140]], [[60, 80], [80, 100], [100, 120], [120, 140], [140, 160]],
  [[70, 90], [90, 110], [110, 130], [130, 150], [160, 180]], [[80, 100], [100, 120], [120, 140], [140, 160], [160, 180]]];
function phaseIFluid({ birthWeight, ga, dayOfLife }) {
  if (!Number.isFinite(birthWeight) || birthWeight <= 0 || !Number.isFinite(ga) || ga < 20 || ga > 45 || !Number.isInteger(dayOfLife) || dayOfLife < 1 || dayOfLife > 5) return null;
  return PHASE1[ga >= 37 ? 0 : birthWeight > 1500 ? 1 : birthWeight >= 1000 ? 2 : 3][dayOfLife - 1].slice();
}
const range = (v, [lo, hi]) => ({ range: [lo, hi], value: v, status: v < lo - 1e-9 ? 'low' : v > hi + 1e-9 ? 'high' : 'ok' });

function calculate(o) {
  if (o === null || typeof o !== 'object' || Array.isArray(o)) return null;
  const kg = num(o.weightG) / 1000, total = num(o.total);
  if (!(kg > 0) || !(total > 0)) return null;
  const warn = [], notes = [], ml = { g10: 0, g40: 0, w: 0, aa: 0, ca: 0, na: 0, k: 0, mg: 0, fat: 0 };
  const dol = day(o.dol), perDay = total * kg, ent = num(o.enteralMl), drugs = num(o.drugs), ivMl = Math.max(0, perDay - ent);
  if (ent > perDay) warn.push('Объём энтерального питания больше заданной потребности в жидкости.');
  const fatH = num(o.fatHours) || 24;
  const m = MILKS.find(x => x[0] === o.milk), q = ent / 100;
  const entN = { kcal: m ? m[1] * q : 0, prot: m ? m[2] * q : 0, fat: m ? m[3] * q : 0, carb: m ? m[4] * q : 0 };
  if (ent > 0 && !m) notes.push('Не выбрано молоко или смесь — белок и жиры энтерального питания не учтены.');
  // Белок: потребность за вычетом молока; остаток < 0,5 г/кг не назначается. Жиры: Смофлипид по схеме, молоко не вычитается.
  const aaKg = empty(o.aa) ? aaByDay(dol) : num(o.aa);
  const aaRest = aaKg * kg - entN.prot;
  let aaG0 = Math.max(0, aaRest);
  if (aaKg && aaRest < SC.minAaParenteral * kg) { notes.push('Белок парентерально не назначен: с энтеральным питанием почти покрыт (< 0,5 г/кг).'); aaG0 = 0; }
  const fatKg = empty(o.fat) ? fatByDay(dol) : num(o.fat), fatG0 = fatKg * kg;
  ml.fat = fatG0 / S.fat;
  if (fatG0 / kg / fatH > RULES.fatRateMaxGKgH) warn.push(`Скорость введения жиров больше ${String(RULES.fatRateMaxGKgH).replace('.', ',')} г/кг/час!`);
  const mainMl = ivMl - drugs - ml.fat;
  ml.aa = aaG0 / S.aa;
  ml.ca = (empty(o.ca) ? SC.caMlKg : num(o.ca)) * kg;
  const early = dol < SC.lytesFromDay && !o.lytes;
  if (early && (num(o.na) || num(o.k) || num(o.mg))) notes.push('Электролиты не добавлены: 1–3-и сутки жизни (кроме кальция).');
  if (!early) { ml.na = num(o.na) * kg / S.na; ml.k = num(o.k) * kg / S.k; ml.mg = num(o.mg) * kg / S.mg; }
  const rest = mainMl - ml.aa - ml.ca - ml.na - ml.k - ml.mg;
  const base = { version: VERSION, rules: RULES.version, kg, dol, aaKg, fatKg, perDay, ent: entN, entMl: ent, drugs, ivMl, mainMl, ml, warn, notes, fatHours: fatH };
  if (mainMl <= 0 || rest < 0) return { ...base, error: 'Компоненты не помещаются в объём основного раствора — уменьшите потребности или увеличьте объём.' };
  const gir = num(o.gir), use10 = o.glu10 !== false;
  if (!gir) { if (use10) ml.g10 = rest; else ml.w = rest; }
  else {
    const G = gir * kg * 1440 / 1000;
    if (use10 && G <= S.g10 * rest) { ml.g10 = G / S.g10; ml.w = rest - ml.g10; }
    else if (use10 && o.glu40) {
      ml.g40 = (G - S.g10 * rest) / (S.g40 - S.g10); ml.g10 = rest - ml.g40;
      if (ml.g10 < 0) return { ...base, error: 'Заданная скорость глюкозы недостижима в этом объёме.' };
    } else if (use10) { ml.g10 = rest; notes.push('Заданная скорость глюкозы недостижима на глюкозе 10% без 40%.'); }
    else { ml.g40 = G / S.g40; ml.w = rest - ml.g40; if (ml.w < 0) return { ...base, error: 'Заданная скорость глюкозы недостижима в этом объёме.' }; }
  }
  const gG = ml.g10 * S.g10 + ml.g40 * S.g40, aaG = ml.aa * S.aa;
  const osmTotal = gG / 180 * 1000 + ml.aa * S.osm.aa / 1000 + ml.ca * S.osm.ca / 1000 + ml.na * S.osm.na / 1000 + ml.k * S.osm.k / 1000 + ml.mg * S.osm.mg / 1000;
  const osm = osmTotal / mainMl * 1000, conc = gG / mainMl * 100;
  if (!o.central && conc > RULES.peripheral.glucoseMaxPct) warn.push('Концентрация глюкозы > 12,5% — нужен центральный катетер!');
  if (!o.central && osm > RULES.peripheral.osmMax) warn.push('Высокая осмолярность раствора — желательно центральный катетер!');
  const kcal = gG * S.kcal.glu + aaG * S.kcal.aa + ml.fat * S.kcal.fatMl;
  const tot = { prot: (aaG + entN.prot) / kg, fat: (ml.fat * S.fat + entN.fat) / kg, carb: (gG + entN.carb) / kg, kcal: (kcal + entN.kcal) / kg };
  // Подсказки по КП РК №185: ничего не блокируют.
  const ga = num(o.ga), bw = num(o.birthWeightG);
  const hints = { fluid: null, protein: null, fat: null };
  const fl = ga && bw ? phaseIFluid({ birthWeight: bw, ga, dayOfLife: dol }) : null;
  if (fl) hints.fluid = range(total, fl);
  if (ga) { const k = RULES.kp185.aaGKg; hints.protein = range(tot.prot, ga >= 37 ? k.term : dol === 1 ? k.preDay1 : k.pre); }
  hints.fat = { range: [0, RULES.kp185.fatMaxGKg], value: tot.fat, status: tot.fat > RULES.kp185.fatMaxGKg ? 'high' : 'ok' };
  return { ...base, gG, aaG, fatG: ml.fat * S.fat, gir: gG * 1000 / kg / 1440, conc, osm, kcalKg: kcal / kg,
    npc: aaG ? (gG * S.kcal.glu + ml.fat * S.kcal.fatMl) / aaG : null, total: tot, rateMain: mainMl / 24, rateFat: ml.fat / fatH, caMgKg: ml.ca * S.caMgPerMl / kg, hints };
}
if (typeof module !== 'undefined') module.exports = { calculate, phaseIFluid, aaByDay, fatByDay, VERSION };
