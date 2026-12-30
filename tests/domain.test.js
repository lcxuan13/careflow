import { test } from 'node:test';
import assert from 'node:assert/strict';
import { news2, latestFrom, validateVitals, specialAlerts } from '../src/domain/vitals.js';
import { doseProblem, freqHours } from '../src/domain/meds.js';
import { checkAllergy } from '../src/domain/allergy.js';
import { critical, refRange } from '../src/domain/labs.js';
import { patientWarnings, summarize, sameClinical } from '../src/domain/clinical.js';
import { diff, toRecords, emptyState } from '../src/domain/records.js';

const sick = { id: 'p', name: 'x', chartNo: '1', age: 64, allergyStatus: '無已知過敏',
  vitals: { temp: 39.8, hr: 150, rr: 34, bp: '70/40', spo2: 82, o2: '室內空氣', avpu: '無反應', updatedAt: '2026-01-01 08:00' } };
const allergic = (allergy) => ({ allergyStatus: '有過敏', allergy });

test('NEWS2 危重病人為高風險，且出現在交班提醒', () => {
  assert.equal(news2(sick).total, 17);
  assert.match(patientWarnings(sick, [])[0], /NEWS2 17/);
  assert.match(summarize(sick, []).warnings.join(), /意識異常/);
});
test('NEWS2 正常值 0 分；單項 3 分要提醒；兒童不適用', () => {
  const ok = { age: 40, vitals: { temp: 37, hr: 72, rr: 16, bp: '120/80', spo2: 98, o2: '室內空氣', avpu: '清醒' } };
  assert.equal(news2(ok).total, 0);
  assert.equal(news2({ ...ok, vitals: { ...ok.vitals, avpu: '新發混亂' } }).level, 'single');
  assert.equal(news2({ ...ok, age: 10 }), null);
});
test('NEWS2 血氧量表 2（目標 88–92%）', () => {
  const p = (spo2, o2) => news2({ age: 70, spo2Scale2: true, vitals: { spo2, o2 } }).scores.spo2;
  assert.equal(p(90, '使用氧氣'), 0);
  assert.equal(p(97, '使用氧氣'), 3);
  assert.equal(p(97, '室內空氣'), 0);
});
test('生命徵象作廢後回到前一次', () => {
  const h = [{ time: '2026-01-01 08:00', hr: 80 }, { time: '2026-01-01 09:00', hr: 200, voided: true }];
  assert.equal(latestFrom(h).hr, 80);
  assert.ok(validateVitals({ bp: '80/120' }));
});
test('過敏：台灣常見商品名要擋下', () => {
  for (const [a, drug] of [['Penicillin', 'Augmentin 1.2g'], ['Penicillin', 'Unasyn'], ['NSAID', 'Voren 75mg IM'], ['Aspirin', 'Bokey 100mg'], ['磺胺', 'Bactrim']]) {
    assert.equal(checkAllergy(allergic(a), drug)?.level, 'block', `${a} / ${drug}`);
  }
});
test('過敏：交叉反應提醒，反應描述不誤擋', () => {
  assert.equal(checkAllergy(allergic('Penicillin'), 'Cephalexin 500mg').level, 'warn');
  assert.equal(checkAllergy(allergic('Penicillin（皮疹）'), '更換皮疹藥膏'), null);
});
test('危急值以代碼判斷', () => {
  for (const [code, value] of [['K', 6.8], ['GLU', 35], ['PLT', 8], ['INR', 8]]) assert.ok(critical({ code, value }), code);
  assert.equal(refRange('HB', '女').min, 12);
});
test('提醒隨時間改變不影響接班，生命徵象改變則要重送', () => {
  const a = summarize(sick, []);
  assert.ok(sameClinical([a], [{ ...a, warnings: [] }]));
  assert.ok(sameClinical([a], [Object.fromEntries(Object.entries(a).reverse())]), '欄位順序不同不算變動');
  assert.ok(!sameClinical([a], [summarize({ ...sick, vitals: { ...sick.vitals, hr: 90 } }, [])]));
});
test('只送有變動的紀錄並帶版本號', () => {
  const s = { ...emptyState(), patients: [{ id: 'a' }, { id: 'b' }] };
  const base = new Map([...toRecords(s)].map(([k, r]) => [k, { v: 3, data: r.data }]));
  assert.deepEqual(diff(base, s), []);
  assert.deepEqual(diff(base, { ...s, patients: [s.patients[0], { id: 'b', name: 'n' }] }), [{ c: 'patients', id: 'b', base: 3, data: { id: 'b', name: 'n' } }]);
});

test('過敏：磺胺不可誤擋 sulfate', () => {
  assert.equal(checkAllergy(allergic('Sulfa'), 'Magnesium sulfate 2g IV'), null);
  assert.equal(checkAllergy(allergic('磺胺'), 'Morphine sulfate 2mg'), null);
  assert.equal(checkAllergy(allergic('Sulfa'), 'Sulfasalazine 500mg').level, 'block');
});
test('NEWS2：舊的正常值列為缺項，舊的異常值保留並標示', () => {
  const at = { hr: '2026-01-01 01:00', rr: '2026-01-01 01:00', temp: '2026-01-02 09:00' };
  const n = news2({ age: 60, vitals: { hr: 80, rr: 26, temp: 37, at, updatedAt: '2026-01-02 09:00' } });
  assert.ok(n.missing.includes('心率'));
  assert.deepEqual(n.stale, ['呼吸速率']);
  assert.equal(n.total, 3);
});
test('NEWS2：懷孕不適用', () => assert.equal(news2({ ...sick, pregnant: true }), null));

const pt = { id: 'p', orders: [{ id: 'a', drug: 'Acetaminophen', dose: '1 g', freq: 'q6h', prn: true }, { id: 'b', drug: 'Panadol', dose: '500mg', freq: 'QID' }] };
const gave = (id, orderId, at) => ({ id, orderId, patientId: 'p', admin: { outcome: '已給', at } });
test('給藥：跨醫囑的重複給藥與每日上限要擋下', () => {
  const [prn, qid] = pt.orders;
  assert.match(doseProblem(pt, [gave('1', 'b', '2026-01-01 08:00')], { id: 'x' }, prn, '2026-01-01 10:00'), /間隔/);
  const four = ['00:00', '06:00', '12:00', '18:00'].map((t, i) => gave(String(i), 'a', `2026-01-01 ${t}`));
  assert.match(doseProblem(pt, four, { id: 'x' }, qid, '2026-01-01 22:00'), /4000/);
  assert.equal(doseProblem(pt, four, { id: 'x' }, prn, '2026-01-02 00:00'), null);
});
test('兒童與孕產婦：單項危險值要警示', () => {
  assert.match(specialAlerts({ age: 4, vitals: { hr: 170 } })[0], /心率/);
  assert.match(specialAlerts({ age: 30, pregnant: true, vitals: { bp: '170/112' } })[0], /高血壓/);
  assert.deepEqual(specialAlerts({ age: 40, vitals: { hr: 170 } }), []);
});

test('頻次：QID／BID／PC／HS 寫法', () => {
  const cases = { QD: 24, 'q.d.': 24, 'BID PC': 12, TIDAC: 8, QID: 6, 'TID PC + HS': 6, HS: 24, QOD: 48, q6h: 6, AC: 0, STAT: 0 };
  for (const [f, h] of Object.entries(cases)) assert.equal(freqHours(f), h, f);
});

test('給藥：固定時間醫囑可填理由提早，PRN 不行', () => {
  const [prn, qid] = pt.orders;
  assert.match(doseProblem(pt, [gave('1', 'b', '2026-01-01 09:00')], { id: 'x' }, qid, '2026-01-01 11:00'), /間隔/);
  assert.equal(doseProblem(pt, [gave('1', 'b', '2026-01-01 09:00')], { id: 'x' }, qid, '2026-01-01 11:00', '配合檢查'), null);
  assert.match(doseProblem(pt, [gave('1', 'a', '2026-01-01 09:00')], { id: 'x' }, prn, '2026-01-01 11:00', '很痛'), /間隔/);
});
