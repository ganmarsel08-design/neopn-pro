'use strict';
// Реестр спорных мест и неподтверждённых данных этапа 3 → docs/s3-issues-register.md/.csv. Запуск: node tools/make_s3_issues.js [папка]
const fs = require('node:fs'), path = require('node:path');
const { S3_NAMES, S3_IDS, S3_ISSUES, S3_CHECKED_ON } = require('../stage3');
const out = process.argv[2] || path.join(__dirname, '..', 'docs');
fs.mkdirSync(out, { recursive: true });
const name = (d) => (d === 'все' ? 'все препараты' : d.split('/').map((x) => S3_NAMES[x]).join(' / '));
const q = (v) => '"' + String(v).replace(/"/g, '""') + '"';
fs.writeFileSync(path.join(out, 's3-issues-register.csv'), '﻿' + [['id', 'препарат', 'вид', 'описание', 'решение врача/фармацевта'].map(q).join(';')].concat(S3_ISSUES.map((i) => [i.id, name(i.drug), i.kind, i.text, ''].map(q).join(';'))).join('\n') + '\n');
let md = `# Этап 3 (сурфактанты, дексаметазон, ГЗОАП, флуконазол): реестр спорных мест и неподтверждённых данных (S01–S40)\n\nСверка с источниками: ${S3_CHECKED_ON}. Калькулятор ничего из перечисленного не решает: на спорных строках показывает варианты и причину, мл не считает без подтверждённой формы и концентрации. Колонка «решение» заполняется врачом или фармацевтом.\n\nЗаписей: **${S3_ISSUES.length}**.\n\n`;
const groups = [...new Set(S3_IDS.concat(S3_ISSUES.map((i) => i.drug)))];
for (const d of groups) {
  const L = S3_ISSUES.filter((i) => i.drug === d); if (!L.length) continue;
  md += `## ${name(d)}\n\n| № | Вид | Описание |\n|---|---|---|\n` + L.map((i) => `| ${i.id} | ${i.kind} | ${i.text.replace(/\|/g, '/')} |`).join('\n') + '\n\n';
}
fs.writeFileSync(path.join(out, 's3-issues-register.md'), md);
console.log('s3-issues: ' + S3_ISSUES.length + ' записей → ' + out);
