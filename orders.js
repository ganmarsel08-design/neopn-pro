'use strict';
// Лист назначений из вкладок препаратов (решение врача 11.12.2026: результаты вкладок автоматически попадают в расчёт ПП).
// Модуль только переносит ГОТОВЫЕ результаты вкладок в уже существующие поля ввода ПП:
//   • болюсы и короткие инфузии — объёмом в «Препараты + растворители, мл» (без состава: ядро помечает СУГ и электролиты неполными, как при ручном вводе);
//   • непрерывные инфузии с известным составом (инотропы, глюкоза 10 % по СУГ, NaCl 0,9 % на сутки, соль на NaCl 0,9 % за 24 ч) — строкой таблицы «Инфузии».
// Формулы, дозы, схемы модулей и ядро ПП не меняются; clinicalReady остаётся false. Заблокированный вкладкой расчёт в лист не попадает (адаптер возвращает null).
// Число введений в сутки берётся из схемы, только если оно однозначно (интервал делит сутки нацело); иначе его вводит врач —
// до этого объём не учитывается и печать блокируется. Масса во вкладке, не совпадающая с массой ПП, — тоже блок печати.
// Введение не в/в (внутрь, в/м, интратрахеально, в глаза) показывается в листе и печати, но в объём ПП не входит.

const ORD_W_TOL_G = 0.5;            // г: допуск совпадения массы вкладки и ПП (как при переносе массы во вкладку инотропов)
const ORD_NACL_MMOL_ML = 0.154;     // NaCl 0,9 % (то же значение, что в модулях инотропов и электролитов)
const ORD_ROUTE_RU = { iv: 'в/в', lipid: 'в жировую эмульсию', oral: 'внутрь', im: 'в/м', ett: 'интратрахеально', rectal: 'ректально', neb: 'ингаляционно', eye: 'в глаза', unknown: 'путь не указан' };
const ORD_COUNTED = ['iv', 'lipid'];  // пути, объём которых входит в в/в жидкость ПП
const ORD_ION_OF = { kcl: 'k', cagl: 'ca', mg: 'mg' };

const ordPos = (x) => typeof x === 'number' && Number.isFinite(x) && x > 0;
const ordF = (x, k = 2) => String(Math.round(x * 10 ** k) / 10 ** k).replace('.', ',');
// '' → undefined, '1,5' → 1.5, мусор → NaN (как numStrict в pn-checks.js; отдельная копия — модуль без зависимостей)
const ordNum = (v) => { if (typeof v === 'number') return Number.isFinite(v) ? v : NaN; const s = String(v ?? '').trim(); if (s === '') return undefined; return /^(\d+([.,]\d*)?|[.,]\d+)$/.test(s) ? Number(s.replace(',', '.')) : NaN; };

function ordTimes(intervalH) {
  const h = Array.isArray(intervalH) ? (intervalH.length && intervalH.every((v) => v === intervalH[0]) ? intervalH[0] : undefined) : intervalH;
  if (!ordPos(h) || h > 24) return undefined;
  const t = 24 / h;
  return Math.abs(t - Math.round(t)) < 1e-9 ? Math.round(t) : undefined;
}
function ordRoute(r) {
  if (r === undefined || r === null || r === '') return 'unknown';
  if (ORD_ROUTE_RU[r]) return r;
  const s = String(r);
  if (/в\/в/.test(s) && !/или/.test(s)) return 'iv';
  if (/внутрь/.test(s) && !/или/.test(s)) return 'oral';
  if (/интратрах/.test(s)) return 'ett';
  return 'unknown';
}
const ordOk = (prep) => !!prep && !prep.blocked;

// Общая запись листа. kind: 'bolus' — объём в «Препараты + растворители»; 'cont' — непрерывно 24 ч без состава (туда же);
// 'infusion' — строка «Инфузии» с составом (inf).
function ordMk(x) {
  const o = { key: x.key, module: x.module, id: x.id, name: x.name, dose: x.dose, route: x.route, kind: x.kind, kg: x.kg,
    perDoseMl: x.perDoseMl, times: x.times, timesFrom: x.times !== undefined ? x.timesFrom || 'схема' : undefined, rateMlH: x.rateMlH, dayMl: x.dayMl, inf: x.inf, note: x.note };
  if (o.kind === 'bolus' && o.dayMl === undefined && o.times !== undefined && ordPos(o.perDoseMl)) o.dayMl = o.perDoseMl * o.times;
  o.sig = JSON.stringify([o.key, o.dose, o.route, o.kind, o.kg, o.perDoseMl, o.times, o.rateMlH, o.dayMl, o.inf]);
  return o;
}

// Антибиотики: в/в (приготовление считается только для в/в). Кратность — из интервала варианта; нагрузочная доза и интервал по ТЛМ — решает врач.
function ordAbx({ id, name, prep, opt, doseMg, kg }) {
  if (!ordOk(prep) || !ordPos(prep.volumeMl)) return null;
  const inRange = opt && opt.doseMg && doseMg >= opt.doseMg.lo - 1e-9 && doseMg <= opt.doseMg.hi + 1e-9;
  const loading = !!(opt && ordPos(opt.loadingMg) && !inRange);
  const times = !opt || loading || opt.intervalNote ? undefined : ordTimes(opt.intervalH);
  return ordMk({ key: 'abx:' + id, module: 'abx', id, name, dose: ordF(doseMg) + ' мг', route: 'iv', kind: 'bolus', kg, perDoseMl: prep.volumeMl, times,
    note: loading ? 'нагрузочная доза' : opt && opt.intervalNote ? 'интервал по результату ТЛМ' : undefined });
}
// Лёгкие, ОАП, флуконазол: путь — выбранный во вкладке.
function ordS3({ id, name, prep, opt, route, kg }) {
  if (!ordOk(prep) || !ordPos(prep.volumeMl)) return null;
  const times = opt ? ordTimes(opt.intervalH !== undefined ? opt.intervalH : opt.everyH) : undefined;
  return ordMk({ key: 's3:' + id, module: 's3', id, name, dose: ordF(prep.doseMg) + ' мг', route: ordRoute(route), kind: 'bolus', kg, perDoseMl: prep.volumeMl, times });
}
// Электролиты и растворы: суточный объём вкладки; непрерывные растворы известного состава — строкой «Инфузии».
function ordEly({ id, name, prep, diluent, kg }) {
  if (!ordOk(prep)) return null;
  const base = { key: 'ely:' + id, module: 'ely', id, name, route: 'iv', kg };
  const row = (rate, c) => ({ rate, hours: 24, glucose: 0, na: 0, k: 0, ca: 0, mg: 0, cl: 0, osm: '', ...c });
  if (prep.girMgKgMin !== undefined && ordPos(prep.rateMlH) && ordPos(prep.concMgMl))
    return ordMk({ ...base, dose: 'СУГ ' + ordF(prep.girMgKgMin) + ' мг/кг/мин', kind: 'infusion', rateMlH: prep.rateMlH, dayMl: prep.rateMlH * 24,
      inf: row(prep.rateMlH, { glucose: prep.concMgMl / 10, osm: ordPos(prep.osmolarityMosmL) ? prep.osmolarityMosmL : '' }) });
  if (id === 'nacl' && ordPos(prep.rateMlH) && prep.stockMmolMl === ORD_NACL_MMOL_ML)
    return ordMk({ ...base, dose: ordF(prep.mmol) + ' ммоль Na/сут', kind: 'infusion', rateMlH: prep.rateMlH, dayMl: prep.rateMlH * 24,
      inf: row(prep.rateMlH, { na: ORD_NACL_MMOL_ML, cl: ORD_NACL_MMOL_ML }) });
  if (prep.stockMl !== undefined && ordPos(prep.finalVolumeMl) && ordPos(prep.dayVolumeMl)) {
    const dose = ordF(prep.mmol, 3) + ' ммоль ' + (prep.elem || ''), ion = ORD_ION_OF[id];
    if (prep.infusionMin === 1440 && diluent === 'nacl' && ion && ordPos(prep.rateMlH) && ordPos(prep.finalConcMmolMl)) {
      const naDil = ORD_NACL_MMOL_ML * prep.diluentMl / prep.finalVolumeMl;
      return ordMk({ ...base, dose, kind: 'infusion', rateMlH: prep.rateMlH, dayMl: prep.rateMlH * 24,
        inf: row(prep.rateMlH, { [ion]: prep.finalConcMmolMl, na: naDil, cl: naDil + (id === 'kcl' ? prep.finalConcMmolMl : 0) }) });
    }
    const t = prep.dayVolumeMl / prep.finalVolumeMl, times = Math.abs(t - Math.round(t)) < 1e-9 && Math.round(t) >= 1 ? Math.round(t) : undefined;
    return ordMk({ ...base, dose, kind: 'bolus', perDoseMl: prep.finalVolumeMl, times, timesFrom: 'вкладка', dayMl: times !== undefined ? prep.dayVolumeMl : undefined });
  }
  if (!ordPos(prep.volumeMl)) return null;
  const dose = prep.doseMg !== undefined ? ordF(prep.doseMg, 0) + ' мг' : prep.mlPerKg !== undefined ? ordF(prep.mlPerKg, 1) + ' мл/кг' : ordF(prep.volumeMl) + ' мл';
  return ordMk({ ...base, dose, kind: 'bolus', perDoseMl: prep.volumeMl, times: undefined, note: 'болюс: число введений за сутки определяет врач' });
}
// Витамины и прочее: путь — из варианта схемы; Виталипид — суточная доза в жировую эмульсию.
function ordS5({ id, name, prep, opt, dose, kg }) {
  if (!ordOk(prep)) return null;
  const unit = opt && opt.unit ? ' ' + opt.unit : '', base = { key: 's5:' + id, module: 's5', id, name, dose: ordF(dose, 3) + unit, kg };
  if (id === 'vitalip') return ordPos(prep.volumeMl) ? ordMk({ ...base, route: 'lipid', kind: 'bolus', perDoseMl: prep.volumeMl, times: 1, timesFrom: 'суточная доза схемы' }) : null;
  const route = ordRoute(opt && opt.route);
  if (opt && opt.mode === 'infusion' && ordPos(prep.rateMlH)) return ordMk({ ...base, route, kind: 'cont', rateMlH: prep.rateMlH, dayMl: prep.rateMlH * 24, times: 1, timesFrom: 'непрерывно 24 ч' });
  if (!ordPos(prep.volumeMl)) return ordMk({ ...base, route: route === 'unknown' ? 'oral' : route, kind: 'bolus', perDoseMl: undefined, times: undefined });
  return ordMk({ ...base, route, kind: 'bolus', perDoseMl: prep.volumeMl, times: opt ? ordTimes(opt.intervalH) : undefined });
}
// Инотропы: непрерывно 24 ч; состав — растворитель, как во вкладке (глюкоза 5 % или NaCl 0,9 %). Вспомогательные вещества ампул не учитываются (как во вкладке).
function ordIno({ item, run, rate, kg }) {
  if (!ordOk(run) || !ordPos(run.dayMl) || !ordPos(rate)) return null;
  return ordMk({ key: 'ino:' + item.id, module: 'ino', id: item.id, name: item.n, dose: ordF(rate) + ' мл/ч = ' + ordF(run.doseUgKgMin) + ' мкг/кг/мин', route: 'iv', kind: 'infusion', kg,
    rateMlH: rate, dayMl: run.dayMl,
    inf: { rate, hours: 24, glucose: run.glucoseMg / run.dayMl / 10, na: run.naMmol / run.dayMl, k: 0, ca: 0, mg: 0, cl: run.clMmol / run.dayMl, osm: '' } });
}

// Состояние записи относительно текущего ввода ПП: ok — учтено; info — не в/в, не учитывается; weight / pending — не учтено, печать заблокирована.
function ordEval(x, pnWeightG, docTimes) {
  const e = { ...x, state: 'ok', reason: '' };
  if (!ORD_COUNTED.includes(x.route)) {
    if (x.route === 'unknown') return { ...e, state: 'pending', reason: `${x.name}: путь введения в схеме не указан — объём не учтён; уберите строку и внесите препарат вручную.` };
    return { ...e, state: 'info', reason: `${ORD_ROUTE_RU[x.route]} — в объём ПП не входит` };
  }
  const kgG = x.kg * 1000;
  if (!(ordPos(pnWeightG) && ordPos(x.kg) && Math.abs(kgG - pnWeightG) <= ORD_W_TOL_G + 1e-9))
    return { ...e, state: 'weight', reason: ordPos(pnWeightG) ? `${x.name}: масса во вкладке ${ordF(kgG, 1)} г не совпадает с массой в расчёте ПП ${ordF(pnWeightG, 1)} г — назначение не учтено; исправьте массу во вкладке.` : `${x.name}: в расчёте ПП нет массы — назначение не учтено.` };
  if ((x.kind === 'bolus') && x.dayMl === undefined) {
    const d = ordNum(docTimes);
    if (Number.isInteger(d) && d >= 1 && d <= 24 && ordPos(x.perDoseMl)) return { ...e, times: d, timesFrom: 'врач', dayMl: x.perDoseMl * d };
    return { ...e, state: 'pending', reason: `${x.name}: не указано число введений за сутки — объём не учтён. Впишите его в листе назначений (вкладка ПП).` };
  }
  return e;
}

// Применяет лист к вводу ПП. Ручной ввод врача сохраняется: объём складывается, строки «Инфузии» добавляются в конец.
function ordApply(o, orders, docTimes = {}) {
  const pnW = ordNum(o.weight), list = (orders || []).map((x) => ordEval(x, pnW, docTimes[x.key]));
  const ok = list.filter((x) => x.state === 'ok');
  const bolusMl = ok.filter((x) => x.kind !== 'infusion').reduce((s, x) => s + x.dayMl, 0);
  const manualInf = o.infusions || [], withStart = manualInf.some((r) => r.start !== undefined && r.start !== '');
  const rows = ok.filter((x) => x.kind === 'infusion').map((x) => ({ name: x.name, ...x.inf, start: withStart ? 0 : undefined }));
  let drugs = o.drugs;
  if (bolusMl > 0) { const m = ordNum(o.drugs); drugs = m === undefined ? bolusMl : Number.isNaN(m) ? o.drugs : m + bolusMl; }
  return { o: { ...o, drugs, infusions: manualInf.concat(rows) }, list, bolusMl, blockers: list.filter((x) => x.state === 'weight' || x.state === 'pending').map((x) => x.reason) };
}

// Строка для печатного листа: учтённые и не в/в назначения (неучтённые блокируют печать и в строку не попадают).
function ordPrintLine(list) {
  const items = (list || []).filter((x) => x.state === 'ok' || x.state === 'info').map((x) => {
    let t = `${x.name} ${x.dose} ${ORD_ROUTE_RU[x.route] || ''}`.trim();
    if (x.kind === 'infusion') t += `, 24 ч — ${ordF(x.dayMl, 1)} мл/сут`;
    else if (x.kind === 'cont') t += ` ${ordF(x.rateMlH)} мл/ч, 24 ч — ${ordF(x.dayMl, 1)} мл/сут`;
    else if (x.times !== undefined) t += ` ×${x.times}/сут` + (x.state === 'ok' ? ` — ${ordF(x.dayMl, 1)} мл/сут` : '');
    if (x.state === 'info') t += ' — в объём ПП не входит';
    return t;
  });
  return items.length ? 'Назначено во вкладках препаратов: ' + items.join('; ') + '.' : '';
}

if (typeof module !== 'undefined') module.exports = { ORD_W_TOL_G, ORD_ROUTE_RU, ordNum, ordTimes, ordRoute, ordAbx, ordS3, ordEly, ordS5, ordIno, ordEval, ordApply, ordPrintLine, ordF };
