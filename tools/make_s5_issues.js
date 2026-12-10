'use strict';
// Реестр спорных мест этапа 5 → docs/s5-issues-register.md/.csv. Запуск: node tools/make_s5_issues.js [папка]
const fs = require('node:fs'), path = require('node:path');
const { S5_NAMES, S5_IDS, S5_ISSUES, S5_CHECKED_ON } = require('../stage5');
const out = process.argv[2] || path.join(__dirname, '..', 'docs');
fs.mkdirSync(out, { recursive: true });
const name = (d) => (d === 'все' ? 'все препараты' : d.split('/').map((x) => S5_NAMES[x] || x).join(' / '));
const q = (v) => '"' + String(v).replace(/"/g, '""') + '"';
fs.writeFileSync(path.join(out, 's5-issues-register.csv'), '﻿' + [['id', 'препарат', 'вид', 'описание', 'решение врача/фармацевта'].map(q).join(';')].concat(S5_ISSUES.map((i) => [i.id, name(i.drug), i.kind, i.text, ''].map(q).join(';'))).join('\n') + '\n');
let md = `# Этап 5 (витамины, железо, фуросемид, Иммунорел, Амфолип, ганцикловир, офтальмологические и прочие): реестр спорных мест (S50–S76)\n\nСверка с источниками: ${S5_CHECKED_ON}. Калькулятор ничего из перечисленного не решает: на спорных строках показывает варианты и причину, мл не считает без подтверждённой формы и концентрации. Колонка «решение» в CSV заполняется врачом или фармацевтом.\n\nЗаписей: **${S5_ISSUES.length}**.\n\n`;
for (const d of [...new Set(S5_IDS.concat(S5_ISSUES.map((i) => i.drug)))]) {
  const L = S5_ISSUES.filter((i) => i.drug === d); if (!L.length) continue;
  md += `## ${name(d)}\n\n| № | Вид | Описание |\n|---|---|---|\n` + L.map((i) => `| ${i.id} | ${i.kind} | ${i.text.replace(/\|/g, '/')} |`).join('\n') + '\n\n';
}
fs.writeFileSync(path.join(out, 's5-issues-register.md'), md);
console.log('s5-issues: ' + S5_ISSUES.length + ' записей → ' + out);
