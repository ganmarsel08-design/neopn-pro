'use strict';
// Реестр препаратов и матрица проверки схем → docs/drug-registry.md и docs/drug-registry.csv. Запуск: node tools/make_drug_registry.js [папка]
const fs = require('node:fs'), path = require('node:path');
const { DRUGS, DRUG_MISSING, drugRegistry, drugStatus, DRUG_LOCAL_STATUS } = require('../drugs');
const out = process.argv[2] || path.join(__dirname, '..', 'docs');
fs.mkdirSync(out, { recursive: true });
const RU = { checked: 'проверено', pending: 'не проверено', nodata: 'в источниках дозы нет' };
const reg = drugRegistry();
const q = (v) => '"' + String(v ?? '').replace(/"/g, '""') + '"';
const csv = ['id;группа;препарат;торговое;форма;схема;источник;статус схемы;концентрация не подтверждена'.split(';').map(q).join(';')]
  .concat(reg.map((r) => [r.id, r.group, r.name, r.trade, r.form, { kz: 'протокол РК', intl: 'международная', local: 'локальная ОРИТН', none: 'нет схем' }[r.scheme], r.src, RU[r.status] || r.status, r.concBlocked ? 'да' : 'нет'].map(q).join(';')));
fs.writeFileSync(path.join(out, 'drug-registry.csv'), '﻿' + csv.join('\n') + '\n');

let md = '# Реестр препаратов и матрица проверки\n\nИсследовательский справочник, `clinicalReady: false`. Независимой проверки нет ни у одной схемы.\n\n';
md += `Карточек в справочнике: **${DRUGS.length}**. Строк реестра (схем): **${reg.length}**. Не в перечне, но нужны: **${DRUG_MISSING.length}**.\n\n`;
md += '## Матрица по препаратам\n\n| Препарат | Группа | РК | Международные | Локальная ОРИТН | Инструкция | Объём в мл | Что согласовать |\n|---|---|---|---|---|---|---|---|\n';
for (const d of DRUGS) {
  const s = drugStatus(d), blocked = (d.conc || []).some((c) => c.ok !== true), hasConc = (d.conc || []).length > 0;
  md += `| ${d.n} | ${d.g} | ${RU[s.kz]} | ${RU[s.intl]} | ${DRUG_LOCAL_STATUS_FOR(d.id)} | ${s.label === 'checked' ? 'подтверждено' : 'не подтверждено'} | ${!hasConc ? 'не считается (нет концентрации)' : blocked ? 'заблокирован' : 'считается'} | ${s.agree.length} |\n`;
}
function DRUG_LOCAL_STATUS_FOR(id) { return reg.some((r) => r.id === id && r.scheme === 'local') ? DRUG_LOCAL_STATUS : 'схема не передана'; }
md += '\n## Не в перечне ОРИТН, нужны неонатальной реанимации\n\nНазвания только. Форма, концентрация, дозы и схемы не внесены; сначала отделение подтверждает, что используется.\n\n| Препарат | Группа | Кто указал |\n|---|---|---|\n';
for (const m of DRUG_MISSING) md += `| ${m.n} | ${m.g} | ${m.who} |\n`;
fs.writeFileSync(path.join(out, 'drug-registry.md'), md);
console.log(`drug-registry: ${DRUGS.length} карточек, ${reg.length} схем, ${DRUG_MISSING.length} недостающих → ${out}`);
