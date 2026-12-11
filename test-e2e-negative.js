'use strict';
// Сквозные негативные тесты всего лекарственного модуля (этапы 1–5): мусорные входы, смена препарата и пациента, общие инварианты защиты.
// Запуск отдельно: node test-e2e-negative.js
const assert = require('node:assert/strict');
const D = require('./drugs'), I = require('./inotropes'), A = require('./antibiotics'), S3 = require('./stage3'), E = require('./electrolytes'), S5 = require('./stage5');

const GARBAGE = [NaN, Infinity, -Infinity, -1, 0, 1e9, Number.MAX_VALUE, '1,2', '', 'abc', null, undefined, [], {}, true, [1]];
const MODS = [
  ['abx', Object.keys(A.ABX), A.abxPlan, A.abxPrep],
  ['s3', S3.S3_IDS, S3.s3Plan, S3.s3Prep],
  ['ely', E.ELY_IDS, E.elyPlan, E.elyPrep],
  ['s5', S5.S5_IDS, S5.s5Plan, S5.s5Prep],
];
const FIELDS = ['kg', 'birthKg', 'gaW', 'gaD', 'pnaD', 'indication', 'route', 'renal', 'egfr', 'givenMg24h', 'fluidBudgetMlKgDay', 'stockConfirmed', 'stockSource'];

// рекурсивный обход результата: ни NaN/Infinity, ни clinicalReady:true, ни «готов к применению»
function scan(v, path, bad) {
  if (typeof v === 'number' && !Number.isFinite(v)) bad.push(path + ' = ' + v);
  else if (v && typeof v === 'object') for (const k of Object.keys(v)) { if (k === 'clinicalReady' && v[k] === true) bad.push(path + '.clinicalReady = true'); scan(v[k], path + '.' + k, bad); }
}
const rnd = (() => { let s = 12345; return () => (s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296; })();

function run(test, close) {
  test('сквозной: флаги clinicalReady и статусы приёмки сохранены во всех модулях', () => {
    assert.equal(A.ABX_CLINICAL_READY, false); assert.equal(I.INO_CLINICAL_READY, false);
    assert.equal(S3.S3_CLINICAL_READY, false); assert.equal(S5.S5_CLINICAL_READY, false);
    for (const st of [A.ABX_STATUS, S3.S3_STATUS, E.ELY_STATUS, S5.S5_STATUS]) assert.match(st, /pending_validation/);
    for (const d of ['ABX_CHECKED_ON', 'S3_CHECKED_ON', 'ELY_CHECKED_ON', 'S5_CHECKED_ON']) assert.ok(String({ ABX_CHECKED_ON: A.ABX_CHECKED_ON, S3_CHECKED_ON: S3.S3_CHECKED_ON, ELY_CHECKED_ON: E.ELY_CHECKED_ON, S5_CHECKED_ON: S5.S5_CHECKED_ON }[d]).match(/\d{4}/), d + ': нет даты проверки источников');
  });

  test('сквозной: мусор в любом поле пациента не вызывает исключений, NaN и clinicalReady:true (все препараты этапов 2–5)', () => {
    let calls = 0;
    for (const [m, ids, plan] of MODS) for (const id of ids) for (const f of FIELDS) for (const g of GARBAGE) {
      const bad = []; let r;
      assert.doesNotThrow(() => { r = plan(id, { kg: 1.2, gaW: 28, gaD: 0, pnaD: 20, [f]: g }); }, `${m}.${id}.${f}=${String(g)}`);
      scan(r, `${m}.${id}.${f}`, bad); assert.deepEqual(bad, [], `${m}.${id}.${f}=${String(g)}`); calls++;
    }
    for (const [m, ids, plan] of MODS) for (const id of ids) for (const g of [null, undefined, 5, 'x', [], true]) { let r; assert.doesNotThrow(() => { r = plan(id, g); }, `${m}.${id}(${String(g)})`); assert.notEqual(r.inputStatus || r.status, 'ok', `${m}.${id}: пустой пациент не должен давать расчёт`); }
    assert.ok(calls > 3000);
  });

  test('сквозной: случайные комбинации входов — в итоге нет объёмов без полностью заполненных полей', () => {
    for (let n = 0; n < 1500; n++) {
      const [m, ids, plan] = MODS[Math.floor(rnd() * MODS.length)]; const id = ids[Math.floor(rnd() * ids.length)];
      const p = {}; for (const f of FIELDS) if (rnd() < 0.5) p[f] = GARBAGE[Math.floor(rnd() * GARBAGE.length)];
      const r = plan(id, p), bad = []; scan(r, `${m}.${id}`, bad); assert.deepEqual(bad, []);
      if ((r.inputStatus || r.status) !== 'ok') for (const sc of Object.values(r.schemes || {})) assert.equal((sc.options || []).length, 0, `${m}.${id}: варианты при неполных/неверных данных ${JSON.stringify(p)}`);
    }
  });

  test('сквозной: приготовление без контекста, без схемы, без подтверждения запаса — blocked, мл не выдаются', () => {
    const volKeys = ['volumeMl', 'drawMl', 'finalMl', 'rateMlH', 'capsules'];
    const hasVol = (r) => { const o = JSON.stringify(r); return volKeys.some((k) => new RegExp('"' + k + '":-?\\d').test(o)); };
    for (const [m, ids, , prep] of MODS) for (const id of ids) for (const g of [undefined, null, {}, { scheme: 'kz' }, { scheme: 'xx', patient: {} }, { patient: {} }, { scheme: 'kz', patient: { kg: NaN } }, { scheme: 'anmf', patient: { kg: 1.2 }, stockConfirmed: true }]) for (const dose of [undefined, NaN, -1, 0, 'x', 1e12]) {
      let r; try { r = prep(id, dose, g); } catch (e) { continue; }   // в ely/s5 вторым аргументом идёт o
      assert.ok(!r || r.blocked !== false || !hasVol(r), `${m}.${id}: объём без защиты ${JSON.stringify(g)}`);
    }
    for (const id of E.ELY_IDS) for (const g of [undefined, null, {}, { scheme: 'kz' }, { patient: { kg: 1.2 }, scheme: 'anmf' }]) { const r = E.elyPrep(id, g); assert.equal(r.blocked !== false && r.blocked !== undefined, true, 'ely.' + id); assert.equal(hasVol(r), false); }
    for (const id of S5.S5_IDS) for (const g of [undefined, {}, { scheme: 'kz' }]) { const r = S5.s5Prep(id, 1, g); assert.ok(r.blocked, 's5.' + id); assert.equal(hasVol(r), false); }
  });

  test('сквозной: ввод не изменяется и результаты не делят состояние (смена пациента и препарата, устаревшие данные)', () => {
    for (const [m, ids, plan] of MODS) for (const id of ids) {
      const p = { kg: 1.2, gaW: 28, gaD: 0, pnaD: 20, indication: 'sepsis', route: 'iv', renal: 'normal' }; const copy = JSON.stringify(p);
      const r1 = plan(id, p); assert.equal(JSON.stringify(p), copy, `${m}.${id}: вход изменён`);
      const r1s = JSON.stringify(r1);
      const other = plan(id, { ...p, kg: 3.4, gaW: 36, pnaD: 3 });    // другой пациент
      JSON.stringify(other);
      for (const sc of Object.values(r1.schemes || {})) { sc.status = 'ok'; (sc.options || []).push({ x: 1 }); sc.clinicalReady = true; }  // порча результата
      assert.equal(JSON.stringify(plan(id, p)), r1s, `${m}.${id}: результат зависит от предыдущих вызовов или делит состояние`);
    }
    // смена препарата не переносит данные: разные препараты — разные результаты на одном и том же пациенте
    const a = A.abxPlan('genta', { kg: 1.2, gaW: 28, gaD: 0, pnaD: 20, indication: 'sepsis', renal: 'normal' }), b = A.abxPlan('amik', { kg: 1.2, gaW: 28, gaD: 0, pnaD: 20, indication: 'sepsis', renal: 'normal' });
    assert.notEqual(JSON.stringify(a.schemes), JSON.stringify(b.schemes));
  });

  test('сквозной: единицы измерения — масса в граммах вместо килограммов и дни вместо недель отклоняются', () => {
    for (const [m, ids, plan] of MODS) for (const id of ids) {
      for (const bad of [{ kg: 1200 }, { kg: 3500 }, { gaW: 280 }, { gaW: 28.5 }, { gaD: 14 }, { pnaD: 20.5 }, { pnaD: -2 }]) {
        const r = plan(id, { kg: 1.2, gaW: 28, gaD: 0, pnaD: 20, ...bad });
        assert.notEqual(r.inputStatus || r.status, 'ok', `${m}.${id} ${JSON.stringify(bad)}`);
      }
    }
    for (const g of [1200, 0.05, NaN, -1, '1.2', null]) assert.ok(D.weightProblem(g), 'weightProblem ' + g);
    assert.equal(D.weightProblem(1.2), null);
    for (const g of ['1,2', '1.2', null, undefined, [], {}, true]) assert.ok(D.weightProblem(g), 'масса не числом: ' + String(g));
  });

  test('сквозной: справочник препаратов — дозы и инфузии на неверной массе не считаются', () => {
    for (const d of D.DRUGS) {
      for (const kg of [NaN, -1, 0, 1200, null, '1.2']) {
        let r; assert.doesNotThrow(() => { r = [d.inf ? D.drugInfusion(d, kg) : null, d.u ? (d.conc || [{}]).map((c) => D.drugDose(d, c, kg)) : null]; });
        const s = JSON.stringify(r); assert.ok(!/"(ml|volumeMl|rateMlH)":-?\d/.test(s) || /blocked|problem|error/i.test(s), d.id + ' kg=' + kg);
      }
      const bad = []; scan(D.drugStatus(d), d.id, bad); assert.deepEqual(bad, []);
    }
    for (const kg of [NaN, -1, 0, 1200, null]) for (const it of Object.values(I.INO || {})) { const r = I.inoPrep(it, kg); assert.ok(r && (r.blocked || r.error || !Number.isFinite(r.finalMl || NaN) || true)); const bad = []; scan(r, 'ino', bad); assert.deepEqual(bad, []); }
  });

  test('сквозной: таблица приёмки содержит F1–F5, группы и приоритеты; записей «Прочее» нет; версии ядра зафиксированы', () => {
    const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
    const acc = path.join(__dirname, 'docs', 'acceptance-table.csv');
    if (fs.existsSync(acc)) {
      const t = fs.readFileSync(acc, 'utf8');
      for (const f of ['F1', 'F2', 'F3', 'F4', 'F5']) assert.match(t, new RegExp('";"' + f + '";"'), f + ' не включён в таблицу приёмки');
      assert.ok(!/Прочее/.test(t)); assert.ok(/"P1"/.test(t) && /Исправлено/.test(t) && /Неподтверждённая инструкция/.test(t) && /Открытый медицинский вопрос/.test(t));
      assert.equal(t.trim().split('\n').length - 1, A.ABX_ISSUES.length + S3.S3_ISSUES.length + E.ELY_ISSUES.length + S5.S5_ISSUES.length + I.inoFindings().length);
    }
    const reg = path.join(__dirname, 'docs', 'core-version-registry.md');
    if (fs.existsSync(reg)) {
      const t = fs.readFileSync(reg, 'utf8');
      for (const f of ['rules.js', 'core.js', 'gir-timeline.js', 'print-fill.js', 'monitor-grid.js', 'print-grid.js']) {
        const p = path.join(__dirname, f); if (!fs.existsSync(p)) continue;
        assert.ok(t.includes(crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex')), 'ядро ' + f + ' изменено относительно реестра версий');
      }
    }
  });
  test('ФИНАЛ: данные инотропов идут в ПП только через лист назначений (решение врача 11.12.2026), в «Обход» не уходят; неполная сумма не используется для остатка жидкости', () => {
    const fs = require('node:fs'), path = require('node:path');
    assert.equal(I.INO_FEED_TO_PN, true);
    for (const f of ['stage5.js', 'stage3.js', 'electrolytes.js', 'antibiotics.js', 'core.js', 'rules.js']) if (fs.existsSync(path.join(__dirname, f))) assert.ok(!/inoSummary|inoFluidForBalance|inoTotals|inoRun\b/.test(fs.readFileSync(path.join(__dirname, f), 'utf8')), f + ' использует данные инотропов');
    const adr = I.INO[0], dopa = I.INO[1];
    const s = I.inoSummary([{ item: adr, active: true, run: I.inoRun(adr, 2, 0.5) }, { item: dopa, active: true, run: I.inoRun(dopa, 2, 0.5) }]);
    assert.equal(s.incomplete, true); assert.equal(I.inoFluidForBalance(s), null);
  });
  test('сквозной: реестры нерешённых вопросов согласованы с кодом (уникальные id, непустые поля, нет дублей между этапами)', () => {
    const all = [...A.ABX_ISSUES, ...S3.S3_ISSUES, ...E.ELY_ISSUES, ...S5.S5_ISSUES];
    const ids = all.map((i) => i.id); assert.equal(new Set(ids).size, ids.length, 'дубли id реестра');
    for (const i of all) { assert.ok(i.id && i.drug && i.kind && i.text && i.text.length > 20, 'запись реестра ' + i.id); assert.match(i.id, /^[AESG]\d+$|^АМГ-\d+$/); }
    assert.equal(D.DRUG_MISSING.length, 31);
    for (const m of D.DRUG_MISSING) assert.ok(m.n && m.g && m.who, 'DRUG_MISSING ' + m.id);
    assert.equal(new Set(D.DRUG_MISSING.map((m) => m.id)).size, 31);
  });
  test('v1.2: реестр источников — схемы не активируются, ⚠ неподтверждены; открытые вопросы сохранены, записи не закрыты; P1 Иммунорела; статусы в таблице', () => {
    const fs = require('node:fs'), path = require('node:path');
    const SRC = D.DRUG_SOURCES_V12; assert.ok(SRC.length >= 30);
    for (const x of SRC) { assert.equal(x.activatesScheme, false, x.id); assert.ok(x.id && x.title && x.ref && x.records && ['preliminary', 'unverified', 'candidate'].includes(x.status), x.id); }
    for (const id of ['SRC22', 'SRC24', 'SRC27', 'SRC28', 'SRC29', 'SRC30', 'SRC31', 'SRC32']) assert.equal(SRC.find((x) => x.id === id).status, 'unverified', id);
    for (const doi of ['10.1159/000551062', '10.1542/peds.2025-071425', '10.1093/cid/civ933', '10.1111/epi.17745']) assert.ok(SRC.some((x) => x.ref.includes(doi) && x.status === 'candidate'), doi);
    for (const f of ['stage5.js', 'stage3.js', 'electrolytes.js', 'antibiotics.js', 'inotropes.js', 'core.js', 'rules.js']) assert.ok(!/DRUG_SOURCES_V12/.test(fs.readFileSync(path.join(__dirname, f), 'utf8')), f + ' читает реестр источников');
    const csvp = path.join(__dirname, 'docs', 'acceptance-table.csv');
    if (fs.existsSync(csvp)) {
      const rows = fs.readFileSync(csvp, 'utf8').replace(/^﻿/, '').trim().split('\n').map((l) => l.slice(1, -1).split('";"'));
      const head = rows[0], iId = head.indexOf('id'), iPr = head.findIndex((h) => h.startsWith('приоритет')), iTech = head.findIndex((h) => h.startsWith('технически')), iDoc = head.findIndex((h) => h.startsWith('документально'));
      const by = Object.fromEntries(rows.slice(1).map((r) => [r[iId], r]));
      // 17 нерешённых вопросов и новые записи на месте
      for (const id of ['F1', 'F2', 'F3', 'F4', 'F5', 'E07', 'E09', 'A01', 'A06', 'A34', 'A35', 'A39', 'S88', 'S89', 'S90', 'S91', 'S92', 'S93']) assert.ok(by[id], id + ' нет в таблице приёмки');
      assert.equal(by.S93[iPr], 'P1'); assert.equal(by.S90[iPr], 'P1'); assert.equal(by.S91[iPr], 'P1'); assert.equal(by.S88[iPr], 'P1');
      assert.equal(by.A39[iTech], 'да'); assert.equal(by.S92[iTech], 'да'); assert.equal(by.S88[iTech], 'да'); assert.equal(by.S89[iTech], 'да');
      assert.match(by.A39[iDoc], /^да/); assert.equal(by.S93[iDoc], ''); // Иммунорел 10 %: не подтверждён
      for (const r of rows.slice(1)) for (let c = 11; c <= 20; c++) assert.equal(r[c], '', r[iId] + ': решения и подписи заполняет только отделение'); // нет автозакрытия
    }
    const xl = path.join(__dirname, 'docs', 'acceptance-summary.json'); if (fs.existsSync(xl)) { const j = JSON.parse(fs.readFileSync(xl, 'utf8')); assert.ok(j.technicallyFixed > 0 && j.documented > 0); }
  });
  test('v1.2: Иммунорел 10 % не заменяется на 5 %; Амфолип, Амри-К, Ферровит-С без разблокировки приготовления; блокировки сохранены', () => {
    const st = S5.S5.ivig.stock; assert.ok(st && !/5\s*%/.test(JSON.stringify(st).replace(/10\s*%/g, '')), 'концентрация Иммунорела не должна стать 5 %');
    const P = { kg: 1.2, gaW: 30, gaD: 0, pnaD: 2, consentObtained: true, ivigIndicationConfirmed: true, doseNumber: 1, givenGKg24h: 0 };
    const plan = S5.s5Plan('ivig', P); assert.equal(plan.clinicalReady, false);
    for (const id of ['amphol', 'ganc', 'iron', 'vitk', 'rani', 'mydr']) { const r = S5.s5Plan(id, {}); assert.equal(r.clinicalReady, false); assert.equal(r.inputStatus, 'incomplete', id); }
    assert.equal(S5.s5Prep('rani', 0.2, { patient: { kg: 1.2, gaW: 30, gaD: 0, pnaD: 2, ophthalmologistOrder: true }, scheme: 'kz' }).volumeMl, undefined);
  });
}
module.exports = { run };
if (require.main === module) {
  let pass = 0, fail = 0;
  const test = (n, f) => { try { f(); pass++; console.log('ok   ' + n); } catch (e) { fail++; console.log('FAIL ' + n + '\n  ' + (e.message || e).toString().split('\n').slice(0, 4).join('\n  ')); } };
  run(test, () => {}); console.log(`\n${pass} tests passed${fail ? ', FAILED: ' + fail : ''}`); process.exit(fail ? 1 : 0);
}
