/* Только просмотр на втором устройстве. Через Realtime проходит лишь зашифрованное
   согласование WebRTC. Канал с картами не использует серверы STUN/TURN. */
(()=>{
 const dialog=document.createElement('dialog');
 dialog.id='ward-link';dialog.className='noprint';
 dialog.innerHTML=`<button id="link-close" style="float:right">Закрыть</button><h3>Устройства и копия</h3>
 <p>Для врачей отделения в одной локальной сети. Оставьте основной компьютер открытым. Сводка обновляется до 8 часов. Для связи нужен интернет. Supabase получает зашифрованные параметры подключения. Карты передаются напрямую между устройствами.</p>
 <button id="link-host" class="primary">Показать сводку врачу</button>
 <label>Одноразовый код<input id="link-code" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Код с основного компьютера"></label>
 <button id="link-copy">Скопировать код</button> <button id="link-join">Смотреть сводку</button>
 <button id="link-stop">Отключить всех</button>
 <output id="link-status" role="status"></output><div id="link-remote"></div>
 <details id="link-backup"><summary>Зашифрованная копия всех коек</summary>
 <p>На доверенном устройстве центра. Входят сохранённые карточки, история и дневники. Правки только на бланке в копию не входят. Храните пароль отдельно.</p>
 <label>Пароль для файла, от 12 символов<input type="password" id="link-pass" autocomplete="new-password"></label>
 <button id="link-export">Сохранить копию</button>
 <label>Восстановить из своей копии<input id="link-file" type="file" accept=".neopn"></label>
 <button id="link-import">Восстановить на свободные койки</button>
 <output id="link-result" role="status"></output></details>`;
 document.body.append(dialog);
 const badge=document.createElement('button');
 badge.className='noprint';badge.hidden=true;
 badge.style.cssText='position:fixed;right:16px;bottom:16px;padding:10px 16px;border-radius:10px;background:#16556c;border:1px solid white;color:white;cursor:pointer;z-index:1000';
 badge.onclick=()=>dialog.showModal();
 document.body.append(badge);
 let backupStale=false;
 const el=k=>$('link-'+k),msg=t=>el('status').textContent=t,result=t=>el('result').textContent=t;
 $('open-link').onclick=()=>{if(backupStale)el('backup').open=true;dialog.showModal()};
 el('close').onclick=()=>dialog.close();
 // Не затрагивать формы назначения и автосохранение при работе с подключением.
 for(const event of ['input','change'])dialog.addEventListener(event,e=>e.stopPropagation());
 const bytes=n=>crypto.getRandomValues(new Uint8Array(n)),enc=new TextEncoder(),dec=new TextDecoder();
 const hex=a=>Array.from(a,v=>v.toString(16).padStart(2,'0')).join('');
 const unhex=h=>new Uint8Array(h.match(/../g).map(v=>parseInt(v,16)));
 const fileKey=async salt=>{
  const pw=el('pass').value;
  if(pw.trim().length<12)throw Error();
  const raw=await crypto.subtle.importKey('raw',enc.encode(pw),'PBKDF2',false,['deriveKey']);
  return crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt,iterations:600000},raw,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
 };
 // Давность последней копии видна на кнопке. Старше суток или её нет — кнопка подсвечена. Печать и ввод это не трогает.
 const BACKUP_AT='neopn.backupAt';
 backupMark=()=>{
  const at=Number(localStorage.getItem(BACKUP_AT))||0,has=bedIds.some(b=>bedGet(b)),b=$('open-link');
  const s=at?new Date(at+5*3600000).toISOString():'',day=s.slice(0,10),now=kzLocal().slice(0,10);
  backupStale=has&&Date.now()-at>86400000;
  b.textContent='Устройства и копия'+(!has?'':at?' · '+(day===now?'сегодня '+s.slice(11,16):day===addDate(now,-1)?'вчера '+s.slice(11,16):dayDm(day)):' · копии нет');
  b.toggleAttribute('data-stale',backupStale);
  b.title=has?(at?'Последняя копия '+dayDm(day)+' в '+s.slice(11,16)+'. ':'')+'Карты хранятся только в этом браузере.':'';
 };
 backupMark();
 const snapshot=()=>Object.fromEntries(bedIds.map(b=>[b,bedBundle(b)]).filter(([,v])=>v.some(Boolean)));
 const flush=()=>{if(bedCur){clearTimeout(bedT);if(!bedSave())throw Error()}if(typeof diaryFlush==='function')diaryFlush()};
 // Дневники (если в этой сборке они есть) входят в копию: формат NPN2 = {v:2,beds,diary}.
 // Без дневников файл пишется в прежнем формате NPN1 — его открывает и NeoPN без дневников.
 const hasDiary=()=>typeof diaryKey==='function'&&typeof DIARY_ARCH==='string';
 const diarySnap=()=>{
  if(!hasDiary())return null;
  const beds={};for(const b of bedIds){const v=localStorage.getItem(diaryKey(b));if(v)beds[b]=v}
  const archive=localStorage.getItem(DIARY_ARCH),doctor=localStorage.getItem(DIARY_DOC);
  return Object.keys(beds).length||archive?{beds,archive,doctor}:null;
 };
 const okStore=v=>{const x=parseSafe(v);return x&&typeof x==='object'&&Array.isArray(x.entries)&&Array.isArray(x.docs)};
 el('export').onclick=async()=>{
  try{
   flush();const data=snapshot(),dy=diarySnap();
   if(!Object.keys(data).length&&!dy)return result('Нет сохранённых записей.');
   const salt=bytes(16),iv=bytes(12),key=await fileKey(salt);
   const cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv},key,enc.encode(JSON.stringify(dy?{v:2,beds:data,diary:dy}:data)));
   const a=document.createElement('a');a.download='NeoPN-'+today()+'.neopn';
   a.href=URL.createObjectURL(new Blob([dy?'NPN2':'NPN1',salt,iv,cipher],{type:'application/octet-stream'}));
   a.click();try{localStorage.setItem(BACKUP_AT,String(Date.now()))}catch{}backupMark();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
   result('Копия подготовлена. Коек с данными — '+Object.keys(data).length+(dy?', дневников — '+Object.keys(dy.beds).length+(dy.archive?', архив дневников':'')+'. Такую копию открывает только NeoPN с Дневниками':'')+'. Проверьте загрузку файла.');
  }catch{result('Не удалось сделать копию. Проверьте пароль, свободное место и сохранение карты.')}
 };
 function parseSafe(text){
  return JSON.parse(text,(k,v)=>{
   if(['__proto__','constructor','prototype'].includes(k))throw Error();
   return v;
  });
 }
 el('import').onclick=async()=>{
  try{
   const file=el('file').files[0];if(!file||file.size>24*1024*1024)throw Error();
   const buf=new Uint8Array(await file.arrayBuffer());
   const magic=dec.decode(buf.slice(0,4));if(magic==='NPN2'&&!hasDiary())return result('Это копия NeoPN с дневниками. Восстановите её там.');if(magic!=='NPN1'&&magic!=='NPN2')throw Error();
   const key=await fileKey(buf.slice(4,20)),iv=buf.slice(20,32);
   const raw=parseSafe(dec.decode(await crypto.subtle.decrypt({name:'AES-GCM',iv},key,buf.slice(32))));
   let data=raw,dy=null;
   if(magic==='NPN2'){
    if(!raw||raw.v!==2||!raw.beds||typeof raw.beds!=='object'||!raw.diary||typeof raw.diary!=='object')throw Error();
    data=raw.beds;dy=raw.diary;
    for(const [b,v] of Object.entries(dy.beds||{}))if(!bedIds.includes(b)||typeof v!=='string'||!okStore(v))throw Error();
    if(dy.archive!=null&&(typeof dy.archive!=='string'||!Array.isArray(parseSafe(dy.archive))))throw Error();
   }
   flush();const map={},skip=[];
   for(const [b,parts] of Object.entries(data)){
    if(!bedIds.includes(b)||!Array.isArray(parts)||parts.length!==3)throw Error();
    parts.forEach((v,i)=>{
     if(v===null)return;
     const x=parseSafe(v);
     if(typeof v!=='string'||!x||(i?!x.days:!x.f||!/^\d{4}-\d\d-\d\d$/.test(x.day)))throw Error();
    });
    if(bedBundle(b).some(Boolean))skip.push(b);else map[b]=parts;
   }
   const ids=Object.keys(map),note=skip.length?' Пропущены занятые койки '+skip.join(', ')+'.':'';
   if(!ids.length)return result('Свободных мест для восстановления нет.'+note);
   if(!confirm('Восстановить записи из доверенной копии отделения на койки '+ids.join(', ')+'?'+note))return;
   if(ids.some(b=>bedBundle(b).some(Boolean)))return result('Данные изменились. Повторите восстановление.');
   replaceBundles(map);carryLocal(today());
   // Дневники — только для восстановленных коек и только если своих записей там нет; архив дополняется.
   let nd=0,na=0;
   if(dy){
    for(const b of ids){const v=(dy.beds||{})[b];if(v&&!localStorage.getItem(diaryKey(b))){localStorage.setItem(diaryKey(b),v);nd++}}
    if(dy.archive){const mine=parseSafe(localStorage.getItem(DIARY_ARCH)||'[]'),id=a=>[a.archivedAt,a.card,a.name].join('|'),have=new Set(mine.map(id));
     const add=parseSafe(dy.archive).filter(a=>a&&typeof a==='object'&&!have.has(id(a)));na=add.length;
     if(na)localStorage.setItem(DIARY_ARCH,JSON.stringify(mine.concat(add).sort((x,y)=>String(y.archivedAt).localeCompare(String(x.archivedAt))).slice(0,200)))}
    if(dy.doctor&&!localStorage.getItem(DIARY_DOC))localStorage.setItem(DIARY_DOC,String(dy.doctor));
   }
   if(map[bedCur])bedOpen(bedCur,true);
   wardBeds();shiftRender();result('Восстановлено коек — '+ids.length+(dy?', дневников — '+nd+(na?', в архив дневников — '+na:''):'')+'.'+note);
  }catch{result('Не удалось восстановить. Проверьте файл, пароль и свободное место.')}
 };
 const peers=new Set();
 let pending=null,viewer=null;
 const clearRemote=()=>el('remote').replaceChildren();
 const status=t=>{
  const n=[...peers].filter(p=>p.approved).length;
  badge.hidden=!n;badge.textContent='Сводку видят · '+n+'  /  Управление';
  $('open-link').textContent=n?'Показ сводки · '+n:viewer?'Просмотр сводки':'Устройства и копия';
  msg(t+(n?' Подключено врачей — '+n+'.':''));
 };
 function stop(p,reason){
  if(!peers.delete(p))return;
  if(pending===p){pending=null;el('code').value=''}
  if(viewer===p){viewer=null;clearRemote()}
  clearTimeout(p.timer);clearInterval(p.tick);clearInterval(p.heartbeat);
  p.ws?.close();p.pc?.close();status(reason);
 }
 el('stop').onclick=()=>{for(const p of peers)stop(p,'Связь завершена.');el('code').value=''};
 window.addEventListener('pagehide',()=>el('stop').click());
 dialog.onclose=()=>{
  el('pass').value='';el('file').value='';result('');
  if(viewer)stop(viewer,'Просмотр завершён.');
  if(pending)stop(pending,'Подключение отменено.');
 };
 function showRemote(rows){
  const open=new Set([...el('remote').querySelectorAll('details[open]')].map(d=>d.dataset.b));
  clearRemote();
  for(const [b,x] of rows){
   const d=document.createElement('details'),title=document.createElement('summary');
   title.textContent='Койка '+b+' · '+(x.f.name||'—')+' · '+x.day;
   d.append(title);d.dataset.b=b;d.open=open.has(b);
   const line=t=>{const p=document.createElement('p');p.textContent=t;d.append(p)};
   line('№ '+(x.f.card||'—')+' · '+(x.f.weight||'—')+' г · ФПЖ '+(x.f.total||'—')+' мл/кг/сут · энтерально '+(x.f.enteral||'—')+' мл');
   if(x.pnMode==='off')line('Выбрано без ПП');
   for(const q of x.records||[])line([q.name,q.dose,q.route,q.schedule?.join(', '),q.state!=='ok'&&q.state!=='info'?'Проверить назначение':''].filter(Boolean).join(' · '));
   for(const v of x.inf||[])line([v.name,v.rate?v.rate+' мл/ч':'',v.hours?v.hours+' ч':''].filter(Boolean).join(' · '));
   el('remote').append(d);
  }
 }
 const lost='Связь прервана. Подключитесь заново.';
 function channel(p,ch){
  const end=()=>stop(p,lost);
  ch.onclose=ch.onerror=end;
  let previous='',at=Date.now(),chunk='',size=0;
  const pin=String(new DataView(bytes(4).buffer).getUint32(0)%1000000).padStart(6,'0');
  ch.onopen=()=>{
   if(!peers.has(p))return;
   p.opened=true;p.ws.close();clearInterval(p.heartbeat);
   if(!p.host){msg('Сверьте с врачом номер '+pin+'. Ожидается подтверждение.');ch.send(pin)}
  };
  ch.onmessage=e=>{
   if(!peers.has(p))return;
   try{
    if(p.host){
     if(p.approved||!/^\d{6}$/.test(e.data))return end();
     if(!confirm('На устройстве врача показан номер '+e.data+'? Разрешить этому врачу просмотр всех коек на срок до 8 часов?'))return stop(p,'Доступ отклонён.');
    }else{
     at=Date.now();
     if(e.data==='ping'){if(p.approved)status('Сводка · только просмотр · связь активна');return}
     if(e.data!=='end'){
      size+=e.data.byteLength;if(size>12*1024*1024)return end();
      chunk+=decStream.decode(e.data,{stream:true});return;
     }
     showRemote(parseSafe(chunk+decStream.decode()));chunk='';size=0;
     status('Сводка · только просмотр · связь активна');
    }
    if(p.approved)return;
    p.approved=true;pending=null;el('code').value='';clearTimeout(p.timer);
    p.timer=setTimeout(()=>stop(p,'Срок подключения истёк.'),8*3600000);
    if(!p.host){viewer=p;p.tick=setInterval(()=>{if(Date.now()-at>15000)end()},3000);status('Сводка · только просмотр · связь активна');return}
    const send=()=>{
     if(ch.readyState!=='open')return end();
     if(ch.bufferedAmount>0)return;
     try{
      // Только текущая сводка, без архива и без содержимого остальных полей.
      const rows=[];
      if(localStorage.getItem(moveJournal))return;
      for(const b of bedIds){
       const x=JSON.parse(localStorage.getItem(bedKey(b)));if(!x?.f)continue;
       const {name,card,weight,total,enteral}=x.f;
       rows.push([b,{day:x.day,f:{name,card,weight,total,enteral},pnMode:x.pnMode,records:x.records,inf:x.inf}]);
      }
      if(localStorage.getItem(moveJournal))return;
      const text=JSON.stringify(rows);
      if(previous===text){ch.send('ping');return}
      const data=enc.encode(text);
      for(let i=0;i<data.length;i+=12000)ch.send(data.slice(i,i+12000));
      ch.send('end');previous=text;
     }catch{end()}
    };
    status('Показ включён. Можно закрыть это окно, оставив приложение открытым.');
    p.tick=setInterval(send,2500);send();
   }catch{end()}
  };
  const decStream=new TextDecoder();ch.binaryType='arraybuffer';
 }
 const url='wss://qeqimipcmmitbqfvrdri.supabase.co/realtime/v1/websocket?apikey=sb_publishable_5cMyinx244v1ApijJbpMnA_9y7cja0a&vsn=1.0.0';
 async function pair(host){
  if(pending||viewer||(!host&&peers.size))return msg('Сначала завершите текущее подключение.');
  const code=host?hex(bytes(16)):el('code').value.toLowerCase().replace(/[\s-]/g,'');
  if(!/^[a-f0-9]{32}$/.test(code))return msg('Введите одноразовый код с основного компьютера.');
  const p={host};pending=p;peers.add(p);el('code').value='';status('Подключение…');
  const fail=()=>stop(p,'Нет подключения. Проверьте интернет, общую сеть и код. Можно использовать копию.');
  p.timer=setTimeout(fail,120000);
  try{
   if(host)flush();
   const topic='realtime:npn-'+hex(new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(code))));
   const key=await crypto.subtle.importKey('raw',unhex(code),'AES-GCM',false,['encrypt','decrypt']);
   if(!peers.has(p))return;
   const pc=p.pc=new RTCPeerConnection({iceServers:[]}),ws=p.ws=new WebSocket(url);
   let ref=0,signaled=false;
   const send=(event,payload,t=topic)=>ws.send(JSON.stringify({topic:t,event,payload,ref:String(++ref)}));
   const signal=async type=>{
    if(type==='offer')await pc.setLocalDescription(await pc.createOffer());
    else await pc.setLocalDescription(await pc.createAnswer());
    if(pc.iceGatheringState!=='complete')await new Promise(resolve=>{
     pc.onicegatheringstatechange=()=>{if(pc.iceGatheringState==='complete')resolve()};
     setTimeout(resolve,3000);
    });
    if(!peers.has(p))return;
    const iv=bytes(12);
    const encrypted=await crypto.subtle.encrypt({name:'AES-GCM',iv},key,enc.encode(pc.localDescription.sdp));
    send('broadcast',{type:'broadcast',event:'pair',payload:{iv:hex(iv),sdp:hex(new Uint8Array(encrypted))}});
   };
   pc.onconnectionstatechange=()=>{if(['failed','disconnected'].includes(pc.connectionState))fail()};
   if(host)pc.ondatachannel=e=>{if(p.channel)return e.channel.close();p.channel=true;channel(p,e.channel)};
   else channel(p,pc.createDataChannel('shift'));
   ws.onopen=()=>send('phx_join',{config:{broadcast:{ack:false,self:false},presence:{enabled:false,key:''},postgres_changes:[],private:false}});
   ws.onerror=fail;
   ws.onclose=()=>{if(!p.approved&&pc.connectionState!=='connected'&&!p.opened)fail()};
   ws.onmessage=async e=>{
    try{
     const m=JSON.parse(e.data);if(m.topic!==topic||!peers.has(p))return;
     if(m.event==='phx_reply'&&m.ref==='1'){
      if(m.payload?.status!=='ok')return fail();
      p.heartbeat=setInterval(()=>send('heartbeat',{},'phoenix'),20000);
      if(host){el('code').value=code;status('Код для одного врача действует 2 минуты. Передавайте лично.')}
      else await signal('offer');
     }else if(!signaled&&m.event==='broadcast'&&m.payload?.event==='pair'){
      const {iv,sdp}=m.payload.payload;if(!sdp||sdp.length>40000)return;
      const raw=await crypto.subtle.decrypt({name:'AES-GCM',iv:unhex(iv)},key,unhex(sdp));
      signaled=true;
      await pc.setRemoteDescription({type:host?'offer':'answer',sdp:dec.decode(raw)});
      if(host)await signal('answer');
     }
    }catch{fail()}
   };
  }catch{fail()}
 }
 el('host').onclick=()=>pair(true);el('join').onclick=()=>pair(false);
 el('copy').onclick=async()=>{el('code').select();try{await navigator.clipboard.writeText(el('code').value)}catch{msg('Скопируйте выделенный код вручную.')}};
})();
// Работа без интернета: после первого открытия страница хранится в браузере. При наличии сети всегда берётся свежая.
(()=>{
 const m=location.pathname.match(/^(.*\/neopn\/)(?:dnevnik\/)?(?:index\.html)?$/);
 if(!m||!('serviceWorker' in navigator)||typeof caches==='undefined')return;
 const page=location.pathname.replace(/index\.html$/,'');
 navigator.serviceWorker.register(m[1]+'sw.js').then(()=>caches.open('neopn-pages'))
  .then(c=>c.match(page).then(hit=>hit||c.add(page))).catch(()=>{});
 // Chrome и Edge без вопроса отмечают данные как постоянные, чтобы браузер не удалял их сам при нехватке места.
 if(/Chrom/.test(navigator.userAgent))navigator.storage?.persist?.().catch(()=>{});
})();
