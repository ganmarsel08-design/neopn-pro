'use strict';
// Значения для листа назначений — копии листа PRINT Excel отделения (сетка в print-grid.js). Ключ — координата ячейки PRINT.
// Пустые формульные ячейки шаблона остаются пустыми. Левая часть (назначения, обследования) — бланк для ручного заполнения.
const { RULES } = require('./rules');
const fmtBase = (x, k = 1) => (x == null || !Number.isFinite(x)) ? '' : (Math.round(x * 10 ** k) / 10 ** k).toString().replace('.', ',');
// Базовое округление; в printCells fmt шире: ненулевое значение не округляется до нуля (R10).
const fmt = fmtBase;
const hm = (h) => `${Math.floor(h % 24)}:00`;
const ddmmyy = (iso, plus = 0) => { if (!/^\d{4}-\d{2}-\d{2}$/.test(iso || '')) return ''; const d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + plus); return `${String(d.getUTCDate()).padStart(2, '0')}.${String(d.getUTCMonth() + 1).padStart(2, '0')}.${String(d.getUTCFullYear()).slice(2)}`; };
const SLOTS = [33, 34, 35, 36, 38];
const HIDDEN = new Set(['AR12', 'AX12', 'BF12']);   // в бланке нет ячейки — значение входит только в «Получено»                       // строки II., III., V. в блоке инфузий (IV. — Смофлипид)

function printCells(o, r) {
  const S = RULES.sol, SC = RULES.scheme, kg = r.kg, c = {}, num = (v) => (Number.isFinite(v) && v > 0 ? v : 0);
  let overflow = false;
  // R10/R17: ненулевое назначение не округляется до нуля и не искажается: добавляем знаки (до maxDigits), пока относительная погрешность не уложится в relTol; иначе значение «потеряно» и печать блокируется.
  const lost = [], problems = [], PR = RULES.print;
  const fmt = (x, k = 1) => {
    let s = fmtBase(x, k);
    if (s === '' || !Number.isFinite(x) || x === 0) return s;
    const ok = (t) => Number(t.replace(',', '.')) !== 0 && Math.abs(Number(t.replace(',', '.')) - x) / Math.abs(x) <= PR.relTol;
    for (let d = k; d <= Math.max(k, PR.maxDigits); d++) { s = fmtBase(x, d); if (ok(s)) return s; }
    lost.push(x); return s;
  };
  // Объёмы: при массе < 1 кг — сотые (ЭНМТ: ошибка суммы не больше 0,05 мл), иначе десятые, как в Excel.
  const vol = (v) => fmt(v, kg < 1 ? 2 : 1);
  const pnum = (v) => Number(String(v ?? '').trim().replace(',', '.'));   // v1.3.3 (AUD-13): десятичная запятая в полях шапки, как в расчёте
  // Шапка
  Object.assign(c, { D1: ddmmyy(o.date), N1: o.card, AL1: 'Жамбылский областной перинатальный центр', AL2: 'Отделение интенсивной терапии', AL3: 'ЛИСТ НАЗНАЧЕНИЙ ОИТ',
    H2: o.name, H4: ddmmyy(o.bd), AA4: fmt(r.dol - 1, 0), H6: fmt(pnum(o.ga) || null, 1), AA6: pnum(o.ga) ? fmt(pnum(o.ga) + (r.dol - 1) / 7, 1) : '',
    K7: o.bw, AA7: o.weight, K10: o.weight, I11: fmt(r.perDay, 1), O11: fmt(pnum(o.total), 0), I14: fmt(r.perDay, 1), O14: fmt(pnum(o.total), 0),
    Z10: ddmmyy(o.date, 1), H36: ddmmyy(o.date, 1) });
  const bw = pnum(o.bw), w = pnum(o.weight);
  if (bw > 0 && w > 0) { const d = (w - bw) / bw * 100; Object.assign(c, { P7: 'всего', R7: d === 0 ? '±' : d > 0 ? '+' : '–', S7: fmt(Math.abs(d), 1) + '%' }); }
  // Таблица продуктов (строки 6–15)
  const gMl = r.ml.g10 + r.ml.g40, ionMl = r.ml.w + r.ml.ca + r.ml.na + r.ml.k + r.ml.mg, inf = r.infusions;
  const legacyDrugs = Math.max(0, r.drugs - inf.reduce((s, x) => s + x.volume, 0));
  const infSum = (k) => inf.reduce((s, x) => s + x.volume * x[k], 0);
  const naMmol = r.ml.na * S.na, kMmol = r.ml.k * S.k;
  const rows = {
    6: { AP: r.entMl, AR: r.ent.kcal, AT: r.ent.prot, AV: r.ent.fat, AX: r.ent.carb },
    7: { AP: gMl, AR: r.gG * S.kcal.glu, AX: r.gG },
    8: { AP: ionMl, AZ: kMmol, BB: naMmol, BD: r.ml.ca * S.caMgPerMl, BF: r.ml.mg * S.mg * S.atomicMg.mg, BJ: naMmol + kMmol },
    9: { AP: r.ml.aa, AR: r.aaG * S.kcal.aa, AT: r.aaG },
    10: { AP: r.ml.fat, AR: r.ml.fat * S.kcal.fatMl, AV: r.fatG },
    11: { AP: legacyDrugs },
    12: { AP: inf.reduce((s, x) => s + x.volume, 0), AR: r.medG * S.kcal.glu, AX: r.medG, AZ: infSum('k'), BB: infSum('na'), BD: infSum('ca') * S.atomicMg.ca, BF: infSum('mg') * S.atomicMg.mg, BJ: infSum('cl') },
  };
  const dec = { AP: 0, AR: 0, AT: 1, AV: 1, AX: 1, AZ: 1, BB: 1, BD: 0, BF: 1, BH: 1, BJ: 1 }, tot = {};
  for (const [rw, vals] of Object.entries(rows)) for (const [col, v] of Object.entries(vals)) { if (num(v)) { if (!HIDDEN.has(col + rw)) c[col + rw] = fmt(v, dec[col]); tot[col] = (tot[col] || 0) + v; } }
  c.AG6 = r.entMl > 0 ? (o.milk || '') : '';
  Object.assign(c, { AG8: 'Вода и электролиты', AG9: 'Aminoveni', AG10: 'Smoflipidi 20%' });
  c.AK7 = r.ml.g10 > 0 && r.ml.g40 > 0 ? `${S.pct.g10}/${S.pct.g40}` : fmt(r.ml.g40 > 0 ? S.pct.g40 : S.pct.g10, 0);
  for (const col of Object.keys(tot)) { c[col + 13] = fmt(tot[col], dec[col]); c[col + 15] = fmt(tot[col] / kg, col === 'AP' || col === 'AR' ? 0 : 1); }
  c.AP14 = fmt(r.perDay, 0);
  // Кормление (строки 17–21): по четыре кормления в группе клеток. Каждые 3 часа — две группы, каждые 2 часа — ещё третья, правее.
  const FEED_COLS = [['AG', 'AI', 'AK'], ['AM', 'AO', 'AQ'], ['AS', 'AU', 'AW']], feedH = r.feedEveryH;
  if (r.entMl > 0 && r.feedSlots && r.feedSlots.length) {
    const first = r.feedSlots.find((q) => q.ml > 0);
    c.AL17 = hm(first ? first.time : 0); c.BD17 = o.milk || ''; c.BC18 = `${feedH} часа`; c.BD19 = 'зонд желудочный';
    // R18: суточный объём печатается с d знаками; слоты — целые доли 10^-d, остаток округления раздаётся, сумма точно равна напечатанному.
    // Подбор числа знаков d: напечатанные слоты — целые доли 10^-d, сумма точно равна напечатанному суточному объёму,
    // каждый слот сравнивается с расчётным значением r.feedSlots[i].ml (не с округлённым итогом) и укладывается в relTol.
    const act = r.feedSlots.filter((q) => q.ml > 0).length;
    let best = null;
    for (let d = 2; d <= Math.max(2, PR.maxDigits) && !best; d++) {
      const unit = 10 ** d, units = Math.round(r.entMl * unit), baseU = Math.floor(units / act), extra = units - baseU * act;
      if (units <= 0) continue;
      const us = r.feedSlots.map(() => 0); let seen = 0;
      r.feedSlots.forEach((q, i) => { if (q.ml > 0) { seen++; us[i] = baseU + (seen > act - extra ? 1 : 0); } });
      if (us.every((u, i) => r.feedSlots[i].ml === 0 || (u > 0 && Math.abs(u / unit - r.feedSlots[i].ml) / r.feedSlots[i].ml <= PR.relTol))) best = { d, unit, units, us };
    }
    if (!best) problems.push('Кормления: объём слишком мал — нельзя напечатать каждое кормление с допустимой точностью при точной сумме.');
    const B = best || { d: 4, unit: 1e4, units: Math.round(r.entMl * 1e4), us: r.feedSlots.map((q) => (q.ml > 0 ? Math.round(q.ml * 1e4) : 0)) }, tp = fmtBase(B.units / B.unit, B.d);
    r.feedSlots.forEach((q, i) => { const col = FEED_COLS[i >> 2], row = 18 + (i % 4);
      c[col[0] + row] = hm(q.time); c[col[1] + row] = B.us[i] > 0 ? fmtBase(B.us[i] / B.unit, B.d) : '0'; c[col[2] + row] = 'мл'; });
    c.BD20 = tp; c.BH20 = fmt(r.entMl / kg, 1); c.BD21 = fmt(r.entMl / r.perDay * 100, 0);
  } else {
    // Решение врача 13.12.2026: ребёнок не кормится — часы кормлений всё равно печатаются (с «мл», без объёма), как в Excel отделения,
    // чтобы начатое за сутки кормление можно было вписать от руки. Объёмы и сумма не печатаются.
    const t0 = Number(String(SC.feedStart).split(':')[0]);
    for (let i = 0; i < 24 / feedH; i++) { const col = FEED_COLS[i >> 2], row = 18 + (i % 4);
      c[col[0] + row] = hm(t0 + i * feedH); c[col[2] + row] = 'мл'; }
  }
  // Для изменённого вручную объёма отделяем назначенное от целевой ФПЖ.
  if (r.manual?.includes('g10') || r.noIv || r.noFit) {
    const assigned = r.entMl + r.mainMl + r.ml.fat + r.drugs;
    c.AP14 = fmt(assigned,0); c.I14 = fmt(assigned,1); c.O14 = fmt(assigned / kg,1);
  }
  c.A17 = r.noIv ? '' : r.rateMain > 0 && Math.abs(r.mainMl / r.rateMain - SC.mainHours) < 1e-6 ? 'Парентеральные введения проводятся без остановки инфузии !' : 'Инфузия прекращается на период введения парентеральных назначений !';
  // Инфузионная терапия (строки 24–38)
  c.AI24 = { central: 'центральная линия', peripheral: 'периферическая линия' }[o.access] || '';
  Object.assign(c, { AS24: fmt(S.pct.g10, 0), AW24: vol(r.ml.g10), AZ24: fmt(r.rateMain, 2), AL25: 'Aquae distillatae', AW25: vol(r.ml.w), AJ26: 'Aminoveni', AW26: vol(r.ml.aa),
    AS27: S.pct.ca, AW27: vol(r.ml.ca), AS28: S.pct.na, AW28: num(r.ml.na) ? fmt(r.ml.na, 2) : '', AS29: S.pct.k, AW29: num(r.ml.k) ? fmt(r.ml.k, 2) : '', AS30: S.pct.mg, AW30: num(r.ml.mg) ? fmt(r.ml.mg, 2) : '',
    BJ24: vol(r.mainMl + r.ml.fat), BJ25: vol(r.mainMl), BJ26: fmt(r.mainMl / r.rateMain, 0), AG28: fmt(r.conc, 1) });
  if (r.periodMin < 1440) {
    const span = Math.floor(r.periodMin/60)+':'+String(r.periodMin%60).padStart(2,'0');
    c.A17 = 'Объёмы с '+r.admitTime+' до 09:00 · '+span+' (ч:мин) · ФПЖ '+fmt(pnum(o.total),1)+' мл/кг/сут';
    c.BJ26 = span;
    c.H5 = ddmmyy(o.date);
    if (r.admitTime < '09:00') c.Z10 = c.H36 = ddmmyy(o.date);
    c.O11 = c.O14 = fmt(r.perDay / kg, 1);
  }
  if (r.noIv) { for (const key of ['AZ24','BJ24','BJ25','BJ26','AG28','AW25','AW26','AS27','AS28','AS29','AS30','AK7','AI24']) c[key]=''; }
  if (!num(r.ml.g10)) { c.AW24 = ''; c.AS24 = ''; }
  if (num(r.ml.g40)) { c.AJ31 = 'Sol. Glucosae'; c.AS31 = fmt(S.pct.g40, 0); c.AW31 = vol(r.ml.g40); }
  const P = r.intake.prot * kg, F = r.intake.fat * kg, K = r.intake.carb * kg, kc = r.intake.kcal * kg;
  if (P > 0 && kc > 0) {
    c.BJ27 = fmt(P / kc * 100, 1); c.BJ28 = fmt((kc - P * S.kcal.aa) / P, 1);
    const fk = S.kcal.fatMl / S.fat, sh = [P * S.kcal.aa, F * fk, K * S.kcal.glu], sum = sh[0] + sh[1] + sh[2];
    Object.assign(c, { BF30: '1', BH30: fmt(F / P, 2), BJ30: fmt(K / P, 2), BF31: fmt(sh[0] / sum * 100, 0), BH31: fmt(sh[1] / sum * 100, 0), BJ31: fmt(sh[2] / sum * 100, 0) });
  }
  c.BD33 = fmt(r.gir, 2); c.BD35 = fmt(r.osm, 0);
  Object.assign(c, { AI37: 'Smoflipidi 20%', AQ37: fmt(r.fatKg, 2), AS37: r.periodMin < 1440 ? 'г/кг' : 'г/кг/сутки', AW37: vol(r.ml.fat), AZ37: fmt(r.rateFat, 2) });
  // R20: предел скорости жиров проверяется по напечатанным значениям: знаков добавляется, пока напечатанная скорость не уложится в предел.
  { const lim = RULES.fatRateMaxGKgH + 1e-9, g = (t) => Number(t.replace(',', '.')) * S.fat / kg; let t = c.AZ37, d = 2;
    while (g(t) > lim && d < PR.maxDigits) t = fmtBase(r.rateFat, ++d);
    if (g(t) > lim) problems.push(`Скорость жиров в бланке (${t} мл/ч) выше предела ${RULES.fatRateMaxGKgH} г/кг/ч после округления.`); else c.AZ37 = t; }
  inf.forEach((x, i) => {
    if (i >= SLOTS.length) { overflow = true; return; }
    const row = SLOTS[i];
    c['AI' + row] = x.name + (x.glucose > 0 ? ` (глюкоза ${fmt(x.glucose, 1)}%)` : ''); c['AZ' + row] = fmt(x.rate, 2);
    const st = x.start !== undefined ? `с ${fmt(x.start, 1)} ч` : '', dur = `${fmt(x.hours, 1)} ч`;
    if (row === 38) { c.AN38 = (st ? st + ', ' : '') + dur; c.AW38 = vol(x.volume); } else { c['AN' + row] = st; c['AQ' + row] = dur; }
  });
  for (const k of Object.keys(c)) if (c[k] == null || c[k] === '') delete c[k]; else c[k] = String(c[k]);
  return { cells: c, overflow, lost, problems };
}
// Печать разрешена, только если расчёт без ошибок и блокировок и всё поместилось в бланк.
// Клинический допуск (clinicalReady) не даётся никогда: печать — только исследовательская, с маркировкой (R07).
const printAllowed = (r, pc) => !!(r && !r.errors && !r.error && r.mathReady && r.researchPrintReady && pc && !pc.overflow && !(pc.lost && pc.lost.length) && !(pc.problems && pc.problems.length));
if (typeof module !== 'undefined') module.exports = { printCells, printAllowed, fmt };
