// Демонстрационная сборка NeoPN с дневниками: node tools/make_demo.js <выход.html>
// Берёт проверенную сборку NeoPN_Pro.html без изменений и добавляет:
//  1) изоляцию хранения: все ключи localStorage получают префикс «neopn-demo:», поэтому демо на том же сайте
//     не читает и не меняет записи рабочей NeoPN; события хранения рабочей страницы демо не принимает;
//     подключение устройств (сеть) в демо отключено;
//  2) плашку «ДЕМО · вымышленные данные» с кнопкой сброса;
//  3) трёх вымышленных детей с назначениями, расчётом ПП и дневниками — через функции самой NeoPN.
// Реальных данных пациентов здесь нет и быть не должно.
'use strict';
const fs = require('fs');
const path = require('path');
const out = process.argv[2];
if (!out) { console.error('Укажите файл: node tools/make_demo.js demo/index.html'); process.exit(1); }
const src = fs.readFileSync(path.join(__dirname, '..', 'NeoPN_Pro.html'), 'utf8');

const shim = `<script>
/* ДЕМО NeoPN: отдельное хранилище. Ключи рабочей NeoPN (neopn.*) из демо недоступны. */
(function(){
 var P='neopn-demo:',S=Storage.prototype,g=S.getItem,s=S.setItem,r=S.removeItem,ls=null;
 try{ls=window.localStorage}catch(e){}
 function k(t,x){return t===ls?P+String(x):x}
 S.getItem=function(x){return g.call(this,k(this,x))};
 S.setItem=function(x,v){return s.call(this,k(this,x),v)};
 S.removeItem=function(x){return r.call(this,k(this,x))};
 S.clear=function(){if(this!==ls)return;for(var i=this.length-1;i>=0;i--){var x=S.key.call(this,i);if(x&&x.indexOf(P)===0)r.call(this,x)}};
 window.addEventListener('storage',function(e){e.stopImmediatePropagation()},true);
 var off=function(){throw new Error('В демо подключение устройств отключено')};
 window.RTCPeerConnection=off;window.WebSocket=off;
 window.NEOPN_DEMO=true;
})();
</script>`;

const badge = `<div id="demo-badge" class="noprint" role="note"><span>ДЕМО<span class="demo-long"> · вымышленные дети · данные только в этом браузере, отдельно от рабочей NeoPN</span></span>
 <button type="button" id="demo-reset" title="Сбросить демо">Сбросить<span class="demo-long"> демо</span></button></div>
<style>
#demo-badge{position:fixed;bottom:10px;right:12px;z-index:9999;background:#fff4d6;color:#6b4b00;border:1px solid #e9c46a;
 border-radius:999px;padding:4px 6px 4px 12px;font:600 12px/1.3 Inter,Arial,sans-serif;box-shadow:0 2px 8px rgba(0,0,0,.08);display:flex;gap:8px;align-items:center;max-width:calc(100vw - 16px)}
#demo-badge button{border:1px solid #e9c46a;background:#fff;color:#6b4b00;border-radius:999px;padding:2px 10px;font:inherit;cursor:pointer;white-space:nowrap}
@media (max-width:979px){#demo-badge{position:absolute;top:calc(6px + env(safe-area-inset-top));bottom:auto;right:auto;left:50%;transform:translateX(-50%);font-size:11px;padding:2px 3px 2px 9px;gap:5px}#demo-badge button{padding:1px 7px}.demo-long{display:none}}
@media print{#demo-badge{display:none}}
</style>`;

// Посев: выполняется один раз (до сброса) после запуска NeoPN.
const seed = `<script>
(function(){
 var VER='1';
 function q(){try{return localStorage.getItem('demo.seeded')}catch(e){return null}}
 document.getElementById('demo-reset').onclick=function(){
  if(!confirm('Удалить все демонстрационные записи и создать вымышленных детей заново?'))return;
  localStorage.clear();location.reload();
 };
 if(q()===VER)return;
 try{
  var T=today(),D=function(n){return addDate(T,-n)};
  var sh=NeoDiary.currentSlot(NeoDiary.nowIso()).shift,prev=addDate(sh,-1);
  var R0='респираторных нарушений с ДН {dn} степени',R1='незрелости органов и систем',R2='гипоксического поражения ЦНС',R3='синдрома угнетения ЦНС',R4='гипербилирубинемии';
  var kids=[
   {b:'3',f:{name:'Демо Арман',card:'ДЕМО-001',bd:D(6),ga:29,gad:2,bw:1240,weight:1190,total:140,enteral:30,access:'central'},naz:['ampi','genta','caf'],
    pt:{sex:'м',bt:'04:20',dx:['rds','iui_risk']},
    days:[
     [prev,'08:30',true,{sev:'тяжелое',dyn:'стабильное',reasons:[R0,R1],dn:'II',env:'kuvez',resp:{mode:'cpap',fio2:'35',map:'6',flow:'8'},
       vit:{t:'36,7',rr:'58',hr:'156',bp:'54/30',spo2:'91'},hemo:['гемодинамика стабильная без инотропной поддержки'],
       exam:{skin:['кожные покровы бледно-розовые'],abd:['живот мягкий']},neuro:['ребенок в сознании','мышечная гипотония'],
       urine:{ml:'70',h:'12',q:['свободный']},stool:{n:'1',q:['стул переходный']},given:true,
       plan:['мониторинг показателей гемодинамики (ЧСС, АД, Sat)','контроль КОС, электролитов']}],
     [sh,'08:30',true,{sev:'тяжелое',dyn:'с положительной динамикой',reasons:[R0,R1],dn:'I',env:'kuvez',resp:{mode:'cpap',fio2:'28',map:'5',flow:'8'},
       vit:{t:'36,8',rr:'52',hr:'150',bp:'58/32',spo2:'94'},hemo:['гемодинамика стабильная без инотропной поддержки'],
       exam:{skin:['кожные покровы розовые'],abd:['живот мягкий','доступен поверхностной и глубокой пальпации']},neuro:['ребенок в сознании','мышечная гипотония'],
       urine:{ml:'74',h:'12',q:['свободный']},stool:{n:'1',q:['стул переходный']},given:true,useDynamics:true,
       plan:['мониторинг показателей гемодинамики (ЧСС, АД, Sat)','контроль КОС, электролитов','контроль глюкозы крови']}],
     [sh,'12:00',false,{sev:'тяжелое',dyn:'стабильное',reasons:[R0,R1],dn:'I',resp:{mode:'cpap',fio2:'25',map:'5',flow:'8'},vit:{rr:'50',hr:'148',spo2:'95'}}]
    ],
    docs:[{kind:'surfactant',at:D(6)+'T05:10',d:{method:'INSURE',drug:'Куросурф',dose:'200',fio2:'45',whyQ:['нарастание дыхательной недостаточности на CPAP']}}]},
   {b:'10',f:{name:'Демо Айым',card:'ДЕМО-002',bd:D(2),ga:34,gad:1,bw:2100,weight:2050,total:100,enteral:90,access:'peripheral'},naz:[],
    pt:{sex:'ж',bt:'11:05',dx:['ttn','jaundice']},
    days:[[sh,'08:30',true,{sev:'средней тяжести',dyn:'с положительной динамикой',reasons:[R1,R4],env:'kuvez',resp:{mode:'none'},
       vit:{t:'36,9',rr:'46',hr:'142',bp:'62/36',spo2:'97'},exam:{skin:['кожные покровы иктеричные']},neuro:['ребенок в сознании'],
       urine:{ml:'90',h:'12'},stool:{n:'2',q:['стул желтый, кашицеобразный']},given:true,plan:['контроль диуреза']}]]},
   {b:'16',f:{name:'Демо Тимур',card:'ДЕМО-003',bd:D(1),ga:39,gad:0,bw:3350,weight:3300,total:60,enteral:0,access:'central'},naz:['ampi','genta','phenob'],
    pt:{sex:'м',bt:'02:30',dx:['asphyxia','hie']},
    days:[[sh,'08:30',false,{sev:'крайне тяжелое',dyn:'без динамики',reasons:[R2,R3],dn:'II',env:'ors',resp:{mode:'simv',fio2:'30',pip:'18',peep:'5',map:'9',rate:'40',ti:'0,35'},
       vit:{t:'36,0',hr:'128',bp:'48/26',spo2:'96'},hemo:['гемодинамика стабильная на фоне инотропной терапии'],neuro:['угнетен','на фоне седации']}]]}
  ];
  for(var i=0;i<kids.length;i++){
   var c=kids[i];
   $('bed').value=c.b;bedOpen(c.b);
   for(var k in c.f)$(k).value=c.f[k];
   autoDol();
   c.naz.forEach(function(n){var e=document.querySelector('[data-naz='+n+']');if(e)e.checked=true});
   render();bedSave();
   DY.b=c.b;dyLoad();var s=DY.store;s.pt=c.pt;
   c.days.forEach(function(x){
    var e=NeoDiary.makeEntry(x[0],x[1]);e.card=s.card;e.f=x[3];if(!e.f.pnMode)e.f.pnMode=+c.f.enteral>0?'partial':'full';s.entries.push(e);
    DY.shift=x[0];DY.sel={type:'entry',id:e.id};e.text=dyCompose(e);if(x[2])NeoDiary.confirm(e,'Демо-врач');
   });
   (c.docs||[]).forEach(function(x){
    var d={id:NeoDiary.uid(),kind:x.kind,at:x.at,d:x.d,text:'',manual:false,status:'draft',versions:[],card:s.card};s.docs.push(d);
    DY.sel={type:'doc',id:d.id};d.text=dyCompose(d);NeoDiary.confirm(d,'Демо-врач');
   });
   dyPut(c.b,s);DY.sel=null;DY.shift='';
  }
  localStorage.setItem('neopn.diary.doctor','Демо-врач');
  localStorage.setItem('demo.seeded',VER);
  $('bed').value='3';bedOpen('3');show('diary');
 }catch(e){var b=document.getElementById('demo-badge');if(b)b.insertAdjacentText('beforeend',' · не удалось создать демо-данные: '+e.message)}
})();
</script>`;

if (src.split('<script>').length !== 2) throw Error('Ожидался один <script> в сборке NeoPN');
let html = src.replace('<script>', () => shim + '\n<script>');
html = html.replace(/<title>[^<]*<\/title>/, '<title>NeoPN · демо дневников (вымышленные данные)</title><meta name="robots" content="noindex,nofollow">');
const end = html.lastIndexOf('</body>');
if (end < 0) throw Error('Нет </body>');
html = html.slice(0, end) + badge + '\n' + seed + '\n' + html.slice(end);
fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true });
fs.writeFileSync(out, html);
console.log('записан ' + out + ', ' + Buffer.byteLength(html) + ' байт');
