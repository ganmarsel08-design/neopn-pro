'use strict';
// Реестр спорных мест, пропусков и неподтверждённых данных по антибиотикам → docs/abx-issues-register.md/.csv. Запуск: node tools/make_abx_issues.js [папка]
const fs = require('node:fs'), path = require('node:path');
const { ABX, ABX_ISSUES, ABX_CHECKED_ON } = require('../antibiotics');
const out = process.argv[2] || path.join(__dirname, '..', 'docs');
fs.mkdirSync(out, { recursive: true });
const KIND = { overlap: 'перекрытие строк', gap: 'пропуск между строками', 'source-conflict': 'противоречие источников', question: 'вопрос врачу', product: 'форма/восстановление препарата отделения', outdated: 'просрочен пересмотр ANMF' };
const name = (d) => (d === 'all' ? 'все препараты' : ABX[d].name);
const q = (v) => '"' + String(v).replace(/"/g, '""') + '"';
fs.writeFileSync(path.join(out, 'abx-issues-register.csv'), '﻿' + [['id', 'препарат', 'вид', 'источник', 'описание', 'решение врача/фармацевта'].map(q).join(';')].concat(ABX_ISSUES.map((i) => [i.id, name(i.drug), KIND[i.kind] || i.kind, i.src, i.text, ''].map(q).join(';'))).join('\n') + '\n');
let md = `# Антибиотики: реестр спорных мест и неподтверждённых данных\n\nСверка с оригиналами ANMF и протоколом РК: ${ABX_CHECKED_ON}. Калькулятор ничего из перечисленного не решает: на спорных строках показывает все варианты и причину, мл не считает без подтверждённой концентрации. Колонка «решение» заполняется врачом или фармацевтом.\n\nЗаписей: **${ABX_ISSUES.length}**.\n\n`;
for (const d of Object.keys(ABX).concat('all')) {
  const L = ABX_ISSUES.filter((i) => i.drug === d); if (!L.length) continue;
  md += `## ${name(d)}\n\n| № | Вид | Источник | Описание |\n|---|---|---|---|\n` + L.map((i) => `| ${i.id} | ${KIND[i.kind] || i.kind} | ${i.src} | ${i.text.replace(/\|/g, '/')} |`).join('\n') + '\n\n';
}
fs.writeFileSync(path.join(out, 'abx-issues-register.md'), md);
console.log('abx-issues: ' + ABX_ISSUES.length + ' записей → ' + out);
