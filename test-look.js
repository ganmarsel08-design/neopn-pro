'use strict';
// Проверки украшения: небо, время года, плавная линия графика и веха массы. Вид не должен менять смысл данных.
const assert = require('node:assert/strict'), fs = require('node:fs');
const { neoLook: L } = require('./look.js');
let n = 0; const ok = (name, f) => { f(); n++; };
ok('восход и закат в Таразе', () => {
  const w = L.sun('2026-12-22'), s = L.sun('2026-06-21');
  assert.ok(Math.abs(w.rise - 464) < 8 && Math.abs(w.set - 1004) < 8); assert.ok(s.set - s.rise > 900 && w.set - w.rise < 560);
});
ok('небо определено для любой минуты любого месяца', () => {
  for (let m = 1; m <= 12; m++) for (let t = 0; t < 1440; t++) {
    const iso = '2026-' + String(m).padStart(2, '0') + '-15T' + String(Math.floor(t / 60)).padStart(2, '0') + ':' + String(t % 60).padStart(2, '0'), s = L.at(iso);
    for (const c of [s.top, s.mid, s.low]) assert.match(c, /^#[0-9a-f]{6}$/, iso);
    assert.ok(s.stars >= 0 && s.stars <= 1 && s.path >= 0 && s.path <= 1 && s.height >= 0 && s.height <= 1, iso);
  }
  assert.equal(L.at('2026-12-22T21:00').name, 'night'); assert.equal(L.at('2026-12-22T12:00').orb, 'sun');
});
ok('белый текст читается на небе в любое время', () => {
  const lum = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4).reduce((a, v, i) => a + v * [.2126, .7152, .0722][i], 0);
  for (let t = 0; t < 1440; t += 5) { const s = L.at('2026-12-22T' + String(Math.floor(t / 60)).padStart(2, '0') + ':' + String(t % 60).padStart(2, '0')); for (const c of [s.top, s.mid]) assert.ok(1.05 / (lum(c) + .05) >= 4.5, t + ' ' + c); }
});
ok('время года и гирлянда', () => {
  assert.deepEqual(['2026-01-05', '2026-04-05', '2026-07-05', '2026-10-05', '2026-12-05'].map(L.season), ['winter', 'spring', 'summer', 'autumn', 'winter']);
  assert.deepEqual(['2026-12-19', '2026-12-20', '2027-01-10', '2027-01-11'].map(L.festive), [false, true, true, false]);
});
ok('веха только при реальном переходе границы', () => {
  assert.equal(L.milestone(1230, 1245, 1240), 'Набрана масса при рождении'); assert.equal(L.milestone(1240, 1245, 1240), ''); assert.equal(L.milestone(1250, 1230, 1240), '');
  assert.equal(L.milestone(990, 1000, 1200), 'Первый килограмм'); assert.equal(L.milestone(1495, 1500, 1400), '1500 г');
  for (const bad of [[NaN, 1000, 900], [0, 1000, 900], [990, NaN, 900], [undefined, 1000, NaN]]) assert.equal(L.milestone(...bad), '');
});
ok('линия графика не выходит за измеренные значения', () => {
  let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  for (let k = 0; k < 3000; k++) {
    const p = Array.from({ length: 2 + Math.floor(rnd() * 6) }, (_, i) => [10 + i * 60, rnd() < .2 ? 38 : 14 + 48 * rnd()]), c = L.curve(p);
    assert.ok(!/NaN|Infinity/.test(c), c);
    c.split('C').slice(1).forEach((seg, i) => {
      const v = seg.split(' ').map(Number), lo = Math.min(p[i][1], p[i + 1][1]) - .02, hi = Math.max(p[i][1], p[i + 1][1]) + .02;
      for (let t = 0; t <= 1; t += .05) { const u = 1 - t, y = u ** 3 * p[i][1] + 3 * u * u * t * v[1] + 3 * u * t * t * v[3] + t ** 3 * v[5]; assert.ok(y >= lo && y <= hi, c); }
    });
  }
});
ok('поддержка на рисунке: позднее из записи дневника и отметки ИВЛ', () => {
  const e = (mode, at) => ({ mode, at: at || '2026-12-22T12:00' }), k = (...a) => L.support(...a).kind;
  assert.deepEqual(['none', 'o2', 'hfnc', 'cpap', 'bipap', 'nippv', 'simv', 'acv', 'vg', 'hfo'].map(m => k(e(m), '')), ['', 'o2', 'o2', 'cpap', 'cpap', 'cpap', 'ivl', 'ivl', 'ivl', 'hfo']);
  assert.equal(k(null, ''), ''); assert.equal(k(null, '2026-12-20'), 'ivl'); assert.equal(k(e('', ''), '2026-12-20'), 'ivl'); assert.equal(k(e('xxx'), ''), '');
  assert.equal(k(e('cpap'), '2026-12-20'), 'cpap'); assert.equal(k(e('cpap'), '2026-12-22'), 'cpap'); assert.equal(k(e('cpap', '2026-12-21T06:00'), '2026-12-22'), 'ivl');
});
ok('размер ребёнка на рисунке растёт с массой, без массы — обычный', () => {
  const z = [450, 750, 1000, 1500, 2500, 3500].map(L.size);
  z.reduce((p, c) => { assert.ok(c > p, z.join()); return c; }); assert.equal(z[5], 1); assert.equal(L.size(4600), 1); assert.ok(L.size(300) >= .5);
  for (const bad of [0, NaN, undefined, null, 1, 15, 120, 25000]) assert.equal(L.size(bad), 1);
});
ok('оформление не касается печати', () => {
  const css = fs.readFileSync('look.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  assert.ok(!/@media print/.test(css)); let depth = 0, top = ''; for (const ch of css) { if (ch === '{') depth++; if (!depth) top += ch; if (ch === '}') depth--; }
  assert.deepEqual(top.split(/[{}\n]/).map(s => s.trim()).filter(s => s && !/^@media screen/.test(s)), ['.sky,.sky-bar,.np-ico svg']);
});
console.log('Вид: ' + n + ' проверок пройдено');
