'use strict';
// Прогон эталонов через калькулятор NeoPN Pro (core.js + print-fill.js). Ожидаемые значения здесь не используются.
const fs = require('node:fs'), path = require('node:path');
const { calculate } = require('../core'), { printCells, printAllowed } = require('../print-fill');
const cases = JSON.parse(fs.readFileSync(path.join(__dirname, 'cases.json'), 'utf8')), out = {};
for (const c of cases) {
  const o = { date: '2026-12-09', name: 'Эталон ' + c.id, card: c.id, bd: '2026-12-01', ga: 30, bw: c.weightG, weight: c.weightG, weightG: c.weightG, birthWeightG: c.weightG,
    dol: c.dol, total: c.total, enteralMl: c.ent, milk: c.milk || undefined, aa: c.aa, fat: c.fat, ca: c.ca, na: c.na, k: c.k, mg: c.mg, gir: c.gir, fatHours: c.fatH, access: 'peripheral' };
  const r = calculate(o);
  if (r.errors) { out[c.id] = { errors: r.errors }; continue; }
  const pc = printCells(o, r);
  out[c.id] = { error: r.error || null, blocks: r.blocks, notes: r.notes, ready: r.researchPrintReady, printAllowed: printAllowed(r, pc), problems: pc.problems, lost: pc.lost.length,
    kg: r.kg, perDay: r.perDay, ivMl: r.ivMl, ml: r.ml, mainMl: r.mainMl, gir: r.gir, girMain: r.girMain, peakUpper: r.peakUpper, conc: r.conc, osm: r.osm, osmLow: r.osmLow, kcalKg: r.kcalKg,
    rateMain: r.rateMain, rateFat: r.rateFat, fatGKgH: c.fat / c.fatH, ions: r.ions, intake: r.intake, aaG: r.aaG, gG: r.gG, cells: pc.cells };
}
fs.writeFileSync(path.join(__dirname, 'actual_neopn.json'), JSON.stringify(out, null, 1));
console.log('NeoPN: посчитано', Object.keys(out).length);
