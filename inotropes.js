'use strict';
const { DRUGS, weightProblem } = require('./drugs');
// «Инотропная поддержка ОРИТН»: фактическая локальная схема отделения приготовления инотропов и вазоактивных.
// Доза адреналина рассчитана по основанию только для указанной в карточке формы.
// См. docs/shift-update.md. Проверка конкретной ампулы остаётся за врачом.
// Вклад в жидкость и СУГ: по решению врача 11.12.2026 введённая скорость входит в расчёт ПП строкой «Инфузии» через лист назначений (orders.js);
// сам модуль ПП не вызывает и формулы не менялись. clinicalReady остаётся false.

const INO_FINAL_ML = 12;            // конечный объём шприца, мл
const INO_MIN_PER_DAY = 1440;
const INO_STATUS = 'department/pending_validation';
const INO_CLINICAL_READY = false;   // как и в ядре ПП: не готово к клиническому применению
const INO_FEED_TO_PN = true;      // решение врача 11.12.2026: передача только через лист назначений (orders.js)
const INO_MIN_DRUG_ML = 0.1;        // защитный порог разработчика: набор препарата меньше 0,1 мл не считается измеримым (подтвердить по оборудованию отделения, F6)
const NA_MMOL_ML = 0.154;           // NaCl 0,9% = 154 ммоль/л Na и Cl
const GLU5_MG_ML = 50;              // глюкоза 5% = 50 мг/мл

// Формула: объём препарата, мл = масса, кг × mult × 1440 / stock; stock — мкг в 1 мл ампулы. Остальное до 12 мл — растворитель.
// mult — доза, мкг/кг/мин, при расходе шприца 12 мл за 24 ч (0,5 мл/ч): вывод из формулы, подтвердить у врача (F3).
const V = { medical: null, pharmaceutical: null };
const INO = [
  { id: 'adr', n: 'Адреналин 0,18% (1 мг/мл основания)', formula: 'масса × 0,5 × 1440 / 1000', mult: 0.5, stock: 1000, stockText: 'Ампула 1 мл, гидротартрат 0,18% в эквиваленте 1 мг эпинефрина (основания) на мл', solvent: 'NaCl 0,9%', solventKey: 'nacl', status: INO_STATUS, validation: { ...V },
    points: [0.05, 0.1, 0.2, 0.5, 1],
    limits: [{ src: 'kzRds', who: 'РК', lo: 0.05, hi: 1.0 }, { src: 'kzRds', who: 'РК', lo: 0.01, hi: 0.05 }, { src: 'kzNo', who: 'РК', lo: 0.02, hi: 0.3 }, { src: 'aAdrInf', who: 'межд.', lo: 0.05, hi: 1 }],
    route: 'Центральный венозный доступ, отдельная линия (ANMF).' },
  { id: 'dopa', n: 'Допамин 4%', formula: 'масса × 5 × 1440 / 40000', mult: 5, stock: 40000, stockText: '4% = 40 мг/мл = 40000 мкг/мл', solvent: 'NaCl 0,9%', solventKey: 'nacl', status: INO_STATUS, validation: { ...V },
    points: [2, 5, 10, 15, 20],
    limits: [{ src: 'kzRds', who: 'РК', lo: 2, hi: 10 }, { src: 'kzCchd', who: 'РК', lo: 2, hi: 20 }, { src: 'kzNo', who: 'РК', lo: 3, hi: 15 }, { src: 'aDopa', who: 'межд.', lo: 5, hi: 20 }],
    route: 'Не болюсно, отдельная линия (ANMF).' },
  { id: 'dobu', n: 'Добутамин 1,25%', formula: 'масса × 5 × 1440 / 12500', mult: 5, stock: 12500, stockText: '1,25% = 12,5 мг/мл = 12500 мкг/мл', solvent: 'NaCl 0,9%', solventKey: 'nacl', status: INO_STATUS, validation: { ...V },
    points: [2, 5, 10, 15, 20],
    limits: [{ src: 'kzRds', who: 'РК', lo: 2, hi: 20 }, { src: 'kzCchd', who: 'РК', lo: 5, hi: 15 }, { src: 'aDobu', who: 'межд.', lo: 5, hi: 20 }],
    route: 'При низком ОПСС (септический шок) не препарат первого выбора (ANMF).' },
  { id: 'nor', n: 'Карденор (норэпинефрин) 1 мг/мл', formula: 'масса × 0,5 × 1440 / 1000', mult: 0.5, stock: 1000, stockText: '1 мг/мл = 1000 мкг/мл (как на ампуле 4 мг/4 мл)', solvent: 'Глюкоза 5%', solventKey: 'glu5', status: INO_STATUS, validation: { ...V },
    points: [0.05, 0.1, 0.2, 0.3, 0.5, 1],
    limits: [{ src: 'kzRds', who: 'РК', lo: 0.1, hi: 0.3 }, { src: 'kzNo', who: 'РК', lo: 0.02, hi: 0.3 }, { src: 'aNor', who: 'межд.', lo: 0.05, hi: 1 }],
    route: 'Через центральный катетер, отдельная линия (ANMF).' },
];

// ── строгие проверки входов (FINAL-01): только конечные числа типа number, строки и null не приводятся
const inoOkNum = (v) => typeof v === 'number' && Number.isFinite(v) && v > 0;
const inoAllFinite = (o) => Object.values(o).every((v) => typeof v !== 'number' || Number.isFinite(v));

// Подтверждение концентрации ампулы (FINAL-02): делитель формулы должен совпасть с концентрацией ампулы в карточке справочника,
// а эта концентрация — быть подтверждена (conc.ok === true). Иначе готовое приготовление не выдаётся.
function inoStock(item) {
  const card = DRUGS.find((d) => d.id === item.id), c = card && (card.conc || []).find((x) => Math.abs((x.mg || 0) * 1000 - item.stock) < 1e-9);
  if (!c) return { confirmed: false, reason: `делитель формулы (${item.stock} мкг/мл) не совпадает ни с одной концентрацией ампулы в справочнике — какая это концентрация действующего вещества (основание или соль), подтвердить по инструкции конкретной ампулы (F1)` };
  // Отдельный профиль инфузии, не разрешает расчёт произвольных ампул или болюсов.
  if (item.id === 'adr' && item.stock === 1000 && c.mg === 1 && c.infusionProfile === 'epinephrine-base-1')
    return { confirmed: true, instructionVerified: false, reason: '', note: 'Только для ампулы 1 мл, где 0,18% гидротартрата соответствует 1 мг эпинефрина (основания). Сверьте с инструкцией вашей ампулы. При другом составе расчёт неприменим' };
  if (c.ok !== true) return { confirmed: false, reason: `концентрация ампулы не подтверждена: ${c.why || 'нужна сверка с инструкцией'} (F${item.id === 'nor' ? 2 : 1})` };
  const instructionVerified = !!(card.rev && card.rev.label);   // инструкция конкретного производителя сверена (rev.label); флаг conc.ok — это только перечень отделения
  return { confirmed: true, reason: '', instructionVerified };
}

const REF_NOTE = 'справочный расчёт: концентрация ампулы подтверждена только перечнем отделения, инструкция конкретного производителя не сверена';
// Формула без подтверждения ампулы — ТОЛЬКО для проверки арифметики (обратная проверка, таблица для ревью); для приготовления не используется.
function inoFormula(item, kg) {
  const wp = weightProblem(kg);
  if (wp) return { blocked: wp };
  const amountUg = kg * item.mult * INO_MIN_PER_DAY, drugMl = amountUg / item.stock, solventMl = INO_FINAL_ML - drugMl;
  if (solventMl < 0) return { blocked: 'объём препарата больше конечных 12 мл — проверьте массу' };
  const r = { formulaOnly: true, amountUg, drugMl, solventMl, finalMl: INO_FINAL_ML, concUgMl: amountUg / INO_FINAL_ML };
  return inoAllFinite(r) ? r : { blocked: 'результат не конечное число — проверьте ввод' };
}
// Подготовка шприца. При недопустимой массе или неподтверждённой ампуле чисел нет: {blocked}.
function inoPrep(item, kg) {
  const f = inoFormula(item, kg);
  if (f.blocked) return f;
  // v1.3.3 (AUD-03b): объём меньше измеримого — готовый рецепт не выдаётся; двойное разведение не вводится, решение за врачом.
  if (f.drugMl < INO_MIN_DRUG_ML - 1e-12) return { blocked: `набор препарата ${String(Math.round(f.drugMl * 1000) / 1000).replace('.', ',')} мл меньше измеримого минимума ${String(INO_MIN_DRUG_ML).replace('.', ',')} мл — готовый рецепт не выдаётся; способ приготовления определяет врач (F6)` };
  const st = inoStock(item);
  if (!st.confirmed) return { blocked: 'приготовление заблокировано: ' + st.reason };
  const { formulaOnly, ...r } = f;
  return st.instructionVerified ? r : { ...r, referenceOnly: true, referenceNote: st.note || REF_NOTE };
}
// Доза, мкг/кг/мин, при скорости rate мл/ч: концентрация шприца пропорциональна массе, поэтому масса сокращается. Неверный вход → NaN, не Infinity.
const inoFin = (x) => (Number.isFinite(x) ? x : NaN);
const inoDoseFromRate = (item, kg, rate) => (!weightProblem(kg) && inoOkNum(rate) ? inoFin(rate * (item.mult * INO_MIN_PER_DAY / INO_FINAL_ML) / 60) : NaN);
const inoRateFromDose = (item, kg, dose) => (!weightProblem(kg) && inoOkNum(dose) ? inoFin(dose / (item.mult * INO_MIN_PER_DAY / INO_FINAL_ML / 60)) : NaN);
// Скорость для дозы: готовая скорость выдаётся только внутри диапазонов источников и при подтверждённой ампуле.
function inoRateForDose(item, kg, dose) {
  const p = inoPrep(item, kg); if (p.blocked) return { blocked: p.blocked };
  if (!inoOkNum(dose)) return { blocked: 'доза должна быть конечным числом больше 0' };
  const c = inoDoseCheck(item, dose);
  if (c.level === 'above-all' || c.level === 'below') return { blocked: 'доза вне диапазонов источников (' + c.msg + ') — готовая скорость не выдаётся, решение за врачом' };
  const rateMlH = inoRateFromDose(item, kg, dose);
  return Number.isFinite(rateMlH) ? { rateMlH, doseCheck: c } : { blocked: 'результат не конечное число' };
}

// Работа шприца при скорости rate мл/ч: доза, длительность, суточный объём, Na/Cl/глюкоза из растворителя.
function inoRunCalc(item, kg, rate, p) {
  if (p.blocked) return { blocked: p.blocked };
  if (!inoOkNum(rate)) return { blocked: 'скорость должна быть конечным числом больше 0 мл/ч' };
  const dose = inoDoseFromRate(item, kg, rate), c = Number.isFinite(dose) ? inoDoseCheck(item, dose) : null;
  if (!c) return { blocked: 'результат не конечное число — проверьте ввод' };
  if (c.level === 'above-all' || c.level === 'below') return { blocked: 'скорость вне схемы: ' + c.msg + ' — готовые значения не выдаются, решение за врачом' };
  const dayMl = rate * 24, solventDayMl = dayMl * p.solventMl / INO_FINAL_ML, nacl = item.solventKey === 'nacl', glu = item.solventKey === 'glu5';
  const na = nacl ? solventDayMl * NA_MMOL_ML : 0, glucoseMg = glu ? solventDayMl * GLU5_MG_ML : 0;
  const r = { doseUgKgMin: dose, hours: INO_FINAL_ML / rate, dayMl, dayMlKg: dayMl / kg, solventDayMl,
    naMmol: na, clMmol: na, naMmolKg: na / kg, clMmolKg: na / kg, glucoseMg, glucoseMgKg: glucoseMg / kg, girMgKgMin: glucoseMg / kg / INO_MIN_PER_DAY };
  return inoAllFinite(r) ? r : { blocked: 'результат не конечное число — проверьте ввод' };
}
const inoRun = (item, kg, rate) => {
  const p = inoPrep(item, kg), r = inoRunCalc(item, kg, rate, p);
  return !r.blocked && p.referenceOnly ? { ...r, referenceOnly: true, referenceNote: p.referenceNote } : r;
};
const inoRunFormula = (item, kg, rate) => { const r = inoRunCalc(item, kg, rate, inoFormula(item, kg)); return r.blocked ? r : { formulaOnly: true, ...r }; };   // только проверка арифметики
// Суммарный вклад введённых скоростей (справочно): блокированные и нечисловые записи пропускаются, итог всегда конечный.
function inoTotals(runs) {
  const t = { any: false, ml: 0, mlKg: 0, na: 0, naKg: 0, glu: 0, gluKg: 0, gir: 0 };
  for (const q of runs || []) {
    if (!q || q.blocked || !inoAllFinite(q) || typeof q.dayMl !== 'number') continue;
    t.any = true; t.ml += q.dayMl; t.mlKg += q.dayMlKg; t.na += q.naMmol; t.naKg += q.naMmolKg; t.glu += q.glucoseMg; t.gluKg += q.glucoseMgKg; t.gir += q.girMgKgMin;
  }
  return inoAllFinite(t) ? t : { any: false, ml: 0, mlKg: 0, na: 0, naKg: 0, glu: 0, gluKg: 0, gir: 0 };
}

// Итог по активным позициям (введена скорость): если хоть одна активная позиция заблокирована или вне схемы — сумма НЕПОЛНАЯ,
// не вошедшие препараты названы, для остатка жидкости и расчёта ПП она не используется (в расчёт ПП идут только позиции листа назначений — каждая строкой «Инфузии», заблокированные не передаются).
// entries: [{ item, active, run }]; active — скорость введена; run — результат inoRun.
function inoSummary(entries) {
  const list = Array.isArray(entries) ? entries : [];
  const act = list.filter((e) => e && e.active);
  const bad = act.filter((e) => !e.run || e.run.blocked || !inoAllFinite(e.run));
  const good = act.filter((e) => !bad.includes(e));
  const t = inoTotals(good.map((e) => e.run));
  const excluded = bad.map((e) => ({ id: e.item.id, name: e.item.n, reason: (e.run && e.run.blocked) || 'нет результата' }));
  const incomplete = excluded.length > 0, referenceOnly = good.some((e) => e.run.referenceOnly);
  return { ...t, incomplete, excluded, referenceOnly, referenceNote: referenceOnly ? REF_NOTE : '',
    warning: incomplete ? 'Суммарный объём неполный: не вошли ' + excluded.map((x) => x.name).join(', ') + '. Использовать как итог, для остатка жидкости или в расчёте ПП нельзя.' : '',
    usableForFluidBalance: t.any && !incomplete };
}
// Объём инотропов для остатка жидкости: только из полной суммы; иначе null (неполную сумму как итог не использовать)
const inoFluidForBalance = (sum) => (sum && sum.usableForFluidBalance ? { dayMl: sum.ml, mlKg: sum.mlKg } : null);

// Проверка дозы по диапазонам источников (РК и международные). Только предупреждение, дозу не меняет.
function inoDoseCheck(item, dose) {
  const mx = (who) => Math.max(0, ...item.limits.filter((l) => !who || l.who === who).map((l) => l.hi));
  const kzMax = mx('РК'), intlMax = mx('межд.'), all = Math.max(kzMax, intlMax), min = Math.min(...item.limits.map((l) => l.lo));
  if (dose > all) return { level: 'above-all', msg: `выше максимума источников (${all} мкг/кг/мин)` };
  if (dose > kzMax) return { level: 'above-kz', msg: `выше диапазона протокола РК (до ${kzMax}), в пределах международного (до ${intlMax})` };
  if (dose > intlMax) return { level: 'above-intl', msg: `выше международного диапазона (до ${intlMax}), в пределах протокола РК` };
  if (dose < min) return { level: 'below', msg: `ниже диапазонов источников (от ${min} мкг/кг/мин)` };
  return { level: 'ok', msg: 'в диапазонах источников' };
}

// Обратная проверка формулы: из объёма препарата возвращаем множитель (доза при расходе 12 мл за 24 ч).
function inoBackCheck(item, kg) {
  const p = inoFormula(item, kg);   // арифметика формулы проверяется независимо от подтверждения ампулы
  if (p.blocked) return { ok: false, blocked: p.blocked };
  const got = p.drugMl * item.stock / (kg * INO_MIN_PER_DAY);
  return { ok: Math.abs(got - item.mult) < 1e-9, got, expected: item.mult };
}

// Концентрация по массе: локальная схема против международного разведения на 50 мл (ANMF) — мкг/кг в 1 мл.
function inoVsIntl(item) {
  const local = item.mult * INO_MIN_PER_DAY / INO_FINAL_ML, intl = DRUGS.find((d) => d.id === item.id).inf.per1 * 60;
  return { local, intl, ratio: local / intl };
}

// Что показать врачу на согласование. Схему разработчик не менял.
function inoFindings() {
  const r = Object.fromEntries(INO.map((x) => [x.id, inoVsIntl(x)])), f = (x) => String(Math.round(x * 1000) / 1000).replace('.', ',');
  return [
    { id: 'F1', drug: 'adr', factor: 1, text: 'Адреналин 0,18%, ампула 1 мл. Расчёт только для формы с эквивалентом 1 мг/мл эпинефрина. Доза по основанию, делитель 1000. Процент соли сам по себе не подтверждает концентрацию основания.' },
    { id: 'F2', drug: 'nor', factor: 1, text: 'Карденор: решено 12.12.2026. По инструкции РК (РК-ЛС-5№025479) в ампуле 4 мл 8 мг тартрата = 4 мг основания, то есть 1 мг/мл основания. Делитель 1000 верен, доза в мкг/кг/мин по основанию, поправка 0,5 не нужна.' },
    { id: 'F3', drug: 'all', text: 'Из формул следует режим: шприц 12 мл расходуется за 24 ч (0,5 мл/ч); при 0,5 мл/ч доза равна множителю формулы (0,5 мкг/кг/мин адреналин и Карденор, 5 мкг/кг/мин допамин и добутамин), а 1 мл/ч = удвоенный множитель. Подтвердить, что именно так принято в отделении.' },
    { id: 'F4', drug: 'all', text: `Сравнение концентрации по массе с международным разведением на 50 мл (ANMF), мкг/кг в 1 мл: допамин ${f(r.dopa.local)} против ${f(r.dopa.intl)} (одинаково); добутамин ${f(r.dobu.local)} против ${f(r.dobu.intl)} (одинаково); адреналин ${f(r.adr.local)} против ${f(r.adr.intl)} (в ${f(r.adr.ratio)} раз концентрированнее); Карденор ${f(r.nor.local)} против ${f(r.nor.intl)} (в ${f(r.nor.ratio)} раз концентрированнее). У адреналина и Карденора на 1 мл/ч приходится 1 мкг/кг/мин, дозы 0,05–0,3 требуют скоростей 0,05–0,3 мл/ч — проверить точность шприцевого насоса. Для сведения врача.` },
    { id: 'F5', drug: 'all', text: 'Допамин и добутамин: дозы протоколов выражены как действующее вещество (гидрохлорид, как на ампуле); различий соль/основание в источниках не нашлось. До подтверждения инструкций конкретных производителей (концентрации 40 и 12,5 мг/мл взяты из перечня отделения) расчёт по ним справочный. Натрий и хлор считаются только из растворителя; хлорид натрия и прочие вспомогательные вещества ампул не учитываются.' },
    { id: 'F6', drug: 'all', text: 'Минимальный измеримый объём препарата для набора принят разработчиком 0,1 мл как защитный порог (при меньшем объёме рецепт не выдаётся). Подтвердить по градуировке шприцев отделения; двойное разведение не вводилось — выбор способа приготовления за врачом.' },
  ];
}

if (typeof module !== 'undefined') module.exports = { INO, INO_FINAL_ML, INO_STATUS, INO_CLINICAL_READY, INO_FEED_TO_PN, inoPrep, inoFormula, inoStock, inoRun, inoRunFormula, inoRateForDose, inoTotals, inoSummary, inoFluidForBalance, inoDoseFromRate, inoRateFromDose, inoDoseCheck, inoBackCheck, inoVsIntl, inoFindings };
