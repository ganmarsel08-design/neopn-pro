'use strict';
// Предупреждения и проверки ввода v1.3.3 (заключение ChatGPT к аудиту Gemini). Только предупреждения: ничего не пересчитывает,
// доз, концентраций и схем не добавляет. Пороги — допущения разработчика, вынесены врачу (G26, G27); clinicalReady остаётся false.
const PN_GIR_WARN = 12;            // мг/кг/мин: порог предупреждения о СУГ (из заключения ChatGPT/аудита; клинический порог подтвердить, G27)
const PN_REFEED_BW_G = 1000;       // масса при рождении, г: ЭНМТ — группа риска рефидинг-синдрома (допущение разработчика, G26)
const PN_REFEED_GA_W = 28;         // ГВ, нед (то же)
const pnNum = (x) => (typeof x === 'number' && Number.isFinite(x) ? x : undefined);
const pnF = (x, k = 1) => String(Math.round(x * 10 ** k) / 10 ** k).replace('.', ',');

// ctx.inoGir — СУГ из растворителя инотропов (мг/кг/мин), только справочно и только если модуль инотропов дал полный итог для той же массы.
function pnWarnings(o, r, ctx = {}) {
  const out = [];
  if (!r || r.error || r.errors) return out;
  const gir = pnNum(r.gir), peak = pnNum(r.peakActual) ?? pnNum(r.peakUpper), ino = pnNum(ctx.inoGir) && ctx.inoGir > 0 ? ctx.inoGir : 0;
  if (gir !== undefined) {
    const total = gir + ino, srcs = ['основной раствор'];
    if ((r.girCarriers || 0) > 0) srcs.push('носители (инфузии)');
    if (ino > 0) srcs.push('растворитель инотропов (справочно)');
    if (total > PN_GIR_WARN + 1e-9) out.push({ key: 'gir12', print: `СУГ ${pnF(total, 2)} мг/кг/мин выше ${PN_GIR_WARN} — решение врача, контроль глюкозы.`, text: `СУГ ${pnF(total, 2)} мг/кг/мин выше ${PN_GIR_WARN} (источники: ${srcs.join(', ')}). Доза не изменена — решение врача; контроль глюкозы крови.${r.incomplete && r.incomplete.gir ? ' Состав препаратов без глюкозы не указан — СУГ может быть выше.' : ''}` });
    else if (peak !== undefined && peak + ino > PN_GIR_WARN + 1e-9) out.push({ key: 'gir12', print: `Пик СУГ ${pnF(peak + ino, 2)} мг/кг/мин выше ${PN_GIR_WARN} — решение врача.`, text: `Пик СУГ ${pnF(peak + ino, 2)} мг/кг/мин выше ${PN_GIR_WARN} (${r.peakActual != null ? 'по расписанию инфузий' : 'верхняя оценка: все инфузии одновременно'}). Доза не изменена — решение врача.` });
  }
  const fl = (v) => { const x = numStrict(v); return typeof x === 'number' && Number.isFinite(x) ? x : undefined; };
  const bw = fl(o && (o.birthWeightG ?? o.bw)), ga = fl(o && o.ga);
  const risk = (bw !== undefined && bw > 0 && bw < PN_REFEED_BW_G) || (ga !== undefined && ga > 0 && ga < PN_REFEED_GA_W);
  if (risk && (r.aaG > 0 || r.gG > 0)) out.push({ key: 'refeeding', print: 'Риск рефидинг-синдрома: контроль P, Ca, Mg, K в крови.', text: `Риск рефидинг-синдрома (ЭНМТ/ГВ < ${PN_REFEED_GA_W} нед): контроль фосфора, кальция, магния и калия в крови при начале и наращивании ПП.${!(Number(o.p) > 0) ? ' Фосфат парентерально не назначен и не рассчитывается программой.' : ''} Доза не изменена — решение врача.` });
  // Только сообщения: доза, объём и допуск к печати не меняются.
  const orders = (ctx.orders || []).filter((x) => x.state === 'ok');
  const cef = orders.find((x) => /цефтриаксон/i.test(x.name || ''));
  if (cef && ((r.ml && r.ml.ca > 0) || (r.infusions || []).some((x) => x.volume * x.ca > 0) || orders.some((x) => /кальци/i.test(x.name || ''))))
    out.push({ key: 'cefca', print: 'Цефтриаксон и кальций в/в в одном листе.', text: 'Цефтриаксон и кальций в/в в одном листе. По инструкции цефтриаксон противопоказан новорождённым до 28 суток, если они получают кальций в/в, в том числе с ПП (риск осадка). Решение врача.' });
  const tiny = orders.filter((x) => x.kind === 'bolus' && x.route === 'iv' && x.perDoseMl > 0 && x.perDoseMl < PN_MIN_DRAW_ML - 1e-9);
  if (tiny.length) out.push({ key: 'tiny', print: 'Есть объёмы меньше 0,1 мл.', text: `Набрать меньше ${pnF(PN_MIN_DRAW_ML)} мл: ${tiny.map((x) => x.name + ' ' + pnF(x.perDoseMl, 2) + ' мл').join(', ')}. Точно отмерить трудно. Дополнительное разведение решает врач.` });
  const odd = pnWeightOdd(fl(o && (o.weightG ?? o.weight)), bw, fl(o && o.dol), ctx.prevWeight);
  const step = pnFeedStep(r && r.entMl, ctx.prevFeedMl, r && r.kg);
  if (step) out.unshift({ key: 'feed', print: step, text: step });
  if (odd) out.unshift({ key: 'weight', print: odd, text: odd + ' Все дозы считаются от этой массы.' });
  return out;
}
const PN_MIN_DRAW_ML = 0.1;        // мл: тот же порог, что у набора инотропов (INO_MIN_DRUG_ML, F6)
// Похоже на опечатку в массе. Пороги технические (ловят лишнюю или пропущенную цифру), не клинические.
function pnWeightOdd(w, bw, dol, prev) {
  if (!(w > 0)) return '';
  const g = (x) => pnF(x, 0) + ' г';
  if (prev && prev.g > 0) { const lim = 0.15 + 0.05 * Math.max(1, prev.gap || 1); return Math.abs(w / prev.g - 1) > lim ? `Проверьте массу: сегодня ${g(w)}, ${prev.label} была ${g(prev.g)}.` : ''; }
  if (bw > 0 && (w < 0.7 * bw || w > 1.2 * bw * 1.03 ** (Math.max(1, dol || 1) - 1))) return `Проверьте массу: сегодня ${g(w)}, при рождении ${g(bw)}.`;
  return '';
}
// Резкая прибавка энтерального объёма за сутки: ловит лишнюю цифру. Порог подтвердил врач 24.12.2026. Сравниваются только два полных листа подряд.
const PN_FEED_STEP_ML_KG = 30;
function pnFeedStep(ml, prevMl, kg) {
  if (!(ml > 0) || !(prevMl > 0) || !(kg > 0)) return '';
  const step = (ml - prevMl) / kg;
  return step > PN_FEED_STEP_ML_KG + 1e-9 ? `Проверьте кормление: вчера ${pnF(prevMl)} мл, сегодня ${pnF(ml)} мл, прибавка ${pnF(step, 0)} мл/кг.` : '';
}
// Строка предупреждений листа назначений: прежние предупреждения + новые (ни одно не отбрасывается и не сокращается).
function pnPrintWarnings(o, r, ctx) { return [...((r && r.printWarnings) || []), ...pnWarnings(o, r, ctx).map((w) => w.print || w.text)]; }

// Строгий числовой разбор для полей интерфейса: ''→undefined, '1,5'/'1.5'→число, всё остальное→NaN (без «1,5abc», 1e3, пробелов внутри, 0x).
function numStrict(s) {
  if (typeof s === 'number') return Number.isFinite(s) ? s : NaN;
  const t = String(s ?? '').trim();
  if (t === '') return undefined;
  return /^(\d+([.,]\d*)?|[.,]\d+)$/.test(t) ? Number(t.replace(',', '.')) : NaN;
}
// Гестационный возраст: недели — число 22–44 (запятая допустима), «+ дни» — целое 0–6 или пусто.
function uiGaErrors(weeks, days) {
  const e = [], w = numStrict(weeks), d = String(days ?? '').trim();
  if (w !== undefined && (Number.isNaN(w) || w < 20 || w > 45)) e.push('Гестация, недель: число 20–45.');
  if (d !== '' && !(/^\d$/.test(d) && Number(d) <= 6)) e.push('Гестация «+ дней»: целое число 0–6.');
  return e;
}
if (typeof module !== 'undefined') module.exports = { pnWarnings, pnPrintWarnings, pnWeightOdd, pnFeedStep, numStrict, uiGaErrors, PN_GIR_WARN };
