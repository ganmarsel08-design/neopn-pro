'use strict';
/* НеоДневник внутри NeoPN (20.12.2026). Текстовое ядро дневников, протоколов и эпикризов.
   Принципы (решения автора):
   - один ребёнок — одна карта: данные ребёнка берутся из карты NeoPN, повторно не вводятся;
   - программа ничего не придумывает: показатели, находки, исследования и манипуляции пишутся только из того,
     что врач выбрал или ввёл; отсутствующее показывается как «___» или не выводится;
   - назначенное (лист NeoPN) и выполненное (отметка врача) пишутся раздельно;
   - любой текст — черновик до подтверждения врачом.
   Время — Казахстан, UTC+5, как в NeoPN (rounds.js kzLocal). Смена 08:30 → 08:30. */
var NeoDiary = (function () {
  var K = (typeof module !== 'undefined' && module.exports) ? require('./diary-catalog.js') : (typeof NeoPathwayCatalog !== 'undefined' ? NeoPathwayCatalog : { SUPPORT: {}, PARAM_LABEL: {}, LINES: {}, DRUGS: {}, SIGNS: {}, DIAGNOSES: [], JUSTIFY: {}, diagnosis: function () { return null; } });
  var TZ = 5 * 3600000, MIN = 60000, HOUR = 3600000, DAY = 86400000, BLANK = '___';
  var SLOTS = ['08:30', '12:00', '15:00', '18:00', '21:00', '00:00', '03:00', '06:00'];
  var SHIFT_START = '08:30';

  /* ---------- время ---------- */
  function p2(n) { return (n < 10 ? '0' : '') + n; }
  function parse(s) {
    if (typeof s === 'number') return s;
    var m = /^(\d{4})-(\d\d)-(\d\d)(?:[T ](\d\d):(\d\d))?/.exec(String(s || ''));
    return m ? Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0)) - TZ : null;
  }
  function iso(ms) { var d = new Date(ms + TZ); return d.getUTCFullYear() + '-' + p2(d.getUTCMonth() + 1) + '-' + p2(d.getUTCDate()) + 'T' + p2(d.getUTCHours()) + ':' + p2(d.getUTCMinutes()); }
  function nowIso() { return iso(Date.now()); }
  function dateRu(s) { var x = iso(parse(s)); return x.slice(8, 10) + '.' + x.slice(5, 7) + '.' + x.slice(0, 4); }
  function hm(s) { return iso(parse(s)).slice(11, 16); }
  function addDays(day, n) { return iso(parse(day + 'T12:00') + n * DAY).slice(0, 10); }
  /* Смена, к которой относится момент: до 08:30 — предыдущая календарная дата. */
  function shiftOf(s) { var x = iso(parse(s)); return x.slice(11, 16) < SHIFT_START ? addDays(x.slice(0, 10), -1) : x.slice(0, 10); }
  function slotAt(shift, slot) { return (slot < SHIFT_START ? addDays(shift, 1) : shift) + 'T' + slot; }
  function slotEnd(shift, slot) { var i = SLOTS.indexOf(slot); return i < 0 ? null : i === SLOTS.length - 1 ? slotAt(addDays(shift, 1), SLOTS[0]) : slotAt(shift, SLOTS[i + 1]); }
  function slotRange(slot) { var i = SLOTS.indexOf(slot); return i < 0 ? slot : slot + '-' + SLOTS[(i + 1) % SLOTS.length]; }
  /* Текущий интервал: последний слот, начало которого уже наступило. */
  function currentSlot(now) {
    var sh = shiftOf(now), t = parse(now), cur = SLOTS[0];
    SLOTS.forEach(function (s) { if (parse(slotAt(sh, s)) <= t) cur = s; });
    return { shift: sh, slot: cur };
  }
  /* Сутки жизни — с 1 (решение автора 19.12.2026, как autoDol в NeoPN). */
  function dayOfLife(bd, at) { if (!bd || !at) return null; var d = Math.floor((parse(String(at).slice(0, 10)) - parse(String(bd).slice(0, 10))) / DAY) + 1; return d >= 1 ? d : null; }
  /* Постконцептуальный возраст: ГВ + прожитые сутки (сутки жизни − 1). */
  function pca(ga, gad, bd, at) {
    var dl = dayOfLife(bd, at); if (!(+ga > 0) || dl == null) return null;
    var total = (+ga) * 7 + (+gad || 0) + dl - 1; return { w: Math.floor(total / 7), d: total % 7, text: Math.floor(total / 7) + (total % 7 ? '+' + (total % 7) : '') + ' нед' };
  }
  function plural(n, one, few, many) { n = Math.abs(n) % 100; var n1 = n % 10; if (n > 10 && n < 20) return many; if (n1 > 1 && n1 < 5) return few; if (n1 === 1) return one; return many; }
  function ageText(ms) {
    if (!(ms >= 0)) return BLANK;
    var d = Math.floor(ms / DAY), h = Math.floor((ms % DAY) / HOUR), m = Math.floor((ms % HOUR) / MIN), out = [];
    if (d) out.push(p2(d) + ' суток');
    out.push(p2(h) + ' ' + plural(h, 'часа', 'часов', 'часов'));
    out.push(p2(m) + ' ' + plural(m, 'минуты', 'минут', 'минут'));
    return out.join(' ');
  }
  function durText(ms) { var d = Math.floor(ms / DAY), h = Math.floor((ms % DAY) / HOUR), o = []; if (d) o.push(d + ' ' + plural(d, 'сутки', 'суток', 'суток')); if (h || !d) o.push(h + ' ' + plural(h, 'час', 'часа', 'часов')); return o.join(' '); }
  function gaText(w, d) { return w + ' ' + plural(+w, 'неделя', 'недели', 'недель') + (+d ? ' ' + d + ' ' + plural(+d, 'день', 'дня', 'дней') : ''); }

  /* ---------- текст ---------- */
  function has(v) { return v != null && String(v).trim() !== ''; }
  function num(v) { return has(v) ? String(v).trim().replace('.', ',') : null; }
  function val(v) { return num(v) || BLANK; }
  function cap(s) { s = String(s || '').trim(); return s ? s.charAt(0).toUpperCase() + s.slice(1) : s; }
  function low(s) { s = String(s || '').trim(); return s && !/^([A-ZА-ЯЁ]{2}|Б\.р\.)/.test(s) ? s.charAt(0).toLowerCase() + s.slice(1) : s; }
  function sentence(parts) { var a = (parts || []).filter(has).map(function (x) { return String(x).trim().replace(/[.;,]+$/, ''); }); if (!a.length) return ''; return cap(a.map(function (x, i) { return i ? low(x) : x; }).join(', ')) + '.'; }
  function dot(s) { s = String(s || '').trim(); return !s ? '' : /[.!?:]$/.test(s) ? s : s + '.'; }
  function list(a) { return (a || []).filter(has); }
  function clone(x) { return x == null ? x : JSON.parse(JSON.stringify(x)); }

  /* ---------- разделы осмотра: фразы в стиле дневников ОРИТН, врач выбирает нужные ---------- */
  var SEV = ['удовлетворительное', 'средней тяжести', 'тяжелое', 'крайне тяжелое'];
  var DYN = ['без динамики', 'с положительной динамикой', 'с отрицательной динамикой', 'стабильное'];
  var REASONS = ['респираторных нарушений с ДН {dn} степени', 'незрелости органов и систем', 'гипоксического поражения ЦНС', 'синдрома угнетения ЦНС',
    'течения инфекционного процесса', 'синдрома интоксикации', 'гемодинамических нарушений', 'метаболических нарушений', 'гипербилирубинемии',
    'полиорганной недостаточности', 'основной патологии – ВПР', 'судорожного синдрома', 'непереносимости энтерального питания', 'анемии'];
  var DN = ['I', 'II', 'III'];
  var ENV = { kuvez: 'Ребенок находится в условиях кувеза', ors: 'Ребенок находится в условиях ОРС, под лучистым теплом', crib: 'Ребенок находится в кроватке с подогревом' };
  /* Группы фраз: врач отмечает, программа соединяет в предложения. Первая фраза группы начинает предложение. */
  var EXAM = [
    { id: 'skin', title: 'Кожные покровы', opts: ['кожные покровы розовые', 'кожные покровы бледно-розовые', 'кожные покровы бледные', 'кожные покровы иктеричные', 'с мраморным рисунком', 'с цианотичным оттенком', 'акроцианоз', 'периоральный цианоз', 'конечности теплые', 'конечности прохладные', 'чистые от высыпаний', 'симптом «белого пятна» менее 3 сек', 'симптом «белого пятна» более 3 сек', 'отечный синдром', 'петехиальная сыпь'] },
    { id: 'ppc', title: 'ПЖК и слизистые', full: true, opts: ['подкожно-жировая клетчатка слабо развита, равномерно распределена', 'подкожно-жировая клетчатка развита умеренно, равномерно распределена', 'видимые слизистые розовые, влажные, чистые', 'видимые слизистые бледные', 'видимые слизистые суховатые'] },
    { id: 'chest', title: 'Грудная клетка', opts: ['грудная клетка цилиндрической формы', 'обе половины симметрично участвуют в акте дыхания', 'обе половины симметрично участвуют в акте аппаратного дыхания', 'втяжение нижней апертуры грудной клетки', 'втяжение уступчивых мест грудной клетки', 'участие вспомогательной мускулатуры в акте дыхания', 'экспираторный стон'] },
    { id: 'ausc', title: 'Аускультация', lead: 'Аускультативно', opts: ['дыхание проводится по всем полям равномерно', 'аппаратное', 'ослабленное', 'жесткое', 'хрипов нет', 'выслушиваются крепитирующие хрипы', 'выслушиваются влажные хрипы', 'выслушиваются проводные хрипы', 'дыхание ослаблено справа', 'дыхание ослаблено слева'] },
    { id: 'heart', title: 'Сердце', opts: ['тоны сердца приглушенные', 'тоны сердца ясные', 'тоны сердца глухие', 'ритм правильный', 'тахикардия', 'брадикардия', 'патологические шумы не выслушиваются', 'выслушивается систолический шум'] },
    { id: 'abd', title: 'Живот', opts: ['живот мягкий', 'живот вздут', 'не вздут', 'доступен поверхностной и глубокой пальпации', 'болезненный при пальпации', 'печень +1,0 см из-под края правой реберной дуги', 'печень +2,0 см из-под края правой реберной дуги', 'селезенка не пальпируется', 'перистальтика выслушивается', 'перистальтика ослаблена', 'перистальтика не выслушивается'] },
    { id: 'umb', title: 'Пупок', full: true, opts: ['пупочный остаток в скобе, признаков воспаления нет', 'пупочная ранка чистая, сухая', 'пупочный катетер фиксирован, признаков воспаления нет', 'пупочная ранка под корочкой'] }
  ];
  var NEURO = ['ребенок в сознании', 'угнетен', 'активен', 'на фоне седации', 'на осмотр и манипуляции реагирует эмоциональным плачем', 'на осмотр реагирует слабым плачем', 'на осмотр реагирует двигательной активностью', 'объем спонтанных движений снижен', 'мышечная гипотония', 'мышечный тонус удовлетворительный', 'мышечная дистония', 'гиподинамия', 'рефлексы врожденного автоматизма снижены, D=S', 'рефлексы врожденного автоматизма вызываются, D=S', 'Б.р. 1,0х1,0 см, не напряжен', 'Б.р. напряжен', 'реакция зрачков на свет живая', 'корнеальные рефлексы сохранены', 'судорог нет', 'тремор подбородка и конечностей'];
  var HEMO = ['гемодинамика стабильная без инотропной поддержки', 'гемодинамика стабильная на фоне инотропной терапии', 'гемодинамика стабильная на фоне вазопрессорной и инотропной поддержки', 'гемодинамика нестабильная'];
  var FEED_TOL = ['в заданном объеме', 'усваивает', 'не срыгивает', 'срыгивает', 'по ж/зонду патологического отделяемого нет', 'по ж/зонду застойное отделяемое', 'по ж/зонду геморрагическое отделяемое'];
  var FEED_ROUTE = ['ж/зонд', 'соску', 'грудь', 'дуоденальный зонд'];
  var URINE = ['свободный', 'по катетеру', 'на фоне диуретиков', 'снижен'];
  var STOOL = ['стула не было', 'стул меконий', 'стул переходный', 'стул желтый, кашицеобразный', 'стул после газоотводной трубки', 'стул с примесью слизи', 'стул с примесью крови'];
  var LINES_Q = ['вену периферии', 'вену пуповины', 'глубокую линию (PICC)', 'ЦВК (подключичная вена)', 'ЦВК (яремная вена)', 'ЦВК (бедренная вена)'];
  var PLAN = ['мониторинг показателей гемодинамики (ЧСС, АД, Sat)', 'контроль КОС, электролитов', 'контроль глюкозы крови', 'контроль диуреза', 'контроль ОАК, СРБ', 'обзорная рентгенограмма ОГК', 'НСГ в динамике', 'ЭхоКГ', 'УЗИ ОБП', 'консультация невролога', 'консультация окулиста', 'продолжить проводимую терапию', 'коррекция терапии по результатам обследования', 'расширение энтерального питания по усвоению'];
  var RESP_EXTRA = ['с аппаратом синхронизирует', 'оксигенация достаточная', 'санация ЭТТ: мокрота слизистая, скудная', 'санация ЭТТ: мокрота гнойная', 'сохраняется кислородозависимость'];

  var MODES = ['none', 'o2', 'hfnc', 'cpap', 'bipap', 'nippv', 'simv', 'acv', 'vg', 'hfo'];
  var MODE_SHORT = { none: 'Без поддержки', o2: 'О₂ канюли', hfnc: 'ВПНК', cpap: 'CPAP', bipap: 'BiPhasic', nippv: 'NIPPV', simv: 'ИВЛ SIMV', acv: 'ИВЛ A/C', vg: 'ИВЛ VG', hfo: 'ВЧИВЛ' };
  function paramsText(r) {
    var k = K.SUPPORT[(r || {}).mode] || {}, p = r || {};
    return (k.params || []).filter(function (x) { return has(p[x]); }).map(function (x) { return K.PARAM_LABEL[x].replace('{v}', num(p[x])); }).join('; ').replace(/\.$/, '');
  }
  function respText(r, extra) {
    if (!r || !r.mode) return '';
    var k = K.SUPPORT[r.mode] || {}, prm = paramsText(r);
    if (r.mode === 'none') return 'Дыхание самостоятельное, без дотации кислорода.' + (list(extra).length ? ' ' + sentence(extra) : '');
    var missing = (k.params || []).filter(function (x) { return !has(r[x]) && (x === 'fio2' || x === 'peep' || x === 'pip' || x === 'map'); });
    return (k.invasive ? 'Проводится ' : 'Проводится респираторная поддержка – ') + k.name + (prm ? ' со следующими параметрами: ' + prm : ' со следующими параметрами: ' + BLANK) +
      (prm && missing.length ? '; ' + missing.map(function (x) { return K.PARAM_LABEL[x].replace('{v}', BLANK); }).join('; ').replace(/\.$/, '') : '') + '.' + (list(extra).length ? ' ' + sentence(extra) : '');
  }

  /* ---------- контекст ребёнка (из карты NeoPN) ---------- */
  /* ctx: { name, card, bed, bd, ga, gad, bw, weight, weightPrev, sex, bt (время рождения), adm (поступление),
           orders:[{name,dose,route,times,schedule}], ordersPrev:[...], pn:{mode,total,aa,fat,gir,iv,ent,milk}, doctor, dx:[] } */
  function header(ctx, at, slotTxt) {
    return dateRu(at) + ' г. ' + (slotTxt || hm(at)) + ' - ' + (dayOfLife(ctx.bd, at) || BLANK) + ' -' + (has(ctx.name) ? ' ' + ctx.name : '');
  }
  function vitalsLine(v, invasive) {
    v = v || {};
    return 'Т – ' + val(v.t) + ' ЧД – ' + (num(v.rr) || (invasive ? 'ИВЛ' : BLANK)) + ' ЧСС – ' + val(v.hr) + ' АД – ' + (has(v.bp) ? String(v.bp).trim() : BLANK) + ' мм.рт.ст.' +
      (has(v.bp) && v.bpMethod ? ' (' + v.bpMethod + ')' : '') + ' Sat ' + val(v.spo2) + '%.';
  }
  /* Масса — на дату записи (weightAt): у вчерашней записи не появляется сегодняшняя масса. */
  function isNow(at) { return !at || shiftOf(at) === shiftOf(nowIso()) || String(at).slice(0, 10) === nowIso().slice(0, 10); }
  function weightLine(ctx, at) {
    var w = weightAt(ctx, at); if (!has(w)) return '';
    // Массу, перенесённую с прошлой смены, пишем с датой взвешивания. Без массы за сегодня не подставляем массу при рождении.
    var day = String(at || nowIso()).slice(0, 10), known = day === String(ctx.bd || '').slice(0, 10) || (ctx.weights || []).some(function (x) { return x.day === day && has(x.w); });
    if (!known && isNow(at)) { if (!has(ctx.weight)) return ''; if (has(ctx.weightFrom)) return 'Масса тела ' + w + ' г (от ' + dateRu(ctx.weightFrom) + ').'; }
    var pd = addDays(String(at || nowIso()).slice(0, 10), -1), pw = null;
    (ctx.weights || []).forEach(function (x) { if (x.day === pd && has(x.w)) pw = x.w; });
    if (pw == null && isNow(at) && has(ctx.weightPrev)) pw = ctx.weightPrev;
    var d = pw != null ? Math.round(+w - +pw) : null;
    return 'Масса тела ' + w + ' г' + (d != null && !isNaN(d) ? ' (за сутки ' + (d > 0 ? '+' : d < 0 ? '−' : '') + Math.abs(d) + ' г)' : '') + '.';
  }
  function stateText(f) {
    var sev = f.sev ? 'Состояние ребенка ' + f.sev : 'Состояние ребенка ' + BLANK;
    var dn = f.dn || BLANK, rs = list(f.reasons).map(function (r) { return r.replace('{dn}', dn); });
    if (has(f.reasonText)) rs.push(String(f.reasonText).trim().replace(/[.]$/, ''));
    var tail = f.immature && rs.indexOf('незрелости органов и систем') < 0 ? ' на фоне незрелости органов и систем' : '';
    return sev + (f.dyn ? ', ' + f.dyn : '') + (rs.length ? ', за счет ' + rs.join(', ') + tail : '') + '.';
  }
  function envText(f) {
    var a = [];
    if (f.env && ENV[f.env]) a.push(ENV[f.env] + (f.env === 'kuvez' && has(f.hum) ? ' с влажностью ' + num(f.hum) + '%' : '') + '.');
    if (f.photo === true) a.push('Проводится фототерапия.');
    return a.join(' ');
  }
  function feedText(f, ctx) {
    var e = f.feed || {};
    if (e.npo) return 'Энтерально не кормится.' + (list(e.tol).length ? ' ' + sentence(e.tol.filter(function (x) { return /зонду/.test(x); })) : '');
    if (!has(e.milk) && !has(e.vol) && !has(e.day) && !list(e.tol).length) return '';
    var vol = has(e.vol) ? 'по ' + num(e.vol) + (has(e.inc) ? '+' + num(e.inc) : '') + ' мл ' : '';
    var t = 'Получает энтеральное кормление ' + vol + (has(e.milk) ? e.milk + ' ' : '') + 'через ' + (e.route || BLANK) + (has(e.every) ? ' каждые ' + num(e.every) + ' часа' : '') +
      (has(e.day) ? ' (' + num(e.day) + ' мл/сут)' : '');
    var tol = list(e.tol);
    return t.trim() + (tol.length ? ', ' + tol.join(', ') : '') + '.';
  }
  function pnText(f, ctx) {
    var p = ctx.pn || {}, mode = f.pnMode;
    if (!mode) return '';
    if (mode === 'none') return 'Парентеральное питание не проводится.';
    var lead = mode === 'full' ? 'На полном парентеральном питании' : 'На частичном парентеральном питании';
    var parts = [];
    if (has(p.total)) parts.push('ФПЖ ' + num(p.total) + ' мл/кг/сут');
    if (has(p.iv)) parts.push('в/в ' + num(p.iv) + ' мл/сут');
    if (has(p.aa)) parts.push('аминокислоты ' + num(p.aa) + ' г/кг/сут');
    if (has(p.fat)) parts.push('жиры ' + num(p.fat) + ' г/кг/сут');
    if (has(p.gir)) parts.push('СУГ ' + num(p.gir) + ' мг/кг/мин');
    return lead + (parts.length ? ': ' + parts.join(', ') : '') + '. Состав и скорость по листу назначений.';
  }
  function linesText(f) {
    var a = [], L = f.lines || {};
    if (list(L.via).length) a.push('Инфузионная терапия через ' + L.via.join(' и ') + (L.ok ? ', реакции нет' : '') + '.');
    if (has(L.ett) || has(L.ettDepth)) a.push('Размер ЭТТ №' + val(L.ett) + ' на глубине ' + val(L.ettDepth) + ' см.');
    if (has(L.ogt) || has(L.ogtDepth)) a.push('Размер ж/зонда №' + val(L.ogt) + ' глубина ' + val(L.ogtDepth) + ' см.');
    if (has(L.other)) a.push(dot(L.other));
    return a.join(' ');
  }
  /* Баланс — только по фактически введённому объёму, который вписал врач; назначенный объём сюда не подставляется. */
  function balanceText(u) {
    if (!has(u.got)) return '';
    var a = +String(u.got).replace(',', '.'), b = has(u.ml) ? +String(u.ml).replace(',', '.') : NaN, d = Math.round((a - b) * 10) / 10;
    return ' Введено' + (has(u.h) ? ' за ' + num(u.h) + ' ч' : '') + ' – ' + num(u.got) + ' мл' + (isFinite(d) ? ', баланс (введено минус моча) ' + (d > 0 ? '+' : d < 0 ? '−' : '') + num(Math.abs(d)) + ' мл' : '') + '.';
  }
  function nth(n) { return n + (n % 10 === 3 && n % 100 !== 13 ? '-и' : '-е'); }
  /* Сутки ИВЛ и катетера — по датам из карты; ИВЛ только если в записи отмечен инвазивный режим. */
  function daysText(ctx, inv) {
    var a = []; if (inv && ctx.ivlDays) a.push('ИВЛ ' + nth(ctx.ivlDays) + ' сутки'); if (ctx.cvcDays) a.push('центральный катетер ' + nth(ctx.cvcDays) + ' сутки');
    return a.length ? sentence(a) : '';
  }
  function urineText(f, ctx, at) {
    var u = f.urine || {}; if (!has(u.ml) && !list(u.q).length) return balanceText(u).trim();
    var rate = null, w = +(weightAt(ctx, at) || 0) / 1000, h = +String(u.h || '').replace(',', '.');
    if (has(u.ml) && w > 0 && h > 0) rate = Math.round(+String(u.ml).replace(',', '.') / w / h * 10) / 10;
    return 'Диурез ' + (list(u.q).length ? u.q.join(', ') : '') + (has(u.ml) ? (list(u.q).length ? ', ' : '') + 'за ' + (has(u.h) ? num(u.h) + ' ч' : BLANK + ' ч') + ' – ' + num(u.ml) + ' мл' + (rate != null ? ' (' + num(rate) + ' мл/кг/ч)' : '') : '') + '.' + balanceText(u);
  }
  function stoolText(f) {
    var s = f.stool || {}, a = list(s.q);
    if (has(s.n)) {
      var c = num(s.n) + ' ' + plural(+String(s.n).replace(',', '.') || 0, 'раз', 'раза', 'раз');
      if (a.some(function (x) { return /стул/i.test(x); })) a.push(c); else a.unshift('стул ' + c);
    }
    return a.length ? sentence(a) : '';
  }
  function ordersText(ctx, f) {
    var o = list(ctx.orders && ctx.orders.map(function (x) { return [x.name, x.dose, x.route, x.schedule || (x.times ? x.times + ' р/сут' : '')].filter(has).join(' ') + (x.day ? ', ' + nth(x.day) + ' сутки' : ''); }));
    if (!o.length) return '';
    return 'Назначено по листу назначений: ' + o.join('; ') + '.' + (f.given ? ' Назначения получает.' : '');
  }
  /* Изменения листа назначений относительно предыдущего дня — по данным NeoPN, без оценок. */
  function ordersDiff(cur, prev) {
    var key = function (x) { return String(x.name || '').toLowerCase(); }, P = {}, C = {}, out = [];
    (prev || []).forEach(function (x) { P[key(x)] = x; }); (cur || []).forEach(function (x) { C[key(x)] = x; });
    Object.keys(C).forEach(function (k) {
      if (!P[k]) out.push('назначен ' + C[k].name + (has(C[k].dose) ? ' ' + C[k].dose : ''));
      else if ((P[k].dose || '') !== (C[k].dose || '') || (P[k].times || '') !== (C[k].times || '')) out.push(C[k].name + ': доза изменена' + (has(P[k].dose) ? ' с ' + P[k].dose : '') + (has(C[k].dose) ? ' на ' + C[k].dose : ''));
    });
    Object.keys(P).forEach(function (k) { if (!C[k]) out.push('отменен ' + P[k].name); });
    return out;
  }
  function examText(f, full) {
    var x = f.exam || {}, out = [];
    EXAM.forEach(function (g) {
      if (g.full && !full && !list(x[g.id]).length) return;
      var a = list(x[g.id]); if (has((f.examText || {})[g.id])) a.push(f.examText[g.id]);
      if (!a.length) return;
      /* «Кожные покровы бледные, кожные покровы иктеричные» → «Кожные покровы бледные, иктеричные». */
      a = a.map(function (s, i) { var m = /^(кожные покровы|видимые слизистые|тоны сердца|живот) /i.exec(s); return m && i && a.slice(0, i).some(function (q) { return q.toLowerCase().indexOf(m[0].toLowerCase()) === 0; }) ? s.slice(m[0].length) : s; });
      out.push(g.lead ? g.lead + ' ' + low(sentence(a)) : sentence(a));
    });
    return out.join(' ');
  }
  function neuroText(f) { var a = list(f.neuro); if (has(f.neuroText)) a.push(f.neuroText); return a.length ? 'Неврологический статус: ' + sentence(a) : ''; }
  function planText(f) {
    var a = list(f.plan).map(cap); if (has(f.planText)) a = a.concat(String(f.planText).split(/\n+/).map(function (s) { return s.trim(); }).filter(Boolean));
    return a.length ? 'План:\n' + a.map(function (s) { return dot(cap(s)); }).join('\n') : '';
  }
  function doctorLine(ctx) { return 'Дежурный врач ОИТН: ' + (has(ctx.doctor) ? ctx.doctor : BLANK); }

  /* Сравнение с прошлой записью: только из того, что записано, без оценок. */
  function dynamics(prev, f) {
    if (!prev || !prev.f) return [];
    var a = [], pr = prev.f.resp || {}, r = f.resp || {};
    if (pr.mode && r.mode && pr.mode !== r.mode) a.push('респираторная поддержка изменена: ' + (MODE_SHORT[pr.mode] || pr.mode) + ' → ' + (MODE_SHORT[r.mode] || r.mode));
    else if (has(pr.fio2) && has(r.fio2) && +pr.fio2 !== +r.fio2) a.push('FiO₂ ' + (+r.fio2 < +pr.fio2 ? 'снижен' : 'повышен') + ' с ' + num(pr.fio2) + '% до ' + num(r.fio2) + '%');
    var pv = prev.f.vit || {}, v = f.vit || {};
    if (has(pv.spo2) && has(v.spo2) && pv.spo2 !== v.spo2) a.push('Sat ' + pv.spo2 + '% → ' + v.spo2 + '%');
    if (pv.sev !== undefined) {}
    if (prev.f.sev && f.sev && prev.f.sev !== f.sev) a.push('тяжесть: ' + prev.f.sev + ' → ' + f.sev);
    return a;
  }

  /* ---------- дневник ---------- */
  function isFull(entry) { return entry.kind === 'joint' || entry.kind === 'primary' || !!(entry.f && entry.f.full); }
  function composeDiary(entry, ctx, prev) {
    var f = entry.f || {}, full = isFull(entry), at = entry.at, inv = !!(K.SUPPORT[(f.resp || {}).mode] || {}).invasive;
    var slotTxt = entry.slot ? slotRange(entry.slot) : hm(at);
    var head = [];
    if (entry.kind === 'joint') head.push(f.jointDone ? 'Совместный осмотр' + (has(f.jointWith) ? ' с ' + f.jointWith : '') + '.' : 'Совместный осмотр.');
    if (entry.kind === 'extra') head.push('Запись ' + hm(at) + (has(f.title) ? '. ' + dot(f.title) : '.'));
    head.push(header(ctx, at, slotTxt));
    var body1 = [vitalsLine(f.vit, inv)];
    if (full) { var wl = weightLine(ctx, at); if (wl) body1.push(wl); }
    var main = [stateText(f), envText(f), respText(f.resp, f.respExtra), pnText(f, ctx), feedText(f, ctx), examText(f, full),
      (list(f.hemo).length || has(f.hemoText)) ? sentence(list(f.hemo).concat(has(f.hemoText) ? [f.hemoText] : [])) : '', urineText(f, ctx, at), stoolText(f)].filter(has).join(' ');
    var dyn = f.useDynamics ? dynamics(prev, f) : [];
    var blocks = [head.join('\n'), body1.join(' ') + '\n' + main];
    if (dyn.length) blocks.push('В сравнении с предыдущим осмотром: ' + dyn.join('; ') + '.');
    blocks.push(neuroText(f));
    blocks.push([linesText(f), full ? daysText(ctx, inv) : ''].filter(has).join(' '));
    if (has(f.labs)) blocks.push('Лабораторно: ' + dot(f.labs));
    if (has(f.instr)) blocks.push('Инструментально: ' + dot(f.instr));
    if (full || f.showOrders) blocks.push(ordersText(ctx, f));
    var ch = list(f.changes); if (has(f.changesText)) ch.push(f.changesText);
    if (ch.length) blocks.push('Изменения в терапии: ' + ch.map(function (s) { return String(s).trim().replace(/[.;]$/, ''); }).join('; ') + '.');
    blocks.push(planText(f));
    blocks.push(doctorLine(ctx));
    return blocks.filter(has).join('\n\n');
  }

  /* ---------- протоколы и обоснования ---------- */
  var PROTOCOLS = [
    { id: 'worsening', title: 'Ухудшение состояния' },
    { id: 'intubation', title: 'Интубация трахеи' },
    { id: 'extubation', title: 'Экстубация' },
    { id: 'ivl', title: 'Перевод на ИВЛ / смена режима' },
    { id: 'hfo', title: 'Перевод на ВЧИВЛ' },
    { id: 'surfactant', title: 'Введение сурфактанта' },
    { id: 'lisa', title: 'Сурфактант методом LISA' },
    { id: 'inotrope', title: 'Инотропная терапия' },
    { id: 'vasopressor', title: 'Вазопрессорная терапия' },
    { id: 'abx', title: 'Смена антибактериальной терапии' },
    { id: 'line', title: 'Катетеризация' },
    { id: 'transfusion', title: 'Гемотрансфузия' },
    { id: 'procedure', title: 'Другая манипуляция' },
    { id: 'council', title: 'Врачебный консилиум' }
  ];
  var SURF = ['Куросурф', 'Сурванта', 'Альвеофакт'];
  function protoTitle(id) { for (var i = 0; i < PROTOCOLS.length; i++) if (PROTOCOLS[i].id === id) return PROTOCOLS[i].title; return 'Запись'; }
  function why(d) { var a = list(d.whyQ); if (has(d.why)) a.push(String(d.why).trim().replace(/[.]$/, '')); return a.length ? a.join(', ') : '[укажите обоснование]'; }
  function signsText(d) {
    return list(d.signs).map(function (s) {
      var g = K.SIGNS[s]; if (!g) return s;
      return g.text.replace(/\{(\w+)\}/g, function (_, k) {
        return { spo2_low: has(d.spo2) ? ' с десатурацией до ' + num(d.spo2) + '%' : '', hr_low: has(d.hr) ? ' с брадикардией до ' + num(d.hr) + ' в мин' : '', hr_to: has(d.hr) ? ' до ' + num(d.hr) + ' в мин' : '',
          fio2_to: has(d.fio2) ? ' до ' + num(d.fio2) + '%' : '', dn_to: has(d.dn) ? ' до ' + d.dn + ' степени' : '', spo2_to: has(d.spo2) ? ' до ' + num(d.spo2) + '%' : '',
          bp: has(d.bp) ? ' (АД ' + d.bp + ' мм.рт.ст.)' : '', t: has(d.t) ? ' до ' + num(d.t) + '°C' : '' }[k] || '';
      });
    }).join(', ');
  }
  function fill(t, o) { return String(t).replace(/\{(\w+)\}/g, function (_, k) { return has(o[k]) ? String(o[k]) : BLANK; }); }
  function resultPlan(d) {
    var a = [];
    if (has(d.result)) a.push('Результат: ' + dot(d.result));
    if (has(d.plan)) a.push('Дальнейший план: ' + dot(d.plan));
    return a.join('\n');
  }
  /* Масса на момент записи (доза на кг в протоколе — по массе того дня): явная масса в протоколе, иначе масса
     за те сутки из истории NeoPN, в первые сутки жизни — при рождении; текущая — только для сегодняшней записи. */
  function weightAt(ctx, at, own) {
    if (has(own)) return own;
    var day = String(at || '').slice(0, 10), ws = ctx.weights || [];
    for (var i = 0; i < ws.length; i++) if (ws[i].day === day && has(ws[i].w)) return ws[i].w;
    if (has(ctx.bd) && day === String(ctx.bd).slice(0, 10) && has(ctx.bw)) return ctx.bw;
    if (isNow(at)) return ctx.weight || ctx.bw;
    return '';
  }
  function composeProtocol(doc, ctx) {
    var d = doc.d || {}, at = doc.at, age = has(ctx.bd) ? ageText(parse(at) - parse(String(ctx.bd).slice(0, 10) + 'T' + (ctx.bt || '00:00'))) : BLANK;
    var J = K.JUSTIFY || {}, w = weightAt(ctx, at, d.w), sup = K.SUPPORT[d.mode] || {}, body = '';
    var sev = d.sev || BLANK;  // тяжесть — только отмеченная врачом
    switch (doc.kind) {
      case 'worsening':
        body = 'В ' + hm(at) + ' ' + dateRu(at) + ' в возрасте ' + age + ' жизни состояние ребенка с ухудшением за счет ' + (signsText(d) || BLANK) + (has(d.signsText) ? ', ' + d.signsText : '') + '.' +
          (has(d.done) ? '\nПроведено:\n' + String(d.done).trim() : '') + (d.sevAfter ? '\nНа момент осмотра состояние ребенка ' + d.sevAfter + '.' : '');
        break;
      case 'intubation':
        body = 'Учитывая ' + why(d) + ', в возрасте ' + age + ' жизни ребенок интубирован ЭТТ №' + val(d.ett) + ' на глубине ' + val(d.depth) + ' см' +
          (has(d.premed) ? ' (премедикация: ' + d.premed + ')' : '') + ' и переведен на ' + (sup.acc || sup.name || BLANK) + ' со следующими параметрами: ' + (paramsText(d) || BLANK) + '.';
        break;
      case 'extubation':
        body = 'В возрасте ' + age + ' жизни, учитывая ' + why(d) +
          ', ребенок экстубирован и переведен на ' + (sup.acc || sup.name || BLANK) + ' по заданным параметрам: ' + (paramsText(d) || BLANK) + '.' + (has(d.ivlDur) ? ' На ИВЛ находился ' + d.ivlDur + '.' : '');
        break;
      case 'ivl': case 'hfo':
        if (doc.kind === 'hfo') { d = Object.assign({}, d, { mode: 'hfo' }); sup = K.SUPPORT.hfo; }
        body = 'Учитывая ' + why(d) + ', ребенок переведен на ' + (sup.acc || sup.name || BLANK) + ' со следующими параметрами: ' + (paramsText(d) || BLANK) + '.';
        break;
      case 'surfactant': case 'lisa':
        var method = doc.kind === 'lisa' ? 'LISA' : (d.method || BLANK), mgkg = d.dose, mg = has(mgkg) && +w > 0 ? Math.round(+String(mgkg).replace(',', '.') * +w / 100) / 10 : null;
        body = 'Учитывая ' + sev + ' состояние ребенка' + (has(ctx.ga) ? ', срок гестации ' + gaText(ctx.ga, ctx.gad) : '') + (+w > 0 ? ', вес ' + w + ' гр.' : ', вес ' + BLANK + ' гр.') + ', ' + why(d) +
          (has(d.fio2) ? ', кислородозависимость (FiO₂ ' + num(d.fio2) + '%)' : '') + ', в асептических условиях ' + (method === 'LISA' ? 'методом LISA (тонкий катетер' + (has(d.catheter) ? ' ' + d.catheter : '') + ')' : method === 'через ЭТТ' ? 'эндотрахеально через ЭТТ' : 'методом ' + method) +
          ' введен экзогенный сурфактант «' + (d.drug || BLANK) + '» из расчета ' + val(mgkg) + ' мг/кг' + (mg != null ? ' (' + num(mg) + ' мг)' : '') + (has(d.vials) ? ', ' + num(d.vials) + ' фл.' : '') + '.' +
          (has(d.premed) ? ' Премедикация: ' + dot(d.premed) : '') + (has(d.tolerance) ? ' ' + dot(d.tolerance) : '');
        break;
      case 'inotrope': case 'vasopressor':
        var dr = K.DRUGS[d.drug] || { name: d.drug || BLANK, gen: d.drug || BLANK };
        body = doc.kind === 'inotrope'
          ? 'Учитывая нестабильную гемодинамику (' + why(d) + (has(d.bp) ? ', АД ' + d.bp + ' мм.рт.ст.' : '') + '), подключена инотропная терапия ' + (dr.gen || String(dr.name).toLowerCase()) + ' из расчета ' + val(d.dose) + ' мкг/кг/мин методом титрования.'
          : 'Учитывая ' + why(d) + (has(d.bp) ? ' (АД ' + d.bp + ' мм.рт.ст.)' : '') + ', с целью вазоконстрикции подключен ' + String(dr.name).toLowerCase() + ' из расчета ' + val(d.dose) + ' мкг/кг/мин методом титрования.';
        break;
      case 'abx':
        var stop = list(d.stop), start = list(d.start); if (has(d.startText)) start.push(String(d.startText).trim().replace(/[.]$/, ''));
        body = 'Учитывая ' + why(d) + ', проведена смена антибактериальной терапии' + (stop.length ? ': отменен ' + stop.join(', ') : '') +
          (start.length ? (stop.length ? '; ' : ': ') + 'назначен ' + start.join(', ') : '') + (has(d.dose) ? ' (' + d.dose + ')' : '') + '.' + (d.culture ? ' Предварительно взят бак. посев крови.' : '');
        break;
      case 'line':
        var L = K.LINES[d.kind] || { name: d.kind || BLANK }, sz = has(d.size) ? ' ' + d.size : '', dp = has(d.depth) ? ' на глубину ' + num(d.depth) + ' см' : '';
        body = L.umbilical
          ? 'Учитывая ' + sev + ' состояние ребенка, ' + why(d) + ', в строго асептических условиях, после трехкратной обработки пупочной области, произведена постановка ' + L.name.replace('пупочный венозный катетер', 'пупочного венозного катетера').replace('пупочный артериальный катетер', 'пупочного артериального катетера') + sz + dp + ' (согласно измерению).'
          : L.central ? 'Учитывая ' + sev + ' состояние ребенка, ' + why(d) + ', в асептических условиях после трехкратной обработки операционного поля установлен ' + L.name + (has(d.vein) ? ' (' + d.vein + ')' : '') + sz + dp + '.'
            : 'С целью проведения инфузионной терапии установлен ' + L.name + (has(d.vein) ? ' (' + d.vein + ')' : '') + '.';
        if (has(d.complications)) body += ' ' + dot(d.complications); else body += ' Осложнения: ' + BLANK + '.';
        if (has(d.xray)) body += ' Контроль положения: ' + dot(d.xray);
        break;
      case 'transfusion':
        body = 'Учитывая ' + why(d) + ', после проведения проб на совместимость и переопределения группы крови реципиента, с информированного согласия законного представителя проведена трансфузия ' + (d.product || BLANK) +
          ' из расчета ' + val(d.volume) + ' мл/кг' + (has(d.volume) && +w > 0 ? ' (' + num(Math.round(+String(d.volume).replace(',', '.') * +w / 100) / 10) + ' мл)' : '') + '. Реакция на трансфузию: ' + (has(d.reaction) ? d.reaction : BLANK) + '.';
        break;
      case 'procedure':
        body = (has(d.name) ? d.name + '. ' : '') + 'Учитывая ' + why(d) + ', ' + (has(d.descr) ? low(dot(d.descr)) : BLANK + '.');
        break;
      case 'council':
        body = 'Врачебный консилиум.' + '\nСостав: ' + (has(d.members) ? d.members : BLANK) + '.' + '\nПовод: ' + why(d) + '.' +
          '\nЗаключение: ' + (has(d.conclusion) ? dot(d.conclusion) : BLANK) + '\nРешение: ' + (has(d.decision) ? dot(d.decision) : BLANK);
        break;
      default: body = has(d.descr) ? dot(d.descr) : BLANK;
    }
    var title = doc.kind === 'council' ? '' : protoTitle(doc.kind);
    return [title, dateRu(at) + ' г. ' + hm(at) + ' - ' + (dayOfLife(ctx.bd, at) || BLANK) + ' -' + (has(ctx.name) ? ' ' + ctx.name : ''), body, resultPlan(d), doctorLine(ctx)].filter(has).join('\n\n');
  }

  /* ---------- первичный осмотр ---------- */
  function composePrimary(entry, ctx) {
    var f = entry.f || {}, p = entry.p || {};
    var child = 'Ребенок ' + (has(ctx.name) ? ctx.name : BLANK) + (ctx.sex ? ' (' + (ctx.sex === 'ж' ? 'девочка' : 'мальчик') + ')' : '') + ' родился ' + (has(ctx.bd) ? dateRu(ctx.bd) + ' г.' : BLANK) + (has(ctx.bt) ? ' в ' + ctx.bt : '') +
      ' в сроке ' + (has(ctx.ga) ? gaText(ctx.ga, ctx.gad) : BLANK) + '. Вес: ' + (has(ctx.bw) ? ctx.bw + ' г' : BLANK) + '.' + (has(p.length) ? ' Рост: ' + p.length + ' см.' : '') + (has(p.apgar) ? ' Оценка по шкале Апгар ' + p.apgar + ' баллов.' : '');
    var parts = ['Первичный осмотр в ОИТН.', 'Сведения о ребенке:\n' + child];
    if (has(p.mother)) parts.push('Сведения о матери:\n' + dot(p.mother));
    if (has(p.birth)) parts.push('Анамнез родов и объективные данные при рождении:\n' + dot(p.birth));
    var exam = composeDiary(Object.assign({}, entry, { kind: 'primary' }), ctx, null).split('\n\n');
    exam.shift();               // заголовок интервала заменяется заголовком первичного осмотра
    exam.pop();                 // подпись — в конце документа
    parts.push(header(ctx, entry.at) + '\nОбъективные данные в ОИТН:\n' + exam.join('\n\n'));
    if (list(ctx.dx).length || has(ctx.dxText)) parts.push('Предварительный диагноз:\n' + diagnosisText(ctx));
    parts.push(doctorLine(ctx));
    return parts.filter(has).join('\n\n');
  }
  function diagnosisText(ctx) {
    var a = list(ctx.dx).map(function (id, i) { var k = K.diagnosis(id); return k ? (i === 0 ? 'Основной: ' : '') + k.name + (k.icd ? ' (' + k.icd + ')' : '') : id; });
    if (has(ctx.dxText)) a.push(ctx.dxText);
    return a.length ? a.join('.\n') + '.' : BLANK;
  }

  /* ---------- эпикризы: из накопленной истории ребёнка ---------- */
  var EPI = [{ id: 'e3', title: 'Этапный эпикриз (3 сутки)', day: 3 }, { id: 'e14', title: 'Этапный эпикриз (14 сутки)', day: 14 }, { id: 'e28', title: 'Этапный эпикриз (28 сутки)', day: 28 },
    { id: 'e42', title: 'Этапный эпикриз (42 сутки)', day: 42 }, { id: 'e56', title: 'Этапный эпикриз (56 сутки)', day: 56 },
    { id: 'transfer', title: 'Переводной эпикриз' }, { id: 'discharge', title: 'Выписной эпикриз' }];
  function epiTitle(id) { for (var i = 0; i < EPI.length; i++) if (EPI[i].id === id) return EPI[i].title; return 'Эпикриз'; }
  /* Какие этапные эпикризы положены на эту смену (по суткам жизни). */
  function dueEpicrises(ctx, shift) {
    var d = dayOfLife(ctx.bd, shift); if (d == null) return [];
    return EPI.filter(function (e) { return e.day && e.day === d; }).map(function (e) { return e.id; });
  }
  function respHistory(store, upto) {
    var out = [], cur = null;
    (store.entries || []).filter(function (e) { return e.f && e.f.resp && e.f.resp.mode && (!upto || e.at <= upto); }).sort(function (a, b) { return a.at < b.at ? -1 : 1; })
      .forEach(function (e) { var m = MODE_SHORT[e.f.resp.mode] || e.f.resp.mode; if (!cur || cur.m !== m) { cur = { m: m, from: e.at, to: e.at }; out.push(cur); } else cur.to = e.at; });
    (store.docs || []).filter(function (d) { return (d.kind === 'intubation' || d.kind === 'extubation' || d.kind === 'ivl' || d.kind === 'hfo') && (!upto || d.at <= upto); }).forEach(function () {});
    return out.map(function (p) { return p.m + ' с ' + dateRu(p.from) + ' ' + hm(p.from); });
  }
  function composeEpicrisis(kind, store, ctx, at) {
    var docs = (store.docs || []).filter(function (d) { return d.at <= at && d.status !== 'deleted'; }).sort(function (a, b) { return a.at < b.at ? -1 : 1; });
    var entries = (store.entries || []).filter(function (e) { return e.at <= at; }).sort(function (a, b) { return a.at < b.at ? -1 : 1; });
    var lastConf = entries.filter(function (e) { return e.status === 'confirmed'; }).pop() || entries[entries.length - 1];
    var dl = dayOfLife(ctx.bd, at), pc = pca(ctx.ga, ctx.gad, ctx.bd, at);
    var parts = [epiTitle(kind), dateRu(at) + ' г. ' + (dl || BLANK) + ' сутки жизни' + (pc ? ', ПКВ ' + pc.text : '') + (has(ctx.name) ? ' - ' + ctx.name : '')];
    parts.push('Ребенок ' + (has(ctx.name) ? ctx.name : BLANK) + ', родился ' + (has(ctx.bd) ? dateRu(ctx.bd) + ' г.' : BLANK) + (has(ctx.bt) ? ' в ' + ctx.bt : '') + ' в сроке ' + (has(ctx.ga) ? gaText(ctx.ga, ctx.gad) : BLANK) +
      ', с массой ' + (has(ctx.bw) ? ctx.bw + ' г' : BLANK) + '. Поступил в ОИТН ' + (has(ctx.adm) ? dateRu(ctx.adm) + ' в ' + hm(ctx.adm) : BLANK) + '.');
    parts.push('Диагноз:\n' + diagnosisText(ctx));
    var course = docs.map(function (d) { return dateRu(d.at) + ' ' + hm(d.at) + ' – ' + protoTitle(d.kind).toLowerCase() + (d.d && (d.d.drug || d.d.name) ? ' (' + (K.DRUGS[d.d.drug] ? K.DRUGS[d.d.drug].name : (d.d.drug || d.d.name)) + ')' : '') + '.'; });
    parts.push('Течение заболевания (по записям):\n' + (course.length ? course.join('\n') : BLANK));
    var rh = respHistory(store, at); parts.push('Респираторная терапия: ' + (rh.length ? rh.join('; ') + '.' : BLANK));
    var lastResp = entries.filter(function (e) { return e.f && e.f.resp && e.f.resp.mode; }).pop(), dt = daysText(ctx, !!lastResp && !!(K.SUPPORT[lastResp.f.resp.mode] || {}).invasive); if (dt) parts.push(dt);
    // Назначенное по листам: законченные курсы и дни ПП. Текущие препараты перечислены ниже.
    var span = function (r) { return dateRu(r.from).slice(0, 5) + (r.to === r.from ? '' : '–' + dateRu(r.to).slice(0, 5)); }, days = function (n) { return ' (' + n + ' ' + plural(n, 'сутки', 'суток', 'суток') + ')'; };
    if (list(ctx.past).length) parts.push('Законченные курсы (по листам назначений): ' + ctx.past.map(function (c) { return c.name + ' ' + span(c) + days(c.n); }).join('; ') + '.');
    var fd = ctx.feed || {}; if (list(fd.pn).length) parts.push('Парентеральное питание (по листам назначений): ' + fd.pn.map(function (r) { return (r.to === fd.day ? 'с ' + dateRu(r.from).slice(0, 5) : span(r)) + days(r.n); }).join('; ') + (has(fd.full) ? '; полностью энтерально с ' + dateRu(fd.full).slice(0, 5) : '') + '.');
    var w = list((ctx.weights || []).map(function (x) { return x.day && x.w ? dateRu(x.day) + ' – ' + x.w + ' г' : null; }));
    parts.push('Динамика массы: при рождении ' + (has(ctx.bw) ? ctx.bw + ' г' : BLANK) + (w.length ? '; ' + w.slice(-6).join('; ') : '') + (has(ctx.weight) ? (has(ctx.weightFrom) ? '; последняя ' + ctx.weight + ' г (от ' + dateRu(ctx.weightFrom) + ')' : '; текущая ' + ctx.weight + ' г') : '') + (ctx.gain ? '; за неделю ' + (ctx.gain.rate > 0 ? '+' : ctx.gain.rate < 0 ? '−' : '') + Math.abs(ctx.gain.rate) + ' г/кг/сут' : '') + '.');
    var labs = entries.filter(function (e) { return e.f && (has(e.f.labs) || has(e.f.instr)); }).map(function (e) { return dateRu(e.at) + ': ' + [e.f.labs, e.f.instr].filter(has).join('; '); });
    parts.push('Обследования (по записям):\n' + (labs.length ? labs.join('\n') : BLANK));
    var ord = list(ctx.orders && ctx.orders.map(function (x) { return [x.name, x.dose].filter(has).join(' ') + (x.day ? ', ' + nth(x.day) + ' сутки' : ''); }));
    parts.push('Текущая терапия (лист назначений): ' + (ord.length ? ord.join('; ') + '.' : BLANK));
    var pn = pnText({ pnMode: ctx.pn && ctx.pn.mode }, ctx); if (pn) parts.push(pn);
    parts.push('Состояние на момент эпикриза: ' + (lastConf && lastConf.f && lastConf.f.sev ? lastConf.f.sev + (lastConf.f.dyn ? ', ' + lastConf.f.dyn : '') + ' (запись ' + dateRu(lastConf.at) + ' ' + hm(lastConf.at) + ')' : BLANK) + '.');
    if (kind === 'transfer') parts.push('Переводится в ' + BLANK + ' для дальнейшего лечения и выхаживания.');
    if (kind === 'discharge') parts.push('Выписывается в ' + BLANK + ' состоянии. Рекомендации: ' + BLANK + '.');
    parts.push('План: ' + BLANK + '.');
    parts.push(doctorLine(ctx));
    return parts.join('\n\n');
  }

  /* ---------- хранилище одного ребёнка ---------- */
  function newStore(card, name) { return { v: 1, card: card || '', name: name || '', pt: {}, entries: [], docs: [], epi: [] }; }
  /* Защита от смешивания: если на койке другой ребёнок (иной № карты), прежние записи уходят в архив. */
  /* Если № карты сравнить нельзя (нет у записей или в карте), а фамилия другая — решает врач:
     adopt вернёт ask:true, повторный вызов с decision 'other' (другой ребёнок) или 'same' (исправление). */
  function normName(x) { return String(x || '').toLowerCase().replace(/ё/g, 'е').replace(/\s+/g, ' ').trim(); }
  function adopt(store, card, name, decision) {
    card = String(card || '').trim(); name = String(name || '').trim();
    if (!store) return { store: newStore(card, name), archived: null };
    var hasRec = (store.entries || []).length || (store.docs || []).length || (store.epi || []).length;
    if (!(store.card && card) && store.name && name && normName(store.name) !== normName(name) && hasRec) {
      if (decision === 'other') return { store: newStore(card, name), archived: store };
      if (decision !== 'same') return { store: store, archived: null, ask: true };
      store.idLog = (store.idLog || []).concat([{ at: nowIso(), name: [store.name, name] }]);
    }
    if (store.card && card && store.card !== card) {
      // Другой ребёнок — сменились и № карты, и фамилия (или фамилии для сравнения нет).
      if (!(store.name && name && store.name === name)) return { store: newStore(card, name), archived: store };
      // Та же фамилия — исправление № карты: записи остаются, исправление фиксируется.
      store.idLog = (store.idLog || []).concat([{ at: nowIso(), card: [store.card, card] }]);
      store.card = card;
    }
    if (!store.card && card) store.card = card;
    if (name) store.name = name;
    return { store: store, archived: null };
  }
  /* ---------- осмотр по диагнозу (просьба врача 22.12.2026) ----------
     Программа предлагает типичную клинику, врач меняет то, что не сходится. Базовые фразы — из дневников автора
     (neo-oritn/pathway/engine.js, systemsText), отличия по диагнозам — из справочника K.DIAGNOSES и CLINIC ниже.
     Не заполняются никогда: показатели, анализы, диурез, стул, объёмы кормления, выполненные манипуляции, «назначения получает», план. */
  var SKIN = { rose: 'кожные покровы розовые', pr: 'кожные покровы бледно-розовые', pale: 'кожные покровы бледные', ict: 'кожные покровы иктеричные', red: 'кожные покровы гиперемированы' };
  var CHEST = 'обе половины симметрично участвуют в акте дыхания', CHEST_V = 'обе половины симметрично участвуют в акте аппаратного дыхания';
  var CRY = ['на осмотр и манипуляции реагирует эмоциональным плачем', 'на осмотр реагирует слабым плачем'], MOVE = 'на осмотр реагирует двигательной активностью';
  var EVEN = 'дыхание проводится по всем полям равномерно', RALES = ['выслушиваются крепитирующие хрипы', 'выслушиваются влажные хрипы', 'выслушиваются проводные хрипы'];
  /* Взаимоисключающие фразы: новая убирает прежнюю. Только то, что вместе не бывает. */
  var ONE_OF = [
    [SKIN.rose, SKIN.pr, SKIN.pale, SKIN.red], [SKIN.ict, SKIN.rose], [SKIN.ict, SKIN.pr], [SKIN.ict, SKIN.red],
    ['конечности теплые', 'конечности прохладные'], ['симптом «белого пятна» менее 3 сек', 'симптом «белого пятна» более 3 сек'], ['чистые от высыпаний', 'петехиальная сыпь'],
    ['подкожно-жировая клетчатка слабо развита, равномерно распределена', 'подкожно-жировая клетчатка развита умеренно, равномерно распределена'],
    ['видимые слизистые розовые, влажные, чистые', 'видимые слизистые бледные'], ['видимые слизистые розовые, влажные, чистые', 'видимые слизистые суховатые'],
    [CHEST, CHEST_V, 'асимметрична'],
    [EVEN, 'дыхание ослаблено справа', 'дыхание ослаблено слева', 'дыхание на стороне поражения ослаблено', 'дыхание на стороне грыжи не выслушивается'],
    ['хрипов нет', RALES[0]], ['хрипов нет', RALES[1]], ['хрипов нет', RALES[2]],
    ['тоны сердца приглушенные', 'тоны сердца ясные', 'тоны сердца глухие'], ['тахикардия', 'брадикардия'], ['патологические шумы не выслушиваются', 'выслушивается систолический шум'],
    ['живот вздут', 'не вздут', 'запавший, ладьевидный'], ['печень +1,0 см из-под края правой реберной дуги', 'печень +2,0 см из-под края правой реберной дуги'],
    ['селезенка не пальпируется', 'селезенка +1,0 см из-под края левой реберной дуги'], ['перистальтика выслушивается', 'перистальтика ослаблена', 'перистальтика не выслушивается'],
    ['пупочный остаток в скобе, признаков воспаления нет', 'пупочная ранка чистая, сухая', 'пупочная ранка под корочкой'],
    ['угнетен', 'активен', 'возбужден'], ['объем спонтанных движений снижен', 'активен'], ['объем спонтанных движений снижен', 'возбужден'], ['гиподинамия', 'активен'], ['гиподинамия', 'возбужден'],
    CRY.concat(MOVE), ['мышечная гипотония', 'мышечный тонус удовлетворительный', 'мышечная дистония'],
    ['рефлексы врожденного автоматизма снижены, D=S', 'рефлексы врожденного автоматизма вызываются, D=S'], ['Б.р. 1,0х1,0 см, не напряжен', 'Б.р. напряжен'],
    ['реакция зрачков на свет живая', 'реакция зрачков на свет вялая'],
    HEMO, ['не срыгивает', 'срыгивает'], ['по ж/зонду патологического отделяемого нет', 'по ж/зонду застойное отделяемое'], ['по ж/зонду патологического отделяемого нет', 'по ж/зонду геморрагическое отделяемое'],
    ['стула не было', 'стул меконий', 'стул переходный', 'стул желтый, кашицеобразный']
  ];
  function against(a, b) { return a !== b && ONE_OF.some(function (g) { return g.indexOf(a) >= 0 && g.indexOf(b) >= 0; }); }
  /* Порядок фраз — как в списке, чтобы замена вставала на своё место; фраза не из списка идёт следом за начинающей предложение. */
  function phraseOrder(path, a) {
    var id = path.replace(/^.*\./, ''), g = EXAM.filter(function (x) { return x.id === id; })[0], o = g ? g.opts : /neuro$/.test(path) ? NEURO : null;
    if (!o) return a;
    var at = function (x) { var i = o.indexOf(x); return i >= 0 ? i : /^кожные/.test(x) ? 0 : x === 'асимметрична' ? 1.5 : x === 'возбужден' ? 2.5 : /^селезенка/.test(x) ? 7.5 : /зрачков/.test(x) ? 16.5 : /^дыхание/.test(x) ? 0 : /^напряжен/.test(x) ? 3.5 : /^запавший/.test(x) ? 0.5 : 50; };
    return a.map(function (x, i) { return [at(x), i, x]; }).sort(function (p, q) { return p[0] - q[0] || p[1] - q[1]; }).map(function (x) { return x[2]; });
  }
  function put(path, a, v) { return phraseOrder(path, list(a).filter(function (x) { return x !== v && !against(x, v); }).concat([v])); }
  /* Нажатие врача: повторное снимает фразу, новое убирает противоречащую. */
  function toggle(path, a, v) { a = list(a); return a.indexOf(v) >= 0 ? a.filter(function (x) { return x !== v; }) : put(path, a, v); }

  var LOW_NEURO = ['угнетен', 'объем спонтанных движений снижен', 'мышечная гипотония', 'гиподинамия', 'рефлексы врожденного автоматизма снижены, D=S'];
  /* Чем клиника отличается от базовой: раздел → что поставить; '-' — что убрать. */
  var CLINIC = {
    rds: { chest: ['втяжение нижней апертуры грудной клетки'], ausc: ['ослабленное'] },
    pneumonia: { ausc: ['ослабленное', RALES[0]] },
    resp_other: { chest: ['втяжение уступчивых мест грудной клетки'], ausc: ['ослабленное'] },
    mas: { skin: [SKIN.pr, 'с мекониальным прокрашиванием'], ausc: ['ослабленное', RALES[1]] },
    pulm_hemorrhage: { ausc: ['ослабленное', RALES[1]] },
    pneumomediastinum: { ausc: ['ослабленное'] }, atelectasis: { ausc: ['ослабленное'] },
    pneumothorax: { chest: ['асимметрична'], ausc: ['дыхание на стороне поражения ослаблено'] },
    pphn: { skin: [SKIN.pr, 'лабильность сатурации'], ausc: ['ослабленное'] }, pphn_comorbid: { skin: [SKIN.pr, 'лабильность сатурации'] },
    bpd: { chest: ['втяжение уступчивых мест грудной клетки'], ausc: ['жесткое'] },
    hie: { neuro: LOW_NEURO.concat(CRY[1], 'реакция зрачков на свет вялая') },
    ivh: { neuro: LOW_NEURO }, cerebral_depression: { neuro: LOW_NEURO },
    cerebral_excitability: { neuro: ['возбужден', CRY[0], 'мышечная дистония', 'рефлексы врожденного автоматизма вызываются, D=S', 'тремор подбородка и конечностей'] },
    seizures: { neuro: ['угнетен', 'мышечная дистония', 'рефлексы врожденного автоматизма снижены, D=S', 'судорог нет'], '-': ['гиподинамия', 'объем спонтанных движений снижен'] },
    sepsis: { skin: [SKIN.pale, 'с мраморным рисунком', 'симптом «белого пятна» более 3 сек', 'конечности прохладные'] },
    nec: { abd: ['живот вздут', 'напряжен', 'болезненный при пальпации', 'перистальтика ослаблена'], '-': ['живот мягкий', 'доступен поверхностной и глубокой пальпации'], npo: 'по ж/зонду застойное отделяемое' },
    feeding_intol: { abd: ['живот вздут', 'перистальтика ослаблена'], '-': ['живот мягкий'] },
    jaundice: { skin: [SKIN.ict] },
    hdn: { skin: [SKIN.pale, SKIN.ict], abd: ['селезенка +1,0 см из-под края левой реберной дуги'] }, hdn_rh: { skin: [SKIN.pale, SKIN.ict] },
    dic: { skin: [SKIN.pale, 'петехиальная сыпь'] },
    anemia: { skin: [SKIN.pale] }, anemia_congenital: { skin: [SKIN.pale] }, hydrops: { skin: [SKIN.pale, 'отечный синдром'] },
    polycythemia: { skin: [SKIN.red, 'с цианотичным оттенком'] },
    pda: { heart: ['выслушивается систолический шум'] }, vsd: { heart: ['выслушивается систолический шум'] }, chd: { heart: ['выслушивается систолический шум'] },
    tga: { skin: [SKIN.pr, 'с цианотичным оттенком'] },
    cdh: { chest: ['асимметрична'], ausc: ['дыхание на стороне грыжи не выслушивается'], abd: ['запавший, ладьевидный'] },
    gastroschisis: { abd: ['петли кишечника вне брюшной полости'], '-': ['живот мягкий', 'не вздут', 'доступен поверхностной и глубокой пальпации', 'печень +1,0 см из-под края правой реберной дуги', 'селезенка не пальпируется', 'перистальтика выслушивается'], npo: '' },
    esophageal_atresia: { npo: '' }, duodenal_atresia: { npo: '' },
    iugr: { ppc: ['подкожно-жировая клетчатка слабо развита, равномерно распределена'] }
  };
  var GRAVE = ['extreme_preterm', 'elbw', 'pulm_hemorrhage', 'pneumomediastinum', 'pphn_comorbid', 'dic', 'gi_bleeding', 'aki'];
  var FULL_ONLY = ['печень +1,0 см из-под края правой реберной дуги', 'селезенка не пальпируется', 'селезенка +1,0 см из-под края левой реберной дуги'];
  function supportOf(f) { var m = (f.resp || {}).mode, k = K.SUPPORT[m] || {}; return { inv: !!k.invasive, dn: !m || m === 'none' ? '' : k.invasive ? 'III' : m === 'o2' ? 'I' : 'II' }; }
  function drugKind(ctx, re) { return (ctx.orders || []).some(function (x) { return re.test(x.name || ''); }); }
  function hemoOf(ctx) { return drugKind(ctx, /адреналин|эпинефрин|карденор/i) ? HEMO[2] : drugKind(ctx, /д[оа][пф]амин|добутамин|милринон/i) ? HEMO[1] : HEMO[0]; }
  function clinic(ctx, f, at, full) {
    var ids = list(ctx.dx).filter(function (id) { return K.diagnosis(id); }); if (!ids.length) return null;
    var dx = ids.map(function (id) { return K.diagnosis(id); }), sup = supportOf(f), dl = dayOfLife(ctx.bd, at) || 0;
    var grave = dx.some(function (d) { return !d.comorbid || GRAVE.indexOf(d.id) >= 0; });
    var sed = drugKind(ctx, /фентанил|морфин|мидазолам/i), g = {
      skin: [SKIN.rose, 'конечности теплые', 'чистые от высыпаний'],
      ppc: [EXAM[1].opts[+ctx.ga > 0 && +ctx.ga < 32 ? 0 : 1], 'видимые слизистые розовые, влажные, чистые'],
      chest: ['грудная клетка цилиндрической формы', sup.inv ? CHEST_V : CHEST], ausc: [EVEN].concat(sup.inv ? ['аппаратное'] : [], ['хрипов нет']),
      heart: ['тоны сердца приглушенные', 'ритм правильный', 'патологические шумы не выслушиваются'],
      abd: ['живот мягкий', 'не вздут', 'доступен поверхностной и глубокой пальпации', FULL_ONLY[0], FULL_ONLY[1], 'перистальтика выслушивается'],
      umb: [list((f.lines || {}).via).indexOf('вену пуповины') >= 0 ? 'пупочный катетер фиксирован, признаков воспаления нет' : dl <= 7 ? 'пупочный остаток в скобе, признаков воспаления нет' : 'пупочная ранка чистая, сухая'],
      neuro: (sed ? ['на фоне седации', 'объем спонтанных движений снижен', 'мышечная гипотония'] :
        grave ? ['ребенок в сознании', sup.inv ? MOVE : CRY[0]].concat(LOW_NEURO) : ['ребенок в сознании', 'активен', sup.inv ? MOVE : CRY[0], 'мышечный тонус удовлетворительный', 'рефлексы врожденного автоматизма вызываются, D=S'])
        .concat(['Б.р. 1,0х1,0 см, не напряжен', 'реакция зрачков на свет живая'], sed ? [] : ['корнеальные рефлексы сохранены']) };
    var npo = null, focal = false, drop = [];
    /* Основной диагноз (первый) применяется последним и поэтому главнее; желтушность кожи — всегда поверх. */
    ids.slice().reverse().sort(function (a, b) { var ic = function (id) { return ((CLINIC[id] || {}).skin || []).indexOf(SKIN.ict) >= 0 ? 1 : 0; }; return ic(a) - ic(b); }).forEach(function (id) {
      var c = CLINIC[id] || {}; if (c.npo != null) npo = c.npo || npo || '';
      drop = drop.concat(c['-'] || []); if ((c.chest || []).indexOf('асимметрична') >= 0) focal = true;
      Object.keys(g).forEach(function (k) { if (k === 'neuro' && sed) return; (c[k] || []).forEach(function (p) { if (k === 'neuro' && sup.inv && CRY.indexOf(p) >= 0) p = MOVE; g[k] = put('exam.' + k, g[k], p); }); });
    });
    Object.keys(g).forEach(function (k) { g[k] = phraseOrder(k === 'neuro' ? 'f.neuro' : 'exam.' + k, g[k].filter(function (p) { return drop.indexOf(p) < 0; })); });
    if (focal) g.ausc = put('exam.ausc', g.ausc.filter(function (p) { return p !== EVEN; }), ids.indexOf('cdh') >= 0 ? 'дыхание на стороне грыжи не выслушивается' : 'дыхание на стороне поражения ослаблено').filter(function (p) { return p !== 'ослабленное'; });
    var rs = [], pre = false;
    dx.forEach(function (d) { if (d.id === 'preterm' || d.id === 'extreme_preterm') { pre = true; return; } String(d.reason || '').replace(/ ?\{side_gen\}/g, '').split(/,\s*/).forEach(function (r) { if (r && rs.indexOf(r) < 0) rs.push(r); }); });
    var hemo = hemoOf(ctx); if (hemo !== HEMO[0] && !rs.some(function (r) { return /гемодинамическ/.test(r); })) rs.push('гемодинамических нарушений');
    if (!rs.length && pre) rs.push('незрелости органов и систем');
    var out = { sev: grave ? 'тяжелое' : 'средней тяжести', reasons: rs, immature: pre, hemo: [hemo], neuro: g.neuro, exam: {}, auto: 'dx' };
    if (rs.some(function (r) { return /\{dn\}/.test(r); })) { out.dn = sup.dn; out.dnAuto = true; }
    EXAM.forEach(function (x) { out.exam[x.id] = g[x.id]; });
    if (npo != null && !(+String(ctx.enteral || '').replace(',', '.') > 0)) out.feed = { npo: true, tol: npo ? [npo] : [] };
    return full ? out : brief(out);
  }
  /* Короткий дневник: без ПЖК, пупка, размеров печени и подробной неврологии — как в дневниках автора. */
  function brief(f) {
    ['ppc', 'umb'].forEach(function (k) { if (f.exam) delete f.exam[k]; });
    if (f.auto === 'dx') {
      f.exam.abd = f.exam.abd.filter(function (p) { return FULL_ONLY.indexOf(p) < 0; });
      f.neuro = f.neuro.filter(function (p) { return ['ребенок в сознании', 'угнетен', 'активен', 'возбужден', 'на фоне седации', 'судорог нет', 'тремор подбородка и конечностей'].indexOf(p) >= 0; });
    }
    return f;
  }
  /* Развёрнутый осмотр: добавляются только недостающие подробности, выбранное врачом остаётся. */
  function detail(f, ctx, at, lastFull) {
    var c = clinic(ctx, f, at, true), x = f.exam = f.exam || {}, old = (lastFull && lastFull.f.exam) || {};
    ['ppc', 'umb'].forEach(function (k) { if (!list(x[k]).length) { var a = list(old[k]).length ? clone(old[k]) : c && c.exam[k]; if (a) x[k] = a; } });
    if (!c) return f;
    var add = function (path, a, from, only) { from.forEach(function (p) { if (only && only.indexOf(p) < 0) return; if (a.indexOf(p) < 0 && !a.some(function (q) { return against(p, q); })) a = put(path, a, p); }); return a; };
    if (list(x.abd).length && !lastFull) x.abd = add('exam.abd', x.abd, c.exam.abd, FULL_ONLY);
    if (list(f.neuro).length && f.neuro.length < 4 && !lastFull) f.neuro = add('f.neuro', f.neuro, c.neuro);
    return f;
  }
  /* Сменили режим поддержки: «аппаратное дыхание» и предложенная степень ДН следуют за ним. */
  function fitSupport(f) {
    var s = supportOf(f), x = f.exam || {};
    if (f.dnAuto) f.dn = s.dn;
    if (!f.auto && !f.carried) return f;
    if (list(x.chest).length) x.chest = x.chest.map(function (p) { return p === CHEST || p === CHEST_V ? (s.inv ? CHEST_V : CHEST) : p; });
    if (list(x.ausc).length) x.ausc = s.inv ? put('exam.ausc', x.ausc, 'аппаратное') : x.ausc.filter(function (p) { return p !== 'аппаратное'; });
    if (s.inv && list(f.neuro).length) f.neuro = f.neuro.map(function (p) { return CRY.indexOf(p) >= 0 ? MOVE : p; });
    return f;
  }
  function examBlank(f) { return !f.sev && !list(f.reasons).length && !list(f.hemo).length && !list(f.neuro).length && !Object.keys(f.exam || {}).some(function (k) { return list(f.exam[k]).length; }); }
  /* Новая запись: сначала то, что врач уже выверил в записи этой или прошлой смены, иначе — клиника по диагнозу. */
  function prefill(entry, store, ctx, byDx) {
    var f = entry.f, full = isFull(entry), near = (store.entries || []).filter(function (e) { return e.at < entry.at && e.id !== entry.id && e.f && !examBlank(e.f) && e.shift >= addDays(entry.shift, -1); }).sort(function (a, b) { return a.at < b.at ? 1 : -1; });
    var prev = byDx ? null : near[0];
    if (prev) {
      var c = carryFrom(prev), keep = ['sev', 'reasons', 'reasonText', 'dn', 'immature', 'exam', 'examText', 'hemo', 'neuro'];
      keep.forEach(function (k) { if (c[k] != null) f[k] = c[k]; });
      if (has(prev.f.neuroText)) f.neuroText = prev.f.neuroText;
      if (prev.f.dnAuto) f.dnAuto = true;
      if (c.feed) { f.feed = c.feed; if (prev.shift !== entry.shift) ['vol', 'inc', 'day'].forEach(function (k) { delete f.feed[k]; }); }
      if (list(f.hemo).length === 1 && HEMO.indexOf(f.hemo[0]) < 3) f.hemo = [hemoOf(ctx)];
      f.carried = prev.at; delete f.auto;
      if (full) detail(f, ctx, entry.at, near.filter(isFull)[0]); else brief(f);
      fitSupport(f); return true;
    }
    var t = clinic(ctx, f, entry.at, full); if (!t) return false;
    ['reasonText', 'neuroText', 'examText', 'carried', 'dn', 'dnAuto'].forEach(function (k) { delete f[k]; });
    if (t.feed && f.feed && !examBlank({ exam: { a: [f.feed.milk, f.feed.vol, f.feed.day] } })) delete t.feed;
    Object.assign(f, t); return true;
  }
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
  function entryFor(store, shift, slot) { return (store.entries || []).filter(function (e) { return e.shift === shift && e.slot === slot && e.kind !== 'extra'; })[0] || null; }
  function prevEntry(store, at, id) { return (store.entries || []).filter(function (e) { return e.at < at && e.id !== id && e.f; }).sort(function (a, b) { return a.at < b.at ? 1 : -1; })[0] || null; }
  function makeEntry(shift, slot, at) {
    var kind = slot === SLOTS[0] ? 'joint' : slot ? 'diary' : 'extra';
    var t = at || slotAt(shift, slot);
    return { id: uid(), kind: kind, slot: slot || '', shift: shift || shiftOf(t), at: t, f: {}, text: '', manual: false, status: 'draft', versions: [], created: nowIso() };
  }
  /* Перенос осмотра из прошлой записи: только выбранные врачом находки и поддержка; показатели, диурез, анализы — нет. */
  var CARRY = ['sev', 'dyn', 'reasons', 'reasonText', 'dn', 'immature', 'env', 'hum', 'photo', 'resp', 'respExtra', 'pnMode', 'feed', 'exam', 'examText', 'hemo', 'neuro', 'lines', 'given', 'plan'];
  function carryFrom(prev) { var f = {}; if (!prev || !prev.f) return f; CARRY.forEach(function (k) { if (prev.f[k] != null) f[k] = clone(prev.f[k]); }); f.carried = prev.at; return f; }
  /* Подтверждение: текст фиксируется, версия сохраняется; правка подтверждённого создаёт новую версию. */
  function confirm(entry, by) {
    entry.status = 'confirmed'; entry.confirmedAt = nowIso();
    entry.versions = (entry.versions || []).concat([{ at: entry.confirmedAt, text: entry.text, by: by || '' }]).slice(-30);
    return entry;
  }
  function reopen(entry) { entry.status = 'draft'; return entry; }

  var api = { VERSION: 1, BLANK: BLANK, SLOTS: SLOTS, SEV: SEV, DYN: DYN, REASONS: REASONS, DN: DN, EXAM: EXAM, NEURO: NEURO, HEMO: HEMO, FEED_TOL: FEED_TOL, FEED_ROUTE: FEED_ROUTE,
    URINE: URINE, STOOL: STOOL, LINES_Q: LINES_Q, PLAN: PLAN, RESP_EXTRA: RESP_EXTRA, MODES: MODES, MODE_SHORT: MODE_SHORT, PROTOCOLS: PROTOCOLS, SURF: SURF, EPI: EPI, K: K,
    parse: parse, iso: iso, nowIso: nowIso, dateRu: dateRu, hm: hm, addDays: addDays, shiftOf: shiftOf, slotAt: slotAt, slotEnd: slotEnd, slotRange: slotRange, currentSlot: currentSlot,
    dayOfLife: dayOfLife, pca: pca, ageText: ageText, durText: durText, paramsText: paramsText, respText: respText, ordersDiff: ordersDiff, dynamics: dynamics,
    weightAt: weightAt, composeDiary: composeDiary, composePrimary: composePrimary, composeProtocol: composeProtocol, composeEpicrisis: composeEpicrisis, protoTitle: protoTitle, epiTitle: epiTitle,
    dueEpicrises: dueEpicrises, diagnosisText: diagnosisText, newStore: newStore, adopt: adopt, entryFor: entryFor, prevEntry: prevEntry, makeEntry: makeEntry, carryFrom: carryFrom,
    toggle: toggle, clinic: clinic, prefill: prefill, detail: detail, brief: brief, fitSupport: fitSupport, examBlank: examBlank, isFull: isFull, ONE_OF: ONE_OF, CLINIC: CLINIC,
    confirm: confirm, reopen: reopen, uid: uid };
  return api;
})();
if (typeof module !== 'undefined') module.exports = NeoDiary;
