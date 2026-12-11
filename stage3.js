'use strict';
// Этап 3 лекарственного модуля (исследовательский статус): сурфактанты (порактант альфа, берактант), дексаметазон (DART и другие схемы),
// лечение гемодинамически значимого ОАП (ибупрофен, парацетамол) и флуконазол.
// Правила те же, что в antibiotics.js:
//  • схемы протокола РК и ANMF хранятся и считаются раздельно; общий «допустимый диапазон» не строится;
//  • обязательные сведения вводятся явно, значения по умолчанию не подставляются; пока что-то не заполнено — расчёта нет;
//  • границы источников применяются буквально; спорное место не разрешается молча (статус ambiguous/conflict);
//  • мл считаются только для подтверждённой концентрации и подтверждённой формы; иначе блок с причиной;
//  • результат — кандидат для проверки врачом, не назначение; clinicalReady всегда false;
//  • спорные места и неподтверждённые данные — в реестре S3_ISSUES; врач или фармацевт решает, разработчик не угадывает.
// В расчёт ПП результат попадает только через лист назначений (orders.js) после проверок.

const { DRUGS } = require('./drugs');

const S3_CLINICAL_READY = false;
const S3_STATUS = 'исследовательский справочник; pending_validation (медицинская и фармацевтическая проверка не проведена)';
const S3_CHECKED_ON = '2026-12-10';
const S3_CARD = { curo: 'curo', surv: 'surv', dexa: 'dexa', ibuiv: 'ibu', ibupo: 'ibu', para: 'para', fluc: 'fluc' }; // карточки общего справочника → калькулятор этапа 3 (расчёт в карточках не выполняется, S38)
const S3_IDS = ['curo', 'surv', 'dexa', 'ibu', 'para', 'fluc'];
const S3_NAMES = { curo: 'Порактант альфа (Куросурф)', surv: 'Берактант (Сурванта)', dexa: 'Дексаметазон', ibu: 'Ибупрофен (ГЗОАП)', para: 'Парацетамол', fluc: 'Флуконазол' };
const S3_MIN_ML = 0.1, S3_MIN_RATE_ML_H = 0.1; // как в антибиотиках (запись A35)

const s3Src = (src, url, version, reviewDue) => ({ src, url, version, reviewDue: reviewDue || null });
const s3Stock = (id) => { const c = ((DRUGS.find((d) => d.id === id) || {}).conc || [])[0]; return c && c.ok === true && c.mg ? { ok: true, mgMl: c.mg, l: c.l } : null; };

const S3 = {
  curo: { id: 'curo', name: S3_NAMES.curo, stock: s3Stock('curo'),
    kz: s3Src('КП МЗ РК «Респираторный дистресс-синдром», 2016, таблица основных лекарственных средств', 'https://diseases.medelement.com/disease/респираторный-дистресс-синдром-неонатология/14735', '2016'),
    anmf: s3Src('ANMF Poractant alfa (Curosurf) v2.0', 'https://www.anmfonline.org/wp-content/uploads/2023/08/Curosurf-Poractant_ANMFv2.0_Full_20230601-1.pdf', 'v2.0 (10/12/2020, errata 01/06/2023)', '10/12/2025') },
  surv: { id: 'surv', name: S3_NAMES.surv, stock: s3Stock('surv'),
    kz: s3Src('КП МЗ РК «Респираторный дистресс-синдром», 2016, таблица основных лекарственных средств', 'https://diseases.medelement.com/disease/респираторный-дистресс-синдром-неонатология/14735', '2016'),
    anmf: s3Src('ANMF Beractant (Survanta) v2.0', 'https://www.anmfonline.org/wp-content/uploads/2021/06/survanta-beractant-10122020-2.0.pdf', 'v2.0 (10/12/2020)', '10/12/2025') },
  dexa: { id: 'dexa', name: S3_NAMES.dexa, stock: s3Stock('dexa'), basisConfirmed: false,
    kz: null,
    anmf: s3Src('ANMF Dexamethasone v6.0', 'https://www.anmfonline.org/wp-content/uploads/2024/12/Dexamethasone_ANMFv6.0_20241205-1.pdf', 'v6.0 (06/05/2022; errata 21/11/2024 или 05/12/2024)', '06/05/2027') },
  ibu: { id: 'ibu', name: S3_NAMES.ibu, stock: s3Stock('ibupo'), stockIv: s3Stock('ibuiv'), ivEquivalentConfirmed: false,
    kz: s3Src('КП МЗ РК «Респираторный дистресс-синдром», 2016 (ибупрофен, индометацин); КП «Открытый артериальный проток» 2018', 'https://diseases.medelement.com/disease/респираторный-дистресс-синдром-неонатология/14735', '2016 / 2018'),
    anmf: s3Src('ANMF Ibuprofen v3.0', 'https://www.anmfonline.org/wp-content/uploads/2022/06/Ibuprofen_ANMFv3.0_20251127.pdf', 'v3.0 (23.09.2021; errata 13.12.2024 и 27.11.2025)', '23.09.2026') },
  para: { id: 'para', name: S3_NAMES.para, stock: s3Stock('para'),
    kz: null,
    anmf: s3Src('ANMF Paracetamol v4.0', 'https://www.anmfonline.org/wp-content/uploads/2022/02/Paracetamol_-ANMFv4.0_20220203.pdf', 'v4.0 (03.02.2022)', '03.02.2027') },
  fluc: { id: 'fluc', name: S3_NAMES.fluc, stock: s3Stock('fluc'),
    kz: s3Src('КП МЗ РК «Респираторный дистресс-синдром», 2016 (профилактика); КП «Бактериальный сепсис», 2023', 'https://diseases.medelement.com/disease/респираторный-дистресс-синдром-неонатология/14735', '2016 / 2023'),
    anmf: s3Src('ANMF Fluconazole v3.0', 'https://www.anmfonline.org/wp-content/uploads/2022/06/Fluconazole_ANMFv3.0_20210916.pdf', 'v3.0 (16.09.2021)', '16.09.2026') },
};

// ── входные поля
const s3Int = (v) => typeof v === 'number' && Number.isInteger(v);
const s3Bool = (v) => typeof v === 'boolean';
const s3Num = (v) => typeof v === 'number' && Number.isFinite(v);
const s3Pos = (v) => s3Num(v) && v > 0;
const S3_FIELDS = {
  kg: [(v) => s3Num(v) && v >= 0.3 && v <= 10, 'масса: число 0,3–10 кг (граммы не принимаются)'],
  birthKg: [(v) => s3Num(v) && v >= 0.3 && v <= 6, 'масса при рождении: число 0,3–6 кг'],
  gaW: [(v) => s3Int(v) && v >= 22 && v <= 44, 'ГВ: целые недели 22–44'],
  gaD: [(v) => s3Int(v) && v >= 0 && v <= 6, 'дни ГВ: целое 0–6'],
  pnaD: [(v) => s3Int(v) && v >= 0 && v <= 365, 'возраст (завершённые сутки жизни): целое 0–365'],
  indication: [null, 'показание'],
  doseNumber: [(v) => s3Int(v) && v >= 1 && v <= 30, 'номер дозы: целое 1–30'],
  hoursSincePrev: [(v) => s3Num(v) && v >= 0 && v <= 240, 'часов с предыдущей дозы: 0–240'],
  regimen: [(v) => ['dart', 'moderate', 'high', 'preext'].includes(v), 'схема: dart, moderate, high или preext'],
  purpose: [(v) => ['analgesia', 'pda'].includes(v), 'цель: analgesia или pda'],
  urineMlKgH: [(v) => s3Num(v) && v >= 0 && v <= 20, 'диурез за последние 8 ч: 0–20 мл/кг/ч'],
  creatinine: [(v) => s3Num(v) && v > 0 && v <= 1500, 'креатинин: число >0 и ≤1500 мкмоль/л'],
  urea: [(v) => s3Num(v) && v >= 0 && v <= 100, 'мочевина: 0–100 ммоль/л'],
  alt: [(v) => s3Num(v) && v >= 0 && v <= 5000, 'АЛТ: 0–5000 Ед/л'],
  courseNumber: [(v) => s3Int(v) && v >= 1 && v <= 3, 'номер курса ибупрофена: целое 1–3'],
  courseDay: [(v) => s3Int(v) && v >= 1 && v <= 3, 'день курса: целое 1–3'],
  ageHoursAtStart: [(v) => s3Num(v) && v >= 0 && v <= 8760, 'возраст при начале курса: часы жизни 0–8760'],
  given24hMgKg: [(v) => s3Num(v) && v >= 0 && v <= 60, 'введено за последние 24 ч: 0–60 мг/кг'],
  hoursSinceCourseStart: [(v) => s3Num(v) && v >= 0 && v <= 240, 'часов с первого введения курса: 0–240 (фактическое время, не условный график 24 ч)'],
  courseState: [(v) => ['start', 'continuation'].includes(v), 'состояние курса: start (начало) или continuation (продолжение)'],
  prevDosesMgKg: [(v) => Array.isArray(v) && v.every((x) => s3Num(x) && x > 0 && x <= 20), 'предыдущие введения курса: список доз мг/кг, каждая >0 и ≤20'],
};
const S3_BOOLS = ['hsPda', 'thrombocytopenia', 'bleeding', 'nec', 'severeInfection', 'ductDependentChd', 'pulmHtn', 'severeJaundice', 'liverDisease', 'untreatedInfection', 'nsaid', 'arrhythmia', 'qtDrugs', 'highFungalRateUnit', 'pdaReassessed', 'renalImpairment', 'hypothermia', 'sepsis', 'dehydration', 'liverInjurySigns', 'postCandidaSepsisTreated', 'hypersensitivity'];
const S3_IND = { curo: ['rds', 'mas', 'prophylaxis'], surv: ['rds', 'mas', 'prophylaxis'], fluc: ['treatment', 'prophylaxis'] };
const S3_BASE = ['kg', 'gaW', 'gaD', 'pnaD'];
function s3Required(id, p) {
  const r = S3_BASE.slice();
  if (id === 'curo' || id === 'surv') { r.push('indication', 'doseNumber'); if (s3Int(p.doseNumber) && p.doseNumber > 1) r.push('hoursSincePrev'); }
  if (id === 'dexa') r.push('untreatedInfection', 'nsaid');
  if (id === 'ibu') { r.push('hsPda', 'urineMlKgH', 'creatinine', 'urea', 'thrombocytopenia', 'bleeding', 'nec', 'severeInfection', 'ductDependentChd', 'pulmHtn', 'severeJaundice', 'courseNumber', 'courseDay', 'ageHoursAtStart'); if (s3Int(p.courseDay) && p.courseDay > 1) r.push('hoursSinceCourseStart'); if (s3Int(p.courseNumber) && p.courseNumber > 1) r.push('pdaReassessed'); if (s3Int(p.courseDay) && p.courseDay > 1) r.push('prevDosesMgKg', 'hoursSincePrev'); }
  if (id === 'para') { r.push('purpose', 'liverDisease', 'liverInjurySigns', 'renalImpairment', 'hypothermia', 'sepsis', 'dehydration', 'given24hMgKg', 'courseState'); if (p.courseState === 'continuation') r.push('hoursSincePrev'); if (p.purpose === 'pda') r.push('hsPda'); }
  if (id === 'fluc') { r.push('indication', 'creatinine', 'arrhythmia', 'qtDrugs', 'hypersensitivity'); if (p.indication === 'treatment') r.push('doseNumber'); if (p.indication === 'prophylaxis') r.push('birthKg', 'highFungalRateUnit', 'postCandidaSepsisTreated'); }
  return r;
}
function s3Check(id, p) {
  const errors = [], missing = [];
  if (!S3[id]) return { errors: ['неизвестный препарат'], missing };
  if (!p || typeof p !== 'object') return { errors: ['нет данных пациента'], missing: s3Required(id, {}) };
  const has = (k) => p[k] !== undefined && p[k] !== null;
  for (const k of s3Required(id, p)) if (!has(k)) missing.push(k);
  for (const k of Object.keys(S3_FIELDS)) if (has(k) && S3_FIELDS[k][0] && !S3_FIELDS[k][0](p[k])) errors.push(S3_FIELDS[k][1]);
  for (const k of S3_BOOLS) if (has(k) && !s3Bool(p[k])) errors.push(`${k}: только да/нет`);
  if (has('indication') && S3_IND[id] && !S3_IND[id].includes(p.indication)) errors.push('показание: ' + S3_IND[id].join(', '));
  return { errors, missing };
}
const s3Pma = (p) => p.gaW + p.gaD / 7 + p.pnaD / 7; // десятичная ПМВ в неделях (для ANMF)

// ── вспомогательное
const S3_SEL = { ok: 'candidate', ambiguous: 'needs-choice', provisional: 'provisional', blocked: 'blocked', conflict: 'blocked', contraindicated: 'blocked' };
function s3Fin(out) {
  out.clinicalReady = false; out.selection = S3_SEL[out.status] || 'none';
  out.options = out.options || []; out.warnings = out.warnings || []; out.reference = out.reference || [];
  for (const o of out.options) o.clinicalReady = false;
  return out;
}
const s3Scheme = (meta, status, extra) => s3Fin({ src: meta ? meta.src : null, url: meta ? meta.url : null, version: meta ? meta.version : null, reviewDue: meta ? meta.reviewDue : null, status, ...extra });
const s3Expired = (meta) => { // срок пересмотра в формате дд/мм/гггг или дд.мм.гггг
  const m = meta && meta.reviewDue && /^(\d\d)[./](\d\d)[./](\d{4})$/.exec(meta.reviewDue); if (!m) return false;
  return Date.parse(`${m[3]}-${m[2]}-${m[1]}`) < Date.parse(S3_CHECKED_ON);
};
const s3Opt = (label, mgPerKg, p, stock, extra = {}) => {
  const mg = mgPerKg * p.kg, o = { label, mgPerKg, doseMg: { lo: mg, hi: mg }, ...extra };
  if (stock && stock.ok) o.volumeMl = mg / stock.mgMl;
  return o;
};
const s3Ru = (x, d = 3) => String(+x.toFixed(d)).replace('.', ',');

// ── сурфактанты
function evalSurf(id, key, p) {
  const d = S3[id], meta = d[key], st = d.stock, w = [], ref = [];
  if (s3Expired(meta)) w.push(`Срок пересмотра этой версии ANMF (${meta.reviewDue}) прошёл; актуальная версия не проверена (S0${id === 'curo' ? 1 : 2}).`);
  w.push('Вводит только врач; не смешивать с другими препаратами; флакон одноразовый, не встряхивать; перед введением медленно довести до комнатной температуры.');
  const dn = p.doseNumber, h = p.hoursSincePrev;
  const need = (a, b) => ({ doseNumber: dn, hoursSincePrev: h, kg: p.kg, a, b });
  void need;
  if (key === 'kz') {
    ref.push('РК, раздел «Терапия сурфактантом»: вводить рано; в родильном зале — если мать не получала антенатальные стероиды, либо нужна интубация, либо ГВ <26 нед при FiO2 >0,30, либо ГВ >26 нед при FiO2 >0,40. Вторая, иногда третья доза — если сохраняются признаки РДС.');
    if (p.indication === 'mas') return s3Scheme(meta, 'not-applicable', { reason: 'Протокол РК по РДС не содержит схемы для синдрома мекониальной аспирации.', warnings: w, reference: ref });
    if (p.indication === 'prophylaxis') return s3Scheme(meta, 'blocked', { reason: 'Протокол РК упоминает «высокий риск РДС», но дозу для профилактики отдельно не приводит (S10): расчёт не выполняется.', warnings: w, reference: ref });
    if (dn > 3) return s3Scheme(meta, 'blocked', { reason: 'Протокол РК: «вторая, а иногда и третья доза»; четвёртая доза не описана.', warnings: w, reference: ref });
    if (id === 'curo') {
      const o = s3Opt('200 мг/кг (разовая доза по таблице РК)', 200, p, st, { intervalH: null, route: 'интратрахеально' });
      if (dn === 1) return s3Scheme(meta, 'ok', { options: [o], warnings: w, reference: ref });
      return s3Scheme(meta, 'blocked', { reason: 'Повторная доза порактанта и интервал в протоколе РК не указаны («кратность по клинике»): расчёт объёма не выдаётся, пока источник или врач не подтвердят дозу и интервал (S07, S32).', warnings: w, reference: ref });
    }
    const o = s3Opt('4 мл/кг (по таблице РК; при 25 мг/мл = 100 мг/кг)', 100, p, st, { mlPerKgSource: 4, intervalH: null, route: 'интратрахеально' });
    if (dn === 1) return s3Scheme(meta, 'ok', { options: [o], warnings: w, reference: ref });
    return s3Scheme(meta, 'blocked', { reason: 'Повторная доза берактанта и интервал в протоколе РК не указаны: расчёт объёма не выдаётся, пока источник или врач не подтвердят дозу и интервал (S07, S32).', warnings: w, reference: ref });
  }
  // ANMF
  ref.push('ANMF: интратрахеально через ЭТТ (катетер 5 Fr на 1 см короче трубки, 1–2 аликвоты, нейтральное положение, затем ~2 мл воздуха) ' + (id === 'curo' ? 'или тонкий катетер 4 Fr при нКПАП (30–120 с мини-болюсами).' : '.'));
  if (id === 'curo') {
    if (p.indication === 'prophylaxis') return s3Scheme(meta, 'blocked', { reason: 'ANMF называет профилактику РДС в показаниях, но отдельной дозы не даёт (S10): расчёт не выполняется.', warnings: w, reference: ref });
    if (p.indication === 'rds') {
      if (dn > 3) return s3Scheme(meta, 'blocked', { reason: 'ANMF: максимум 3 дозы (включает ли нагрузочную — не указано, S06); четвёртая доза не рассчитывается.', warnings: w, reference: ref });
      if (dn > 1 && h < 6) return s3Scheme(meta, 'blocked', { reason: `ANMF: повторная доза каждые 6–12 ч; прошло ${s3Ru(h, 1)} ч — раньше 6 ч не рассчитывается.`, warnings: w, reference: ref });
      if (dn > 1 && h > 12) w.push(`Прошло ${s3Ru(h, 1)} ч: ANMF описывает повтор каждые 6–12 ч, более позднее введение источником не описано — решение врача.`);
      const o = dn === 1 ? s3Opt('200 мг/кг (нагрузочная)', 200, p, st, { route: 'интратрахеально' }) : s3Opt('100 мг/кг (повторная)', 100, p, st, { intervalH: [6, 12], route: 'интратрахеально' });
      return s3Scheme(meta, s3Expired(meta) ? 'provisional' : 'ok', { reason: s3Expired(meta) ? 'Срок пересмотра версии ANMF прошёл (S01): схема предварительная.' : undefined, options: [o], warnings: w, reference: ref });
    }
    // МАС
    if (dn > 4) return s3Scheme(meta, 'blocked', { reason: 'ANMF (МАС): схема из 4 доз.', warnings: w, reference: ref });
    if (dn > 1 && h < 6) return s3Scheme(meta, 'blocked', { reason: `ANMF (МАС): интервал 6 ч; прошло ${s3Ru(h, 1)} ч.`, warnings: w, reference: ref });
    const per = [200, 200, 100, 100][dn - 1];
    return s3Scheme(meta, 'provisional', { reason: 'Срок пересмотра версии ANMF прошёл (S01).', options: [s3Opt(`${per} мг/кг (МАС, доза №${dn})`, per, p, st, { intervalH: dn > 1 ? [6, 6] : null, route: 'интратрахеально' })], warnings: w, reference: ref });
  }
  // берактант ANMF
  if (p.indication === 'prophylaxis') return s3Scheme(meta, 'blocked', { reason: 'ANMF называет профилактику РДС в показаниях, но отдельной дозы не даёт (S10): расчёт не выполняется.', warnings: w, reference: ref });
  if (dn > 4) return s3Scheme(meta, 'blocked', { reason: 'ANMF: максимум 4 дозы.', warnings: w, reference: ref });
  if (dn > 1 && h < 6) return s3Scheme(meta, 'blocked', { reason: `ANMF: повтор каждые 6 ч; прошло ${s3Ru(h, 1)} ч.`, warnings: w, reference: ref });
  if (p.indication === 'rds' && p.pnaD >= 2) return s3Scheme(meta, 'blocked', { reason: 'ANMF (РДС): схема ограничена первыми 48 ч жизни; возраст ≥2 сут — готовый расчёт по этой схеме не выдаётся, решение врача (S08, S33).', warnings: w, reference: ref });
  const mg = p.indication === 'mas' ? 150 : 100;
  return s3Scheme(meta, 'provisional', { reason: 'Срок пересмотра версии ANMF прошёл (S02).', options: [s3Opt(`${mg} мг/кг (${p.indication === 'mas' ? 'МАС' : 'РДС'}, доза №${dn})`, mg, p, st, { intervalH: dn > 1 ? [6, 6] : null, route: 'интратрахеально' })], warnings: w, reference: ref });
}

// ── дексаметазон
const S3_DEXA = {
  dart: { label: 'DART (низкая доза)', total: 0.89, steps: [[75, 3], [50, 3], [25, 2], [10, 2]], everyH: 12, group: 'низкая <2 мг/кг' },
  moderate: { label: 'Умеренная доза (18-дневная)', total: 3.6, steps: [[250, 3], [150, 3], [100, 3], [50, 3], [25, 6]], everyH: 12, group: 'умеренная 2–4 мг/кг' },
  high: { label: 'Высокая доза (42-дневная)', total: 7.98, steps: [[250, 3], [150, 3], [135, 3], [120, 3], [110, 3], [100, 3], [90, 3], [80, 3], [70, 3], [65, 3], [60, 3], [50, 3]], everyH: 12, tail: { mcgKg: 100, doses: 3, note: 'ежедневно через день, 3 дозы' }, group: 'высокая >4 мг/кг' },
  preext: { label: 'Перед экстубацией', total: 0.75, steps: [[250, 1]], everyH: 8, doses: 3, note: 'не более 3 доз, начать за 4 ч до экстубации', group: '—' },
};
function s3DexaSchedule(regimen, kg) {
  const r = S3_DEXA[regimen];
  if (!r) throw new Error('неизвестная схема дексаметазона');
  if (!s3Pos(kg)) throw new Error('масса: положительное число, кг');
  const rows = []; let cum = 0, day = 1;
  if (regimen === 'preext') {
    for (let i = 1; i <= 3; i++) { rows.push({ step: i, label: `доза ${i} (каждые 8 ч, максимум 3 дозы)`, mcgKg: 250, mcgDose: 250 * kg, dosesPerDay: 3, perDayMcgKg: 750 }); cum += 250; }
    return { regimen, label: r.label, rows, totalMgKg: cum / 1000, maxDailyMcgKg: 750, clinicalReady: false };
  }
  r.steps.forEach(([mcg, days], i) => {
    const perDay = mcg * 2;
    rows.push({ step: i + 1, days, dayFrom: day, dayTo: day + days - 1, mcgKg: mcg, mcgDose: mcg * kg, dosesPerDay: 2, perDayMcgKg: perDay, perDayMcg: perDay * kg });
    cum += perDay * days; day += days;
  });
  if (r.tail) { rows.push({ step: rows.length + 1, days: r.tail.doses, dayFrom: day, dayTo: null, mcgKg: r.tail.mcgKg, mcgDose: r.tail.mcgKg * kg, dosesPerDay: 1, perDayMcgKg: r.tail.mcgKg, note: r.tail.note }); cum += r.tail.mcgKg * r.tail.doses; }
  return { regimen, label: r.label, rows, totalMgKg: cum / 1000, declaredTotalMgKg: r.total, maxDailyMcgKg: 750, clinicalReady: false };
}
function evalDexa(key, p) {
  const d = S3.dexa;
  if (key === 'kz') return s3Scheme(null, 'nodata', { reason: 'В сохранённых текстах протоколов РК схем дексаметазона для профилактики или лечения БЛД нет (S14).', src: 'протоколы РК: данных нет' });
  const meta = d.anmf, w = ['Контроль глюкозы крови и АД не реже 1 раза в сутки, электролиты; возможны гипертензия, гипергликемия, ЖКТ-кровотечение, гипертриглицеридемия; кортикостероиды повышают восприимчивость к инфекциям или маскируют их.',
    'Избегать раннего начала (<8 сут), высоких доз и длительных курсов; поздние кортикостероиды (≥7 сут) — для детей, которых нельзя отлучить от ИВЛ, при риске ХЗЛ ≥50 %.'];
  const ref = ['Максимум 750 мкг/кг/сут. Суточную дозу можно давать однократно вместо двух приёмов.', 'Приготовление в/в в ANMF: 0,6 мл (2000 мкг) + 9,4 мл NaCl 0,9 % = 200 мкг/мл — см. S12: объём по ампуле отделения не рассчитывается.'];
  if (p.untreatedInfection) return s3Scheme(meta, 'contraindicated', { reason: 'ANMF: противопоказание — нелеченая системная инфекция.', warnings: w, reference: ref });
  let status = 'ok'; const why = [];
  if (p.nsaid) { status = 'provisional'; why.push('ANMF: избегать совместного применения с НПВП при лечении ОАП — решение врача.'); }
  if (p.pnaD <= 6) { status = 'provisional'; why.push('Возраст <7 сут: ANMF рекомендует избегать раннего начала.'); }
  else if (p.pnaD === 7) { status = 'provisional'; why.push('Возраст 7 сут: в одном разделе ANMF «<8 сут», в другом «до 7 сут» — выбор источником не сделан (S13).'); }
  const opts = Object.keys(S3_DEXA).map((k) => ({ regimen: k, label: S3_DEXA[k].label, firstMcgKg: S3_DEXA[k].steps[0][0], firstDoseMcg: S3_DEXA[k].steps[0][0] * p.kg, everyH: S3_DEXA[k].everyH, totalMgKg: S3_DEXA[k].total, group: S3_DEXA[k].group, route: 'в/в или внутрь' }));
  if (!p.regimen) return s3Scheme(meta, 'ambiguous', { reason: 'Схему (DART, умеренная, высокая, перед экстубацией) выбирает врач: источник не задаёт выбор по возрасту или тяжести.' + (why.length ? ' ' + why.join(' ') : ''), options: opts, warnings: w, reference: ref });
  const sel = opts.filter((o) => o.regimen === p.regimen);
  return s3Scheme(meta, status, { reason: why.join(' ') || undefined, options: sel, schedule: s3DexaSchedule(p.regimen, p.kg), warnings: w, reference: ref });
}

// ── ибупрофен (ГЗОАП)
function evalIbu(key, p) {
  const d = S3.ibu, meta = d[key], w = [], ref = [];
  if (!p.hsPda) return s3Scheme(meta, 'not-applicable', { reason: 'ГЗОАП врачом не подтверждён: лечение ибупрофеном по этому сценарию не рассчитывается.' });
  if (key === 'kz') {
    ref.push('РК, КП «РДС», основной перечень: ибупрофен (инъекционный, «после регистрации в РК») — стартовая 20 мг/кг/сут, поддерживающая 10 мг/кг/сут; перечень дополнительных: стартовая 10 мг/кг/сут, поддерживающая 5 мг/кг/сут. Число доз и интервал не указаны.');
    ref.push('РК, КП «ОАП» 2018: ГЗОАП у недоношенных — более 1,5 мм/кг; лечить при наличии сердечной недостаточности; индометацин или ибупрофен при отсутствии противопоказаний; профилактическое применение не рекомендуется; у доношенных не использовать.');
    ref.push('Индометацин (РК): в РДС-протоколе 0,2 мг/кг, затем 0,1 мг/кг в/в за 20 мин; в КП «ОАП» — 0,2 мг/кг 3 раза в день; противопоказания: геморрагический синдром, сепсис, почечная недостаточность. В перечне отделения индометацина нет — не рассчитывается (S21).');
    return s3Scheme(meta, 'conflict', { reason: 'Протокол РК содержит две разные схемы ибупрофена (20/10 и 10/5 мг/кг/сут), число доз и интервал не указаны: выбор не делается, мл не считаются (S16).', warnings: ['Форма и регистрация: «после регистрации в РК».'], reference: ref });
  }
  if (p.gaW >= 34) return s3Scheme(meta, 'not-applicable', { reason: 'ANMF: показание — ОАП у недоношенных <34 нед ГВ.' });
  const hit = [];
  if (p.urineMlKgH < 1) hit.push(`диурез ${s3Ru(p.urineMlKgH, 2)} мл/кг/ч <1 за предыдущие 8 ч`);
  if (p.creatinine >= 140) hit.push(`креатинин ${s3Ru(p.creatinine, 0)} мкмоль/л ≥140`);
  if (p.urea > 14) hit.push(`мочевина ${s3Ru(p.urea, 1)} ммоль/л >14`);
  const names = { thrombocytopenia: 'тромбоцитопения', bleeding: 'коагулопатия или активное кровотечение', nec: 'НЭК или перфорация кишечника', severeInfection: 'тяжёлая инфекция', ductDependentChd: 'протокозависимый ВПС', pulmHtn: 'лёгочная гипертензия', severeJaundice: 'выраженная желтуха' };
  for (const k of Object.keys(names)) if (p[k]) hit.push(names[k]);
  ref.push('Курс из 3 доз раз в 24 ч; максимальная доза 20 мг/кг; повторный курс — при сохраняющемся ГЗОАП (данных по третьему курсу мало). Контроль диуреза, креатинина, электролитов, признаков кровотечения. Взаимодействия: диуретики, антикоагулянты, другие НПВП, кортикостероиды, аминогликозиды (снижают клиренс амикацина и ванкомицина), флуконазол.');
  if (hit.length) return s3Scheme(meta, 'contraindicated', { reason: 'Противопоказания ANMF: ' + hit.join('; ') + '.', warnings: w, reference: ref });
  if (s3Expired(meta)) w.push(`Срок пересмотра версии ANMF (${meta.reviewDue}) прошёл; актуальная версия не проверена (S04).`);
  w.push('Пороги тромбоцитов и билирубина источник не называет: ответы «нет» — суждение врача (S19).');
  const route = 'в/в или внутрь', cn = p.courseNumber, cd = p.courseDay, ageH = p.ageHoursAtStart, prev = cd > 1 ? p.prevDosesMgKg : [];
  { // G12: завершённые сутки pnaD задают полуоткрытый диапазон возраста [pnaD×24; (pnaD+1)×24) часов; условный график 24 ч не подставляется
    const lo = p.pnaD * 24, hi = (p.pnaD + 1) * 24, bad = (m) => s3Scheme(meta, 'blocked', { reason: 'Невозможная хронология курса: ' + m + ' Проверьте ввод; расчёт не выдаётся, время между введениями не достраивается условным графиком 24 ч (G12).', requiresDoctorDecision: true, warnings: w, reference: ref });
    if (cd === 1 && !(ageH >= lo && ageH < hi)) return bad(`возраст при начале курса ${s3Ru(ageH, 1)} ч не лежит в диапазоне ${lo} ч (включая) – ${hi} ч (не включая) для ${p.pnaD} завершённых суток жизни.`);
    if (cd > 1) {
      if (p.hoursSinceCourseStart < p.hoursSincePrev) return bad(`с первого введения прошло ${s3Ru(p.hoursSinceCourseStart, 1)} ч, что меньше, чем с предыдущего (${s3Ru(p.hoursSincePrev, 1)} ч).`);
      const minStart = (cd - 2) * 20 + p.hoursSincePrev; // v1.3.1: предыдущие cd-2 интервалов между введениями курса — не короче 20 ч (допущение S40), иначе хронология невозможна
      if (p.hoursSinceCourseStart < minStart - 1e-9) return bad(`день курса ${cd}: с первого введения прошло ${s3Ru(p.hoursSinceCourseStart, 1)} ч, а с предыдущего ${s3Ru(p.hoursSincePrev, 1)} ч — интервалы между более ранними введениями получаются короче 20 ч (нужно не менее ${s3Ru(minStart, 1)} ч с первого введения).`);
      const nowH = ageH + p.hoursSinceCourseStart;
      if (!(nowH >= lo && nowH < hi)) return bad(`возраст на момент введения (${s3Ru(ageH, 1)} + ${s3Ru(p.hoursSinceCourseStart, 1)} = ${s3Ru(nowH, 1)} ч) не лежит в диапазоне ${lo} ч (включая) – ${hi} ч (не включая) для ${p.pnaD} завершённых суток жизни.`);
    }
  }
  // G21 (аудит AUD-07): курс — 3 введения с интервалом не короче 20 ч (допущение S40), следующий курс — не раньше 20 ч после последнего введения;
  // значит курс №N не может начаться раньше (N−1)×60 ч жизни
  if (cn > 1 && ageH < (cn - 1) * 60 - 1e-9) return s3Scheme(meta, 'blocked', { reason: `Невозможная хронология: курс №${cn} начат в ${s3Ru(ageH, 1)} ч жизни, а ${cn - 1 === 1 ? 'предыдущий курс' : 'предыдущие курсы'} из 3 введений (интервалы не короче 20 ч, S40) и перерыв до нового курса занимают не менее ${(cn - 1) * 60} ч. Проверьте номер курса и возраст при его начале; расчёт не выдаётся (G21).`, requiresDoctorDecision: true, warnings: w, reference: ref });
  if (cn > 1 && !p.pdaReassessed) return s3Scheme(meta, 'blocked', { reason: `Курс №${cn}: ANMF — повторный курс при сохраняющемся ГЗОАП; повторная оценка ГЗОАП врачом (эхо) не подтверждена, расчёт не выдаётся (S34).`, warnings: w, reference: ref });
  if (cn === 3) w.push('Третий курс: данных мало (ANMF).');
  if (cd > 1 && prev.length !== cd - 1) return s3Scheme(meta, 'blocked', { reason: `День курса ${cd}: нужно ${cd - 1} предыдущих введений, указано ${prev.length}.`, warnings: w, reference: ref });
  if (cd > 1 && p.hoursSincePrev < 20) return s3Scheme(meta, 'blocked', { reason: `ANMF: курс раз в 24 ч; с предыдущего введения прошло ${s3Ru(p.hoursSincePrev, 1)} ч (<20 ч — допущение разработчика, S40).`, warnings: w, reference: ref });
  if (cd > 1 && p.hoursSincePrev > 28) w.push(`С предыдущего введения прошло ${s3Ru(p.hoursSincePrev, 1)} ч: ANMF — раз в 24 ч; более позднее введение источником не описано, решение врача (S40).`);
  const V = ageH < 72 ? [{ label: '<72 ч при начале курса: 10 → 5 → 5 мг/кг', d: [10, 5, 5] }] : [{ label: '≥72 ч при начале курса, высокая доза: 20 → 10 → 10 мг/кг', d: [20, 10, 10] }, { label: '≥72 ч при начале курса, низкая доза: 10 → 5 → 5 мг/кг', d: [10, 5, 5] }];
  const nearK = (a2, b2) => Math.abs(a2 - b2) <= 0.01 * b2 + 1e-9;
  const fit = V.filter((v) => prev.every((x, i) => nearK(x, v.d[i])));
  if (!fit.length) return s3Scheme(meta, 'blocked', { reason: 'Предыдущие введения курса не совпадают ни с одной схемой ANMF: расчёт следующей дозы не выдаётся, решение врача.', warnings: w, reference: ref });
  const given = prev.reduce((a2, x) => a2 + x, 0);
  const options = fit.map((v) => ({ label: `${v.label} — день ${cd}: ${v.d[cd - 1]} мг/кг`, mgPerKg: v.d[cd - 1], doseMg: { lo: v.d[cd - 1] * p.kg, hi: v.d[cd - 1] * p.kg }, intervalH: 24, route, courseDay: cd, courseTotalMgKg: v.d[0] + v.d[1] + v.d[2], courseGivenMgKg: given }));
  w.push(`Схема выбрана по возрасту при начале курса (${s3Ru(ageH, 0)} ч); при переходе через 72 ч в ходе курса схема не меняется.`);
  const reason = 'Срок пересмотра версии ANMF прошёл (S04); возраст считается на начало курса, сутки жизни — завершённые (S20).';
  if (fit.length > 1) return s3Scheme(meta, 'ambiguous', { reason: 'После 72 ч ANMF даёт две схемы (высокая и низкая доза); выбор между ними источником не определён — решает врач.', options, warnings: w, reference: ref });
  return s3Scheme(meta, 'provisional', { reason, options, warnings: w, reference: ref });
}

// ── парацетамол
function evalPara(key, p) {
  const d = S3.para, meta = d.anmf, w = [], ref = [];
  if (key === 'kz') return s3Scheme(null, 'nodata', { reason: 'В сохранённых текстах протоколов РК парацетамола для новорождённых нет.', src: 'протоколы РК: данных нет' });
  if (p.purpose === 'pda' && !p.hsPda) return s3Scheme(meta, 'not-applicable', { reason: 'ГЗОАП врачом не подтверждён: парацетамол по сценарию ГЗОАП не рассчитывается.', reference: ref });
  if (p.liverDisease) return s3Scheme(meta, 'contraindicated', { reason: 'ANMF: противопоказание — активное заболевание печени.', reference: ref });
  if (p.liverInjurySigns || (s3Num(p.alt) && p.alt > 50)) return s3Scheme(meta, 'blocked', { reason: 'Признаки повреждения печени' + (s3Num(p.alt) && p.alt > 50 ? ` (АЛТ ${s3Ru(p.alt, 0)} Ед/л >50)` : '') + ': обычный расчёт не выдаётся без отдельного решения врача; ANMF отсылает к формуляру ацетилцистеина и токсикологии (S39).', requiresDoctorDecision: true, warnings: ['Не продолжать расчёт без решения врача.'], reference: ref });
  if (p.courseState === 'start' && p.given24hMgKg > 0) return s3Scheme(meta, 'blocked', { reason: `Противоречие: курс отмечен как начало, но за последние 24 ч уже введено ${s3Ru(p.given24hMgKg, 1)} мг/кг. Нулевое поступление за 24 ч само по себе не доказывает новый курс, а ненулевое исключает начало; расчёт не выдаётся (G13).`, requiresDoctorDecision: true, reference: ref });
  if (p.courseState === 'continuation' && p.hoursSincePrev < 6) return s3Scheme(meta, 'blocked', { reason: `Продолжение курса: с предыдущей дозы прошло ${s3Ru(p.hoursSincePrev, 1)} ч <6 ч (интервал источника); допуск не вводится (G13).`, requiresDoctorDecision: true, reference: ref });
  if (p.courseState === 'continuation' && p.given24hMgKg === 0 && p.hoursSincePrev < 24) return s3Scheme(meta, 'blocked', { reason: `Противоречие: продолжение курса с предыдущей дозой ${s3Ru(p.hoursSincePrev, 1)} ч назад, но за последние 24 ч введено 0 мг/кг (G13).`, requiresDoctorDecision: true, reference: ref });
  w.push('Парацетамол в/в у новорождённых — препарат высокого риска: ошибка дозы в 10 раз давала гепатотоксичность; контроль печени и почек, пересмотр назначения каждые 24 ч. Антидот при передозировке — ацетилцистеин.');
  const risk = [['renalImpairment', 'нарушение функции почек'], ['hypothermia', 'гипотермия'], ['sepsis', 'сепсис'], ['dehydration', 'дегидратация']].filter(([k]) => p[k]).map((x) => x[1]);
  if (risk.length) w.push('Факторы риска накопления парацетамола и гепатотоксичности: ' + risk.join(', ') + '. Порог и поправку источник не задаёт (S39): доза требует решения врача.');
  ref.push('Максимум 60 мг/кг/сут. Пути: в/в, внутрь, ректально (предпочтительны в/в и внутрь; свечу делить нельзя).');
  let load, maint, every = 6, label, status = 'ok', reason;
  if (p.purpose === 'analgesia') {
    if (p.kg < 2) { load = 15; maint = 7.5; label = 'обезболивание, масса <2,0 кг'; } else if (p.kg <= 3) { load = 15; maint = 10; label = 'обезболивание, масса 2,0–3,0 кг'; } else { load = 20; maint = 10; label = 'обезболивание, масса >3,0 кг'; }
    w.push('Масса для расчёта по источнику — текущая или лучшая.');
  } else {
    const pma = s3Pma(p);
    if (pma >= 28 && p.kg >= 1) { load = 15; maint = 15; label = 'ГЗОАП, ПМВ ≥28 нед и масса ≥1000 г'; } else { load = 15; maint = 7.5; label = 'ГЗОАП, ПМВ <28 нед и/или масса <1000 г'; }
    ref.push('ГЗОАП: курс 3–7 дней, функция печени каждые 48 ч. Данные по безопасности у крайне недоношенных ограничены, наблюдение за нервно-психическим развитием 18–24 мес.');
    status = 'provisional'; reason = 'ПМВ (CGA/PMA) и текущая масса — оси строки ANMF Paracetamol v4.0 (S24); данные безопасности при ГЗОАП ограничены.';
  }
  if (risk.length) { status = 'provisional'; reason = (reason ? reason + ' ' : '') + 'Факторы риска: ' + risk.join(', ') + ' — нужно решение врача.'; }
  const g24 = p.given24hMgKg, withLoad = p.courseState === 'start' && g24 === 0; // G13: нагрузочная предлагается только при подтверждённом начале курса; автоматически не выбирается (см. s3Prep)
  const cont = p.courseState === 'continuation';
  const first24 = withLoad ? load + maint * 3 : undefined; // нагрузочная + три поддерживающих за первые 24 ч при шаге 6 ч (только при начале курса)
  if (maint * 4 > 60 + 1e-9 || (withLoad && first24 > 60 + 1e-9)) return s3Scheme(meta, 'blocked', { reason: 'Суточная сумма превысила бы 60 мг/кг/сут.', warnings: w, reference: ref });
  if (g24 + (withLoad ? load : maint) > 60 + 1e-9) return s3Scheme(meta, 'blocked', { reason: `За последние 24 ч уже введено ${s3Ru(g24, 1)} мг/кг: следующая доза превысила бы 60 мг/кг/сут.`, warnings: w, reference: ref });
  const o = { label: cont ? `${label}: поддерживающая ${s3Ru(maint, 1)} мг/кг каждые 6 ч (продолжение курса)` : `${label}: нагрузочная ${s3Ru(load, 1)}, затем ${s3Ru(maint, 1)} мг/кг каждые 6 ч`, loadMgPerKg: cont ? undefined : load, mgPerKg: maint, intervalH: every, loadingMg: withLoad ? load * p.kg : undefined, given24hMgKg: g24, doseMg: { lo: maint * p.kg, hi: maint * p.kg }, perDayMgKg: maint * 4, first24hMgKg: first24, route: 'внутрь (в/в в перечне отделения не подтверждён)' };
  if (d.stock && d.stock.ok) { o.volumeMl = (maint * p.kg) / d.stock.mgMl; if (withLoad) o.loadingVolumeMl = (load * p.kg) / d.stock.mgMl; }
  return s3Scheme(meta, status, { reason, options: [o], requiresDoctorDecision: risk.length ? true : undefined, warnings: w, reference: ref });
}

// ── флуконазол
function evalFluc(key, p) {
  const d = S3.fluc, meta = d[key], w = [], ref = [];
  const safety = 'Ограничение безопасности действует независимо от выбора РК или ANMF (ANMF Fluconazole).';
  if (p.hypersensitivity) return s3Scheme(meta, 'contraindicated', { reason: 'Гиперчувствительность к флуконазолу, другим азольным противогрибковым или вспомогательным веществам — противопоказание; решение врача, расчёт не выдаётся (G14). ' + safety, warnings: w, reference: ref });
  if (p.arrhythmia) return s3Scheme(meta, 'contraindicated', { reason: 'Противопоказан при нарушениях сердечного ритма (риск удлинения QT). ' + safety, warnings: w, reference: ref });
  if (p.qtDrugs) return s3Scheme(meta, 'blocked', { reason: 'Нельзя сочетать с препаратами, удлиняющими QT; решение о замене или отмене — за врачом. ' + safety, warnings: w, reference: ref });
  if (key === 'kz') {
    ref.push('РК, КП «Бактериальный сепсис» 2023: для профилактики грибковой инфекции при лечении поздних инфекций — нистатин внутрь; если внутрь нельзя — флуконазол в/в (доза в тексте не указана).');
    if (p.indication === 'treatment') return s3Scheme(meta, 'nodata', { reason: 'В сохранённых текстах протоколов РК дозы флуконазола для лечения нет: в КП «Врождённая пневмония» 2014 есть только «флуканозол» (опечатка) 5–10 мг/кг в/в без показания, кратности и длительности (S26).', reference: ref });
    if (!p.highFungalRateUnit) return s3Scheme(meta, 'not-applicable', { reason: 'РК: профилактика только в отделениях с высокой частотой инвазивных грибковых инфекций; для этого отделения врач ответил «нет».', reference: ref });
    const lowGa = p.gaW < 27 || (p.gaW === 27 && p.gaD === 0), edge = p.gaW === 27 && p.gaD > 0;
    const lowW = p.birthKg < 1.0;
    if (!lowGa && !lowW && !edge) return s3Scheme(meta, 'not-applicable', { reason: 'РК: профилактика при массе при рождении <1000 г или ГВ ≤27 нед; у этого ребёнка критерий не выполнен.', reference: ref });
    if (!lowW && edge) return s3Scheme(meta, 'ambiguous', { reason: `ГВ ${p.gaW}+${p.gaD}: «≤27 нед» в протоколе — включает ли 27 нед и 6 дней, не указано (S27).`, options: [s3Opt('3 мг/кг 2 раза в неделю', 3, p, d.stock, { route: 'в/в' })], reference: ref });
    return s3Scheme(meta, 'provisional', { reason: 'Профилактика по РК: с 1-го дня жизни 3 мг/кг 2 раза в неделю в течение 6 недель; интервал между дозами не указан (S27).', options: [s3Opt('3 мг/кг 2 раза в неделю', 3, p, d.stock, { intervalH: null, route: 'в/в' })], reference: ref });
  }
  if (s3Expired(meta)) w.push(`Срок пересмотра версии ANMF (${meta.reviewDue}) прошёл; актуальная версия не проверена (S05).`);
  w.push('Контроль: креатинин до начала, функция печени и почек и ОАК в ходе лечения. Осторожно при болезни печени и гипербилирубинемии. QT: не сочетать с препаратами, удлиняющими QT, и с субстратами CYP3A4 (цизаприд, эритромицин). Повышает концентрации барбитуратов, кофеина, бензодиазепинов, фенитоина, зидовудина (S30).');
  ref.push('Инфузия 30 мин, концентрация 2 мг/мл без разведения; растворители совместимы: глюкоза 5 % и 10 %, NaCl 0,9 %. Внутрь — доза эквивалентна в/в. Длительность курса в ANMF не указана (S28).');
  const renal = p.creatinine > 115;
  const st = s3Expired(meta) ? 'provisional' : 'ok', why = s3Expired(meta) ? 'Срок пересмотра версии ANMF прошёл (S05).' : undefined;
  if (p.indication === 'prophylaxis' && !p.postCandidaSepsisTreated) return s3Scheme(meta, 'not-applicable', { reason: 'ANMF: профилактика описана для детей высокого риска после курса лечения кандидозного сепсиса; это показание врачом не подтверждено (S29, S37).', warnings: w, reference: ref });
  if (p.indication === 'prophylaxis') return s3Scheme(meta, 'provisional', { reason: 'ANMF: 6 мг/кг 2 раза в неделю после курса лечения кандидозного сепсиса (S29). ' + (renal ? 'Креатинин >115 мкмоль/л: для профилактики коррекция в источнике не описана.' : ''), options: [s3Opt('6 мг/кг 2 раза в неделю', 6, p, d.stock, { route: 'в/в или внутрь' })], warnings: w, reference: ref });
  const first = p.doseNumber === 1;
  const mk2 = (h) => s3Opt(`поддерживающая 12 мг/кг каждые ${h} ч`, 12, p, d.stock, { intervalH: h, route: 'в/в или внутрь', infusionRange: [30, 30] });
  if (first) return s3Scheme(meta, st, { reason: why, options: [s3Opt('нагрузочная 25 мг/кг', 25, p, d.stock, { route: 'в/в или внутрь', infusionRange: [30, 30] })], warnings: w, reference: ref });
  if (renal) return s3Scheme(meta, 'ambiguous', { reason: `Креатинин ${s3Ru(p.creatinine, 0)} мкмоль/л >115: ANMF предлагает рассмотреть удлинение интервала до 48 ч; интервал автоматически не меняется — выбор врача; нормы креатинина по возрасту источник не даёт (S28, S37).`, options: [mk2(24), mk2(48)], warnings: w, reference: ref });
  return s3Scheme(meta, st, { reason: why, options: [mk2(24)], warnings: w, reference: ref });
}

// ── план
function s3Plan(id, p) {
  const drug = S3[id]; if (!drug) throw new Error('неизвестный препарат');
  const chk = s3Check(id, p);
  const base = { drug: id, name: drug.name, clinicalReady: false, status: S3_STATUS, errors: chk.errors, missing: chk.missing };
  if (chk.errors.length || chk.missing.length) {
    const reason = chk.errors.length ? 'входные данные неверны: ' + chk.errors.join('; ') : 'не заполнено: ' + chk.missing.join(', ') + ' — расчёта нет';
    const none = () => s3Fin({ src: null, status: 'none', reason });
    return { ...base, inputStatus: chk.errors.length ? 'invalid' : 'incomplete', schemes: { kz: none(), anmf: none() } };
  }
  const ev = { curo: (k) => evalSurf('curo', k, p), surv: (k) => evalSurf('surv', k, p), dexa: (k) => evalDexa(k, p), ibu: (k) => evalIbu(k, p), para: (k) => evalPara(k, p), fluc: (k) => evalFluc(k, p) }[id];
  return { ...base, inputStatus: 'ok', schemes: { kz: ev('kz'), anmf: ev('anmf') } };
}

// ── приготовление и объём
function s3Prep(id, doseMg, o) {
  const drug = S3[id]; if (!drug) throw new Error('неизвестный препарат');
  o = o || {};
  const B = (blocked, extra) => ({ clinicalReady: false, blocked, ...extra });
  if (!o.patient || !o.scheme) return B('нет клинического контекста: нужны пациент (все входные данные) и выбранная схема источника (kz или anmf)');
  if (!['kz', 'anmf'].includes(o.scheme)) return B('неизвестная схема источника: нужна kz или anmf');
  if (!s3Pos(doseMg)) return B('доза должна быть положительным конечным числом, мг');
  const plan = s3Plan(id, o.patient);
  if (plan.inputStatus !== 'ok') return B('входные данные пациента не прошли проверку или не заполнены: ' + plan.errors.concat(plan.missing).join('; '));
  const sc = plan.schemes[o.scheme];
  if (!['ok', 'provisional', 'ambiguous'].includes(sc.status)) return B(`схема источника не выбрана (${sc.status}): ${sc.reason || ''} — объём не рассчитывается`);
  if (!sc.options.length) return B('в схеме нет варианта дозы');
  if (id === 'dexa') return B('объём дексаметазона не рассчитывается: основа дозы в ампуле отделения (фосфат или основание) не подтверждена, а разведение в ANMF (0,6 мл = 2000 мкг) не согласуется с 4 мг/мл (S12). Рассчитана доза в мкг — см. график схемы', { reference: sc.reference });
  const route = o.route || (id === 'curo' || id === 'surv' ? 'ett' : id === 'fluc' ? 'iv' : 'oral');
  // выбор варианта
  const flat = [];
  sc.options.forEach((opt, i) => { if (opt.days) opt.days.forEach((dd, j) => flat.push({ opt, i, label: `${opt.label} — день ${j + 1}`, mg: dd.doseMg })); else flat.push({ opt, i, label: opt.label, mg: opt.doseMg.lo, mgHi: opt.doseMg.hi, loadingMg: opt.loadingMg }); });
  let cands = flat;
  if (o.optionIndex !== undefined) { cands = Number.isInteger(o.optionIndex) && flat[o.optionIndex] ? [flat[o.optionIndex]] : []; if (!cands.length) return B('неверный номер варианта схемы'); }
  const near = (a, b) => Math.abs(a - b) <= 0.01 * b + 1e-9;
  if (o.optionIndex === undefined && cands.length !== 1) { // доза совпала с днями одного и того же варианта схемы — выбор однозначен; иначе решает врач
    const hit = flat.filter((x) => near(doseMg, x.mg) || (x.loadingMg && near(doseMg, x.loadingMg)));
    if (!hit.length) return B(`доза ${s3Ru(doseMg, 2)} мг не совпадает ни с одним вариантом схемы источника (допуск 1 %)`, { options: flat.map((x) => x.label) });
    if (hit.every((x) => x.i === hit[0].i) || hit.every((x) => Math.abs(x.mg - hit[0].mg) < 1e-9)) cands = [hit[0]]; else return B('спорное место источника: нужен явный выбор варианта схемы врачом (optionIndex)', { options: flat.map((x) => x.label) });
  }
  const c = cands[0];
  const okDose = near(doseMg, c.mg) || (c.mgHi && doseMg >= c.mg - 1e-9 && doseMg <= c.mgHi + 1e-9) || (c.loadingMg && near(doseMg, c.loadingMg));
  if (!okDose) return B(`доза ${s3Ru(doseMg, 2)} мг не совпадает с вариантом схемы источника (${s3Ru(c.mg, 2)} мг${c.loadingMg ? ', нагрузочная ' + s3Ru(c.loadingMg, 2) : ''}): допуск 1 %`);
  const loadHit = !!(c.loadingMg && near(doseMg, c.loadingMg) && !near(doseMg, c.mg)), cap = loadHit ? c.opt.loadMgPerKg : c.opt.mgPerKg, perKg = doseMg / o.patient.kg;
  if (cap && perKg > cap + 1e-9) return B(`доза ${s3Ru(perKg, 3)} мг/кг превышает максимум схемы ${s3Ru(cap, 3)} мг/кг: допуск 1 % действует только вниз`);
  if (id === 'para' && loadHit && o.loadingDoseApproved !== true) return B('нагрузочная доза парацетамола не выбирается автоматически: начало курса и решение о нагрузочной дозе подтверждает врач (loadingDoseApproved:true); без этого рассчитывается только поддерживающая доза (G13)');
  if (id === 'ibu' && c.opt.courseTotalMgKg !== undefined && c.opt.courseGivenMgKg + perKg > c.opt.courseTotalMgKg + 1e-9) return B(`суммарная доза курса ${s3Ru(c.opt.courseGivenMgKg + perKg, 2)} мг/кг превысила бы ${s3Ru(c.opt.courseTotalMgKg, 2)} мг/кг`);
  if (id === 'para' && o.patient.given24hMgKg + perKg > 60 + 1e-9) return B(`суточная сумма ${s3Ru(o.patient.given24hMgKg + perKg, 2)} мг/кг превысила бы 60 мг/кг/сут`);
  const warnings = [], fin = (x) => {
    for (const k of ['volumeMl', 'rateMlH']) if (x[k] !== undefined && !(Number.isFinite(x[k]) && x[k] > 0)) return B(`результат не конечен (${k}): расчёт отклонён`);
    if (x.volumeMl < S3_MIN_ML) return B(`объём ${x.volumeMl.toFixed(4)} мл меньше ${String(S3_MIN_ML).replace('.', ',')} мл: точно отмерить нельзя; нужна другая концентрация`);
    if (x.rateMlH !== undefined && x.rateMlH < S3_MIN_RATE_ML_H) return B(`скорость ${x.rateMlH.toFixed(3)} мл/ч ниже шага дозатора`);
    return { clinicalReady: false, provisional: sc.status === 'provisional' || undefined, scheme: o.scheme, option: c.label, doseMg, ...x, warnings: (x.warnings || []).concat(warnings) };
  };
  if (sc.status === 'provisional') warnings.push('Схема предварительная: ' + (sc.reason || 'см. причину в схеме') );
  if (id === 'curo' || id === 'surv') {
    if (route !== 'ett') return B('сурфактант вводится интратрахеально (route: ett)');
    if (!drug.stock || !drug.stock.ok) return B('концентрация суспензии не подтверждена');
    const ml = doseMg / drug.stock.mgMl;
    return fin({ volumeMl: ml, mlPerKg: ml / o.patient.kg, stockMgMl: drug.stock.mgMl, aliquots: '1–2 аликвоты, нейтральное положение', warnings: ['Довести флакон до комнатной температуры, не встряхивать; после введения ~2 мл воздуха (по ANMF).'] });
  }
  if (id === 'ibu') {
    if (route === 'iv') return B('в/в ибупрофен не рассчитывается: рецепт ANMF (0,5 мл Caldolor + 19,5 мл = 2,5 мг/мл, инфузия 30 мин) относится к ибупрофену-аргинину; соответствие препарата отделения не подтверждено (S17)');
    if (route !== 'oral') return B('для ибупрофена рассчитывается только приём внутрь (suspension 20 мг/мл)');
    if (!drug.stock || !drug.stock.ok) return B('концентрация суспензии не подтверждена');
    return fin({ volumeMl: doseMg / drug.stock.mgMl, stockMgMl: drug.stock.mgMl, warnings: ['Через зонд, лучше с молоком; промыть 0,5 мл воды для инъекций. Листок-вкладыш Бефрона: масса <5 кг и возраст <3 мес — вне инструкции (S18).'] });
  }
  if (id === 'para') {
    if (route === 'iv') return B('в/в парацетамол в перечне отделения не подтверждён (ANMF — 10 мг/мл): не рассчитывается (S23)');
    if (route === 'rectal') return B('свеча 80 мг не делится (ANMF): доза для новорождённого точно не отмеряется (S23)');
    if (route !== 'oral') return B('для парацетамола рассчитывается только приём внутрь (суспензия 50 мг/мл)');
    if (!drug.stock || !drug.stock.ok) return B('концентрация суспензии не подтверждена');
    const ml = doseMg / drug.stock.mgMl; if (ml < 0.2) warnings.push('Объём менее 0,2 мл из концентрата 50 мг/мл: точность отмеривания ограничена — уточнить у фармацевта (S31).');
    return fin({ volumeMl: ml, stockMgMl: drug.stock.mgMl });
  }
  // флуконазол
  if (route !== 'iv') return B('для флуконазола рассчитывается только в/в введение (2 мг/мл без разведения)');
  if (!drug.stock || !drug.stock.ok) return B('концентрация раствора не подтверждена');
  if (o.infusionMin !== 30) return B('ANMF: инфузия 30 мин — введите 30');
  const ml = doseMg / drug.stock.mgMl;
  return fin({ volumeMl: ml, rateMlH: ml / 0.5, infusionMin: 30, stockMgMl: drug.stock.mgMl, warnings: ['Раствор 2 мг/мл вводится без разведения.'] });
}

// ── реестр спорных мест и неподтверждённых данных (решает врач или фармацевт)
const S3_ISSUES = [
  { id: 'S01', drug: 'curo', kind: 'срок пересмотра', text: 'ANMF Куросурф: срок пересмотра 10/12/2025 прошёл на дату сверки 2026-12-10; актуальная версия не проверена. Схема помечена предварительной.' },
  { id: 'S02', drug: 'surv', kind: 'срок пересмотра', text: 'ANMF Сурванта: срок пересмотра 10/12/2025 прошёл; актуальная версия не проверена.' },
  { id: 'S03', drug: 'dexa', kind: 'расхождение дат', text: 'ANMF дексаметазон: версия 6.0 от 06/05/2022, errata указаны как 21/11/2024 и 05/12/2024 (в имени файла 20241205). Какая редакция действует — уточнить.' },
  { id: 'S04', drug: 'ibu', kind: 'срок пересмотра', text: 'ANMF ибупрофен: срок пересмотра 23.09.2026 прошёл; дата версии 3.0 (23.09.2021) не совпадает с датой в имени файла (27.11.2025, errata). Актуальная версия не проверена.' },
  { id: 'S05', drug: 'fluc', kind: 'срок пересмотра', text: 'ANMF флуконазол: срок пересмотра 16.09.2026 прошёл; актуальная версия не проверена.' },
  { id: 'S06', drug: 'curo', kind: 'неясная формулировка', text: 'ANMF Куросурф: «максимум 3 дозы» — включает ли нагрузочную дозу, не сказано. Применена буквальная трактовка: не более 3 доз всего; четвёртая блокируется.' },
  { id: 'S07', drug: 'curo/surv', kind: 'пробел протокола РК', text: 'РК: для порактанта таблица даёт 200 мг/кг «кратность по клинике», в тексте — «вторая, иногда третья доза»; доза повтора и интервал не указаны. ANMF: повтор 100 мг/кг каждые 6–12 ч. Для берактанта РК указывает только 4 мл/кг без повтора. Схемы не объединялись; повтор по РК — предварительный.' },
  { id: 'S08', drug: 'surv', kind: 'неясная формулировка', text: 'ANMF Сурванта: «до 4 доз за первые 48 ч» — ограничивает ли это возраст введения, не поясняется. При возрасте ≥2 сут показано предупреждение, расчёт не блокируется.' },
  { id: 'S09', drug: 'surv', kind: 'неподтверждённая форма', text: 'Справочник отделения: флакон 4 мл (100 мг) при 25 мг/мл; ANMF описывает флакон 200 мг/8 мл. Концентрация 25 мг/мл совпадает; фасовку сверить с упаковкой.' },
  { id: 'S10', drug: 'curo/surv', kind: 'пробел источника', text: 'Профилактика РДС и МАС: РК схемы не даёт; ANMF называет профилактику в показаниях, отдельной дозы нет. Расчёт для профилактики блокируется; МАС считается только по ANMF.' },
  { id: 'S11', drug: 'curo/surv', kind: 'препарат вне перечня', text: 'РК: третий вариант «фосфолипиды + сурфактант-ассоциированные белки», 1,2 мл/кг — препарат отделения не определён; не рассчитывается.' },
  { id: 'S12', drug: 'dexa', kind: 'неподтверждённая концентрация', text: 'ANMF: «4,4 мг/мл натрия фосфата = 4 мг/мл фосфата = 3,4 мг/мл основания»; рецепт «0,6 мл (2000 мкг)» соответствует ~3,3 мг/мл, при 4 мг/мл получилось бы 2400 мкг. Основа дозы в ампуле отделения (фосфат или основание) не подтверждена — объём не рассчитывается, ~20 % разницы в дозе.' },
  { id: 'S13', drug: 'dexa', kind: 'расхождение разделов', text: 'ANMF дексаметазон: «избегать начала <8 сут» и «до 7 сут» в разных разделах. На 7-е сутки статус предварительный; решение врача.' },
  { id: 'S14', drug: 'dexa', kind: 'нет данных РК', text: 'В сохранённых текстах протоколов РК схем дексаметазона для БЛД нет. Схемы РК не заполнялись.' },
  { id: 'S15', drug: 'dexa', kind: 'клиническое решение', text: 'Выбор схемы (DART, умеренная, высокая, перед экстубацией), критерий риска ХЗЛ (≥50 %) и срок начала источник не задаёт числом — решает врач. Схема в приложении не выбирается автоматически.' },
  { id: 'S16', drug: 'ibu', kind: 'противоречие протокола РК', text: 'РК, КП «РДС»: ибупрофен 20/10 мг/кг/сут (основной перечень) и 10/5 мг/кг/сут (дополнительный); число доз и интервал не указаны; «после регистрации в РК». Выбор не делается.' },
  { id: 'S17', drug: 'ibu', kind: 'неподтверждённая форма', text: 'Рецепт ANMF в/в рассчитан на Caldolor (ибупрофен-аргинин 100 мг/мл → 2,5 мг/мл, инфузия 30 мин). Соответствие Интрафена отделения (400 мг/4 мл с аргинином) этой форме и порядок разведения не подтверждены — в/в объём не рассчитывается.' },
  { id: 'S18', drug: 'ibu', kind: 'применение вне инструкции', text: 'Бефрон (20 мг/мл): листок-вкладыш — не применять при массе <5 кг или возрасте <3 мес; у недоношенных применение вне инструкции, решение врача. ANMF: пероральная доза та же, что в/в.' },
  { id: 'S19', drug: 'ibu', kind: 'пробел источника', text: 'ANMF называет тромбоцитопению и выраженную желтуху противопоказаниями без числовых порогов; в приложении это ответы врача да/нет. Числа ANMF применены буквально: диурез <1 мл/кг/ч за 8 ч, креатинин ≥140 мкмоль/л, мочевина >14 ммоль/л.' },
  { id: 'S20', drug: 'ibu', kind: 'допущение разработчика', text: 'Граница «<72 ч»/«≥72 ч» сопоставлена с завершёнными сутками жизни (0–2 и ≥3). Подтвердить.' },
  { id: 'S21', drug: 'ibu', kind: 'нет препарата в перечне', text: 'Индометацин: РК-протокол РДС — 0,2 мг/кг, затем 0,1 мг/кг; КП ОАП — 0,2 мг/кг 3 раза в день (противоречие). В перечне отделения индометацина нет; не рассчитывается.' },
  { id: 'S22', drug: 'ibu', kind: 'критерий диагноза', text: 'ГЗОАП: РК — «более 1,5 мм/кг» и лечение при сердечной недостаточности; ANMF — недоношенные <34 нед. Диагноз и критерии подтверждает врач; приложение принимает ответ да/нет.' },
  { id: 'S23', drug: 'para', kind: 'неподтверждённые формы', text: 'ANMF описывает в/в парацетамол 10 мг/мл. В перечне отделения только суспензия 50 мг/мл и свеча 80 мг. В/в и ректально не рассчитываются; РК парацетамола для новорождённых не содержит.' },
  { id: 'S24', drug: 'para', kind: 'допущение разработчика', text: 'ГЗОАП: строка «≥28 нед» принята как постменструальный возраст на сегодня; ось (ГВ или ПМВ) проверить по оригиналу. 15 мг/кг каждые 6 ч = 60 мг/кг/сут — на пределе максимума; данные безопасности у крайне недоношенных ограничены.' },
  { id: 'S25', drug: 'para', kind: 'пробел источника', text: 'ANMF: «суммарная доза» не заполнена; максимум 60 мг/кг/сут. Нагрузочная доза учитывается в первых 24 ч (нагрузочная + 3 поддерживающих). Порог АЛТ >50 — только предупреждение.' },
  { id: 'S26', drug: 'fluc', kind: 'неподтверждённая доза РК', text: 'В КП РК «Врождённая пневмония» (2014, перечень дополнительных ЛС, строка 324) указан «флуканозол» (опечатка в названии) 5–10 мг/кг в/в без показания, кратности, длительности и нагрузочной дозы. Справочник «Препараты» ссылается на это как на «лечение: 5–10 мг/кг в/в»; в КП сепсиса 2023 дозы нет. Для расчёта не используется: для лечения схема РК не применяется.' },
  { id: 'S27', drug: 'fluc', kind: 'неясная граница', text: 'РК: профилактика при массе при рождении <1000 г или ГВ ≤27 нед, «в отделениях с высокой частотой инвазивных грибковых инфекций», 3 мг/кг 2 раза в неделю 6 недель с 1-го дня. Не определено: ГВ 27+1…27+6; частота, делающая отделение «высокой»; расстояние между двумя дозами в неделю.' },
  { id: 'S28', drug: 'fluc', kind: 'пробел источника', text: 'ANMF: длительность лечения не указана; креатинин >115 мкмоль/л → интервал 48 ч (дозы не меняются); нормы креатинина по возрасту не даны.' },
  { id: 'S29', drug: 'fluc', kind: 'расхождение показаний', text: 'Профилактика: РК — ELBW/≤27 нед с 1-го дня, 3 мг/кг; ANMF — 6 мг/кг 2 раза в неделю, для детей высокого риска после лечения кандидозного сепсиса. Схемы раздельны, не объединяются.' },
  { id: 'S30', drug: 'fluc', kind: 'взаимодействия', text: 'ANMF: QT и субстраты CYP3A4; повышает концентрации кофеина и барбитуратов и др. Кофеин цитрат в справочнике отделения будет отдельным этапом — связь не реализована.' },
  { id: 'S31', drug: 'все', kind: 'допущение разработчика', text: 'Минимальный отмеряемый объём 0,1 мл и скорость 0,1 мл/ч (как A35); при пероральных объёмах <0,2 мл из концентрированной суспензии — только предупреждение. Допуск совпадения введённой дозы со схемой 1 %. Подтвердить у фармацевта.' },
  { id: 'S32', drug: 'curo/surv', kind: 'замечание ревью: исправлено', text: 'Повторное введение по РК: доза и интервал источником не подтверждены — расчёт объёма не выдаётся (статус blocked); открыто: подтвердить схему повтора РК врачом.' },
  { id: 'S33', drug: 'surv', kind: 'замечание ревью: исправлено', text: 'Сурванта ANMF при РДС: возраст ≥2 сут (вне первых 48 ч) — готовый расчёт не выдаётся; открыто: решение врача для таких детей.' },
  { id: 'S34', drug: 'ibu', kind: 'замечание ревью: исправлено', text: 'Ибупрофен: введены номер и день курса, предыдущие введения, часы с предыдущего введения, возраст при начале курса, повторная оценка ГЗОАП; схема не переключается на 72 ч в ходе курса. Открыто: у ANMF нет числового допуска по времени между введениями.' },
  { id: 'S35', drug: 'все', kind: 'замечание ревью: исправлено', text: 'Допуск 1 % действует только вниз: введённая доза не может превышать максимум схемы на кг; проверяются суточная сумма парацетамола и суммарная доза курса ибупрофена. Допуск 1 % — допущение разработчика, не утверждён.' },
  { id: 'S36', drug: 'fluc', kind: 'замечание ревью: исправлено', text: 'Аритмия и препараты, удлиняющие QT, блокируют расчёт независимо от выбора РК или ANMF (источник ограничения — ANMF; в протоколе РК таких указаний не найдено).' },
  { id: 'S37', drug: 'fluc', kind: 'замечание ревью: исправлено', text: 'Профилактика по ANMF только при подтверждённом показании «после лечения кандидозного сепсиса»; при креатинине >115 интервал автоматически не меняется: показываются 24 и 48 ч, выбор за врачом.' },
  { id: 'S38', drug: 'curo/surv/dexa/ibu/para/fluc', kind: 'замечание ревью: исправлено', text: 'Параллельный расчёт препаратов этапа 3 в общем справочнике отключён (curo, surv, dexa, ibuiv, ibupo, para, fluc): оставлены справка и кнопка перехода. Доза флуконазола 5–10 мг/кг в расчёте не используется; строка в drugs.js не менялась (S26).' },
  { id: 'S39', drug: 'para', kind: 'замечание ревью: исправлено', text: 'Парацетамол: добавлены подтверждение ГЗОАП, почки, печень, гипотермия, сепсис, дегидратация, введено за 24 ч. Признаки повреждения печени или АЛТ >50 — блок до решения врача; остальные факторы — предварительно, с решением врача. Пороги и поправки источник не называет — открыто.' },
  { id: 'S40', drug: 'ibu', kind: 'допущение разработчика', text: 'Ибупрофен: введение раньше 20 ч после предыдущего блокируется, позже 28 ч — предупреждение; ANMF называет только «раз в 24 ч», границы допущены разработчиком.' },
  { id: 'G12', drug: 'ibu', kind: 'исправлено в v1.3', text: 'Ибупрофен: возраст при начале курса согласован с завершёнными сутками pnaD как полуоткрытый диапазон [pnaD×24; (pnaD+1)×24) ч (верхняя граница не включается); для дня курса >1 вводятся фактические часы с первого введения (hoursSinceCourseStart), условный график 24 ч не подставляется; недостаток данных — блок. v1.3.1: для дня курса >2 интервалы между более ранними введениями не короче 20 ч (допущение S40); при невозможной хронологии или неполной истории — блок.' },
  { id: 'G13', drug: 'para', kind: 'исправлено в v1.3', text: 'Парацетамол: обязательное состояние курса courseState (start/continuation). Нулевое поступление за 24 ч само по себе не доказывает новый курс; нагрузочная доза автоматически не выбирается — в приготовлении только при loadingDoseApproved:true. Продолжение: часы с предыдущей дозы обязательны, <6 ч — блок (допуск не вводится). v1.3.1: при продолжении курса нагрузочная доза не показывается ни в карточке расчёта, ни в описании варианта.' },
  { id: 'G21', drug: 'ibu', kind: 'исправлено в v1.3.2', text: 'Ибупрофен: курс №N (2 или 3) не может начаться раньше (N−1)×60 ч жизни — курс из 3 введений с интервалом не короче 20 ч (S40) и перерыв не короче 20 ч; раньше — блок «невозможная хронология» (аудит AUD-07: курс №2 в 10 ч жизни получал provisional). Порог выведен из допущения S40, не из источника.' },
  { id: 'G14', drug: 'fluc', kind: 'исправлено в v1.3', text: 'Флуконазол: обязательный ответ hypersensitivity; «да» — противопоказание в обеих схемах (РК и ANMF), для лечения и профилактики, до остальных проверок.' },
];

if (typeof module !== 'undefined') module.exports = { S3_CARD, S3, S3_IDS, S3_NAMES, S3_ISSUES, S3_CLINICAL_READY, S3_STATUS, S3_CHECKED_ON, S3_DEXA, s3Plan, s3Prep, s3Check, s3DexaSchedule };
