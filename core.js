'use strict';
// NeoPN Pro — расчёт парентерального питания по схеме ОРИТН. Вспомогательный инструмент: результат проверяет и назначает врач.
// Числа правил — только в rules.js.
const { RULES, MILKS, MILK_IONS } = require('./rules');
const { girTimeline } = require('./gir-timeline');
const VERSION = '1.1.0';
const S = RULES.sol, SC = RULES.scheme, EPS = 1e-9;
const day = (dol) => Math.max(1, Math.floor(Number(dol)) || 1);
const byDay = (dol, k) => Math.min(SC.ceil[k], SC.start[k] + SC.step[k] * (day(dol) - 1));
const aaByDay = (dol) => byDay(dol, 'aa'), fatByDay = (dol) => byDay(dol, 'fat');
const needsCentral = ({ conc, osm }) => conc > RULES.peripheral.glucoseMaxPct + EPS || osm >= RULES.peripheral.osmMax - EPS;

function phaseIFluid({ birthWeight, ga, dayOfLife }) {
  if (!Number.isFinite(birthWeight) || birthWeight <= 0 || !Number.isFinite(ga) || ga < 20 || ga > 45 || !Number.isInteger(dayOfLife) || dayOfLife < 1 || dayOfLife > 5) return null;
  return RULES.kp185.phase1Fluid[ga >= 37 ? 0 : birthWeight > 1500 ? 1 : birthWeight >= 1000 ? 2 : 3][dayOfLife - 1].slice();
}
const range = (v, [lo, hi]) => ({ range: [lo, hi], value: v, status: v < lo - EPS ? 'low' : v > hi + EPS ? 'high' : 'ok' });
const f1 = (x) => String(Math.round(x * 10) / 10).replace('.', ',');
const finiteDeep = (x) => typeof x === 'number' ? Number.isFinite(x) : x && typeof x === 'object' ? Object.values(x).every(finiteDeep) : true;
const isRec = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

// Строгий разбор числа: пусто ('' / undefined) = не задано; null, булево, 0x, 8e2, Infinity — ошибка.
function parse(v, key, label, errors, missing, { req = false, int = false, gt = false } = {}) {
  if (v === undefined || (typeof v === 'string' && v.trim() === '')) { if (req) missing.push(label + ': обязательное поле'); return undefined; }
  let x;
  if (typeof v === 'number' && Number.isFinite(v)) x = v;
  else if (typeof v === 'string' && /^(\d+([.,]\d*)?|[.,]\d+)$/.test(v.trim())) x = Number(v.trim().replace(',', '.'));
  else { errors.push(label + ': некорректное значение'); return undefined; }
  const [lo, hi] = RULES.input[key] || [0, Infinity];
  if (x < lo || x > hi || (gt && x <= lo)) { errors.push(`${label}: допустимо ${lo}–${hi}`); return undefined; }
  if (int && !Number.isInteger(x)) { errors.push(label + ': целое число'); return undefined; }
  return x;
}

// Правило отделения (решение врача 11.12.2026): масса при рождении от 1000 г и энтерально от 75% потребности (ФПЖ × масса) —
// растворы ПП не рассчитываются, инфузия не нужна. При массе при рождении < 1000 г (экстремалы) расчёт прежний, решает врач.
const ENT_NO_IV = { share: 0.75, minBirthWeightG: 1000 };

// Минуты до следующей границы смены. 09:00 входит только в новый лист.
function windowMinutes(time) {
  if (time === undefined || time === '') return 1440;
  if (typeof time !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return NaN;
  const [h,m] = time.split(':').map(Number);
  return (540 - h*60 - m + 1440) % 1440 || 1440;
}
function calculate(o) {
  const fail = (errors, extra = {}) => ({ version: VERSION, rules: RULES.version, errors, clinicalReady: false, ready: false, ...extra });
  if (!isRec(o)) return fail(['Некорректный объект расчёта.']);
  const periodMin = windowMinutes(o.admitTime), periodHours = periodMin/60, part = periodMin/1440;
  if (!Number.isFinite(periodMin)) return fail(['Укажите время поступления в формате ЧЧ:ММ.']);
  const errors = [], missing = [];
  const P = (k, label, opt) => parse(o[k], k, label, errors, missing, opt);
  const weightG = P('weightG', 'Масса, г', { req: true }), total = P('total', 'Жидкость, мл/кг/сут', { req: true }), dol0 = P('dol', 'Сутки жизни', { req: true, int: true });
  const ent = P('enteralMl', 'Энтерально, мл') ?? 0, drugsLegacy = P('drugs', 'Препараты и растворители, мл') ?? 0;
  const aaIn = P('aa', 'Аминовен, г/кг'), fatIn = P('fat', 'Смофлипид, г/кг'), caIn = P('ca', 'Ca глюконат, мл/кг');
  const naIn = P('na', 'NaCl, ммоль/кг') ?? 0, kIn = P('k', 'KCl, ммоль/кг') ?? 0, mgIn = P('mg', 'Mg, ммоль/кг') ?? 0, pIn = P('p', 'Фосфат, ммоль/кг') ?? 0;
  const MANUAL = { aa: 'mlAa', fat: 'mlFat', ca: 'mlCa', na: 'mlNa', k: 'mlK', mg: 'mlMg' }, MLAB = { aa: 'Аминовен', fat: 'Смофлипид', ca: 'Ca глюконат', na: 'NaCl', k: 'KCl', mg: 'MgSO₄' }, mlIn = {};
  for (const [k, key] of Object.entries(MANUAL)) { const v = parse(o[key], 'mlOverride', MLAB[k] + ', мл (вручную)', errors, missing); if (v !== undefined) mlIn[k] = v; }
  const feedEveryH = o.feedEveryH === undefined || o.feedEveryH === '' ? SC.feedEveryH : Number(o.feedEveryH), feedsPerDay = 24/feedEveryH;
  if (!SC.feedEveryChoices.includes(feedEveryH)) errors.push(`Кормление: выберите каждые ${SC.feedEveryChoices.join(' или ')} часа.`);
  const firstSlot = Math.ceil((1440-periodMin)/(60*feedEveryH));
  const feedStart = P('feedStart', 'Начало кормления, ч', { int: true }) ?? (Number(String(SC.feedStart).split(':')[0])+firstSlot*feedEveryH)%24;
  const gir = P('gir', 'Целевая СУГ') ?? 0, fatH = P('fatHours', 'Часов инфузии жиров') ?? periodHours, ga = P('ga', 'Гестация, нед'), bw = P('birthWeightG', 'Масса при рождении, г');
  for (const k of ['glu40', 'lytes', 'glu10', 'girAccept']) if (o[k] !== undefined && typeof o[k] !== 'boolean') errors.push(k + ': ожидается да/нет');
  const g10Input = parse(o.mlG10, 'mlOverride', 'Глюкоза 10%, мл вручную', errors, missing);
  const pnMode = o.pnMode || 'auto';
  if (!['auto','off','continue'].includes(pnMode)) errors.push('Проверьте решение по ПП.');
  const access = o.access ?? 'unknown';
  if (!['peripheral', 'central', 'unknown', 'none'].includes(access)) errors.push('Неизвестный тип венозного доступа.');
  const milkName = o.milk === undefined || o.milk === '' ? null : o.milk, m = milkName ? MILKS.find((x) => x[0] === milkName) : null;
  if (milkName && !m) errors.push('Неизвестное молоко или смесь: ' + milkName);
  // Инфузии (препараты с глюкозой и электролитами в растворителе). Необязательны.
  let infRows = [];
  if (o.infusions !== undefined) {
    if (!Array.isArray(o.infusions) || !o.infusions.every(isRec)) errors.push('Инфузии: нужен массив записей.');
    else infRows = o.infusions.map((r, i) => {
      const L = (t) => `Инфузия ${i + 1} — ${t}`, e = (k, key, t, opt) => parse(r[k], key, L(t), errors, missing, opt);
      const rate = e('rate', 'infRate', 'скорость, мл/ч', { req: true }), hours = e('hours', 'infHours', 'часов', { req: true }), glucose = e('glucose', 'infGlucose', 'глюкоза, %'), start = e('start', 'infStart', 'старт, ч'), cl = e('cl', 'infIon', 'Cl, ммоль/мл'), osm = e('osm', 'infOsm', 'осмолярность, мОсм/л');
      if (rate > 0 && !(hours > 0)) errors.push(L('скорость > 0 при нулевом времени'));
      if (start !== undefined && r.start === null) errors.push(L('старт: некорректное значение'));
      const comp = { glucose, na: e('na', 'infIon', 'Na, ммоль/мл'), k: e('k', 'infIon', 'K, ммоль/мл'), ca: e('ca', 'infIon', 'Ca, ммоль/мл'), mg: e('mg', 'infIon', 'Mg, ммоль/мл') };
      // Неизвестный состав не считается нулевым: пустое поле — блокировка (впишите 0, если компонента нет).
      const unknown = Object.keys(comp).filter((k) => comp[k] === undefined);
      for (const k of unknown) comp[k] = 0;
      // Cl и осмолярность — отдельно: неизвестные не блокируют, но помечаются неполными (хлор не выводится из натрия).
      return { name: r.name || 'Инфузия ' + (i + 1), rate: rate ?? 0, hours: hours ?? 0, start, ...comp, unknown, cl: cl ?? 0, clKnown: cl !== undefined, osm, osmKnown: osm !== undefined };
    });
  }
  infRows.forEach((r, i) => { if (o.infusions[i] && o.infusions[i].start === null && !errors.some((x) => x.startsWith(`Инфузия ${i + 1} — старт`))) errors.push(`Инфузия ${i + 1} — старт: некорректное значение`); });
  if (errors.length) return fail(errors);
  if (missing.length) return fail(missing, { missing: true });
  if (part < 1 && (fatH > periodHours + EPS || infRows.some(r => (r.start ?? 0)+r.hours > periodHours + EPS)))
    return fail(['Длительность жиров или инфузии выходит за 09:00. Старт задаётся в часах от начала периода.']);
  const withStart = infRows.filter((r) => r.start !== undefined).length;
  if (withStart && withStart !== infRows.length) return fail(['Расписание: старт должен быть задан у всех инфузий или ни у одной.']);
  if (infRows.some((r) => r.start !== undefined && r.start + r.hours > 24 + EPS)) return fail(['Расписание: инфузия выходит за пределы суток.']);

  const kg = weightG / 1000, dol = day(dol0), perDay = total * kg * part, ivMl = Math.max(0, perDay - ent), q = ent / 100;
  const warn = [], notes = [], blocks = [], ml = { g10: 0, g40: 0, w: 0, aa: 0, ca: 0, na: 0, k: 0, mg: 0, fat: 0 };
  const entShare = perDay > 0 ? ent / perDay : 0, entPct = Math.round(entShare * 100), entOver = entShare >= ENT_NO_IV.share - EPS, manualAny = Object.keys(mlIn).length > 0 || g10Input !== undefined;
  // Нет венозного доступа (14.12.2026, ревью): «Без ПП по решению врача» допустимо и ниже 75%, с предупреждением о недоборе в/в объёма.
  const offNoAccess = pnMode === 'off' && access === 'none' && !manualAny && !entOver;
  if (pnMode === 'off' && (manualAny || (!entOver && !offNoAccess))) return { errors: [manualAny ? 'Выбрано «Без ПП», но заполнены объёмы ПП вручную. Сверьте решение и ручные правки.' : 'Энтерально меньше 75%. Пересмотрите решение по ПП. Если венозного доступа нет, выберите доступ «Нет».'], ready:false, clinicalReady:false };
  const noIvRule = !manualAny && ((entOver && (pnMode === 'off' || (pnMode === 'auto' && bw !== undefined && bw >= ENT_NO_IV.minBirthWeightG))) || offNoAccess);
  // Решение врача 13.12.2026: если энтерально не меньше всей потребности (в/в объёма нет), инфузия не нужна при любой массе при рождении.
  const noIvZero = !noIvRule && !manualAny && perDay > 0 && ivMl <= EPS;
  const noIv = noIvRule || noIvZero;
  if (offNoAccess) { const gap = `Нет венозного доступа, ПП не назначено по решению врача. Энтерально ${entPct}% потребности (${f1(ent)} из ${f1(perDay)} мл), в/в не восполняется ${f1(ivMl)} мл.`; notes.push(gap); warn.push(gap + ' Обеспечьте доступ и пересмотрите ПП.'); }
  else if (pnMode === 'off') notes.push(`Без ПП по решению врача. Энтерально ${entPct}% потребности. Внутривенные препараты учитываются отдельно.`);
  else if (noIvZero) notes.push(`Инфузия не нужна: энтерально ${f1(ent)} мл, это не меньше всей потребности ${f1(perDay)} мл — в/в объёма не остаётся, растворы ПП не рассчитываются.`);
  else if (noIv) notes.push(`Инфузия не нужна: энтерально ${entPct}% потребности (${f1(ent)} из ${f1(perDay)} мл). Правило отделения: масса при рождении от ${ENT_NO_IV.minBirthWeightG} г и энтерально от ${Math.round(ENT_NO_IV.share * 100)}% — растворы ПП не рассчитываются.`);
  else if (entOver && !manualAny && bw === undefined && pnMode === 'auto') notes.push(`Энтерально ${entPct}% потребности. Если масса при рождении от ${ENT_NO_IV.minBirthWeightG} г, инфузия по правилу отделения не нужна: укажите массу при рождении.`);
  else if (entOver && manualAny && bw >= ENT_NO_IV.minBirthWeightG) notes.push(`Энтерально ${entPct}% потребности: правило «инфузия не нужна» не применено, потому что объёмы растворов заданы врачом вручную.`);
  const inf = infRows.map((r) => ({ ...r, volume: r.rate * r.hours, grams: r.rate * r.hours * r.glucose / 100, girActive: r.rate * r.glucose * 10 / (kg * 60) }));
  const drugs = drugsLegacy + inf.reduce((s, r) => s + r.volume, 0), medG = inf.reduce((s, r) => s + r.grams, 0);
  // R09: окно отделения начинается в SC.feedStart; кормления до начала кормления нулевые, объём делится на оставшиеся.
  const winStart = Number(String(SC.feedStart).split(':')[0]), feedOff = (feedStart - winStart + 24) % 24;
  if (ent > 0 && part < 1 && (firstSlot >= feedsPerDay || feedOff*60 < 1440-periodMin))
    return fail(['До 09:00 это кормление не попадает в сетку. Проверьте время и фактический объём.']);
  const firstFeed = Math.min(feedsPerDay - 1, Math.ceil(feedOff / feedEveryH - EPS)), nFeeds = feedsPerDay - firstFeed;
  const feedSlots = ent > 0 ? Array.from({ length: feedsPerDay }, (_, i) => ({ time: (winStart + i * feedEveryH) % 24, ml: i >= firstFeed ? ent / nFeeds : 0 })) : [];
  if (noIv && drugs>0 && ent+drugs>perDay+EPS) warn.push(`С учётом в/в препаратов назначено ${f1(ent+drugs)} мл. Превышение ФПЖ на ${f1(ent+drugs-perDay)} мл.`);
  else if (ent > perDay) warn.push('Объём энтерального питания больше заданной потребности в жидкости.');
  const entN = { kcal: m ? m[1] * q : 0, prot: m ? m[2] * q : 0, fat: m ? m[3] * q : 0, carb: m ? m[4] * q : 0 };
  if (ent > 0 && feedOff % feedEveryH !== 0) blocks.push(`Начало кормления ${feedStart}:00 не совпадает с сеткой отделения (${SC.feedStart}, каждые ${feedEveryH} ч): выберите время из сетки.`);
  if (ent > 0 && !m) blocks.push('Энтеральный объём указан, но не выбрано молоко или смесь: белок молока нельзя вычесть.');
  // Белок: потребность за вычетом молока; остаток < 0,5 г/кг не назначается. Жиры: Смофлипид по схеме за вычетом жира молока (D1).
  const aaKg = aaIn ?? aaByDay(dol), aaRest = aaKg * kg * part - entN.prot;
  let aaG0 = noIv ? 0 : Math.max(0, aaRest), aaSkipped = noIv;
  if (!noIv && aaKg && aaRest < SC.minAaParenteral * kg * part && mlIn.aa === undefined) { notes.push('Белок парентерально не назначен: с энтеральным питанием почти покрыт (< 0,5 г/кг).'); aaG0 = 0; aaSkipped = true; }
  // D1 (решение врача 2026-12-09): жир молока вычитается из дозы Смофлипида — max(0, цель − жир молока), как в Excel. Ручная доза в мл не уменьшается.
  const fatTarget = (fatIn ?? fatByDay(dol)) * kg * part, fatG0 = noIv ? 0 : mlIn.fat !== undefined ? mlIn.fat * S.fat : Math.max(0, fatTarget - entN.fat), fatKg = fatG0 / kg;
  if (!noIv && mlIn.fat === undefined && entN.fat > 0 && fatTarget > 0) notes.push(fatG0 === 0 ? 'Смофлипид не назначен: цель по жирам покрыта энтеральным питанием.' : `Доза Смофлипида уменьшена на жир молока: цель ${f1(fatTarget / kg)} г/кг, энтерально ${f1(entN.fat / kg)} г/кг.`);
  ml.fat = fatG0 / S.fat;
  const fatRate = fatG0 / kg / fatH;
  if (fatRate > RULES.fatRateMaxGKgH + EPS) blocks.push(`Скорость введения жиров ${String(Math.round(fatRate * 1000) / 1000).replace('.', ',')} г/кг/ч — больше ${String(RULES.fatRateMaxGKgH).replace('.', ',')} г/кг/ч: увеличьте время инфузии жиров.`);
  ml.aa = aaG0 / S.aa;
  const caMlKg = caIn ?? SC.caMlKg;
  ml.ca = noIv ? 0 : caMlKg * kg * part;
  const early = dol < SC.lytesFromDay && !o.lytes;
  // v1.3.3 (AUD-12): электролит, назначенный врачом вручную в мл, не считается «не добавленным».
  const earlyOff = [['NaCl', naIn, 'na'], ['KCl', kIn, 'k'], ['MgSO₄', mgIn, 'mg']].filter(([, v, k]) => v && mlIn[k] === undefined).map(([n]) => n);
  if (!noIv && early && earlyOff.length) notes.push('Электролиты не добавлены: 1–3-и сутки жизни (кроме кальция). Не назначены: ' + earlyOff.join(', ') + '.');
  if (!early && !noIv) { ml.na = naIn * kg * part / S.na; ml.k = kIn * kg * part / S.k; ml.mg = mgIn * kg * part / S.mg; }
  // Ручная правка врача в мл заменяет расчётное значение строки; глюкоза/вода добирают остаток.
  const manual = Object.keys(mlIn);
  for (const k of manual) ml[k] = mlIn[k];
  if (manual.length) notes.push('Изменено врачом вручную: ' + manual.map((k) => `${MLAB[k]} ${f1(mlIn[k])} мл`).join(', ') + '. Остальное пересчитано.');
  let mainMl = noIv ? 0 : ivMl - drugs - ml.fat;
  let rest = noIv ? 0 : mainMl - ml.aa - ml.ca - ml.na - ml.k - ml.mg;
  // Решение врача 13.12.2026 («Убери блокировку, все что нужно я сам исправлю»): если компоненты не помещаются в в/в объём,
  // расчёт не блокируется — глюкоза и вода не добавляются, основной раствор = назначенные компоненты, на экране предупреждение о превышении в мл.
  const noFit = !noIv && (mainMl <= EPS || rest < -EPS);
  let overMl = 0;
  if (part < 1 && (noFit || drugs > ivMl + EPS)) blocks.push('Проверьте превышение объёма за период до 09:00.');
  if (noFit) {
    const comps = ml.aa + ml.ca + ml.na + ml.k + ml.mg;
    overMl = Math.max(0, comps - mainMl);
    warn.push(`Растворы не помещаются в в/в объём: превышение ${f1(overMl)} мл (в/в ${f1(ivMl)} мл). Глюкоза не добавлена — исправьте назначение вручную.`);
    mainMl = comps; rest = 0;
  }
  const base = { periodMin, periodHours, admitTime:o.admitTime || '09:00', version: VERSION, rules: RULES.version, errors: undefined, kg, dol, aaKg, fatKg, perDay, ent: entN, entMl: ent, drugs, ivMl, mainMl, ml, warn, notes, blocks, fatHours: fatH, infusions: inf, manual, mathReady: false, researchPrintReady: false, ready: false, clinicalReady: false };
  const use10 = o.glu10 !== false;
  if (g10Input !== undefined) {
    if (noFit || g10Input > rest + EPS) return {...base, error:'Глюкоза 10% превышает свободный объём. Проверьте компоненты ПП.'};
    if (!use10 || (gir && o.glu40 && gir * kg * periodMin / 1000 - medG > S.g10 * rest + EPS))
      return {...base, error:'Для расчёта с глюкозой 40% очистите ручной объём 10%.'};
    ml.g10 = g10Input;
    mainMl -= rest - g10Input;
    if (mainMl <= EPS) return {...base,error:'Основной раствор пуст. Проверьте ручные объёмы.'};
    base.mainMl = mainMl;
    manual.push('g10');
    if (rest - g10Input > EPS) warn.push(`Глюкоза 10% изменена вручную. До ФПЖ остаётся ${f1(rest - g10Input)} мл. Вода автоматически не добавлена.`);
  } else if (noIv || noFit) { /* растворы ПП не назначаются или не помещаются: глюкоза и вода не добавляются */ }
  else if (!gir) { if (use10) ml.g10 = rest; else ml.w = rest; }
  else {
    let G = gir * kg * periodMin / 1000 - medG;                // глюкоза носителей входит в целевую СУГ
    if (G < 0) { warn.push('Глюкоза из инфузий уже выше целевой СУГ.'); G = 0; }
    if (use10 && G <= S.g10 * rest) { ml.g10 = G / S.g10; ml.w = rest - ml.g10; }
    else if (use10 && o.glu40) {
      ml.g40 = (G - S.g10 * rest) / (S.g40 - S.g10); ml.g10 = rest - ml.g40;
      if (ml.g10 < 0) return { ...base, error: 'Заданная скорость глюкозы недостижима в этом объёме.' };
    } else if (use10) { ml.g10 = rest; notes.push('Заданная скорость глюкозы недостижима на глюкозе 10% без 40%.'); }
    else if (o.glu40 === true) { ml.g40 = G / S.g40; ml.w = rest - ml.g40; if (ml.w < 0) return { ...base, error: 'Заданная скорость глюкозы недостижима в этом объёме.' }; }
    else if (G > EPS) return { ...base, error: 'Глюкоза 10% и 40% не разрешены: заданная скорость глюкозы недостижима.' };
    else ml.w = rest;
  }
  for (const k of ['g10', 'g40', 'w']) if (Math.abs(ml[k]) < 1e-9) ml[k] = 0;   // шум вычитания, не назначение
  const gG = ml.g10 * S.g10 + ml.g40 * S.g40, aaG = ml.aa * S.aa;
  const osmOf = (osmMg) => (gG / S.glucoseMolarMass * 1000 + (ml.aa * S.osm.aa + ml.ca * S.osm.ca + ml.na * S.osm.na + ml.k * S.osm.k + ml.mg * osmMg) / 1000) / (mainMl > 0 ? mainMl : 1) * 1000;
  const osm = osmOf(S.osm.mg), osmLow = osmOf(S.osmMgTheory), osmHigh = osmOf(S.osmMgExcel), conc = mainMl > 0 ? gG / mainMl * 100 : 0;
  if (ml.mg > 0) notes.push(`MgSO₄ 25%: осмолярность ${S.osm.mg} мОсм/л — расчётное значение (2 иона × ${S.mg} ммоль/мл), принято врачом отделения; в листке-вкладыше не указана, не подтверждено. В Excel отделения ${S.osmMgExcel} мОсм/л.`);
  // R26: чувствительность к осмолярности Mg. Рабочее значение (расчётное) может снять порог периферического доступа, который сняло бы не любое значение: доступ не считать подтверждённым.
  const peripheralUncertain = access === 'peripheral' && ml.mg > 0 && !needsCentral({ conc, osm }) && needsCentral({ conc, osm: osmHigh });
  if (peripheralUncertain) notes.push(`Периферический доступ не подтверждён: при осмолярности MgSO₄ ${S.osmMgTheory} (рабочее значение) раствор ${f1(osm)} мОсм/л ниже порога ${RULES.peripheral.osmMax}, но при значении Excel (${S.osmMgExcel}) было бы ${f1(osmHigh)} мОсм/л — центральный доступ. Осмолярность MgSO₄ листком не подтверждена; решение о доступе за врачом.`);
  const printWarnings = offNoAccess ? [`Нет венозного доступа: ПП не назначено по решению врача, энтерально ${entPct}% потребности, в/в не восполняется ${f1(ivMl)} мл.`] : [];
  if (ml.mg > 0) printWarnings.push(`${peripheralUncertain ? 'Периферический доступ не подтверждён. ' : ''}Осмолярность основного раствора: ${f1(osm)} мОсм/л при MgSO₄ ${S.osmMgTheory} (рабочее, расчётное) и ${f1(osmHigh)} мОсм/л при ${S.osmMgExcel} (Excel); листком не подтверждена.`);
  const kcal = gG * S.kcal.glu + aaG * S.kcal.aa + ml.fat * S.kcal.fatMl + medG * S.kcal.glu;
  const intake = { prot: (aaG + entN.prot) / kg, fat: (ml.fat * S.fat + entN.fat) / kg, carb: (gG + medG + entN.carb) / kg, kcal: (kcal + entN.kcal) / kg };
  // Электролиты: растворы + носители.
  const ions = { na: (ml.na * S.na + inf.reduce((s, r) => s + r.volume * r.na, 0)) / kg, k: (ml.k * S.k + inf.reduce((s, r) => s + r.volume * r.k, 0)) / kg,
    mg: (ml.mg * S.mg + inf.reduce((s, r) => s + r.volume * r.mg, 0)) / kg, cl: (ml.na * S.na + ml.k * S.k + inf.reduce((s, r) => s + r.volume * r.cl, 0)) / kg, caMmol: (ml.ca * S.caMmolPerMl + inf.reduce((s, r) => s + r.volume * r.ca, 0)) / kg };
  // Раздельный учёт: энтерально (молоко/смесь), парентерально (растворы + носители), всего. Ничего не вычитается друг из друга (схема отделения).
  // Электролиты — ммоль/сут (фосфат энтерально — мг, как в таблице Excel; парентеральный фосфат не рассчитывается). Состав молока из Excel, не сверен с этикетками.
  const mi = milkName && MILK_IONS[milkName] ? MILK_IONS[milkName].map((x) => x * q) : [0, 0, 0, 0, 0, 0];
  const entIons = { k: mi[0] / RULES.atomic.k, na: mi[1] / RULES.atomic.na, ca: mi[2] / RULES.atomic.ca, mg: mi[3] / RULES.atomic.mg, cl: mi[5] / RULES.atomic.cl, pMg: mi[4] };
  const parIons = { k: ions.k * kg, na: ions.na * kg, ca: ions.caMmol * kg, mg: ions.mg * kg, cl: ions.cl * kg, pMg: 0 };
  const sumO = (a, b) => Object.fromEntries(Object.keys(a).map((k) => [k, a[k] + b[k]]));
  const nutrients = { units: 'г, ккал, ммоль (фосфат энтерально — мг)', source: 'состав молока из Excel отделения, не сверен с этикетками',
    enteral: { kcal: entN.kcal, prot: entN.prot, fat: entN.fat, carb: entN.carb, ...entIons },
    parenteral: { kcal: kcal + 0, prot: aaG, fat: ml.fat * S.fat, carb: gG + medG, ...parIons } };
  const unkMilkAll = ent > 0 && !m, unkMilk = ent > 0 && !(m && MILK_IONS[milkName]);   // нет молока вовсе — неизвестно всё; нет только ионов — неизвестны электролиты
  const unkDrugs = drugsLegacy > 0, unkCl = unkDrugs || inf.some((x) => x.volume > 0 && !x.clKnown);
  const why = (list) => list.filter(Boolean);
  nutrients.incomplete = {   // true = показатель неполный: известная часть суммы не равна полной
    kcal: unkDrugs || unkMilkAll, carb: unkDrugs || unkMilkAll, prot: unkMilkAll, fat: unkMilkAll,
    k: unkDrugs || unkMilk, na: unkDrugs || unkMilk, ca: unkDrugs || unkMilk, mg: unkDrugs || unkMilk, cl: unkCl || unkMilk,
    reasons: why([unkDrugs && 'препараты и растворители без состава', unkCl && !unkDrugs && 'хлор носителей не указан', unkMilkAll && 'энтеральное питание без указания молока или смеси', unkMilk && !unkMilkAll && 'электролиты молока не заданы', 'парентеральный фосфат не рассчитывается']) };
  nutrients.total = sumO(nutrients.enteral, nutrients.parenteral);
  nutrients.perKg = Object.fromEntries(Object.entries(nutrients.total).map(([k, v]) => [k, v / kg]));
  // ГИР: средняя за сутки (основной + носители) и верхняя/реальная оценка.
  const girMain = gG * 1000 / kg / periodMin, girCarriers = medG * 1000 / kg / periodMin, peakUpper = girMain + inf.reduce((s, r) => s + r.girActive, 0);
  let timeline = null;
  if (withStart) {
    timeline = girTimeline(kg, [...(noIv ? [] : [{ rate: mainMl / periodHours, glucose: conc, start: 0, hours: periodHours }]), ...inf.map((r) => ({ rate: r.rate, glucose: r.glucose, start: r.start, hours: r.hours }))], periodHours);
    if (!timeline) return fail(['Некорректное расписание GIR.']);
  } else if (inf.some((r) => r.glucose > 0)) notes.push('Расписание инфузий не задано: показана консервативная верхняя оценка пика СУГ (все одновременно).');
  // Сверка с КП РК №185 — только парентеральная часть; суммарное поступление (intake) нормам не сопоставляется.
  const hints = { fluid: null, protein: null, fat: range(fatG0 / kg / part, [0, RULES.kp185.fatMaxGKg]) }, deviations = [];
  const fl = ga && bw ? phaseIFluid({ birthWeight: bw, ga, dayOfLife: dol }) : null;
  if (fl) hints.fluid = range(total, fl);
  if (ga && !aaSkipped) { const k = RULES.kp185.aaGKg; hints.protein = range(aaG / kg / part, ga >= 37 ? k.term : dol === 1 ? k.preDay1 : k.pre); }
  const dev = (key, h, text) => { if (h && h.status !== 'ok') deviations.push({ key, status: h.status, text }); };
  dev('fluid', hints.fluid, `Жидкость ${f1(total)} мл/кг — ${hints.fluid && hints.fluid.status === 'high' ? 'выше' : 'ниже'} нормы КП РК №185 (${hints.fluid && hints.fluid.range.join('–')}).`);
  dev('protein', hints.protein, `Белок парентерально ${f1(aaG / kg / part)} г/кг — ${hints.protein && hints.protein.status === 'high' ? 'выше' : 'ниже'} нормы КП РК №185 (${hints.protein && hints.protein.range.join('–')}); доза по схеме отделения.`);
  dev('fat', hints.fat, `Жиры ${f1(fatG0 / kg / part)} г/кг — выше ${RULES.kp185.fatMaxGKg} г/кг (КП РК №185).`);
  if (fatKg > RULES.labelLimits.smofMaxGKgDay + EPS) deviations.push({ key: 'fatLabel', status: 'high', text: `Смофлипид ${f1(fatKg)} г/кг/сут — выше лимита ${RULES.labelLimits.smofMaxGKgDay} г/кг/сут (инструкция РК-ЛС-5 №021591 по замечанию ревью); схема отделения допускает до ${SC.ceil.fat}. ${RULES.labelNote}` });
  if (fatRate > RULES.labelLimits.smofNeonatalRateGKgH + EPS) deviations.push({ key: 'fatRateLabel', status: 'high', text: `Скорость жиров ${String(Math.round(fatRate * 1000) / 1000).replace('.', ',')} г/кг/ч — выше ${String(RULES.labelLimits.smofNeonatalRateGKgH).replace('.', ',')} г/кг/ч для новорождённых (Смофлипид, РК-ЛС-5 №021591 по замечанию ревью). ${RULES.labelNote}` });
  const aaRate = aaG / kg / periodHours;
  if (aaRate > RULES.labelLimits.aminovenMaxRateGKgH + EPS) deviations.push({ key: 'aaRateLabel', status: 'high', text: `Скорость аминокислот ${String(Math.round(aaRate * 1000) / 1000).replace('.', ',')} г/кг/ч — выше ${String(RULES.labelLimits.aminovenMaxRateGKgH).replace('.', ',')} г/кг/ч (Аминовен Инфант, инструкция по замечанию ревью). ${RULES.labelNote}` });
  if (ga && ga < 37 && aaG / kg / part > RULES.labelLimits.aminovenInfantPretermGKgDay + EPS) deviations.push({ key: 'aaLabel', status: 'high', text: `Белок парентерально ${f1(aaG / kg / part)} г/кг/сут — выше ${String(RULES.labelLimits.aminovenInfantPretermGKgDay).replace('.', ',')} г/кг/сут для недоношенных (Аминовен Инфант, опубликованная инструкция по замечанию ревью); схема отделения допускает до ${SC.ceil.aa}. ${RULES.labelNote}` });
  // Клинические блокировки: рецепт показан, но не готов к печати.
  if (!noIv && ml.ca <= 0) blocks.push('Кальций не назначен: по локальной практике требуется решение врача.');
  if (pIn > 0) { blocks.push('Фосфат: концентрация препарата не подтверждена, объём не рассчитан.'); if (ml.ca > 0) blocks.push('Ca + P: физико-химическая совместимость не подтверждена.'); }
  if (access === 'none' && !noIv && drugs <= 0 && !manualAny && pnMode !== 'continue') blocks.push(`Нет венозного доступа, а энтерально ${entPct}% потребности: ПП вводить некуда. Выберите «Без ПП по решению врача» или укажите доступ.`);
  else if (access === 'none' && (!noIv || drugs > 0)) blocks.push('Выбрано «Нет доступа», но указано в/в введение. Проверьте доступ, ПП и путь введения препаратов.');
  else if (access === 'unknown') { if (!noIv || drugs > 0) blocks.push('Тип венозного доступа не указан.'); }
  else if (access === 'peripheral' && needsCentral({ conc, osm })) blocks.push('Нужен центральный катетер: глюкоза в растворе или осмолярность выше допустимых для периферического доступа.');
  // R08: фактическая СУГ (основной раствор + носители) должна совпадать с целевой, иначе нужно подтверждение врача.
  const girAct = (gG + medG) * 1000 / kg / periodMin;
  let girConfirmed = null;
  if (!noIv && !noFit && gir > 0 && Math.abs(girAct - gir) > RULES.girToleranceMgKgMin) {
    const txt = `целевая ${f1(gir)}, фактическая ${String(Math.round(girAct * 100) / 100).replace('.', ',')} мг/кг/мин`;
    if (o.girAccept === true) { girConfirmed = { target: gir, actual: girAct }; notes.push(`Врач подтвердил расхождение СУГ: ${txt}.`); }
    else blocks.push(`СУГ не достигает заданной: ${txt}. Измените задание или подтвердите расхождение.`);
  }
  // R12/R14/R15: у каждой инфузии своя проверка осмолярности. Нижняя оценка идеализирована и не подтверждает совместимость.
  const OE = RULES.osmEstimate, mm = Math.max(...Object.values(OE.glucoseMolarMassG));
  const osmLowerOf = (x) => x.glucose * 10 * 1000 / mm + (x.na + x.k + x.ca + x.mg + x.cl) * 1000;
  inf.forEach((x, i) => {
    if (!(x.volume > 0)) return;
    const L = `Инфузия ${i + 1} (${x.name})`, est = osmLowerOf(x);
    if (x.osmKnown && x.osm < est * (1 - OE.contradictionTol)) blocks.push(`${L}: осмолярность ${f1(x.osm)} мОсм/л противоречит составу (по составу не меньше ≈${f1(est)}) — проверьте введённые данные.`);
    if (access !== 'peripheral') return;
    if (x.glucose > RULES.peripheral.glucoseMaxPct + EPS) blocks.push(`${L}: глюкоза ${f1(x.glucose)}% выше ${f1(RULES.peripheral.glucoseMaxPct)}% — недопустима при периферическом доступе, нужен центральный.`);
    if (!x.osmKnown) blocks.push(`${L}: осмолярность не указана — при периферическом доступе совместимость не подтверждена (по составу не меньше ≈${f1(est)} мОсм/л, оценка идеализирована).`);
    else if (Math.max(x.osm, est) >= RULES.peripheral.osmMax - EPS) blocks.push(`${L}: осмолярность ${f1(Math.max(x.osm, est))} мОсм/л — периферический доступ недопустим (≥ ${RULES.peripheral.osmMax}).`);
  });
  // R22: препараты без состава при периферическом доступе. По решению врача 22.12.2026 это замечание, печать не закрывается.
  if (access === 'peripheral' && drugsLegacy > 0) warn.push(`Периферический доступ: осмолярность препаратов (${f1(drugsLegacy)} мл) неизвестна. Проверьте, можно ли вводить их в периферическую вену.`);
  inf.forEach((x, i) => { if (x.unknown.length) blocks.push(`Инфузия ${i + 1} (${x.name}): не указан состав (${x.unknown.join(', ')}) — впишите 0, если компонента нет.`); });
  const unverified = Object.values(RULES.products).filter((p) => p.status !== 'instruction').map((p) => p.name);
  // Неподтверждённые характеристики именно тех компонентов, что вошли в назначение (R07).
  const unverifiedUsed = Object.entries(RULES.products).filter(([k, p]) => p.status !== 'instruction' && (ml[k] || 0) > EPS).map(([, p]) => p.name);
  const incomplete = { gir: drugsLegacy > 0, electrolytes: drugsLegacy > 0, chloride: drugsLegacy > 0 || inf.some((x) => x.volume > 0 && !x.clKnown), reasons: [] };
  if (drugsLegacy > 0) {
    unverifiedUsed.push('Препараты + растворители: состав не указан (глюкоза и электролиты не учтены)');
    incomplete.reasons.push('препараты без состава');
    notes.push(`Препараты и растворители ${f1(drugsLegacy)} мл введены без состава: глюкоза и электролиты в них не учтены, СУГ и электролиты неполны. Укажите их как инфузию с составом.`);
  }
  if (incomplete.chloride) {
    unverifiedUsed.push('Хлор носителей не указан: суммарный хлор неполон');
    incomplete.reasons.push('хлор носителей');
    notes.push('Хлор из NaCl и KCl основного раствора посчитан; хлор и другие противоионы носителей не указаны — суммарный хлор неполон. Хлор из натрия автоматически не выводится.');
  }
  const res = { ...base, aaKg: noIv ? 0 : mlIn.aa !== undefined ? aaG / kg : aaKg, gG, aaG, fatG: ml.fat * S.fat, gir: girMain + girCarriers, girMain, girCarriers, peakUpper, peakActual: timeline ? timeline.peak : null, girTimeline: timeline, medG,
    conc, osm, osmLow, osmHigh, peripheralUncertain, printWarnings, osmMgTheory: S.osmMgTheory, kcalKg: kcal / kg, npc: aaG ? (gG * S.kcal.glu + medG * S.kcal.glu + ml.fat * S.kcal.fatMl) / aaG : null,
    intake, ions, nutrients, feedStart, feedEveryH, feedSlots, girTarget: noIv ? null : gir || null, girConfirmed, girGap: !noIv && gir > 0 ? girAct - gir : null, noIv: noIv ? { share: entShare, rule: ENT_NO_IV } : null, noFit: noFit ? { overMl } : null, incomplete, unverifiedUsed, rateMain: mainMl / periodHours, rateFat: ml.fat / fatH, caMgKg: ml.ca * S.caMgPerMl / kg, hints, deviations, unverified, mathReady: true, researchPrintReady: blocks.length === 0, ready: blocks.length === 0 };
  // R01: ни одно число результата не может быть бесконечным или NaN.
  if (!finiteDeep(res)) return fail(['Переполнение или некорректное число в расчёте: проверьте введённые значения.']);
  return res;
}
if (typeof module !== 'undefined') module.exports = { calculate, phaseIFluid, aaByDay, fatByDay, needsCentral, VERSION };
