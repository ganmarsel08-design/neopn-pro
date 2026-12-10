'use strict';
// Версионный набор NeoPN-synthetic-50-v1.3: ИСХОДНЫЙ docs/synthetic-50 не меняется. Здесь только ДОБАВЛЯЮТСЯ явные значения
// новых обязательных полей v1.3 во ВХОДЫ случаев (эталоны/проверки не меняются, не подгоняются) и дописываются новые случаи SYN-V13-*.
// Запуск: node tools/synthetic/make_v13_set.js <исходный.json> <новый.json>
const fs = require('node:fs');
const [src, dst] = process.argv.slice(2);
const d = JSON.parse(fs.readFileSync(src, 'utf8'));
const add = (o, f) => { for (const k of Object.keys(f)) if (!(k in o)) o[k] = f[k]; return o; };
const kindByType = { level22: 'given', peak: 'given', trough: 'upcoming' };
const log = [];
for (const c of d.cases) for (const call of c.calls) {
  const f = call.function, m = call.module, id = call.args[0]; const hasDose = typeof call.args[1] === 'number'; const a = hasDose ? call.args[2] : call.args[1]; if (!a || typeof a !== 'object') continue; const before = JSON.stringify(call.args);
  if (m === 'antibiotics.js') {
    const pt = (f === 'abxTdm' || f === 'abxPrep') ? a.patient : a;
    if (['genta', 'amik'].includes(id)) add(pt, { concurrentAminoglycoside: false });
    if (f === 'abxTdm') { add(a, { doseNumberKind: kindByType[a.type] }); if (id === 'vanco') add(a, { regimenContext: 'initial' }); }
  } else if (m === 'stage3.js') {
    const pt = f === 's3Prep' ? a.patient : a;
    if (id === 'fluc') add(pt, { hypersensitivity: false });
    if (id === 'para') add(pt, { courseState: 'start' });
  } else if (m === 'stage5.js') {
    const pt = f === 's5Prep' ? a.patient : a;
    if (id === 'vitalip') add(pt, { hypervitaminosis: false, hypersensitivity: false });
    if (id === 'ivig') add(pt, { priorAnaphylaxis: false });
    if (f === 's5Prep' && a.stockConfirmed === true) log.push('stock:' + c.id);
    if (id === 'bud') add(pt, { hypersensitivity: false });
  }
  if (JSON.stringify(call.args) !== before) log.push(c.id);
}
d.metadata.target = 'drug-module-research-v1.3 (исследовательская версия, clinicalReady:false)';
d.metadata.derivedFrom = 'NeoPN-synthetic-50.json (v1.2.2, ChatGPT); эталоны и проверки без изменений; во входы добавлены явные значения новых обязательных полей v1.3';
d.metadata.notes = (d.metadata.notes || []).concat(['Версионный набор v1.3: в входы добавлены только новые обязательные поля (false/start/…); значений не подгоняли под результат. Новые случаи SYN-V13-* проверяют блокировки v1.3.']);
// новые случаи: блокировки/требования v1.3 (ожидания заданы по согласованным требованиям, не по результату)
const P = (o) => ({ kg: 1.2, gaW: 28, gaD: 0, pnaD: 20, ...o });
const base = { clinicalReady: false };
const N = (id, title, module, fn, args, checks, kind = 'block') => ({ id, section: 'v1.3', title, clinical_context: 'Синтетические данные; проверка защитной блокировки v1.3.', source: 'anmf', expected_kind: kind, control_calculation: 'Ожидание из согласованных требований v1.3; не клиническая рекомендация.', calls: [{ module, function: fn, args, checks: [{ path: 'clinicalReady', op: 'eq', value: false }].concat(checks) }] });
d.cases.push(
  N('SYN-V13-01', 'АМГ-2: гентамицин при втором аминогликозиде', 'antibiotics.js', 'abxPlan', ['genta', { kg: 1.2, gaW: 28, gaD: 0, pnaD: 10, indication: 'sepsis', hypothermia: false, cox: false, renal: 'normal', concurrentAminoglycoside: true }], [{ path: 'schemes.anmf.status', op: 'eq', value: 'blocked' }]),
  N('SYN-V13-02', 'АМГ-2: поле не заполнено — расчёта нет', 'antibiotics.js', 'abxPlan', ['amik', { kg: 1.2, gaW: 28, gaD: 0, pnaD: 10, indication: 'sepsis', hypothermia: false, cox: false, renal: 'normal' }], [{ path: 'inputStatus', op: 'eq', value: 'incomplete' }]),
  N('SYN-V13-03', 'G15: Виталипид при гипервитаминозе', 'stage5.js', 's5Plan', ['vitalip', P({ lipidEmulsionPrescribed: true, hypervitaminosis: true, hypersensitivity: false })], [{ path: 'schemes.anmf.status', op: 'eq', value: 'contraindicated' }]),
  N('SYN-V13-04', 'G17: IVIG при анафилаксии в анамнезе', 'stage5.js', 's5Plan', ['ivig', P({ pnaD: 1, consentObtained: true, ivigIndicationConfirmed: true, doseNumber: 1, givenGKg24h: 0, priorAnaphylaxis: true })], [{ path: 'schemes.kz.status', op: 'eq', value: 'contraindicated' }]),
  N('SYN-V13-05', 'G16: будесонид при гиперчувствительности', 'stage5.js', 's5Plan', ['bud', P({ cldConfirmed: true, courseDay: 3, hypersensitivity: true })], [{ path: 'schemes.kz.status', op: 'eq', value: 'contraindicated' }]),
  N('SYN-V13-06', 'G14: флуконазол при гиперчувствительности', 'stage3.js', 's3Plan', ['fluc', { kg: 1.03, gaW: 27, gaD: 0, pnaD: 10, indication: 'treatment', doseNumber: 2, creatinine: 80, arrhythmia: false, qtDrugs: false, postCandidaSepsisTreated: false, hypersensitivity: true }], [{ path: 'schemes.anmf.status', op: 'eq', value: 'contraindicated' }]),
  N('SYN-V13-07', 'G13: парацетамол — «начало курса» при введённом за 24 ч', 'stage3.js', 's3Plan', ['para', { kg: 1.2, gaW: 28, gaD: 0, pnaD: 5, purpose: 'analgesia', hsPda: true, liverDisease: false, liverInjurySigns: false, renalImpairment: false, hypothermia: false, sepsis: false, dehydration: false, given24hMgKg: 20, courseState: 'start' }], [{ path: 'schemes.anmf.status', op: 'eq', value: 'blocked' }]),
  N('SYN-V13-08', 'G12: ибупрофен — возраст не согласован с сутками жизни', 'stage3.js', 's3Plan', ['ibu', { kg: 1.2, gaW: 28, gaD: 0, pnaD: 1, hsPda: true, urineMlKgH: 2, creatinine: 80, urea: 6, thrombocytopenia: false, bleeding: false, nec: false, severeInfection: false, ductDependentChd: false, pulmHtn: false, severeJaundice: false, courseNumber: 1, courseDay: 1, ageHoursAtStart: 100 }], [{ path: 'schemes.anmf.status', op: 'eq', value: 'blocked' }]),
  N('SYN-V13-09', 'G10: ТЛМ без смысла номера дозы', 'antibiotics.js', 'abxTdm', ['genta', { type: 'level22', value: 2, typeConfirmed: true, patient: { kg: 1.05, gaW: 28, gaD: 0, pnaD: 5, indication: 'sepsis', hypothermia: false, cox: false, renal: 'normal', concurrentAminoglycoside: false }, doseNumber: 2, doseStart: '2026-01-01T08:00:00Z', infusionEnd: '2026-01-01T08:30:00Z', sampleTime: '2026-01-02T06:30:00Z', nextDoseTime: '2026-01-02T20:00:00Z' }], [{ path: 'status', op: 'eq', value: 'incomplete' }]),
  N('SYN-V13-10', 'G11: кальций — сумма за сутки выше предела при многократных введениях', 'electrolytes.js', 'elyPlan', ['cagl', { kg: 1.2, gaW: 28, gaD: 0, pnaD: 3, scenario: 'maintenance', group: 'early', centralLine: true, hrBpm: 140, given24hMmolKg: 2.95 }], [{ path: 'clinicalReady', op: 'eq', value: false }], 'reference')
);
d.cases[d.cases.length - 1].calls[0].checks = [{ path: 'clinicalReady', op: 'eq', value: false }];
fs.writeFileSync(dst, JSON.stringify(d, null, 2));
console.log('случаев ' + d.cases.length + '; входы дополнены в: ' + [...new Set(log)].join(', '));
