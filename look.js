'use strict';
/* Вид программы: «небо смены», время года и тёплые мелочи. Только украшение:
   ничего не считает для назначений, не печатается, ввод и печать не задерживает. */
const neoLook=(()=>{
 const LAT=42.9*Math.PI/180,LON=71.4; // Тараз
 const WINTER_FEST=['12-20','01-10'];
 // Верх, середина и горизонт неба, яркость звёзд.
 const SKY={
  night:['#0e2539','#152d52','#2c568a',1],
  dawn:['#13314a','#5a5785','#f2ab88',.25],
  day:['#114058','#1d6c8d','#83d3dd',0],
  dusk:['#192c4b','#694a7c','#f0906c',.2]
 };
 const hex=s=>[1,3,5].map(i=>parseInt(s.slice(i,i+2),16));
 const mix=(a,b,k)=>'#'+hex(a).map((v,i)=>Math.round(v+(hex(b)[i]-v)*k).toString(16).padStart(2,'0')).join('');
 // Восход и закат в минутах от полуночи по времени Казахстана (UTC+5). Точности в несколько минут для картинки достаточно.
 function sun(day){
  const n=Math.round((Date.parse(day+'T00:00Z')-Date.parse(day.slice(0,4)+'-01-01T00:00Z'))/864e5)+1;
  const tilt=-.4093*Math.cos(2*Math.PI*(n+10)/365),w=2*Math.PI*(n-81)/364;
  const noon=720+4*(75-LON)-(9.87*Math.sin(2*w)-7.53*Math.cos(w)-1.5*Math.sin(w));
  const half=4*180/Math.PI*Math.acos((Math.sin(-.0145)-Math.sin(LAT)*Math.sin(tilt))/(Math.cos(LAT)*Math.cos(tilt)));
  return {rise:Math.round(noon-half),set:Math.round(noon+half)};
 }
 // Небо на местное время вида 2026-12-22T21:00: цвета, звёзды и место солнца или луны.
 function at(iso){
  const {rise,set}=sun(iso.slice(0,10)),t=60*iso.slice(11,13)+ +iso.slice(14,16);
  const marks=[[-1,'night'],[rise-55,'night'],[rise,'dawn'],[rise+70,'day'],[set-70,'day'],[set,'dusk'],[set+55,'night'],[1441,'night']];
  const i=marks.findIndex(m=>m[0]>t),[t0,from]=marks[i-1],[t1,to]=marks[i],k=(t-t0)/(t1-t0);
  const a=SKY[from],b=SKY[to],up=t>=rise&&t<=set;
  const path=up?(t-rise)/(set-rise):((t-set+1440)%1440)/(1440-set+rise);
  return {name:k<.5?from:to,top:mix(a[0],b[0],k),mid:mix(a[1],b[1],k),low:mix(a[2],b[2],k),stars:+(a[3]+(b[3]-a[3])*k).toFixed(2),
   orb:up?'sun':'moon',path:+path.toFixed(3),height:+Math.sin(Math.PI*path).toFixed(3)};
 }
 const season=day=>['winter','spring','summer','autumn'][Math.floor(+day.slice(5,7)%12/3)];
 const festive=day=>{const d=day.slice(5);return d>=WINTER_FEST[0]||d<=WINTER_FEST[1]};
 // Веха массы: только в тот день, когда граница пройдена, и только по двум введённым взвешиваниям.
 function milestone(prev,now,birth){
  if(!(prev>0&&now>prev))return '';
  if(birth>0&&prev<birth&&now>=birth)return 'Набрана масса при рождении';
  const step=[2500,2000,1500,1000].find(g=>prev<g&&now>=g);
  return !step?'':step===1000?'Первый килограмм':step+' г';
 }
 // Плавная линия без выбросов: между точками она не выходит за измеренные значения.
 function curve(p){
  const n=p.length,m=[],s=[];
  for(let i=0;i<n-1;i++)s.push((p[i+1][1]-p[i][1])/(p[i+1][0]-p[i][0]));
  for(let i=0;i<n;i++)m.push(!i?s[0]:i===n-1?s[n-2]:s[i-1]*s[i]<=0?0:2*s[i-1]*s[i]/(s[i-1]+s[i]));
  const r=v=>+v.toFixed(2);
  return 'M'+r(p[0][0])+' '+r(p[0][1])+p.slice(1).map(([x,y],i)=>{
   const h=(x-p[i][0])/3;return 'C'+[p[i][0]+h,p[i][1]+m[i]*h,x-h,y-m[i+1]*h,x,y].map(r).join(' ');
  }).join('');
 }
 const local=()=>new Date(Date.now()+5*3600000).toISOString().slice(0,16);
 function paint(){
  const iso=local(),s=at(iso),root=document.documentElement.style,b=document.body.dataset,day=iso.slice(0,10);
  for(const [k,v] of Object.entries({top:s.top,mid:s.mid,low:s.low,glow:hex(s.low).join(' '),edge:mix(s.mid,s.low,.45),stars:s.stars,path:s.path,height:s.height}))root.setProperty('--sky-'+k,v);
  b.sky=s.name;b.orb=s.orb;b.season=season(day);b.fest=festive(day)?'on':'off';
 }
 // Дыхательная поддержка на рисунке: слои лежат поверх ребёнка, видимый выбирает data-resp у .cot.
 // Гофра — три линии по одному пути: контур, цвет, рёбра.
 const hose=(d,c,w=3.4)=>'<path d="'+d+'" stroke="#0b3a52" stroke-width="'+(w+1.1)+'"/><path d="'+d+'" stroke="'+c+'" stroke-width="'+w+'"/><path d="'+d+'" stroke="#0b3a52" stroke-opacity=".38" stroke-width="'+w+'" stroke-dasharray=".7 1.5" stroke-linecap="butt"/>';
 const hat='<path d="M107.5 80.5Q113 72.6 122 72.4Q143.6 73 144.6 95Q144 109 133.5 115.4Q128.4 103 121.6 94.6Q115 86.6 107.5 80.5Z" fill="url(#respHat)"/><path d="M107.5 80.5Q115 86.6 121.6 94.6Q128.4 103 133.5 115.4" fill="none" stroke="#e9fffb" stroke-width="2.6" stroke-linecap="round"/><path d="M118 75.5Q131 84 138.5 104M126.5 74.5Q137 82 142.3 96" fill="none" stroke="#fff" stroke-opacity=".28" stroke-width="1.2"/>';
 const wave=(cls,period,cell)=>'<path class="signal resp-wave '+cls+'" stroke="#00ddeb" d="M37 47'+cell.repeat(Math.ceil(172/period))+'"/>';
 const respScene='<defs><linearGradient id="respHat" x2=".8" y2="1"><stop stop-color="#8fd8ff"/><stop offset=".55" stop-color="#4fa9e6"/><stop offset="1" stop-color="#2b6fb8"/></linearGradient></defs>'+
 '<g class="resp-o2" fill="none" stroke-linecap="round"><path d="M98.6 96.8Q108 100.5 116 99.5Q124 98.5 127 92" stroke="#1f8fb0" stroke-width="2"/><path d="M98.6 96.8Q108 100.5 116 99.5Q124 98.5 127 92" stroke="#a9f3ff" stroke-width="1.1"/><path d="M97 94.8L99.6 95.6" stroke="#1f8fb0" stroke-width="2.2"/><rect x="108" y="97.5" width="5.5" height="4.6" rx="1.2" transform="rotate(4 110 99)" fill="#c9f0fb" stroke="#4d9cbb" stroke-width=".5"/></g>'+
 '<g class="resp-cpap" fill="none" stroke-linecap="round" stroke-linejoin="round">'+hat+
  '<path d="M113.5 85.8L100.5 90.6M127 101.8L101 97.4" stroke="#2b6fb8" stroke-width="2.3"/><path d="M113.5 85.8L100.5 90.6M127 101.8L101 97.4" stroke="#d9f1ff" stroke-width="1.2"/>'+
  hose('M95.2 92.5Q92.5 77 103 69Q111 63 112 56V-26','#bfeaff')+hose('M96.6 91Q97 80.5 107 73Q117.5 66 118.5 56V-26','#7cc8f5')+
  '<path d="M101.2 90L96 90.6Q92.6 94.2 95.8 98L101 98.6Q102.6 94 101.2 90Z" fill="#e8fbff" stroke="#1c6f9c" stroke-width="1.1"/><path d="M98.6 92.2Q97.2 94.4 98.6 96.4" stroke="#6cc4e4" stroke-width="1"/></g>'+
 '<g class="resp-ivl" fill="none" stroke-linecap="round" stroke-linejoin="round">'+
  hose('M91.8 87Q88 74 97 66Q102 61.5 102.5 56V-26','#8ed4ff')+hose('M93.6 86.4Q92.5 77 101 70Q109.5 64 110 56V-26','#f2f7fb')+
  '<path d="M100.6 100.2Q95.5 97 93.4 89.5" stroke="#0b3a52" stroke-width="3.4"/><path d="M100.6 100.2Q95.5 97 93.4 89.5" stroke="#dff8ff" stroke-width="2.2"/>'+
  '<path d="M89.2 85L96 83.8L95.4 90.2L92.2 91Z" fill="#2f8fd6" stroke="#0b3a52" stroke-width=".8"/>'+
  '<path d="M99.6 97.4Q106 100.6 114.5 99.6" stroke="#4d9cbb" stroke-width="4.6"/><path d="M99.6 97.4Q106 100.6 114.5 99.6" stroke="#c9f0fb" stroke-width="3.6"/><path d="M103.5 98.2l.6 2.2M107.5 99l.3 2.2M111.5 98.8l0 2.2" stroke="#7fc3da" stroke-width=".6"/>'+
  '<path d="M99.9 100.4L97.4 97.8" stroke="#0b3a52" stroke-width="3.6"/><path d="M99.9 100.4L97.4 97.8" stroke="#dff8ff" stroke-width="2.3"/>'+
  '</g>';
 // Кривая на мониторе: период делит 65 — на столько сдвигается линия за один проход анимации.
 const respWaves=wave('w-cpap',32.5,'c5 0 6-7 11-7s7 7 12 7h9.5')+wave('w-ivl',21.666,'h7.666c.8-6 1.3-8 2.8-8h5.4c1 0 1.4 8 2.8 8h3')+wave('w-hfo',3.25,'q.8125-8 1.625-4t1.625 4');
 // Фототерапия: лампа под крышкой кувеза, синий свет, защита глаз.
 const photoLamp='<g class="neo-photo"><defs><linearGradient id="photoBeam" x2="0" y2="1"><stop stop-color="#8fb8ff" stop-opacity=".75"/><stop offset=".4" stop-color="#4f93ff" stop-opacity=".44"/><stop offset="1" stop-color="#3f86ff" stop-opacity=".42"/></linearGradient></defs><path d="M58 59H122L152 104V122.6H28V104Z" fill="url(#photoBeam)"/><rect x="58" y="55.6" width="64" height="4.6" rx="2.3" fill="#eef2ff" stroke="#5f82ff" stroke-width="1.2"/></g>';
 const eyeShield='<g class="neo-photo" stroke-linecap="round"><path d="M106 88.6Q124 84.5 142.6 90" fill="none" stroke="#2b5fa8" stroke-width="4.4"/><path d="M106 88.6Q124 84.5 142.6 90" fill="none" stroke="#dcebff" stroke-width="3.2"/><path d="M104.4 87.6Q105.4 84.6 109.6 84.8L114.6 85.2Q118.6 86 118.2 90.2Q117.6 95 112.6 95.2Q105.6 95.2 104.4 87.6Z" fill="#f4f9ff" stroke="#2b5fa8" stroke-width="1.1"/></g>';
 // Размер ребёнка по массе: длина тела растёт как кубический корень из массы; 3500 г — во весь рисунок. Массы нет — обычный.
 const size=g=>g>=300&&g<=8000?+Math.min(1,Math.max(.5,Math.cbrt(g/3500))).toFixed(3):1;
 // Кувез для схемы зала: тот же рисунок без градиентов и движения, мелкие детали крупнее.
 const tube=(d,c)=>'<path d="'+d+'" stroke="#0b3a52" stroke-width="6.4"/><path d="'+d+'" stroke="'+c+'" stroke-width="4.4"/>';
 const KIT={
  o2:'<path d="M98.6 96.8Q108 101 117 99.5Q127 97 130 84V-60" stroke="#1f8fb0" stroke-width="3.2"/><path d="M98.6 96.8Q108 101 117 99.5Q127 97 130 84V-60" stroke="#a9f3ff" stroke-width="1.7"/>',
  cpap:hat.replace('url(#respHat)','#4fa9e6')+tube('M97 92Q94 78 104 70Q111 65 112 54V-60','#a9dcff')+'<path d="M101.2 90L96 90.6Q92.6 94.2 95.8 98L101 98.6Q102.6 94 101.2 90Z" fill="#e8fbff" stroke="#1c6f9c" stroke-width="1.6"/>',
  ivl:tube('M91.8 87Q87 74 96 66Q101 61 101.5 54V-60','#8ed4ff')+tube('M94 86.4Q93.4 78 102 70.6Q110.5 64.5 111 54V-60','#f2f7fb')+'<path d="M100.6 100.2Q95.5 97 93.4 89.5" stroke="#0b3a52" stroke-width="5"/><path d="M100.6 100.2Q95.5 97 93.4 89.5" stroke="#dff8ff" stroke-width="3.2"/>'
 };
 const cot=(kind,baby,photo)=>'<svg class="pl-art" viewBox="6 50 168 114" focusable="false" aria-hidden="true"><g clip-path="url(#planGlass)"><use href="#neo-icon"/>'+
  (baby?'<g class="pl-baby" style="transform:scale('+baby+')"><use href="#neo-baby"/>'+(photo?eyeShield.replace('class="neo-photo"',''):'')+(KIT[kind==='hfo'?'ivl':kind]?'<g fill="none" stroke-linecap="round" stroke-linejoin="round">'+KIT[kind==='hfo'?'ivl':kind]+'</g>':'')+'</g>':'')+
  (photo?'<path d="M52 56H128L156 106V124H24V106Z" fill="#3f86ff" fill-opacity=".42"/><rect x="52" y="53" width="76" height="6" rx="3" fill="#eef2ff" stroke="#5f82ff" stroke-width="1.4"/>':'')+'</g></svg>';
 const cotGlass='<svg class="pl-defs" width="0" height="0" aria-hidden="true"><clipPath id="planGlass"><path d="M42 53H138Q146 53 151 58L163 71Q168 76 168 91V124Q172 134 166 137Q162 160 139 160H40Q18 160 14 137Q8 135 12 124V89Q12 78 18 70L29 58Q34 53 42 53Z"/></clipPath></svg>';
 // Режим из дневника → что нарисовать. Нет данных или дышит сам — рисунок прежний.
 const RESP={o2:'o2',hfnc:'o2',cpap:'cpap',bipap:'cpap',nippv:'cpap',ivl:'ivl',simv:'ivl',acv:'ivl',vg:'ivl',hfo:'hfo'};
 // Запись дневника и дата начала ИВЛ из карты: верим более поздней; в один день — записи, у неё есть время.
 function support(entry,ivl){
  if(ivl&&!(entry&&entry.mode&&entry.at.slice(0,10)>=ivl))return {kind:'ivl',from:ivl};
  return {kind:entry&&RESP[entry.mode]||'',at:entry?.at||'',mode:entry?.mode||''};
 }
 // Полоска неба над временем записи: ночь, рассвет, день, закат видны без подписи.
 const ribbon=(day,from,to)=>{const c=h=>at(day+'T'+h).low;return 'linear-gradient(90deg,'+c(from)+','+c(to)+')'};
 function start(){
  const flakes=Array.from({length:14},(_,i)=>'<i style="--x:'+(i*37%100)+'%;--d:'+(9+i*7%8)+'s;--w:-'+(i*13%17)+'s;--s:'+(2+i%3)+'px"></i>').join('');
  const sky='<span class="sky" aria-hidden="true"><span class="sky-stars"></span><span class="sky-orb"></span><span class="sky-fall">'+flakes+'</span></span>';
  const side=$('side');
  side.querySelector('.cot').insertAdjacentHTML('afterbegin',sky);
  side.insertAdjacentHTML('afterbegin','<span class="sky-bar" aria-hidden="true"><span class="sky-stars"></span><span class="sky-orb"></span></span>');
  const bulbs=[[41,20],[56,24],[72,23],[90,19],[108,23],[124,24],[139,20]];
  side.querySelector('.cot svg').insertAdjacentHTML('beforeend','<g class="neo-lights"><path d="M32 16Q60 32 90 18Q120 32 148 16" fill="none" stroke="#3f9c84" stroke-width="1.5"/>'+
   bulbs.map(([x,y],i)=>'<circle cx="'+x+'" cy="'+(y+2.6)+'" r="5.4" fill="'+['#ffd479','#ff8f8f','#8fe3ff'][i%3]+'" fill-opacity=".28"/><circle cx="'+x+'" cy="'+(y+2.6)+'" r="2.6" fill="'+['#ffe09a','#ffa3a3','#a9ebff'][i%3]+'"/>').join('')+'</g>');
  const art=side.querySelector('.cot svg');
  art.querySelector('.neo-baby').insertAdjacentHTML('beforeend',eyeShield+respScene);
  art.querySelector('.neo-ports').insertAdjacentHTML('beforebegin',photoLamp);
  art.querySelectorAll('.signal')[1].classList.add('w-own');
  art.querySelector('.w-own').insertAdjacentHTML('afterend',respWaves);
  paint();setInterval(paint,120000);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)paint()});
  // Мягкое появление — только при смене ребёнка, дня или раздела, а не при каждом вводе цифры.
  let seen='',timer;
  const fresh=()=>{
   const key=[document.body.dataset.pane,$('bed').value,bedView].join('|');
   if(key===seen)return;seen=key;
   document.body.classList.add('fresh');clearTimeout(timer);timer=setTimeout(()=>document.body.classList.remove('fresh'),900);
  };
  const watch=new MutationObserver(fresh);
  watch.observe(document.body,{attributes:true,attributeFilter:['data-pane']});
  watch.observe($('np-id'),{childList:true});
 }
 return {support,cot,cotGlass,size,sun,at,ribbon,season,festive,milestone,curve,local,start};
})();
if (typeof module !== 'undefined') module.exports = { neoLook };
