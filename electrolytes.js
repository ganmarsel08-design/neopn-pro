'use strict';
// NeoPN Pro: этап 4 — электролиты и инфузионные растворы (исследовательский, pending_validation, clinicalReady: false).
// Правила модуля:
//  • соль и элементарное вещество, мг, ммоль, мЭкв, мл, конечная концентрация и скорость — разные величины; доза задаётся в ммоль ЭЛЕМЕНТА (K, Ca, Mg, Na) на кг;
//  • три раздельных сценария: коррекция дефицита (correction), поддерживающее введение (maintenance), поступление в составе ПП (elyPnCheck, только проверка введённых врачом чисел);
//  • протокол РК и ANMF показываются раздельно и не объединяются; спорное не выбирается молча;
//  • мл считаются только по концентрации и форме соли, введённой из инструкции конкретной ампулы (перечень отделения даёт лишь подсказку и мл не открывает);
//  • болюсное введение KCl не рассчитывается ни при каких условиях;
//  • ядро ПП не вызывается и не меняется; готовые расчёты попадают в расчёт ПП только через лист назначений (orders.js).
// Источники (оригиналы сохранены в drugsrc): ANMF Potassium chloride IV v4.1 (08/10/2026), Calcium gluconate v3.0 (19/06/2025), Magnesium v4.1 (16/04/2026),
// Sodium chloride 0.9% v2.0 (21/05/2021, пересмотр 21/05/2026 прошёл), Sodium chloride 3% v3.0 (пересмотр 18/02/2026 прошёл); протокол РК «Парентеральное питание» 2023 (табл. 2–6), РК РДС 2016, РК реанимация 2015.

const ELY_CHECKED_ON = '2026-12-10';
const ELY_STATUS = 'pending_validation';
const ELY_IDS = ['kcl', 'cagl', 'mg', 'nacl', 'glu10'];
const ELY_MIN_ML = 0.1, ELY_MIN_RATE_ML_H = 0.1;

// ── химия: атомные массы (IUPAC), соли и валентность
const ELY_ELEM = { K: { mass: 39.0983, z: 1 }, Na: { mass: 22.98977, z: 1 }, Ca: { mass: 40.078, z: 2 }, Mg: { mass: 24.305, z: 2 } };
const ELY_FORMS = {
  kcl: { kcl: { label: 'KCl', M: 74.551 } },
  nacl: { nacl: { label: 'NaCl', M: 58.443 } },
  cagl: { anhydrous: { label: 'кальция глюконат безводный (C12H22CaO14)', M: 430.372 }, monohydrate: { label: 'кальция глюконат моногидрат', M: 448.387 } },
  mg: { heptahydrate: { label: 'магния сульфат гептагидрат (MgSO4·7H2O)', M: 246.466 }, anhydrous: { label: 'магния сульфат безводный', M: 120.361 } },
};
const ELY_ELEM_OF = { kcl: 'K', nacl: 'Na', cagl: 'Ca', mg: 'Mg' };

const ely = {
  kcl: { name: 'Калия хлорид', elem: 'K', product: { label: '40 мг/мл (перечень отделения)', saltMgMl: 40, form: 'kcl', confirmed: false, why: 'в перечне указано «40 мг/мл»; ммоль/мл рассчитаны по формуле, инструкция ампулы не сверена' } },
  cagl: { name: 'Кальция глюконат 10 %', elem: 'Ca', product: { label: '10 % (перечень отделения)', saltMgMl: 100, form: null, confirmed: false, why: 'в перечне указано только «10 %»: форма соли (безводная или моногидрат) не названа; ANMF — 0,22 ммоль/мл, протокол РК — 0,23 ммоль/мл' } },
  mg: { name: 'Магния сульфат 25 %', elem: 'Mg', product: { label: '25 % (перечень отделения)', saltMgMl: 250, form: null, confirmed: false, why: 'форма соли (гептагидрат или безводная) не названа; ампулы ANMF 49,3 % (2 ммоль/мл) отличаются от 25 %' } },
  nacl: { name: 'Натрия хлорид 0,9 %', elem: 'Na', product: { label: '0,9 % (9 мг/мл)', saltMgMl: 9, form: 'nacl', confirmed: true, why: 'концентрация задана самим названием раствора (0,154 ммоль/мл по ANMF)' } },
  glu10: { name: 'Глюкоза 10 % (болюс и поддерживающая инфузия)', elem: null, product: { label: '10 % (100 мг/мл)', saltMgMl: 100, form: null, confirmed: true, why: 'концентрация задана названием раствора' } },
};
const ELY_NAMES = Object.fromEntries(ELY_IDS.map((k) => [k, ely[k].name]));

// ── сравнение соли и вещества: ммоль элемента ↔ мэкв ↔ мг элемента ↔ мг соли
function elyConv(id, o) {
  const B = (blocked) => ({ clinicalReady: false, blocked });
  if (!ELY_ELEM_OF[id]) return B('препарат не является солью-источником элемента');
  o = o || {};
  const el = ELY_ELEM[ELY_ELEM_OF[id]], forms = ELY_FORMS[id];
  const fkey = o.form || (Object.keys(forms).length === 1 ? Object.keys(forms)[0] : null);
  const units = ['mmol', 'mEq', 'mgElem', 'mgSalt'];
  if (!units.includes(o.unit)) return B('единица: mmol, mEq, mgElem или mgSalt');
  if (typeof o.value !== 'number' || !Number.isFinite(o.value) || o.value < 0) return B('значение — неотрицательное конечное число');
  if (o.unit === 'mgSalt' && !fkey) return B('форма соли не выбрана: ' + Object.keys(forms).join(' или '));
  if (fkey && !forms[fkey]) return B('неизвестная форма соли');
  const mmol = o.unit === 'mmol' ? o.value : o.unit === 'mEq' ? o.value / el.z : o.unit === 'mgElem' ? o.value / el.mass : o.value / forms[fkey].M;
  const out = { clinicalReady: false, elem: ELY_ELEM_OF[id], mmol, mEq: mmol * el.z, mgElem: mmol * el.mass };
  if (fkey) { out.form = fkey; out.mgSalt = mmol * forms[fkey].M; }
  if (!eAllFinite(out)) return B('результат пересчёта не конечное число: значение вне допустимого диапазона');
  return out;
}
const eAllFinite = (x) => (typeof x === 'number' ? Number.isFinite(x) : Array.isArray(x) ? x.every(eAllFinite) : x && typeof x === 'object' ? Object.values(x).every(eAllFinite) : true);
const elyMmolPerMl = (id, saltMgMl, form) => { const f = ELY_FORMS[id] && ELY_FORMS[id][form]; return f ? saltMgMl / f.M : undefined; };

// ── проверка входных данных
const eInt = (v) => typeof v === 'number' && Number.isInteger(v);
const eNum = (v) => typeof v === 'number' && Number.isFinite(v);
const eBool = (v) => typeof v === 'boolean';
const ELY_FIELDS = {
  kg: [(v) => eNum(v) && v >= 0.3 && v <= 10, 'масса: число 0,3–10 кг (граммы не принимаются)'],
  gaW: [(v) => eInt(v) && v >= 22 && v <= 44, 'ГВ: целые недели 22–44'],
  gaD: [(v) => eInt(v) && v >= 0 && v <= 6, 'дни ГВ: целое 0–6'],
  pnaD: [(v) => eInt(v) && v >= 0 && v <= 365, 'возраст (завершённые сутки): целое 0–365'],
  scenario: [(v) => ['correction', 'maintenance'].includes(v), 'сценарий: correction или maintenance'],
  serumK: [(v) => eNum(v) && v >= 0.5 && v <= 10, 'калий сыворотки: 0,5–10 ммоль/л'],
  hrBpm: [(v) => eNum(v) && v >= 20 && v <= 300, 'ЧСС: 20–300 в мин'],
  phase: [(v) => ['I', 'II', 'III'].includes(v), 'фаза водно-электролитного обмена: I, II или III (выбирает врач)'],
  group: [(v) => ['early', 'growing', 'term'].includes(v), 'группа по таблице 6 РК: early, growing или term (выбирает врач)'],
  indication: [null, 'показание'],
  given24hMmolKg: [(v) => eNum(v) && v >= 0 && v <= 10, 'введено за последние 24 ч: 0–10 ммоль/кг'],
  glucoseMmol: [(v) => eNum(v) && v >= 0 && v <= 40, 'глюкоза крови: 0–40 ммоль/л'],
  kLabHoursAgo: [(v) => eNum(v) && v >= 0 && v <= 720, 'давность анализа калия: 0–720 ч'],
  prevBolusMlKg: [(v) => eNum(v) && v >= 0 && v <= 200, 'ранее введённые болюсы: 0–200 мл/кг'],
};
const ELY_BOOLS = ['hyperkalaemia', 'oliguriaAzotaemia', 'heartBlockOrVf', 'acuteDehydration', 'otherKContra', 'urineOutputOk', 'ecgChanges', 'fluidContainsK', 'renalCardiacImpairment', 'bicarbSameLine', 'hypovolaemiaConfirmed', 'cardiacArrest', 'centralLine', 'heartBlock', 'myocardialDamage', 'renalImpairment', 'renalOliguria', 'cardiacFailureOrOedema', 'symptomatic'];
const ELY_IND = { cagl: ['hypocalcaemia', 'hyperkalaemia', 'mgToxicity', 'ccbOverdose', 'exchange'], mg: ['hypomagnesaemia'] };
function elyRequired(id, p) {
  const r = ['kg', 'gaW', 'gaD', 'pnaD', 'scenario'], c = p && p.scenario === 'correction', m = p && p.scenario === 'maintenance';
  if (id === 'kcl') { r.push('hyperkalaemia', 'oliguriaAzotaemia', 'heartBlockOrVf', 'acuteDehydration', 'otherKContra', 'urineOutputOk', 'fluidContainsK'); if (c) r.push('serumK', 'ecgChanges', 'kLabHoursAgo'); if (m) r.push('phase'); }
  if (id === 'cagl') { r.push('renalCardiacImpairment', 'bicarbSameLine', 'cardiacArrest', 'given24hMmolKg'); if (c) r.push('indication', 'hrBpm', 'centralLine'); if (m) r.push('group', 'hrBpm', 'centralLine'); }
  if (id === 'mg') { r.push('heartBlock', 'myocardialDamage', 'renalImpairment'); if (c) r.push('indication'); if (m) r.push('group'); }
  if (id === 'nacl') { r.push('renalOliguria', 'cardiacFailureOrOedema'); if (c) r.push('hypovolaemiaConfirmed', 'prevBolusMlKg'); if (m) r.push('phase'); }
  if (id === 'glu10') { if (c) r.push('symptomatic', 'glucoseMmol'); }
  return r;
}
function elyCheck(id, p) {
  const errors = [], missing = [];
  if (!ely[id]) return { errors: ['неизвестный препарат'], missing };
  if (!p || typeof p !== 'object') return { errors: ['нет данных пациента'], missing: elyRequired(id, {}) };
  const has = (k) => p[k] !== undefined && p[k] !== null;
  for (const k of elyRequired(id, p)) if (!has(k)) missing.push(k);
  for (const k of Object.keys(ELY_FIELDS)) if (has(k) && ELY_FIELDS[k][0] && !ELY_FIELDS[k][0](p[k])) errors.push(ELY_FIELDS[k][1]);
  for (const k of ELY_BOOLS) if (has(k) && !eBool(p[k])) errors.push(`${k}: только да/нет`);
  if (has('indication') && ELY_IND[id] && !ELY_IND[id].includes(p.indication)) errors.push('показание: ' + ELY_IND[id].join(', '));
  return { errors, missing };
}

// ── таблицы протокола РК «Парентеральное питание» 2023 (табл. 3–6), ммоль/кг/сут; hiExt — верхнее значение в скобках
const KZ_PN = {
  I: { // табл. 3, сутки жизни 1–5
    Na: { term: [[0, 2], [0, 2], [0, 2], [1, 3], [1, 3]], pre15p: [[0, 2, 3], [0, 2, 3], [0, 3], [2, 5], [2, 5]], pre15m: [[0, 2, 3], [0, 2, 3], [0, 5, 7], [2, 5, 7], [2, 5, 7]] },
    K: [[0, 3], [0, 3], [0, 3], [2, 3], [2, 3]], Cl: [[0, 3], [0, 3], [0, 3], [2, 5], [2, 5]],
  },
  II: { Na: { term: [2, 3], pre15p: [2, 5], pre15m: [2, 5, 7] }, K: { term: [1, 3], pre15p: [1, 3], pre15m: [1, 3] }, Cl: { term: [2, 3], pre15p: [2, 5], pre15m: [2, 5] } },
  III: { Na: { term: [2, 3], pre15p: [3, 5], pre15m: [3, 5, 7] }, K: { term: [1.5, 3], pre15p: [1, 3], pre15m: [2, 5] }, Cl: { term: [2, 3], pre15p: [3, 5], pre15m: [3, 5] } },
};
const KZ_CAPMG = { // табл. 6
  early: { Ca: [0.8, 2.0], Mg: [0.1, 0.2] }, growing: { Ca: [1.6, 3.5], Mg: [0.2, 0.3] }, term: { Ca: [0.8, 1.5], Mg: null },
};
const elyWeightGroup = (p) => (p.gaW >= 37 ? 'term' : p.kg > 1.5 ? 'pre15p' : p.kg < 1.5 ? 'pre15m' : 'edge');
const elyDay = (p) => p.pnaD + 1; // сутки жизни: 0 завершённых суток = 1-е сутки (допущение разработчика)
function elyKzRange(el, phase, p, grp) {
  const g = grp || elyWeightGroup(p);
  if (phase === 'I') { const d = elyDay(p); if (d > 5) return null; const t = KZ_PN.I[el]; const x = (Array.isArray(t) ? t : t[g])[d - 1]; return x; }
  const t = KZ_PN[phase][el]; return t[g];
}

const eFin = (out) => {
  out.clinicalReady = false; out.options = out.options || []; out.warnings = out.warnings || []; out.reference = out.reference || [];
  out.selection = { ok: 'candidate', ambiguous: 'needs-choice', provisional: 'provisional', blocked: 'blocked', conflict: 'blocked', contraindicated: 'blocked' }[out.status] || 'none';
  for (const o of out.options) o.clinicalReady = false;
  return out;
};
const eSrc = {
  kcl: { src: 'ANMF Potassium chloride IV v4.1 (08/10/2026)', url: 'https://www.anmfonline.org/wp-content/uploads/2026/10/Potassium-chloride-IV_ANMFv4.1_20261008-1.pdf', version: 'v4.1', reviewDue: '08/10/2031' },
  cagl: { src: 'ANMF Calcium gluconate v3.0 (19/06/2025)', url: 'https://www.anmfonline.org/wp-content/uploads/2025/07/Calcium-Gluconate_ANMFv3.0_20250619-1.pdf', version: 'v3.0', reviewDue: '19/06/2030' },
  mg: { src: 'ANMF Magnesium v4.1 (16/04/2026)', url: 'https://www.anmfonline.org/wp-content/uploads/2025/08/Magnesium_ANMFv4.1_20260416-1.pdf', version: 'v4.1', reviewDue: '31/07/2030' },
  nacl: { src: 'ANMF Sodium chloride 0.9% v2.0 (21/05/2021)', url: 'https://www.anmfonline.org/wp-content/uploads/2021/06/sodium-chloride-0.9-21052021-2.0.pdf', version: 'v2.0', reviewDue: '21/05/2026' },
  glu10: { src: 'AAP 2011, постнатальный гомеостаз глюкозы (Adamkin, Pediatrics 127:575)', url: 'https://pubmed.ncbi.nlm.nih.gov/21357346/', version: null, reviewDue: null },
};
const eKz = { src: 'протокол РК «Парентеральное питание» 2023 (табл. 3–6)', url: null, version: '2023', reviewDue: null };
const eExpired = (m) => { const x = m && m.reviewDue && /^(\d\d)\/(\d\d)\/(\d{4})$/.exec(m.reviewDue); return !!x && Date.parse(`${x[3]}-${x[2]}-${x[1]}`) < Date.parse(ELY_CHECKED_ON); };
const eScheme = (meta, status, extra) => eFin({ src: meta ? meta.src : null, url: meta ? meta.url : null, version: meta ? meta.version : null, reviewDue: meta ? meta.reviewDue : null, status, ...extra });
const eRu = (x, d = 3) => String(+x.toFixed(d)).replace('.', ',');

// вариант дозы: ммоль элемента на кг (диапазон), итог в ммоль, мэкв, мг элемента
function eOpt(id, label, lo, hi, p, extra) {
  const el = ELY_ELEM[ELY_ELEM_OF[id]];
  const o = { label, elem: ELY_ELEM_OF[id], mmolPerKg: { lo, hi }, mmol: { lo: lo * p.kg, hi: hi * p.kg }, mEq: { lo: lo * p.kg * el.z, hi: hi * p.kg * el.z }, mgElem: { lo: lo * p.kg * el.mass, hi: hi * p.kg * el.mass }, ...extra };
  return o;
}
const eWarn = { ecg: 'Непрерывный ЭКГ-контроль и контроль кардиореспираторных показателей.' };

// ── общие противопоказания по препаратам (ANMF), одинаково для обеих схем
function eContra(id, p) {
  const hit = [];
  if (id === 'kcl') {
    const n = { hyperkalaemia: 'гиперкалиемия', oliguriaAzotaemia: 'почечная недостаточность с олигурией и азотемией', heartBlockOrVf: 'АВ- или внутрижелудочковая блокада, фибрилляция желудочков', acuteDehydration: 'острая дегидратация', otherKContra: 'гиперадренализм при адреногенитальном синдроме или врождённая парамиотония' };
    for (const k of Object.keys(n)) if (p[k]) hit.push(n[k]);
    if (!p.urineOutputOk) hit.push('диурез не подтверждён (ANMF: перед введением калия убедиться в достаточном диурезе)');
  }
  if (id === 'mg') { if (p.heartBlock) hit.push('блокада сердца'); if (p.myocardialDamage) hit.push('повреждение миокарда'); }
  if (id === 'cagl') { if (p.bicarbSameLine) hit.push('натрия бикарбонат вводится тем же путём (осадок)'); if (p.cardiacArrest) hit.push('остановка сердца: схема ANMF для реанимации в этот расчёт не входит'); }
  return hit;
}

// ── калия хлорид
const ELYK_ANMF_STABLE = { I: [0, 3], II: [1, 3], III_lt1500: [2, 5], III_ge1500: [1.5, 3] }; // ANMF KCl v4.1, Evidence (ESPGHAN 2018), стр. 4–5 по данным ревью; оригинал в этой среде не открывался
function evalKcl(key, p) {
  const c = p.scenario === 'correction', ref = [];
  const warn = ['Болюсное введение калия хлорида не рассчитывается. Калий вводится только разведённым и только инфузией; не добавлять в пакет, уже содержащий калий; не добавлять в висящий пакет.'];
  const meta = key === 'anmf' ? eSrc.kcl : eKz;
  const hit = eContra('kcl', p);
  if (p.fluidContainsK) hit.push('в инфузионном пакете уже есть калий (калий НЕ добавлять в раствор, уже содержащий калий)');
  if (hit.length) return eScheme(meta, 'contraindicated', { reason: 'Противопоказания и запреты (действуют для любой схемы): ' + hit.join('; ') + '.', warnings: warn, reference: ref });
  if (key === 'anmf') {
    ref.push('ANMF: при критической гипокалиемии (K <1,5 ммоль/л или изменения ЭКГ) — непрерывный ЭКГ-контроль, начальная доза 0,5 ммоль/кг/ч не более 2 ч, калий сыворотки ежечасно; максимум 1 ммоль/кг/ч не более 1 ч под непрерывным ЭКГ-контролем (стр. 1–2).');
    ref.push('ANMF: периферически в поддерживающей инфузии — не более 40 ммоль/л; более высокие концентрации — центральный доступ. Концентрации 0,1 и 0,5 ммоль/мл относятся ТОЛЬКО к критической гипокалиемии (стр. 1, 3). Не разводить глюкозой при тяжёлой или симптомной гипокалиемии — NaCl 0,9 %.');
    if (!c) {
      const r = p.phase === 'I' ? ELYK_ANMF_STABLE.I : p.phase === 'II' ? ELYK_ANMF_STABLE.II : p.kg < 1.5 ? ELYK_ANMF_STABLE.III_lt1500 : ELYK_ANMF_STABLE.III_ge1500;
      return eScheme(meta, 'provisional', { reason: 'Поддерживающая потребность по ESPGHAN 2018 в цитате ANMF (раздел Evidence, стр. 4–5): фаза выбирается врачом; для фазы III граница 1500 г (<1500 г: 2–5; от 1500 г: 1,5–3 ммоль/кг/сут). Не утверждено для отделения; специальная концентрация критической гипокалиемии на поддерживающее введение не распространяется.', options: [eOpt('kcl', `ANMF/ESPGHAN 2018, фаза ${p.phase}${p.phase === 'III' ? (p.kg < 1.5 ? ' (<1500 г)' : ' (от 1500 г)') : ''}: ${r[0]}–${r[1]} ммоль/кг/сут`, r[0], r[1], p, { perDay: true, rateMmolKgH: r[1] / 24, maxMinutes: 1440, route: 'в/в (в составе поддерживающей инфузии)' })], warnings: warn, reference: ref });
    }
    if (p.serumK >= 3.5) return eScheme(meta, 'not-applicable', { reason: `ANMF описывает лечение гипокалиемии при K 1,5–3,4 ммоль/л и ниже; K ${eRu(p.serumK, 1)} ммоль/л — вне показания.`, warnings: warn, reference: ref });
    const crit = p.serumK < 1.5 || p.ecgChanges;
    if (crit) {
      if (p.kLabHoursAgo > 1) return eScheme(meta, 'blocked', { reason: `Критическая гипокалиемия: результат калия ${eRu(p.kLabHoursAgo, 1)} ч назад; ANMF — калий сыворотки ежечасно, расчёт по устаревшему результату не выдаётся.`, warnings: warn, reference: ref });
      return eScheme(meta, 'provisional', { reason: 'Критическая гипокалиемия: только по решению врача, с непрерывным ЭКГ-контролем; повторять расчёт после каждого результата калия.', requiresDoctorDecision: true, options: [
        eOpt('kcl', 'критическая гипокалиемия: 0,5 ммоль/кг/ч не более 2 ч', 0, 1, p, { rateMmolKgH: 0.5, maxMinutes: 120, ecgRequired: true, critical: true, route: 'в/в (инфузия)' }),
        eOpt('kcl', 'максимум: 1 ммоль/кг/ч не более 1 ч, только под ЭКГ', 0, 1, p, { rateMmolKgH: 1, maxMinutes: 60, ecgRequired: true, critical: true, route: 'в/в (инфузия)', maximum: true })], warnings: warn.concat([eWarn.ecg]), reference: ref });
    }
    return eScheme(meta, 'provisional', { reason: 'Лёгкая и средняя гипокалиемия без изменений ЭКГ (K 1,5–3,4): 2–5 ммоль/кг/сут (0,1–0,2 ммоль/кг/ч); сначала рассмотреть приём внутрь или добавление в поддерживающий раствор.', options: [eOpt('kcl', '2–5 ммоль/кг/сут (0,1–0,2 ммоль/кг/ч), в поддерживающий раствор или готовый мини-пакет', 2, 5, p, { rateMmolKgH: 0.2, maxMinutes: 1440, route: 'в/в (инфузия)', perDay: true })], warnings: warn, reference: ref.concat(['Лабораторный результат калия: ' + eRu(p.kLabHoursAgo, 1) + ' ч назад; актуальность определяет врач.']) });
  }
  if (c) return eScheme(meta, 'nodata', { reason: 'В протоколах РК дозы калия для коррекции гипокалиемии нет: расчёт не выдаётся.', warnings: warn, reference: ['РК, РДС 2016: «Калий хлорид 7,5 % — 1 ммоль/кг» (суточная доза в списке препаратов ПП; концентрация 7,5 % не совпадает с ампулой отделения 40 мг/мл и с формулой ПП «К 3 % ÷ 0,4»).'] });
  const r = elyKzRange('K', p.phase, p);
  if (!r) return eScheme(meta, 'nodata', { reason: 'Фаза I в таблице 3 РК задана только для суток жизни 1–5.', warnings: warn });
  return eScheme(meta, 'provisional', { reason: 'Таблицы 3–5 РК дают диапазон ммоль/кг/сут для фазы, выбранной врачом; калий вносится только если установлен диурез и учитывается в ПП отдельно.', options: [eOpt('kcl', `РК, фаза ${p.phase}: ${r[0]}–${r[1]} ммоль/кг/сут`, r[0], r[1], p, { perDay: true, rateMmolKgH: r[1] / 24, maxMinutes: 1440, route: 'в/в (в составе поддерживающего раствора)' })], warnings: warn, reference: ['РК, ПП 2023: К не вносят до установления диуреза; (Na + K) − Cl = 1–2 ммоль/кг/сут.'] });
}

// ── кальция глюконат
function evalCagl(key, p) {
  const c = p.scenario === 'correction', ref = [], warn = ['Только в вену, не в/м и не в артерию. Не вводить вместе с натрия бикарбонатом по одному пути. Кальций назначается в ммоль на кг, а не в мл на кг.', 'Стеклянные флаконы глюконата кальция загрязнены алюминием: не использовать для повторного и длительного применения и в ПП (ANMF; РК, ПП 2023).'];
  const meta = key === 'anmf' ? eSrc.cagl : eKz;
  const hit = eContra('cagl', p);
  if (hit.length) return eScheme(meta, 'contraindicated', { reason: 'Запреты (действуют для любой схемы): ' + hit.join('; ') + '.', warnings: warn });
  if (p.hrBpm < 100) return eScheme(meta, 'blocked', { reason: `ЧСС ${p.hrBpm} в мин <100: прекратить введение кальция (ANMF; проверка действует для любой схемы); расчёт не выдаётся.`, warnings: warn });
  const w = warn.slice(); if (p.renalCardiacImpairment) w.push('Осторожность при почечной или сердечной недостаточности — решение врача (ANMF).');
  if (!p.centralLine) w.push('Центральный доступ, где возможно; без центрального доступа — только после обсуждения с неонатологом на смене, периферически — в крупную вену (ANMF).');
  const st = p.renalCardiacImpairment || !p.centralLine ? 'provisional' : 'ok';
  if (key === 'anmf') {
    ref.push('ANMF: 1 ммоль Ca = 40,45 мг = 2 мЭкв (источник; по атомной массе 40,08 мг — расхождение 1 %). Ампула ANMF: 931 мг/10 мл, 0,22 ммоль/мл. ЭКГ: прекратить введение при ЧСС <100 в мин; ионизированный кальций предпочтительнее общего.');
    const infusion = [10, 60];
    if (c) {
      if (p.indication === 'exchange') return eScheme(meta, st, { options: [eOpt('cagl', 'заменное переливание при гипокальциемии: 0,23 ммоль/кг, повторять по необходимости', 0.23, 0.23, p, { infusionMin: infusion, route: 'в/в', maxDailyMmolKg: 3 })], warnings: w, reference: ref });
      return eScheme(meta, st, { options: [eOpt('cagl', `${p.indication === 'hypocalcaemia' ? 'гипокальциемия' : p.indication === 'hyperkalaemia' ? 'гиперкалиемия' : p.indication === 'mgToxicity' ? 'токсичность магния' : 'передозировка блокаторов кальциевых каналов'}: 0,15 ммоль/кг, повторять по необходимости`, 0.15, 0.15, p, { infusionMin: infusion, route: 'в/в', maxDailyMmolKg: 3 })], warnings: w, reference: ref });
    }
    return eScheme(meta, st, { options: [eOpt('cagl', 'поддерживающее: 0,15 ммоль/кг/доза каждые 4–6 ч (максимум 3 ммоль/кг/сут)', 0.15, 0.15, p, { infusionMin: infusion, intervalH: [4, 6], route: 'в/в', maxDailyMmolKg: 3 })], warnings: w, reference: ref });
  }
  if (c) return eScheme(meta, 'nodata', { reason: 'В протоколах РК дозы кальция для коррекции гипокальциемии нет (заменное переливание: «1–2 мл 10 % на 100 мл замещающей среды, разведённого в 5 мл 5 % глюкозы, только между шприцами с эритроцитарной массой» — справочно, объём замещения не вводится).', warnings: w, reference: ['РК, ГБН 2019: заменное переливание — 1,0–2,0 мл 10 % кальция глюконата, разведённого в 5 мл 5 % глюкозы, после каждых 100 мл замещающей среды.'] });
  const r = KZ_CAPMG[p.group].Ca;
  return eScheme(meta, st, { reason: 'Табл. 6 РК: группа выбирается врачом. Это суточная доза для суточной инфузии, не разовая. Протокол РК задаёт кальций глюконат 10 % с делителем 0,23 ммоль/мл (ANMF — 0,22).', options: [eOpt('cagl', `РК, табл. 6, группа ${p.group}: ${r[0]}–${r[1]} ммоль/кг/сут`, r[0], r[1], p, { perDay: true, route: 'в/в (в составе поддерживающего раствора)', maxDailyMmolKg: 3 })], warnings: w, reference: ['РК, РДС 2016: кальция глюконат 10 % — 1–2 ммоль/кг постоянно в течение суток.'] });
}

// ── магния сульфат
function evalMg(key, p) {
  const c = p.scenario === 'correction', ref = [], warn = ['Дозировать в ммоль ЭЛЕМЕНТАРНОГО магния, не сульфата. Внутривенно разводить до концентрации сульфата ≤20 % (ANMF). Кальция глюконат должен быть под рукой для устранения побочных эффектов.'];
  const hit = eContra('mg', p);
  if (key === 'anmf') {
    const meta = eSrc.mg;
    if (hit.length) return eScheme(meta, 'contraindicated', { reason: 'Противопоказания ANMF: ' + hit.join('; ') + '.', warnings: warn });
    ref.push('ANMF: 1 ммоль Mg = 24,3 мг; 1000 мг магния сульфата = 98 мг Mg = 4,1 ммоль (гептагидрат); ампулы ANMF 49,3 % содержат 2 ммоль Mg/мл. Другие показания ANMF (лёгочная гипертензия, перинатальная асфиксия, torsades de pointes, тетания) этим расчётом не охватываются.');
    const w = warn.slice(); if (p.renalImpairment) w.push('ANMF: осторожность при почечной недостаточности — решение врача.');
    if (!c) return eScheme(meta, 'nodata', { reason: 'ANMF: поддерживающая доза магния вне ПП и вне перечисленных показаний не указана; для ПП см. проверку elyPnCheck.', warnings: w, reference: ref });
    return eScheme(meta, p.renalImpairment ? 'provisional' : 'ok', { options: [eOpt('mg', 'гипомагниемия: 0,1–0,2 ммоль/кг элементарного Mg (25–50 мг/кг сульфата), при необходимости повторять каждые 8 ч', 0.1, 0.2, p, { infusionMin: [30, 60], intervalH: [8, 8], route: 'в/в' })], warnings: w.concat(['Непрерывный ЭКГ- и кардиореспираторный контроль; контроль концентрации магния.']), reference: ref });
  }
  const meta = eKz;
  if (hit.length) return eScheme(meta, 'contraindicated', { reason: 'Ограничения безопасности действуют независимо от источника: ' + hit.join('; ') + '.', warnings: warn });
  if (c) return eScheme(meta, 'nodata', { reason: 'В протоколах РК дозы магния для коррекции гипомагниемии нет.', warnings: warn });
  const r = KZ_CAPMG[p.group].Mg;
  if (!r) return eScheme(meta, 'nodata', { reason: 'Табл. 6 РК для группы «0–6 мес, в том числе доношенные» даёт магний только в мг (2,4–5 мг/кг/сут) без ммоль: пересчёт в ммоль элемента не выдаётся автоматически (исходные данные неоднозначны).', warnings: warn, reference: ['2,4–5 мг/кг/сут ≈ 0,10–0,21 ммоль/кг/сут по массе Mg 24,3 мг/ммоль, если речь о массе элемента; источник единицу не поясняет.'] });
  return eScheme(meta, 'provisional', { reason: 'Табл. 6 РК: группа выбирается врачом. В РДС-протоколе — магния сульфат 25 % 0,2 мл/кг/сут.', options: [eOpt('mg', `РК, табл. 6, группа ${p.group}: ${r[0]}–${r[1]} ммоль/кг/сут`, r[0], r[1], p, { perDay: true, route: 'в/в (в составе поддерживающего раствора)' })], warnings: warn, reference: ['РК, РДС 2016: магния сульфат 25 % — 0,2 мл/кг/сут (≈50 мг/кг сульфата ≈ 0,20 ммоль/кг при гептагидрате).'] });
}

// ── натрия хлорид 0,9 %
function evalNacl(key, p) {
  const c = p.scenario === 'correction', ref = [], w = [];
  const caution = [];
  if (p.renalOliguria) caution.push('тяжёлая почечная недостаточность с олигурией или анурией');
  if (p.cardiacFailureOrOedema) caution.push('сердечная недостаточность, периферические или лёгочные отёки');
  if (caution.length) w.push('Осторожность: ' + caution.join('; ') + ' — решение врача.');
  const meta = key === 'anmf' ? eSrc.nacl : { src: 'протокол РК, реанимация новорождённых 2015; ПП 2023 табл. 3–5', url: null, version: '2015/2023', reviewDue: null };
  if (c) {
    if (!p.hypovolaemiaConfirmed) return eScheme(meta, 'not-applicable', { reason: 'Восполнение объёма назначается только при подтверждённой гиповолемии; врач её не подтвердил.', warnings: w });
    const prev = p.prevBolusMlKg, doctor = caution.length > 0 || prev > 0;
    if (prev > 0) w.push(`Ранее введено ${eRu(prev, 1)} мл/кг болюсами: источники не задают предел повторных болюсов — решение врача.`);
    if (key === 'anmf') {
      ref.push('ANMF 0,9 %: 0,154 ммоль Na/мл; объёмное расширение 10–20 мл/кг, скорость по клиническому ответу (максимальной дозы нет); проходимость катетера — 0,5 мл каждые 6 ч или 0,5–1 мл/ч. NaCl 3 %, 20 %, 23,4 % в перечне отделения нет, расчёт не выдаётся.');
      if (eExpired(meta)) w.push(`Срок пересмотра версии ANMF (${meta.reviewDue}) прошёл; актуальная версия не проверена.`);
    }
    return eScheme(meta, (doctor || eExpired(meta) && key === 'anmf') ? 'provisional' : 'ok', { requiresDoctorDecision: doctor || undefined, reason: 'Скорость введения источником не задана: числовая скорость не выдаётся, только объём.', options: [nOpt(key === 'anmf' ? 'восполнение объёма: 10–20 мл/кг 0,9 %' : 'гиповолемия: 10–20 мл/кг физраствора (не коллоид)', 10, 20, p, { route: 'в/в', titrated: 'скорость по клиническому ответу (источником не задана)' })], warnings: w, reference: ref });
  }
  if (key === 'anmf') return eScheme(meta, 'nodata', { reason: 'ANMF 0,9 %: поддерживающая суточная доза натрия в монографии не задана; для ПП см. проверку elyPnCheck.', warnings: w });
  const g = elyWeightGroup(p);
  if (g === 'edge') return eScheme(meta, 'ambiguous', { reason: 'Масса ровно 1,5 кг: таблицы РК делят «>1500 г» и «<1500 г» без значения 1500 г; выбор группы за врачом.', warnings: w });
  const r = elyKzRange('Na', p.phase, p, g);
  if (!r) return eScheme(meta, 'nodata', { reason: 'Фаза I в таблице 3 РК задана только для суток жизни 1–5.', warnings: w });
  const hi = r[1], ext = r[2];
  return eScheme(meta, caution.length ? 'provisional' : 'ok', { reason: 'Группа по массе: ' + ({ term: 'доношенные', pre15p: 'недоношенные >1500 г', pre15m: 'недоношенные <1500 г' }[g]) + '. Верхнее значение в скобках (' + (ext !== undefined ? ext : 'нет') + ') — только по решению врача. Суточная доза: вводится только как суточная инфузия.', options: [eOpt('nacl', `РК, фаза ${p.phase}: ${r[0]}–${hi} ммоль Na/кг/сут${ext !== undefined ? ' (до ' + ext + ' по решению врача)' : ''}`, r[0], hi, p, { perDay: true, route: 'в/в (в составе поддерживающего раствора)', extHiMmolKg: ext })], warnings: w, reference: ['РК, ПП 2023: Cl на 1–2 ммоль/кг/сут ниже суммы Na и K.'] });
}
// NaCl 0,9 %: доза в мл/кг (0,154 ммоль/мл)
function nOpt(label, lo, hi, p, extra) { const k = 0.154; return { label, mlPerKg: { lo, hi }, volumeMl: { lo: lo * p.kg, hi: hi * p.kg }, mmol: { lo: lo * p.kg * k, hi: hi * p.kg * k }, mmolPerKg: { lo: lo * k, hi: hi * k }, elem: 'Na', ...extra }; }

// ── глюкоза 10 %
const KZ_GIR = { preterm: { d1: [4, 8], later: [8, 10], min: 4, max: 12 }, term: { d1: [2.5, 5], later: [5, 10], min: 2.5, max: 12 } };
const GLU_HYPO_MMOL = 2.6; // допущение разработчика (≈47 мг/дл): выше — симптомы не согласуются с гликемией; AAP 2011 полный текст в среде недоступен (E16, E28)
function evalGlu(key, p) {
  const c = p.scenario === 'correction', w = ['Гипергликемию >8 ммоль/л избегать; повторные значения >10 ммоль/л — решение врача (РК, ПП 2023).'];
  if (key === 'kz') {
    const meta = c ? { src: 'протокол РК «Диабетическая фетопатия» 2017', url: null, version: '2017', reviewDue: null } : eKz;
    if (c) return eScheme(meta, 'nodata', { reason: 'РК: 10 % декстроза при гипогликемии, дозы текстом протокола нет (она в рисунке/таблице): расчёт не выдаётся (E16).', warnings: w });
    const t = p.gaW >= 37 ? KZ_GIR.term : KZ_GIR.preterm, first = p.pnaD === 0, r = first ? t.d1 : t.later;
    const mk = (lo, hi, label) => ({ label, girMgKgMin: { lo, hi }, route: 'в/в', min: t.min, max: t.max, perDay: true });
    return eScheme(meta, 'provisional', { reason: `Табл. 2 РК (${p.gaW >= 37 ? 'доношенный' : 'недоношенный'}): ${first ? 'сутки 1 — начало' : 'с суток 2 — целевое'} ${r[0]}–${r[1]} мг/кг/мин; допустимый минимум ${t.min}, максимум ${t.max}. Фактическую скорость и концентрацию набирает врач; расчёт ПП (GIR) не вызывается.`, options: [mk(r[0], r[1], `${first ? 'начало' : 'целевая'} скорость поступления глюкозы ${r[0]}–${r[1]} мг/кг/мин`)], warnings: w });
  }
  const meta = eSrc.glu10;
  if (!c) return eScheme(meta, 'nodata', { reason: 'AAP: поддерживающая инфузия глюкозы в источнике этапа не задана; см. табл. 2 РК.', warnings: w });
  if (p.gaW < 34) return eScheme(meta, 'blocked', { reason: 'AAP 2011 относится к поздним недоношенным и доношенным (≥34 нед); для глубоко недоношенных нужен отдельный источник — расчёт болюса не выдаётся.', warnings: w });
  if (!p.symptomatic) return eScheme(meta, 'not-applicable', { reason: 'AAP: мини-болюс 200 мг/кг (2 мл/кг 10 %) — при симптомной гипогликемии; симптомы врачом не подтверждены.', warnings: w });
  if (p.glucoseMmol >= GLU_HYPO_MMOL) return eScheme(meta, 'conflict', { reason: `Симптомы введены как гипогликемические, но глюкоза ${eRu(p.glucoseMmol, 1)} ммоль/л ≥ ${eRu(GLU_HYPO_MMOL, 1)}: данные не согласуются, болюс не рассчитывается; нужны повторный анализ и решение врача.`, warnings: w });
  return eScheme(meta, 'provisional', { reason: 'AAP 2011 (поздние недоношенные и доношенные): симптомная гипогликемия — мини-болюс 200 мг/кг (2 мл/кг 10 %), затем инфузия; пороги и скорость болюса в доступном тексте не подтверждены (полный текст недоступен).', requiresDoctorDecision: true, options: [{ label: 'мини-болюс 200 мг/кг (2 мл/кг 10 %)', mgPerKg: { lo: 200, hi: 200 }, doseMg: { lo: 200 * p.kg, hi: 200 * p.kg }, volumeMl: { lo: 2 * p.kg, hi: 2 * p.kg }, route: 'в/в', minMinutes: null }], warnings: w.concat([`Глюкоза крови ${eRu(p.glucoseMmol, 1)} ммоль/л (вводится врачом вручную).`]) });
}

function elyPlan(id, p) {
  const drug = ely[id]; if (!drug) throw new Error('неизвестный препарат');
  const chk = elyCheck(id, p);
  const base = { drug: id, name: drug.name, clinicalReady: false, status: ELY_STATUS, errors: chk.errors, missing: chk.missing };
  if (chk.errors.length || chk.missing.length) {
    const reason = chk.errors.length ? 'входные данные неверны: ' + chk.errors.join('; ') : 'не заполнено: ' + chk.missing.join(', ') + ' — расчёта нет';
    const none = () => eFin({ src: null, status: 'none', reason });
    return { ...base, inputStatus: chk.errors.length ? 'invalid' : 'incomplete', schemes: { kz: none(), anmf: none() } };
  }
  const ev = { kcl: evalKcl, cagl: evalCagl, mg: evalMg, nacl: evalNacl, glu10: evalGlu }[id];
  return { ...base, inputStatus: 'ok', schemes: { kz: ev('kz', p), anmf: ev('anmf', p) } };
}

// ── объём, разведение, скорость
// Защита суточного объёма жидкости: пределов без источника нет, поэтому допустимый объём и другие инфузии вводит врач; без них расчёт не выдаётся (E19).
function fluidGuard(o, thisDayMl) {
  if (!(typeof o.dailyFluidLimitMl === 'number' && Number.isFinite(o.dailyFluidLimitMl) && o.dailyFluidLimitMl > 0)) return 'допустимый суточный объём жидкости не введён врачом: расчёт не выдаётся (предел без источника не устанавливается)';
  if (!(typeof o.otherInfusionsMlDay === 'number' && Number.isFinite(o.otherInfusionsMlDay) && o.otherInfusionsMlDay >= 0)) return 'объём других инфузий и ПП за сутки не введён (0, если их нет)';
  const total = o.otherInfusionsMlDay + thisDayMl;
  if (!Number.isFinite(total)) return 'суточный объём не конечное число';
  if (total > o.dailyFluidLimitMl + 1e-9) return `суточный объём ${eRu(total, 1)} мл (этот раствор ${eRu(thisDayMl, 1)} мл + другие ${eRu(o.otherInfusionsMlDay, 1)} мл) превышает допустимый ${eRu(o.dailyFluidLimitMl, 1)} мл`;
  return null;
}
const ePos = (v) => typeof v === 'number' && Number.isFinite(v) && v > 0;
const eNonNeg = (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0;
function elyPrep(id, o) {
  const drug = ely[id]; if (!drug) throw new Error('неизвестный препарат');
  o = o || {};
  const B = (blocked, extra) => ({ clinicalReady: false, blocked, ...extra });
  if (!o.patient || !o.scheme) return B('нет клинического контекста: нужны пациент (все входные данные) и выбранная схема источника (kz или anmf)');
  if (!['kz', 'anmf'].includes(o.scheme)) return B('неизвестная схема источника: нужна kz или anmf');
  if (o.administration === 'bolus' && id === 'kcl') return B('болюсное введение калия хлорида не рассчитывается');
  const plan = elyPlan(id, o.patient);
  if (plan.inputStatus !== 'ok') return B('входные данные пациента не прошли проверку или не заполнены: ' + plan.errors.concat(plan.missing).join('; '));
  const sc = plan.schemes[o.scheme];
  if (!['ok', 'provisional', 'ambiguous'].includes(sc.status)) return B(`схема источника не выбрана (${sc.status}): ${sc.reason || ''} — расчёт не выполняется`);
  if (!sc.options.length) return B('в схеме нет варианта дозы');
  const kg = o.patient.kg;
  let r;
  if (id === 'glu10') r = gluPrep(o, sc, kg, B);
  else if (id === 'nacl') r = naclPrep(o, sc, kg, B);
  else r = saltPrep(id, drug, o, sc, kg, B);
  if (!r.blocked && !eAllFinite(r)) return B('результат расчёта не конечное число: введённые значения вне допустимого диапазона');
  if (!r.blocked && sc.requiresDoctorDecision && o.doctorConfirmed !== true) return B('схема требует явного решения врача: подтвердите (doctorConfirmed)');
  return r;
}
function pickOption(o, sc, B) {
  let cands = sc.options.map((x, i) => ({ x, i }));
  if (o.optionIndex !== undefined) { cands = Number.isInteger(o.optionIndex) && sc.options[o.optionIndex] ? [{ x: sc.options[o.optionIndex], i: o.optionIndex }] : []; if (!cands.length) return B('неверный номер варианта схемы'); }
  else if (cands.length > 1) return B('несколько вариантов схемы: нужен явный выбор врачом (optionIndex)', { options: sc.options.map((x) => x.label) });
  return cands[0].x;
}
function saltPrep(id, drug, o, sc, kg, B) {
  const mmol = o.mmol;
  if (!(typeof mmol === 'number' && Number.isFinite(mmol) && mmol > 0)) return B('доза: положительное конечное число, ммоль элемента (не мг соли и не мл)');
  const op = pickOption(o, sc, B); if (op.blocked) return op;
  const perKg = mmol / kg;
  if (op.mmolPerKg.lo > 0 && perKg < op.mmolPerKg.lo * 0.99 - 1e-12) return B(`доза ${eRu(perKg, 4)} ммоль/кг ниже варианта схемы (${eRu(op.mmolPerKg.lo, 4)}–${eRu(op.mmolPerKg.hi, 4)} ммоль/кг): допуск 1 % действует только вниз`);
  if (op.mmolPerKg.hi > 0 && perKg > op.mmolPerKg.hi + 1e-9) return B(`доза ${eRu(perKg, 4)} ммоль/кг превышает максимум схемы ${eRu(op.mmolPerKg.hi, 4)} ммоль/кг`);
  const given = id === 'cagl' ? o.patient.given24hMmolKg : o.prevMmolKg24h;
  if (op.perDay || op.maxDailyMmolKg !== undefined || id === 'kcl' || id === 'cagl') {
    if (!eNonNeg(given)) return B('не введено поступление этого электролита за последние 24 ч, ммоль/кг (0, если не вводился): суммарная суточная доза не проверена');
    // G11: для кальция проверка суточной суммы обязательна для любого режима и учитывает число введений в сутки; предел не берётся из лекарственных схем ПП
    let nDoses = 1;
    if (id === 'cagl' && !op.perDay) { nDoses = o.timesPerDay; if (!(Number.isInteger(nDoses) && nDoses >= 1 && nDoses <= 24)) return B('число введений в сутки (целое 1–24) не введено: суточная сумма кальция не проверена (G11)'); }
    const lim = op.maxDailyMmolKg !== undefined ? op.maxDailyMmolKg : op.mmolPerKg.hi;
    if (id === 'cagl' && !(typeof lim === 'number' && lim > 0)) return B('суточный предел кальция в варианте схемы не определён: расчёт не выдаётся (G11)');
    if (!op.critical && given + perKg * nDoses > lim + 1e-9) return B(`суточная сумма ${eRu(given + perKg * nDoses, 3)} ммоль/кг превысила бы максимум ${eRu(lim, 3)} ммоль/кг/сут`);
  }
  // G20 (аудит AUD-03): магний при разовой коррекции — суточная сумма по интервалу варианта источника (доза × 24/интервал); отдельного суточного максимума источник не задаёт
  if (id === 'mg' && !op.perDay && op.maxDailyMmolKg === undefined) {
    if (!eNonNeg(given)) return B('не введено поступление магния за последние 24 ч, ммоль/кг (0, если не вводился): суммарная суточная доза не проверена (G20)');
    const iv = Array.isArray(op.intervalH) ? Math.min(...op.intervalH) : op.intervalH;
    if (!(typeof iv === 'number' && iv > 0)) return B('интервал между введениями магния в варианте схемы не определён: суточная сумма не проверяется, расчёт не выдаётся (G20)');
    const nMax = Math.floor(24 / iv + 1e-9), n = o.timesPerDay, lim = op.mmolPerKg.hi * nMax;
    if (!(Number.isInteger(n) && n >= 1 && n <= nMax)) return B(`число введений магния в сутки: целое 1–${nMax} (источник — не чаще чем каждые ${iv} ч) (G20)`);
    if (given + perKg * n > lim + 1e-9) return B(`суточная сумма магния ${eRu(given + perKg * n, 3)} ммоль/кг (поступление за 24 ч + доза × ${n}) превысила бы ${eRu(lim, 3)} ммоль/кг/сут — наибольшую дозу варианта источника × ${nMax} введения в сутки (G20)`);
  }
  // продукт
  const prod = o.product || drug.product;
  if (!prod || !(prod.confirmed === true || prod.fromInstruction === true)) return B(`концентрация не подтверждена инструкцией конкретной ампулы (${drug.product.why}): введите концентрацию соли и её форму из инструкции`);
  const forms = ELY_FORMS[id], form = prod.form || (Object.keys(forms).length === 1 ? Object.keys(forms)[0] : null);
  if (!form || !forms[form]) return B('форма соли не выбрана или неизвестна: ' + Object.keys(forms).join(' или '));
  if (!ePos(prod.saltMgMl)) return B('концентрация соли, мг/мл: положительное число');
  const mmolMl = elyMmolPerMl(id, prod.saltMgMl, form), warnings = [];
  if (o.product && Math.abs(prod.saltMgMl - drug.product.saltMgMl) > 1e-9) warnings.push(`Введённая концентрация ${eRu(prod.saltMgMl, 2)} мг/мл отличается от перечня отделения (${drug.product.saltMgMl} мг/мл): подтвердите по ампуле.`);
  const stockMl = mmol / mmolMl, fv = o.finalVolumeMl, tmin = o.infusionMin;
  if (!ePos(fv)) return B('конечный объём раствора, мл: положительное число');
  if (!ePos(tmin)) return B('время введения, мин: положительное число');
  // время и скорость (E20)
  if (op.perDay) { if (Math.abs(tmin - 1440) > 1e-9) return B('суточная доза вводится только как непрерывная суточная инфузия (1440 мин); разовая или короткая инфузия суточной дозы не рассчитывается'); }
  else if (!op.infusionMin && !op.maxMinutes) return B('скорость введения для этого варианта источником не подтверждена: расчёт скорости не выдаётся');
  if (op.maxMinutes !== undefined && tmin > op.maxMinutes) return B(`время введения ${tmin} мин больше допустимых ${op.maxMinutes} мин для этого варианта`);
  if (op.infusionMin && tmin < op.infusionMin[0]) return B(`время введения ${tmin} мин меньше минимального ${op.infusionMin[0]} мин: быстрое введение не рассчитывается`);
  if (op.infusionMin && tmin > op.infusionMin[1]) warnings.push(`Время введения ${tmin} мин больше рекомендуемых ${op.infusionMin[1]} мин.`);
  if (stockMl > fv + 1e-9) return B(`объём концентрата ${eRu(stockMl, 3)} мл больше конечного объёма ${eRu(fv, 3)} мл`);
  if (stockMl < ELY_MIN_ML) return B(`объём отмеряемого концентрата ${stockMl.toFixed(4)} мл меньше ${String(ELY_MIN_ML).replace('.', ',')} мл: точно отмерить нельзя; нужна другая концентрация или предварительное разведение`);
  const conc = mmol / fv, saltConc = (mmol * forms[form].M) / fv, rate = (fv / tmin) * 60, rateMmolKgH = (perKg / tmin) * 60;
  if (rate < ELY_MIN_RATE_ML_H) return B(`скорость ${rate.toFixed(3)} мл/ч ниже шага дозатора`);
  if (op.rateMmolKgH !== undefined && rateMmolKgH > op.rateMmolKgH + 1e-9) return B(`скорость ${eRu(rateMmolKgH, 3)} ммоль/кг/ч превышает максимум варианта ${op.rateMmolKgH} ммоль/кг/ч`);
  // объём жидкости (E19)
  // E29: критическая коррекция KCl — один эпизод; расписание повторных введений по одному анализу не формируется
  if (op.critical === true && o.timesPerDay !== undefined && o.timesPerDay !== 1) return B('критическая коррекция калия рассчитывается как один эпизод (timesPerDay = 1): повторное введение — только после повторного анализа и оценки врача, расписание по одному анализу не формируется (E29)');
  const times = op.perDay ? 1 : op.critical === true ? 1 : o.timesPerDay;
  if (!op.perDay && !(Number.isInteger(times) && times >= 1 && times <= 24)) return B('число введений в сутки (целое 1–24) не введено: суточный объём не проверен');
  const fg = fluidGuard(o, fv * times); if (fg) return B(fg);
  if (id === 'kcl') {
    if (op.critical === true) warnings.push('Один эпизод критической коррекции: следующее введение — только после повторного анализа калия и оценки врача (E29).');
    if (o.access !== 'peripheral' && o.access !== 'central') return B('не указан венозный доступ: peripheral или central');
    if (o.diluent !== 'nacl' && o.diluent !== 'glucose') return B('не указан растворитель: nacl или glucose');
    if (typeof o.ecgMonitoring !== 'boolean') return B('не указан режим мониторинга (ЭКГ): подтвердите true или false');
    const crit = op.critical === true, central = o.access === 'central';
    if (crit) {
      if (o.ecgMonitoring !== true) return B('критическая гипокалиемия: нужен подтверждённый непрерывный ЭКГ-контроль');
      const lim = central ? 0.5 : o.noCentralAccessException === true ? 0.1 : 0.04;
      if (conc > lim + 1e-9) return B(`концентрация калия ${eRu(conc * 1000, 1)} ммоль/л выше допустимой ${eRu(lim * 1000, 0)} ммоль/л для ${central ? 'центрального' : o.noCentralAccessException ? 'периферического (исключение ANMF при критической гипокалиемии без центрального доступа)' : 'периферического'} доступа`);
      if (o.diluent === 'glucose') return B('при критической гипокалиемии калий не разводят глюкозой (ANMF): используйте NaCl 0,9 %');
      if (conc > 0.04 + 1e-9) warnings.push('Концентрация >40 ммоль/л допущена только по специальной схеме критической гипокалиемии (ANMF): подтверждение врача и мониторинг обязательны.');
    } else {
      if (conc > 0.04 + 1e-9) return B(`концентрация калия ${eRu(conc * 1000, 1)} ммоль/л выше 40 ммоль/л: специальные концентрации ANMF относятся только к критической гипокалиемии, для поддерживающего введения верхний предел вне 40 ммоль/л источник не задаёт`);
      if (o.ecgMonitoring === false) warnings.push('Мониторинг ЭКГ не подтверждён: ANMF — непрерывный кардиореспираторный мониторинг.');
    }
  }
  if (id === 'cagl') { if (conc > 0.1 + 1e-9) return B(`концентрация кальция ${eRu(conc, 3)} ммоль/мл выше 0,1 ммоль/мл (концентрация приготовления ANMF; верхний предел источник не называет — допущение разработчика)`); }
  if (id === 'mg') { if (saltConc > 200 + 1e-9) return B(`концентрация магния сульфата ${eRu(saltConc, 1)} мг/мл выше 200 мг/мл (ANMF: разводить до 20 % и менее)`); }
  return { clinicalReady: false, provisional: sc.status === 'provisional' || undefined, scheme: o.scheme, option: op.label, elem: ELY_ELEM_OF[id], mmol, mEq: mmol * ELY_ELEM[ELY_ELEM_OF[id]].z, mgElem: mmol * ELY_ELEM[ELY_ELEM_OF[id]].mass, mgSalt: mmol * forms[form].M, form, saltMgMl: prod.saltMgMl, mmolPerMlStock: mmolMl, stockMl, diluentMl: fv - stockMl, finalVolumeMl: fv, finalConcMmolMl: conc, finalConcMmolL: conc * 1000, finalConcSaltMgMl: saltConc, infusionMin: tmin, rateMlH: rate, rateMmolKgH, mmolPerKg: perKg, dayVolumeMl: fv * times, warnings: (sc.warnings || []).concat(warnings) };
}
function naclPrep(o, sc, kg, B) {
  const op = pickOption(o, sc, B); if (op.blocked) return op;
  if (op.mlPerKg === undefined) { // поддерживающее: суточная доза в ммоль Na
    const mmol = o.mmol; if (!ePos(mmol)) return B('доза: положительное число, ммоль натрия');
    const perKg = mmol / kg, hi = op.mmolPerKg.hi;
    if (perKg < op.mmolPerKg.lo * 0.99 - 1e-12 || perKg > hi + 1e-9) return B(`доза ${eRu(perKg, 3)} ммоль/кг вне диапазона ${eRu(op.mmolPerKg.lo, 2)}–${eRu(hi, 2)} ммоль/кг/сут: допуск 1 % только вниз`);
    if (!ePos(o.infusionMin) || Math.abs(o.infusionMin - 1440) > 1e-9) return B('суточная доза вводится только как непрерывная суточная инфузия (1440 мин)');
    const v = mmol / 0.154; if (v < ELY_MIN_ML) return B('объём меньше 0,1 мл');
    const fg = fluidGuard(o, v); if (fg) return B(fg);
    return { clinicalReady: false, scheme: o.scheme, provisional: sc.status === 'provisional' || undefined, mmol, volumeMl: v, rateMlH: v / 24, stockMmolMl: 0.154, dayVolumeMl: v, warnings: sc.warnings };
  }
  const ml = o.volumeMl; if (!ePos(ml)) return B('объём болюса: положительное число, мл');
  const perKg = ml / kg;
  if (perKg < op.mlPerKg.lo * 0.99 - 1e-12 || perKg > op.mlPerKg.hi + 1e-9) return B(`объём ${eRu(perKg, 2)} мл/кг вне диапазона ${op.mlPerKg.lo}–${op.mlPerKg.hi} мл/кг: допуск 1 % только вниз`);
  const fg = fluidGuard(o, ml); if (fg) return B(fg);
  return { clinicalReady: false, scheme: o.scheme, provisional: sc.status === 'provisional' || undefined, volumeMl: ml, mlPerKg: perKg, mmolNa: ml * 0.154, rateMlH: undefined, rateNote: 'скорость источником не задана: по клиническому ответу, решение врача', dayVolumeMl: ml, warnings: sc.warnings };
}
function gluPrep(o, sc, kg, B) {
  const op = pickOption(o, sc, B); if (op.blocked) return op;
  if (op.girMgKgMin) { // поддерживающая инфузия
    const g = o.girMgKgMin, conc = o.concMgMl;
    if (!ePos(g)) return B('GIR, мг/кг/мин: положительное число');
    if (!eNonNeg(o.otherGirMgKgMin)) return B('GIR из других источников (ПП, лекарства) не введён (0, если нет): суммарный GIR не проверен');
    if (!ePos(conc) || conc > 500) return B('концентрация глюкозы, мг/мл: положительное число ≤500');
    if (!(o.concConfirmed === true)) return B('концентрация глюкозы не подтверждена по упаковке или инструкции: расчёт скорости не выдаётся');
    if (o.access !== 'peripheral' && o.access !== 'central') return B('не указан венозный доступ: peripheral или central');
    const total = g + o.otherGirMgKgMin;
    if (total > op.max + 1e-9) return B(`суммарный GIR ${eRu(total, 2)} мг/кг/мин выше максимума ${op.max} по РК`);
    if (total < op.min - 1e-9) return B(`суммарный GIR ${eRu(total, 2)} мг/кг/мин ниже минимума ${op.min} по РК`);
    const osm = (conc * 1000 / 1000) * 7 - 50; // формула РК: глюкоза г/л × 7 − 50; 1 мг/мл = 1 г/л
    if (o.access === 'peripheral' && (conc > 125 + 1e-9 || osm >= 900)) return B(`для периферического доступа РК не рекомендует глюкозу >12,5 % и осмолярность ≥900 мосм/л (здесь ${eRu(conc / 10, 1)} %, ≈${eRu(osm, 0)} мосм/л)`);
    const rate = (g * kg * 60) / conc; if (rate < ELY_MIN_RATE_ML_H) return B('скорость ниже шага дозатора');
    const fg = fluidGuard(o, rate * 24); if (fg) return B(fg);
    return { clinicalReady: false, scheme: o.scheme, girMgKgMin: g, totalGirMgKgMin: total, concMgMl: conc, osmolarityMosmL: osm, rateMlH: rate, dayVolumeMl: rate * 24, warnings: sc.warnings.concat(total < op.girMgKgMin.lo - 1e-9 || total > op.girMgKgMin.hi + 1e-9 ? ['Суммарный GIR вне ориентировочного диапазона для суток жизни — решение врача.'] : []), provisional: true };
  }
  const mg = o.doseMg; if (!ePos(mg)) return B('доза: положительное число, мг глюкозы');
  if (mg > op.doseMg.hi + 1e-9 || mg < op.doseMg.lo * 0.99 - 1e-12) return B(`доза ${eRu(mg / kg, 2)} мг/кг вне схемы 200 мг/кг: допуск 1 % только вниз`);
  if (o.concConfirmed !== true) return B('концентрация 10 % не подтверждена по упаковке: объём не выдаётся');
  const ml = mg / ely.glu10.product.saltMgMl; if (ml < ELY_MIN_ML) return B('объём меньше 0,1 мл');
  const fg = fluidGuard(o, ml); if (fg) return B(fg);
  return { clinicalReady: false, scheme: o.scheme, provisional: true, doseMg: mg, volumeMl: ml, mlPerKg: ml / kg, stockMgMl: 100, dayVolumeMl: ml, warnings: sc.warnings.concat(['Скорость мини-болюса источник не называет — решение врача.']) };
}

// ── поступление электролитов в составе ПП: только проверка введённых врачом чисел, ядро ПП не вызывается
function elyPnCheck(p, intakes) {
  const B = (blocked) => ({ clinicalReady: false, blocked });
  const errors = [];
  if (!p || typeof p !== 'object') return B('нет данных пациента');
  for (const k of ['kg', 'gaW', 'gaD', 'pnaD']) if (!ELY_FIELDS[k][0](p[k])) errors.push(ELY_FIELDS[k][1]);
  if (!ELY_FIELDS.phase[0](p.phase)) errors.push(ELY_FIELDS.phase[1]);
  if (errors.length) return B('входные данные: ' + errors.join('; '));
  if (!intakes || typeof intakes !== 'object' || !Object.keys(intakes).length) return B('не введено ни одного электролита: проверять нечего (отсутствующее поступление нулём не считается)');
  const g = elyWeightGroup(p);
  const out = { clinicalReady: false, group: g, items: {}, warnings: [] };
  if (p.phase !== 'I' && elyDay(p) < 2) out.warnings.push(`Фаза ${p.phase} при возрасте ${p.pnaD} сут: РК относит начало к фазе I (убыль массы 2–5 суток); фаза выбрана врачом, согласованность не подтверждена (E27).`);
  for (const el of ['Na', 'K', 'Cl', 'Ca', 'Mg']) {
    const x = intakes[el]; if (x === undefined) continue;
    if (!x || !eNonNeg(x.pn) || !(x.extra === undefined || eNonNeg(x.extra))) return B(`${el}: нужны оба числа {pn, extra} ≥0 ммоль/кг/сут (pn — из ПП; extra — дополнительно, можно 0)`);
    if (x.extra === undefined) return B(`${el}: дополнительное поступление extra не введено (0, если нет)`);
    const total = x.pn + x.extra;
    let r, src = 'РК, ПП 2023';
    if (el === 'Ca' || el === 'Mg') { const grp = p.group; if (!ELY_FIELDS.group[0](grp)) return B('для Ca и Mg нужна группа таблицы 6: early, growing или term'); r = KZ_CAPMG[grp][el]; src = 'РК, ПП 2023, табл. 6'; }
    else if (g === 'edge') { out.items[el] = { total, status: 'ambiguous', reason: 'масса ровно 1,5 кг: группа таблицы не определена (E14)' }; continue; }
    else r = elyKzRange(el, p.phase, p, g);
    if (!r) { out.items[el] = { total, status: 'nodata', reason: el === 'Mg' ? 'для этой группы таблица 6 задаёт магний в мг, не в ммоль' : 'фаза I в таблице 3 только для суток 1–5' }; continue; }
    const lo = r[0], hi = r[1], ext = r[2];
    let status = 'within';
    if (total > (ext !== undefined ? ext : hi) + 1e-9) status = 'above-max'; else if (total > hi + 1e-9) status = 'above-range-needs-doctor'; else if (total < lo - 1e-9) status = 'below';
    if (el === 'Ca' && total > 3 + 1e-9) status = 'above-max';
    out.items[el] = { total, pn: x.pn, extra: x.extra, range: [lo, hi], extHi: ext, status, src };
    if (status !== 'within') out.warnings.push(`${el}: ${eRu(total, 2)} ммоль/кг/сут — ${status === 'below' ? 'ниже' : 'выше'} диапазона ${lo}–${hi}${ext !== undefined ? ' (' + ext + ')' : ''} по таблице источника.`);
  }
  const I = out.items;
  if (I.Na && I.K && I.Cl && [I.Na, I.K, I.Cl].every((x) => x.status !== 'nodata' && x.status !== 'ambiguous')) {
    const d = I.Na.total + I.K.total - I.Cl.total; out.chlorideBalance = { naPlusKMinusCl: d, ok: d >= 1 - 1e-9 && d <= 2 + 1e-9 };
    if (!out.chlorideBalance.ok) out.warnings.push(`(Na + K) − Cl = ${eRu(d, 2)} ммоль/кг/сут; РК: 1–2.`);
  } else out.chlorideBalance = null;
  const vals = Object.values(I);
  out.status = vals.some((x) => x.status === 'above-max') ? 'blocked' : vals.some((x) => x.status === 'ambiguous') ? 'ambiguous' : vals.some((x) => x.status === 'nodata') ? 'incomplete' : out.warnings.length ? 'provisional' : 'ok';
  if (!eAllFinite(out)) return B('результат не конечное число');
  return out;
}

// ── реестр спорных мест и неподтверждённых данных
const ELY_ISSUES = [
  { id: 'E01', drug: 'kcl', kind: 'неподтверждённая концентрация', text: 'Перечень отделения: «калия хлорид 40 мг/мл» (0,537 ммоль/мл по формуле). Инструкция ампулы не сверена; в ANMF ампула 10 ммоль/10 мл (1 ммоль/мл), в РК РДС — 7,5 %, в РК ПП — 3 % (делитель 0,4 ммоль/мл). Мл блокируются, пока врач или фармацевт не введёт концентрацию по ампуле.' },
  { id: 'E02', drug: 'cagl', kind: 'неподтверждённая форма', text: 'Перечень: «кальция глюконат 10 %». Форма соли не названа: безводная даёт ≈0,232 ммоль/мл (РК: 0,23), моногидрат ≈0,223 ммоль/мл (ANMF: 0,22). Выбор формы — за инструкцией ампулы.' },
  { id: 'E03', drug: 'mg', kind: 'неподтверждённая форма', text: 'Перечень: магния сульфат 25 % (250 мг/мл). Гептагидрат даёт ≈1,01 ммоль/мл, безводная — ≈2,08 ммоль/мл; ампулы ANMF 49,3 % (2 ммоль/мл). Форма и состав — по инструкции ампулы.' },
  { id: 'E04', drug: 'kcl', kind: 'расхождение источников', text: 'Дозы РК по калию разнесены по протоколам с разными концентрациями (7,5 %, 3 %); в РК нет дозы коррекции гипокалиемии (расчёт заблокирован, nodata). ANMF дозирует 2–5 ммоль/кг/сут и 0,5 ммоль/кг/ч до 2 ч при критической гипокалиемии.' },
  { id: 'E05', drug: 'kcl', kind: 'восстановленный источник', text: 'ANMF KCl v4.1, раздел Evidence, стр. 4–5 (по сообщению независимого ревью после проверки оригинала; в этой среде PDF не открывался): переходная фаза 0–3, промежуточная 1–3, стабильная <1500 г 2–5, от 1500 г 1,5–3 ммоль/кг/сут (ESPGHAN 2018). Включено как предварительная поддерживающая схема ANMF, не утверждено для отделения; фаза выбирается врачом.' },
  { id: 'E06', drug: 'kcl', kind: 'подтверждено ревью', text: 'Стр. 2–3 ANMF подтверждают специальные схемы критической коррекции (0,1 и 0,5 ммоль/мл). Применяются только при критической гипокалиемии, с решением врача, ЭКГ и проверкой концентрации; периферический предел 40 ммоль/л; 0,1 ммоль/мл периферически — исключение без центрального доступа; на поддерживающее введение не распространяются.' },
  { id: 'E07', drug: 'cagl', kind: 'расхождение источников', text: 'ANMF: 1 ммоль Ca = 40,45 мг; по атомной массе 40,08 мг. Модуль считает по 40,078; расхождение около 1 %.' },
  { id: 'E08', drug: 'cagl', kind: 'допущение разработчика', text: 'Предел концентрации кальция 0,1 ммоль/мл взят из приготовления ANMF; верхний предел источник не называет.' },
  { id: 'E09', drug: 'cagl', kind: 'безопасность', text: 'РК (ПП 2023) и ANMF: глюконат кальция в стеклянных флаконах содержит алюминий и не должен использоваться при ПП и длительном введении; в схеме ПП отделения глюконат кальция присутствует — требует решения врача и фармацевта (ядро ПП не менялось).' },
  { id: 'E10', drug: 'cagl', kind: 'пробел источника', text: 'РК: дозы кальция при гипокальциемии вне заменного переливания нет; в РК заменное переливание — «1–2 мл 10 % на каждые 100 мл замещающей среды», в ANMF — 0,23 ммоль/кг.' },
  { id: 'E11', drug: 'mg', kind: 'пробел источника', text: 'РК: дозы коррекции гипомагниемии нет; табл. 6 РК для группы «0–6 мес» даёт магний только в мг. ANMF: другие показания (лёгочная гипертензия, асфиксия, torsades, тетания) не включены в расчёт.' },
  { id: 'E12', drug: 'mg', kind: 'допущение разработчика', text: 'Предел концентрации магния сульфата ≤20 % (200 мг/мл) — формулировка ANMF «magnesium 20 % or less», единицу (сульфат или элемент) источник не уточняет.' },
  { id: 'E13', drug: 'nacl', kind: 'срок пересмотра', text: 'ANMF NaCl 0,9 % v2.0: срок пересмотра 21/05/2026 прошёл; NaCl 3 % v3.0 — 18/02/2026 прошёл. NaCl 3 % в перечне отделения нет, расчёт не выдаётся; у 3 % в извлечении потерян стартовый болюс при тяжёлой гипонатриемии. NaCl 20 % (v3.0, пересмотр 18/02/2026 прошёл) и 23,4 % (v4.0) в перечне отделения нет и не включены.' },
  { id: 'E14', drug: 'nacl', kind: 'неясная граница', text: 'Табл. 3–5 РК делят недоношенных на «>1500 г» и «<1500 г» без значения 1500 г и без указания, о какой массе (рождения или текущей) речь; модуль берёт текущую массу, при ровно 1,5 кг требует выбор врача.' },
  { id: 'E15', drug: 'все', kind: 'допущение разработчика', text: 'Сутки жизни = завершённые сутки + 1 (таблица 3 РК, фаза I); фаза водно-электролитного обмена (I, II, III) и группа таблицы 6 выбираются врачом, не определяются автоматически.' },
  { id: 'E16', drug: 'glu10', kind: 'пробел источника', text: 'РК: доза 10 % глюкозы при гипогликемии — в рисунке протокола, текстом нет (nodata); AAP: мини-болюс 200 мг/кг без скорости и порогов; в ANMF есть только монография «Glucose 40 %» (v4.0, 17/07/2025) — оральный буккальный гель (0,5 мл/кг = 200 мг/кг, ≥35 нед), в/в глюкозы и декстрозы в списке ANMF нет; в этап не включена. Поддерживающая инфузия — только проверка диапазона GIR табл. 2 РК.' },
  { id: 'E17', drug: 'все', kind: 'допущение разработчика', text: 'Минимальный отмеряемый объём концентрата 0,1 мл и скорость 0,1 мл/ч; допуск 1 % только вниз; точность шприцев и дозаторов не подтверждена (как A35, S31).' },
  { id: 'E18', drug: 'все', kind: 'граница модуля', text: 'Электролиты в составе ПП проверяются отдельной функцией по числам, введённым врачом; ядро ПП не вызывается, готовые расчёты попадают в расчёт ПП только через лист назначений (orders.js).' },
  { id: 'E19', drug: 'все', kind: 'контроль объёма жидкости', text: 'Допустимый суточный объём жидкости и объём других инфузий и ПП вводит врач; без них мл и скорость не выдаются. Пределов без источника модуль не устанавливает (ревью E19).' },
  { id: 'E20', drug: 'cagl/mg/kcl/nacl', kind: 'суточные дозы', text: 'Суточные дозы РК (табл. 3–6, ANMF/ESPGHAN) вводятся только как непрерывная суточная инфузия 1440 мин; разовая инфузия суточной дозы блокируется; ЧСС <100 и прочие проверки безопасности кальция действуют для любой схемы (ревью E20).' },
  { id: 'E21', drug: 'nacl', kind: 'скорость', text: 'Скорость болюса NaCl 0,9 % источники не задают (по клиническому ответу): числовая скорость не выдаётся; нужны подтверждение гиповолемии и ранее введённые болюсы; решение врача при сердечной и почечной недостаточности и повторных болюсах.' },
  { id: 'E22', drug: 'glu10', kind: 'допущение разработчика', text: 'AAP 2011 относится к поздним недоношенным и доношенным (≥34 нед); для глубоко недоношенных болюс блокируется. Полный текст AAP в среде недоступен (получен только реферат), пороги не подтверждены; согласованность симптомов с гликемией проверяется по условному порогу 2,6 ммоль/л (допущение, сверить с полным текстом AAP).' },
  { id: 'E23', drug: 'glu10', kind: 'допущение разработчика', text: 'Поддерживающая инфузия глюкозы: требуются подтверждённая концентрация, венозный доступ, GIR из других источников и суточный объём; для периферического доступа проверяется РК (≤12,5 %, осмолярность <900 мосм/л по формуле РК); верхнего предела для центрального доступа в РК нет.' },
  { id: 'E24', drug: 'kcl', kind: 'подтверждения врача', text: 'KCl: перед расчётом нужны решение врача, венозный доступ, растворитель, режим ЭКГ, предыдущее поступление калия за 24 ч, давность анализа калия; специальные концентрации ANMF (0,1 и 0,5 ммоль/мл) только для критической гипокалиемии; при поддерживающем введении предел 40 ммоль/л.' },
  { id: 'E25', drug: 'все', kind: 'проверка ПП', text: 'elyPnCheck: пустой ввод блокируется, отсутствующие значения нулями не считаются, статусы nodata и ambiguous дают общий статус incomplete и ambiguous, баланс (Na+K)−Cl считается только при полном наборе.' },
  { id: 'E26', drug: 'все', kind: 'численная устойчивость', text: 'Конечность проверяется не только у входов, но и у всех результатов (мг, мЭкв, концентрации, скорости, суммы); значения вида Number.MAX_VALUE блокируются.' },
  { id: 'E27', drug: 'все', kind: 'допущение разработчика', text: 'Согласованность фазы водно-электролитного обмена и возраста: фаза II или III в первые сутки жизни — предупреждение (РК относит убыль массы 2–5 суток к фазе I); фаза определяется врачом, границы в РК по дням не заданы.' },
  { id: 'E28', drug: 'glu10', kind: 'неполный источник', text: 'AAP 2011 (Pediatrics 127:575): страница издателя недоступна из среды, реферат подтверждает область применения (поздние недоношенные и доношенные) и отсутствие единого порога гликемии; пороги и алгоритм сверить по полному тексту.' },
  { id: 'G11', drug: 'cagl', kind: 'исправлено в v1.3', text: 'Кальций: проверка суточной суммы обязательна для любого варианта и учитывает число введений в сутки (поступление за 24 ч + доза × число введений ≤ предела варианта); число введений — целое 1–24, иначе блок. Лекарственные пределы на ПП не переносятся.' },
  { id: 'G20', drug: 'mg', kind: 'исправлено в v1.3.2', text: 'Магний (коррекция ANMF, разовая доза каждые 8 ч): обязательны поступление магния за 24 ч и число введений в сутки (не более 24/интервал = 3); суточная сумма (поступление + доза × число введений) не выше наибольшей дозы варианта × 3 = 0,6 ммоль/кг/сут. Отдельного суточного максимума источник не задаёт — предел выведен из интервала источника (допущение разработчика), аудит AUD-03.' },
  { id: 'G25', drug: 'cagl', kind: 'клиническое решение', text: 'Кальций в проверке ПП по КП РК (elyPnCheck, таблица 6): группа «растущие недоношенные» допускает до 3,5 ммоль/кг/сут, но действует общий потолок 3 ммоль/кг/сут (ANMF Calcium Gluconate — для коррекции, ПП ANMF исключает). Аудит AUD-02: 3,2 ммоль/кг/сут блокируется как above-max. Защитный потолок программно НЕ ослаблен: какой предел применять для ПП по КП РК — решение врача и фармацевта.' },
  { id: 'G26', drug: 'all', kind: 'клиническое решение', text: 'Предупреждение о риске рефидинг-синдрома в расчёте ПП (pn-checks.js, аудит AUD-04): показывается при массе при рождении < 1000 г или ГВ < 28 нед и назначенном белке/глюкозе; текст — контроль фосфора, кальция, магния и калия, фосфат парентерально программой не рассчитывается. Критерии риска и срок контроля — допущение разработчика, дозы не меняются. Решение врача: какие пациенты входят в группу риска, на какие сутки и каким набором анализов контролировать.', src: 'Аудит Gemini AUD-04 (11.12.2026); заключение ChatGPT к аудиту. Критерии не взяты из протокола РК.' },
  { id: 'G27', drug: 'all', kind: 'клиническое решение', text: 'Предупреждение о СУГ выше 12 мг/кг/мин (pn-checks.js, аудит AUD-05): учитывает основной раствор и носители инфузий; растворитель инотропов — только справочно, если модуль инотропов дал полный итог для той же массы. Порог 12 взят из заключения ChatGPT к аудиту, в протоколе РК/ANMF для ПП не сверен; дозу программа не меняет. Решение врача: подтвердить порог, отдельные пороги по возрасту и источникам глюкозы.', src: 'Аудит Gemini AUD-05 (11.12.2026); заключение ChatGPT к аудиту. Порог не сверен с протоколом.' },
];

if (typeof module !== 'undefined') module.exports = { ely, ELY_IDS, ELY_NAMES, ELY_STATUS, ELY_CHECKED_ON, ELY_ISSUES, ELY_FORMS, ELY_ELEM, KZ_PN, KZ_CAPMG, elyConv, elyMmolPerMl, elyCheck, elyPlan, elyPrep, elyPnCheck };
