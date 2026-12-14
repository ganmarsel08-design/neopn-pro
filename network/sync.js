// В памяти страницы храним только снимок текущей сессии. Сервер проверяет
// исходные версии всех коек одной транзакции, в том числе при обмене местами.
function report(){
 if(!bridge.unlocked()||stale)return;
 if(!bedCur){bridge.status(dirty.size?'Сохранение…':'Сеть ОРИТН · выберите койку',!!dirty.size);return}
 const sign=signedBy[bedCur];
 bridge.status(dirty.size?'Сохранение…':'На сервере · '+(sign?'передал '+sign:'черновик'),!!dirty.size);
}
function flushNow(){
 if(!bedCur)return;
 clearTimeout(bedT);bedT=0;
 if(!bedSave())throw Error('Не удалось подготовить карту.')
}
function halt(message,canRetry){
 const review=()=>{
  stale=true;document.body.inert=true;document.documentElement.classList.remove('verified-print');
  bridge.status('Устаревшая копия · изменения не отправлены · выйдите и войдите заново',true)
 };
 bridge.failure(message,canRetry?()=>runSync():null,review)
}
function applyRemote(rows,sent,shift=today()){
 const rolling=shift>today();
 if(rolling&&bedCur&&loadedBed?.values!==bedValues(bedCollect())&&!dirty.has(Number(bedCur))){
  halt('Началась новая смена. Неотправленные изменения остались в этой вкладке. Сверьте их с архивом.',false);
  return false
 }
 const local=new Map(sent.map(r=>[r.id,r]));
 for(const row of rows){
  if(local.has(row.id)){
   versions[row.id]=row.rev;signedBy[row.id]=row.signed;
   if(JSON.stringify(bedBundle(row.id))===JSON.stringify(local.get(row.id).parts))dirty.delete(row.id);
  }else{
   const draft=rolling&&row.rev===versions[row.id]+1&&JSON.parse(row.parts[0])?.autoDraft;
   if(dirty.has(row.id)||Number(bedCur)===row.id&&!draft){
    halt('Койка '+row.id+' изменена на другом устройстве. Автоматическая перезапись остановлена. Сверьте свою копию и войдите заново для загрузки актуальных данных.',false);
    return false
   }
   putRow(row)
  }
 }
 if(rolling)switchWorkDay(shift);
 if(rows.length){
  wardBeds();
  if(!$('view-shift').hidden)shiftRender();
 }
 report();return true
}
async function runSync(){
 if(syncing||exclusive||stale||!bridge.unlocked())return false;
 syncing=true;
 const changes=[...dirty].map(id=>({id,rev:versions[id]||0,parts:bedBundle(id)}));
 try{
  const {rows,shift}=await bridge.api('sync',{known:versions,changes});
  bridge.polled();return applyRemote(rows,changes,shift)
 }catch(e){
  halt(e.message+(e.status===409?' Ничего не перезаписано. Сверьте свою копию перед повторным входом.':''),!e.status||e.status>=500);return false
 }finally{syncing=false}
}
async function guarded(fn){
 if(stale||exclusive||!bridge.unlocked())throw Error('Откройте актуальную карту.');
 exclusive=true;document.body.inert=true;
 try{
  while(syncing)await new Promise(r=>setTimeout(r,50));
  if(!bridge.unlocked())return;
  flushNow();
  const changes=[...dirty].map(id=>({id,rev:versions[id]||0,parts:bedBundle(id)}));
  const {rows,shift}=await bridge.api('sync',{known:versions,changes});
  if(!applyRemote(rows,changes,shift)||dirty.size)return;
  await fn();
 }catch(e){if(e.status===409||!e.status&&e.message.includes('сервер'))halt(e.message,false);else throw e}
 finally{exclusive=false;document.body.inert=stale}
}
async function publish(on){
 if(!bedCur||bedView||$('inputs').hidden)throw Error('Откройте сегодняшнюю карту нужной койки.');
 const id=Number(bedCur);
 await guarded(async()=>{
  const x=bedGet(id);
  if(!x)throw Error('Нет сохранённой карты.');
  if(on){
   if(!printOk||prnEd||!x.canSign||x.day!==today()||!x.records?.length||!x.f.name||!x.f.card||JSON.stringify(x.records)!==JSON.stringify(bedCollect().records))
    throw Error('Нужны сегодняшняя карта с фамилией, номером и назначениями, готовая к печати, без отдельных правок бланка. После переноса проверьте и сохраните исходные назначения.');
  }
  const list=on?x.records.map(q=>[q.name,q.dose,q.route,q.schedule?.join(', ')||'без времени'].join(' · ')).join('\n'):'';
  if(!confirm('Койка '+id+' · '+x.f.name+' № '+x.f.card+'\n'+(on?'Проверили строки лекарств и передаёте медсестре? ПП и правки бланка не передаются. Любое изменение карты отзовёт список.\n'+list:'Отозвать переданные строки?')))return;
  const out=await bridge.api(on?'sign':'withdraw',{id,rev:versions[id]});
  versions[id]=out.rev;signedBy[id]=on?bridge.login():null;report()
 })
}
async function transfer(data){
 if(!data||typeof data!=='object')throw Error('Проверьте копию.');
 await guarded(async()=>{
  const changes=[],skip=[];
  for(const [b,parts] of Object.entries(data)){
   if(!bedIds.includes(b))throw Error('Неверный номер койки.');
   if(bedBundle(b).some(Boolean)||bedCur===b)skip.push(b);
   else changes.push({id:Number(b),rev:versions[b]||0,parts});
  }
  const note=skip.length?' Пропущены занятые или открытые койки '+skip.join(', ')+'.':'';
  if(!changes.length)return alert('Нет свободных коек для переноса.'+note);
  if(!confirm('Перенести в общую базу койки '+changes.map(v=>v.id).join(', ')+'?'+note))return;
  const {rows,shift}=await bridge.api('sync',{known:versions,changes,importing:true});
  if(applyRemote(rows,[],shift))alert('Восстановлено коек · '+changes.length+'.'+note)
 })
}
window.network={transfer,publish,pending:()=>dirty.size>0||exclusive||!!(bedCur&&bedT&&loadedBed?.values!==bedValues(bedCollect()))};
const printWindow=window.print.bind(window);
window.print=()=>guarded(async()=>{
 if(document.body.classList.contains('shift-mode'))shiftRender();
 else if(!printOk)return;
 document.documentElement.classList.add('verified-print');
 try{printWindow()}finally{document.documentElement.classList.remove('verified-print')}
}).catch(e=>alert(e.message));
for(const k of ['ward-now','bed','ward-beds','shift'])$(k)?.addEventListener('click',()=>setTimeout(report,10));
report();setInterval(runSync,3000);
