import { TIME_RE } from './time.js';

// 固定代碼＋固定單位，避免「K+／鉀／Potassium」漏判。參考值與危急值為示範，須改院方公告值
export const LAB_ITEMS = {
  K: { name: 'K 鉀', unit: 'mmol/L', min: 3.5, max: 5.1, critLow: 2.8, critHigh: 6.2 },
  NA: { name: 'Na 鈉', unit: 'mmol/L', min: 135, max: 145, critLow: 120, critHigh: 160 },
  GLU: { name: 'Glucose 血糖', unit: 'mg/dL', min: 70, max: 140, critLow: 54, critHigh: 450 },
  HB: { name: 'Hb 血色素', unit: 'g/dL', min: { 男: 13, 女: 12 }, max: { 男: 17, 女: 16 }, critLow: 7 },
  WBC: { name: 'WBC 白血球', unit: '10³/μL', min: 4, max: 10, critLow: 1, critHigh: 30 },
  PLT: { name: 'PLT 血小板', unit: '10³/μL', min: 150, max: 400, critLow: 20, critHigh: 1000 },
  INR: { name: 'INR', unit: '', min: 0.8, max: 1.2, critHigh: 5 },
  LAC: { name: 'Lactate 乳酸', unit: 'mmol/L', min: 0.5, max: 2, critHigh: 4 },
  CRE: { name: 'Creatinine 肌酸酐', unit: 'mg/dL', min: 0.6, max: 1.3 },
  CRP: { name: 'CRP', unit: 'mg/dL', max: 0.5 },
  OTHER: { name: '其他（不自動判危急值）' },
};

const blank = (x) => x === '' || x === null || x === undefined;
export const labName = (l) => (l.code && l.code !== 'OTHER' ? LAB_ITEMS[l.code].name : l.item);
export function refRange(code, gender) {
  const d = LAB_ITEMS[code] || {};
  const pick = (x) => (typeof x === 'object' ? x[gender] ?? '' : x ?? '');
  return { unit: d.unit ?? '', min: pick(d.min), max: pick(d.max) };
}
export function evalLab(l) {
  if (blank(l.value) || Number.isNaN(Number(l.value))) return '未知';
  if (blank(l.min) && blank(l.max)) return '未設區間';
  if (!blank(l.min) && +l.value < +l.min) return '偏低';
  if (!blank(l.max) && +l.value > +l.max) return '偏高';
  return '正常';
}
export function critical(l) {
  const d = LAB_ITEMS[l.code];
  if (!d || blank(l.value)) return false;
  return (d.critLow !== undefined && +l.value <= d.critLow) || (d.critHigh !== undefined && +l.value >= d.critHigh);
}
export const pendingCritical = (p) => (p.labs || []).filter((l) => !l.voided && !l.notify && critical(l));
export function latestAbnormal(labs = []) {
  const last = new Map();
  labs.filter((l) => !l.voided && TIME_RE.test(l.time)).sort((a, b) => b.time.localeCompare(a.time))
    .forEach((l) => { const k = l.code === 'OTHER' ? l.item.toLowerCase() : l.code; if (!last.has(k)) last.set(k, l); });
  return [...last.values()].filter((l) => ['偏低', '偏高'].includes(evalLab(l)) || critical(l));
}
