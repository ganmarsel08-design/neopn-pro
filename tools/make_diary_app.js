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

const shim = require('./storage_prefix.js')('neopn-dn:');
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
const end = html.lastIndexOf('</body>');
if (end < 0) throw Error('Нет </body>');
html = html.slice(0, end) + mark + '\n' + html.slice(end);
fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true });
fs.writeFileSync(out, html);
console.log('записан ' + out + ', ' + Buffer.byteLength(html) + ' байт');
