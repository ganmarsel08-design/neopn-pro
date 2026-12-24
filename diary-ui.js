// ── Дневники в карте ребёнка (20.12.2026). Данные ребёнка берутся из карты NeoPN (койка, ФИО, № карты, рождение, ГВ, масса,
// назначения, расчёт ПП) — повторно не вводятся. Записи хранятся на этом устройстве по койке (neopn.diary.<койка>) и
// переезжают с ребёнком при перемещении между койками. Другой № карты на койке — прежние записи уходят в архив.
// Всё, что пишет программа, — черновик до подтверждения врачом.
const diaryKey=b=>'neopn.diary.'+b,DIARY_ARCH='neopn.diary.archive',DIARY_DOC='neopn.diary.doctor';
// var, а не const: при загрузке страницы NeoPN может вызвать show('diary') раньше, чем выполнится этот блок.
const dyMemo=new Map();
var DY={b:'',store:null,shift:'',sel:null,t:0,more:false,msg:''},dyReady=false;
function dyGet(b){try{return JSON.parse(localStorage.getItem(diaryKey(b))||'null')}catch(e){return null}}
function dyPut(b,s){if(!b)return;try{const empty=!s||(!s.entries.length&&!s.docs.length&&!(s.epi||[]).length&&!Object.values(s.pt||{}).some(v=>v&&String(v).length));if(empty)localStorage.removeItem(diaryKey(b));else localStorage.setItem(diaryKey(b),JSON.stringify(s))}catch(e){DY.msg='Браузер не даёт сохранить дневник на этом устройстве.'}}
function dyArchive(s,reason){if(!s||!(s.entries.length||s.docs.length||(s.epi||[]).length))return;try{const a=JSON.parse(localStorage.getItem(DIARY_ARCH)||'[]');a.unshift({...s,archivedAt:NeoDiary.nowIso(),reason:reason||''});localStorage.setItem(DIARY_ARCH,JSON.stringify(a.slice(0,200)))}catch(e){}}
// Вызывается из moveBed после переноса трёх наборов койки: дневники меняются местами вместе с детьми.
function diarySwap(from,to){try{const a=localStorage.getItem(diaryKey(from)),b=localStorage.getItem(diaryKey(to));
 b===null?localStorage.removeItem(diaryKey(from)):localStorage.setItem(diaryKey(from),b);a===null?localStorage.removeItem(diaryKey(to)):localStorage.setItem(diaryKey(to),a)}catch(e){DY.msg='Дневники не перенесены: '+e.message}}
// Вызывается из bedDel: удаление или новый пациент не стирают дневники, а переносят их в архив.
function diaryArchiveBed(b,reason){const s=dyGet(b);if(s)dyArchive(s,reason);try{localStorage.removeItem(diaryKey(b))}catch(e){}if(DY&&DY.b===b){DY.store=null;DY.sel=null}}
const dyV=id=>{const e=$(id);return e?String(e.value||'').trim():''};
function dySave(){if(deskWide.matches)cotSupport();clearTimeout(DY.t);const b=DY.b,st=DY.store;DY.t=setTimeout(()=>{DY.t=0;if(DY.b===b&&DY.store===st)dyPut(b,st)},250)}
// Записать отложенную правку сразу — до смены или перемещения койки, чтобы запись не попала к другому ребёнку.
function diaryFlush(){if(!dyReady||!DY.t)return;clearTimeout(DY.t);DY.t=0;if(DY.b&&DY.store)dyPut(DY.b,DY.store)}
function dyLoad(){
 diaryFlush();const b=typeof bedCur!=='undefined'?bedCur:'';clearTimeout(DY.t);DY.t=0;DY.b=b;if(!b){DY.store=null;return}
 let r=NeoDiary.adopt(dyGet(b),dyV('card'),dyV('name'));
 // № карты сравнить нельзя, а фамилия другая: спросить врача, тот же ли это ребёнок.
 if(r.ask)r=NeoDiary.adopt(r.store,dyV('card'),dyV('name'),confirm('На койке '+b+' дневники заведены на «'+r.store.name+'», а в карте сейчас «'+dyV('name')+'».\n\nЭто другой ребёнок? «ОК» — прежние записи уйдут в архив. «Отмена» — это тот же ребёнок, фамилия исправлена.')?'other':'same');
 if(r.archived){dyArchive(r.archived,'На койке другой ребёнок (№ карты '+(dyV('card')||'—')+')');DY.msg='Записи прежнего ребёнка этой койки перенесены в архив.';DY.sel=null}
 DY.store=r.store;dyPut(b,DY.store)}
// Контекст ребёнка из карты NeoPN на выбранную смену.
function dyCtx(shift){
 const s=DY.store||{pt:{}},pt=s.pt||{},b=DY.b,day=shift||DY.shift;
 const cur=day===today()||!daysGet(b)?.days?.[day];
 let sheet=null;
 let records=[];
 try{if(cur&&typeof bedCollect==='function'&&b===bedCur&&!bedView)sheet=bedCollect();else sheet=daysGet(b)?.days?.[day]||(bedGet(b)?.day===day?bedGet(b):null);records=sheet?.records||[]}catch(e){}
 const ld=sheet?lineDays(sheet):{};
 const prevRec=(daysGet(b)?.days?.[addDate(day,-1)]?.records)||[];
 const ord=r=>(r||[]).filter(q=>q&&q.name&&q.state!=='dup').map(q=>({name:q.name,dose:q.dose||'',route:q.route||'',times:q.times||q.periodCount||'',schedule:q.schedule||'',day:sheet&&r===records?courseOf(q,b,day,sheet.f,sheet.starts)?.n||0:0}));
 const h=histGet(b),hd=h?.days||{},wPrev=hd[addDate(day,-1)]?.w;
 const weights=Object.keys(hd).sort().map(k=>({day:k,w:hd[k].w})).filter(x=>x.w);
 // Расчёт ПП в NeoPN — текущий: в запись прошлой смены не подставляется.
 let pn={},feeds=[];const now=!bedView&&day===NeoDiary.currentSlot(NeoDiary.nowIso()).shift;
 try{const r=last&&last.r;if(now&&r&&!r.error&&!r.errors){const own=window.fhSlots?.();feeds=(r.feedSlots||[]).map((q,i)=>{if(!((own?own[i]:q.ml)>0))return {h:q.time,vol:'',inc:''};const t=own?String(sheet?.feedInputs?.[i]||'').replace(/\s/g,'').replace(/\./g,',').split('+'):[f(q.ml,2)];return {h:q.time,vol:t[0],inc:t.slice(1).join('+')}});pn={total:dyV('total'),aa:r.aaKg!=null?Math.round(r.aaKg*10)/10:'',fat:lipidsOn&&r.fatKg>0?Math.round(r.fatKg*10)/10:'',gir:r.gir!=null?Math.round(r.gir*10)/10:'',iv:r.ivMl!=null&&!r.noIv?Math.round(r.ivMl):'',ent:r.entMl,noIv:!!r.noIv}}}catch(e){}
 let doctor='';try{doctor=localStorage.getItem(DIARY_DOC)||''}catch(e){}
 return {now,feeds,name:dyV('name')||s.name,card:dyV('card')||s.card,bed:b,bd:dyV('bd'),bt:pt.bt||'',ga:dyV('ga'),gad:dyV('gad'),bw:dyV('bw'),weight:dyV('weight'),weightFrom:typeof weightFrom!=='undefined'?weightFrom:'',weightPrev:wPrev||'',weights,sex:pt.sex||'',adm:pt.adm||'',
  cvcDays:ld.cvc||0,ivlDays:ld.ivl||0,dx:pt.dx||[],dxText:pt.dxText||'',doctor,orders:ord(records),ordersPrev:ord(prevRec),pn,milk:dyV('milk'),enteral:dyV('enteral'),feedEvery:sheet?sheet.feedEvery||RULES.scheme.feedEveryH:''}}
// Для сводки смены: последняя отмеченная в дневнике дыхательная поддержка за этот лист, с временем записи.
function dyRead(b){ // только чтение: 22 дневника не разбираются заново, пока не изменились
 const raw=localStorage.getItem(diaryKey(b)),m=dyMemo.get(b);if(m&&m.raw===raw)return m.s;
 const s=dyGet(b);dyMemo.set(b,{raw,s});return s;
}
function diaryResp(b,x){
 if(!dyReady)return null; // при запуске дневники ещё не загружены: метки обновятся сразу после загрузки
 const e=dyLast(b,x,f=>f.resp?.mode);
 return e?{mode:e.f.resp.mode,at:e.at}:null;
}
// Последняя запись этой или прошлой смены того же ребёнка, где заполнено нужное.
function dyLast(b,x,has){
 const s=DY.b===b&&DY.store||dyRead(b),norm=v=>String(v||'').trim();if(!s||norm(s.card)!==norm(x.f?.card))return null;
 return (s.entries||[]).filter(e=>e.f&&has(e.f)&&(e.shift===x.day||e.shift===addDate(x.day,-1))).sort((p,q)=>p.at<q.at?1:-1)[0]||null;
}
// Фототерапия — только по отметке врача в последней записи.
function diaryPhoto(b,x){return dyReady&&!!dyLast(b,x,f=>f.photo!=null||f.env||f.resp?.mode)?.f.photo}
function diarySupport(b,x){const e=diaryResp(b,x);return e?NeoDiary.MODE_SHORT[e.mode]+' ('+dayDm(e.at.slice(0,10))+' '+NeoDiary.hm(e.at)+')':''}
// Для эпикриза: законченные курсы, дни ПП и прибавка за неделю из сохранённых листов этого ребёнка.
function dyPast(ctx,day){
 const b=DY.b,a=daysGet(b),who={card:dyV('card'),name:dyV('name'),bd:dyV('bd')};let now=null;
 try{if(day===today()&&b===bedCur&&!bedView)now=bedCollect()}catch(e){}
 const arch={days:{...(a?.days||{}),...(now?{[day]:now}:{})}},h=histGet(b),w=arch.days[day];
 return {past:pastCourses(arch,day,who),feed:{...feedingHistory(arch,day,who),day},gain:h&&w&&h.card===who.card?weekGain(h.days,day,weightSince(w,b)?0:n(w.f?.weight),NeoDiary.dayOfLife(ctx.bd,day)||0):null};
}
const dyGetP=(o,p)=>p.split('.').reduce((x,k)=>x==null?x:x[k],o);
function dySetP(o,p,v){const ks=p.split('.');let x=o;for(const k of ks.slice(0,-1)){if(x[k]==null||typeof x[k]!=='object')x[k]={};x=x[k]}x[ks[ks.length-1]]=v}
function dySel(){const s=DY.store;if(!s||!DY.sel)return null;if(DY.sel.type==='entry')return s.entries.find(e=>e.id===DY.sel.id)||null;if(DY.sel.type==='doc')return s.docs.find(d=>d.id===DY.sel.id)||null;if(DY.sel.type==='epi')return (s.epi||[]).find(d=>d.id===DY.sel.id)||null;return null}
function dyCompose(x){
 const ctx=dyCtx(x.shift||NeoDiary.shiftOf(x.at));
 if(DY.sel?.type==='doc')return NeoDiary.composeProtocol(x,ctx);
 if(DY.sel?.type==='epi')return NeoDiary.composeEpicrisis(x.kind,DY.store,{...ctx,...dyPast(ctx,NeoDiary.shiftOf(x.at))},x.at);
 if(x.kind==='primary')return NeoDiary.composePrimary(x,ctx);
 return NeoDiary.composeDiary(x,ctx,NeoDiary.prevEntry(DY.store,x.at,x.id))}
// Подтверждённый текст не пересобирается: меняется только после «Исправить» (запись снова становится черновиком).
function dyRefreshText(){const x=dySel();if(!x)return;if(!x.manual&&x.status!=='confirmed')x.text=dyCompose(x);const t=$('dy-text');if(t&&document.activeElement!==t)t.value=x.text;dyStatus();dySave()}
function dyStatus(){const x=dySel(),e=$('dy-state');if(!x||!e)return;const miss=(x.text.match(/___/g)||[]).length;
 dyCheck(x);
 e.innerHTML=(x.status==='confirmed'?'<span class="dy-ok">Подтверждено '+esc(NeoDiary.dateRu(x.confirmedAt))+' '+esc(NeoDiary.hm(x.confirmedAt))+'</span>':'<span class="dy-draft">Черновик</span>')+(miss?' <span class="dy-miss">не заполнено: '+miss+'</span>':'')+(x.manual?' <span class="dy-man">текст правлен вручную</span>':'');
 const c=$('dy-confirm');if(c){c.textContent=x.status==='confirmed'?'Исправить':'Подтвердить';c.classList.toggle('dy-sec-btn',x.status==='confirmed')}}

// Противоречия — одной плашкой над текстом. Подтвердить и скопировать можно всегда: решает врач.
function dyCheck(x){const e=$('dy-check');if(!e)return;const a=DY.sel?.type==='entry'&&x.kind!=='primary'&&x.status!=='confirmed'?NeoDiary.checks(x,dyCtx(x.shift),NeoDiary.prevEntry(DY.store,x.at,x.id)):[];
 e.innerHTML=a.length?'<div><b>Проверьте:</b> '+a.map(q=>esc(q.t)).join('; ')+'.</div>'+(a.some(q=>q.fix)&&!x.manual?'<button type="button" class="dy-btn" data-act="takeCard">Взять из карты</button>':''):''}
// Показатель вне нормы: поле цветом, под ним — норма. Пока врач печатает, поле не мигает.
function dyMarks(){const x=dySel(),form=document.querySelector('#view-diary .dy-form');if(!form||!x?.f||DY.sel.type!=='entry')return;const off=NeoDiary.norms(x.f,dyCtx(x.shift),x.at);
 for(const i of form.querySelectorAll('.dy-in input[data-dp^="f."]')){const n=off[i.dataset.dp.slice(2)],l=i.parentNode;l.classList.toggle('dy-off',!!n);if(n){l.dataset.n=n;i.title=n==='опечатка?'?'Проверьте цифру':'Вне нормы: '+n}else{delete l.dataset.n;i.removeAttribute('title')}}}

/* ---------- элементы формы ---------- */
function dyChips(path,opts,single,obj,labels){const v=dyGetP(obj,path);return '<div class="dy-chips">'+opts.map((o,i)=>{const on=single?v===o:Array.isArray(v)&&v.includes(o);return '<button type="button" class="dy-chip'+(on?' on':'')+'" data-ck="'+esc(path)+'" data-cv="'+esc(o)+'"'+(single?' data-one="1"':'')+'>'+esc(labels?labels[i]:o)+'</button>'}).join('')+'</div>'}
// Выбранная фраза не из списка (клиника по диагнозу) показывается отдельной кнопкой: её тоже можно снять.
function dyPick(path,opts,o,label){const all=opts.concat((dyGetP(o,path)||[]).filter(v=>!opts.includes(v)));return dyChips(path,all,false,o,label?all.map(label):null)}
function dyIn(path,label,obj,w,ph){const v=dyGetP(obj,path);return '<label class="dy-in"'+(w?' style="--w:'+w+'"':'')+'><span>'+esc(label)+'</span><input data-dp="'+esc(path)+'" value="'+esc(v??'')+'"'+(ph?' placeholder="'+esc(ph)+'"':'')+' autocomplete="off"></label>'}
function dyTa(path,label,obj,ph){const v=dyGetP(obj,path);return '<label class="dy-ta"><span>'+esc(label)+'</span><textarea data-dp="'+esc(path)+'" rows="2"'+(ph?' placeholder="'+esc(ph)+'"':'')+'>'+esc(v??'')+'</textarea></label>'}
function dyTog(path,label,obj){return '<label class="dy-tog"><input type="checkbox" data-dp="'+esc(path)+'"'+(dyGetP(obj,path)?' checked':'')+'>'+esc(label)+'</label>'}
function dySec(title,body,cls){return '<section class="dy-sec'+(cls?' '+cls:'')+'"><h4>'+title+'</h4>'+body+'</section>'}
function dyResp(path,obj){
 return dyChips(path+'.mode',NeoDiary.MODES,true,obj,NeoDiary.MODES.map(k=>NeoDiary.MODE_SHORT[k]))+dyParams(path,obj)}
function dyParams(path,obj){const m=(dyGetP(obj,path)||{}).mode,ps=(NeoDiary.K.SUPPORT[m]||{}).params||[];
 const L={fio2:'FiO₂ %',pip:'PIP',peep:'PEEP',map:'MAP',flow:'Flow л/мин',ti:'Ti с',rate:'ЧД',ie:'I:E',vt:'Vt мл/кг',amp:'Амплитуда',hz:'Гц'};
 return ps.length?'<div class="dy-row">'+ps.map(p=>dyIn(path+'.'+p,L[p]||p,obj,'5.2em')).join('')+'</div>':''}

// «Что изменилось»: врач пишет коротко, программа меняет в перенесённом осмотре только названное (просьба врача 24.12.2026).
const dySaid=(q,now)=>{const a=[...(q.said||[]),...(q.gone||[]).map(v=>'убрано «'+v+'»')],r=q.rest||[];return !a.length&&!r.length?'В осмотре уже так.':(a.length?(now?'':'Изменено: ')+esc(a.join(' · ')):'')+(r.length?(a.length?'. ':'')+(now&&!a.length?'в':'В')+'писано вашими словами: «'+esc(r.join('», «'))+'»':'')};
const dyFold=x=>!!x.f.carried&&x.kind!=='primary'&&!DY.wide;
function dyQuick(x,o,fold){
 const f=x.f,q=f.quick||[],all=q.length?{said:[...new Set(q.flatMap(z=>z.said))],gone:[...new Set(q.flatMap(z=>z.gone||[]))],rest:[...new Set(q.flatMap(z=>z.rest))]}:null,m=f.resp?.mode,ps=(NeoDiary.K.SUPPORT[m]||{}).params||[];
 const pick=m==='ivl'?['simv','acv','vg','hfo']:m==='ext'?['none','o2','hfnc','cpap','bipap','nippv']:null;
 return dySec('Что изменилось','<div class="dy-q"><textarea id="dy-q" rows="1" autocomplete="off" enterkeyhint="done" aria-label="Что изменилось" placeholder="кожа бледная, на ИВЛ, FiO₂ 40"></textarea>'+(DySR?'<button type="button" class="dy-mic" data-act="mic" aria-label="Сказать голосом" title="Сказать голосом"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3"/></svg></button>':'')+'</div><p class="dy-said" id="dy-said">'+(all?dySaid(all)+(x.manual?' <b>Текст правлен вручную: нажмите «Собрать заново».</b>':'')+' <button type="button" class="dy-link" data-act="unquick">Отменить</button>':'')+'</p>'+
  (pick?'<div class="dy-row"><small class="dy-sub">'+(m==='ivl'?'Режим ИВЛ':'На что перевели')+'</small>'+dyChips('f.resp.mode',pick,true,o,pick.map(k=>NeoDiary.MODE_SHORT[k].replace('ИВЛ ','')))+'</div>':'')+
  (fold&&q.length&&m!=='ivl'&&ps.some(k=>/^(fio2|pip|peep|map)$/.test(k)&&!f.resp[k])?dyParams('f.resp',o):'')+
  (fold?dyChips('f.dyn',NeoDiary.DYN,true,o,['Без динамики','Лучше','Хуже','Стабильно']):''),'dy-quick')}
/* Голос. Если браузер умеет распознавать русскую речь на самом устройстве — только так: звук никуда не уходит.
   Если не умеет — один раз спрашиваем врача: голос пойдёт в интернет-службу браузера. Сказанное вносится как набранное, «Отменить» возвращает строку. */
const DySR=window.SpeechRecognition||window.webkitSpeechRecognition||null,DY_NET='neopn.voiceNet';
const DY_MIC_ERR={'not-allowed':'Нет доступа к микрофону. Разрешите его в настройках страницы (значок слева от адреса).','service-not-allowed':'Этот браузер не даёт распознавать речь. Откройте страницу в обычном окне Chrome или Safari.','audio-capture':'Микрофон не найден.','network':'Распознавание речи недоступно: нет связи со службой браузера.','language-not-supported':'Этот браузер не распознаёт русскую речь.'};
let dyMic=null,dyMicWait=false;
const dyMicSay=t=>{const o=$('dy-said');if(o)o.textContent=t},dyMicOn=v=>{const b=document.querySelector('#view-diary .dy-mic');if(b){b.classList.toggle('on',v);b.setAttribute('aria-pressed',String(v))}};
function dyMicStop(drop){const m=dyMic;if(!m)return;clearTimeout(m.t);clearTimeout(m.max);if(drop){dyMic=null;dyMicOn(false);try{m.r.abort()}catch(e){}}else{try{m.r.stop()}catch(e){}m.t=setTimeout(()=>{if(dyMic===m)m.r.onend()},1500)}}
async function dyMicGo(){
 if(dyMic)return dyMicStop();const x=dySel();if(!DySR||dyMicWait||!x||!$('dy-q'))return;
 const opt={langs:['ru-RU'],processLocally:true};let st='unavailable';dyMicWait=true;
 try{
  try{if(typeof DySR.available==='function')st=await DySR.available(opt)}catch(e){}
  if(/^downloada|^downloadi/.test(st)&&typeof DySR.install==='function'){
   if(st==='downloadable'&&!confirm('Браузер может распознавать речь прямо на этом устройстве — голос никуда не отправляется. Для этого один раз загрузится русский язык. Загрузить?'))return;
   dyMicSay('Загружается русский язык для распознавания речи…');let ok=false;try{ok=await DySR.install(opt)}catch(e){}
   if(ok)return dyMicSay('Готово. Нажмите микрофон и говорите.');st='unavailable'}
  const local=st==='available';let net='';try{net=localStorage.getItem(DY_NET)}catch(e){}
  if(!local&&!net){if(!confirm('На этом устройстве речь распознаёт интернет-служба браузера: голос уходит с устройства.\n\nНе называйте фамилию и номер карты. Продолжить?'))return dyMicSay('');try{localStorage.setItem(DY_NET,'1')}catch(e){}}
  const t=$('dy-q');if(dySel()!==x||!t)return;
  const r=new DySR(),m=dyMic={r,x,base:t.value.trim(),text:'',err:''};r.lang='ru-RU';r.continuous=true;r.interimResults=true;if(local)r.processLocally=true;
  const idle=ms=>{clearTimeout(m.t);m.t=setTimeout(()=>dyMicStop(),ms)},line=()=>[m.base,NeoDiary.spoken(m.text)].filter(Boolean).join(', '),here=()=>dyMic===m&&dySel()===x&&$('dy-q')&&!$('view-diary').hidden;
  r.onresult=e=>{if(!here())return dyMicStop(true);const a=[];
   // Телефоны повторяют уже сказанное с начала фразы: продолжение заменяет прежний кусок, а не добавляется к нему.
   for(const q of e.results){const s=String(q[0]?.transcript||'').trim();if(!s)continue;const p=a[a.length-1];if(p&&s.toLowerCase().startsWith(p.toLowerCase()))a[a.length-1]=s;else a.push(s)}
   m.text=a.join(', ');const t=$('dy-q');t.value=line();dyGrow(t);dyPreview(x,t);idle(2500)};
  r.onerror=e=>{m.err=e.error==='no-speech'||e.error==='aborted'?'':DY_MIC_ERR[e.error]||'Не удалось распознать речь.'};
  r.onend=()=>{if(dyMic!==m)return;const ok=here();clearTimeout(m.t);clearTimeout(m.max);dyMic=null;dyMicOn(false);if(!ok)return;const t=$('dy-q');
   if(m.text){t.value=line();dyQuickPut(t,true)}else dyMicSay(m.err||'Ничего не услышал. Нажмите микрофон и скажите ещё раз.')};
  try{r.start()}catch(e){dyMic=null;return dyMicSay('Не удалось включить микрофон.')}
  dyMicOn(true);dyMicSay('Говорите…');idle(8000);m.max=setTimeout(()=>dyMicStop(),60000);
 }finally{dyMicWait=false}}
document.addEventListener('visibilitychange',()=>{if(document.hidden)dyMicStop(true)});
const dyPreview=(x,t)=>{const v=t.value.trim(),out=$('dy-said');if(x&&out)out.innerHTML=v?dySaid(NeoDiary.quick(JSON.parse(JSON.stringify(x.f)),v,dyCtx(x.shift)),true):''};
const dyGrow=t=>{t.style.height='';if(t.value)t.style.height=t.scrollHeight+3+'px'};
// Внести строку в запись; форма перерисовывается чуть позже, чтобы не сбить нажатие, из-за которого строка потеряла фокус.
function dyQuickPut(t,wait){const x=dySel(),v=t.value.trim();if(!x||!x.f||!v)return;t.value='';dyGrow(t);if(x.status==='confirmed')NeoDiary.reopen(x);NeoDiary.quick(x.f,v,dyCtx(x.shift));dyRefreshText();
 const draw=()=>{if(dySel()!==x)return;dyRedraw(x);dyStatus();dyMarks();if(!wait)$('dy-q')?.focus()};wait?setTimeout(draw,250):draw()}
// Форма заново, но поле, в котором врач уже пишет, остаётся на месте: ни курсор, ни клавиатура телефона не пропадают.
function dyRedraw(x){const form=document.querySelector('#view-diary .dy-form');if(!form)return;const t=document.createElement('div');t.innerHTML=dyEntryForm(x,dyCtx(x.shift));
 const a=document.activeElement,was=[...form.children],now=[...t.children],i=a?.dataset?.dp?was.findIndex(c=>c.contains(a)):-1;
 if(i<0||was.length!==now.length)return form.replaceChildren(...t.childNodes);
 was.forEach((c,j)=>{if(j!==i)c.replaceWith(now[j])});
 for(const el of was[i].querySelectorAll('[data-dp],[data-ck]')){const d=el.dataset,m=[...now[i].querySelectorAll(d.dp?'[data-dp]':'[data-ck]')].find(n=>n.dataset.dp===d.dp&&n.dataset.ck===d.ck&&n.dataset.cv===d.cv);if(!m)continue;if(d.ck)el.className=m.className;else if(el.type==='checkbox')el.checked=m.checked;else if(el.value!==m.value)el.value=m.value}
 const o=was[i].querySelector('#dy-said'),n=now[i].querySelector('#dy-said');if(o&&n)o.innerHTML=n.innerHTML}
function dyVitals(o){return dySec('Показатели','<div class="dy-row">'+dyIn('f.vit.t','Т °C',o,'4.4em')+dyIn('f.vit.rr','ЧД',o,'4.6em')+dyIn('f.vit.hr','ЧСС',o,'4.6em')+dyIn('f.vit.bp','АД',o,'7em','60/32')+dyIn('f.vit.spo2','Sat %',o,'5em')+'</div>')}
function dyEntryForm(x,ctx){
 const f=x.f,full=NeoDiary.composeDiary&&(x.kind==='joint'||x.kind==='primary'||f.full),prev=NeoDiary.prevEntry(DY.store,x.at,x.id);
 const o={f},fold=dyFold(x),joint=x.kind==='joint'?dySec('Совместный осмотр',dyTog('f.jointDone','Совместный осмотр проведён',o)+dyIn('f.jointWith','С кем',o,'14em','например: заведующей отделением')):'';let h='';
 if(fold)return (x.status!=='confirmed'?'<p class="dy-note">Осмотр перенесён из записи '+esc(NeoDiary.dateRu(f.carried))+' '+esc(NeoDiary.hm(f.carried))+(f.card?', питание — из карты':'')+'. Проверьте текст и напишите, что изменилось.</p>':'')+dyQuick(x,o,true)+(x.kind==='extra'?dySec('Повод записи',dyIn('f.title','',o,'100%','например: осмотр после ухудшения')):'')+joint+dyVitals(o)+'<button type="button" class="dy-btn" data-act="wide">Открыть весь осмотр</button>';
 h+='<div class="dy-tools">'+(ctx.dx.length?f.auto?'':'<button type="button" class="dy-btn" data-act="byDx">Осмотр по диагнозу</button>':NeoDiary.examBlank(f)?'<button type="button" class="dy-link" data-act="pt">Укажите диагноз — осмотр заполнится сам</button>':'')+(prev&&f.carried!==prev.at?'<button type="button" class="dy-btn" data-act="carry">Перенести осмотр из '+esc(NeoDiary.hm(prev.at))+(prev.shift!==x.shift?' '+esc(NeoDiary.dateRu(prev.at).slice(0,5)):'')+'</button>':'')+
  (x.kind!=='joint'&&x.kind!=='primary'?dyTog('f.full','Развёрнутый осмотр',o):'')+(prev?dyTog('f.useDynamics','Динамика к прошлой записи',o):'')+
  (x.kind==='extra'?dyIn('f.title','Повод записи',o,'14em','например: осмотр после ухудшения'):'')+(f.carried&&x.kind!=='primary'?'<button type="button" class="dy-btn" data-act="wide">Свернуть осмотр</button>':'')+'</div>';
 if(f.auto&&x.status!=='confirmed')h+='<p class="dy-note">Осмотр предложен по диагнозу. Проверьте и поменяйте, что не сходится.</p>';
 if(f.carried&&x.status!=='confirmed')h+='<p class="dy-note">Осмотр перенесён из записи '+esc(NeoDiary.dateRu(f.carried))+' '+esc(NeoDiary.hm(f.carried))+'. Проверьте каждую находку перед подтверждением.</p>';
 if(!NeoDiary.examBlank(f))h+=dyQuick(x,o);
 h+=joint;
 if(x.kind==='primary'){const po={p:x.p||(x.p={})};h+=dySec('Первичный осмотр',dyIn('p.apgar','Апгар',po,'5em','5/7')+dyIn('p.length','Рост, см',po,'5em')+dyTa('p.mother','Сведения о матери',po,'анамнез, течение беременности')+dyTa('p.birth','Роды и данные при рождении',po))}
 h+=dyVitals(o);
 h+=dySec('Состояние',dyChips('f.sev',NeoDiary.SEV,true,o)+dyChips('f.dyn',NeoDiary.DYN,true,o)+'<small class="dy-sub">За счёт</small>'+dyPick('f.reasons',NeoDiary.REASONS,o,r=>r.replace(' с ДН {dn} степени',' (ДН)').replace(' {dn} степени',''))+
  '<div class="dy-row"><small class="dy-sub">ДН</small>'+dyChips('f.dn',NeoDiary.DN,true,o)+dyTog('f.immature','на фоне незрелости',o)+'</div>'+dyIn('f.reasonText','Своими словами',o,'100%'));
 h+=dySec('Респираторная поддержка',dyResp('f.resp',o)+dyChips('f.respExtra',NeoDiary.RESP_EXTRA,false,o)+'<div class="dy-row"><small class="dy-sub">Условия</small>'+dyChips('f.env',['kuvez','ors','crib'],true,o,['Кувез','ОРС','Кроватка'])+(f.env==='kuvez'?dyIn('f.hum','Влажность %',o,'5em'):'')+dyTog('f.photo','фототерапия',o)+'</div>');
 const pn=ctx.pn||{},pnHint=[pn.total&&'ФПЖ '+pn.total+' мл/кг',pn.iv!==''&&pn.iv!=null&&'в/в '+pn.iv+' мл',pn.gir&&'СУГ '+pn.gir].filter(Boolean).join(' · ');
 h+=dySec('Питание','<div class="dy-row"><small class="dy-sub">ПП</small>'+dyChips('f.pnMode',['full','partial','none'],true,o,['Полное','Частичное','Нет'])+'<small class="dy-hint">'+(pnHint?'из расчёта NeoPN: '+esc(pnHint):'расчёт ПП в NeoPN не заполнен')+'</small></div>'+
  '<div class="dy-row"><small class="dy-sub">Энтерально</small>'+dyTog('f.feed.npo','не кормится',o)+dyIn('f.feed.milk','Смесь / молоко',o,'9em')+dyIn('f.feed.vol','По, мл',o,'4.4em')+dyIn('f.feed.inc','+ мл',o,'3.6em')+dyIn('f.feed.every','Каждые, ч',o,'4.4em')+dyIn('f.feed.day','мл/сут',o,'4.6em')+'</div>'+
  '<div class="dy-row"><small class="dy-sub">Через</small>'+dyChips('f.feed.route',NeoDiary.FEED_ROUTE,true,o)+'</div>'+dyChips('f.feed.tol',NeoDiary.FEED_TOL,false,o)+
  ((ctx.milk||ctx.enteral)&&!(f.feed&&(f.feed.milk||f.feed.day))?'<button type="button" class="dy-link" data-act="feedFromCard">Подставить из карты: '+esc([ctx.milk,ctx.enteral&&ctx.enteral+' мл/сут',ctx.enteral&&ctx.feedEvery&&'каждые '+ctx.feedEvery+' ч'].filter(Boolean).join(', '))+'</button>':''));
 const ex=NeoDiary.EXAM.filter(g=>full||DY.more||!g.full).map(g=>'<div class="dy-grp"><small class="dy-sub">'+esc(g.title)+'</small>'+dyPick('f.exam.'+g.id,g.opts,o)+'</div>').join('');
 h+=dySec('Осмотр',ex+'<div class="dy-grp"><small class="dy-sub">Гемодинамика</small>'+dyChips('f.hemo',NeoDiary.HEMO,false,o)+'</div>'+(!full?'<button type="button" class="dy-link" data-act="more">'+(DY.more?'Скрыть ПЖК, слизистые, пупок':'Показать ПЖК, слизистые, пупок')+'</button>':''));
 h+=dySec('Неврологический статус',dyPick('f.neuro',NeoDiary.NEURO,o)+dyIn('f.neuroText','Дополнить',o,'100%'));
 h+=dySec('Диурез и стул','<div class="dy-row">'+dyIn('f.urine.ml','Диурез, мл',o,'5.4em')+dyIn('f.urine.got','Введено, мл',o,'5.6em')+dyIn('f.urine.h','за, ч',o,'3.6em')+dyChips('f.urine.q',NeoDiary.URINE,false,o)+'</div>'+dyChips('f.stool.q',NeoDiary.STOOL,false,o)+dyIn('f.stool.n','Стул, раз',o,'5em'));
 h+=dySec('Катетеры и линии','<div class="dy-row"><small class="dy-sub">Инфузия через</small>'+dyChips('f.lines.via',NeoDiary.LINES_Q,false,o)+dyTog('f.lines.ok','реакции нет',o)+'</div><div class="dy-row">'+dyIn('f.lines.ett','ЭТТ №',o,'4em')+dyIn('f.lines.ettDepth','глуб., см',o,'4.4em')+dyIn('f.lines.ogt','Ж/зонд №',o,'4.4em')+dyIn('f.lines.ogtDepth','глуб., см',o,'4.4em')+'</div>'+dyIn('f.lines.other','Другое',o,'100%','дренаж, мочевой катетер…'));
 h+=dySec('Лабораторные и инструментальные',dyTa('f.labs','Лабораторно',o,'только полученные результаты: КОС, ОАК, СРБ, глюкоза…')+dyTa('f.instr','Инструментально',o,'НСГ, ЭхоКГ, рентгенография, УЗИ…'));
 const orders=ctx.orders||[],diff=NeoDiary.ordersDiff(orders,ctx.ordersPrev);
 h+=dySec('Назначения','<div class="dy-orders">'+(orders.length?orders.map(q=>'<div>'+esc([q.name,q.dose,q.route,q.schedule||(q.times?q.times+' р/сут':'')].filter(Boolean).join(' · '))+'</div>').join(''):'<i>В листе назначений NeoPN на эту смену назначений нет.</i>')+'</div>'+
  '<div class="dy-row">'+dyTog('f.given','Назначения получает (выполнены)',o)+(!full?dyTog('f.showOrders','Вписать лист в дневник',o):'')+'</div>'+
  (diff.length?'<small class="dy-sub">Изменения листа к прошлому дню — отметьте нужные</small>'+dyChips('f.changes',diff,false,o):'')+dyIn('f.changesText','Изменения терапии',o,'100%'));
 h+=dySec('План',dyChips('f.plan',NeoDiary.PLAN,false,o)+dyTa('f.planText','Дополнить план',o));
 return h}

const DY_WHY={worsening:[],intubation:['нарастание дыхательной недостаточности','неэффективность неинвазивной поддержки','апноэ с брадикардией','отрицательная динамика по КОС'],extubation:['появление самостоятельного дыхания','стабилизация газообмена'],
 ivl:['нарастание дыхательной недостаточности','отрицательная динамика по КОС','нарастание кислородозависимости'],hfo:['неэффективность традиционной ИВЛ','синдром утечки воздуха','тяжелая гипоксемия'],
 surfactant:['РДС','кислородозависимость','рентгенологическая картина РДС'],lisa:['РДС','кислородозависимость на CPAP'],inotrope:['артериальная гипотензия','симптом «белого пятна» более 3 сек','снижение диуреза'],
 vasopressor:['артериальная гипотензия, рефрактерная к инотропам','септический шок'],abx:['нарастание маркеров воспаления (СРБ, ПКТ)','отрицательная клиническая динамика','результат бак. посева'],
 line:['необходимость длительного парентерального питания','отсутствие адекватного периферического доступа','введение вазоактивных препаратов','малая масса тела'],transfusion:['анемия','тромбоцитопения','геморрагический синдром'],procedure:[],council:['тяжесть состояния','определение тактики лечения']};
function dyDocForm(x,ctx){
 const d=x.d||(x.d={}),o={d},K=NeoDiary.K,k=x.kind;let h='';
 h+=dySec(esc(NeoDiary.protoTitle(k)),'<div class="dy-row"><label class="dy-in" style="--w:12.5em"><span>Время</span><input type="datetime-local" data-dt="1" value="'+esc(x.at)+'"></label></div>'+
  (DY_WHY[k]&&DY_WHY[k].length?'<small class="dy-sub">Обоснование</small>'+dyChips('d.whyQ',DY_WHY[k],false,o):'')+(k!=='worsening'?dyIn('d.why','Обоснование своими словами',o,'100%'):''));
 const modes=k==='hfo'?[]:k==='extubation'?['o2','hfnc','cpap','bipap','nippv']:['simv','acv','vg','hfo','cpap','bipap','nippv'];
 if(k==='worsening'){const sg=Object.keys(K.SIGNS);h+=dySec('Признаки ухудшения',dyChips('d.signs',sg,false,o,sg.map(s=>K.SIGNS[s].label))+'<div class="dy-row">'+dyIn('d.hr','ЧСС до',o,'4.4em')+dyIn('d.spo2','Sat до %',o,'4.6em')+dyIn('d.fio2','FiO₂ до %',o,'4.6em')+dyIn('d.bp','АД',o,'7em')+dyIn('d.t','Т °C',o,'4em')+'</div><div class="dy-row"><small class="dy-sub">ДН до</small>'+dyChips('d.dn',NeoDiary.DN,true,o)+'</div>'+dyIn('d.signsText','Другое',o,'100%')+dyTa('d.done','Проведено (по времени)',o,'14:30 – интубация…')+'<small class="dy-sub">Состояние после</small>'+dyChips('d.sevAfter',NeoDiary.SEV,true,o))}
 if(k==='intubation')h+=dySec('Интубация','<div class="dy-row">'+dyIn('d.ett','ЭТТ №',o,'4em')+dyIn('d.depth','Глубина, см',o,'5.4em')+dyIn('d.premed','Премедикация',o,'12em')+'</div>');
 if(['intubation','extubation','ivl','hfo'].includes(k)){const r=d.mode&&modes.includes(d.mode)?d.mode:null;const ps=k==='hfo'?['fio2','map','amp','hz']:((K.SUPPORT[r]||{}).params||[]);
  h+=dySec(k==='hfo'?'Параметры ВЧИВЛ':'Режим и параметры',(k==='hfo'?'':dyChips('d.mode',modes,true,o,modes.map(m=>NeoDiary.MODE_SHORT[m])))+'<div class="dy-row">'+ps.map(p=>dyIn('d.'+p,p==='fio2'?'FiO₂ %':p.toUpperCase(),o,'5em')).join('')+'</div>'+(k==='extubation'?dyIn('d.ivlDur','На ИВЛ находился',o,'10em','3 суток 4 часа'):''))}
 if(['surfactant','lisa','line'].includes(k))h+=dySec('Состояние ребёнка',dyChips('d.sev',NeoDiary.SEV,true,o));
 if(k==='surfactant'||k==='lisa')h+=dySec('Сурфактант',dyChips('d.drug',NeoDiary.SURF,true,o)+(k==='surfactant'?dyChips('d.method',['через ЭТТ','INSURE','LISA'],true,o):'')+'<div class="dy-row">'+dyIn('d.dose','Доза, мг/кг',o,'5.4em')+dyIn('d.w','Масса на момент, г',o,'6.4em',String(NeoDiary.weightAt(ctx,x.at)||'по истории'))+dyIn('d.vials','Флаконов',o,'4.6em')+dyIn('d.fio2','FiO₂ до, %',o,'5em')+(k==='lisa'?dyIn('d.catheter','Катетер',o,'8em','Fr 5'):'')+'</div>'+dyIn('d.premed','Премедикация',o,'100%')+dyIn('d.tolerance','Переносимость',o,'100%','перенес удовлетворительно / эпизод брадикардии…'));
 if(k==='inotrope'||k==='vasopressor'){const ds=k==='inotrope'?['dobutamine','dopamine','milrinone','adrenaline']:['noradrenaline','adrenaline'];h+=dySec('Препарат',dyChips('d.drug',ds,true,o,ds.map(i=>K.DRUGS[i].name))+'<div class="dy-row">'+dyIn('d.dose','мкг/кг/мин',o,'6em')+dyIn('d.bp','АД',o,'7em','40/22(28)')+'</div>')}
 if(k==='abx'){const ab=(ctx.orders||[]).map(q=>q.name);h+=dySec('Антибиотики',(ab.length?'<small class="dy-sub">Отменить (из листа)</small>'+dyChips('d.stop',ab,false,o):'')+dyIn('d.startText','Назначить (препарат, доза, кратность)',o,'100%')+dyTog('d.culture','Предварительно взят посев крови',o))}
 if(k==='line'){const ls=Object.keys(K.LINES);h+=dySec('Катетер',dyChips('d.kind',ls,true,o,ls.map(l=>K.LINES[l].name))+'<div class="dy-row">'+dyIn('d.vein','Вена / сторона',o,'9em')+dyIn('d.size','Размер',o,'5em','Fr 5')+dyIn('d.depth','Глубина, см',o,'5em')+'</div>'+dyIn('d.complications','Осложнения',o,'100%','Без осложнений')+dyIn('d.xray','Контроль положения',o,'100%','R-контроль: …'))}
 if(k==='transfusion')h+=dySec('Трансфузия',dyChips('d.product',['эритроцитарной взвеси','СЗП','тромбоконцентрата'],true,o)+'<div class="dy-row">'+dyIn('d.volume','мл/кг',o,'5em')+dyIn('d.w','Масса на момент, г',o,'6.4em',String(NeoDiary.weightAt(ctx,x.at)||'по истории'))+dyIn('d.reaction','Реакция',o,'10em','нет')+'</div>');
 if(k==='procedure')h+=dySec('Манипуляция',dyIn('d.name','Название',o,'100%')+dyTa('d.descr','Описание',o));
 if(k==='council')h+=dySec('Консилиум',dyIn('d.members','Состав',o,'100%')+dyTa('d.conclusion','Заключение',o)+dyTa('d.decision','Решение',o));
 if(k!=='council')h+=dySec('Результат и план',dyTa('d.result','Результат',o)+dyTa('d.plan','Дальнейший план',o));
 return h}

/* ---------- экран ---------- */
function dySlotState(e){return !e?'':e.status==='confirmed'?' ok':' draft'}
function dyRender(){if(deskWide.matches)cotSupport();
 const v=$('view-diary');if(!v)return;
 if(!DY.b||!DY.store){v.innerHTML='<div class="dy-empty card"><b>Выберите койку</b><p>Дневники ведутся в карте ребёнка. Выберите койку слева (на телефоне — вверху), данные ребёнка подставятся сами.</p></div>';return}
 const s=DY.store,ctx=dyCtx(DY.shift),now=NeoDiary.currentSlot(NeoDiary.nowIso()),dl=NeoDiary.dayOfLife(ctx.bd,NeoDiary.slotAt(DY.shift,'12:00')),pc=NeoDiary.pca(ctx.ga,ctx.gad,ctx.bd,NeoDiary.slotAt(DY.shift,'12:00'));
 const miss=[!ctx.name&&'ФИО',!ctx.bd&&'дата рождения',!ctx.ga&&'гестация',(!ctx.weight||ctx.weightFrom)&&'масса сегодня'].filter(Boolean);
 let h='<div class="dy-pt"><div class="dy-bed"><small>Койка</small>'+esc(String(DY.b).padStart(2,'0'))+'</div><div class="dy-who"><b>'+esc(ctx.name||'Без имени')+'</b><span>'+esc([ctx.card&&'№ '+ctx.card,dl&&dl+' сут. жизни',ctx.ga&&'ГВ '+ctx.ga+(ctx.gad?'+'+ctx.gad:'')+' нед',pc&&'ПКВ '+pc.text,ctx.weight&&ctx.weight+' г'+(ctx.weightFrom?' от '+ctx.weightFrom.slice(8)+'.'+ctx.weightFrom.slice(5,7):'')].filter(Boolean).join(' · '))+'</span></div>'+
  '<button type="button" class="dy-btn" data-act="pt">Данные для дневников'+(ctx.dx.length?'':' ·  диагноз')+'</button></div>';
 if(miss.length)h+='<p class="dy-note">В карте не заполнено: '+esc(miss.join(', '))+'. <button type="button" class="dy-link" data-act="toCard">Открыть карту</button></p>';
 if(DY.msg){h+='<p class="dy-note">'+esc(DY.msg)+'</p>';DY.msg=''}
 if(DY.sel?.type==='pt')h+=dyPtForm(s);
 const days=[...new Set(s.entries.map(e=>e.shift).concat(s.docs.map(d=>NeoDiary.shiftOf(d.at))))].sort();
 h+='<div class="dy-day"><button type="button" class="dy-nav" data-act="day" data-n="-1" aria-label="Предыдущая смена">‹</button><b>Смена '+esc(NeoDiary.dateRu(DY.shift).slice(0,5))+' 08:30 – '+esc(NeoDiary.dateRu(NeoDiary.addDays(DY.shift,1)).slice(0,5))+' 08:30</b>'+
  '<button type="button" class="dy-nav" data-act="day" data-n="1" aria-label="Следующая смена"'+(DY.shift>=now.shift?' disabled':'')+'>›</button>'+(DY.shift!==now.shift?'<button type="button" class="dy-btn" data-act="today">Текущая смена</button>':'')+
  (days.length?'<select data-act="jump" aria-label="Дни с записями"><option value="">Все дни с записями ('+days.length+')</option>'+days.slice().reverse().map(d=>'<option value="'+esc(d)+'">'+esc(NeoDiary.dateRu(d))+'</option>').join('')+'</select>':'')+'</div>';
 h+='<div class="dy-slots">'+NeoDiary.SLOTS.map(sl=>{const e=NeoDiary.entryFor(s,DY.shift,sl),on=DY.sel?.type==='entry'&&e&&DY.sel.id===e.id,cur=DY.shift===now.shift&&sl===now.slot;
  return '<button type="button" class="dy-slot'+dySlotState(e)+(on?' on':'')+(cur?' now':'')+'" data-act="slot" data-slot="'+sl+'"><i class="dy-sky" style="background:'+neoLook.ribbon(DY.shift,sl,NeoDiary.SLOTS[(NeoDiary.SLOTS.indexOf(sl)+1)%NeoDiary.SLOTS.length])+'"></i><b>'+sl+'</b><small>'+(sl==='08:30'?'совместный':e?(e.status==='confirmed'?'подтверждён':'черновик'):'дневник')+'</small></button>'}).join('')+
  s.entries.filter(e=>e.shift===DY.shift&&(e.kind==='extra'||e.kind==='primary')).sort((a,b)=>a.at<b.at?-1:1).map(e=>'<button type="button" class="dy-slot'+dySlotState(e)+(DY.sel?.id===e.id?' on':'')+'" data-act="open" data-id="'+esc(e.id)+'"><b>'+esc(NeoDiary.hm(e.at))+'</b><small>'+(e.kind==='primary'?'первичный':'запись')+'</small></button>').join('')+
  '<button type="button" class="dy-slot dy-add" data-act="extra"><b>+</b><small>запись сейчас</small></button></div>';
 const dd=s.docs.filter(d=>NeoDiary.shiftOf(d.at)===DY.shift).sort((a,b)=>a.at<b.at?-1:1),due=NeoDiary.dueEpicrises(ctx,DY.shift),dlNow=NeoDiary.dayOfLife(ctx.bd,DY.shift===now.shift?NeoDiary.nowIso():NeoDiary.slotAt(DY.shift,'10:00'));
 h+='<div class="dy-docs"><details class="dy-menu"><summary>+ Протокол / обоснование</summary><div>'+[['primary','Первичный осмотр']].concat(NeoDiary.PROTOCOLS.map(p=>[p.id,p.title])).map(([id,t])=>'<button type="button" data-act="newdoc" data-kind="'+id+'">'+esc(t)+'</button>').join('')+'</div></details>'+
  '<details class="dy-menu"><summary>+ Эпикриз</summary><div>'+NeoDiary.EPI.filter(e=>e.id==='stage'?!NeoDiary.EPI.some(q=>q.day===dlNow):!e.day||!dlNow||e.day<=dlNow).map(e=>'<button type="button" data-act="newepi" data-kind="'+e.id+'">'+esc(e.title+(e.id==='stage'&&dlNow?' ('+dlNow+' сутки)':''))+'</button>').join('')+'</div></details>'+
  due.map(k=>'<button type="button" class="dy-due" data-act="newepi" data-kind="'+k+'">Сегодня положен: '+esc(NeoDiary.epiTitle(k).toLowerCase())+'</button>').join('')+
  dd.map(d=>'<button type="button" class="dy-doc'+dySlotState(d)+(DY.sel?.id===d.id?' on':'')+'" data-act="opendoc" data-id="'+esc(d.id)+'">'+esc(NeoDiary.hm(d.at))+' '+esc(NeoDiary.protoTitle(d.kind))+'</button>').join('')+
  (s.epi||[]).filter(d=>NeoDiary.shiftOf(d.at)===DY.shift).map(d=>'<button type="button" class="dy-doc'+dySlotState(d)+(DY.sel?.id===d.id?' on':'')+'" data-act="openepi" data-id="'+esc(d.id)+'">'+esc(NeoDiary.epiTitle(d.kind))+'</button>').join('')+
  '<button type="button" class="dy-link" data-act="archive">Архив</button></div>';
 const x=dySel();
 if(DY.sel?.type==='archive')h+=dyArchiveView();
 else if(!x)h+='<div class="dy-empty dy-pick card"><svg class="dy-crib" viewBox="8 57 164 105" aria-hidden="true"><g clip-path="url(#cribGlass)"><use href="#neo-icon"/><use href="#neo-baby"/></g></svg><p>Выберите время записи. Текущий интервал отмечен рамкой.</p></div>';
 else{
  if(!x.manual&&x.status!=='confirmed')x.text=dyCompose(x);
  const form=DY.sel.type==='doc'?dyDocForm(x,ctx):DY.sel.type==='epi'?'<section class="dy-sec"><h4>'+esc(NeoDiary.epiTitle(x.kind))+'</h4><p class="dy-hint">Эпикриз собирается из записей этого ребёнка: протоколов, дневников, массы, назначений и расчёта ПП. Недостающее отмечено «___». Допишите текст справа.</p><label class="dy-in" style="--w:12.5em"><span>Дата и время</span><input type="datetime-local" data-dt="1" value="'+esc(x.at)+'"></label></section>':dyEntryForm(x,ctx);
  h+='<div class="dy-grid"><div class="dy-form">'+form+'</div><div class="dy-out"><div class="dy-outbar"><span id="dy-state"></span><span class="dy-sp"></span>'+
   '<button type="button" class="dy-btn" data-act="regen"'+(x.manual?'':' hidden')+'>Собрать заново</button><button type="button" class="dy-btn" data-act="del">Удалить</button></div>'+
   '<div id="dy-check" class="dy-check" role="status"></div><textarea id="dy-text" spellcheck="true" aria-label="Текст для Дамумед">'+esc(x.text)+'</textarea>'+
   '<div class="dy-act"><button type="button" class="dy-copy" data-act="copy">Копировать для Дамумед</button><button type="button" id="dy-confirm" data-act="confirm">Подтвердить</button></div>'+
   ((x.versions||[]).length?'<details class="dy-ver"><summary>История изменений ('+x.versions.length+')</summary>'+x.versions.slice().reverse().map(v=>'<div><b>'+esc(NeoDiary.dateRu(v.at))+' '+esc(NeoDiary.hm(v.at))+'</b><pre>'+esc(v.text)+'</pre></div>').join('')+'</details>':'')+'</div></div>'}
 if(dyMic)dyMicStop(true);v.innerHTML=h;dyStatus();dyMarks()}
function dyPtForm(s){const pt=s.pt||(s.pt={}),o={pt},K=NeoDiary.K;let doctor='';try{doctor=localStorage.getItem(DIARY_DOC)||''}catch(e){}
 const groups={resp:'Дыхание',resus:'Асфиксия',neuro:'ЦНС',inf:'Инфекции',gi:'ЖКТ',blood:'Кровь',endo:'Обмен',surg:'Пороки, сердце, почки',care:'Срок и масса'};
 const dx=K.DIAGNOSES,by={};dx.forEach(d=>{(by[d.group]=by[d.group]||[]).push(d)});
 return '<div class="dy-ptform card"><div class="dy-row">'+dyChips('pt.sex',['м','ж'],true,o,['Мальчик','Девочка'])+dyIn('pt.bt','Время рождения',o,'6em','02:27')+'<label class="dy-in" style="--w:12.5em"><span>Поступление в ОИТН</span><input type="datetime-local" data-dp="pt.adm" value="'+esc(pt.adm||'')+'"></label>'+
  '<label class="dy-in" style="--w:12em"><span>Врач (подпись)</span><input data-doc="1" value="'+esc(doctor)+'" placeholder="Фамилия И.О."></label></div>'+
  '<small class="dy-sub">Диагнозы (первый отмеченный — основной). Ф.И.О., № карты, рождение, гестация и масса берутся из карты NeoPN.</small>'+
  '<div class="dy-dx">'+Object.keys(by).map(g=>'<div><small class="dy-sub">'+esc(groups[g]||g)+'</small>'+dyChips('pt.dx',by[g].map(d=>d.id),false,o,by[g].map(d=>d.name+(d.icd?' '+d.icd:'')))+'</div>').join('')+'</div>'+dyIn('pt.dxText','Диагноз своими словами',o,'100%')+'<button type="button" class="dy-btn" data-act="ptclose">Готово</button></div>'}
function dyArchiveView(){let a=[];try{a=JSON.parse(localStorage.getItem(DIARY_ARCH)||'[]')}catch(e){}
 if(!a.length)return '<div class="dy-empty card"><p>Архив пуст. Сюда попадают дневники выписанных и переведённых детей, когда койку освобождают.</p></div>';
 return '<div class="card dy-arch"><b>Архив дневников на этом устройстве</b>'+a.map((s,i)=>'<details><summary>'+esc([s.name||'Без имени',s.card&&'№ '+s.card,'записей '+s.entries.length+', протоколов '+s.docs.length,'в архиве с '+NeoDiary.dateRu(s.archivedAt)].filter(Boolean).join(' · '))+'</summary>'+
  s.entries.concat(s.docs,s.epi||[]).filter(e=>e.text).sort((p,q)=>p.at<q.at?-1:1).map(e=>'<pre>'+esc(e.text)+'</pre>').join('')+'</details>').join('')+'</div>'}

/* ---------- действия ---------- */
// Пустой осмотр заполняется сам: из прошлой записи, которую врач уже выверил, а если её нет — по диагнозу.
function dyFill(e){if(e.status!=='confirmed'&&!e.manual&&!e.f.auto&&!e.f.carried&&NeoDiary.examBlank(e.f))NeoDiary.prefill(e,DY.store,dyCtx(e.shift))}
function dyOpenSlot(sl){const s=DY.store;let e=NeoDiary.entryFor(s,DY.shift,sl);if(!e){e=NeoDiary.makeEntry(DY.shift,sl);e.card=s.card;const prev=NeoDiary.prevEntry(s,e.at,e.id);
  if(prev&&prev.f){if(prev.f.resp)e.f.resp=JSON.parse(JSON.stringify(prev.f.resp));if(prev.f.env){e.f.env=prev.f.env;e.f.hum=prev.f.hum}if(prev.f.photo)e.f.photo=true;if(prev.f.lines){e.f.lines=JSON.parse(JSON.stringify(prev.f.lines));delete e.f.lines.ok}if(prev.f.pnMode)e.f.pnMode=prev.f.pnMode}
  s.entries.push(e);dyFill(e);NeoDiary.fromCard(e,s,dyCtx(e.shift))}else dyFill(e);DY.sel={type:'entry',id:e.id};dySave();dyRender()}
function diaryOpen(){if(!dyReady)return;dyLoad();if(!DY.shift)DY.shift=NeoDiary.currentSlot(NeoDiary.nowIso()).shift;if(DY.sel&&!dySel()&&DY.sel.type!=='archive'&&DY.sel.type!=='pt')DY.sel=null;dyRender()}
function diaryOnBed(){if(!dyReady)return;if(DY.b!==(typeof bedCur!=='undefined'?bedCur:'')){DY.sel=null;DY.more=DY.wide=false}if(!$('view-diary')||$('view-diary').hidden){DY.b='';return}diaryOpen()}
// Передаём редактору обычные абзацы, а при вставке без форматирования — исходный текст.
function dyPasteHtml(text){
 return text.split(/\r\n|\n|\r/).map(line=>'<p style="margin:0;white-space:normal;overflow-wrap:anywhere">'+(esc(line)||'<br>')+'</p>').join('');
}
function dyCopyEvent(e,text){
 if(!e.clipboardData)return false;
 try{
  e.clipboardData.setData('text/plain',text);
  e.clipboardData.setData('text/html',dyPasteHtml(text));
  e.preventDefault();return true;
 }catch(err){return false}
}
document.addEventListener('copy',e=>{
 const t=e.target;
 if(e.defaultPrevented||t?.id!=='dy-text'||t.selectionStart===t.selectionEnd)return;
 dyCopyEvent(e,t.value.slice(t.selectionStart,t.selectionEnd));
});
async function dyCopy(text){
 const cb=navigator.clipboard;
 if(cb?.write&&typeof ClipboardItem==='function'){
  try{
   await cb.write([new ClipboardItem({
    'text/plain':new Blob([text],{type:'text/plain'}),
    'text/html':new Blob([dyPasteHtml(text)],{type:'text/html'})
   })]);return true;
  }catch(e){}
 }
 const t=$('dy-text');
 if(t&&typeof document.execCommand==='function'){
  const active=document.activeElement, start=t.selectionStart,end=t.selectionEnd,dir=t.selectionDirection;
  let handled=false;
  const onCopy=e=>{if(e.target===t)handled=dyCopyEvent(e,text)};
  try{
   t.focus();t.select();document.addEventListener('copy',onCopy,true);
   if(document.execCommand('copy')&&handled)return true;
  }catch(e){}finally{
   document.removeEventListener('copy',onCopy,true);t.setSelectionRange(start,end,dir);
   if(active&&active!==t)active.focus();
  }
 }
 try{if(cb?.writeText){await cb.writeText(text);return true}}catch(e){}
 return false;
}
function dyFlash(msg){const t=document.createElement('div');t.className='pt-flash';t.textContent=msg;document.body.append(t);setTimeout(()=>t.remove(),1600)}
document.addEventListener('click',async ev=>{
 const root=$('view-diary');if(!root||!root.contains(ev.target))return;
 const chip=ev.target.closest('[data-ck]');
 if(chip){const x=DY.sel?.type==='pt'?DY.store:dySel();if(!x)return;const path=chip.dataset.ck,v=chip.dataset.cv,base=path.startsWith('pt.')?DY.store:x;
  if(chip.dataset.one){const cur=dyGetP(base,path);dySetP(base,path,cur===v?'':v)}else if(/^f\.(exam\.|hemo$|neuro$|feed\.tol$|stool\.q$)/.test(path))dySetP(base,path,NeoDiary.toggle(path,dyGetP(base,path),v));
  else{const a=(dyGetP(base,path)||[]).slice();const i=a.indexOf(v);if(i>=0)a.splice(i,1);else a.push(v);dySetP(base,path,a)}
  if(path==='f.dn')delete x.f.dnAuto;if(path==='f.resp.mode')NeoDiary.fitSupport(x.f);
  if(x.status==='confirmed'&&!path.startsWith('pt.'))NeoDiary.reopen(x);
  const rer=/\.mode$|^f\.env$|^d\.kind$/.test(path)||path.startsWith('pt.');
  if(rer){dySave();dyRender()}else{const now=dyGetP(base,path);chip.parentNode.querySelectorAll('.dy-chip').forEach(c=>c.classList.toggle('on',chip.dataset.one?now===c.dataset.cv:now.includes(c.dataset.cv)));dyRefreshText()}return}
 const b=ev.target.closest('[data-act]');if(!b||b.tagName==='SELECT')return;const a=b.dataset.act,s=DY.store,x=dySel();
 if(a==='slot')return dyOpenSlot(b.dataset.slot);
 if(a==='open'){DY.sel={type:'entry',id:b.dataset.id};return dyRender()}
 if(a==='opendoc'){DY.sel={type:'doc',id:b.dataset.id};return dyRender()}
 if(a==='openepi'){DY.sel={type:'epi',id:b.dataset.id};return dyRender()}
 if(a==='extra'){const now=NeoDiary.nowIso(),at=NeoDiary.shiftOf(now)===DY.shift?now:NeoDiary.slotAt(DY.shift,'10:00');const e=NeoDiary.makeEntry(DY.shift,'',at);e.card=s.card;const prev=NeoDiary.prevEntry(s,at,e.id);if(prev&&prev.f&&prev.f.resp)e.f.resp=JSON.parse(JSON.stringify(prev.f.resp));s.entries.push(e);dyFill(e);NeoDiary.fromCard(e,s,dyCtx(e.shift));DY.sel={type:'entry',id:e.id};dySave();return dyRender()}
 if(a==='newdoc'){b.closest('details').open=false;const now=NeoDiary.nowIso(),at=NeoDiary.shiftOf(now)===DY.shift?now:NeoDiary.slotAt(DY.shift,'10:00');
  if(b.dataset.kind==='primary'){const e=NeoDiary.makeEntry(DY.shift,'',dyCtx().adm||at);e.kind='primary';e.card=s.card;e.p={};s.entries.push(e);dyFill(e);DY.sel={type:'entry',id:e.id}}
  else{const d={id:NeoDiary.uid(),kind:b.dataset.kind,at,d:{},text:'',manual:false,status:'draft',versions:[],card:s.card};s.docs.push(d);DY.sel={type:'doc',id:d.id}}
  dySave();return dyRender()}
 if(a==='newepi'){const det=b.closest('details');if(det)det.open=false;s.epi=s.epi||[];const now=NeoDiary.nowIso(),at=NeoDiary.shiftOf(now)===DY.shift?now:NeoDiary.slotAt(DY.shift,'10:00');
  const ex=s.epi.find(e=>e.kind===b.dataset.kind&&NeoDiary.shiftOf(e.at)===DY.shift);if(ex){DY.sel={type:'epi',id:ex.id};return dyRender()}
  const d={id:NeoDiary.uid(),kind:b.dataset.kind,at,text:'',manual:false,status:'draft',versions:[],card:s.card};s.epi.push(d);DY.sel={type:'epi',id:d.id};dySave();return dyRender()}
 if(a==='day'){DY.shift=NeoDiary.addDays(DY.shift,+b.dataset.n);DY.sel=null;return dyRender()}
 if(a==='today'){DY.shift=NeoDiary.currentSlot(NeoDiary.nowIso()).shift;DY.sel=null;return dyRender()}
 if(a==='pt'){DY.sel=DY.sel?.type==='pt'?null:{type:'pt'};return dyRender()}
 if(a==='ptclose'){DY.sel=null;dySave();return dyRender()}
 if(a==='archive'){DY.sel={type:'archive'};return dyRender()}
 if(a==='toCard'){show('calc');return}
 if(a==='wide'){DY.wide=!DY.wide;return dyRender()}
 if(a==='unquick'&&x){if(x.status==='confirmed')NeoDiary.reopen(x);const last=(x.f.quick||[]).at(-1)?.t||'';NeoDiary.unquick(x.f);dySave();dyRender();const t=$('dy-q');if(t){t.value=last;dyGrow(t);t.focus()}return}
 if(a==='more'){DY.more=!DY.more;return dyRender()}
 if(a==='carry'&&x){const prev=NeoDiary.prevEntry(s,x.at,x.id);if(!prev)return;const keep={vit:x.f.vit,urine:x.f.urine,stool:x.f.stool,labs:x.f.labs,instr:x.f.instr,jointDone:x.f.jointDone,jointWith:x.f.jointWith,title:x.f.title,full:x.f.full};const said=(x.f.quick||[]).map(q=>q.t);x.f=Object.assign(NeoDiary.carryFrom(prev),Object.fromEntries(Object.entries(keep).filter(([,v])=>v!=null)));for(const t of said)NeoDiary.quick(x.f,t,dyCtx(x.shift));x.manual=false;if(x.status==='confirmed')NeoDiary.reopen(x);dySave();return dyRender()}
 if(a==='byDx'&&x){if(!NeoDiary.examBlank(x.f)&&!confirm('Заменить осмотр в этой записи на типичный по диагнозу? Показатели, анализы и поддержка останутся.'))return;if(x.status==='confirmed')NeoDiary.reopen(x);if(x.manual&&!confirm('Текст правлен вручную. Собрать его заново?'))return;x.manual=false;const said=(x.f.quick||[]).map(q=>q.t);delete x.f.quick;NeoDiary.prefill(x,s,dyCtx(x.shift),true);for(const t of said)NeoDiary.quick(x.f,t,dyCtx(x.shift));dySave();return dyRender()}
 if(a==='mic')return dyMicGo();
 if(a==='takeCard'&&x){NeoDiary.takeCard(x,dyCtx(x.shift));dySave();return dyRender()}
 if(a==='feedFromCard'&&x){const c=dyCtx();if(x.status==='confirmed')NeoDiary.reopen(x);x.f.feed=Object.assign({},x.f.feed,{milk:x.f.feed?.milk||NeoDiary.milkText(c.milk),day:x.f.feed?.day||c.enteral,every:x.f.feed?.every||c.enteral&&c.feedEvery||''});dySave();return dyRender()}
 if(a==='regen'&&x){if(!confirm('Собрать текст заново из выбранного? Ручные правки текста будут заменены.'))return;x.manual=false;dySave();return dyRender()}
 if(a==='del'&&x){if(!confirm(x.status==='confirmed'?'Удалить подтверждённую запись? Её текст останется в архиве устройства.':'Удалить этот черновик?'))return;
  if(x.status==='confirmed'||(x.versions||[]).length)dyArchive({...NeoDiary.newStore(s.card,s.name),entries:DY.sel.type==='entry'?[x]:[],docs:DY.sel.type==='doc'?[x]:[],epi:DY.sel.type==='epi'?[x]:[]},'Удалена запись');
  for(const k of ['entries','docs','epi'])if(s[k])s[k]=s[k].filter(e=>e.id!==x.id);DY.sel=null;dySave();return dyRender()}
 if(a==='copy'&&x){const ok=await dyCopy($('dy-text').value);dyFlash(ok?(x.status==='confirmed'?'Скопировано':'Скопировано. Это черновик — подтвердите запись'):'Не удалось скопировать: выделите текст вручную');return}
 if(a==='confirm'&&x){if(x.status==='confirmed'){NeoDiary.reopen(x);dySave();return dyRender()}
  const miss=(x.text.match(/___/g)||[]).length;if(miss&&!confirm('В тексте не заполнено мест: '+miss+' («___»). Подтвердить так?'))return;
  let by='';try{by=localStorage.getItem(DIARY_DOC)||''}catch(e){}NeoDiary.confirm(x,by);dyPut(DY.b,DY.store);dyFlash('Запись подтверждена');return dyRender()}
});
document.addEventListener('input',ev=>{
 const root=$('view-diary');if(!root||!root.contains(ev.target))return;const t=ev.target;
 if(t.id==='dy-q'){if(t.value.includes('\n')&&t.value.trim()&&ev.inputType!=='insertFromPaste')return dyQuickPut(t);if(dyMic)dyMicStop(true);dyGrow(t);dyPreview(dySel(),t);return}
 if(t.id==='dy-text'){const x=dySel();if(!x)return;x.text=t.value;x.manual=true;if(x.status==='confirmed')NeoDiary.reopen(x);const r=root.querySelector('[data-act="regen"]');if(r)r.hidden=false;dyStatus();dySave();return}
 if(t.dataset.doc){try{localStorage.setItem(DIARY_DOC,t.value.trim())}catch(e){}return}
 if(t.dataset.dt){const x=dySel();if(!x||!/^\d{4}-\d\d-\d\dT\d\d:\d\d/.test(t.value))return;if(x.status==='confirmed')NeoDiary.reopen(x);x.at=t.value.slice(0,16);if(x.shift!==undefined&&DY.sel.type==='entry')x.shift=NeoDiary.shiftOf(x.at);dyRefreshText();return}
 if(t.dataset.dp){const path=t.dataset.dp,val=t.type==='checkbox'?t.checked:t.value;
  if(path.startsWith('pt.')){dySetP(DY.store,path,val);dySave();return}
  const x=dySel();if(!x)return;dySetP(x,path,val);if(x.status==='confirmed')NeoDiary.reopen(x);
  if(t.type==='checkbox'&&/full$/.test(path)){if(x.f.auto||x.f.carried){if(val)NeoDiary.detail(x.f,dyCtx(x.shift),x.at);else NeoDiary.brief(x.f)}dySave();return dyRender()}t.parentNode.classList.remove('dy-off');dyRefreshText()}
});
document.addEventListener('keydown',ev=>{if(ev.key==='Enter'&&!ev.isComposing&&ev.target.id==='dy-q'){ev.preventDefault();dyQuickPut(ev.target)}});
document.addEventListener('change',ev=>{const t=ev.target;if(t?.id==='dy-q')return dyMic?undefined:dyQuickPut(t,true);if(t?.dataset?.dp?.startsWith('f.'))dyMarks();if(t&&t.dataset&&t.dataset.act==='jump'&&t.value){DY.shift=t.value;DY.sel=null;dyRender()}});
window.addEventListener('storage',e=>{if(DY.b&&e.key===diaryKey(DY.b)&&e.newValue!==e.oldValue){DY.store=null;DY.sel=null;DY.msg='Дневник этой койки изменён в другом окне — показан актуальный.';if(!$('view-diary').hidden)diaryOpen()}});
// Блок выполнен: если при загрузке страницы уже открыт раздел «Дневники», показать его.
dyReady=true;wardBeds();if(deskWide.matches)cotSupport();if(!$('view-shift').hidden)shiftRender();if($('view-diary')&&!$('view-diary').hidden)diaryOpen();
