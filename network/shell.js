'use strict';
const $=k=>document.getElementById(k),app=$('app'),roles={admin:'Администратор',doctor:'Врач',nurse:'Медсестра'};
let account,active=true,lastAction=Date.now(),display='app',passwordMode=false,resetId='',locked=false,nurseBusy=false;
const time=t=>new Date(t).toLocaleString('ru-RU',{timeZone:'Asia/Qyzylorda'});
function touch(){active=true;lastAction=Date.now()}
for(const e of ['keydown','pointerdown','input'])document.addEventListener(e,touch,true);
function status(t,problem=false){$('state').textContent=t;$('state').className=problem?'alert':''}
function action(text,fn){
 const b=document.createElement('button');b.type='button';b.textContent=text;b.onclick=()=>tryAction(fn);return b
}
function line(root,text,tag='div'){
 const d=document.createElement(tag);d.textContent=text;root.append(d);return d
}
function failure(msg,retry,review){
 locked=true;$('block').hidden=false;$('title').textContent='Операция остановлена';$('issue').textContent=msg;
 $('retry').hidden=!retry;$('review').hidden=!review;
 $('retry').onclick=()=>{unlock();retry()};
 $('review').onclick=()=>{unlock();review()};
 status('Проверьте сохранение',true)
}
function unlock(){locked=false;$('block').hidden=true}
$('reload').onclick=()=>{if(confirm('Открыть заново? Несохранённые правки будут потеряны.'))exit(true)};
async function api(route,data={}){
 let res;
 try{
  res=await fetch('/api/'+route,{method:'POST',signal:AbortSignal.timeout(12000),headers:{Authorization:'Bearer '+(account?.token||''),'Content-Type':'application/json'},body:JSON.stringify({...data,active})});
 }catch{throw Error('Связь с сервером потеряна. Сохранение не подтверждено.')}
 const out=await res.json();
 if(!res.ok){
  if(res.status===401&&account)expire();
  throw Object.assign(Error(out.error),{status:res.status})
 }
 return out
}
function expire(){account=null;window.leaving=true;location.replace('/')}
async function exit(force=false){
 if(!force&&net()?.pending()&&!confirm('Есть несохранённые правки. Выйти с потерей изменений?'))return;
 $('bar').hidden=app.hidden=$('panel').hidden=$('nurse').hidden=true;
 window.leaving=true;
 try{await api('logout')}finally{expire()}
}
function net(){return app.contentWindow?.network}
async function tryAction(fn){try{await fn()}catch(e){if(!locked)alert(e.message)}}
function password(){
 if(net()?.pending())return alert('Дождитесь сохранения изменений.');
 $('bar').hidden=app.hidden=$('panel').hidden=$('nurse').hidden=true;
 $('login').hidden=false;passwordMode=true;$('user').readOnly=true;
 $('passLabel').firstChild.textContent='Новый пароль от 12 символов';
 $('pw').autocomplete='new-password';$('pw').minLength=12;$('pw').focus();$('enter').textContent='Сменить пароль и войти заново'
}
$('login').onsubmit=async e=>{
 e.preventDefault();$('err').textContent='';$('enter').disabled=true;
 try{
  const pass=$('pw').value;$('pw').value='';
  if(passwordMode){await api('password',{password:pass});expire();return}
  account=await api('login',{login:$('user').value.trim(),password:pass});touch();
  if(account.reset){password();return}
  $('login').hidden=true;$('bar').hidden=false;
  $('import').parentElement.hidden=account.demo;
  $('who').textContent=(account.demo?'Демо · ':'Пилот · ')+account.login+' · '+roles[account.role];
  $('admin').hidden=account.role!=='admin';
  $('past').hidden=account.role==='nurse';
  if(account.role==='nurse'){
   $('publish').hidden=$('withdraw').hidden=$('list').hidden=true;switchTo('nurse');await rounds()
  }else{
   status('Загрузка коек…');
   const data=await api('sync',{known:{},changes:[],first:true});
   window.seed=data.rows;app.src='/ward';app.hidden=false;
  }
 }catch(e){if($('login').hidden)failure(e.message);else $('err').textContent=e.message}
 finally{$('enter').disabled=false}
};
function switchTo(target){
 display=target;app.hidden=target!=='app';$('panel').hidden=target!=='panel';$('nurse').hidden=target!=='nurse';
 $('admin').textContent=target==='panel'?'Карта':'Управление';$('list').textContent=target==='nurse'?'Карта':'Исполнение';
 $('publish').hidden=$('withdraw').hidden=target!=='app';
 if(target==='app')app.contentWindow.dispatchEvent(new Event('resize'))
}
$('list').onclick=()=>{if(display==='nurse')return switchTo('app');switchTo('nurse');rounds()};
$('admin').onclick=()=>{if(display==='panel')return switchTo('app');switchTo('panel');tryAction(manage)};
$('publish').onclick=()=>tryAction(()=>net().publish(true));
$('withdraw').onclick=()=>tryAction(()=>net().publish(false));
$('exit').onclick=()=>exit();$('change').onclick=password;
async function manage(){
 const data=await api('admin');
 $('users').replaceChildren();$('log').replaceChildren();
 for(const u of data.users){
  const d=line($('users'),u.login+' · '+roles[u.role]+(u.active?u.reset?' · ожидается смена пароля':'':' · отключён'));
  if(u.login===account.login)continue;
  if(u.active)d.append(action('Отключить',async()=>{
   if(!confirm('Закрыть сеансы и отключить '+u.login+'?'))return;
   await api('disable',{login:u.login});await manage()
  }));
  d.append(action(u.active?'Сбросить пароль':'Вернуть доступ',()=>{
   resetId=u.login;$('newId').value=u.login;$('role').value=u.role;
   $('addBtn').textContent='Задать временный пароль для '+u.login;$('temporary').focus()
  }))
 }
 const names={view:'Просмотр смены',login:'Вход',logout:'Выход',denied:'Отказ во входе',edit:'Изменение койки','edit-unpublish':'Изменение с отзывом',sign:'Передано',withdraw:'Отозвано',done:'Отметка',create:'Создан доступ',reset:'Сброс пароля',disable:'Отключён',import:'Перенос',password:'Смена пароля',backup:'Копия','backup-failed':'Ошибка резервного копирования'};
 for(const ev of data.events)line($('log'),[time(ev.stamp),ev.actor,names[ev.action]||ev.action,ev.detail].join(' · '))
}
$('newId').oninput=()=>{resetId='';$('addBtn').textContent='Добавить'};
$('add').onsubmit=e=>{
 e.preventDefault();tryAction(async()=>{
  const login=$('newId').value;
  if(resetId&&resetId!==login)return;
  await api(resetId?'reset':'create',{login,role:$('role').value,password:$('temporary').value});
  $('add').reset();$('newId').oninput();await manage()
 })
};
$('backup').onclick=()=>tryAction(async()=>{const r=await api('backup');alert('Копия проверена на сервере · '+r.name);await manage()});
$('import').onsubmit=e=>{
 e.preventDefault();tryAction(async()=>{
  const f=$('file').files[0],pw=$('secret').value;$('import').reset();
  if(!f||f.size>24*1024*1024)throw Error('Проверьте размер файла.');
  const b=new Uint8Array(await f.arrayBuffer()),decode=v=>new TextDecoder().decode(v);
  let data;
  try{
   if(decode(b.slice(0,4))!=='NPN1')throw Error();
   const raw=await crypto.subtle.importKey('raw',new TextEncoder().encode(pw),'PBKDF2',false,['deriveKey']);
   const k=await crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt:b.slice(4,20),iterations:600000},raw,{name:'AES-GCM',length:256},false,['decrypt']);
   data=JSON.parse(decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:b.slice(20,32)},k,b.slice(32))));
  }catch{throw Error('Проверьте файл и пароль.')}
  await net().transfer(data);await manage()
 })
};
$('past').ontoggle=()=>{if($('past').open)rounds()};
let shown='';
async function rounds(){
 if(nurseBusy||display!=='nurse'||locked||!account)return;
 nurseBusy=true;
 try{
  const beds=await api('nurse'),root=$('published');
  if(account.role==='nurse'){status('Обновлено · '+time(Date.now()));active=false}
  if($('past').open&&account.role!=='nurse'){
   const entries=await api('history');$('history').replaceChildren();
   for(const r of entries)line($('history'),[time(r.stamp),r.actor,'№ '+r.card,r.name,r.dose,r.route,'по плану '+r.slot].join(' · '))
  }
  const sig=JSON.stringify(beds);if(shown===sig)return;
  shown=sig;root.replaceChildren();if(!beds.length)line(root,'Нет переданных назначений на сегодня.');
  for(const x of beds){
   const box=line(root,'','article');
   line(box,'Койка '+x.id+' · '+x.name+' · № '+x.card,'h3');line(box,'Врач '+x.signed+' · '+time(x.stamp)+' · смена '+x.day+(x.admitTime?' · '+x.admitTime+'–09:00':''),'small');
   for(const r of x.rows){
    const d=line(box,[r.name,r.dose,r.route,r.prep,r.periodCount?r.periodCount+' введ. до 09:00':r.times?r.times+' раз/сут':''].filter(Boolean).join(' · '));
    for(const slot of r.slots){
     const l=line(d,slot.time||'Без времени');
     if(slot.done)line(l,'Отметка '+time(slot.done.stamp)+' · '+slot.done.actor+' · '+slot.done.previous,'small');
     else if(account.role==='nurse'&&slot.time)l.append(action('Отметить выполнение',async()=>{
      if(!confirm([x.name,'№ '+x.card,r.name,r.dose,r.route,slot.time,'Подтвердить уже выполненное введение?'].join(' · ')))return;
      try{await api('done',{id:x.id,rev:x.rev,hash:slot.hash})}finally{await rounds()}
     }))
    }
   }
  }
 }catch(e){$('published').replaceChildren();shown='';failure(e.message,rounds)}
 finally{nurseBusy=false}
}
window.bridge={api,touch,status,failure,unlocked:()=>!locked,polled:()=>active=false,login:()=>account?.login};
setInterval(()=>{
 if(!account)return;
 if(Date.now()-lastAction>=900000){exit(true);return}
 if(!passwordMode)rounds()
},3000);
window.addEventListener('beforeunload',e=>{if(!window.leaving&&account&&net()?.pending()){e.preventDefault();e.returnValue=''}});
window.addEventListener('pageshow',e=>{if(e.persisted)expire()});
