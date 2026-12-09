'use strict';
// Synchronize generated GIR copies while retaining offline HTML support.
const fs = require('node:fs');
const path = require('node:path');
const root = __dirname;
const pattern = /function girTimeline\(weightKg, infusions\) \{[\s\S]*?\n\}/g;
function extract(source, name) {
  const matches = [...source.matchAll(pattern)];
  if (matches.length !== 1) throw new Error(name + ': expected exactly one GIR function');
  return matches[0][0];
}
const read = name => fs.readFileSync(path.join(root, name), 'utf8');
const canonical = extract(read('gir-timeline.js'), 'gir-timeline.js');
const targets = ['core.js', 'NeoPN_Pro_v0.2.html'].map(name => {
  const source = read(name);
  const old = extract(source, name);
  return {name, source, updated: source.replace(old, () => canonical)};
});
const check = process.argv.includes('--check');
for (const target of targets) {
  if (target.source === target.updated) continue;
  if (check) throw new Error(target.name + ': GIR copy is stale');
  fs.writeFileSync(path.join(root, target.name), target.updated, 'utf8');
}
console.log('GIR copies synchronized');
