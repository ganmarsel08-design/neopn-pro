'use strict';
// Лист назначений из вкладок препаратов (решение врача 11.12.2026: результаты вкладок автоматически попадают в расчёт ПП).
// Модуль только переносит ГОТОВЫЕ результаты вкладок в уже существующие поля ввода ПП:
//   • болюсы и короткие инфузии — объёмом в «Препараты + растворители, мл» (без состава: ядро помечает СУГ и электролиты неполными, как при ручном вводе);
//   • непрерывные инфузии с известным составом (инотропы, глюкоза 10 % по СУГ, NaCl 0,9 % на сутки, соль на NaCl 0,9 % за 24 ч) — строкой таблицы «Инфузии».
// Формулы, дозы, схемы модулей и ядро ПП не меняются; clinicalReady остаётся false. Заблокированный вкладкой расчёт в лист не попадает (адаптер возвращает null).
// Число введений в сутки берётся из схемы, только если оно однозначно (интервал делит сутки нацело); иначе его вводит врач —
// до этого объём не учитывается и печать блокируется. Масса во вкладке, не совпадающая с массой ПП, — тоже блок печати.
// Введение не в/в (внутрь, в/м, интратрахеально, в глаза) показывается в листе и печати, но в объём ПП не входит.
// Защита (заключение ChatGPT к 5b816ff): запись не учитывается и блокирует печать, если расчёт устарел (данные пациента во вкладке изменились),
// принадлежит другому пациенту, масса не совпала (у всех путей введения), приготовление заблокировано частично, число введений врача выше предела схемы
// или суточного максимума, одновременно назначены гентамицин и амикацин, или объём мог быть учтён дважды (ручной ввод, строки «Инфузии», Виталипид, одинаковые названия).

const ORD_W_TOL_G = 0.5;            // г: допуск совпадения массы вкладки и ПП (как при переносе массы во вкладку инотропов)
const ORD_NACL_MMOL_ML = 0.154;     // NaCl 0,9 % (то же значение, что в модулях инотропов и электролитов)
const ORD_ROUTE_RU = { iv: 'в/в', lipid: 'в жировую эмульсию', oral: 'внутрь', im: 'в/м', sc: 'п/к', ett: 'интратрахеально', rectal: 'ректально', neb: 'ингаляционно', eye: 'в глаза', unknown: 'путь не указан' };
const ORD_COUNTED = ['iv', 'lipid'];  // пути, объём которых входит в в/в жидкость ПП
const ORD_ION_OF = { kcl: 'k', cagl: 'ca', mg: 'mg' };
const ORD_BLOCK = ['weight', 'patient', 'stale', 'pending', 'partial', 'conflict', 'dup', 'limit'];  // состояния, при которых запись не учтена и печать заблокирована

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
// Наибольшее число введений в сутки по интервалу схемы: разовая доза (null) и интервал > 24 ч — одно; нет сведений — undefined.
function ordMaxTimes(h) {
  if (h === null) return 1;
  const v = Array.isArray(h) ? (h.length && h.every(ordPos) ? Math.min(...h) : undefined) : h;
  if (!ordPos(v)) return undefined;
  return v > 24 ? 1 : Math.max(1, Math.floor(24 / v + 1e-9));
}
// Частичная блокировка приготовления: у результата есть заполненные поля rateBlocked / dilutionBlocked и т.п. (объём выдан, а скорость или разведение — нет).
const ordPartial = (p) => (p && typeof p === 'object' ? Object.keys(p).filter((k) => k !== 'blocked' && /Blocked$/.test(k) && p[k]).map((k) => String(p[k])).join('; ') || undefined : undefined);
const ordNorm = (s) => String(s ?? '').toLowerCase().replace(/[^a-zа-яё0-9]+/g, ' ').trim();
const ordSameName = (a, b) => { const x = ordNorm(a), y = ordNorm(b); return x.length >= 4 && y.length >= 4 && (x === y || x.includes(y) || y.includes(x)); };

// Общая запись листа. kind: 'bolus' — объём в «Препараты + растворители»; 'cont' — непрерывно 24 ч без состава (туда же);
// 'infusion' — строка «Инфузии» с составом (inf).
function ordMk(x) {
  const every = ordFixedHours(x.intervalH);
  const o = { intervalH: every, longH: ordPos(x.longH) && x.longH > 24 ? x.longH : every > 24 ? every : undefined, key: x.key, module: x.module, id: x.id, name: x.name, dose: x.dose, route: x.route, kind: x.kind, kg: x.kg,
    perDoseMl: x.perDoseMl, times: x.times, timesFrom: x.times !== undefined ? x.timesFrom || 'схема' : undefined, rateMlH: x.rateMlH, dayMl: x.dayMl, inf: x.inf, note: x.note,
    maxTimes: x.maxTimes, partial: x.partial, needsConfirm: x.needsConfirm, ctx: x.ctx, prep: x.prep };
  if (o.kind === 'bolus' && o.dayMl === undefined && o.times !== undefined && ordPos(o.perDoseMl)) o.dayMl = o.perDoseMl * o.times;
  o.sig = JSON.stringify([o.key, o.dose, o.route, o.kind, o.kg, o.perDoseMl, o.times, o.rateMlH, o.dayMl, o.inf, o.intervalH, o.maxTimes, o.partial, o.ctx]);
  return o;
}

// Разведение для медсестёр (просьба врача 11.12.2026): рецепт целиком из данных вкладки — чем развести, до какой концентрации и сколько ввести.
// Новых составов здесь нет: текст собирается только из полей приготовления, которые уже посчитала вкладка. Нет данных — undefined, печатается как раньше.
function ordAbxPrep(p, stockMgMl, recipe) {
  if (!p || !ordPos(p.volumeMl) || !ordPos(p.finalConcMgMl)) return undefined;
  const give = 'ввести ' + ordF(p.volumeMl) + ' мл' + (ordPos(p.rateMlH) ? ' за ' + ordF(p.volumeMl / p.rateMlH * 60, 0) + ' мин' : '');
  const r = p.reconstitute, d = p.dilute;
  if (r && d && ordPos(r.vialMg) && ordPos(r.addMl) && ordPos(r.concMgMl) && ordPos(d.drawMl) && ordPos(d.addMl))
    return `флакон ${ordF(r.vialMg)} мг + ${ordF(r.addMl, 1)} мл ${r.diluent} → ${ordF(r.concMgMl, 1)} мг/мл; ${ordF(d.drawMl, 1)} мл + ${ordF(d.addMl, 1)} мл ${d.diluent} → ${ordF(p.finalConcMgMl)} мг/мл; ${give}`;
  if (recipe && ordPos(stockMgMl) && ordPos(recipe.drawMl) && ordPos(recipe.addMl) && Math.abs(recipe.finalConcMgMl - p.finalConcMgMl) < 1e-9)
    return `р-р ${ordF(stockMgMl)} мг/мл: ${ordF(recipe.drawMl, 1)} мл + ${ordF(recipe.addMl, 1)} мл ${recipe.diluent} → ${ordF(p.finalConcMgMl)} мг/мл; ${give}`;
  if (!r && !d && Math.abs(p.finalMl - p.volumeMl) < 1e-9) return `р-р ${ordF(p.finalConcMgMl)} мг/мл; ${give}`;
  return undefined;
}
// «Назначения»: порошок — «флакон + мл → концентрация», готовый раствор — его концентрация; затем сколько набрать.
function ordNazPrep(x) {
  const st = x && x.stock;
  if (!st || !ordPos(st.mgMl) || !x.ml || !ordPos(x.ml[0])) return undefined;
  const u = x.u === 'ЕД' ? 'ЕД' : 'мг';
  return (/\+/.test(st.l) ? `флакон ${st.l} → ${ordF(st.mgMl)} ${u}/мл` : st.l) + '; набрать ' + ordF(x.ml[0]) + ' мл';
}
// Инотропы: шприц как во вкладке (препарат + растворитель до конечного объёма) и скорость.
function ordInoPrep(item, prep, rate, dose) {
  if (!item || !prep || prep.blocked || !ordPos(prep.drugMl) || !(prep.solventMl >= 0) || !ordPos(prep.finalMl) || !ordPos(rate)) return undefined;
  return `${ordF(prep.drugMl, 3)} мл + ${item.solvent} ${ordF(prep.solventMl, 3)} мл` + (ordPos(dose) ? ` · ${ordF(dose, 4)} мкг/кг/мин` : '');
}

// Антибиотики: в/в (приготовление считается только для в/в). Кратность — из интервала варианта; нагрузочная доза и интервал по ТЛМ — решает врач.
function ordAbx({ id, name, prep, opt, doseMg, kg, ctx, stockMgMl, recipe }) {
  if (!ordOk(prep) || !ordPos(prep.volumeMl)) return null;
  const how = ordAbxPrep(prep, stockMgMl, recipe);
  const inRange = opt && opt.doseMg && doseMg >= opt.doseMg.lo - 1e-9 && doseMg <= opt.doseMg.hi + 1e-9;
  const loading = !!(opt && ordPos(opt.loadingMg) && !inRange);
  const times = !opt || loading || opt.intervalNote ? undefined : ordTimes(opt.intervalH);
  let maxTimes = !opt ? undefined : loading ? 1 : ordMaxTimes(opt.intervalH);
  if (opt && ordPos(opt.maxDailyMgKg) && ordPos(kg) && ordPos(doseMg)) { const m = Math.floor(opt.maxDailyMgKg / (doseMg / kg) + 1e-9); maxTimes = maxTimes === undefined ? m : Math.min(maxTimes, m); }
  return ordMk({ intervalH: opt && !loading && !opt.intervalNote ? opt.intervalH : undefined, key: 'abx:' + id, module: 'abx', id, name, dose: ordF(doseMg) + ' мг', route: 'iv', kind: 'bolus', kg, perDoseMl: prep.volumeMl, times, maxTimes, partial: ordPartial(prep), ctx, prep: how,
    note: loading ? 'нагрузочная доза' : opt && opt.intervalNote ? 'интервал по результату ТЛМ' : undefined });
}
// «Назначения» (упрощённая вкладка, naznach.js): в/в болюс. Число введений за сутки — по интервалу протокола;
// если интервал не делит сутки нацело (18, 36, 48 ч, 2 раза в неделю), берётся наибольшее число введений в один день (объём не занижается).
function ordNaz({ id, name, calc, schema, ctx }) {
  const x = calc && (schema === 'men' ? calc.men : calc.base);
  if (!x || x.textOnly || x.range || !x.ml || !ordPos(x.ml[0]) || !ordPos(x.h)) return null;
  const exact = ordTimes(x.h), times = exact !== undefined ? exact : Math.max(1, Math.ceil(24 / x.h - 1e-9));
  const u = x.u === 'ЕД' ? ' ЕД' : ' мг', every = x.h === 84 ? '2 раза в неделю' : 'каждые ' + ordF(x.h, 0) + ' ч';
  const notes = [];
  if (exact === undefined) notes.push(x.h > 24 ? 'введение не каждый день: объём учтён как в день введения' : 'объём учтён по дню с наибольшим числом введений');
  if (x.loadMg !== undefined) notes.push('нагрузочная доза в первый день: ' + ordF(x.loadMg) + u + (x.loadMl !== null ? ' (' + ordF(x.loadMl) + ' мл)' : ''));
  return ordMk({ intervalH: x.h === 84 ? undefined : x.h, longH: x.h, key: 'naz:' + id, module: 'naz', id, name, dose: ordF(x.mg[0]) + u + ' ' + every, route: 'iv', kind: 'bolus', kg: calc.patient.kg,
    perDoseMl: x.ml[0], times, timesFrom: exact !== undefined ? 'интервал протокола' : 'наибольшее за сутки', ctx, prep: ordNazPrep(x), note: notes.join('; ') || undefined });
}
// Лёгкие, ОАП, флуконазол: путь — выбранный во вкладке.
function ordS3({ id, name, prep, opt, route, kg, ctx }) {
  if (!ordOk(prep) || !ordPos(prep.volumeMl)) return null;
  const iv = opt ? (opt.intervalH !== undefined ? opt.intervalH : opt.everyH) : undefined, times = opt ? ordTimes(iv) : undefined;
  return ordMk({ intervalH: iv, key: 's3:' + id, module: 's3', id, name, dose: ordF(prep.doseMg) + ' мг', route: ordRoute(route), kind: 'bolus', kg, perDoseMl: prep.volumeMl, times, maxTimes: opt ? ordMaxTimes(iv) : undefined, partial: ordPartial(prep), ctx });
}
// Электролиты и растворы: суточный объём вкладки; непрерывные растворы известного состава — строкой «Инфузии».
function ordEly({ id, name, prep, diluent, kg, ctx }) {
  if (!ordOk(prep)) return null;
  const base = { key: 'ely:' + id, module: 'ely', id, name, route: 'iv', kg, partial: ordPartial(prep), ctx };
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
function ordS5({ id, name, prep, opt, dose, kg, ctx }) {
  if (!ordOk(prep)) return null;
  const unit = opt && opt.unit ? ' ' + opt.unit : '', base = { key: 's5:' + id, module: 's5', id, name, dose: ordF(dose, 3) + unit, kg, partial: ordPartial(prep), ctx };
  // Виталипид добавляется в липидную эмульсию: его объём не должен быть уже учтён в шаге «Смофлипид» или внесён вручную — врач подтверждает это в листе
  if (id === 'vitalip') return ordPos(prep.volumeMl) ? ordMk({ ...base, route: 'lipid', kind: 'bolus', perDoseMl: prep.volumeMl, times: 1, maxTimes: 1, timesFrom: 'суточная доза схемы', needsConfirm: true }) : null;
  const route = ordRoute(opt && opt.route);
  if (opt && opt.mode === 'infusion' && ordPos(prep.rateMlH)) return ordMk({ ...base, route, kind: 'cont', rateMlH: prep.rateMlH, dayMl: prep.rateMlH * 24, times: 1, timesFrom: 'непрерывно 24 ч' });
  if (!ordPos(prep.volumeMl)) return ordMk({ ...base, route: route === 'unknown' ? 'oral' : route, kind: 'bolus', perDoseMl: undefined, times: undefined });
  return ordMk({ ...base, intervalH: opt?.intervalH, route, kind: 'bolus', perDoseMl: prep.volumeMl, times: opt ? ordTimes(opt.intervalH) : undefined, maxTimes: opt ? ordMaxTimes(opt.intervalH) : undefined });
}
// Инотропы: непрерывно 24 ч; состав — растворитель, как во вкладке (глюкоза 5 % или NaCl 0,9 %). Вспомогательные вещества ампул не учитываются (как во вкладке).
function ordIno({ item, run, rate, kg, prep }) {
  if (!ordOk(run) || !ordPos(run.dayMl) || !ordPos(rate)) return null;
  return ordMk({ key: 'ino:' + item.id, module: 'ino', id: item.id, name: item.n, dose: ordF(rate) + ' мл/ч = ' + ordF(run.doseUgKgMin) + ' мкг/кг/мин', route: 'iv', kind: 'infusion', kg,
    rateMlH: rate, dayMl: run.dayMl, prep: ordInoPrep(item, prep, rate, run.doseUgKgMin),
    inf: { rate, hours: 24, glucose: run.glucoseMg / run.dayMl / 10, na: run.naMmol / run.dayMl, k: 0, ca: 0, mg: 0, cl: run.clMmol / run.dayMl, osm: '' } });
}

// Состояние записи относительно текущего ввода ПП: ok — учтено; info — не в/в, не учитывается; остальные (ORD_BLOCK) — не учтено, печать заблокирована.
// env: { pt — признак текущего пациента, ctx — {модуль: данные пациента во вкладке сейчас}, confirm — подтверждения врача {ключ записи: sig, manual: токен} }.
function ordEval(x, pnWeightG, docTimes, env = {}) {
  const e = { ...x, state: 'ok', reason: '' }, bad = (state, reason) => ({ ...e, state, reason }), nowCtx = env.ctx ? env.ctx[x.module] : undefined;
  if (x.pt !== undefined && env.pt !== undefined && x.pt !== env.pt)
    return bad('patient', `${x.name}: назначение рассчитано для другого пациента (данные пациента в расчёте ПП изменились) — не учтено; уберите строку и рассчитайте препарат заново.`);
  if (x.ctx !== undefined && nowCtx !== undefined && x.ctx !== nowCtx)
    return bad('stale', `${x.name}: данные пациента во вкладке изменились после расчёта, назначение устарело — не учтено; откройте препарат и пересчитайте или уберите строку.`);
  const kgG = x.kg * 1000;   // масса проверяется у всех путей введения, в том числе не в/в
  if (!(ordPos(pnWeightG) && ordPos(x.kg) && Math.abs(kgG - pnWeightG) <= ORD_W_TOL_G + 1e-9))
    return bad('weight', ordPos(pnWeightG) ? `${x.name}: масса во вкладке ${ordF(kgG, 1)} г не совпадает с массой в расчёте ПП ${ordF(pnWeightG, 1)} г — назначение не учтено; исправьте массу во вкладке.` : `${x.name}: в расчёте ПП нет массы — назначение не учтено.`);
  if (x.partial) return bad('partial', `${x.name}: приготовление заблокировано частично (${x.partial}) — назначение не считается готовым и не учтено; решение за врачом.`);
  if (!ORD_COUNTED.includes(x.route)) {
    if (x.route === 'unknown') return bad('pending', `${x.name}: путь введения в схеме не указан — объём не учтён; уберите строку и внесите препарат вручную.`);
    return { ...e, state: 'info', reason: `${ORD_ROUTE_RU[x.route]} — в объём ПП не входит` };
  }
  if (x.needsConfirm && (env.confirm || {})[x.key] !== x.sig)
    return bad('dup', `${x.name}: подтвердите в листе назначений, что объём не входит в шаг «Смофлипид» и не внесён вручную, — до подтверждения объём не учтён (риск двойного учёта).`);
  if (x.kind === 'bolus' && x.dayMl === undefined) {
    const d = ordNum(docTimes);
    if (Number.isInteger(d) && d >= 1 && d <= 24 && ordPos(x.perDoseMl)) {
      if (x.maxTimes !== undefined && d > x.maxTimes) return bad('limit', `${x.name}: число введений за сутки ${d} больше допустимого по схеме (${x.maxTimes}) — не учтено; исправьте число введений.`);
      return { ...e, times: d, timesFrom: 'врач', dayMl: x.perDoseMl * d };
    }
    return bad('pending', `${x.name}: не указано число введений за сутки — объём не учтён. Впишите его в листе назначений (вкладка ПП).`);
  }
  if (x.kind === 'bolus' && x.times !== undefined && x.maxTimes !== undefined && x.times > x.maxTimes)
    return bad('limit', `${x.name}: ${x.times} введений в сутки превышают суточный максимум схемы (${x.maxTimes}) — не учтено; решение за врачом.`);
  return e;
}

// Применяет лист к вводу ПП. Ручной ввод врача сохраняется: объём складывается, строки «Инфузии» добавляются в конец.
// Двойной учёт исключается: ручной объём и строки с тем же названием требуют подтверждения врача (env.confirm.manual — токен из результата dup.manual.token).
function ordApply(o, orders, docTimes = {}, env = {}) {
  const pnW = ordNum(o.weight), conf = env.confirm || {};
  let list = (orders || []).map((x) => ordEval(x, pnW, docTimes[x.key], env));
  const swap = (pred, state, reason) => { list = list.map((x) => (pred(x) ? { ...x, state, reason: typeof reason === 'function' ? reason(x) : reason } : x)); };
  swap(x=>list.some(y=>y.key!==x.key && (y.key===x.sourceKey||x.key===y.sourceKey||((x.module==='manual'||y.module==='manual')&&ordNorm(y.name)===ordNorm(x.name)))), 'conflict', x=>x.name+': есть повторное назначение. Уберите дубликат.');
  // гентамицин и амикацин одновременно (АМГ-2): оба не учитываются, пока врач не оставит один
  const isG = (x) => x.key === 'abx:genta' || x.key === 'naz:genta' || ['abx:genta','naz:genta'].includes(x.sourceKey), isA = (x) => x.key === 'abx:amik' || x.key === 'naz:amik' || ['abx:amik','naz:amik'].includes(x.sourceKey);
  if (list.some(isG) && list.some(isA))
    swap((x) => isG(x) || isA(x), 'conflict', (x) => `${x.name}: гентамицин и амикацин одновременно — риск суммарной нефро- и ототоксичности (АМГ-2); оставьте один препарат — назначение не учтено.`);
  if(list.some(x=>x.key==='naz:caf') && list.some(x=>x.module==='manual' && /кофеин/i.test(x.name)))
    swap(x=>x.key==='naz:caf'||(x.module==='manual' && /кофеин/i.test(x.name)), 'conflict', 'Проверьте дублирование кофеина. Оставьте одну форму.');
  // один препарат записан дважды
  const cnt = {}; for (const x of list) { const k = ordNorm(x.name); if (k) cnt[k] = (cnt[k] || 0) + 1; }
  swap((x) => x.state === 'ok' && cnt[ordNorm(x.name)] > 1, 'dup', (x) => `${x.name}: этот препарат назначен в листе дважды — двойной учёт; оставьте одну запись.`);
  // строка «Инфузии» с тем же названием уже введена вручную
  const manualInf = o.infusions || [], withStart = manualInf.some((r) => r.start !== undefined && r.start !== '');
  swap((x) => x.state === 'ok' && x.kind === 'infusion' && manualInf.some((r) => ordSameName(r.name, x.name)), 'dup', (x) => `${x.name}: такая же строка уже введена вручную в таблице «Инфузии» — двойной учёт; уберите одну из строк.`);
  // объём, уже введённый вручную в «Препараты + растворители»
  const m = ordNum(o.drugs); let dup;
  if (Number.isFinite(m) && m > 0) {
    const cs = list.filter((x) => x.state === 'ok' && x.kind !== 'infusion');
    if (cs.length) {
      const token = String(o.drugs).trim() + '|' + cs.map((x) => x.key + ':' + x.dayMl).sort().join(',');
      dup = { manual: { need: conf.manual !== token, token, manualMl: m } };
      if (dup.manual.need) swap((x) => cs.includes(x) || cs.some((c) => c.key === x.key), 'dup', (x) => `${x.name}: в поле «Препараты + растворители» уже введено вручную ${ordF(m, 1)} мл — подтвердите в листе назначений, что это другие препараты, иначе объём из вкладки не учитывается (риск двойного учёта).`);
    }
  }
  const ok = list.filter((x) => x.state === 'ok');
  const bolusMl = ok.filter((x) => x.kind !== 'infusion').reduce((s, x) => s + x.dayMl, 0);
  const rows = ok.filter((x) => x.kind === 'infusion').map((x) => ({ name: x.name, ...x.inf, start: withStart ? 0 : undefined }));
  let drugs = o.drugs;
  if (bolusMl > 0) drugs = m === undefined ? bolusMl : Number.isNaN(m) ? o.drugs : m + bolusMl;
  return { o: { ...o, drugs, infusions: manualInf.concat(rows) }, list, bolusMl, dup, blockers: [...new Set(list.filter((x) => ORD_BLOCK.includes(x.state)).map((x) => x.reason))] };
}

// Строка для печатного листа: учтённые и не в/в назначения (неучтённые блокируют печать и в строку не попадают).
function ordPrintLine(list) {
  const items = (list || []).filter((x) => x.state === 'ok' || x.state === 'info').map((x) => {
    let t = (ordClock(x.clock) ? ordSchedule(x).join(', ') + ' ' : '') + `${x.name} ${x.dose} ${ORD_ROUTE_RU[x.route] || ''}`.trim();
    if (x.kind === 'infusion') t += `, 24 ч — ${ordF(x.dayMl, 1)} мл/сут`;
    else if (x.kind === 'cont') t += ` ${ordF(x.rateMlH)} мл/ч, 24 ч — ${ordF(x.dayMl, 1)} мл/сут`;
    else if (x.times !== undefined) t += ` ×${x.times}/сут` + (x.state === 'ok' ? ` — ${ordF(x.dayMl, 1)} мл/сут` : '');
    if (x.intervalH && !/каждые/.test(x.dose)) t += ' · каждые ' + ordF(x.intervalH,2) + ' ч';
    if (x.prep) t += ' · ' + x.prep;
    if (x.state === 'info') t += ' — в объём ПП не входит';
    return t;
  });
  return items.length ? 'Назначено во вкладках препаратов: ' + items.join('; ') + '.' : '';
}

// Строки таблиц печатного листа (решение врача 11.12.2026): все назначения вкладок, кроме непрерывных инфузий (инотропы, растворы — они в блоке инфузий ПП).
// par — парентеральный путь (таблица «Парентеральные введения»), иначе «Текущие назначения». Интервал из текста дозы переносится в «Часы».
// Часы заполняет врач. Кратность и междозовые интервалы сохраняются и без времени.
const ORD_PAR = ['iv', 'lipid', 'im'];
function ordClock(value) {
  return typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value) ? value : '';
}
// Только фиксированный интервал. Число введений само по себе не задаёт равные промежутки.
function ordFixedHours(v) {
  const h = Array.isArray(v) ? (v.every(n => n === v[0]) ? v[0] : undefined) : v;
  return ordPos(h) ? h : undefined;
}
function ordSchedule(x) {
  // Никогда не дополняем часы из интервала. В прежних карточках врач вводил только clock.
  return (Array.isArray(x.enteredTimes) ? x.enteredTimes : [x.clock]).map(ordClock).filter(Boolean);
}
function ordTimesCells(every, x) {
  const start = ordClock(x.clock);
  if (every === '2 раза в неделю') return [start, '2 р/нед'];
  const h = every ? Number(every.replace(/^каждые /, '').replace(/ ч$/, '').replace(',', '.')) : ordFixedHours(x.intervalH);
  if (x.kind === 'cont') return [start, '24 ч'];
  if (h > 0) return [start, h === 24 ? '1 р/сут' : 'ч/з ' + ordF(h, 1) + ' ч'];
  return [start, x.times > 1 ? x.times + ' р/сут' : ''];
}
function ordPrintRows(list) {
  return (list || []).filter((x) => (x.state === 'ok' || x.state === 'info') && x.kind !== 'infusion').map((x) => {
    let dose = String(x.dose || ''), every;
    const m = dose.match(/\s+(каждые [\d,]+ ч|2 раза в неделю)$/);
    if (m) { every = m[1]; dose = dose.slice(0, m.index); }
    const par = ORD_PAR.includes(x.route), [t1, t2] = ordTimesCells(every, x);
    const dil = x.prep ? x.prep : x.kind === 'cont' ? (ordPos(x.rateMlH) ? ordF(x.rateMlH) + ' мл/ч' : '') : ordPos(x.perDoseMl) ? ordF(x.perDoseMl) + ' мл на введение' : '';
    return { par, t1, t2, schedule: ordSchedule(x), route: ORD_ROUTE_RU[x.route] || '', name: x.name, dose, dil, key: x.key };
  });
}

// Кормление по часам (замечание врача 11.12.2026): если врач ввёл объём каждого кормления, в бланк «ПИТАНИЕ» печатаются эти объёмы,
// а не сумма, поделённая поровну. Только когда сумма по часам совпадает с энтеральным объёмом расчёта (иначе сетка устарела): тогда null,
// и бланк печатается как раньше. Ячейки — как у бланка: кормления 1–4 в столбце AI (строки 18–21), 5–8 в AO; при кормлении каждые 2 часа ещё 9–12 в AU.
function ordFeedCells(slots, entMl) {
  if (!Array.isArray(slots) || ![8, 12].includes(slots.length) || !slots.every((v) => Number.isFinite(v) && v >= 0) || !slots.some((v) => v > 0)) return null;
  if (!(Math.abs(slots.reduce((a, v) => a + v, 0) - entMl) <= 0.005 + 1e-9)) return null;
  const c = {};
  slots.forEach((v, i) => { c[['AI', 'AO', 'AU'][i >> 2] + (18 + (i % 4))] = String(Math.round(v * 100) / 100).replace('.', ','); });
  return c;
}

// Разведение и доза в одной ячейке. Скорость остаётся в отдельной колонке.
function ordInfCells(infusions, list) {
  const cells = {};
  const rows = [33, 34, 35, 36, 38];
  (infusions || []).forEach((r,i) => {
    const x = (list || []).find(y => y.state === 'ok' && y.kind === 'infusion' && y.prep && y.name === r.name);
    if (!x || !rows[i]) return;
    const row = rows[i];
    cells['AI'+row] = (ordClock(x.clock) ? x.clock+' · ' : '') + x.name + '\n' + x.prep;
    for (const col of ['AN','AQ','AW']) cells[col+row] = '';
  });
  return Object.keys(cells).length ? cells : null;
}
if (typeof module !== 'undefined') module.exports = { ordSchedule, ordInfCells, ordAbxPrep, ordNazPrep, ordInoPrep, ordFeedCells, ORD_W_TOL_G, ORD_BLOCK, ORD_ROUTE_RU, ordNum, ordTimes, ordMaxTimes, ordRoute, ordAbx, ordNaz, ordS3, ordEly, ordS5, ordIno, ordEval, ordApply, ordPrintLine, ordPrintRows, ordF };
