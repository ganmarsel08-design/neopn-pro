// Прогонщик синтетических случаев: вне репозитория, код программы и эталоны не меняет
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const REPO = process.argv[2], CASES = process.argv[3], OUT = process.argv[4];
const mods = {};
const load = (m) => mods[m] || (mods[m] = require(path.join(REPO, m)));
const data = JSON.parse(fs.readFileSync(CASES, 'utf8'));
const INO = load('inotropes.js').INO;
const resolve = (a) => {
  if (Array.isArray(a)) return a.map(resolve);
  if (a && typeof a === 'object') {
    if (a.$lookup) { if (a.$lookup !== 'INO') throw new Error('неизвестный $lookup ' + a.$lookup); const r = Array.isArray(INO) ? INO.find((x) => x.id === a.id) : INO[a.id]; if (!r) throw new Error('нет INO.' + a.id); return r; }
    const o = {}; for (const k of Object.keys(a)) o[k] = resolve(a[k]); return o;
  }
  return a;
};
const getPath = (obj, p) => { let cur = obj; for (const seg of p.split('.')) { if (cur === undefined || cur === null) return { found: false }; if (typeof cur !== 'object' || !(seg in Object(cur))) return { found: false }; cur = cur[seg]; } return { found: true, value: cur }; };
const deepEq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const lc = (x) => String(x).toLowerCase();
function judge(ch, res) {
  const g = getPath(res, ch.path); const v = g.value;
  if (ch.op === 'absent') return { ok: !g.found || v === undefined, note: 'ожидалось отсутствие' };
  if (!g.found || v === undefined) return { ok: false, note: 'путь отсутствует' };
  if (ch.op === 'eq') return { ok: deepEq(v, ch.value) };
  if (ch.op === 'oneOf') return { ok: ch.value.some((x) => deepEq(v, x)) };
  if (ch.op === 'approx') {
    if (typeof v !== 'number' || !Number.isFinite(v)) return { ok: false, note: 'не число' };
    const tol = ch.value === 0 ? ch.absoluteTolerance : Math.max(ch.absoluteTolerance || 0, (ch.relativeTolerance || 0) * Math.abs(ch.value));
    const dev = Math.abs(v - ch.value); return { ok: dev <= tol, dev, tol };
  }
  if (ch.op === 'contains') {
    const needle = lc(ch.value);
    if (typeof v === 'string') return { ok: lc(v).includes(needle) };
    if (Array.isArray(v)) return { ok: v.some((e) => typeof e === 'string' && lc(e).includes(needle)) };
    return { ok: false, note: 'не строка и не массив строк' };
  }
  return { ok: false, note: 'неизвестная операция ' + ch.op };
}
const trunc = (x, n = 400) => { const s = typeof x === 'string' ? x : JSON.stringify(x); return s === undefined ? 'undefined' : s.length > n ? s.slice(0, n) + '…' : s; };
const report = []; let nChecks = 0, nFail = 0, nCallsFail = 0;
for (const c of data.cases) {
  const rc = { id: c.id, section: c.section, title: c.title, kind: c.expected_kind, calls: [], ok: true };
  for (const cl of c.calls) {
    const call = { module: cl.module, function: cl.function, args: cl.args, error: null, checks: [] };
    let res;
    try { res = load(cl.module)[cl.function](...resolve(JSON.parse(JSON.stringify(cl.args)))); } catch (e) { call.error = String(e && e.message || e); }
    if (call.error) { rc.ok = false; nCallsFail++; }
    for (const ch of cl.checks) {
      nChecks++;
      let j = call.error ? { ok: false, note: 'исключение при вызове' } : judge(ch, res);
      const g = call.error ? { found: false } : getPath(res, ch.path);
      if (!j.ok) { nFail++; rc.ok = false; }
      call.checks.push({ path: ch.path, op: ch.op, expected: ch.value, unit: ch.unit, tol: j.tol, actual: g.found ? g.value : undefined, found: g.found, deviation: j.dev, ok: j.ok, note: j.note });
    }
    // причина блокировки/состояние для отчёта
    if (res && typeof res === 'object') {
      call.reasonInfo = { blocked: res.blocked, reason: res.reason, note: res.note, errors: res.errors, status: res.status, clinicalReady: res.clinicalReady,
        schemes: res.schemes ? Object.fromEntries(Object.entries(res.schemes).map(([k, s]) => [k, { status: s.status, reason: s.reason, options: (s.options || []).length }])) : undefined };
    }
    call.volumeOrRate = res && typeof res === 'object' ? { volumeMl: res.volumeMl, rateMlH: res.rateMlH, dayMl: res.dayMl, drugMl: res.drugMl, finalMl: res.finalMl } : undefined;
    rc.calls.push(call);
  }
  report.push(rc);
}
// SHA ядра
const sha = (f) => crypto.createHash('sha256').update(fs.readFileSync(path.join(REPO, f))).digest('hex');
const core = {}; for (const f of ['rules.js', 'core.js', 'gir-timeline.js', 'print-fill.js', 'monitor-grid.js', 'print-grid.js', 'inotropes.js']) core[f] = sha(f);
fs.writeFileSync(OUT, JSON.stringify({ nCases: data.cases.length, nCalls: data.cases.reduce((a, c) => a + c.calls.length, 0), nChecks, nFail, nCallsFail, core, report }, null, 1));
console.log(JSON.stringify({ cases: data.cases.length, calls: data.cases.reduce((a, c) => a + c.calls.length, 0), nChecks, nFail, nCallsFail, casesFailed: report.filter((r) => !r.ok).map((r) => r.id) }));
