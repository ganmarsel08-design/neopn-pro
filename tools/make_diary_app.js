// Отдельная рабочая версия «NeoPN с Дневниками»: node tools/make_diary_app.js <выход.html>
// Берёт проверенную сборку NeoPN_Pro.html (с разделом «Дневники») без изменений кода и добавляет:
//  1) отдельное хранилище «neopn-dn:» (tools/storage_prefix.js): рабочая NeoPN на том же сайте остаётся
//     как есть — её карты здесь не видны и не меняются, а записи этой версии не видны в ней;
//  2) небольшую метку «С Дневниками» (на ПК под логотипом, на телефоне под заголовком), чтобы врач видел версию.
// Демо-детей и кнопки сброса здесь нет: версия для настоящей работы, данные — только в браузере устройства.
'use strict';
const fs = require('fs');
const path = require('path');
const out = process.argv[2];
if (!out) { console.error('Укажите файл: node tools/make_diary_app.js dnevnik/index.html'); process.exit(1); }
const src = fs.readFileSync(path.join(__dirname, '..', 'NeoPN_Pro.html'), 'utf8');
if (!src.includes('id="view-diary"')) throw Error('В сборке нет раздела «Дневники»');

const shim = require('./storage_prefix.js')('neopn-dn:', { rawRead: true });
const TIP = 'Отдельная версия NeoPN со встроенными Дневниками. Карты и записи хранятся отдельно от рабочей NeoPN.';
const mark = `<style>
.dn-mark{display:inline-block;background:#e7f5f3;color:#0d5f58;border:1px solid #9fd3c9;border-radius:999px;padding:2px 9px;
 font:600 11.5px/1.3 Inter,Arial,sans-serif;white-space:nowrap}
#side .dn-mark{margin-top:8px}
#topbar .dn-mark{display:none;margin-top:3px}
@media (max-width:979px){#topbar .dn-mark{display:inline-block}}
@media print{.dn-mark{display:none!important}}
</style>
<script>
(function(){
 function el(){var e=document.createElement('div');e.className='dn-mark noprint';e.title='${TIP}';e.textContent='С Дневниками · отдельные данные';return e}
 var side=document.querySelector('#side>.brand'),top=document.querySelector('#topbar .tt');
 if(side)side.appendChild(el());
 if(top){var t=el();t.textContent='С Дневниками';top.appendChild(t)}
})();
</script>`;

if (src.split('<script>').length !== 2) throw Error('Ожидался один <script> в сборке NeoPN');
let html = src.replace('<script>', () => shim + '\n<script>');
html = html.replace(/<title>[^<]*<\/title>/, '<title>NeoPN · с Дневниками</title><meta name="robots" content="noindex,nofollow">');
// Копия карт из рабочей NeoPN этого браузера: по просьбе врача, только в свободные койки, рабочая NeoPN не меняется.
// Плашка появляется сама, пока здесь нет ни одной карты, а в рабочей NeoPN они есть; позже — по адресу ?perenos.
const copyCards = `<div id="dn-copy" class="noprint" hidden><p id="dn-copy-t"></p>
 <div><button type="button" id="dn-copy-go">Скопировать</button> <button type="button" id="dn-copy-no">Не нужно</button></div></div>
<style>
#dn-copy{margin:0 0 14px;padding:12px 14px;border:1px solid #9fd3c9;background:#f0faf7;border-radius:14px;font:14px/1.4 Inter,Arial,sans-serif;color:#0d3b37}
#dn-copy p{margin:0 0 8px}#dn-copy button{border:1px solid #0d5f58;background:#fff;color:#0d5f58;border-radius:10px;padding:6px 14px;font:600 14px Inter,Arial,sans-serif;cursor:pointer}
#dn-copy #dn-copy-go{background:#0d5f58;color:#fff}
</style>
<script>
(function(){
 var R=window.NEOPN_RAW,box=document.getElementById('dn-copy');if(!R||!box||typeof bedIds==='undefined')return;
 var K=function(b){return ['neopn.bed.'+b,'neopn.days.'+b,'neopn.hist.'+b]};
 function ok(v){if(v===null)return true;try{var x=JSON.parse(v);return !!x&&typeof x==='object'}catch(e){return false}}
 var src=bedIds.filter(function(b){return K(b).some(function(k){return R.get(k)!==null})});
 var mine=bedIds.filter(function(b){return bedBundle(b).some(Boolean)});
 var asked=null;try{asked=localStorage.getItem('dn.copyAsked')}catch(e){}
 var manual=new URLSearchParams(location.search).has('perenos');
 if(!src.length){if(manual){box.hidden=false;document.getElementById('dn-copy-t').textContent='В рабочей NeoPN на этом устройстве карт нет.';document.getElementById('dn-copy-go').hidden=true;document.getElementById('dn-copy-no').textContent='Закрыть'}else return}
 else if(!manual&&(asked||mine.length))return;
 var free=src.filter(function(b){return mine.indexOf(b)<0}),busy=src.filter(function(b){return mine.indexOf(b)>=0});
 var t=document.getElementById('dn-copy-t');
 if(src.length)t.textContent='В рабочей NeoPN на этом устройстве есть карты: '+(src.length>1?'койки ':'койка ')+src.join(', ')+'. Скопировать их сюда, чтобы вести Дневники? Рабочая NeoPN не изменится.'+(busy.length>1?' Койки '+busy.join(', ')+' здесь уже заняты — они не копируются.':busy.length?' Койка '+busy[0]+' здесь уже занята — она не копируется.':'');
 if(src.length&&!free.length)document.getElementById('dn-copy-go').hidden=true;
 var top=document.getElementById('topbar');(top&&top.parentNode?top.parentNode.insertBefore(box,top.nextSibling):document.body.prepend(box));box.hidden=false;
 function done(){try{localStorage.setItem('dn.copyAsked','1')}catch(e){}box.hidden=true;if(manual)history.replaceState(null,'',location.pathname)}
 document.getElementById('dn-copy-no').onclick=done;
 document.getElementById('dn-copy-go').onclick=function(){
  try{
   if(typeof bedCur!=='undefined'&&bedCur){clearTimeout(bedT);bedSave()}
   var now=bedIds.filter(function(b){return bedBundle(b).some(Boolean)}),map={},n=0;
   free.forEach(function(b){if(now.indexOf(b)>=0)return;var parts=K(b).map(function(k){return R.get(k)});if(!parts.every(ok))throw Error('койка '+b+': данные не читаются');map[b]=parts;n++});
   if(!n)throw Error('свободных коек для копии нет');
   replaceBundles(map);
   for(var b in map)if(JSON.stringify(bedBundle(b))!==JSON.stringify(map[b]))throw Error('проверка копии не прошла');
   done();alert('Скопировано коек: '+n+'. Страница обновится.');location.reload();
  }catch(e){t.textContent='Не удалось скопировать: '+e.message+'. Рабочая NeoPN не изменена.'}
 };
})();
</script>`;

const end = html.lastIndexOf('</body>');
if (end < 0) throw Error('Нет </body>');
html = html.slice(0, end) + mark + '\n' + copyCards + '\n' + html.slice(end);
fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true });
fs.writeFileSync(out, html);
console.log('записан ' + out + ', ' + Buffer.byteLength(html) + ' байт');
