// В сетевом режиме создаёт черновики только сервер.
const serverRounds=false;
function carryLocal(td){
 const failed=[];
 for(const b of bedIds){
  try{
   const parts=bedBundle(b);
   const next=nextWardBundle(parts,td,Date.now());
   if(next){
    if(JSON.stringify(bedBundle(b))!==JSON.stringify(parts))throw Error();
    replaceBundles({[b]:next});
   }
  }catch{failed.push(b)}
 }
 $('carry-error').hidden=!failed.length;
 $('carry-error').textContent=failed.length?'Не удалось перенести койки '+failed.join(', ')+'. Проверьте архив и место для хранения.':'';
}
function switchWorkDay(td){
 if(td<=today())return;
 const before=today(),showingSummary=!$('view-shift').hidden,selected=calendarDay;
 const preserve=!!bedCur&&!bedView&&(prnEd||document.querySelector('dialog[open]')||
  [...document.querySelectorAll('#kos-fields input')].some(e=>e.value.trim()));
 clearTimeout(bedT);bedT=0;
 workDay=td;
 if(bedCur&&!bedView){
  if(preserve){
   // Оставляем незаконченный ввод на его исходной дате.
   bedView=before;calendarDay=before;dayOpts();render();
   bedInfo('Открыта предыдущая смена. Завершите ввод и нажмите «Сегодня».');
  }else dayLoad('');
 }else if(!bedCur&&!hasPatientData())$('date').value=td;
 if(showingSummary){calendarDay=selected;show('shift')}
 syncCalendar();wardBeds();
 $('roll-next').hidden=!preserve;
}
function checkDay(){
 const td=activeShift();
 if(!$('night-sheet').hidden&&kzLocal().slice(11)>='09:00')$('night-sheet').hidden=true;
 if(td<=today()||bedBusy)return;
 printOk=false;document.body.classList.add('noprint-all');
 if(serverRounds)return;
 if(bedCur&&!bedSave()){
  $('carry-error').hidden=false;$('carry-error').textContent='Сначала сохраните изменения предыдущей смены. Переход приостановлен.';return
 }
 carryLocal(td);
 switchWorkDay(td);
}
function previousDose(x,previous){
 if(!carryFrom||!bedCur)return '';
 const old=previous?.find(r=>r.key===x.key);
 if(!old||old.dose===x.dose&&old.times===x.times&&old.prep===x.prep)return '';
 return '<div class="previous-dose">Было '+esc(dayDm(carryFrom))+' · '+esc([old.dose,old.times?old.times+' р/сут':'',old.prep].filter(Boolean).join(' · '))+'</div>';
}
// Интервал больше суток (гентамицин 36–48 ч, флуконазол 2 раза в неделю): время прошлого введения берётся из прежних листов койки.
// Это время, назначенное в листе. Фактическое введение программа не знает.
function setRare(x){
 x.rare=null;const h=x.kind==='bolus'?rareHours(x):0;if(!h)return;
 const day=bedView||today(),admit=$('admit').value,start=doseMoment(day,sheetEarly(admit)?admit:'09:00',admit);
 let past=bedCur?lastRareDose(daysGet(bedCur),day,x,{card:$('card').value,name:$('name').value,bd:$('bd').value},nightView):null;
 if(past&&Date.parse(day)-Date.parse(past.day)>10*86400000)past=null; // старый курс
 const due=past?.at&&h!==84?past.at+h*3600000:null,end=Date.parse((sheetEarly(admit)?day:addDate(day,1))+'T09:00Z');
 const own=x.enteredTimes.map(t=>doseMoment(day,t,admit));
 x.rare={h,at:past?.at||null,seen:past&&!past.at?past.day:'',due,later:!!due&&due>=end,start,first:own.length?Math.min(...own):null};
}
const rareStamp=ms=>{const s=new Date(ms).toISOString();return dayDm(s.slice(0,10))+' '+s.slice(11,16)};
const rareEvery=h=>h===84?'2 раза в неделю':'1 раз в '+f(h,1)+' ч';
function rareNote(x){
 const q=x.rare;if(!q)return '';
 if(q.first&&q.due&&q.first<q.due)return 'Раньше интервала. По листу прошлое введение '+rareStamp(q.at)+', прошло '+f((q.first-q.at)/3600000,1)+' ч из '+f(q.h,1)+'.';
 if(q.first)return '';
 if(q.due)return 'По листу прошлое введение '+rareStamp(q.at)+'. '+(q.later?'Следующее '+rareStamp(q.due)+', на этом листе введения нет.':'Срок следующего '+rareStamp(q.due)+'. Впишите время.');
 if(q.at)return 'По листу прошлое введение '+rareStamp(q.at)+'. Препарат вводят '+rareEvery(q.h)+'.';
 return q.seen?'Был в листе '+dayDm(q.seen)+' без времени. Сверьте, когда вводили. Препарат вводят '+rareEvery(q.h)+'.':'';
}
function kzLocal(){return new Date(Date.now()+5*3600000).toISOString().slice(0,16)}
function activeShift(){return kzLocal().slice(0,10)}
function addDate(iso,n){return new Date(Date.parse(iso+'T00:00Z')+86400000*n).toISOString().slice(0,10)}
const today=()=>workDay;
let workDay=activeShift(), calendarDay='', carryFrom='', samples=[], periodCounts={};
const calendarMarkup=`<button type="button" data-step="-1" aria-label="Предыдущий день">‹</button><input type="date" aria-label="Дата назначений"><button type="button" data-step="1" aria-label="Следующий день">›</button><button type="button" data-step="0">Сегодня</button>`;
function calRecord(b){
 const x=bedGet(b);
 if(!calendarDay)return x;
 return daysGet(b)?.days?.[calendarDay] || (x?.day===calendarDay?x:null);
}
function syncCalendar(){
 for(const bar of document.querySelectorAll('.round-date')){
  const i=bar.querySelector('input');i.max=activeShift();i.value=calendarDay||today();
  bar.querySelector('[data-step="1"]').disabled=i.value>=i.max;
 }
}
function chooseDate(d){
 if(d===(calendarDay||today())&&!$('view-shift').hidden){syncCalendar();return}
 if(d===today()&&!bedView&&!calendarDay&&$('view-shift').hidden){syncCalendar();return}
 if(!d||d>activeShift()){syncCalendar();return}
 if(bedCur&&!bedSave()){syncCalendar();return}
 const summary=!$('view-shift').hidden;
 if(today()!==activeShift()){checkDay();if(today()!==activeShift()){syncCalendar();return}}
 calendarDay=d===today()?'':d;
 syncCalendar();wardBeds();
 if(!summary && bedCur && (!calendarDay||calRecord(bedCur))){
  dayLoad(calendarDay);show('calc');
 }else show('shift');
}
function calendarOpen(b){
 if(!calendarDay)return false;
 const d=calendarDay;
 if(!calRecord(b)||!bedCur&&hasPatientData()&&!confirm('Открыть архив вместо несохранённой карты?'))return true;
 if(bedCur&&!bedSave())return true;
 $('bed').value=b;bedOpen(b);
 if(bedCur===b){calendarDay=d;dayLoad(d);show('calc')}
 return true;
}
function startRounds(){
 for(const el of document.querySelectorAll('.round-date')){
  el.innerHTML=calendarMarkup;
  el.querySelector('input').onchange=e=>chooseDate(e.target.value);
  el.onclick=e=>{const s=e.target.dataset.step;if(s!==undefined)chooseDate(+s?addDate(calendarDay||today(),+s):activeShift())};
 }
 syncCalendar();
 $('night-sheet').onclick=()=>chooseDate(addDate(today(),-1));
 $('from-archive').onclick=copyArchivedOrders;
 $('roll-next').onclick=()=>{chooseDate(activeShift());$('roll-next').hidden=true};
 $('admit').oninput=()=>{
  const d=bedView||today(),time=$('admit').value;
  $('date').value=d;autoDol();
  $('fh').classList.toggle('on',!!time);
 };
 $('full-day').onclick=()=>{
  const t=$('admit').value;
  if(t&&t<'09:00'&&bedCur&&!nightView){
   if(!confirm('Лист с '+t+' до 09:00 сохранится отдельно, его можно открыть кнопкой «Ночной лист». Перейти на полные сутки с 09:00?'))return;
   clearTimeout(bedT);if(!bedSave())return;
  }
  $('admit').value='';$('admit').dispatchEvent(new Event('input',{bubbles:true}));
 };
 $('night-own').onclick=()=>{
  if(nightView){const d=nightView;nightView='';dayLoad(d===today()?'':d);return}
  nightOpen(bedView||today());
 };
 document.addEventListener('change',e=>{
  if(e.target.hasAttribute('data-period-count')){
   periodCounts[e.target.dataset.periodCount]=e.target.value;render();bedQ()
  }
 });
 $('ords').addEventListener('focusout',e=>{
  if($('admit').value&&e.target.matches('[data-clock],[data-period-count]'))setTimeout(()=>{if(!$('ords').contains(document.activeElement))render()},0);
 });
 if(!serverRounds)carryLocal(today());
 syncCalendar();wardBeds();
 setInterval(checkDay,1000);window.addEventListener('focus',checkDay);
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)checkDay()});
 initKos();
}
// Ночной лист (00:00–08:59) той же даты: открывается для просмотра и печати, правки не сохраняются.
function nightOpen(day){
 const b=bedCur,x=daysGet(b)?.nights?.[day];
 if(!x||!bedSave())return;
 clearTimeout(bedT);bedBusy=true;
 try{clearAll();bedView=day;calendarDay=day===today()?'':day;bedApply(x,true);nightView=day}finally{bedBusy=false}
 render();syncInoW();inoRender();
 bedInfo('Койка '+b+': ночной лист '+dayDm(day)+' с '+x.admitTime+' до 09:00. Только просмотр и печать, правки не сохраняются.');
 histRender();dayOpts();bedRemember();window.scrollTo(0,0);
}
function periodData(o){
 const d=windowMinutes(o.admitTime),short=d<1440;
 const cells=[...document.querySelectorAll('[data-fh]')];
 for(const [i,e] of cells.entries()){
  e.disabled=short&&i*180<1440-d&&!e.value.trim();
  e.closest('label').classList.toggle('outside',short&&i*180<1440-d);
 }
 const errors=[];
 if(o.admitTime&&bedCur&&!bedBusy&&o.date!==(bedView||today()))errors.push('Дата поступления не совпадает со сменой. Выберите дату в календаре.');
 if(cells.some(e=>e.value.trim()&&e.value.split('+').some(v=>!Number.isFinite(numStrict(v)))))errors.push('Проверьте числа в ячейках кормления.');
 const slots=window.fhSlots?.();
 if(slots?.some(v=>v>0)&&!ordFeedCells(slots,n(o.enteral)))errors.push('Сумма кормлений не совпадает с итогом. Уточните объёмы.');
 if(!short)return errors;
 if(slots?.some((v,i)=>i*180<1440-d&&v>0))errors.push('Есть кормление до поступления. Исправьте объём в сетке.');
 if(slots?.some(v=>v>0))o.feedStart=String((9+3*slots.findIndex(v=>v>0))%24);
 // Дозы по схеме остаются суточными. Для баланса нужны фактические введения.
 let subtotal=0;
 let rowIndex=o.infusions.length-ordLast.list.filter(x=>x.state==='ok'&&x.kind==='infusion').length;
 for(const x of ordLast.list){
  const times=ordSchedule(x);
  if(times.some(t=>windowMinutes(t)>d)||new Set(times).size!==times.length)errors.push(x.name+' — проверьте повтор или время вне периода до 09:00.');
  if(x.state!=='ok')continue;
  if(x.kind==='infusion'||x.kind==='cont'){
   const hrs=times[0]?windowMinutes(times[0])/60:d/60;
   if(x.kind==='infusion'){
    const row=o.infusions[rowIndex++];
    if(!row){errors.push(x.name+' — уточните инфузию.');continue}
    row.hours=hrs;
    if(row.start!==undefined)row.start=d/60-hrs;
   }else subtotal+=x.dayMl*hrs/24;
   x.periodMl=x.dayMl*hrs/24;continue;
  }
  if(!(x.dayMl>0))continue;
  const count=numStrict(periodCounts[x.key])??times.length;
  x.periodCount=count;
  if(!Number.isInteger(count)||count<1||count>x.times||times.length>count||!(x.perDoseMl>0)){
   errors.push(x.name+' — укажите число введений до 09:00 или задайте часы.');continue
  }
  x.periodMl=count*x.perDoseMl;subtotal+=x.periodMl;
 }
 ordLast.bolusMl=subtotal;
 const manual=numStrict($('drugs').value)??0;
 o.drugs=Number.isFinite(manual)?manual+subtotal:$('drugs').value;
 return errors;
}
function roundStatus(o,r){
 const night=bedCur&&!bedView&&kzLocal().slice(11)<'09:00'&&daysGet(bedCur)?.days?.[addDate(today(),-1)];
 $('night-sheet').hidden=!(night?.admitTime>'09:00');
 $('from-archive').hidden=!bedView||bedView>=today();
 const min=windowMinutes(o.admitTime),short=min<1440;
 $('span-info').textContent=short?Math.floor(min/60)+' ч '+min%60+' мин · '+f(min/14.4,2)+'% суток'+(r.perDay?' · '+f(r.perDay,2)+' мл':''):'24 ч';
 $('span-end').hidden=$('span-note').hidden=!short;$('full-day').hidden=!short||!!nightView;
 const nd=bedCur&&(nightView||!o.admitTime)&&daysGet(bedCur)?.nights?.[nightView||bedView||today()];
 $('night-own').hidden=!nd;
 if(nd)$('night-own').textContent=nightView?'Закрыть ночной лист':'Ночной лист с '+nd.admitTime+' до 09:00';
 $('enteral').parentNode.firstChild.nodeValue=short?'Энтерально до 09:00, мл':'Энтерально, мл/сут';
 $('fatHours').parentNode.firstChild.nodeValue=short?'Жиры, ч (пусто = до 09:00)':'Часов инфузии жиров (пусто = 24)';
 $('ward-plan').previousElementSibling.textContent=short?'Потребность до 09:00':'Потребность за сутки';
 $('s_tot').previousElementSibling.textContent=short?'1. Объём до 09:00 (ФПЖ × масса × доля суток)':'1. Общий объём (ФПЖ × масса)';
 const header=$('steps').querySelector('tr').cells[2];if(header)header.textContent=short?'Вручную, мл за период':'Вручную, мл/сут';
 $('carry-box').hidden=!carryFrom;
 if(carryFrom){
  const old=daysGet(bedCur)?.days?.[carryFrom]||(bedGet(bedCur)?.day===carryFrom?bedGet(bedCur):null);
  $('carry-label').textContent='Перенесено из смены '+dayDm(carryFrom)+' · черновик';
  $('carry-prev').textContent=(old?.admitTime?'Короткий период. Заполните питание и ручные объёмы на полные сутки. ':'')+
   (old?.f?.weight?'Масса '+old.f.weight+' г · ФПЖ '+(old.f.total||'—')+' мл/кг/сут · энтерально '+(old.f.enteral||'0')+' мл\n':'')+
   (old?.records||[]).map(x=>[x.name,x.dose,x.route,x.schedule?.join(', ')].filter(Boolean).join(' · ')).join('\n');
 }
 showKos(r);
}
function roundBlocks(){
 const a=[];
 if(workDay!==activeShift())a.push('Дата изменилась. Откройте сегодняшний лист.');
 return a;
}
function periodGrid(sheet,r){
 if(!(r.periodMin<1440))return;
 for(const t of sheet.querySelectorAll('td')){
  if(!t.childElementCount&&t.dataset.c!=='A17')t.textContent=t.textContent.replaceAll('мл/кг/сутки','мл/кг').replaceAll('мл/кг/сут','мл/кг').replaceAll('мл/сутки','мл').replaceAll('мл/сут','мл').replace('Время введ. (час)','Время (ч:мин)');
 }
}

const kosLabels={ph:'pH',co:'pCO₂',po:'pO₂',hc:'HCO₃⁻',be:'BE',lac:'Лактат',na:'Na⁺',k:'K⁺',cl:'Cl⁻',ca:'iCa²⁺',mg:'Mg²⁺',p:'Фосфор',glu:'Глюкоза',urine:'Диурез, мл/кг/ч',balance:'Баланс, мл',cr:'Креатинин, мкмоль/л'};
function initKos(){
 $('kos-fields').innerHTML=Object.entries(kosLabels).map(([k,l])=>'<label>'+l+'<input autocomplete="off" inputmode="'+(['be','balance'].includes(k)?'text':'decimal')+'" id="gas-'+k+'"></label>').join('');
 $('kos').addEventListener('toggle',()=>{if($('kos').open&&!$('gas-time').value){
  const t=kzLocal();if((bedView||today())===activeShift())$('gas-time').value=t;
 }});
 $('gas-save').onclick=()=>{
  const fail=s=>$('gas-msg').textContent=s;
  if(!bedCur||!$('name').value.trim()&&!$('card').value.trim())return fail('Выберите койку и укажите пациента.');
  const dt=$('gas-time').value,kind=$('gas-kind').value,day=bedView||today();
  if(!dt||!kind||dt>kzLocal()||dt.slice(0,10)!==day||dt.slice(0,10)<$('bd').value)return fail('Проверьте тип и время пробы. Дата пробы должна совпадать с датой карты.');
  if(samples.some(x=>x.dt===dt&&x.kind===kind))return fail('Проба на это время уже есть. Сверьте запись.');
  const vals={};
  for(const k of Object.keys(kosLabels)){
   const s=$('gas-'+k).value.trim().replace('−','-');if(!s)continue;
   const a=Number(s.replace(',','.'));
   if(!/^[+-]?(?:\d+|\d*[.,]\d+)$/.test(s)||!Number.isFinite(a)||a<0&&!['be','balance'].includes(k)||k==='ph'&&(a<6||a>8.5)||k==='co'&&a===0)return fail('Проверьте поле «'+kosLabels[k]+'».');
   vals[k]=a;
  }
  if(!Object.keys(vals).length)return fail('Введите хотя бы один показатель.');
  samples.push({dt,kind,vals,hem:$('gas-hem').checked});
  if(!bedSave()){samples.pop();return fail('Не удалось сохранить пробу. Данные остались в полях.')}
  resetGas();showKos(last?.r);fail('Проба добавлена в карту.');
 };
 $('gas-log').onclick=e=>{
  const id=e.target.dataset.removeGas;
  if(id==null||!samples[id]||!confirm('Удалить пробу '+samples[id].dt+'?'))return;
  const old=samples.slice();samples.splice(+id,1);
  if(!bedSave()){samples=old;$('gas-msg').textContent='Проба не удалена.'}
  showKos(last?.r)
 };
}
function resetGas(){
 $('gas-msg').textContent='';$('gas-time').value='';$('gas-hem').checked=false;$('gas-kind').value='';
 for(const k in kosLabels)$('gas-'+k).value='';
}
function gasNotes(s){
 const v=s.vals,{ph,co,hc,be,na,cl,k}=v,notes=[];
 if([na,cl,hc].every(Number.isFinite))notes.push('Анионная разница без K⁺ '+f(na-cl-hc,2)+' ммоль/л');
 if(s.kind==='Артериальная'&&[ph,co,hc].every(Number.isFinite)){
  const met=ph<7.35&&(hc<18||be< -4)||ph>7.45&&(hc>25||be>4);
  const resp=ph<7.35&&co>=50||ph>7.45&&co<35;
  if(met||resp)notes.push('Возможен '+[met?'метаболический':'',resp?'респираторный':''].filter(Boolean).join(' и ')+' компонент '+(ph<7.35?'ацидоза':'алкалоза'));
 }else notes.push('Для оценки КОС нужны артериальная проба, pH, pCO₂ и HCO₃⁻');
 if(s.hem)notes.push('Возможен гемолиз. Проверьте достоверность K⁺');
 if(k>6)notes.push('Высокий K⁺. Срочная оценка врачом, контроль ЭКГ и подтверждение результата по протоколу отделения');
 for(const a of labHints(v))if(a.lvl!=='ok')notes.push(a.text);
 return notes.join(' · ');
}
function showKos(r){
 if(!$('gas-log')||!$('gas-ph'))return;
 const d=bedView||today(),history=daysGet(bedCur)?.days||{};
 const prev=Object.entries(history).filter(([key,x])=>key<d&&x.f?.card===$('card').value&&x.f?.name===$('name').value&&x.f?.bd===$('bd').value).flatMap(([,x])=>x.samples||[]);
 const all=[...samples,...prev].sort((a,b)=>b.dt.localeCompare(a.dt));
 deskKos();
 $('gas-num').textContent=samples.length?' · проб за смену '+samples.length:'';
 $('gas-log').innerHTML=all.map((s,i)=>{
  const before=all.slice(i+1).find(a=>a.kind===s.kind),index=samples.indexOf(s);
  const vals=Object.entries(kosLabels).filter(([k])=>Number.isFinite(s.vals[k])).map(([k,l])=>{
   const delta=s.vals[k]-before?.vals[k];
   return '<span>'+l+' <b>'+esc(String(s.vals[k]).replace('.',','))+'</b>'+(Number.isFinite(delta)?' <small>('+(delta>0?'+':'')+f(delta,3)+')</small>':'')+'</span>';
  });
  return '<details '+(i===0?'open':'')+'><summary>'+esc(s.dt.replace('T',' ')+' · '+s.kind)+'</summary><div class="gas-read">'+vals.join('')+'</div><div>'+esc(gasNotes(s))+'</div>'+(index>=0?'<button type="button" data-remove-gas="'+index+'">Удалить пробу</button>':'')+'</details>';
 }).join('')||'Нет проб по этой карте.';
 const ions=r?.ions;
 $('gas-pn').textContent=ions?'В/в по плану за период, ммоль/кг · '+Object.entries({na:'Na',k:'K',cl:'Cl',caMmol:'Ca',mg:'Mg'}).map(([k,l])=>l+' '+f(ions[k],3)).join(' · ')+(r.incomplete?.reasons?.length?' · состав неполный':''):'Состав ПП появится после расчёта.';
}

// Переносятся строки из модулей лекарств. Расчёт ПП, вес, анализы и доступ текущей смены остаются.
function copyArchivedOrders(){
 if(!bedCur||!bedView||bedView>=today()||activeShift()!==today()||!bedSave())return;
 const old=daysGet(bedCur)?.days[bedView],current=bedGet(bedCur);
 if(!old||!current||current.day>today()||!old.f.bd||!old.f.card||old.f.card!==current.f.card||
  !old.f.name||old.f.name!==current.f.name||old.f.bd!==current.f.bd){
  alert('Для переноса нужны совпадающие номер карты, имя и дата рождения.');return
 }
 if(!old.records?.length){alert('За выбранный день нет препаратов.');return}
 if(!confirm('Заменить список препаратов и инотропов в черновике текущей смены на список от '+dayDm(old.day)+'? Питание, анализы и отдельные растворы сохранятся.'))return;
 const day=bedView;
 dayLoad('');
 const merged=bedCollect();
 for(const k of ['naz','men','manual','advanced','ino','clocks','counts'])merged[k]=old[k];
 merged.carryFrom=day;merged.periodCounts={};merged.clocks=dropRareClocks(old.clocks,old.records);
 bedBusy=true;
 try{clearAll();bedApply(merged,true);render();syncInoW();inoRender()}finally{bedBusy=false}
 loadedBed=null;bedSave();dayOpts();show('calc');
}

// На узком экране стрелки обходят только карты с записями за выбранную дату.
function mobileCaption(b,name){
 $('card-caption').textContent=(bedView?'Архив '+dayDm(bedView)+' · ':'')+
  (b?'Койка '+b.padStart(2,'0')+(name?' · '+name:''):'Выберите койку');
}
function mobileCards(cards){
 const jump=$('card-jump');
 const options=cards.map(([b,x])=>['Койка '+b.padStart(2,'0')+' · '+(x.f.name||'Без имени')+
  (x.f.card?' · № '+x.f.card:'')+(x.day!==(calendarDay||today())?' · '+dayDm(x.day):''),b]);
 if(!cards.some(([b])=>b===bedCur))options.unshift([bedCur?'Койка '+bedCur:'Выберите койку',bedCur||'']);
 const key=JSON.stringify(options);
 if(jump.optionKey!==key){
  jump.replaceChildren(...options.map(([label,id])=>new Option(label,id)));
  jump.optionKey=key;
 }
 jump.value=bedCur||'';
 const off=!cards.some(([b])=>b!==bedCur);
 jump.disabled=$('card-prev').disabled=$('card-next').disabled=off;
 mobileCaption(bedCur,$('name').value);
}
function initMobileCards(){
 function open(b){
  const pane=document.body.dataset.pane;
  const button=[...document.querySelectorAll('[data-cot]')].find(e=>e.dataset.cot===b);
  if(button&&b!==bedCur&&!button.disabled){
   const pending=[...document.querySelectorAll('#kos-fields input')].some(e=>e.value.trim());
   if(!pending||confirm('Проба КОС ещё не добавлена. Перейти к другой карте без сохранения этой пробы?')){
    // Общий с боковой панелью путь сохраняет форму и учитывает архив.
    button.click();
    if(bedCur===b&&(pane==='rx'||NAV[pane]?.[2]==='drugs'))show(pane);
   }
  }
  wardBeds();
 }
 function step(delta){
  const ids=[...document.querySelectorAll('[data-cot].filled')].map(e=>e.dataset.cot);
  if(!ids.length)return;
  const target=delta>0?ids.find(b=>+b>+bedCur)||ids[0]:ids.reverse().find(b=>+b<+bedCur)||ids[0];
  open(target);
 }
 $('card-prev').onclick=()=>step(-1);
 $('card-next').onclick=()=>step(1);
 $('card-jump').onchange=e=>open(e.target.value);
}
