// Desktop presentation reads the same form values, calculated totals and order rows as the editor.
const neoUI=(()=>{
const paths={
 heart:'M20 6C17 2 13 4 12 7C10 3 6 3 4 6Q0 11 12 21Q24 11 20 6 M4 12h4l2-3 3 6 2-3h5',
 drop:'M12 2Q5 11 5 14a7 7 0 0 0 14 0Q19 11 12 2ZM9 15q0 2 2 2',
 chart:'M3 3v18h18M6 15l4-5 4 3 6-8',
 grid:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
 cal:'M4 5h16v16H4zM8 3v4m8-4v4M4 10h16M8 14h2m4 0h2m-8 3h2',
 clock:'M21 12a9 9 0 1 1-18 0a9 9 0 1 1 18 0M12 7v5l3 2',
 med:'M4 13l9-9a5 5 0 0 1 7 7l-9 9a5 5 0 0 1-7-7ZM8 9l7 7',
 file:'M5 3h10l4 4v14H5zM14 3v5h5M9 12h6m-6 4h6',
 arr:'M4 12h16m-6-6 6 6-6 6',
 close:'M6 6l12 12M6 18 18 6',warn:'M12 3 2 21h20ZM12 10v4m0 3v.1',
 tick:'M4 12l5 5L20 6',star:'M12 3l2.7 5.8 6.3.8-4.6 4.4 1.2 6.3L12 17.2 6.4 20.3l1.2-6.3L3 9.6l6.3-.8Z',
 bed:'M3 6v14m18 0v-6a3 3 0 0 0-3-3H9v6m-6 0h18M6 11a1 1 0 1 0 0 .1',
 flask:'M9 3h6m-5 0v7l-6 9q0 2 2 2h12q2 0 2-2l-6-9V3M8 14h8',
 pump:'M6 3h12v15H6zM9 6h6v5H9zM9 14h.1M13 14h2M12 18v4',
 person:'M12 12a4.5 4.5 0 1 0 0-9 4.5 4.5 0 1 0 0 9M4 21q0-6 8-6t8 6',
 list:'M4 4h16v16H4zM9 4v16M4 9h16M4 14h16'
}
const icon=(n,w=18)=>'<svg width="'+w+'" height="'+w+'" viewBox="0 0 24 24" stroke="currentColor" fill="none" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+paths[n]+'"/></svg>'
const brand='<div class="brand"><div class="logo">'+icon('heart',29)+'</div><div>NeoPN <span>Pro</span></div></div>'
return {icon,brand};
})();
// Presenter only. The calculator, the editable rows and the printed sheet remain authoritative.
const deskWide=matchMedia('(min-width:980px)');
function deskInit(){
 neoLook.start();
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
 const {icon,brand}=neoUI;
 document.querySelector('#side>.brand').insertAdjacentHTML('afterbegin','<div class="np np-logo">'+brand+'</div>');
 $('tab-calc').innerHTML=icon('person')+'Карта ребёнка';
 $('tab-shift').innerHTML=icon('grid')+'Сводка смены';
 $('tab-shift').insertAdjacentHTML('afterend','<button class="np-only" id="np-when" type="button">'+icon('clock')+'Расписание</button>');
 $('np-when').onclick=()=>{
  if(!$('view-shift').hidden){
   const target=$('desk-list').querySelector('.d-open');
   if(!target)return;
   target.click();
  }else if($('inputs').hidden)show('calc');
  if(!$('inputs').hidden)deskMode(true);
 };
 const tabs=$('ward-tabs');
 const jump=tabs.querySelector('[data-jump]');
 jump.insertAdjacentHTML('afterend','<button class="np-only" type="button" data-np="orders">'+icon('med')+'Препараты</button>');
 for(const [b,key] of [[jump,'drop'],[$('ward-now'),'grid'],[$('desk-gas'),'flask'],[$('ward-trend'),'chart'],[$('desk-time'),'clock'],[$('ward-diary'),'file']]){
  b.insertAdjacentHTML('afterbegin',icon(key,17));
 }
 $('ward-now').onclick=()=>{
  if(bedView||calendarDay||activeShift()!==today())chooseDate(activeShift());
  show('calc');
 };
 $('desk-time').onclick=()=>{wardClose();deskMode($('desk-hours').hidden)};
 $('desk-gas').onclick=()=>{$('kos').open=true;$('kos').scrollIntoView({block:'center'})};
 // Keep the timeline open while using its own horizontal bed selector.
 for(const button of $('ward-beds').querySelectorAll('[data-cot]')){
  const select=button.onclick;
  button.onclick=event=>{
   const keep=document.body.classList.contains('np-schedule');
   select.call(button,event);
   if(keep&&!$('inputs').hidden)deskMode(true);
  };
 }
 document.addEventListener('click',e=>{
  const button=e.target.closest('button[data-np],button[data-desk]');
  if(!button)return;
  const key=button.dataset.np||button.dataset.desk;
  if(key==='trend'&&document.body.classList.contains('np-schedule'))deskMode(false);
  if(key==='schedule'){wardClose();deskMode(true);return}
  if(key==='orders'&&button.dataset.desk){deskMode(false);window.scrollTo(0,0);return}
  if(key==='summary'){show('shift');return}
  if(key==='openSchedule'){$('np-when').click();return}
  if(key==='card'){show('calc');return}
  if(key==='openCalc'){document.querySelector('#side [data-cot="'+button.dataset.bednum+'"]')?.click();return}
  if(key==='list'){$('shift').scrollIntoView({block:'start'});return}
  if(key==='edit'){editOrder(button.dataset.key);return}
  if(key==='clock'){
   const target=[...$('ords').querySelectorAll('[data-hours]')].find(node=>node.dataset.hours===button.dataset.key);
   if(target){
    const field=[...target.querySelectorAll('input')].find(i=>button.dataset.at&&i.value===button.dataset.at)||target.querySelector('input');
    target.scrollIntoView({block:'center'});field?.focus({preventScroll:true});
   }
   return;
  }
  if(key==='trend'){$('ward-trend').click();if(!$('ward-panel').hidden)$('ward-panel').scrollIntoView({block:'center'});return}
  if(key==='add'){document.querySelector('#order-head [data-jump="add-meds"]').click();return}
  if(key==='gas'){$('desk-gas').click();return}
  if(key==='feed'){$('enteral').scrollIntoView({block:'center'});$('enteral').focus({preventScroll:true});return}
  const dest={orders:'order-head',food:'steps',patient:'patient-fields',alerts:'msgs',carry:'carry-box',period:'span-card'}[key];
  if(dest)$(dest).scrollIntoView({block:'start'});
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
 const on=active&&deskWide.matches;
 document.body.classList.toggle('np-schedule',on);
 $('desk-time').setAttribute('aria-pressed',String(on));
 $('desk-hours').hidden=!on;
 $('np-when').setAttribute('aria-pressed',String(on));
 if(!on&&$('view-shift').hidden)$('np-when').disabled=false;
 if(on){deskUpdate();window.scrollTo(0,0)}
}
function npButton(key,text,cls='np-link',attrs=''){
 return '<button type="button" class="'+cls+'" data-np="'+key+'" '+attrs+'>'+text+'</button>';
}
function npHead(symbol,label,action=''){
 return '<div class="np-head"><h3><i class="np-ico np-ico-'+symbol+'">'+neoUI.icon(symbol,19)+'</i>'+label+'</h3>'+action+'</div>';
}
function npNumber(value,unit){
 return value==null||value===''?'—':esc(value)+' <span class="np-unit">'+unit+'</span>';
}
function npIdentity(b,name,card,ga,tag,days=[]){
 const room=b==='22'?'Септическая палата':b?'Зал '+Math.ceil(+b/7):'';
 return '<div class="np-identity"><div class="np-bed"><small>Койка</small>'+esc(b?b.padStart(2,'0'):'—')+'</div><div><div class="np-line"><h2>'+esc(name||(b?'Новая карта':'Выберите койку'))+'</h2>'+tag+'</div><small>'+esc([room,card&&'№ '+card,ga&&'ГВ '+ga+' нед',...days].filter(Boolean).join('　·　'))+'</small></div></div>';
}
function npTag(s,warm=false){return '<span class="np-tag'+(warm?' np-warm':'')+'">'+esc(s)+'</span>'}
let npGraphs=0;
function npGraph(b,card,day,weight,birth){
 const h=histGet(b),points=[];
 if(card&&h?.card===card&&Number.isFinite(Date.parse(day+'T00:00Z'))){
  for(let i=6;i>=0;i--){
   const s=addDate(day,-i),v=n(i?h.days?.[s]?.w:weight);
   if(v>0)points.push({s,i:6-i,v});
  }
 }
 const first=points.find(t=>t.i===5),now=points.find(t=>t.i===6);
 const delta=first&&now?now.v-first.v:null;
 const mark=first&&now?neoLook.milestone(first.v,now.v,n(birth)):'';
 const change=delta===null?'—':(delta>0?'+':'')+f(delta)+' г';
 const none='<small class="np-empty">Для графика нужны измерения за два дня</small>';
 if(points.length<2)return {change,mark,chart:none};
 const values=points.map(t=>t.v),lo=Math.min(...values),range=Math.max(...values)-lo;
 const coords=points.map(t=>[10+400*(t.i-points[0].i)/(points.at(-1).i-points[0].i),range?62-48*(t.v-lo)/range:38]);
 const line=neoLook.curve(coords),id='np-area-'+(++npGraphs%50),end=coords.length-1;
 return {change,mark,chart:'<div class="np-plot"><svg role="img" aria-label="Масса в граммах" viewBox="0 0 420 78" preserveAspectRatio="none">'+
  '<defs><linearGradient id="'+id+'" x2="0" y2="1"><stop stop-color="currentColor" stop-opacity=".26"/><stop offset="1" stop-color="currentColor" stop-opacity=".02"/></linearGradient></defs>'+
  '<path class="np-rule" d="M10 14H410M10 38H410M10 62H410" stroke="var(--line)" stroke-dasharray="4 4"/>'+
  '<path d="'+line+'L410 78L10 78Z" fill="url(#'+id+')"/><path class="np-curve" d="'+line+'" stroke="currentColor" fill="none"/>'+
  coords.map(([x,y],i)=>'<path class="np-dot'+(i===end?' np-dot-now':'')+'" d="M'+x+' '+y.toFixed(2)+'h.01"/>'+(i===end?'':'<path class="np-dot np-dot-in" d="M'+x+' '+y.toFixed(2)+'h.01"/>')+
   '<path class="np-dot np-dot-hit" d="M'+x+' '+y.toFixed(2)+'h.01"><title>'+esc(dayDm(points[i].s))+' · '+f(points[i].v)+' г</title></path>').join('')+
  '</svg><div class="np-between">'+points.map(p=>'<small>'+esc(dayDm(p.s))+'</small>').join('')+'</div></div>'};
}
function npMeds(list,live){
 const rows=list.map(x=>{
  const times=live?ordSchedule(x):Array.isArray(x.schedule)&&x.schedule.length?x.schedule:x.clock?[x.clock]:[];
  const warning=[live?timeWarning(x):'',x.state&&!['ok','info'].includes(x.state)?x.reason||'Проверить':''].filter(Boolean).join(' ');
  const name=esc(x.name),dose=esc(x.dose||'—'),key='data-key="'+esc(x.key)+'"';
  const hours=times.map(t=>'<span class="np-time">'+esc(t)+'</span>').join('')||(live?'+ Время':'—');
  return '<tr><td><b>'+name+'</b>'+(warning?'<small class="np-warning">'+esc(warning)+'</small>':'')+(live?intervalField(x)+courseField(x):x.course?'<small class="np-since">'+esc(x.course)+'</small>':'')+'</td><td>'+
   (live?npButton('edit',dose,'np-dose',key+' aria-label="Изменить дозу '+name+'"'):dose)+'</td><td>'+esc((live?ORD_ROUTE_RU[x.route]:x.route)||'—')+'</td><td>'+
   (live?npButton('clock',hours,'np-times',key+' aria-label="Время '+name+'"'):hours)+'</td></tr>';
 }).join('');
 return rows?'<table class="np-meds"><thead><tr><th>Препарат</th><th>Доза</th><th>Путь</th><th>Время</th></tr></thead><tbody>'+rows+'</tbody></table>':'<small class="np-empty">Нет назначений</small>';
}
function npBar(share){
 return '<div class="np-bar"><i style="width:'+Math.min(100,Math.max(0,share))+'%"></i><i></i></div>';
}
function npFood(r,flows){
 const ok=!$('ward-fluid').hidden;
 const pct=ok&&r.perDay>0?100*r.entMl/r.perDay:null;
 const iv=ok?$('ward-iv').textContent:'—';
 const span=$('admit').value;
 const header=npHead('drop','Питание',npButton('food','Состав →'));
 return '<section class="np-panel">'+header+'<div class="np-pad">'+(ok?
  '<div class="np-between np-total"><small>'+(span?'С '+esc(span)+' до 09:00':'Объём за сутки')+'</small><strong>'+esc($('ward-plan').textContent)+'</strong></div>'+
  '<div class="np-between"><b>Энтерально '+(pct===null?'':f(pct)+'%')+'</b><b>В/в по расчёту</b></div>'+
  (pct===null||r.noIv?'':npBar(pct))+
  '<div class="np-between np-legend"><span>'+esc($('ward-enteral').textContent)+'</span><span>'+esc(iv)+'</span></div>':
  '<small>Для расчёта проверьте данные ребёнка и питание.</small>')+
  flows.map(({name,rate,amount},i)=>'<div class="np-flow"><span>'+neoUI.icon(i?'pump':'drop')+'</span><div><b>'+esc(name)+'</b><small>'+f(amount,2)+' мл</small></div><strong>'+esc(rate)+' мл/ч</strong></div>').join('')+
  '</div></section>';
}
function deskKos(){
 const box=$('desk-sample');
 if(!box)return;
 const s=samples.slice().sort((a,b)=>b.dt.localeCompare(a.dt))[0];
 box.innerHTML=s?'<small>'+esc(s.dt.slice(0,10).split('-').reverse().join('.')+' '+s.dt.slice(11,16))+' · '+esc(s.kind)+'</small>'+
  (s.hem?'<b class="np-warning">Возможен гемолиз</b>':'')+
  '<div class="np-line">'+['ph','na','k'].filter(k=>Number.isFinite(s.vals[k])).map(k=>'<span>'+kosLabels[k]+' <b>'+esc(String(s.vals[k]).replace('.',','))+'</b>'+(k==='ph'?'':' ммоль/л')+'</span>').join('')+'</div>':'<small>За смену нет проб</small>';
}
// Дыхательная поддержка ребёнка на день: последняя запись дневника за эту или прошлую смену либо отметка «ИВЛ» в карте.
function bedSupport(b,x,day){
 const from=x?.lines?.ivl,own=/^\d{4}-\d\d-\d\d$/.test(from||'')&&from<=day&&x.day>=addDate(day,-1)?from:'';
 const s=neoLook.support(x&&typeof diaryResp==='function'?diaryResp(b,{day,f:x.f}):null,own);
 s.text=s.from?'ИВЛ с '+dayDm(s.from):s.kind?NeoDiary.MODE_SHORT[s.mode]+' · запись '+dayDm(s.at.slice(0,10))+' '+NeoDiary.hm(s.at):'';
 return s;
}
// Полоска на номере койки: ИВЛ (и ВЧО) — во всю ширину, CPAP — короткая. Под койками — сколько таких детей.
function bedMark(btn,s){btn.dataset.resp={ivl:'ivl',hfo:'ivl',cpap:'cpap'}[s?.kind]||''}
function bedMarks(){
 $('ward-resp').innerHTML=[['ivl','ИВЛ'],['cpap','CPAP']].map(([k,t])=>{const c=document.querySelectorAll('[data-cot][data-resp='+k+']').length;return c?'<span class="rv-'+k+'">'+t+' '+c+'</span>':''}).join('');
}
const openRecord=()=>bedCur?{day:bedView||today(),f:{card:$('card').value},lines}:null;
// Ребёнок на рисунке — на той же поддержке, что открытый.
function cotSupport(){
 const cot=document.querySelector('#side .cot'),x=openRecord(),s=x?bedSupport(bedCur,x,x.day):{kind:'',text:''};
 const photo=!!x&&typeof diaryPhoto==='function'&&diaryPhoto(bedCur,x);
 cot.dataset.resp=s.kind;cot.dataset.photo=photo?'on':'';
 cot.style.setProperty('--baby',neoLook.size(x?n($('weight').value):0));
 cot.title=(s.text?s.text+' · ':'')+(photo?'Фототерапия · ':'')+(cot.getAttribute('aria-pressed')==='true'?'Скрыть врача':'Показать врача');
 const btn=x&&x.day===(calendarDay||today())&&document.querySelector('[data-cot="'+bedCur+'"]');
 if(btn&&btn.classList.contains('filled')){bedMark(btn,s);bedMarks()}
}
function deskUpdate(){
 if(deskWide.matches)cotSupport();
 if(!deskWide.matches||!last)return;
 const {o,r}=last,b=$('bed').value,span=$('admit').value;
 const list=ordLast.list,ok=!$('ward-fluid').hidden;
 const warn=!$('ward-alert').hidden;
 const flows=[...$('ords').querySelectorAll('tfoot tr')].map(row=>{
  const name=row.cells[0].textContent;
  return {name,amount:name==='Основной раствор'?r.mainMl:r.ml?.fat,rate:row.querySelector('td:last-child b').textContent.replace(/ мл.ч$/,'')};
 });
 const graph=npGraph(b,o.card?.trim(),bedView||today(),weightFrom?'':o.weight,o.bw),gain=gainNow();
 const ga=$('ga').value&&$('ga').value+'+'+(o.gad||0);
 const info=[[weightTitle(),o.weight,'г'],['День жизни',o.dol,'сут.'],['ФПЖ',o.total,'мл/кг/сут'],['Энтерально',ok?f(r.entMl,2):o.enteral,'мл'],['Внутривенно',ok?$('ward-iv').textContent:null,'']];
 const tag=(bedView?npTag('Архив',true):'')+(carryFrom?npTag('Черновик',true):'');
 $('np-id').innerHTML=npIdentity(b,o.name,o.card,ga,tag,lineText(lineNow()))+
  '<div class="np-facts">'+[o.weight&&o.weight+' г'+(weightFrom?' от '+dayDm(weightFrom):''),o.dol&&o.dol+' сут.',o.total&&'ФПЖ '+o.total+' мл/кг/сут'].filter(Boolean).map(esc).join('　·　')+'</div>';
 const metrics='<div class="np-metrics np-panel">'+info.map(([l,v,u])=>npButton('patient','<small>'+l+'</small><strong>'+npNumber(v,u)+'</strong>','np-metric')).join('')+'</div>';
 const notice=[carryFrom&&npButton('carry',neoUI.icon('warn')+'<b>Предыдущие назначения</b> За '+esc(dayDm(carryFrom))+' · Сверить →','np-note'),
 warn&&npButton('alerts',neoUI.icon('warn')+'Проверьте замечания перед печатью →','np-note'),
 span&&npButton('period','Период '+esc(span)+' – 09:00','np-note')].filter(Boolean).join('');
 const food=npFood(r,flows);
 const mass='<section class="np-panel np-mass">'+npHead('chart','Масса за 7 дней'+(gain?'<small class="np-gain">'+esc(gain)+'</small>':''),npButton('trend',graph.change==='—'?'Динамика →':graph.change+' за сутки →'))+(graph.mark?'<div class="np-mark"><span class="np-star">'+neoUI.icon('star',14)+esc(graph.mark)+'</span></div>':'')+graph.chart+'</section>';
 const meds='<section class="np-panel">'+npHead('med','Препараты','<div class="np-line">'+npButton('add','+ Добавить')+npButton('schedule','По часам →')+'</div>')+npMeds(list,true)+'</section>';
 const kos='<section class="np-panel">'+npHead('flask','КОС',npButton('gas','Все пробы →'))+'<div class="np-pad" id="desk-sample"></div></section>';
 const meaningful=o.weight||list.length||samples.length||o.name||o.card||carryFrom;
 const intro=meaningful?'':'<div class="np-blank"><b>'+(b?'Койка '+esc(b)+' · Новая карта':'Выберите койку слева для сохранения карты')+'</b>'+npButton('patient','Ввести данные →')+'</div>';
 $('np-card').innerHTML=intro+metrics+notice+'<div class="np-two"><div class="np-stack">'+meds+mass+'</div><div class="np-stack">'+food+kos+'</div></div>';
 deskKos();
 if(!$('desk-hours').hidden)deskSchedule(list,flows,notice,food,mass,info);
}
function deskSchedule(list,flows,notice,food,mass,info){
 const feed=[...document.querySelectorAll('[data-fh]')].filter(el=>el.value.trim()).map(el=>[el.closest('label').textContent.trim(),el.value]);
 const origin=$('admit').value||'09:00'; // смена идёт с 09:00, у поступившего — с часа поступления
 const byTime=(a,b)=>Number(a<origin)-Number(b<origin)||a.localeCompare(b);
 const first=x=>ordSchedule(x).sort(byTime)[0];
 list=list.slice().sort((a,b)=>first(a)&&first(b)?byTime(first(a),first(b)):Number(!first(a))-Number(!first(b)));
 const slots=list.map(x=>ordSchedule(x));
 const cols=[...new Set([...slots.flat(),...feed.map(x=>x[0])])].sort(byTime);
 if(!cols.length||slots.some(t=>!t.length))cols.push('');
 const rows=list.map((x,i)=>{
  const warn=[timeWarning(x),!['info','ok'].includes(x.state)?x.reason:''].filter(Boolean).join(' ');
  return '<tr><th scope="row">'+npButton('edit',esc(x.name),'np-rx','data-key="'+esc(x.key)+'" title="Изменить назначение"')+'<small>'+esc(ORD_ROUTE_RU[x.route]||'')+(x.kind==='cont'?' · начало инфузии':'')+'</small>'+
   (warn?'<small class="np-warning">'+esc(warn)+'</small>':'')+'</th>'+
   cols.map(t=>{
    const count=t?slots[i].filter(h=>h===t).length:Number(!slots[i].length);
    return '<td>'+(count?npButton('clock',esc(x.dose||'Доза не указана'),'np-slot','data-key="'+esc(x.key)+'" data-at="'+esc(t)+'" title="Изменить время"')+(count>1?'<small class="np-warning">Повтор времени</small>':''):'')+'</td>';
   }).join('')+'</tr>';
 }).join('');
 const span=cols.length;
 const inf=flows.map(x=>'<tr><th>'+esc(x.name)+'<small>в/в</small></th><td colspan="'+span+'"><div class="np-stripe">'+esc(x.rate)+' мл/ч · '+f(x.amount,2)+' мл</div></td></tr>').join('');
 const feeds='<tr class="np-feeds"><th>'+npButton('feed','Кормления')+'</th>'+(feed.length?cols.map(t=>{
  const row=feed.find(a=>a[0]===t);return '<td>'+(row?'<b>'+esc(row[1])+' мл</b>':'')+'</td>';
 }).join(''):'<td colspan="'+span+'">Часы не заполнены</td>')+'</tr>';
 $('desk-hours').innerHTML='<div class="np-split"><div class="np-stack"><section class="np-panel">'+
 npHead('clock','Время введения','<button type="button" class="np-link" data-desk="orders">К назначениям →</button>')+
 '<div class="d-scroll" tabindex="0"><table><thead><tr><th>Препарат</th>'+cols.map(t=>'<th scope="col">'+(esc(t)||'Без времени')+'</th>').join('')+'</tr></thead><tbody>'+rows+inf+feeds+'</tbody></table></div>'+
 (!rows&&!inf?'<small class="np-empty">Препаратов пока нет</small>':'')+'</section>'+notice+
 '<small>По введённым часам. Правки печатного бланка здесь не показаны.</small></div><div class="np-stack">'+food+mass+'</div></div>';
}
let deskRoom=0,deskDraft=false,deskSelected='';
// Схема зала: как койки стоят на самом деле. Меняется только здесь.
const WARD_PLAN=[[1,2,3,4,5,6,7],[8,9,10,11,12,13,14],[15,16,17,18,19,20,21],[22]];
const wardList=()=>localStorage.getItem('neopn.wardView')==='list';
function wardPlan(rows,visible,current,day,draft){
 const count=(list,k)=>list.filter(r=>k.includes(r.plan.kind)).length;
 for(const r of rows){const s=bedSupport(r.b,r.record,day);r.plan={kind:s.kind,text:s.text,photo:typeof diaryPhoto==='function'&&diaryPhoto(r.b,r.record)}}
 return neoLook.cotGlass+'<div class="pl-ward'+(deskRoom?' pl-one':'')+'">'+WARD_PLAN.map((beds,i)=>{
  if(deskRoom&&deskRoom!==i+1)return '';
  const own=rows.filter(r=>beds.includes(+r.b)),sum=[['ИВЛ',count(own,['ivl','hfo'])],['CPAP',count(own,['cpap'])]].filter(x=>x[1]).map(([t,c])=>'<span class="pl-'+(t==='ИВЛ'?'ivl':'cpap')+'">'+t+' '+c+'</span>').join('');
  return '<section class="pl-room'+(i===3?' pl-septic':'')+'"><header><b>'+(i===3?'Септическая палата':'Зал '+(i+1))+'</b>'+sum+'</header><div class="pl-floor">'+beds.map(k=>{
   const b=String(k),r=own.find(x=>x.b===b),no='<i class="pl-no">'+b.padStart(2,'0')+'</i>';
   if(!r)return '<button type="button" class="pl-cot pl-free" data-plan="'+b+'" '+(calendarDay?'disabled':'data-np="openCalc" data-bednum="'+b+'"')+' title="Свободна">'+neoLook.cot('',0)+no+'<span>&nbsp;</span></button>';
   const v=r.record.f,name=v.name||'№ '+(v.card||b);
   return '<button type="button" class="pl-cot'+(r===current?' pl-on':'')+(visible.includes(r)?'':' pl-dim')+(r.old?' pl-old':'')+'" data-plan="'+b+'" data-pick="'+b+'" data-resp="'+({ivl:'ivl',hfo:'ivl',cpap:'cpap'}[r.plan.kind]||'')+'" aria-pressed="'+(r===current)+'" title="'+esc([name,r.plan.text,r.plan.photo&&'Фототерапия',r.old&&'Данные от '+dayDm(r.record.day),draft(r)&&'Черновик'].filter(Boolean).join(' · '))+'">'+
    neoLook.cot(r.plan.kind,neoLook.size(n(v.weight)),r.plan.photo)+no+(draft(r)?'<i class="pl-draft"></i>':'')+'<span>'+esc(name)+'</span><small>'+(v.weight?esc(v.weight)+' г':'')+'</small></button>';
  }).join('')+'</div></section>';
 }).join('')+'</div>';
}
function deskRoster(rows,day){
 const host=$('desk-list');
 host.onclick=null;
 if(!deskWide.matches){host.replaceChildren();return}
 const draft=r=>!!r.record.carryFrom&&!r.old,list=wardList();
 const visible=rows.filter(r=>(!deskRoom||Math.ceil(+r.b/7)===deskRoom)&&(!deskDraft||draft(r)));
 const current=visible.find(r=>r.b===(deskSelected||bedCur))||visible[0];
 const btn=(i,t,on)=>'<button class="np-filter" type="button" data-room="'+i+'" aria-pressed="'+on+'">'+t+'</button>';
 const tag=r=>r.old?npTag('От '+dayDm(r.record.day),true):draft(r)?npTag('Черновик',true):'<span class="np-tag np-quiet">'+neoUI.icon('tick',13)+'Сохранено</span>';
 const stats=new Map();
 for(const r of visible){
  const x=r.record,v=x.f;
  const since=weightSince(x,r.b),graph=npGraph(r.b,String(v.card||'').trim(),x.day,since?'':v.weight,v.bw);
  const total=n(v.weight)*n(v.total)/1000*windowMinutes(x.admitTime)/1440;
  const pct=total>0&&String(v.enteral??'').trim()!==''&&n(v.enteral)>=0?100*n(v.enteral)/total:null;
  const age=v.bd?1+Math.round((Date.parse(x.day)-Date.parse(v.bd))/86400000):n(v.dol);
  stats.set(r,{since,graph,pct,total,age:age>0?age:'—'});
 }
 function details(r){
  const x=r.record,v=x.f,{since,graph,pct,total,age}=stats.get(r);
  const ga=v.ga&&v.ga+'+'+(v.gad||0);
  return '<section class="np-panel d-preview">'+npIdentity(r.b,v.name,v.card,ga,tag(r),lineText(lineDays(x)))+
   '<div class="np-trio">'+[[since?'Масса от '+dayDm(since)+', г':'Масса, г',v.weight],['За сутки',graph.change],['День жизни',age]].map(([l,z])=>'<div><small>'+l+'</small><b>'+esc(z||'—')+'</b></div>').join('')+'</div>'+
   graph.chart+'<div class="np-preview-food"><div class="np-between"><b>Питание</b><b>'+(total>0?f(total,2)+' мл':'—')+'</b></div>'+
   '<div class="np-between"><span>Энтерально '+(pct===null?'':f(pct)+'%')+'</span><span>'+esc(v.enteral||'—')+' мл'+(x.admitTime?' до 09:00':'')+'</span></div>'+
   (pct===null?'':npBar(pct))+'</div>'+
   npHead('med','Назначения',npButton('openSchedule','По часам →'))+
   npMeds((x.records||[]).map(q=>({...q,course:r.more?.course[q.key]})),false)+'<div class="np-open"><button type="button" class="d-open">Открыть карту →</button></div></section>';
 }
 const free=Array.from({length:22},(_,i)=>String(i+1)).filter(b=>!rows.some(r=>r.b===b));
 host.innerHTML='<div class="np-between np-title"><div class="np-line"><h1>Сводка смены</h1>'+npTag(rows.length+' из 22 коек')+'</div><div class="np-filters">'+btn(6,'Все дети · '+rows.length,!deskDraft)+btn(5,'Черновики · '+rows.filter(draft).length,deskDraft)+'</div></div>'+
 '<div class="np-ward"><section class="np-panel"><div class="np-between np-roombar"><div class="np-filters">'+['Все залы','Зал 1','Зал 2','Зал 3','Септическая'].map((t,i)=>btn(i,t,deskRoom===i)).join('')+'</div><div class="np-filters">'+btn(7,'Схема',!list)+btn(8,'Список',list)+'</div></div>'+
 (!list?wardPlan(rows,visible,current,day,draft):visible.length?'<table class="d-beds"><thead><tr><th>Койка</th><th>Ребёнок</th><th>Сутки</th><th>Масса, г</th><th>За сутки</th><th>Энтерально</th><th>Лист</th></tr></thead><tbody>'+
 visible.map(r=>{
  const v=r.record.f,{since,graph,pct,age}=stats.get(r);
  return '<tr data-pick="'+r.b+'" class="'+(r===current?'d-on':'')+'"><td><span class="d-bed">'+r.b.padStart(2,'0')+'</span></td><td><button class="np-name" type="button" aria-pressed="'+(r===current)+'">'+esc(v.name||'№ '+(v.card||r.b))+'</button></td><td>'+age+'</td><td><b>'+esc(v.weight||'—')+'</b>'+(since?'<small class="np-since">от '+esc(dayDm(since))+'</small>':'')+'</td><td>'+graph.change+'</td><td>'+
  (pct===null?'—':'<div class="np-track"><span><i style="width:'+Math.min(100,pct)+'%"></i></span>'+f(pct)+'%</div>')+'</td><td>'+tag(r)+'</td></tr>';
 }).join('')+'</tbody></table>':'<div class="np-empty">'+(rows.length?'Нет записей по фильтру':'За выбранный день записей нет')+'</div>')+
 (!list?'':'<div class="np-free"><small>Без записей</small>'+free.map(b=>calendarDay?'<small>'+b+'</small>':npButton('openCalc',b.padStart(2,'0'),'np-freebed','data-bednum="'+b+'"')).join('')+'</div>')+'</section>'+
 (current?details(current):'<section class="np-panel np-empty">Выберите зал или откройте карту ребёнка.</section>')+'</div>'+
 npButton('list','Полная сводка · все залы, перемещение и история ↓');
 if(!list&&!calendarDay)for(const el of host.querySelectorAll('.pl-cot')){el.draggable=true;dragBed(el,el.dataset.plan)}
 $('np-when').disabled=!current;
 host.onclick=e=>{
  const room=e.target.closest('[data-room]'),pick=e.target.closest('[data-pick]');
  if(e.target.closest('.d-open')){
   if(day!==(calendarDay||today())||JSON.stringify(current.record)!==JSON.stringify(calRecord(current.b))){shiftRender();return}
   $('shift').querySelector('[data-bed="'+current.b+'"][data-bed-action="open"]').click();return;
  }
  if(room){const i=+room.dataset.room;if(i===5||i===6)deskDraft=i===5;else if(i>6)try{localStorage.setItem('neopn.wardView',i===8?'list':'plan')}catch{}else deskRoom=i}
  else if(pick)deskSelected=pick.dataset.pick;
  else return;
  deskRoster(rows,day);
  host.querySelector(room?'[data-room="'+room.dataset.room+'"]':'.d-on button,.pl-on')?.focus({preventScroll:true});
 };
}
