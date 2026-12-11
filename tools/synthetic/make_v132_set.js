'use strict';
// Версионный набор NeoPN-synthetic-50-v1.3.2: строится из набора v1.3 (docs/synthetic-v1.3), исходные наборы не меняются.
// Во ВХОДЫ случаев добавляются только явные значения новых обязательных полей v1.3.2 (эталоны и проверки не меняются, не подгоняются);
// дописываются новые случаи SYN-V132-* по замечаниям независимого аудита (11.12.2026).
// Запуск: node tools/synthetic/make_v132_set.js <набор-v1.3.json> <новый.json>
const fs = require('node:fs');
const [src, dst] = process.argv.slice(2);
const d = JSON.parse(fs.readFileSync(src, 'utf8'));
const add = (o, f) => { for (const k of Object.keys(f)) if (!(k in o)) o[k] = f[k]; return o; };
const log = [];
for (const c of d.cases) for (const call of c.calls) {
  if (call.module !== 'stage5.js') continue;
  const f = call.function, id = call.args[0], hasDose = typeof call.args[1] === 'number', a = hasDose ? call.args[2] : call.args[1];
  if (!a || typeof a !== 'object') continue;
  const pt = f === 's5Prep' ? a.patient : a, before = JSON.stringify(call.args);
  if (id === 'vitalip') add(pt, { eggSoyPeanutAllergy: false, severeLipidDisorder: false, shock: false });
  if (id === 'ivig') add(pt, { igaDeficiencyAntibodies: false });
  if (JSON.stringify(call.args) !== before) log.push(c.id);
}
d.metadata.target = 'drug-module-research-v1.3.2 (исследовательская версия, clinicalReady:false)';
d.metadata.derivedFrom = 'NeoPN-synthetic-50-v1.3.json; эталоны и проверки без изменений; во входы добавлены явные значения новых обязательных полей v1.3.2';
d.metadata.notes = (d.metadata.notes || []).concat(['Версионный набор v1.3.2: во входы Виталипида и Иммунорела добавлены только новые обязательные поля со значением false; значения не подгонялись под результат. Новые случаи SYN-V132-* проверяют защитные блокировки по независимому аудиту.']);
const N = (id, title, module, fn, args, checks) => ({ id, section: 'v1.3.2', title, clinical_context: 'Синтетические данные; проверка защитной блокировки v1.3.2 (независимый аудит).', source: 'anmf', expected_kind: 'block', control_calculation: 'Ожидание из замечаний независимого аудита; не клиническая рекомендация.', calls: [{ module, function: fn, args, checks: [{ path: 'clinicalReady', op: 'eq', value: false }].concat(checks) }] });
const G = (o) => ({ kg: 0.9, gaW: 28, gaD: 0, pnaD: 1, indication: 'sepsis', hypothermia: false, cox: false, renal: 'normal', concurrentAminoglycoside: false, ...o });
const IBU = (o) => ({ kg: 1.2, gaW: 28, gaD: 0, pnaD: 0, hsPda: true, urineMlKgH: 2, creatinine: 80, urea: 6, thrombocytopenia: false, bleeding: false, nec: false, severeInfection: false, ductDependentChd: false, pulmHtn: false, severeJaundice: false, courseNumber: 2, courseDay: 1, ageHoursAtStart: 10, pdaReassessed: true, ...o });
const VL = (o) => ({ kg: 1.0, gaW: 28, gaD: 0, pnaD: 2, lipidEmulsionPrescribed: true, hypervitaminosis: false, hypersensitivity: false, eggSoyPeanutAllergy: false, severeLipidDisorder: false, shock: false, ...o });
d.cases.push(
  N('SYN-V132-01', 'AUD-01 (P0): гентамицин, ПМВ 28+0, лечебная гипотермия — интервал не укорачивается 48 → 36 ч: блок', 'antibiotics.js', 'abxPlan', ['genta', G({ hypothermia: true })], [{ path: 'schemes.anmf.status', op: 'eq', value: 'blocked' }, { path: 'schemes.anmf.reason', op: 'contains', value: 'G18' }]),
  N('SYN-V132-02', 'AUD-06: ТЛМ гентамицина — остаточная «перед 1-й дозой»: неверный ввод', 'antibiotics.js', 'abxTdm', ['genta', { patient: G({ pnaD: 3 }), type: 'trough', typeConfirmed: true, value: 1.0, doseNumber: 1, doseNumberKind: 'upcoming', infusionEnd: '2026-12-10T08:30', sampleTime: '2026-12-11T07:30', nextDoseTime: '2026-12-11T08:00' }], [{ path: 'status', op: 'eq', value: 'invalid' }]),
  N('SYN-V132-03', 'AUD-03: магний 24 раза в сутки — блок суточной суммы', 'electrolytes.js', 'elyPrep', ['mg', { patient: { kg: 3, gaW: 30, gaD: 0, pnaD: 3, scenario: 'correction', indication: 'hypomagnesaemia', heartBlock: false, myocardialDamage: false, renalImpairment: false }, scheme: 'anmf', mmol: 0.45, finalVolumeMl: 10, infusionMin: 30, timesPerDay: 24, prevMmolKg24h: 0, product: { saltMgMl: 493, form: 'heptahydrate', fromInstruction: true }, dailyFluidLimitMl: 400, otherInfusionsMlDay: 100 }], [{ path: 'blocked', op: 'contains', value: 'G20' }]),
  N('SYN-V132-04', 'AUD-07: ибупрофен, курс №2 в 10 ч жизни — невозможная хронология: блок', 'stage3.js', 's3Plan', ['ibu', IBU({})], [{ path: 'schemes.anmf.status', op: 'eq', value: 'blocked' }, { path: 'schemes.anmf.reason', op: 'contains', value: 'G21' }]),
  N('SYN-V132-05', 'AUD-08: Виталипид — объём без подтверждения продукта и формы не выдаётся', 'stage5.js', 's5Prep', ['vitalip', 4, { patient: VL({}), scheme: 'anmf' }], [{ path: 'blocked', op: 'contains', value: 'G22' }]),
  N('SYN-V132-06', 'AUD-09: Виталипид при аллергии на белок яиц, сои или арахиса — противопоказание', 'stage5.js', 's5Plan', ['vitalip', VL({ eggSoyPeanutAllergy: true })], [{ path: 'schemes.anmf.status', op: 'eq', value: 'contraindicated' }, { path: 'schemes.kz.status', op: 'eq', value: 'contraindicated' }]),
  N('SYN-V132-07', 'AUD-16: Иммунорел при дефиците IgA с антителами — противопоказание', 'stage5.js', 's5Plan', ['ivig', { kg: 1.2, gaW: 28, gaD: 0, pnaD: 1, consentObtained: true, ivigIndicationConfirmed: true, doseNumber: 1, givenGKg24h: 0, priorAnaphylaxis: false, igaDeficiencyAntibodies: true }], [{ path: 'schemes.kz.status', op: 'eq', value: 'contraindicated' }]),
);
fs.writeFileSync(dst, JSON.stringify(d, null, 2));
console.log('случаев ' + d.cases.length + '; входы дополнены в: ' + [...new Set(log)].join(', '));
