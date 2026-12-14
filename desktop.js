// Presenter only. The calculator, the editable rows and the printed sheet remain authoritative.
const deskWide=matchMedia('(min-width:1120px)');
function deskInit(){
 const cot=document.querySelector('#side .cot'),scene=cot.querySelector('svg');
 const wide=scene.getAttribute('viewBox'),pref='neopn.ui.cotDoctor';
 function setDoctor(visible){
  cot.setAttribute('aria-pressed',String(visible));
  cot.title=visible?'Скрыть врача':'Показать врача';
  scene.setAttribute('viewBox',visible?wide:'0 1 180 165');
 }
 try{setDoctor(localStorage.getItem(pref)!=='off')}catch{}
 cot.onclick=()=>{
  const visible=cot.getAttribute('aria-pressed')!=='true';
  setDoctor(visible);
  try{localStorage.setItem(pref,visible?'on':'off')}catch{}
 };
 $('desk-time').onclick=()=>{wardClose();deskMode($('desk-hours').hidden)};
 $('desk-gas').onclick=()=>{$('kos').open=true;$('kos').scrollIntoView({block:'center'})};
 $('desk-grid').addEventListener('click',e=>{
  const a=e.target.closest('[data-desk]');
  if(!a)return;
  switch(a.dataset.desk){
   case 'orders':deskMode(false);break;
   case 'gas':$('desk-gas').click();break;
   case 'trend':$('ward-trend').click();break;
   case 'feed':$('enteral').focus();break;
  }
 });
 deskWide.addEventListener('change',()=>{
  deskMode(false);
  if(deskWide.matches){
   if(!$('view-shift').hidden)shiftRender();
   else if(last)deskUpdate();
  }else $('desk-list').replaceChildren();
 });
}
function deskMode(active){
 $('desk-time').setAttribute('aria-pressed',String(active));
 $('desk-hours').hidden=!active;
 if(active)deskSchedule();
}
function deskSchedule(){
 const list=ordLast.list,slots=list.map(ordSchedule);
 const times=[...new Set(slots.flat())].sort();
 const span=$('admit').value;
 const origin=span||'00:00';
 times.sort((a,b)=>Number(a<origin)-Number(b<origin)||a.localeCompare(b));
 const noTime=slots.some(t=>!t.length);
 const cols=[...times,...(noTime?['']:[])];
 const rows=list.map((x,i)=>{
  const warn=[timeWarning(x),!['info','ok'].includes(x.state)?x.reason:''].filter(Boolean).join(' ');
  return '<tr><th scope="row">'+esc(x.name)+'<small>'+esc(ORD_ROUTE_RU[x.route]||'')+(x.kind==='cont'?' · начало инфузии':'')+'</small>'+
   (warn?'<small class="d-warn">'+esc(warn)+'</small>':'')+'</th>'+
   cols.map(t=>{
    const count=t?slots[i].filter(h=>h===t).length:Number(!slots[i].length);
    return '<td>'+(count?'<b>'+esc(x.dose||'Доза не указана')+'</b>'+(count>1?'<small class="d-warn">Повтор времени</small>':''):'')+'</td>';
   }).join('')+'</tr>';
 }).join('');
 const feed=[...document.querySelectorAll('[data-fh]')].filter(el=>el.value.trim()).map(el=>
  '<div><small>'+esc(el.closest('label').textContent.trim())+'</small><b>'+esc(el.value)+' мл</b></div>').join('');
 const nutrition=$('ords').querySelector('tfoot')?.innerHTML;
 $('desk-hours').innerHTML='<div class="d-head"><strong>Расписание'+(span?' · '+esc(span)+' – 09:00':'')+'</strong><button class="d-action" type="button" data-desk="orders">К назначениям</button></div>'+
  (rows?'<div class="d-scroll" tabindex="0"><table><thead><tr><th>Препарат</th>'+cols.map(t=>'<th scope="col">'+(esc(t)||'Без времени')+'</th>').join('')+'</tr></thead><tbody>'+rows+'</tbody></table></div>':'<p>Препаратов пока нет</p>')+
  (nutrition?'<table class="d-nutr"><tbody>'+nutrition+'</tbody></table>':'')+
  '<div class="d-feeds"><button class="d-action" type="button" data-desk="feed">Кормления</button>'+(feed||'<small>Часы не заполнены</small>')+'</div>'+
  '<small>По расчёту и полям карты. Ручные правки печатного бланка здесь не показаны.</small>';
}
function deskKos(){
 const box=$('desk-sample');
 if(!box)return;
 const s=samples.slice().sort((a,b)=>b.dt.localeCompare(a.dt))[0];
 box.innerHTML=s?'<small>'+esc(s.dt.replace('T',' '))+' · '+esc(s.kind)+'</small>'+
  (s.hem?'<small class="d-warn">Возможен гемолиз</small>':'')+
  '<div>'+['ph','na','k'].filter(k=>Number.isFinite(s.vals[k])).map(k=>'<b>'+kosLabels[k]+' '+esc(String(s.vals[k]).replace('.',','))+(k==='ph'?'':' ммоль/л')+'</b>').join('')+'</div>':'<small>За смену нет проб</small>';
}
function deskGraph(b,card,day,weight){
 const h=histGet(b);
 if(!card||h?.card!==card||!Number.isFinite(Date.parse(day+'T00:00Z')))return '';
 const points=[];
 for(let i=6;i>=0;i--){
  const s=addDate(day,-i),v=n(i?h.days?.[s]?.w:weight);
  if(v>0)points.push({s,d:6-i,v});
 }
 return points.length>=2?'<div class="hist">'+histSvg(points,0,'г',0)+'</div>':'';
}
function deskUpdate(){
 if(!deskWide.matches)return;
 const box=$('desk-extra'),exists=!!($('weight').value||ordLast.list.length||samples.length);
 $('desk-grid').classList.toggle('d-empty',!exists);
 if(!exists)box.replaceChildren();
 else{
  const graph=deskGraph(bedCur,$('card').value.trim(),bedView||today(),$('weight').value);
  box.innerHTML=(graph?'<button class="d-action" type="button" data-desk="trend">Масса за 7 дней, г →</button>'+graph:'')+
   '<button class="d-action" type="button" data-desk="gas">КОС и электролиты →</button><div id="desk-sample"></div>';
  deskKos();
 }
 if(!$('desk-hours').hidden)deskSchedule();
}
let deskRoom=0,deskDraft=false,deskSelected='';
function deskRoster(rows,day){
 const host=$('desk-list');
 host.onclick=null;
 if(!deskWide.matches||!rows.length){host.replaceChildren();return}
 const draft=r=>!!r.record.carryFrom&&!r.old;
 const visible=rows.filter(r=>(!deskRoom||Math.ceil(+r.b/7)===deskRoom)&&(!deskDraft||draft(r)));
 const current=visible.find(r=>r.b===(deskSelected||bedCur))||visible[0];
 const btn=(i,t,on)=>'<button class="d-action" type="button" data-room="'+i+'" aria-pressed="'+on+'">'+t+'</button>';
 const tag=r=>r.old?'<span class="d-warn">От '+esc(dayDm(r.record.day))+'</span>':draft(r)?'<span class="d-warn">Черновик</span>':'Запись';
 function details(r){
  const x=r.record,v=x.f;
  const meds=(x.records||[]).map(q=>'<tr><td>'+esc(q.name)+'<small>'+esc(q.route)+'</small></td><td>'+esc(q.dose)+
   (!['info','ok'].includes(q.state)?'<small class="d-warn">'+esc(q.reason||'Проверить')+'</small>':'')+'</td><td>'+esc(x.v>=3&&q.schedule?.length?q.schedule.join(' · '):q.clock||'—')+'</td></tr>').join('');
  return '<section class="d-preview"><div class="d-head"><strong>Койка '+r.b.padStart(2,'0')+' · '+esc(v.name)+'</strong>'+tag(r)+'</div>'+
   '<small>№ '+esc(v.card||'—')+' · '+esc(x.day.split('-').reverse().join('.'))+'</small>'+
   '<div class="d-pair"><div><small>Масса</small><b>'+esc(v.weight||'—')+' г</b></div><div><small>Энтерально'+(x.admitTime?' до 09:00':'')+'</small><b>'+esc(v.enteral||'—')+' мл</b></div></div>'+
   deskGraph(r.b,v.card,x.day,v.weight)+
   '<button type="button" class="d-open">Открыть карту →</button><h4>Сохранённые препараты</h4>'+
   (meds?'<table><thead><tr><th>Препарат</th><th>Доза</th><th>Время</th></tr></thead><tbody>'+meds+'</tbody></table>':'<small>Нет сохранённых строк</small>')+'</section>';
 }
 host.innerHTML='<section><div class="d-filters">'+['Все залы','Зал 1','Зал 2','Зал 3','Отд. палата'].map((t,i)=>btn(i,t,deskRoom===i)).join('')+
  btn(5,'Черновики · '+rows.filter(draft).length,deskDraft)+'</div>'+
  (visible.length?'<table class="d-beds"><thead><tr><th>Койка</th><th>Ребёнок</th><th>Масса, г</th><th>Энт., мл</th><th>Лист</th></tr></thead><tbody>'+
   visible.map(r=>'<tr data-pick="'+r.b+'" class="'+(r===current?'d-on':'')+'"><td>'+r.b.padStart(2,'0')+'</td><td><button class="d-action" type="button" aria-pressed="'+(r===current)+'">'+esc(r.record.f.name||'№ '+(r.record.f.card||r.b))+'</button></td><td>'+esc(r.record.f.weight||'—')+'</td><td>'+esc(r.record.f.enteral||'—')+(r.record.admitTime?' до 09:00':'')+'</td><td>'+tag(r)+'</td></tr>').join('')+'</tbody></table>':'<p>Нет записей по фильтру</p>')+
  '</section>'+(current?details(current):'')+'<small>Полная сводка для печати · все залы, без фильтров ↓</small>';
 host.onclick=e=>{
  const room=e.target.closest('[data-room]'),pick=e.target.closest('[data-pick]');
  if(e.target.closest('.d-open')){
   if(day!==(calendarDay||today())||JSON.stringify(current.record)!==JSON.stringify(calRecord(current.b))){shiftRender();return}
   $('shift').querySelector('[data-bed="'+current.b+'"][data-bed-action="open"]').click();return;
  }
  if(room){const i=+room.dataset.room;if(i===5)deskDraft=!deskDraft;else deskRoom=i}
  else if(pick)deskSelected=pick.dataset.pick;
  else return;
  deskRoster(rows,day);
  host.querySelector(room?'[data-room="'+room.dataset.room+'"]':'.d-on button')?.focus({preventScroll:true});
 };
}
