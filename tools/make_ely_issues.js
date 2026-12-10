'use strict';
// Реестр спорных мест и неподтверждённых данных этапа 4 → docs/ely-issues-register.md/.csv. Запуск: node tools/make_ely_issues.js [папка]
const fs = require('node:fs'), path = require('node:path');
const { ELY_NAMES, ELY_IDS, ELY_ISSUES, ELY_CHECKED_ON } = require('../electrolytes');
const out = process.argv[2] || path.join(__dirname, '..', 'docs');
fs.mkdirSync(out, { recursive: true });
const name = (d) => (d === 'все' ? 'все препараты' : d.split('/').map((x) => ELY_NAMES[x]).join(' / '));
const q = (v) => '"' + String(v).replace(/"/g, '""') + '"';
fs.writeFileSync(path.join(out, 'ely-issues-register.csv'), '﻿' + [['id', 'препарат', 'вид', 'описание', 'решение врача/фармацевта'].map(q).join(';')].concat(ELY_ISSUES.map((i) => [i.id, name(i.drug), i.kind, i.text, ''].map(q).join(';'))).join('\n') + '\n');
let md = `# Этап 4 (электролиты и растворы): реестр спорных мест и неподтверждённых данных (E01–E18)\n\nСверка с источниками: ${ELY_CHECKED_ON}. Калькулятор ничего из перечисленного не решает: на спорных строках показывает варианты и причину, мл не считает без подтверждённой формы и концентрации. Колонка «решение» заполняется врачом или фармацевтом.\n\nЗаписей: **${ELY_ISSUES.length}**.\n\n`;
const groups = [...new Set(ELY_IDS.concat(ELY_ISSUES.map((i) => i.drug)))];
for (const d of groups) {
  const L = ELY_ISSUES.filter((i) => i.drug === d); if (!L.length) continue;
  md += `## ${name(d)}\n\n| № | Вид | Описание |\n|---|---|---|\n` + L.map((i) => `| ${i.id} | ${i.kind} | ${i.text.replace(/\|/g, '/')} |`).join('\n') + '\n\n';
}
fs.writeFileSync(path.join(out, 'ely-issues-register.md'), md);
console.log('ely-issues: ' + ELY_ISSUES.length + ' записей → ' + out);
