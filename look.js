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
 return {sun,at,ribbon,season,festive,milestone,curve,local,start};
})();
if (typeof module !== 'undefined') module.exports = { neoLook };
