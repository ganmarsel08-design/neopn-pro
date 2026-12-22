'use strict';
// Сборка одного HTML: подставляет rules.js + core.js + gir-timeline.js + print-fill.js + сетки в ui.html вместо /*CORE*/.
// node build.js          — записать NeoPN_Pro.html;   node build.js --check — проверить, что файл совпадает с исходниками (CI).
const fs = require('node:fs');
const strip = (s) => s.replace(/^'use strict';\n/, '').replace(/^const \{ RULES, MILKS(?:, MILK_IONS)? \} = require\('\.\/rules'\);\n/m, '').replace(/^const \{ RULES \} = require\('\.\/rules'\);\n/m, '').replace(/^const \{ girTimeline \} = require\('\.\/gir-timeline'\);\n/m, '')
  .replace(/^const \{[^}]*\} = require\('\.\/drugs'\);\n/m, '').replace(/if \(typeof module !== 'undefined'\)[^\n]*\n?/g, '').replace(/^module\.exports\s*=[^\n]*\n?/gm, '');
const bundle = ['rules.js', 'core.js', 'gir-timeline.js', 'print-fill.js', 'monitor-grid.js', 'print-grid.js', 'pn-checks.js', 'orders.js', 'naznach.js', 'drugs.js', 'inotropes.js', 'antibiotics.js', 'stage3.js', 'electrolytes.js', 'stage5.js', 'diary-catalog.js', 'diary.js'].map((f) => strip(fs.readFileSync(f, 'utf8'))).join('\n');
const ui = fs.readFileSync('ui.html', 'utf8');
if (ui.split('/*CORE*/').length !== 2) { console.error('В ui.html должен быть ровно один маркер /*CORE*/'); process.exit(1); }
const out = ui.replace('/*DESK_STYLE*/',()=>fs.readFileSync('desktop.css','utf8')+fs.readFileSync('look.css','utf8')).replace('/*DESK_SCRIPT*/',()=>strip(fs.readFileSync('look.js','utf8'))+fs.readFileSync('desktop.js','utf8')).replace('/*ROUNDS*/', () => strip(fs.readFileSync('network/rollover.cjs','utf8'))+'\n'+fs.readFileSync('rounds.js','utf8')).replace('/*CORE*/', () => bundle).replace('/*DEVICES*/', () => fs.readFileSync('devices.js','utf8')).replace('/*DIARY_STYLE*/', () => fs.readFileSync('diary.css','utf8')).replace('/*DIARY*/', () => fs.readFileSync('diary-ui.js','utf8'));
const target = 'NeoPN_Pro.html';
if (process.argv.includes('--check')) { if (!fs.existsSync(target) || fs.readFileSync(target, 'utf8') !== out) { console.error(target + ' не совпадает с исходниками: запустите node build.js'); process.exit(1); } console.log('сборка совпадает'); }
else { fs.writeFileSync(target, out); console.log('записан ' + target + ', ' + out.length + ' байт'); }
