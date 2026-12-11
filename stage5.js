'use strict';
// Этап 5 лекарственного модуля (исследовательский статус): фитоменадион, Виталипид Н детский, витамин Е, Ферровит-С, фуросемид,
// Иммунорел, Амфолип, ганцикловир, офтальмологические и остальные препараты (мидримакс, ранибизумаб, левофлоксацин капли,
// будесонид, метоклопрамид, этамзилат).
// Правила те же, что в stage3.js и antibiotics.js:
//  • схемы РК, ANMF и (где нет третьего источника) справочника отделения хранятся и считаются раздельно; общий диапазон не строится;
//  • обязательные сведения вводятся явно, значения по умолчанию не подставляются; пока что-то не заполнено — расчёта нет;
//  • границы источников применяются буквально; спорное место не разрешается молча (ambiguous/conflict);
//  • мл — только при подтверждённой концентрации И подтверждённой лекарственной форме; иначе блок с причиной;
//  • у каждого препарата ровно один путь расчёта (s5Plan → s5Prep); общий справочник — справочный;
//  • результат — кандидат для проверки врачом, не назначение; clinicalReady всегда false;
//  • спорные места и неподтверждённые данные — в реестре S5_ISSUES; врач или фармацевт решает, разработчик не угадывает.
// В расчёт ПП результат попадает только через лист назначений (orders.js) после проверок.

const { DRUGS } = require('./drugs');

const S5_CLINICAL_READY = false;
const S5_STATUS = 'исследовательский справочник; pending_validation (медицинская и фармацевтическая проверка не проведена)';
const S5_CHECKED_ON = '2026-12-10';
const S5_IDS = ['vitk', 'vitalip', 'vite', 'iron', 'furo', 'ivig', 'amphol', 'ganc', 'mydr', 'rani', 'levo', 'bud', 'metoc', 'etam'];
const S5_CARD = Object.fromEntries(S5_IDS.map((i) => [i, i])); // карточка общего справочника → калькулятор этапа 5 (расчёт в карточках не выполняется)
const S5_NAMES = {
  vitk: 'Фитоменадион (витамин K1, Амри-К)', vitalip: 'Виталипид Н детский', vite: 'Витамин E (капсулы)', iron: 'Железо (Ферровит-С)',
  furo: 'Фуросемид', ivig: 'Иммуноглобулин человека в/в (Иммунорел 10 %)', amphol: 'Амфотерицин B липидный комплекс (Амфолип)', ganc: 'Ганцикловир (Ганвир)',
  mydr: 'Фенилэфрин + тропикамид (Мидримакс)', rani: 'Ранибизумаб (Луцентис)', levo: 'Левофлоксацин, глазные капли 0,5 %', bud: 'Будесонид (Пульмикорт)',
  metoc: 'Метоклопрамид', etam: 'Этамзилат',
};
const S5_KEYS = { amphol: ['kz', 'anmf', 'idsa'] }; // остальные — ['kz','anmf']
const s5Keys = (id) => S5_KEYS[id] || ['kz', 'anmf'];
const S5_MIN_ML = 0.1, S5_MIN_RATE_ML_H = 0.1; // как в этапах 2–3 (запись A35/S31)

const s5Src = (src, url, version, reviewDue) => ({ src, url, version, reviewDue: reviewDue || null });
const s5Stock = (id) => { const c = ((DRUGS.find((d) => d.id === id) || {}).conc || [])[0]; return c && c.ok === true && (c.mg || c.g) ? { ok: true, mgMl: c.mg || null, gMl: c.g || null, l: c.l } : null; };
const ANMF = 'https://www.anmfonline.org/wp-content/uploads/';
const KZ_NONE = 'протоколы РК: данных нет';
const S5 = {
  vitk: { id: 'vitk', stock: s5Stock('vitk'),
    kz: s5Src('справочник отделения (kzHdn, kzRds): ГБН 100 мкг/кг в/м; РДС 1 мг/кг — первоисточник в этой сессии не перепроверен', null, '—'),
    anmf: s5Src('ANMF Vitamin K v4.0 (29/10/2026)', ANMF + '2021/06/Vitamin-K_ANMFv4.0_20261029.pdf', 'v4.0 (29/10/2026)') },
  vitalip: { id: 'vitalip',
    kz: s5Src('справочник отделения (kzRds): «4 мл/кг» — первоисточник в этой сессии не перепроверен', null, '—'),
    anmf: s5Src('справочник отделения (vitalipid; по инструкции Vitalipid N Infant) — не ANMF-монография; текст не перепроверен', null, '—') },
  vite: { id: 'vite',
    kz: s5Src('КП МЗ РК по парентеральному питанию 2023 (витамин E на ПП: 2,8–3,5 мг/кг/сут, не более 11 мг/сут)', null, '2023'),
    anmf: s5Src('ANMF Vitamin E v1.0 (только пероральный)', ANMF + '2023/09/Vitamin-E_ANMFv1.0_Full_20230810-1.pdf', 'v1.0 (15/09/2020; errata 10/08/2023)', '15/09/2025') },
  iron: { id: 'iron', stock: null,
    kz: null,
    anmf: s5Src('ANMF Iron v6.0', null, 'v6.0 (17.08.2023)') },
  furo: { id: 'furo', stock: s5Stock('furo'),
    kz: s5Src('справочник отделения (kzNec, kzCchd): диурез <1 мл/кг/ч — 1 мг/кг; ВПС — 0,5–1 мг/кг 3–4 раза в сутки; путь не указан — первоисточник не перепроверен', null, '—'),
    anmf: s5Src('ANMF Furosemide v3.0', ANMF + '2021/06/Furosemide_ANMFv3.0_20251127.pdf', 'v3.0 (17/05/2021; errata 27/11/2025)', '17/05/2026') },
  ivig: { id: 'ivig', stock: s5Stock('ivig'),
    kz: s5Src('КП МЗ РК «Гемолитическая болезнь плода и новорождённого» 2019 (ГБН: 0,5–1,0 г/кг)', null, '2019'),
    anmf: s5Src('ANMF IVIG: монография на Privigen v2.0 (05/09/2024) — продукт другой; схема ГБН взята из справочника отделения (aIvig)', null, 'v2.0 (05/09/2024)') },
  amphol: { id: 'amphol', stock: s5Stock('amphol'),
    kz: null,
    anmf: s5Src('ANMF: монографии на липидный комплекс нет (есть на конвенциональную и липосомальную формы — это другие препараты)', null, '—'),
    idsa: s5Src('IDSA (справочник отделения, запись idsa): липидные формы амфотерицина B 3–5 мг/кг 1 раз в сутки — альтернатива', null, '—') },
  ganc: { id: 'ganc', stock: null,
    kz: s5Src('КП МЗ РК «Врождённая ЦМВ-инфекция» 2023 (справочник отделения, kzCmv)', null, '2023'),
    anmf: s5Src('ANMF Ganciclovir v3.0', ANMF + '2021/06/Ganciclovir_ANMFv3.0_20211125.pdf', 'v3.0 (25/11/2021)', '25/11/2026') },
  mydr: { id: 'mydr', kz: s5Src('КП МЗ РК «Ретинопатия недоношенных» 2019', null, '2019'), anmf: s5Src('справочник отделения (aPhen): фенилэфрин 2,5 % + тропикамид 0,5 %', null, '—') },
  rani: { id: 'rani', stock: s5Stock('rani'), kz: s5Src('КП МЗ РК «Ретинопатия недоношенных» 2019', null, '2019'), anmf: s5Src('справочник отделения (aRani): 0,12–0,2 мг — первоисточник не перепроверен', null, '—') },
  levo: { id: 'levo', kz: null, anmf: null },
  bud: { id: 'bud', stock: s5Stock('bud'), kz: null, anmf: s5Src('справочник отделения (aBud); первоисточник в этой сессии не перепроверен', null, '—') },
  metoc: { id: 'metoc', kz: null, anmf: s5Src('EMA 2013 (справочник отделения, ema)', null, '2013') },
  etam: { id: 'etam', kz: null, anmf: null },
};
for (const k of S5_IDS) S5[k].name = S5_NAMES[k];

// ── входные поля
const s5Int = (v) => typeof v === 'number' && Number.isInteger(v);
const s5Bool = (v) => typeof v === 'boolean';
const s5Num = (v) => typeof v === 'number' && Number.isFinite(v);
const s5Pos = (v) => s5Num(v) && v > 0;
const S5_FIELDS = {
  kg: [(v) => s5Num(v) && v >= 0.3 && v <= 10, 'масса: число 0,3–10 кг (граммы не принимаются)'],
  birthKg: [(v) => s5Num(v) && v >= 0.3 && v <= 6, 'масса при рождении: число 0,3–6 кг'],
  gaW: [(v) => s5Int(v) && v >= 22 && v <= 44, 'ГВ: целые недели 22–44'],
  gaD: [(v) => s5Int(v) && v >= 0 && v <= 6, 'дни ГВ: целое 0–6'],
  pnaD: [(v) => s5Int(v) && v >= 0 && v <= 365, 'возраст (завершённые сутки жизни): целое 0–365'],
  doseNumber: [(v) => s5Int(v) && v >= 1 && v <= 30, 'номер дозы: целое 1–30'],
  hoursSincePrev: [(v) => s5Num(v) && v >= 0 && v <= 720, 'часов с предыдущей дозы: 0–720'],
  givenMg24h: [(v) => s5Num(v) && v >= 0 && v <= 100, 'введено за 24 ч: 0–100 мг'],
  givenGKg24h: [(v) => s5Num(v) && v >= 0 && v <= 10, 'введено за 24 ч: 0–10 г/кг'],
  ferritin: [(v) => s5Num(v) && v >= 0 && v <= 10000, 'ферритин: 0–10000 мкг/л'],
  urineMlKgH: [(v) => s5Num(v) && v >= 0 && v <= 20, 'диурез: 0–20 мл/кг/ч'],
  anc: [(v) => s5Num(v) && v >= 0 && v <= 100, 'нейтрофилы (ANC): 0–100 ×10⁹/л'],
  platelets: [(v) => s5Num(v) && v >= 0 && v <= 2000, 'тромбоциты: 0–2000 ×10⁹/л'],
  hbGL: [(v) => s5Num(v) && v >= 20 && v <= 250, 'гемоглобин: 20–250 г/л'],
  courseDays: [(v) => s5Int(v) && v >= 0 && v <= 200, 'дней курса уже проведено: целое 0–200'],
  courseDay: [(v) => s5Int(v) && v >= 1 && v <= 60, 'день курса: целое 1–60'],
  cbcHoursAgo: [(v) => s5Num(v) && v >= 0 && v <= 720, 'давность общего анализа крови: 0–720 ч'],
  dietIronMgKgDay: [(v) => s5Num(v) && v >= 0 && v <= 20, 'железо из питания и обогатителей: 0–20 мг/кг/сут (0 — только как подтверждённое значение)'],
};
const S5_BOOLS = ['prophylaxisGiven', 'cannotUseImOral', 'doctorPresent', 'lipidEmulsionPrescribed', 'multipleTransfusions', 'transfusionLast7d', 'firstDose', 'severeHypoK', 'severeHypoNa',
  'hypovolaemia', 'hypotension', 'severeJaundice', 'hypersensitivity', 'consentObtained', 'formLipidComplex', 'symptomatic', 'ophthalmologistOrder', 'cldConfirmed',
  'ivigIndicationConfirmed', 'repeatNeeded', 'ampIndicationConfirmed', 'renalFunctionChecked', 'monitoringPlanned', 'cmvIndicationConfirmed', 'cmvSeverityConfirmed', 'renalFunctionNormal', 'liverChecked', 'cbcCurrentConfirmed', 'previousDosesChecked', 'dietIronKnown', 'hypervitaminosis', 'priorAnaphylaxis', 'eggSoyPeanutAllergy', 'severeLipidDisorder', 'shock', 'igaDeficiencyAntibodies'];
const S5_ENUM = { vitk: { indication: ['prophylaxis', 'vkdb', 'hdn', 'rds'], route: ['im', 'iv'] }, vite: { route: ['oral', 'parenteral'] }, iron: { indication: ['prophylaxis', 'anemia'] },
  furo: { indication: ['oliguria', 'chd', 'other'], route: ['iv', 'oral'], mode: ['bolus', 'infusion'] },
  amphol: { candidiasisSite: ['systemic', 'urinary', 'other'] }, ganc: { cmvForm: ['congenital', 'severePostnatal'] } };
function s5Required(id, p) {
  const r = ['kg', 'gaW', 'gaD', 'pnaD'];
  const more = {
    vitk: () => { r.push('birthKg', 'indication', 'route', 'givenMg24h'); if (p.indication === 'prophylaxis') r.push('prophylaxisGiven'); if (p.route === 'iv') r.push('cannotUseImOral', 'doctorPresent'); if (p.indication === 'vkdb') { r.push('doseNumber'); if (s5Int(p.doseNumber) && p.doseNumber > 1) r.push('hoursSincePrev'); } },
    vitalip: () => r.push('lipidEmulsionPrescribed', 'hypervitaminosis', 'hypersensitivity', 'eggSoyPeanutAllergy', 'severeLipidDisorder', 'shock'),
    vite: () => r.push('route'),
    iron: () => { r.push('indication', 'ferritin', 'multipleTransfusions', 'transfusionLast7d', 'dietIronKnown'); if (p.indication === 'prophylaxis') r.push('birthKg'); if (p.dietIronKnown === true) r.push('dietIronMgKgDay'); },
    furo: () => { r.push('indication', 'route', 'mode', 'firstDose', 'severeHypoK', 'severeHypoNa', 'hypovolaemia', 'hypotension', 'severeJaundice', 'hypersensitivity'); if (p.indication === 'oliguria') r.push('urineMlKgH'); if (p.firstDose === false) r.push('hoursSincePrev'); },
    ivig: () => { r.push('consentObtained', 'ivigIndicationConfirmed', 'doseNumber', 'givenGKg24h', 'priorAnaphylaxis', 'igaDeficiencyAntibodies'); if (s5Int(p.doseNumber) && p.doseNumber > 1) r.push('hoursSincePrev', 'repeatNeeded'); },
    amphol: () => r.push('formLipidComplex', 'ampIndicationConfirmed', 'candidiasisSite', 'renalFunctionChecked', 'monitoringPlanned'),
    ganc: () => r.push('birthKg', 'cmvForm', 'anc', 'platelets', 'hbGL', 'hypersensitivity', 'symptomatic', 'cmvIndicationConfirmed', 'cmvSeverityConfirmed', 'renalFunctionNormal', 'liverChecked', 'cbcHoursAgo', 'cbcCurrentConfirmed', 'previousDosesChecked', 'courseDays'),
    mydr: () => r.push('ophthalmologistOrder'), rani: () => r.push('ophthalmologistOrder'), bud: () => r.push('cldConfirmed', 'courseDay', 'hypersensitivity'),
  }[id];
  if (more) more();
  return r;
}
function s5Check(id, p) {
  const errors = [], missing = [];
  if (!S5[id]) return { errors: ['неизвестный препарат'], missing };
  if (!p || typeof p !== 'object') return { errors: ['нет данных пациента'], missing: s5Required(id, {}) };
  const has = (k) => p[k] !== undefined && p[k] !== null;
  for (const k of s5Required(id, p)) if (!has(k)) missing.push(k);
  for (const k of Object.keys(S5_FIELDS)) if (has(k) && !S5_FIELDS[k][0](p[k])) errors.push(S5_FIELDS[k][1]);
  for (const k of S5_BOOLS) if (has(k) && !s5Bool(p[k])) errors.push(`${k}: только да/нет`);
  const en = S5_ENUM[id] || {};
  for (const k of Object.keys(en)) if (has(k) && !en[k].includes(p[k])) errors.push(`${k}: ${en[k].join(', ')}`);
  return { errors, missing };
}

// ── вспомогательное
const S5_SEL = { ok: 'candidate', ambiguous: 'needs-choice', provisional: 'provisional', blocked: 'blocked', conflict: 'blocked', contraindicated: 'blocked' };
function s5Fin(out) {
  out.clinicalReady = false; out.selection = S5_SEL[out.status] || 'none';
  out.options = out.options || []; out.warnings = out.warnings || []; out.reference = out.reference || [];
  for (const o of out.options) o.clinicalReady = false;
  return out;
}
const s5Scheme = (meta, status, extra) => s5Fin({ src: meta ? meta.src : null, url: meta ? meta.url : null, version: meta ? meta.version : null, reviewDue: meta ? meta.reviewDue : null, status, ...extra });
const s5Expired = (meta) => { const m = meta && meta.reviewDue && /^(\d\d)[./](\d\d)[./](\d{4})$/.exec(meta.reviewDue); if (!m) return false; return Date.parse(`${m[3]}-${m[2]}-${m[1]}`) < Date.parse(S5_CHECKED_ON); };
const s5Ru = (x, d = 3) => String(+x.toFixed(d)).replace('.', ',');
// вариант дозы: на кг (диапазон) или абсолютный; единица — в unit; capPerKg — предел схемы на кг (допуск 1 % только вниз)
const s5Opt = (label, loKg, hiKg, p, unit, extra = {}) => ({ label, unit, perKg: [loKg, hiKg], lo: loKg * p.kg, hi: hiKg * p.kg, capPerKg: hiKg, ...extra });
const s5Abs = (label, lo, hi, unit, extra = {}) => ({ label, unit, perKg: null, lo, hi, ...extra });
const expiredWarn = (meta, id) => (s5Expired(meta) ? `Срок пересмотра версии источника (${meta.reviewDue}) прошёл; актуальная версия не проверена (${id}).` : null);
const push = (arr, x) => { if (x) arr.push(x); };

// ── фитоменадион
function evalVitk(key, p) {
  const d = S5.vitk, meta = d[key], w = [], ref = [];
  const form = 'Лекарственная форма отделения — Амри-К 10 мг/мл: ANMF описывает Konakion MM Paediatric (2 мг/0,2 мл, смешанные мицеллы); это другая форма, схемы и рецепты разведения не переносятся без подтверждения (S50).';
  w.push(form);
  if (key === 'kz') {
    if (p.givenMg24h > 0) w.push(`Введено за 24 ч: ${s5Ru(p.givenMg24h, 3)} мг: суммарную дозу оценивает врач (максимум в источнике не указан, S86).`);
    ref.push('РК (справочник отделения): ГБН — 100 мкг/кг в/м; РДС — 1 мг/кг однократно, путь введения в записи не указан.');
    if (p.indication === 'hdn') {
      if (p.route !== 'im') return s5Scheme(meta, 'blocked', { reason: 'РК (ГБН): путь введения только в/м; в/в по этой схеме не рассчитывается.', warnings: w, reference: ref });
      return s5Scheme(meta, 'provisional', { reason: 'Первоисточник схемы РК не перепроверен (S51).', options: [s5Opt('100 мкг/кг в/м (0,1 мг/кг)', 0.1, 0.1, p, 'мг', { route: 'im' })], warnings: w, reference: ref });
    }
    if (p.indication === 'rds') {
      w.push('1 мг/кг у доношенного — 3–4 мг и более; ANMF даёт фиксированные 1 мг: схемы различаются в разы (S52). Суммарную дозу с введённой ранее учитывает врач.');
      return s5Scheme(meta, 'provisional', { reason: 'Путь введения в схеме РК не указан (S51): объём не рассчитывается, пока врач не выберет путь и форму.', options: [s5Opt('1 мг/кг однократно', 1, 1, p, 'мг', { route: null })], warnings: w, reference: ref });
    }
    return s5Scheme(meta, 'not-applicable', { reason: 'В РК (справочник отделения) нет схемы для этого показания: профилактика и лечение ГБН-кровотечения по РК не определены.', warnings: w, reference: ref });
  }
  push(w, expiredWarn(meta, 'S53'));
  ref.push('ANMF Vitamin K v4.0: профилактика в/м — масса при рождении ≥1500 г: 1 мг (0,1 мл) однократно, <1500 г: 0,5 мг (0,05 мл) однократно (по оригиналу, S54); в/в профилактика (больные дети, невозможно в/м или внутрь): 0,3 мг/кг (0,2–0,4) медленным болюсом, не быстрее 1 мг/мин, в присутствии врача, повтор еженедельно; в/в лечение VKDB: 1 мг, повтор через 4–6 ч, в присутствии врача.');
  ref.push('Ориентиры вне схемы ANMF (не рассчитываются): AAP 2022 — ≤1500 г 0,3–0,5 мг/кг; NHMRC — 0,5 мг при <1,5 кг. AAP не рекомендует одну в/в дозу недоношенным как профилактику.');
  ref.push('Быстрое в/в введение — риск тяжёлой гиперчувствительности, в том числе со смертью.');
  if (p.indication === 'hdn' || p.indication === 'rds') return s5Scheme(meta, 'not-applicable', { reason: 'ANMF не содержит отдельных схем «ГБН» и «РДС»: используйте показание «профилактика» или «лечение VKDB».', warnings: w, reference: ref });
  if (p.indication === 'prophylaxis') {
    if (p.prophylaxisGiven) return s5Scheme(meta, 'blocked', { reason: 'Профилактическая доза витамина K уже введена: повторная профилактика по этой схеме не рассчитывается.', warnings: w, reference: ref });
    if (p.givenMg24h > 0) return s5Scheme(meta, 'blocked', { reason: `Введено витамина K за 24 ч: ${s5Ru(p.givenMg24h, 3)} мг при отметке «профилактика не вводилась» — данные противоречат друг другу; врач уточняет, что уже введено (S86).`, requiresDoctorDecision: true, warnings: w, reference: ref });
    if (p.route === 'im') {
      if (p.birthKg < 1.5) return s5Scheme(meta, 'provisional', { reason: 'Строка ANMF Vitamin K1 v4.0 (29/10/2026), стр. 1, восстановлена по оригиналу: масса при рождении <1500 г — 0,5 мг в/м однократно (S54). Лекарственная форма отделения не совпадает с ANMF (S50); 0,5 мг = 0,05 мл Konakion MM Paediatric — точность отмеривания подтверждает фармацевт.', options: [s5Abs('0,5 мг в/м однократно при рождении (<1500 г)', 0.5, 0.5, 'мг', { route: 'im', intervalH: null })], warnings: w, reference: ref });
      return s5Scheme(meta, 'provisional', { reason: 'Лекарственная форма отделения не совпадает с описанной в ANMF (S50).', options: [s5Abs('1 мг в/м однократно при рождении', 1, 1, 'мг', { route: 'im', intervalH: null })], warnings: w, reference: ref });
    }
    if (!p.cannotUseImOral) return s5Scheme(meta, 'blocked', { reason: 'ANMF: в/в профилактика — только если в/м и внутрь невозможны; врач этого не подтвердил.', warnings: w, reference: ref });
    if (!p.doctorPresent) return s5Scheme(meta, 'blocked', { reason: 'ANMF: в/в введение витамина K — в присутствии врача; присутствие не подтверждено.', warnings: w, reference: ref });
    w.push('AAP 2022: одна в/в доза недоношенным как профилактика не рекомендуется — решение врача (S54).');
    return s5Scheme(meta, 'provisional', { reason: 'Форма отделения не совпадает с ANMF (S50); у недоношенных в/в профилактика оспаривается AAP.', options: [s5Opt('0,3 мг/кг (0,2–0,4) в/в медленным болюсом, повтор еженедельно', 0.2, 0.4, p, 'мг', { route: 'iv', intervalH: 168, maxMg: 1.0 })], warnings: w, reference: ref });
  }
  // лечение VKDB
  if (p.doseNumber === 1 && p.givenMg24h > 0) return s5Scheme(meta, 'blocked', { reason: `Введено ${s5Ru(p.givenMg24h, 3)} мг за 24 ч, но указана первая доза: нужно сверить с листом назначений; произвольный суточный максимум приложение не вводит (в источнике его нет, S86).`, requiresDoctorDecision: true, warnings: w, reference: ref });
  if (p.doseNumber > 1 && !(p.givenMg24h > 0)) return s5Scheme(meta, 'blocked', { reason: 'Указан повтор (доза №' + p.doseNumber + '), но введённое за 24 ч равно 0: данные противоречат друг другу (S86).', requiresDoctorDecision: true, warnings: w, reference: ref });
  if (p.givenMg24h > 0) w.push(`Введено за 24 ч: ${s5Ru(p.givenMg24h, 3)} мг; ANMF: «Maximum dose — no information in neonates» — суммарную дозу оценивает врач.`);
  if (p.route !== 'iv') return s5Scheme(meta, 'blocked', { reason: 'ANMF (лечение VKDB): в/в введение; в/м по этой схеме не рассчитывается.', warnings: w, reference: ref });
  if (!p.doctorPresent) return s5Scheme(meta, 'blocked', { reason: 'ANMF: в/в введение витамина K — в присутствии врача; присутствие не подтверждено.', warnings: w, reference: ref });
  if (p.doseNumber > 2) return s5Scheme(meta, 'blocked', { reason: 'ANMF: «повтор через 4–6 ч»; третья доза источником не описана.', warnings: w, reference: ref });
  if (p.doseNumber > 1 && p.hoursSincePrev < 4) return s5Scheme(meta, 'blocked', { reason: `ANMF: повтор через 4–6 ч; прошло ${s5Ru(p.hoursSincePrev, 1)} ч.`, warnings: w, reference: ref });
  if (p.doseNumber > 1 && p.hoursSincePrev > 6) w.push('Прошло более 6 ч: источником не описано — решение врача.');
  return s5Scheme(meta, 'provisional', { reason: 'Форма отделения не совпадает с ANMF (S50).', options: [s5Abs(`1 мг в/в медленно (доза №${p.doseNumber})`, 1, 1, 'мг', { route: 'iv', intervalH: p.doseNumber === 1 ? null : [4, 6] })], warnings: w, reference: ref });
}

// ── Виталипид Н детский
function evalVitalip(key, p) {
  const d = S5.vitalip, meta = d[key], w = [], ref = [];
  w.push('Вводится только добавлением в липидную эмульсию (не в водный раствор), защищать от света; объём входит в расчёт ПП только через лист назначений после подтверждения врача (не входит в шаг Смофлипида и не внесён вручную).');
  w.push('Уже содержит токоферол (0,64 мг dl-α-токоферола в 1 мл по ANMF Vitamin E): отдельный витамин Е не добавлять без решения врача (S55).');
  // G23 (аудит AUD-09): аллергия на белок яиц, сои или арахиса, тяжёлое нарушение обмена липидов, шок — противопоказание; ответ обязателен, значение по умолчанию не подставляется
  if (p.eggSoyPeanutAllergy || p.severeLipidDisorder || p.shock) return s5Scheme(meta, 'contraindicated', { reason: 'Противопоказание к Виталипиду: ' + [p.eggSoyPeanutAllergy ? 'аллергия на белок яиц, сои или арахиса' : null, p.severeLipidDisorder ? 'тяжёлое нарушение обмена липидов' : null, p.shock ? 'шок' : null].filter(Boolean).join('; ') + '. Перечень — по независимому аудиту (инструкция Vitalipid N Infant, раздел 4.3; текст в этой сессии не перепроверен). Решение врача, расчёт не выдаётся; действует независимо от выбора РК или ANMF (G23).', warnings: w, reference: ref });
  if (p.hypervitaminosis || p.hypersensitivity) return s5Scheme(meta, 'contraindicated', { reason: 'Противопоказание к Виталипиду (инструкция Vitalipid N Infant): ' + [p.hypervitaminosis ? 'гипервитаминоз A, D, E или K' : null, p.hypersensitivity ? 'гиперчувствительность к компонентам' : null].filter(Boolean).join('; ') + '. Решение врача, расчёт не выдаётся; действует независимо от выбора РК или ANMF (G15).', warnings: w, reference: ref });
  if (!p.lipidEmulsionPrescribed) return s5Scheme(meta, 'blocked', { reason: 'Виталипид добавляют только в липидную эмульсию; назначение липидной эмульсии не подтверждено.', warnings: w, reference: ref });
  const per = 4 * p.kg;
  if (key === 'kz') {
    ref.push('РК (справочник отделения): 4 мл/кг; верхний предел и вес в записи не указаны.');
    if (per > 10) return s5Scheme(meta, 'conflict', { reason: `4 мл/кг × ${s5Ru(p.kg, 2)} кг = ${s5Ru(per, 1)} мл >10 мл/сут: схема РК не содержит предела, инструкция Vitalipid N Infant ограничивает 10 мл/сут при массе >2,5 кг — выбор за врачом (S56).`, warnings: w, reference: ref });
    return s5Scheme(meta, 'provisional', { reason: 'Первоисточник РК не перепроверен (S56).', options: [{ label: '4 мл/кг/сут', unit: 'мл', perKg: [4, 4], lo: per, hi: per, capPerKg: 4, tocopherolMg: per * 0.64 }], warnings: w, reference: ref });
  }
  ref.push('Инструкция Vitalipid N Infant (через справочник отделения): недоношенные и масса до 2,5 кг — 4 мл/кг/сут; масса >2,5 кг (до 11 лет) — 10 мл/сут.');
  if (p.kg <= 2.5) return s5Scheme(meta, 'provisional', { reason: 'Текст инструкции в этой сессии не перепроверен (S56).', options: [{ label: '4 мл/кг/сут (масса ≤2,5 кг)', unit: 'мл', perKg: [4, 4], lo: per, hi: per, capPerKg: 4, tocopherolMg: per * 0.64 }], warnings: w, reference: ref });
  return s5Scheme(meta, 'provisional', { reason: 'Текст инструкции в этой сессии не перепроверен (S56).', options: [s5Abs('10 мл/сут (масса >2,5 кг)', 10, 10, 'мл', { maxMl: 10, tocopherolMg: 6.4 })], warnings: w, reference: ref });
}

// ── витамин E
function evalVite(key, p) {
  const d = S5.vite, meta = d[key], w = [], ref = [];
  w.push('Единицы строго раздельны: РК — мг, ANMF — ЕД (1 ЕД = 0,67 мг d-α-токоферола); перевод между ними в приложении не выполняется (S57).');
  if (p.route === 'parenteral') {
    ref.push('РК (ПП): 2,8–3,5 мг/кг/сут, не более 11 мг/сут; ANMF (парентерально): 3 ЕД/кг/сут (2,8–3,5 ЕД/кг/сут); Виталипид Н детский — 0,64 мг dl-α-токоферола/мл; Смофлипид 20 % — 163–225 мг/л.');
    return s5Scheme(meta || null, 'blocked', { reason: 'Отдельного парентерального препарата витамина Е в перечне нет: поступление идёт с Виталипидом и липидной эмульсией — расчёт в разделе «Виталипид». Дозы РК (мг) и ANMF (ЕД) не сопоставляются (S57).', warnings: w, reference: ref });
  }
  if (key === 'kz') return s5Scheme(meta, 'not-applicable', { reason: 'Схема РК касается только парентерального питания; для приёма внутрь в РК схемы нет.', warnings: w, reference: ref });
  push(w, expiredWarn(meta, 'S58'));
  w.push('Содержание витамина Е в капсуле отделения неизвестно: доли капсулы не считаются; число капсул считается только по подтверждённому содержанию (S59).');
  ref.push('ANMF Vitamin E: пероральный; 8 ЕД/кг/сут (6–12); выше 25 ЕД/кг/сут риск превышает пользу; целевая концентрация в сыворотке 1,0–2,0 мг/дл (контроль).');
  return s5Scheme(meta, 'provisional', { reason: 'Срок пересмотра версии ANMF прошёл (S58).', options: [s5Opt('8 ЕД/кг/сут (6–12), внутрь', 6, 12, p, 'ЕД', { route: 'oral', capDayPerKg: 25, intervalH: 24, standardPerKg: 8 })], warnings: w, reference: ref });
}

// ── железо (Ферровит-С)
// железо из питания, обогатителей и ПП (S89): неизвестное поступление не считается нулевым; сумма с добавкой сверяется с максимумом ANMF
function ironDiet(p, meta, w, ref, dose, cap, prophylaxis) {
  if (p.dietIronKnown !== true) return s5Scheme(meta, 'blocked', { reason: 'Поступление железа из питания (смесь, обогатитель грудного молока, парентеральное питание) не известно: оно не принимается за нулевое; расчёт добавки не выдаётся, пока оно не уточнено (S89).', requiresDoctorDecision: true, warnings: w, reference: ref });
  const diet = p.dietIronMgKgDay, lo = Array.isArray(dose) ? dose[0] : dose, hi = Array.isArray(dose) ? dose[1] : dose;
  if (prophylaxis && diet > 0) return s5Scheme(meta, 'blocked', { reason: `ANMF: профилактическое поступление 2 мг/кг/сут может обеспечиваться питанием или препаратом; из питания уже поступает ${s5Ru(diet, 1)} мг/кг/сут, а потребность в добавке не определена: решение врача (S94; добавка 2 мг/кг/сут сверху автоматически не предлагается), объём препарата не выдаётся.`, requiresDoctorDecision: true, warnings: w, reference: ref });
  if (diet > 0) {
    if (lo + diet > cap + 1e-9) return s5Scheme(meta, 'blocked', { reason: `Добавка ${s5Ru(lo, 1)} мг/кг/сут + питание ${s5Ru(diet, 1)} мг/кг/сут = ${s5Ru(lo + diet, 1)} превышает максимум ANMF ${cap} мг/кг/сут: решение врача, расчёт не выдаётся (S89; считается ли максимум общим, решает врач).`, requiresDoctorDecision: true, warnings: w, reference: ref });
    w.push(`Из питания и обогатителей поступает ${s5Ru(diet, 1)} мг/кг/сут железа (указано врачом): итоговую дозу добавки с учётом питания определяет врач; сумма с добавкой не должна превышать максимум ANMF ${cap} мг/кг/сут.`);
    if (hi + diet > cap + 1e-9) w.push(`Верхняя граница схемы с питанием (${s5Ru(hi + diet, 1)} мг/кг/сут) превышает максимум ANMF ${cap}.`);
  } else w.push('Поступление железа из питания указано как 0 мг/кг/сут (значение подтверждено врачом).');
  return null;
}
function evalIron(key, p) {
  const d = S5.iron, meta = d[key], w = [], ref = [];
  if (key === 'kz') return s5Scheme(null, 'nodata', { reason: 'В справочнике отделения и протоколах РК схем железа для новорождённых нет.', src: KZ_NONE });
  w.push('Доза — по элементарному железу, не по массе соли и не по числу капель. Содержание элементарного железа в 1 мл Ферровита-С в перечне не указано: мл и капли не рассчитываются, пока оно не подтверждено по упаковке (S60).');
  ref.push('ANMF Iron v6.0: профилактика у недоношенных — 2 мг/кг/сут элементарного железа с 2 недель жизни до 6–12 мес; при эритропоэтине и лечении железодефицитной анемии — 3–6 мг/кг/сут; максимум 5 мг/кг/сут (профилактика) и 6 мг/кг/сут (лечение). Препараты ANMF (Ferro-Liquid 6 мг Fe/мл, Maltofer 10 мг Fe/мл) к Ферровиту-С не относятся.');
  const hit = [];
  if (p.ferritin > 350) hit.push(`ферритин ${s5Ru(p.ferritin, 0)} мкг/л >350`);
  if (p.multipleTransfusions) hit.push('многократные трансфузии');
  if (p.transfusionLast7d) hit.push('трансфузия за последние 7 суток');
  if (hit.length) return s5Scheme(meta, 'blocked', { reason: 'ANMF: рассмотреть отсрочку или временную остановку железа: ' + hit.join('; ') + ' — решение врача, расчёт не выдаётся (S61).', requiresDoctorDecision: true, warnings: w, reference: ref });
  if (p.indication === 'prophylaxis') {
    if (!(p.gaW < 37 || p.birthKg < 2.5)) return s5Scheme(meta, 'not-applicable', { reason: 'ANMF-схема профилактики — для недоношенных (<37 нед и/или масса при рождении <2,5 кг); критерий не выполнен.', warnings: w, reference: ref });
    if (p.pnaD < 14) return s5Scheme(meta, 'blocked', { reason: `ANMF: начинать с 2 недель жизни; возраст ${p.pnaD} сут.`, warnings: w, reference: ref });
    const dietB = ironDiet(p, meta, w, ref, 2, 5, true); if (dietB) return dietB;
    return s5Scheme(meta, 'ok', { options: [s5Opt('2 мг/кг/сут элементарного железа (профилактика)', 2, 2, p, 'мг Fe', { route: 'oral', capDayPerKg: 5, intervalH: 24 })], warnings: w, reference: ref });
  }
  const dietT = ironDiet(p, meta, w, ref, [3, 6], 6); if (dietT) return dietT;
  return s5Scheme(meta, 'ok', { options: [s5Opt('3–6 мг/кг/сут элементарного железа (лечение анемии или эритропоэтин)', 3, 6, p, 'мг Fe', { route: 'oral', capDayPerKg: 6, intervalH: 24 })], warnings: w.concat(['Длительность: при лечении анемии — ещё 3 месяца после её коррекции (ANMF); контроль гемоглобина, ретикулоцитов, ферритина.']), reference: ref });
}

// ── фуросемид
const S5_FURO_SAFETY = [['severeHypoK', 'тяжёлая гипокалиемия'], ['severeHypoNa', 'тяжёлая гипонатриемия'], ['hypovolaemia', 'гиповолемия или дегидратация'], ['hypotension', 'артериальная гипотензия'], ['severeJaundice', 'тяжёлая желтуха с риском билирубиновой энцефалопатии'], ['hypersensitivity', 'гиперчувствительность (в том числе к сульфаниламидам)']];
function furoInterval(p) { // часы между дозами; ANMF v3.0 стр. 1: «Corrected gestational age/Postmenstrual age» (S62, S79)
  const pma = p.gaW + (p.gaD + p.pnaD) / 7; // текущая ПМВ, недели
  if (pma < 34) return [24, 24];
  if (pma < 37) return [12, 24];
  if (p.gaW < 37) return [12, 12]; // бывший недоношенный с ПМВ ≥37: «term infant» по источнику неоднозначно — берём более редкий интервал (S62)
  return p.pnaD <= 30 ? [12, 12] : [8, 12];
}
const furoPma = (p) => p.gaW + (p.gaD + p.pnaD) / 7;
function evalFuro(key, p) {
  const d = S5.furo, meta = d[key], w = [], ref = [];
  const hit = S5_FURO_SAFETY.filter(([k]) => p[k]).map((x) => x[1]);
  const safety = 'Ограничение безопасности (ANMF) действует независимо от выбора РК или ANMF.';
  if (hit.length) return s5Scheme(meta, 'contraindicated', { reason: 'Противопоказано до коррекции: ' + hit.join('; ') + '. ' + safety, warnings: w, reference: ref });
  w.push('Контроль: диурез, масса, Na, K; при длительном курсе — нефрокальциноз. Ототоксичность в сочетании с аминогликозидами; не смешивать с растворами pH <5,5.');
  const [lo, hi] = furoInterval(p), ivl = lo === hi ? lo : [lo, hi];
  w.push(`Интервал считается по текущей ПМВ ${s5Ru(furoPma(p), 1)} нед (ГВ при рождении + возраст), а не по ГВ при рождении (ANMF, S79).`);
  if (p.gaW < 37 && furoPma(p) >= 37) w.push('Бывший недоношенный с ПМВ ≥37 нед: в ANMF не уточнено, какой возраст считать для «term infant 0–30 / >30 суток»; взят более редкий интервал — решение врача (S62).');
  if (p.firstDose === false && p.hoursSincePrev < lo) return s5Scheme(meta, 'blocked', { reason: `Интервал по ANMF не менее ${lo} ч; с предыдущей дозы прошло ${s5Ru(p.hoursSincePrev, 1)} ч. ${key === 'kz' ? 'Интервал РК (3–4 раза в сутки) не отменяет это ограничение безопасности.' : ''}`.trim(), warnings: w, reference: ref });
  if (key === 'kz') {
    ref.push('РК (справочник отделения): диурез <1 мл/кг/ч — 1 мг/кг под контролем диуреза; ВПС — 0,5–1 мг/кг разовая доза 3–4 раза в сутки. Путь введения в записи не указан.');
    if (p.indication === 'other') return s5Scheme(meta, 'not-applicable', { reason: 'В РК (справочник отделения) нет схемы для этого показания.', warnings: w, reference: ref });
    if (p.indication === 'oliguria') {
      if (p.urineMlKgH >= 1) return s5Scheme(meta, 'not-applicable', { reason: `Диурез ${s5Ru(p.urineMlKgH, 2)} мл/кг/ч ≥1: условие схемы РК не выполнено.`, warnings: w, reference: ref });
      return s5Scheme(meta, 'provisional', { reason: 'Путь введения и первоисточник РК не подтверждены (S63).', options: [s5Opt('1 мг/кг разово', 1, 1, p, 'мг', { route: null, intervalH: null })], warnings: w, reference: ref });
    }
    return s5Scheme(meta, 'provisional', { reason: 'Путь введения и первоисточник РК не подтверждены (S63).', options: [s5Opt('0,5–1 мг/кг разово, 3–4 раза в сутки', 0.5, 1, p, 'мг', { route: null, intervalH: [6, 8] })], warnings: w, reference: ref });
  }
  push(w, expiredWarn(meta, 'S64'));
  ref.push('ANMF Furosemide v3.0: 1–2 мг/кг/доза в/в или внутрь; максимум 2 мг/кг/доза в/в; болюс за 2–4 мин, не быстрее 0,5 мг/кг/мин и 4 мг/мин; инфузия 0,05–0,2 мг/кг/ч (до 0,4 мг/кг/ч — только по совету нефролога: в приложении не рассчитывается).');
  const status = 'provisional', reason = 'Срок пересмотра версии ANMF прошёл (S64); интервал считается по текущей ПМВ (S62, S79).';
  if (p.mode === 'infusion') return s5Scheme(meta, status, { reason, options: [s5Opt('инфузия 0,05–0,2 мг/кг/ч', 0.05, 0.2, p, 'мг/ч', { route: 'iv', mode: 'infusion', capPerKg: 0.2 })], warnings: w, reference: ref });
  const o = s5Opt('1–2 мг/кг/доза', 1, 2, p, 'мг', { route: p.route, mode: 'bolus', intervalH: ivl, capPerKg: 2 });
  return s5Scheme(meta, status, { reason, options: [o], warnings: w.concat(p.route === 'oral' ? ['Приём внутрь: форма для перорального приёма в перечне отделения не подтверждена — мл не рассчитываются (S65).'] : []), reference: ref });
}

// ── Иммунорел (иммуноглобулин человека в/в 10 %)
function evalIvig(key, p) {
  const d = S5.ivig, meta = d[key], w = [], ref = [];
  w.push('Скорость инфузии Privigen (0,5/1/2/4 мл/кг/ч, не более 25 мл/ч) к Иммунорелу НЕ переносится: скорость блокируется до инструкции производителя Иммунорела (S66). Учесть объём в суточном балансе жидкости.');
  // G24 (аудит AUD-16): селективный дефицит IgA с антителами к IgA — противопоказание; ответ обязателен
  if (p.igaDeficiencyAntibodies) return s5Scheme(meta, 'contraindicated', { reason: 'Селективный дефицит IgA с антителами к IgA — противопоказание к иммуноглобулину в/в (риск анафилаксии); по независимому аудиту, инструкция Иммунорела в этой сессии не перепроверена. Решение врача, расчёт не выдаётся (G24).' });
  if (p.priorAnaphylaxis) return s5Scheme(meta, 'contraindicated', { reason: 'Анафилаксия или тяжёлая реакция на иммуноглобулин или препараты крови в анамнезе — противопоказание; решение врача, расчёт не выдаётся; действует независимо от выбора РК или ANMF и до проверки согласия (G17).', warnings: w, reference: ref });
  if (!p.consentObtained) return s5Scheme(meta, 'blocked', { reason: 'Информированное согласие не подтверждено (требуется по РК).', warnings: w, reference: ref });
  if (!p.ivigIndicationConfirmed) return s5Scheme(meta, 'blocked', { reason: 'Показание к IVIG при ГБН врачом не подтверждено (S83).', requiresDoctorDecision: true, warnings: w, reference: ref });
  if (p.doseNumber > 1 && !p.repeatNeeded) return s5Scheme(meta, 'blocked', { reason: 'Клиническая необходимость повторного введения врачом не подтверждена (S83).', requiresDoctorDecision: true, warnings: w, reference: ref });
  if (key === 'kz') {
    ref.push('РК (ГБН): 0,5–1,0 г/кг (в среднем 0,8 г/кг); повтор при необходимости через 12 ч; в первые 3 суток жизни.');
    if (p.pnaD >= 3) return s5Scheme(meta, 'blocked', { reason: `РК: «в первые 3 суток»; возраст ${p.pnaD} сут (завершённые сутки жизни) — расчёт не выдаётся, решение врача (S67).`, warnings: w, reference: ref });
    if (p.doseNumber > 2) return s5Scheme(meta, 'blocked', { reason: 'РК: описан один повтор; третья доза источником не описана.', warnings: w, reference: ref });
    if (p.doseNumber > 1 && p.hoursSincePrev < 12) return s5Scheme(meta, 'blocked', { reason: `РК: повтор через 12 ч; прошло ${s5Ru(p.hoursSincePrev, 1)} ч.`, warnings: w, reference: ref });
    return s5Scheme(meta, 'ok', { options: [s5Opt('0,5–1,0 г/кг (в среднем 0,8 г/кг)', 0.5, 1.0, p, 'г', { route: 'iv', intervalH: p.doseNumber === 1 ? null : [12, 12], standardPerKg: 0.8 })], warnings: w.concat(p.givenGKg24h > 0 ? [`Введено за 24 ч: ${s5Ru(p.givenGKg24h, 2)} г/кг; суммарную дозу оценивает врач (РК суточного максимума не задаёт, S83).`] : []), reference: ref });
  }
  ref.push('Схема ГБН (справочник отделения, aIvig): 1 г/кг (0,5–1,5), повтор через 12–24 ч; максимум 2 г/кг/сут.');
  if (p.doseNumber > 2) return s5Scheme(meta, 'blocked', { reason: 'Схема описывает один повтор; третья доза не описана.', warnings: w, reference: ref });
  if (p.doseNumber > 1 && p.hoursSincePrev < 12) return s5Scheme(meta, 'blocked', { reason: `Повтор через 12–24 ч; прошло ${s5Ru(p.hoursSincePrev, 1)} ч.`, warnings: w, reference: ref });
  const room = 2 - p.givenGKg24h;
  if (room < 0.5 - 1e-9) return s5Scheme(meta, 'blocked', { reason: `За 24 ч введено ${s5Ru(p.givenGKg24h, 2)} г/кг; остаток до максимума 2 г/кг/сут — ${s5Ru(Math.max(room, 0), 2)} г/кг, меньше минимальной дозы 0,5 г/кг: расчёт не выдаётся (S83).`, requiresDoctorDecision: true, warnings: w, reference: ref });
  return s5Scheme(meta, 'provisional', { reason: 'Источник — монография на Privigen и запись справочника; для Иммунорела схема не перепроверена (S66).', options: [s5Opt('1 г/кг (0,5–1,5)', 0.5, Math.min(1.5, room), p, 'г', { route: 'iv', intervalH: p.doseNumber === 1 ? null : [12, 24], standardPerKg: 1, dayCapPerKg: 2, givenGKg24h: p.givenGKg24h })], warnings: w, reference: ref });
}

// ── Амфолип (липидный комплекс амфотерицина B)
function evalAmphol(key, p) {
  const d = S5.amphol, meta = d[key], w = [], ref = [];
  w.push('Существует несколько форм амфотерицина B (конвенциональный, липосомальный, липидный комплекс, коллоидная дисперсия): путаница форм приводила к смертельной передозировке и недостаточному лечению. Данные одной формы на другую не переносятся.');
  if (!p.formLipidComplex) return s5Scheme(meta, 'blocked', { reason: 'Врач не подтвердил, что препарат — именно липидный комплекс (Амфолип): расчёт не выдаётся.', warnings: w, reference: ref });
  if (!p.ampIndicationConfirmed) return s5Scheme(meta, 'blocked', { reason: 'Показание к липидной форме амфотерицина B врачом не подтверждено (S84).', requiresDoctorDecision: true, warnings: w, reference: ref });
  if (p.candidiasisSite === 'urinary') return s5Scheme(meta, 'blocked', { reason: 'Поражение мочевыводящих путей: IDSA отдельно предупреждает, что липидные формы амфотерицина B плохо проникают в мочевыводящие пути; расчёт не выдаётся, выбор — за врачом (S84).', requiresDoctorDecision: true, warnings: w, reference: ref });
  if (!p.renalFunctionChecked) return s5Scheme(meta, 'blocked', { reason: 'Функция почек не оценена: расчёт не выдаётся; коррекцию доз приложение не придумывает (S84).', requiresDoctorDecision: true, warnings: w, reference: ref });
  if (!p.monitoringPlanned) return s5Scheme(meta, 'blocked', { reason: 'План мониторинга (почки, электролиты, печень) не подтверждён (S84).', requiresDoctorDecision: true, warnings: w, reference: ref });
  if (key === 'kz') return s5Scheme(null, 'nodata', { reason: 'В справочнике отделения и протоколах РК схемы липидного комплекса для новорождённых нет.', src: KZ_NONE });
  if (key === 'anmf') {
    ref.push('ANMF: есть монографии на конвенциональную (0,5–1 мг/кг/сут, только глюкоза 5 %, 2–6 ч) и липосомальную (3 мг/кг/сут, до 7; 1 мг/мл в глюкозе 5 %, 60 мин) формы — они к Амфолипу НЕ применяются и не используются в расчёте (S68).');
    return s5Scheme(meta, 'nodata', { reason: 'Монографии ANMF на липидный комплекс нет.', warnings: w, reference: ref });
  }
  ref.push('Разведение, растворитель и скорость инфузии липидного комплекса источниками отделения не подтверждены: берутся только из инструкции производителя Амфолипа (S69).');
  return s5Scheme(meta, 'provisional', { reason: 'Альтернативная схема IDSA: у новорождённых препарат выбора — конвенциональный амфотерицин B (1 мг/кг) или флуконазол (12 мг/кг); решение врача.', options: [s5Opt('3–5 мг/кг 1 раз в сутки (липидные формы, IDSA)', 3, 5, p, 'мг', { route: 'iv', intervalH: 24 })], warnings: w, reference: ref });
}

// ── ганцикловир
function evalGanc(key, p) {
  const d = S5.ganc, meta = d[key], w = [], ref = [];
  const safety = 'Ограничение безопасности (ANMF) действует независимо от выбора РК или ANMF.';
  const hit = [];
  if (p.anc < 0.5) hit.push(`ANC ${s5Ru(p.anc, 2)} ×10⁹/л <0,5`);
  if (p.hbGL < 80) hit.push(`гемоглобин ${s5Ru(p.hbGL, 0)} г/л <80`);
  if (p.hypersensitivity) hit.push('гиперчувствительность к ганцикловиру, валганцикловиру, ацикловиру или валацикловиру');
  if (hit.length) return s5Scheme(meta, 'contraindicated', { reason: 'Противопоказание ANMF: ' + hit.join('; ') + '. ' + safety, warnings: w, reference: ref });
  if (p.cmvForm === 'severePostnatal') return s5Scheme(meta, 'blocked', { reason: 'Тяжёлая постнатальная ЦМВ-инфекция у глубоко недоношенных выделена в КП РК отдельно и требует мультидисциплинарного консилиума; критерии лечения врождённой ЦМВ-инфекции (ГВ, масса при рождении, симптомная форма) на неё не распространяются. Расчёт не выдаётся (S88).', requiresDoctorDecision: true, warnings: w, reference: ref });
  if (p.courseDays > p.pnaD) return s5Scheme(meta, 'blocked', { reason: `Невозможная хронология: дней курса (${p.courseDays}) больше возраста ребёнка (${p.pnaD} сут жизни). Проверьте ввод; расчёт не выдаётся (S95).`, requiresDoctorDecision: true, warnings: w, reference: ref });
  const gb = [];
  if (!p.symptomatic) gb.push('симптомная врождённая ЦМВ-инфекция не подтверждена');
  if (!p.cmvIndicationConfirmed) gb.push('показание к противовирусной терапии не подтверждено врачом');
  if (!p.cmvSeverityConfirmed) gb.push('тяжесть ЦМВ-заболевания не подтверждена');
  if (!p.renalFunctionNormal) gb.push('функция почек не подтверждена как нормальная — коррекцию дозы при почечной недостаточности приложение не придумывает');
  if (!p.liverChecked) gb.push('печёночный статус не оценён');
  if (!p.cbcCurrentConfirmed) gb.push(`актуальность ОАК (${s5Ru(p.cbcHoursAgo, 0)} ч назад) врачом не подтверждена`);
  if (!p.previousDosesChecked) gb.push('предыдущие дозы ганцикловира не сверены');
  if (gb.length) return s5Scheme(meta, 'blocked', { reason: 'Расчёт не выдаётся: ' + gb.join('; ') + ' (S77).', requiresDoctorDecision: true, warnings: w, reference: ref });
  { const lim = key === 'kz' ? 50 : 25, srcN = key === 'kz' ? 'КП РК' : 'ANMF';
    if (p.platelets < lim) return s5Scheme(meta, 'blocked', { reason: `Тромбоциты ${s5Ru(p.platelets, 0)} ×10⁹/л <${lim}: порог ${srcN} (пороги РК <50 и ANMF <25 не смешиваются); решение врача, в том числе при тромбоцитопении, обусловленной ЦМВ (G8). ${safety}`, requiresDoctorDecision: true, warnings: w, reference: ref }); }
  w.push('Цитотоксичен, высокий риск: готовит только аптека, на отделении не манипулировать; конечная концентрация не выше 10 мг/мл; инфузия 60 мин, лучше центральный доступ; не вводить с другими препаратами; совместимые растворы — глюкоза 5 %, NaCl 0,9 %.');
  w.push(`ОАК давностью ${s5Ru(p.cbcHoursAgo, 0)} ч; мониторинг ANMF: ОАК еженедельно ×6 нед, на 8-й неделе, затем ежемесячно; печёночные пробы ежемесячно; функция почек. Нейтропения (не из-за ЦМВ): отложить до ANC >0,75 и возобновить в половинной дозе.`);
  ref.push('Валганцикловир (РК — 16 мг/кг 2 раза в сутки после курса в/в) — отдельный препарат; в этом расчёте не участвует.');
  if (key === 'kz') {
    ref.push('КП МЗ РК 2023: терапию симптомной среднетяжёлой и тяжёлой врождённой ЦМВ-инфекции начинают в первые 30 суток жизни (S95).');
    { const startAge = p.pnaD - p.courseDays; // возраст начала курса; продолжение (courseDays > 0) отделено от начала
      if (startAge > 30) return s5Scheme(meta, 'blocked', { reason: p.courseDays === 0 ? `Начало курса в возрасте ${p.pnaD} сут: КП РК ограничивает начало терапии первыми 30 сутками жизни; позднее начало — отдельное решение врача, стандартный расчёт не выдаётся (S95).` : `Курс начат около ${startAge} сут жизни (возраст ${p.pnaD} сут минус ${p.courseDays} сут курса): КП РК ограничивает начало терапии первыми 30 сутками; позднее начало — отдельное решение врача, продолжение стандартным расчётом не выдаётся (S95).`, requiresDoctorDecision: true, warnings: w, reference: ref }); }
    ref.push('РК: 6 мг/кг 2 раза в сутки в/в, желательно не более 21 дня; лечат при ГВ >32 нед, массе при рождении >1800 г и симптомной форме врождённой ЦМВ-инфекции. Тяжёлая постнатальная ЦМВ у глубоко недоношенных — отдельное состояние (консилиум).');
    w.push('Критерий отбора по КП РК — масса при рождении >1800 г; для расчёта дозы в приложении берётся текущая масса. Какую массу брать для дозы, решает врач (в КП РК не перепроверено).');
    if (p.gaW <= 32 || p.birthKg <= 1.8) return s5Scheme(meta, 'not-applicable', { reason: 'Условие схемы РК не выполнено: нужны ГВ >32 нед, масса при рождении >1800 г и симптомная форма врождённой ЦМВ-инфекции.', warnings: w, reference: ref });
    if (p.courseDays > 21) w.push(`Проведено ${p.courseDays} сут в/в: РК — «желательно не более 21 дня»; продолжение — решение врача.`);
    return s5Scheme(meta, 'provisional', { reason: 'Первоисточник РК не перепроверен (S70).', options: [s5Opt('6 мг/кг каждые 12 ч в/в', 6, 6, p, 'мг', { route: 'iv', intervalH: 12, infusionMin: 60 })], warnings: w, reference: ref });
  }
  push(w, expiredWarn(meta, 'S71'));
  if (p.courseDays > 42) w.push(`Проведено ${p.courseDays} сут: ANMF — в/в обычно не более 6 недель; продолжение — решение врача.`);
  return s5Scheme(meta, 'provisional', { reason: 'Срок пересмотра версии ANMF прошёл (S71).', options: [s5Opt('6 мг/кг каждые 12 ч в/в', 6, 6, p, 'мг', { route: 'iv', intervalH: 12, infusionMin: 60 })], warnings: w, reference: ref });
}

// ── офтальмологические и остальные
function evalMydr(key, p) {
  const meta = S5.mydr[key];
  const ref = ['Мидримакс в перечне отделения крепче растворов, рекомендуемых новорождённым: фенилэфрин 5 % (в 2 раза выше 2,5 %), тропикамид 0,8 % (в 1,6 раза выше 0,5 %); инструкция Мидримакса описывает дозы для взрослых и детей старше 12 лет.'];
  if (!p.ophthalmologistOrder) return s5Scheme(meta, 'blocked', { reason: 'Назначение и порядок закапывания — за офтальмологом; назначение не подтверждено.', reference: ref });
  if (key === 'kz') return s5Scheme(meta, 'conflict', { reason: 'РК описывает «фиксированную комбинацию»: по 1 капле в каждый глаз трижды с интервалом 15 мин за 40 мин до осмотра, но в тексте — капли 2,5 % и 0,5 %. Препарат отделения крепче: фенилэфрин 5 % (в 2 раза выше 2,5 %), тропикамид 0,8 % (в 1,6 раза выше 0,5 %); расхождение концентраций не разрешено, число капель не выдаётся; возрастные ограничения — по инструкции конкретного препарата (S72).', reference: ref });
  return s5Scheme(meta, 'blocked', { reason: 'Схема (фенилэфрин 2,5 % + тропикамид 0,5 %, 1 капля каждого с интервалом 5 мин за 60 мин до осмотра, не более 4 капель, прижать слёзный мешок на 60 с) относится к растворам другой концентрации: на Мидримакс не переносится (S72).', reference: ref });
}
function evalRani(key, p) {
  const meta = S5.rani[key], w = ['Вводит только офтальмолог интравитреально; доза не зависит от массы.'];
  if (!p.ophthalmologistOrder) return s5Scheme(meta, 'blocked', { reason: 'Назначение офтальмолога не подтверждено.', warnings: w });
  if (key === 'kz') return s5Scheme(meta, 'provisional', { reason: 'Первоисточник РК не перепроверен (S73). Объём в приложении не выдаётся: ранибизумаб вводит офтальмолог интравитреально специализированным высокоточным оборудованием; приготовление и отмеривание — вне приложения (универсальный минимум 0,1 мл к интравитреальному введению не применяется) (S92).', options: [s5Abs('0,2 мг (0,02 мл) интравитреально, 1–3 инъекции', 0.2, 0.2, 'мг', { route: 'intravitreal' })], warnings: w });
  return s5Scheme(meta, 'provisional', { reason: 'Первоисточник не перепроверен (S73); объём не выдаётся.', options: [s5Abs('0,12–0,2 мг интравитреально, повтор через 28 дней при необходимости', 0.12, 0.2, 'мг', { route: 'intravitreal', intervalH: 672 })], warnings: w });
}
function evalBud(key, p) {
  const meta = S5.bud[key], w = ['Глаза закрыть маской при ингаляции; не более 14 дней.'];
  if (p.hypersensitivity) return s5Scheme(meta, 'contraindicated', { reason: 'Гиперчувствительность к будесониду или вспомогательным веществам — противопоказание; проверка действует независимо от выбора РК или ANMF и до проверки наличия схемы (G16).', src: meta ? undefined : KZ_NONE, warnings: w });
  if (key === 'kz') return s5Scheme(null, 'nodata', { reason: 'В протоколах РК и справочнике отделения схемы будесонида для новорождённых нет.', src: KZ_NONE });
  if (!p.cldConfirmed) return s5Scheme(meta, 'not-applicable', { reason: 'Схема — для хронического заболевания лёгких; диагноз врачом не подтверждён.', warnings: w });
  if (p.courseDay > 14) return s5Scheme(meta, 'blocked', { reason: `День курса ${p.courseDay}: источник — до 14 дней; продолжение за врачом.`, warnings: w });
  return s5Scheme(meta, 'provisional', { reason: 'Источник — запись справочника (aBud), первоисточник не перепроверен (S74).', options: [s5Abs('500 мкг (0,5 мг) 2 раза в сутки небулайзером; максимум 600 мкг на ингаляцию', 0.5, 0.5, 'мг', { route: 'inhaled', intervalH: 12, maxMg: 0.6 })], warnings: w });
}
function evalLevo() { const m = S5.levo; void m; return s5Scheme(null, 'nodata', { reason: 'Дозы для новорождённых в найденных протоколах РК и ANMF нет; назначает офтальмолог.', src: KZ_NONE }); }
function evalMetoc(key, p) {
  if (key === 'kz') return s5Scheme(null, 'nodata', { reason: 'В протоколах РК метоклопрамида для новорождённых нет.', src: KZ_NONE });
  if (p.pnaD < 365) return s5Scheme(S5.metoc.anmf, 'contraindicated', { reason: 'EMA (2013): детям до 1 года метоклопрамид не применять. Расчёт не выполняется.', reference: ['У детей старше 1 года — максимум 0,5 мг/кг/сут, не более 5 дней (EMA); в этом приложении не рассчитывается.'] });
  return s5Scheme(S5.metoc.anmf, 'nodata', { reason: 'Приложение предназначено для новорождённых; дозы старше 1 года не рассчитываются.' });
}
const evalEtam = () => s5Scheme(null, 'nodata', { reason: 'В найденных протоколах РК для новорождённых и в ANMF дозы этамзилата нет.', src: KZ_NONE });

// ── план
const S5_EVAL = {
  vitk: evalVitk, vitalip: evalVitalip, vite: evalVite, iron: evalIron, furo: evalFuro, ivig: evalIvig, amphol: evalAmphol, ganc: evalGanc,
  mydr: evalMydr, rani: evalRani, levo: evalLevo, bud: evalBud, metoc: evalMetoc, etam: evalEtam,
};
function s5Plan(id, p) {
  const drug = S5[id]; if (!drug) throw new Error('неизвестный препарат');
  const chk = s5Check(id, p);
  const base = { drug: id, name: drug.name, clinicalReady: false, status: S5_STATUS, errors: chk.errors, missing: chk.missing };
  const keys = s5Keys(id);
  if (chk.errors.length || chk.missing.length) {
    const reason = chk.errors.length ? 'входные данные неверны: ' + chk.errors.join('; ') : 'не заполнено: ' + chk.missing.join(', ') + ' — расчёта нет';
    const schemes = {}; for (const k of keys) schemes[k] = s5Fin({ src: null, status: 'none', reason });
    return { ...base, inputStatus: chk.errors.length ? 'invalid' : 'incomplete', schemes };
  }
  const schemes = {}; for (const k of keys) schemes[k] = S5_EVAL[id](k, p);
  return { ...base, inputStatus: 'ok', schemes };
}

// подтверждение формы и концентрации по инструкции конкретного препарата (S85): флаг conc.ok справочника — не подтверждение
const S5_CONF_UNIT = { MgMl: 'мг/мл', GMl: 'г/мл', IU: 'ЕД в капсуле' };
// S85/S93 (v1.3): числовое совпадение необходимо, но недостаточно — нужны ещё описание формы и подтверждённое по инструкции число, равное используемому в расчёте (допуска нет, значение не подставляется)
// v1.3.1 (S93): подтверждение — структурное, а не произвольный текст. Препарат отождествляется выбранным кодом продукта из реестра кода и кодом формы;
// производитель и источник записываются как обязательные поля. Код производителя проверить программно нельзя — он только фиксируется для врача/фармацевта.
const S5_PRODUCTS = {
  vitk: { code: 'amri-k', form: 'solution-ampoule', name: 'Амри-К, р-р 10 мг/мл, амп.' },
  vitalip: { code: 'vitalipid-n-infant', form: 'emulsion-ampoule', name: 'Виталипид Н детский, эмульсия' },
  vite: { code: 'vitamin-e-capsule', form: 'capsule', name: 'Витамин Е, капсулы' },
  iron: { code: 'ferrovit-c', form: 'drops', name: 'Ферровит-С, капли' },
  furo: { code: 'furosemide-1pct', form: 'solution-ampoule', name: 'Фуросемид 1 %, амп.' },
  ivig: { code: 'immunorel-10pct', form: 'solution-vial', name: 'Иммунорел 10 %, флакон' },
  amphol: { code: 'ampholip', form: 'concentrate-vial', name: 'Амфолип, концентрат' },
  ganc: { code: 'ganvir-pharmacy-solution', form: 'solution-pharmacy', name: 'Ганвир, раствор аптеки' },
  bud: { code: 'pulmicort-suspension', form: 'suspension-inhalation', name: 'Пульмикорт, суспензия для ингаляций' },
};
const S5_SOURCE_TYPES = ['instruction', 'pharmacy-label', 'manufacturer-spec'];
const s5Confirm = (o, key, used, id) => {
  if (o.stockConfirmed !== true) return 'форма и концентрация не подтверждены по инструкции конкретного препарата: нужен stockConfirmed:true и структурные сведения (stockProduct, stockFormCode, stockManufacturer, stockSourceType, stockSource, число концентрации); флаг справочника не равен проверенной инструкции — объём остаётся заблокированным (S85)';
  const pr = S5_PRODUCTS[id];
  if (!pr) return 'для препарата в реестре кода нет описания продукта: объём не считается (S93)';
  if (o.stockProduct !== pr.code) return `продукт не подтверждён: stockProduct должен быть «${pr.code}» (${pr.name}); произвольный текст не принимается как подтверждение идентичности препарата (S93)`;
  if (o.stockFormCode !== pr.form) return `форма не подтверждена: stockFormCode должен быть «${pr.form}» для этого продукта (S93)`;
  if (!(typeof o.stockManufacturer === 'string' && o.stockManufacturer.trim().length >= 2)) return 'не указан производитель конкретного препарата отделения (stockManufacturer): программа его не проверяет, но без записи подтверждение неполное (S93)';
  if (!S5_SOURCE_TYPES.includes(o.stockSourceType)) return 'не указан тип источника подтверждения (stockSourceType: instruction | pharmacy-label | manufacturer-spec) (S93)';
  if (!(typeof o.stockSource === 'string' && o.stockSource.trim().length >= 3)) return 'не указан источник подтверждения (stockSource: документ, серия/дата, кто подтвердил) (S93)';
  const f = 'stockConfirmed' + key, v = o[f], u = S5_CONF_UNIT[key];
  if (!(typeof v === 'number' && Number.isFinite(v) && v > 0)) return `не введена концентрация, подтверждённая по инструкции (${f}, ${u}): число, равное используемой в расчёте; значение не подставляется автоматически (S93)`;
  if (v !== used) return `подтверждённая по инструкции концентрация ${s5Ru(v, 4)} ${u} не совпадает с используемой в расчёте ${s5Ru(used, 4)} ${u}: допуска нет, значение автоматически не меняется (S93)`;
  return null;
};
// G22: подтверждение продукта и формы без числа концентрации (доза задана в мл готового препарата)
const s5ConfirmProduct = (o, id) => {
  if (o.stockConfirmed !== true) return 'продукт и форма не подтверждены по инструкции конкретного препарата: нужен stockConfirmed:true и структурные сведения (stockProduct, stockFormCode, stockManufacturer, stockSourceType, stockSource); детская и взрослая формы различаются — объём не выдаётся (S85, S93, G22)';
  const pr = S5_PRODUCTS[id];
  if (o.stockProduct !== pr.code) return `продукт не подтверждён: stockProduct должен быть «${pr.code}» (${pr.name}) (S93, G22)`;
  if (o.stockFormCode !== pr.form) return `форма не подтверждена: stockFormCode должен быть «${pr.form}» (S93, G22)`;
  if (!(typeof o.stockManufacturer === 'string' && o.stockManufacturer.trim().length >= 2)) return 'не указан производитель конкретного препарата отделения (stockManufacturer) (S93, G22)';
  if (!S5_SOURCE_TYPES.includes(o.stockSourceType)) return 'не указан тип источника подтверждения (stockSourceType: instruction | pharmacy-label | manufacturer-spec) (S93, G22)';
  if (!(typeof o.stockSource === 'string' && o.stockSource.trim().length >= 3)) return 'не указан источник подтверждения (stockSource: документ, серия/дата, кто подтвердил) (S93, G22)';
  return null;
};
const S5_FLUID_DRUGS = ['ganc', 'iron', 'ivig', 'amphol'];
// ── приготовление и объём: доза dose — в единице выбранного варианта схемы (мг, мл, г, ЕД, мг Fe); один путь расчёта
function s5Prep(id, dose, o) {
  const drug = S5[id]; if (!drug) throw new Error('неизвестный препарат');
  o = o || {};
  const B = (blocked, extra) => ({ clinicalReady: false, blocked, ...extra });
  if (!o.patient || !o.scheme) return B('нет клинического контекста: нужны пациент (все входные данные) и выбранная схема источника');
  if (!s5Keys(id).includes(o.scheme)) return B('неизвестная схема источника: ' + s5Keys(id).join(', '));
  if (!s5Pos(dose)) return B('доза должна быть положительным конечным числом');
  const plan = s5Plan(id, o.patient);
  if (plan.inputStatus !== 'ok') return B('входные данные пациента не прошли проверку или не заполнены: ' + plan.errors.concat(plan.missing).join('; '));
  const sc = plan.schemes[o.scheme];
  if (!['ok', 'provisional', 'ambiguous'].includes(sc.status)) return B(`схема источника не выбрана (${sc.status}): ${sc.reason || ''} — объём не рассчитывается`);
  if (!sc.options.length) return B('в схеме нет варианта дозы');
  if (['mydr', 'levo', 'etam', 'metoc'].includes(id)) return B('для этого препарата объём не рассчитывается (капли или нет данных)');
  const idx = o.optionIndex === undefined ? (sc.options.length === 1 ? 0 : -1) : o.optionIndex;
  if (idx < 0) return B('в схеме несколько вариантов: нужен явный выбор (optionIndex)');
  const opt = sc.options[idx]; if (!opt) return B('неверный номер варианта схемы');
  const P = o.patient;
  // границы варианта: допуск 1 % только вниз
  if (dose < opt.lo * 0.99 - 1e-9) return B(`доза ${s5Ru(dose, 3)} ${opt.unit} ниже варианта схемы (${s5Ru(opt.lo, 3)}–${s5Ru(opt.hi, 3)} ${opt.unit}; допуск 1 % вниз)`);
  if (dose > opt.hi + 1e-9) return B(`доза ${s5Ru(dose, 3)} ${opt.unit} превышает максимум варианта схемы (${s5Ru(opt.hi, 3)} ${opt.unit}): допуск 1 % действует только вниз`);
  if (o.route !== undefined && opt.route && o.route !== opt.route) return B(`путь приготовления (${o.route}) не совпадает с путём варианта схемы (${opt.route}): автоматический перевод между путями введения не выполняется (S80)`);
  if (o.route !== undefined && P.route !== undefined && o.route !== P.route) return B(`путь приготовления (${o.route}) не совпадает с путём в плане (${P.route}): автоматический перевод между путями введения не выполняется (S80)`);
  const perKg = P.kg ? dose / P.kg : null;
  if (opt.maxMg !== undefined && dose > opt.maxMg + 1e-9) return B(`доза превышает максимум ${s5Ru(opt.maxMg, 3)} мг`);
  if (opt.maxMl !== undefined && dose > opt.maxMl + 1e-9) return B(`объём превышает максимум ${s5Ru(opt.maxMl, 3)} мл`);
  if (opt.capDayPerKg && perKg > opt.capDayPerKg + 1e-9) return B(`суточная доза ${s5Ru(perKg, 2)} ${opt.unit}/кг превышает максимум ${opt.capDayPerKg}`);
  const fin = (x) => {
    for (const k of ['volumeMl', 'rateMlH', 'drawMl', 'capsules']) if (x[k] !== undefined && !(Number.isFinite(x[k]) && x[k] > 0)) return B(`результат не конечен (${k}): расчёт отклонён`);
    if (x.volumeMl !== undefined && x.volumeMl < S5_MIN_ML - 1e-9) return B(`объём ${x.volumeMl.toFixed(4)} мл меньше ${String(S5_MIN_ML).replace('.', ',')} мл: точно отмерить нельзя; нужна другая концентрация или разведение`);
    if (x.rateMlH !== undefined && x.rateMlH < S5_MIN_RATE_ML_H - 1e-9) return B(`скорость ${x.rateMlH.toFixed(3)} мл/ч ниже шага дозатора`);
    if (x.volumeMl !== undefined || x.rateMlH !== undefined) { // предельный объём (S78): подтверждённый врачом бюджет жидкости, мл/кг/сут
      const bud = o.fluidBudgetMlKgDay;
      if (S5_FLUID_DRUGS.includes(id) && bud === undefined) return B('не введён доступный остаток жидкости после учёта других назначенных инфузий, мл/кг/сут (fluidBudgetMlKgDay; не общий суточный объём): без него предельный объём не проверить, расчёт не выдаётся (S78)');
      if (bud !== undefined) {
        if (!(typeof bud === 'number' && Number.isFinite(bud) && bud > 0 && bud <= 300)) return B('доступный остаток жидкости: число больше 0 и не более 300 мл/кг/сут (технический предел ввода, S87)');
        const per = Array.isArray(opt.intervalH) ? Math.min(...opt.intervalH) : opt.intervalH;
        const dailyMl = opt.mode === 'infusion' && x.rateMlH !== undefined ? x.rateMlH * 24 : (x.volumeMl || 0) * (per > 0 ? 24 / per : 1);
        if (P.kg && dailyMl / P.kg > bud + 1e-9) return B(`суточный объём ${s5Ru(dailyMl / P.kg, 1)} мл/кг больше доступного остатка жидкости ${s5Ru(bud, 0)} мл/кг/сут (после других инфузий): проверьте концентрацию и дозу (S78)`);
        x.dailyMlKg = dailyMl / P.kg;
      }
    }
    return { clinicalReady: false, provisional: sc.status === 'provisional' || undefined, confirmedSource: o.stockSource ? o.stockSource.trim() : undefined, confirmedProduct: o.stockProduct ? { code: o.stockProduct, form: o.stockFormCode, manufacturer: o.stockManufacturer, sourceType: o.stockSourceType } : undefined, scheme: o.scheme, option: opt.label, dose, unit: opt.unit, ...x, warnings: (x.warnings || []).concat(sc.status === 'provisional' ? ['Схема предварительная: ' + (sc.reason || 'см. причину в схеме')] : []) };
  };
  const stock = drug.stock;
  const needStock = () => (stock && stock.ok ? (stock.gMl ? s5Confirm(o, 'GMl', stock.gMl, id) : s5Confirm(o, 'MgMl', stock.mgMl, id)) : 'концентрация препарата отделения не подтверждена');
  if (id === 'vitk') {
    if (o.formConfirmed !== true) return B('лекарственная форма Амри-К (10 мг/мл) не подтверждена как пригодная для схемы источника: ANMF описывает Konakion MM Paediatric (S50) — врач или фармацевт подтверждает форму (formConfirmed)');
    const m = needStock(); if (m) return B(m);
    if (o.scheme === 'kz' && opt.route === null) return B('путь введения в схеме РК не указан: объём не рассчитывается (S51)');
    if (opt.route === 'iv') {
      if (!['glucose5', 'nacl09'].includes(o.diluent)) return B('в/в введение: укажите растворитель (glucose5 или nacl09) — разведение 0,2 мл + 1,8 мл = 1 мг/мл по ANMF');
      if (opt.maxMg !== undefined && dose > opt.maxMg + 1e-9) return B('в/в доза выше 1 мг');
      if (dose > 2) return B('в приготовленных 2 мл (1 мг/мл) помещается не более 2 мг');
      const vol = dose / 1;
      return fin({ volumeMl: vol, drawMl: vol, standardSolution: { recipe: '0,2 мл Амри-К (10 мг/мл) + 1,8 мл растворителя = 2 мл раствора 1 мг/мл', concentrateMl: 0.2, totalMl: 2, concMgMl: 1 }, diluent: o.diluent, minInjectionMin: dose / 1, maxRateMlH: 60, warnings: ['Медленно, не быстрее 1 мг/мин, в присутствии врача; быстрое введение — риск тяжёлой гиперчувствительности.'] });
    }
    return fin({ volumeMl: dose / stock.mgMl, stockMgMl: stock.mgMl, warnings: ['Только в/м.'] });
  }
  if (id === 'vitalip') { const m = s5ConfirmProduct(o, id); if (m) return B(m); } // G22 (аудит AUD-08): доза в мл, концентрация не нужна, но продукт и форму подтверждают структурно (S85/S93)
  if (id === 'vitalip') return fin({ volumeMl: dose, tocopherolMg: dose * 0.64, warnings: ['Добавить в липидную эмульсию; объём входит в расчёт ПП только через лист назначений после подтверждения врача.'] });
  if (id === 'vite') {
    const ci = o.capsuleIU, conf = o.capsuleConfirmed === true;
    if (!(s5Pos(ci) && conf)) return B('содержание витамина Е в капсуле отделения не подтверждено (укажите capsuleIU в ЕД и capsuleConfirmed): число капсул не рассчитывается (S59)');
    const cm = s5Confirm(o, 'IU', ci, id); if (cm) return B(cm);
    const n = dose / ci;
    if (Math.abs(n - Math.round(n)) > 0.01 * n || Math.round(n) < 1) return B(`дозе ${s5Ru(dose, 1)} ЕД соответствует ${s5Ru(n, 2)} капсулы: доли капсулы не считаются; нужна жидкая форма или другое содержание`);
    const cnt = Math.round(n), actual = cnt * ci; // после округления фактическая доза проверяется заново (S82)
    if (actual > opt.hi + 1e-9) return B(`после округления до ${cnt} капсул фактическая доза ${s5Ru(actual, 2)} ЕД превышает максимум варианта схемы ${s5Ru(opt.hi, 2)} ЕД: вверх не округляется (S82)`);
    if (actual < opt.lo * 0.99 - 1e-9) return B(`после округления до ${cnt} капсул фактическая доза ${s5Ru(actual, 2)} ЕД ниже варианта схемы (S82)`);
    if (opt.capDayPerKg && actual / P.kg > opt.capDayPerKg + 1e-9) return B(`фактическая суточная доза ${s5Ru(actual / P.kg, 2)} ЕД/кг после округления превышает максимум ${opt.capDayPerKg} ЕД/кг (S82)`);
    return fin({ capsules: cnt, capsuleIU: ci, actualDose: actual, warnings: ['Единицы ЕД и мг не смешивать.'] });
  }
  if (id === 'iron') {
    if (!(s5Pos(o.ironMgPerMl) && o.contentConfirmed === true)) return B('содержание элементарного железа в 1 мл препарата не подтверждено (укажите ironMgPerMl и contentConfirmed по упаковке): мл не рассчитывается (S60)');
    { const cm = s5Confirm(o, 'MgMl', o.ironMgPerMl, id); if (cm) return B(cm); }
    if (P.dietIronMgKgDay > 0 && P.kg) { // итоговая выбранная доза + питание: трактовка суммарного максимума не разрешена (S94)
      const tot = dose / P.kg + P.dietIronMgKgDay;
      if (opt.capDayPerKg && tot > opt.capDayPerKg + 1e-9) return B(`выбранная доза ${s5Ru(dose / P.kg, 2)} мг Fe/кг/сут + питание ${s5Ru(P.dietIronMgKgDay, 1)} = ${s5Ru(tot, 2)} мг/кг/сут превышает максимум ANMF ${opt.capDayPerKg}: считается ли максимум суммарным, не решено — решение врача, объём не выдаётся (S94)`);
    }
    return fin({ volumeMl: dose / o.ironMgPerMl, ironMgPerMl: o.ironMgPerMl, warnings: ['Доза — по элементарному железу.'] });
  }
  if (id === 'furo') {
    // путь введения: плана (P.route), варианта схемы и приготовления должны совпадать; перевод между путями не выполняется (S80)
    if (P.route !== 'iv') return B('для фуросемида рассчитывается только в/в при пути «в/в» в плане; приём внутрь не пересчитывается в в/в, форма для приёма внутрь в перечне не подтверждена (S65, S80)');
    if (o.route !== 'iv') return B('путь приготовления должен быть явно указан: route:"iv" (совпадает с планом); автоматический перевод между путями не выполняется (S80)');
    if (opt.mode === 'infusion' && P.mode !== 'infusion') return B('режим варианта (инфузия) не совпадает с режимом в плане (S80)');
    if (opt.mode !== 'infusion' && P.mode === 'infusion') return B('режим плана — инфузия: болюсное приготовление не выполняется (S80)');
    const m = needStock(); if (m) return B(m);
    if (opt.mode === 'infusion') { // dose — мг/ч
      const perKgH = dose / P.kg, strength = o.strength === 'double' ? 1 : o.strength === 'single' ? 0.5 : null;
      if (!strength) return B('инфузия: выберите крепость раствора — single (0,5 мг/кг/мл) или double (1 мг/кг/мл) по ANMF');
      const stockMl = P.kg * strength;
      if (stockMl > 10 + 1e-9) return B('по ANMF в шприце не более 10 мл раствора: при такой массе выбранная крепость не готовится');
      return fin({ rateMlH: dose / (strength * P.kg), perKgH, standardSolution: { recipe: `${s5Ru(stockMl, 2)} мл фуросемида 10 мг/мл + растворитель до 10 мл (${strength} мг/кг/мл)`, concentrateMl: stockMl, totalMl: 10 }, warnings: ['Растворитель: NaCl 0,9 % или глюкоза 5, 10, 20 % (ANMF). Выше 0,2 мг/кг/ч в приложении не рассчитывается.'] });
    }
    if (dose > 2 * P.kg + 1e-9) return B('доза выше 2 мг/кг/доза в/в');
    const minMin = Math.max(2, dose / (0.5 * P.kg), dose / 4);
    // S81: приготовление стандартного раствора и объём, отбираемый из него, — разные величины
    if (o.diluted === true) return fin({ volumeMl: dose / 0.5, drawMl: dose / 0.5, standardSolution: { recipe: '0,5 мл (5 мг) фуросемида + 9,5 мл NaCl 0,9 % = 10 мл раствора 0,5 мг/мл', concentrateMl: 0.5, totalMl: 10, concMgMl: 0.5 }, minInjectionMin: minMin, warnings: ['Болюс за 2–4 мин, не быстрее 0,5 мг/кг/мин и 4 мг/мин.'] });
    return fin({ volumeMl: dose / stock.mgMl, drawMl: dose / stock.mgMl, stockMgMl: stock.mgMl, minInjectionMin: minMin, warnings: ['Болюс за 2–4 мин, не быстрее 0,5 мг/кг/мин и 4 мг/мин; при объёме <0,1 мл — разведение (diluted:true).'] });
  }
  if (id === 'ivig') {
    const m = needStock(); if (m) return B(m);
    const ml = dose / stock.gMl; // г / (г/мл)
    return fin({ volumeMl: ml, mlPerKg: ml / P.kg, stockGMl: stock.gMl, rateBlocked: 'скорость инфузии Иммунорела не рассчитывается: скорости Privigen не переносятся, нужна инструкция производителя (S66)', warnings: ['Скорость — только по инструкции Иммунорела; в суточный объём жидкости учесть.'] });
  }
  if (id === 'amphol') {
    if (P.formLipidComplex !== true) return B('форма не подтверждена как липидный комплекс');
    const m = needStock(); if (m) return B(m);
    return fin({ volumeMl: dose / stock.mgMl, stockMgMl: stock.mgMl, dilutionBlocked: 'разведение, растворитель и скорость — только по инструкции производителя Амфолипа (S69); данные ANMF по другим формам не используются', warnings: ['Не смешивать формы амфотерицина B.'] });
  }
  if (id === 'ganc') {
    if (!(o.pharmacyPrepared === true && s5Pos(o.pharmacyConcMgMl))) return B('цитотоксик: раствор готовит аптека — укажите pharmacyPrepared и концентрацию аптечного раствора pharmacyConcMgMl; на отделении порошок не разводится (S70)');
    if (o.pharmacyConcMgMl > 10 + 1e-9) return B('концентрация выше 10 мг/мл (предел инструкции и ANMF)');
    { const cm = s5Confirm(o, 'MgMl', o.pharmacyConcMgMl, id); if (cm) return B(cm); }
    const ml = dose / o.pharmacyConcMgMl;
    return fin({ volumeMl: ml, rateMlH: ml, infusionMin: 60, pharmacyConcMgMl: o.pharmacyConcMgMl, warnings: ['Инфузия 60 мин, лучше центральный доступ; не вводить с другими препаратами.'] });
  }
  if (id === 'bud') { const m = needStock(); if (m) return B(m); return fin({ volumeMl: dose / stock.mgMl, stockMgMl: stock.mgMl, warnings: ['Небулайзер, маска закрывает глаза.'] }); }
  if (id === 'rani') return B('ранибизумаб: приготовление и отмеривание вне приложения (специализированное высокоточное оборудование офтальмолога, S92)');
  return B('расчёт для этого препарата не определён');
}

// ── реестр спорных мест и неподтверждённых данных (решает врач или фармацевт)
const S5_ISSUES = [
  { id: 'S50', drug: 'vitk', kind: 'неподтверждённая форма', text: 'Отделение: Амри-К 10 мг/мл; ANMF описывает Konakion MM Paediatric (2 мг/0,2 мл, смешанные мицеллы), рецепт в/в 0,2 мл + 1,8 мл = 1 мг/мл и в/м 1 мг = 0,1 мл относятся к этой форме. Соответствие Амри-К (путь введения, допустимость разведения) не подтверждено — мл только при formConfirmed.' },
  { id: 'S51', drug: 'vitk', kind: 'пробел протокола РК', text: 'РК (справочник отделения): ГБН 100 мкг/кг в/м (0,035 мл при 3,5 кг — ниже мерного объёма 0,1 мл); РДС 1 мг/кг — путь не указан, объём не рассчитывается. Первоисточник обеих записей в этой сессии не перепроверен.' },
  { id: 'S52', drug: 'vitk', kind: 'расхождение РК и ANMF', text: 'РК (РДС) 1 мг/кг — 3–4 мг и более у доношенного; ANMF — фиксированные 1 мг. Схемы раздельны; суммарная доза витамина К за сутки — решение врача.' },
  { id: 'S53', drug: 'vitk', kind: 'срок пересмотра', text: 'ANMF Vitamin K1 v4.0 (29/10/2026): срок пересмотра 29/10/2031 — не просрочен.' },
  { id: 'S54', drug: 'vitk', kind: 'строка источника восстановлена', text: 'ANMF Vitamin K1 v4.0 (29.10.2026), стр. 1 (по оригиналу, рецензент): масса при рождении <1500 г — 0,5 мг в/м однократно; ≥1500 г — 1 мг в/м однократно. В конвертации Firecrawl строка осталась искажена, но практический пункт NHMRC в той же монографии подтверждает 0,5 мг (0,05 мл) при <1,5 кг. Строка восстановлена в расчёте. Ориентиры AAP 2022 (≤1500 г 0,3–0,5 мг/кг; одна в/в доза недоношенным не рекомендуется) — только справка. Амри-К (S50) и точность отмеривания 0,05 мл требуют подтверждения фармацевтом.' },
  { id: 'S55', drug: 'vitalip', kind: 'двойной учёт токоферола', text: 'Виталипид Н детский — 0,64 мг dl-α-токоферола в 1 мл (ANMF Vitamin E), Смофлипид 20 % — 163–225 мг/л. Отдельный витамин Е при Виталипиде и липидной эмульсии автоматически не рассчитывается.' },
  { id: 'S56', drug: 'vitalip', kind: 'неподтверждённый источник и предел', text: 'РК «4 мл/кг» без верхнего предела; инструкция — 10 мл/сут при массе >2,5 кг (4 мл/кг × масса >10 мл при 3,5 кг — конфликт). Оба текста взяты из справочника отделения, первоисточники не перепроверены. Концентрация в мг не нужна: доза в мл.' },
  { id: 'S57', drug: 'vite', kind: 'расхождение единиц', text: 'РК (ПП): 2,8–3,5 мг/кг/сут, не более 11 мг/сут; ANMF: 3 ЕД/кг/сут (2,8–3,5 ЕД) парентерально; 1 ЕД = 0,67 мг d-α-токоферола, но форма токоферола в источниках различается. Единицы не переводятся; парентерально расчёт блокируется, поступление — через Виталипид и липидную эмульсию.' },
  { id: 'S58', drug: 'vite', kind: 'срок пересмотра', text: 'ANMF Vitamin E: срок пересмотра 15/09/2025 прошёл; актуальная версия не проверена. ANMF-препарат — Micel-E 104,7 мг/мл (156 ЕД/мл), с капсулой отделения не совпадает.' },
  { id: 'S59', drug: 'vite', kind: 'неподтверждённое содержание', text: 'Содержание витамина Е в капсуле отделения неизвестно (ЕД или мг, форма токоферола): число капсул считается только при подтверждённом содержании; доли капсулы не считаются.' },
  { id: 'S60', drug: 'iron', kind: 'неподтверждённое содержание', text: 'Содержание элементарного железа в 1 мл Ферровита-С в перечне отделения не указано. Документальная концентрация капель Ферровит-С во флаконе 25 мл: 237 мг Fe на 25 мл = 9,48 мг/мл — относится к документу, не к локальному флакону, и не используется для расчёта; объём капли не установлен. iron.stock остаётся пустым, мл и капли заблокированы. Ferro-Liquid (6 мг Fe/мл) и Maltofer (10 мг Fe/мл) из ANMF — другие препараты; их концентрации не переносятся.' },
  { id: 'S61', drug: 'iron', kind: 'клиническое решение', text: 'ANMF: «рассмотреть отсрочку или остановку» при ферритине >350 мкг/л, многократных трансфузиях (особенно >100 мл/кг) или трансфузии за последние 7 суток. Приложение блокирует расчёт и возвращает решение врачу. Железо в/в в приложении не рассчитывается.' },
  { id: 'S62', drug: 'furo', kind: 'уточнено по оригиналу', text: 'ANMF Furosemide v3.0 (errata 27/11/2025), стр. 1: интервал дан по «Corrected gestational age/Postmenstrual age»: <34 нед — 24 ч; ≥34 нед — 12–24 ч; term 0–30 сут — 12 ч; >30 сут — 8–12 ч. Для недоношенных используется текущая ПМВ (S79), «term» — ПМВ ≥37 нед. Неоднозначность: для бывшего недоношенного с ПМВ ≥37 нед источник не говорит, считать ли «0–30/>30 суток» от рождения или от срока — взят более редкий интервал (12 ч), решение врача.' },
  { id: 'S63', drug: 'furo', kind: 'пробел протокола РК', text: 'РК (справочник отделения): путь введения не указан, первоисточник не перепроверен. Ограничения безопасности ANMF (электролиты, гиповолемия, желтуха, интервал не короче ANMF) применены к обеим схемам.' },
  { id: 'S64', drug: 'furo', kind: 'срок пересмотра', text: 'ANMF Furosemide v3.0: срок пересмотра 17/05/2026 прошёл; актуальная версия не проверена.' },
  { id: 'S65', drug: 'furo', kind: 'неподтверждённая форма', text: 'Внутрь: в перечне отделения только ампулы 10 мг/мл; пероральный раствор не подтверждён — мл не считаются. Инфузия выше 0,2 мг/кг/ч (ANMF — до 0,4 мг/кг/ч только по совету нефролога) не рассчитывается.' },
  { id: 'S66', drug: 'ivig', kind: 'нельзя переносить скорости', text: 'Скорости 0,5/1/2/4 мл/кг/ч (не более 25 мл/ч) относятся к монографии ANMF на Privigen; Иммунорел 10 % — другой продукт. Скорость блокируется до инструкции Иммунорела. ANMF-схема ГБН (1 г/кг, максимум 2 г/кг/сут) взята из справочника и для Иммунорела не перепроверена.' },
  { id: 'S67', drug: 'ivig', kind: 'неясная граница', text: 'РК: «в первые 3 суток жизни» — принято как завершённые сутки 0–2; позже расчёт блокируется. Информированное согласие обязательно.' },
  { id: 'S68', drug: 'amphol', kind: 'нет схемы ANMF', text: 'ANMF не имеет монографии на (фосфо)липидный комплекс. Монографии на конвенциональную (0,5–1 мг/кг, только глюкоза 5 %, 2–6 ч; сроки пересмотра 05/01/2026) и липосомальную (3 мг/кг, до 7; 1 мг/мл; пересмотр 16/11/2025) формы к Амфолипу не применяются и не используются.' },
  { id: 'S69', drug: 'amphol', kind: 'неподтверждённые параметры', text: 'Разведение, растворитель и скорость инфузии Амфолипа в источниках отделения отсутствуют — берутся из инструкции производителя. Рассчитывается только объём флакона 5 мг/мл. Схема 3–5 мг/кг — IDSA как альтернатива, выбор формы за врачом.' },
  { id: 'S70', drug: 'ganc', kind: 'цитотоксик', text: 'Раствор готовит аптека (концентрация ≤10 мг/мл); приложение считает объём только по введённой концентрации аптечного раствора. Первоисточник РК документально проверен предварительно (КП МЗ РК № 185 от 28.07.2023): ГВ >32 нед, масса при рождении >1800 г, симптомная форма врождённой ЦМВ, желательно ≤21 дня.' },
  { id: 'S71', drug: 'ganc', kind: 'срок пересмотра', text: 'ANMF Ganciclovir v3.0: срок пересмотра 25/11/2026 прошёл на дату сверки 2026-12-10. Тромбоциты <25 — противопоказание, кроме ЦМВ-обусловленной тромбоцитопении (решение врача); нейтропения — отсрочка и половинная доза.' },
  { id: 'S72', drug: 'mydr', kind: 'расхождение концентраций', text: 'Мидримакс крепче рекомендуемых новорождённым капель: фенилэфрин 5 % — в 2 раза выше 2,5 %, тропикамид 0,8 % — в 1,6 раза выше 0,5 %; возрастные ограничения — по инструкции конкретного препарата; схемы капель меньшей концентрации на Мидримакс не переносятся; РК описывает «фиксированную комбинацию», но в тексте — 2,5 % и 0,5 %. Число капель не выдаётся; решение офтальмолога.' },
  { id: 'S73', drug: 'rani', kind: 'неподтверждённый источник', text: 'Ранибизумаб 0,2 мг (0,02 мл) РК; 0,12–0,2 мг (справочник): доза 0,2 мг на глаз при РН подтверждена документацией EMA (предварительно, ссылка ⚠); универсальный минимум 0,1 мл к интравитреальному введению не применяется, приготовление — вне приложения (специализированное оборудование); вводит офтальмолог; КП РК № 166 от 05.08.2022 проверить.' },
  { id: 'S74', drug: 'bud', kind: 'неподтверждённый источник', text: 'Будесонид 500 мкг 2 раза в сутки до 14 дней (максимум 600 мкг): запись справочника, первоисточник не перепроверен.' },
  { id: 'S75', drug: 'metoc/etam/levo', kind: 'нет данных или противопоказание', text: 'Метоклопрамид: противопоказан до 1 года (EMA 2013) — расчёт не выполняется; запрет сохранён. Этамзилат: дозы для новорождённых в найденных источниках нет, источник этамзилата в этой проверке не рассматривался. Левофлоксацин капли: КП РК №166 от 05.08.2022 («Ретинопатия недоношенных») содержит послеоперационную схему глазных капель левофлоксацина или офлоксацина при РН (строки 239–240), а не общую схему для новорождённых; в расчёт не вводится.' },
  { id: 'S76', drug: 'все', kind: 'допущение разработчика', text: 'Минимальный объём 0,1 мл и скорость 0,1 мл/ч; допуск совпадения введённой дозы со схемой 1 % только вниз — допущения, как S31/S35. Подтвердить у фармацевта.' },
  { id: 'S77', drug: 'ganc', kind: 'защита расчёта', text: 'Ганцикловир считается только при подтверждённых: симптомная форма, показание, тяжесть ЦМВ-заболевания, нормальная функция почек (коррекцию при почечной недостаточности приложение не придумывает), печёночный статус, актуальность ОАК, сверка предыдущих доз.' },
  { id: 'S78', drug: 'все', kind: 'предельный объём', text: 'Для ганцикловира, железа, Иммунорела и Амфолипа расчёт требует введённый врачом доступный остаток жидкости — суточный объём за вычетом других назначенных инфузий (ПП, инотропы, антибиотики и др.), а не общий суточный объём, мл/кг/сут — и проверяет суточный объём препарата; при превышении — блок. Приложение другие инфузии само не суммирует: остаток считает врач (инотропы можно взять из вкладки «Инотропы», справочно). Предел ввода — технический (S87).' },
  { id: 'S79', drug: 'furo', kind: 'исправлено', text: 'Интервал фуросемида считается по текущей ПМВ, а не по ГВ при рождении (оригинал ANMF v3.0, стр. 1).' },
  { id: 'S80', drug: 'furo', kind: 'защита расчёта', text: 'Путь введения плана, варианта схемы и приготовления должны совпадать; план с приёмом внутрь не даёт в/в приготовление; перевод между путями автоматически не выполняется.' },
  { id: 'S81', drug: 'furo/vitk', kind: 'интерфейс приготовления', text: 'Стандартный раствор (рецепт: концентрат + растворитель, итоговый объём) и объём, отбираемый из него на дозу, показываются раздельно.' },
  { id: 'S82', drug: 'vite', kind: 'защита расчёта', text: 'После округления числа капсул повторно проверяется фактическая доза, минимум и суточный максимум; вверх не округляется.' },
  { id: 'S83', drug: 'ivig', kind: 'защита расчёта', text: 'Иммунорел: нужно подтверждение показания (ГБН), клинической необходимости повтора и суммы дозы за 24 ч; остаток до 2 г/кг/сут меньше 0,5 г/кг — блок. Скорости Privigen не переносятся.' },
  { id: 'S84', drug: 'amphol', kind: 'защита расчёта', text: 'Амфолип: нужны подтверждения показания, локализации кандидоза (поражение мочевыводящих путей блокирует: IDSA), функции почек и плана мониторинга. Схемы других форм амфотерицина не переносятся.' },
  { id: 'S85', drug: 'все', kind: 'подтверждение концентрации', text: 'Флаг conc.ok в drugs.js не равен проверенной инструкции. С v1.3 объём считается только при stockConfirmed, stockSource (документ, серия/дата, кто подтвердил), описании формы stockForm и подтверждённом числе (stockConfirmedMgMl, stockConfirmedGMl или stockConfirmedIU), точно равном используемому в расчёте; числовое совпадение необходимо, но недостаточно. Без подтверждения объём заблокирован.' },
  { id: 'S86', drug: 'vitk', kind: 'предыдущие дозы', text: 'Введённое за 24 ч (givenMg24h) учитывается: при профилактике >0 — противоречие и блок; при лечении VKDB введённое согласуется с номером дозы; суточный максимум не вводится, потому что ANMF его не задаёт («no information in neonates»).' },
  { id: 'S87', drug: 'все', kind: 'допущение разработчика', text: 'Технический предел ввода доступного остатка жидкости (больше 0 и не более 300 мл/кг/сут) и требование источника подтверждения не короче 3 символов — защита от опечаток, не клинические параметры.' },
  { id: 'S88', drug: 'ganc', kind: 'клиническое решение', text: '[журнал G1] Ветка РК: критерий «масса >1800 г» теперь по массе при рождении (КП РК № 185, стационарное лечение), поле birthKg обязательно; тяжёлая постнатальная ЦМВ у глубоко недоношенных выделена отдельным состоянием (cmvForm) — расчёт блокируется, нужен мультидисциплинарный консилиум, критерии врождённой ЦМВ не применяются. Открыто для врача: какую массу брать для дозы (приложение берёт текущую).' },
  { id: 'S89', drug: 'iron', kind: 'клиническое решение', text: '[журнал G2] Профилактика железа: критерий «масса <2,5 кг» теперь по массе при рождении (поле birthKg). Поступление железа из питания, обогатителей и ПП: неизвестное не считается нулевым — расчёт блокируется до ответа; при известном значении сумма с добавкой сверяется с максимумом ANMF (5 и 6 мг/кг/сут). Открыто для врача: считается ли максимум общим (питание + добавка).' },
  { id: 'S90', drug: 'amphol', kind: 'клиническое решение', text: '[журнал G3] Инструкция РК от 02.11.2018 № 017747: безопасность Амфолипа до одного месяца жизни не установлена. В приложении отдельного блока по возрасту нет (расчёт блокируется по показанию, локализации, почкам и мониторингу). Решение — врач и фармацевт: блок или предупреждение. Клиническое приготовление не разблокировать.' },
  { id: 'S91', drug: 'vitk', kind: 'клиническое решение', text: '[журнал G4] Амри-К (РК-ЛС-5№018193, инструкция от 18.01.2017 № 006052): ГБН указана среди противопоказаний, а ветка ГБН (100 мкг/кг в/м, РК) считается для Амри-К. Применимость ветки к конкретной форме — решение врача и фармацевта; в/в разведение Konakion MM Paediatric на Амри-К не переносится; регистрационный статус инструкции проверить; схемы AAP 2022 и ANMF хранить раздельно.' },
  { id: 'S92', drug: 'rani', kind: 'исправлено', text: '[журнал G5] Основание блокировки объёма Луцентиса исправлено: не «универсальный минимум 0,1 мл», а интравитреальное введение офтальмологом специализированным высокоточным оборудованием; приготовление вне приложения. Блокировка сохранена. КП РК № 166 от 05.08.2022 — проверить.' },
  { id: 'S93', drug: 'ivig', kind: 'неподтверждённая концентрация', text: 'Иммунорел: в перечне отделения 10 %, 50 мл; на сайте производителя Reliance Life Sciences найдена форма 5 % (ссылка ⚠). Инструкция именно для 10 % не подтверждена; потенциальная двукратная ошибка объёма — предварительный приоритет P1. Концентрацию 10 % на 5 % автоматически не заменять; приготовление и скорость заблокированы. v1.3.1: идентичность препарата подтверждается структурно (код продукта из реестра кода, код формы, производитель, тип и текст источника, число концентрации); произвольный текст не принимается. Производитель программой не проверяется, только фиксируется.' },
  { id: 'S94', drug: 'iron', kind: 'клиническое решение', text: '[журнал G6] Железо: профилактический уровень 2 мг/кг/сут обеспечивается питанием или препаратом (ANMF Iron v6.0, стр. 1–2); при поступлении из питания >0 схема профилактики блокируется (добавка сверху не предлагается), решение врача. Лечебная доза: итоговая выбранная доза + питание проверяется в s5Prep против максимума 6 мг/кг/сут; при превышении объём не выдаётся. Открыто: считается ли максимум суммарным.' },
  { id: 'S95', drug: 'ganc', kind: 'клиническое решение', text: '[журнал G7] Ганцикловир, ветка РК: КП МЗ РК 2023 ограничивает начало терапии симптомной среднетяжёлой и тяжёлой врождённой ЦМВ первыми 30 сутками жизни. Возраст начала курса = возраст − дни курса; >30 сут — блок и отдельное решение врача; продолжение курса, начатого в срок, отделено от начала. Допущение: дни курса введены врачом приблизительно. Дни курса больше возраста ребёнка — невозможная хронология, блок для обеих схем.' },
  { id: 'G8', drug: 'ganc', kind: 'исправлено в v1.3', text: 'Ганцикловир: порог тромбоцитов раздельный — РК <50 ×10⁹/л, ANMF <25 ×10⁹/л; пороги не смешиваются, блок с решением врача. Нейтропения и возобновление терапии автоматически не решаются.' },
  { id: 'G15', drug: 'vitalip', kind: 'исправлено в v1.3', text: 'Виталипид: обязательные hypervitaminosis и hypersensitivity; «да» — противопоказание в обеих схемах до проверки липидной эмульсии.' },
  { id: 'G16', drug: 'bud', kind: 'исправлено в v1.3', text: 'Будесонид: обязательный hypersensitivity; «да» — противопоказание для обеих схем, в том числе там, где схемы РК нет.' },
  { id: 'G17', drug: 'ivig', kind: 'исправлено в v1.3', text: 'Иммунорел: обязательный priorAnaphylaxis (анафилаксия на иммуноглобулин или препараты крови); «да» — противопоказание до проверки согласия и схемы; скорость остаётся заблокированной.' },
  { id: 'G22', drug: 'vitalip', kind: 'исправлено в v1.3.2', text: 'Виталипид: объём (доза в мл) выдаётся только после структурного подтверждения продукта и формы (stockConfirmed, stockProduct = vitalipid-n-infant, stockFormCode, производитель, тип и источник подтверждения); число концентрации не нужно. Аудит AUD-08: раньше прямой вызов s5Prep выдавал объём без подтверждения.' },
  { id: 'G23', drug: 'vitalip', kind: 'исправлено в v1.3.2', text: 'Виталипид: обязательные eggSoyPeanutAllergy (аллергия на белок яиц, сои или арахиса), severeLipidDisorder (тяжёлое нарушение обмена липидов), shock (шок); «да» — противопоказание в обеих схемах. Перечень взят из независимого аудита (AUD-09, инструкция Vitalipid N Infant §4.3); текст инструкции в этой сессии не перепроверен — сверить с инструкцией отделения.' },
  { id: 'G24', drug: 'ivig', kind: 'исправлено в v1.3.2', text: 'Иммунорел: обязательный igaDeficiencyAntibodies (селективный дефицит IgA с антителами к IgA); «да» — противопоказание. По аудиту AUD-16; инструкция Иммунорела в этой сессии не перепроверена — сверить.' },
];

if (typeof module !== 'undefined') module.exports = { S5_PRODUCTS, S5_CARD, S5, S5_IDS, S5_NAMES, S5_ISSUES, S5_CLINICAL_READY, S5_STATUS, S5_CHECKED_ON, s5Plan, s5Prep, s5Check, s5Keys };
