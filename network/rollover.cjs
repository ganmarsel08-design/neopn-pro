'use strict';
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
    ...source, f, calendarDate:true, day:today, at:now, carryFrom:old.day, autoDraft:true, canSign:false,
    // У прежних версий пробы после полуночи могли попасть во вчерашнюю карту.
    samples:source.calendarDate?[]:(source.samples||[]).filter(s=>s.dt?.slice(0,10)===today), ferritin:'', growth:{sex:source.growth?.sex||''}, nutrition:null,
    admitTime:'', periodCounts:{}, records:(source.records||[]).map(({periodCount,...record})=>record)
  };
  // Ночные объёмы относятся к укороченному интервалу, а не к следующим 24 часам.
  if (early) {
    Object.assign(next,{ferritin:source.ferritin||'',growth:source.growth,
      admitTime:source.admitTime,periodCounts:source.periodCounts||{},records:source.records||[]});
  } else if (short) {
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
if (typeof module !== 'undefined') module.exports = {nextWardBundle, keepNightSheet};
