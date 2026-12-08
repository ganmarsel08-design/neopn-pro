'use strict';
// NeoPN v0.2 — independent arithmetic engine, not a validated medical device.
// Inspired by neo-pro src/app.js go/bo/Do, reviewed 2026-12-07. No auto-prescribing.
const VERSION='0.2.0';
const IONS=['Ca','Na','K','Mg','P'];
const EPS=1e-8;
function girTimeline(weightKg, infusions) {
  if (!Number.isFinite(weightKg) || weightKg <= 0 || !Array.isArray(infusions)) return null;
  const points = new Set([0, 24]), rows = [];
  for (const row of infusions) {
    if (!row || typeof row !== 'object' || Array.isArray(row)) return null;
    const {rate, glucose, start, hours} = row;
    if (![rate, glucose, start, hours].every(Number.isFinite) ||
        rate < 0 || glucose < 0 || glucose > 100 || start < 0 ||
        hours < 0 || start + hours > 24 || (rate > 0 && hours === 0)) return null;
    const end = start + hours;
    if (hours > 0 && end <= start) return null;
    const gir = rate * glucose * 10 / (weightKg * 60);
    if (!Number.isFinite(gir)) return null;
    points.add(start); points.add(end);
    rows.push({start, end, gir});
  }
  const times = [...points].sort((a,b)=>a-b), segments = [];
  let peak = 0, area = 0;
  for (let i=1; i<times.length; i++) {
    const start=times[i-1], end=times[i];
    const gir=rows.reduce((sum,r)=>sum+(r.start<=start && r.end>=end ? r.gir : 0),0);
    area += gir*(end-start);
    peak = Math.max(peak,gir);
    segments.push({start,end,gir});
  }
  if (!Number.isFinite(area) || !Number.isFinite(peak)) return null;
  return {peak, average:area/24, segments};
}

function calculate(d){
 const errors=[], warnings=[], blocks=[];
 const invalid=label=>({version:VERSION,errors:[label],warnings,blocks,clinicalReady:false});
 const record=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
 if(!record(d))return invalid('Некорректный объект расчёта.');
 if(!Array.isArray(d.infusions)||!d.infusions.every(record))return invalid('Инфузии: требуется явный массив корректных записей.');
 if(!Array.isArray(d.electrolytes)||!d.electrolytes.every(record))return invalid('Электролиты: требуется массив корректных записей.');
 const n=(v,label,min=0,max=Infinity)=>{if((typeof v!=='number'&&typeof v!=='string')||(typeof v==='string'&&!/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(v.trim()))||!Number.isFinite(Number(v))||Number(v)<min||Number(v)>max){errors.push(label+': некорректное или отсутствующее значение');return NaN}return Number(v)};
 const w=n(d.weight,'Масса, г',1)/1000, day=n(d.day,'Возраст, полных суток',0), fluid=n(d.fluid,'Жидкость',EPS), enteral=n(d.enteral,'Энтеральный объём'), other=n(d.other,'Прочая жидкость без глюкозы'), h=n(d.hours,'Время основного раствора',EPS,24), lh=n(d.lipidHours,'Время липидов',EPS,24), g=n(d.glucose,'Концентрация глюкозы',EPS,100), target=n(d.gir,'Целевой среднесуточный GIR'), aa=n(d.aa,'Аминокислоты в/в'), ac=n(d.aaConc,'Концентрация аминокислот',EPS,100), ld=n(d.lipid,'Липиды в/в');
 if(!Number.isInteger(day))errors.push('Возраст: целое число полных суток.');
 const policy=d.policy??'all';if(!['all','kz_trophic'].includes(policy))errors.push('Неизвестный режим водного баланса.');
 const ga=n(d.ga,'Гестация, недели',20,45);
 const access=d.access??'unknown';if(!['peripheral','central','unknown'].includes(access))errors.push('Неизвестный тип доступа.');
 const rows=Array.isArray(d.electrolytes)?d.electrolytes:[];
 if(rows.length!==IONS.length||IONS.some(i=>rows.filter(x=>x.name===i).length!==1))errors.push('Каждый электролит Ca, Na, K, Mg, P должен быть задан ровно один раз.');
 const items=rows.map(e=>{const dose=n(e.dose,e.name+' — доза'), c=dose===0?null:n(e.conc,e.name+' — ммоль/мл',EPS);const volume=dose===0?0:dose*w/c;return {name:e.name,dose,conc:c,volume,mmol:dose*w}});
 const meds=(Array.isArray(d.infusions)?d.infusions:[]).map((m,i)=>{const rate=n(m.rate,'Инфузия '+(i+1)+' — скорость'), hours=n(m.hours,'Инфузия '+(i+1)+' — время',0,24), conc=n(m.glucose,'Инфузия '+(i+1)+' — глюкоза',0,100);if(rate>0&&hours===0)errors.push('Инфузия '+(i+1)+': положительная скорость при нулевом времени');return {name:m.name||'Инфузия '+(i+1),rate,hours,conc,volume:rate*hours,grams:rate*hours*conc/100,activeGIR:rate*conc*10/(w*60)}});
 if(errors.length)return {version:VERSION,errors,warnings,blocks,clinicalReady:false};
 // The optional protocol exception is explicitly selected, never silent.
 const total=w*fluid, trophicExcluded=policy==='kz_trophic'&&ga<37&&enteral/w<25?enteral:0, countedEnteral=enteral-trophicExcluded;
 const aaV=aa*w*100/ac, lipV=ld*w/0.2, medV=meds.reduce((s,m)=>s+m.volume,0), medG=meds.reduce((s,m)=>s+m.grams,0), elecV=items.reduce((s,m)=>s+m.volume,0), fixed=countedEnteral+other+aaV+lipV+medV+elecV, glucoseV=total-fixed;
 if(!Number.isFinite(glucoseV)||glucoseV< -EPS)return {version:VERSION,errors:['Недостаточно жидкости: фиксированные объёмы превышают бюджет.'],warnings,blocks,clinicalReady:false,total,fixed,deficit:fixed-total};
 const gv=Math.max(0,glucoseV), main=gv+aaV+elecV, grams=gv*g/100, gir=(grams+medG)*1000/(w*1440), mainGIR=grams*1000/(w*h*60), lipRate=lipV/lh, requiredGrams=target*w*1.44-medG, requiredConc=gv>0&&requiredGrams>=0?requiredGrams*100/gv:null;
 const peakUpper=mainGIR+meds.reduce((s,m)=>s+m.activeGIR,0);
 // Optional explicit schedule; legacy callers retain only the conservative upper bound.
 const scheduled=d.mainStart!==undefined||d.infusions.some(m=>m.start!==undefined);
 let timeline=null;
 if(scheduled){
   const start=n(d.mainStart,'Начало основного раствора',0,24);
   const schedule=meds.map((m,i)=>({rate:m.rate,glucose:m.conc,hours:m.hours,start:n(d.infusions[i].start,'Начало инфузии '+(i+1),0,24)}));
   timeline=girTimeline(w,[{rate:gv/h,glucose:g,start,hours:h},...schedule]);
   if(errors.length||!timeline)return invalid('Некорректное или неполное расписание GIR.');
 }
 const actual=enteral+other+medV+lipV+main, budgetActual=actual-trophicExcluded;
 const get=i=>items.find(e=>e.name===i).dose;
 if(trophicExcluded>0)warnings.push('Явно выбран режим КП РК: трофический объём исключён из расчётного бюджета, но включён в фактическое поступление.');
 if(main>0&&get('Ca')===0)blocks.push('Кальций не назначен: по локальной практике требуется решение врача.');
 if(Math.abs(gir-target)>0.05)blocks.push('Среднесуточный GIR отличается от целевого. Концентрация и дозы не меняются автоматически.');
 if(requiredGrams<0)blocks.push('Другие инфузии уже превышают целевой среднесуточный GIR.');
 if(ld>3+EPS||lipRate/w>0.75+EPS)blocks.push('Превышен справочный предел SMOFlipid по инструкции США: 3 г/кг/сут или 0,75 мл/кг/ч. Локальная инструкция не подтверждена.');
 if(ga<37&&aa>3.5||ga>=37&&aa>3)blocks.push('Доза аминокислот выше справочного предела КП РК.');
 if(day<3&&['Na','K','Mg'].some(i=>get(i)>0))warnings.push('Ранние Na/K/Mg: сверить диурез, лабораторные данные и индивидуальные показания.');
 if(get('Ca')>0&&get('P')>0)blocks.push('Ca + P: физико-химическая совместимость не подтверждена.');
 if(day<3&&get('P')===0&&main>0)warnings.push('Оценить необходимость раннего фосфата, особенно у глубоконедоношенных.');
 const mainConc=main>0?grams*100/main:null;
 if(access==='unknown'&&main>0)blocks.push('Тип венозного доступа не указан.');
 if(access==='peripheral'&&mainConc>12.5)blocks.push('Глюкоза в основном растворе выше 12,5% для периферического доступа (КП РК).');
 // Do not imply validated osmolality: sodium/phosphate carriers and formulation unknown.
 if(main>0)blocks.push('Осмолярность и совместимость конкретной смеси не валидированы.');
 warnings.push('Электролиты из лекарственных растворителей и сопутствующие ионы солей не учтены. Не считать результат полным электролитным балансом.');
 if(!timeline)warnings.push('Верхняя оценка GIR предполагает одновременное введение всех глюкозосодержащих инфузий; расписание не задано.');
 warnings.push('Энергия рассчитана только по известным в/в макронутриентам (3,4 ккал/г глюкозы, 4 ккал/г АК, 2 ккал/мл SMOFlipid); не полный калораж и не формула КП РК.');
 const vals=[total,actual,gv,main,gir,mainGIR,peakUpper,lipRate,aaV,lipV,medV,elecV,grams,medG,actual/w,main/h,lipRate/w,(grams+medG)*3.4+aa*w*4+lipV*2,...items.flatMap(e=>[e.volume,e.mmol]),...meds.flatMap(m=>[m.volume,m.grams,m.activeGIR])];
 if(vals.some(v=>!Number.isFinite(v)))return {version:VERSION,errors:['Числовое переполнение.'],warnings,blocks,clinicalReady:false};
 return {version:VERSION,errors,warnings,blocks,clinicalReady:false,total,actual,actualKg:actual/w,trophicExcluded,countedEnteral,enteral,other,aaV,lipV,medV,elecV,gv,main,mainRate:main/h,lipRate,lipRateKg:lipRate/w,grams:grams+medG,mainGrams:grams,medG,gir,mainGIR,peakUpper,peakActual:timeline?timeline.peak:null,girTimeline:timeline,mainConc,requiredConc,aa,ld,w,h,lh,day,ga,items,meds,balance:total-budgetActual,kcal:(grams+medG)*3.4+aa*w*4+lipV*2};
}
// Verified transcription of only the phase-I fluid table (KZ 185, table 3).
// Read-only reference, no default doses; phase and birth weight must be explicit.
function phaseIFluid({birthWeight,ga,dayOfLife}){
 if(!Number.isFinite(birthWeight)||birthWeight<=0||!Number.isFinite(ga)||ga<20||ga>45||!Number.isInteger(dayOfLife)||dayOfLife<1||dayOfLife>5)return null;
 const rows=[[[40,60],[50,70],[60,80],[60,100],[100,140]],[[60,80],[80,100],[100,120],[120,140],[140,160]],[[70,90],[90,110],[110,130],[130,150],[160,180]],[[80,100],[100,120],[120,140],[140,160],[160,180]]];
 return rows[ga>=37?0:birthWeight>1500?1:birthWeight>=1000?2:3][dayOfLife-1].slice();
}
if(typeof module!=='undefined')module.exports={calculate,phaseIFluid,VERSION};
