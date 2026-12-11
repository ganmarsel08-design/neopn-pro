'use strict';
// Версионный набор NeoPN-synthetic-50-v1.3.3: строится из набора v1.3.2 (docs/synthetic-v1.3.2); исходные наборы, эталоны и проверки не меняются.
// Дописываются случаи SYN-V133-* по заключению ChatGPT к независимому аудиту (11.12.2026): только предупреждения и валидация.
// Запуск: node tools/synthetic/make_v133_set.js <набор-v1.3.2.json> <новый.json>
const fs = require('node:fs');
const [src, dst] = process.argv.slice(2);
const d = JSON.parse(fs.readFileSync(src, 'utf8'));
d.metadata.target = 'drug-module-research-v1.3.3 (исследовательская версия, clinicalReady:false)';
d.metadata.derivedFrom = 'NeoPN-synthetic-50-v1.3.2.json; существующие случаи, входы, эталоны и проверки без изменений';
d.metadata.notes = (d.metadata.notes || []).concat(['Версионный набор v1.3.3: добавлены SYN-V133-01…04 (порог измеримого объёма инотропов F6, примечание о ручных электролитах в первые сутки AUD-12, строгая проверка «+ дней» и ГВ). Предупреждения о СУГ > 12 и рефидинг-синдроме (pn-checks.js) требуют результата расчёта ПП и проверяются в test-v133.js, не здесь.']);
const N = (id, title, module, fn, args, checks) => ({ id, section: 'v1.3.3', title, clinical_context: 'Синтетические данные; проверка предупреждений и валидации v1.3.3 (заключение ChatGPT к аудиту).', source: 'department', expected_kind: 'block', control_calculation: 'Ожидание из заключения к аудиту; не клиническая рекомендация.', calls: [{ module, function: fn, args, checks }] });
const demo = { date: '2026-12-09', name: 'Тестовая', card: 'Э-403', bd: '2026-12-08', ga: 30, bw: 1600, weight: 1530, weightG: 1530, birthWeightG: 1600, dol: 1, total: 150, enteralMl: 46, milk: 'Гр.молоко', access: 'central', na: 2, k: 1, mlNa: 3 };
d.cases.push(
  N('SYN-V133-01', 'AUD-03b: допамин 4 %, масса 0,4 кг — набор 0,072 мл меньше измеримого 0,1 мл: рецепт не выдаётся', 'inotropes.js', 'inoPrep', [{ $lookup: 'INO', id: 'dopa' }, 0.4], [{ path: 'blocked', op: 'contains', value: 'измерим' }, { path: 'drugMl', op: 'absent' }]),
  N('SYN-V133-02', 'AUD-03b: допамин 4 %, масса 1 кг — набор 0,18 мл измерим: расчёт прежний', 'inotropes.js', 'inoPrep', [{ $lookup: 'INO', id: 'dopa' }, 1.0], [{ path: 'drugMl', op: 'approx', value: 0.18, absoluteTolerance: 1e-9 }, { path: 'blocked', op: 'absent' }]),
  N('SYN-V133-03', 'AUD-12: первые сутки, NaCl назначен вручную 3 мл — примечание называет только не назначенный KCl', 'core.js', 'calculate', [demo], [{ path: 'clinicalReady', op: 'eq', value: false }, { path: 'ml.na', op: 'eq', value: 3 }, { path: 'notes', op: 'contains', value: 'Не назначены: KCl.' }]),
  N('SYN-V133-04', 'AUD-21: «+ дней» 7 при ГВ 30 — ошибка ввода', 'pn-checks.js', 'uiGaErrors', ['30', '7'], [{ path: '0', op: 'contains', value: '0–6' }]),
);
fs.writeFileSync(dst, JSON.stringify(d, null, 2));
console.log('случаев ' + d.cases.length);
