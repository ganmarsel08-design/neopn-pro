'use strict';
// Препарат вводят реже одного раза в сутки: 36, 48 ч или «2 раза в неделю» (84). Иначе 0.
function rareHours(r) {
  if (!r) return 0;
  if (Number(r.longH) > 24) return Number(r.longH);
  const dose = String(r.dose || '');
  if (/2 раза в неделю/.test(dose)) return 84;
  const m = dose.match(/каждые ([\d,]+) ч/), h = m ? Number(m[1].replace(',', '.')) : Number(r.intervalH);
  return h > 24 ? h : 0;
}
// Время вчерашнего введения не годится для сегодняшнего листа, если интервал больше суток: повтор дал бы дозу раньше срока.
function dropRareClocks(clocks, records) {
  const rare = new Set((records || []).filter(rareHours).map(r => r.key));
  return Object.fromEntries(Object.entries(clocks || {}).filter(([k]) => !rare.has(k)));
}
// Момент введения по листу дня day. Лист идёт до 09:00 следующего дня; ночной (поступление до 09:00) — до 09:00 того же дня.
const sheetEarly = admit => !!admit && admit < '09:00';
function doseMoment(day, time, admit) {
  return Date.parse(day + 'T' + time + 'Z') + (time < '09:00' && !sheetEarly(admit) ? 86400000 : 0);
}
// Последнее время этого препарата в прежних листах того же ребёнка: {at} — время из листа, {day} — был в листе без времени.
function lastRareDose(archive, day, x, who, night) {
  const norm = s => String(s ?? '').trim().toLowerCase(), found = [];
  for (const [set, own] of [[archive?.days, false], [archive?.nights, !night]])
    for (const [d, q] of Object.entries(set || {})) {
      if (d > day || d === day && !own || !q?.f || ['card','name','bd'].some(k => norm(q.f[k]) !== norm(who[k]))) continue;
      for (const r of q.records || []) if (r.key === x.key || norm(r.name) === norm(x.name)) {
        const times = (r.schedule || []).filter(t => /^\d\d:\d\d$/.test(t));
        found.push(times.length ? {day: d, at: Math.max(...times.map(t => doseMoment(d, t, q.admitTime)))} : {day: d});
      }
    }
  const timed = found.filter(r => r.at).sort((a, b) => b.at - a.at)[0];
  return timed || found.sort((a, b) => b.day.localeCompare(a.day))[0] || null;
}
// Противомикробные препараты: у них считаются сутки курса.
const COURSE = /циллин|бактам|клавулан|цеф(?!екон)|пенем|азтреонам|мицин|микацин|тейкопланин|колист|полимиксин|линезолид|метронидазол|флоксацин|триметоприм|ко-тримоксазол|рифамп|флуконазол|амфотерицин|амфолип|фунгин|цикловир/i;
const dayNumber = (from, day) => 1 + Math.round((Date.parse(day) - Date.parse(from)) / 86400000);
// Первый день курса: дата, которую указал врач, иначе — первый из идущих подряд листов этого ребёнка с этим препаратом.
// Пропущенные листы (карту не открывали) курс не прерывают, если их не больше двух; лист без препарата прерывает.
function courseStart(archive, day, x, who, starts) {
  const norm = s => String(s ?? '').trim().toLowerCase(), key = norm(x?.name);
  if (!key || !COURSE.test(key)) return '';
  const own = q => { const v = q?.[key]; return /^\d{4}-\d\d-\d\d$/.test(v || '') ? v : ''; };
  if (own(starts) && own(starts) <= day) return own(starts);
  let first = day;
  for (const d of Object.keys(archive?.days || {}).filter(k => k < day).sort().reverse()) {
    const q = archive.days[d];
    if (!q?.f || ['card','name','bd'].some(k => norm(q.f[k]) !== norm(who[k])) || dayNumber(d, first) > 4) break;
    if (!(q.records || []).some(r => norm(r.name) === key && r.state !== 'dup')) break;
    first = d;
    if (own(q.starts) && own(q.starts) <= d) return own(q.starts);
  }
  return first;
}
// Единственная операция перехода между соседними сменами для браузера и сервера.
// parts: текущая карта, архив смен, история измерений. Оригиналы не меняются.
function nextWardBundle(parts, today, now) {
  if (!parts[0]) return null;
  const old = JSON.parse(parts[0]);
  const gap = (Date.parse(today) - Date.parse(old.day)) / 86400000;
  if (gap !== 1 || !old.f || old.closedDay === today) return null;
  const history = JSON.parse(parts[1] || 'null') || {v:1,card:old.f.card || '',days:{}};
  if (!history.days || (history.card && old.f.card && history.card !== String(old.f.card).trim()))
    throw Error('Проверьте номер карты и архив.');
  const samePatient = x => x?.f && ['card','name','bd'].every(k =>
    String(x.f[k] ?? '').trim() === String(old.f[k] ?? '').trim());
  // Существующий лист имеет приоритет. Не смешиваем пациентов на одной койке.
  const current = history.days[today];
  if (current) {
    if (!samePatient(current) || current.day !== today) throw Error('Сверьте сегодняшнюю карту.');
    return [JSON.stringify(current), parts[1], parts[2]];
  }
  if (history.days[old.day] && !samePatient(history.days[old.day]))
    throw Error('Сверьте вчерашнюю карту.');
  const source = history.days[old.day] || old;
  const f = {...source.f};
  const short = !!source.admitTime && source.admitTime !== '09:00';
  // До календарного перехода поступления 00:00–08:59 записывались под вчерашней датой.
  // Сохраняем их фактический период и исходный архив при первом открытии.
  const early = !source.calendarDate && short && source.admitTime < '09:00';
  const born = Date.parse(f.bd);
  if (Number.isFinite(born)) f.dol = born<=Date.parse(today) ? String(1+(Date.parse(today)-born)/86400000) : '';
  else if (Number(f.dol)>0) f.dol=String(Number(f.dol)+(early?0:1));
  const next = {
    ...source, f, weightFrom: !early && String(f.weight ?? '').trim() ? source.weightFrom || old.day : '', calendarDate:true, day:today, at:now, carryFrom:old.day, autoDraft:true, canSign:false,
    // У прежних версий пробы после полуночи могли попасть во вчерашнюю карту.
    samples:source.calendarDate?[]:(source.samples||[]).filter(s=>s.dt?.slice(0,10)===today), ferritin:'', growth:{sex:source.growth?.sex||''}, nutrition:null,
    admitTime:'', periodCounts:{}, records:(source.records||[]).map(({periodCount,...record})=>record)
  };
  // Ночные объёмы относятся к укороченному интервалу, а не к следующим 24 часам.
  if (early) {
    Object.assign(next,{ferritin:source.ferritin||'',growth:source.growth,
      admitTime:source.admitTime,periodCounts:source.periodCounts||{},records:source.records||[]});
  } else {
    if (source.clocks) next.clocks = dropRareClocks(source.clocks, source.records);
    next.records = next.records.map(r => rareHours(r) ? {...r, clock:'', schedule:[]} : r);
  }
  if (!early && short) {
    Object.assign(f,{enteral:'',feedStart:'',fatHours:'',drugs:''});
    Object.assign(next,{feedInputs:[],mlG10:'',stp:{},drugMl:'',pnMode:'auto'});
  }
  history.days[old.day]=source;
  history.days[today]=next;
  for (const key of Object.keys(history.days).sort().slice(0,-60)) delete history.days[key];
  return [JSON.stringify(next), JSON.stringify(history), parts[2]];
}
// Ревью 14.12.2026: поступление 00:00–08:59 и полный лист с 09:00 приходятся на одну календарную дату.
// Когда врач переходит на полные сутки, ночной лист не затирается, а остаётся в архиве койки отдельно (a.nights[day]).
function keepNightSheet(a, day, x) {
  const prev = a?.days?.[day];
  if (!prev || !x || x.admitTime || !prev.admitTime || prev.admitTime >= '09:00') return a;
  if (!['card','name','bd'].every(k => String(prev.f?.[k] ?? '').trim() === String(x.f?.[k] ?? '').trim())) return a;
  a.nights = {...(a.nights || {}), [day]: prev};
  for (const key of Object.keys(a.nights).sort().slice(0,-60)) delete a.nights[key];
  return a;
}
if (typeof module !== 'undefined') module.exports = {nextWardBundle, keepNightSheet, rareHours, dropRareClocks, doseMoment, lastRareDose, COURSE, dayNumber, courseStart};
