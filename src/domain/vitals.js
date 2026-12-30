// NEWS2（Royal College of Physicians, 2017）。適用 16 歲以上非懷孕病人。
// 門檻與複評時間為作品集示範，正式使用須依院方公告。
export const VITAL_FIELDS = {
  temp: { label: '體溫', unit: '°C', min: 30, max: 45 },
  hr: { label: '心率', unit: 'bpm', min: 20, max: 250 },
  rr: { label: '呼吸速率', unit: '次/分', min: 4, max: 70 },
  bp: { label: '血壓', unit: 'mmHg' },
  spo2: { label: '血氧', unit: '%', min: 50, max: 100 },
  o2: { label: '氧氣', options: ['室內空氣', '使用氧氣'] },
  o2Device: { label: '氧氣裝置與流量', text: true },
  avpu: { label: '意識', options: ['清醒', '新發混亂', '對聲音有反應', '對痛有反應', '無反應'] },
  pain: { label: '疼痛', unit: '/10', min: 0, max: 10 },
  glucose: { label: '血糖', unit: 'mg/dL', min: 10, max: 1500 },
  intake: { label: '輸入量', unit: 'mL', min: 0, max: 10000 },
  output: { label: '輸出量', unit: 'mL', min: 0, max: 10000 },
  weight: { label: '體重', unit: 'kg', min: 1, max: 350 },
};

const has = (x) => x !== undefined && x !== null && x !== '' && x !== '-';
const band = (x, table) => table.find(([max]) => x <= max)[1];

export function validateVitals(v) {
  for (const [k, f] of Object.entries(VITAL_FIELDS)) {
    if (!has(v[k]) || f.min === undefined) continue;
    const n = Number(v[k]);
    if (!(n >= f.min && n <= f.max)) return `${f.label}應介於 ${f.min}–${f.max}`;
  }
  if (has(v.bp)) {
    const m = String(v.bp).match(/^(\d{2,3})\/(\d{2,3})$/);
    if (!(m && +m[1] > +m[2] && +m[1] <= 300 && +m[2] >= 20)) return '血壓格式應為 收縮壓/舒張壓，例如 120/80';
  }
  return null;
}

function scores(v, scale2) {
  const out = {};
  if (has(v.rr)) out.rr = band(+v.rr, [[8, 3], [11, 1], [20, 0], [24, 2], [Infinity, 3]]);
  // 量表 2 且血氧偏高時，沒記錄是否用氧就無法評分
  if (has(v.spo2) && !(scale2 && +v.spo2 > 92 && !has(v.o2))) {
    if (!scale2) out.spo2 = band(+v.spo2, [[91, 3], [93, 2], [95, 1], [Infinity, 0]]);
    else if (+v.spo2 <= 92 || v.o2 !== '使用氧氣') out.spo2 = band(+v.spo2, [[83, 3], [85, 2], [87, 1], [Infinity, 0]]);
    else out.spo2 = band(+v.spo2, [[94, 1], [96, 2], [Infinity, 3]]);
  }
  if (has(v.o2)) out.o2 = v.o2 === '使用氧氣' ? 2 : 0;
  if (has(v.bp)) out.bp = band(parseInt(v.bp, 10), [[90, 3], [100, 2], [110, 1], [219, 0], [Infinity, 3]]);
  if (has(v.hr)) out.hr = band(+v.hr, [[40, 3], [50, 1], [90, 0], [110, 1], [130, 2], [Infinity, 3]]);
  if (has(v.avpu)) out.avpu = v.avpu === '清醒' ? 0 : 3;
  if (has(v.temp)) out.temp = band(+v.temp, [[35.0, 3], [36.0, 1], [38.0, 0], [39.0, 1], [Infinity, 2]]);
  return out;
}

const NEWS_KEYS = ['rr', 'spo2', 'o2', 'bp', 'hr', 'avpu', 'temp'];
export const LEVELS = {
  high: { text: '高風險：立即通知醫師／快速反應小組', recheck: 15 },
  medium: { text: '中風險：儘速請醫師評估', recheck: 60 },
  single: { text: '單項嚴重異常：請護理師立即評估', recheck: 60 },
  low: { text: '低風險：依常規監測', recheck: null },
};

export const STALE_HOURS = 4; // 示範值：比最新一次量測早超過這麼久，視為不同一組觀察
export const staleHours = (from, to) => (new Date(to.replace(' ', 'T')) - new Date(from.replace(' ', 'T'))) / 3600000;

/** 回傳 null 代表不適用（未滿 16 歲、年齡不明或懷孕） */
export function news2(patient) {
  if (!(Number(patient.age) >= 16) || patient.pregnant) return null;
  const vit = patient.vitals || {};
  const s = scores(vit, patient.spo2Scale2);
  // 舊的正常值不可當成現在正常（移除、列為缺項）；舊的異常值保留並標示
  const stale = [];
  Object.keys(s).forEach((k) => {
    if (!vit.at?.[k] || !vit.updatedAt || staleHours(vit.at[k], vit.updatedAt) <= STALE_HOURS) return;
    if (s[k] === 0) delete s[k]; else stale.push(VITAL_FIELDS[k].label);
  });
  const total = Object.values(s).reduce((a, b) => a + b, 0);
  const level = total >= 7 ? 'high' : total >= 5 ? 'medium' : Object.values(s).includes(3) ? 'single' : 'low';
  return { total, level, stale, scores: s, missing: NEWS_KEYS.filter((k) => !(k in s)).map((k) => VITAL_FIELDS[k].label) };
}

// 兒童與孕產婦：不算分數，只做單項危險值警示（示範門檻：兒童參考 PALS 常見範圍，孕產婦參考常見產科早期警示觸發值）
const PEDS = [ // [年齡上限（歲）, 心率下限, 心率上限, 呼吸下限, 呼吸上限]
  [0, 100, 190, 30, 60], [2, 100, 190, 24, 40], [5, 60, 140, 22, 34], [10, 60, 140, 18, 30], [15, 60, 100, 12, 20]];
export function specialAlerts(p) {
  const age = Number(p.age);
  const peds = age < 16 && p.age !== '';
  if (!peds && !p.pregnant) return [];
  const v = p.vitals || {};
  const [, hrLow, hrHigh, rrLow, rrHigh] = peds ? PEDS.find(([max]) => age <= max) : [0, 50, 120, 10, 30];
  const sbpLow = peds ? (age < 1 ? 70 : age < 10 ? 70 + 2 * age : 90) : 90;
  const [sbp, dbp] = has(v.bp) ? v.bp.split('/').map(Number) : [];
  const out = [];
  if (has(v.hr) && (+v.hr < hrLow || +v.hr > hrHigh)) out.push(`心率 ${v.hr}`);
  if (has(v.rr) && (+v.rr < rrLow || +v.rr > rrHigh)) out.push(`呼吸 ${v.rr}`);
  if (sbp < sbpLow) out.push(`低血壓 ${v.bp}`);
  if (!peds && (sbp >= 160 || dbp >= 110)) out.push(`嚴重高血壓 ${v.bp}`);
  if (has(v.spo2) && +v.spo2 < (peds ? 94 : 95)) out.push(`血氧 ${v.spo2}%`);
  if (has(v.temp) && (+v.temp < 36 || +v.temp >= 38)) out.push(`體溫 ${v.temp}`);
  return out.map((x) => `${peds ? '兒童' : '孕產婦'}警示：${x}，請立即評估並通知醫師`);
}

export function vitalAlerts(p) {
  const out = [];
  const n = news2(p);
  if (n && n.level !== 'low') out.push(`NEWS2 ${n.total} 分，${LEVELS[n.level].text}`);
  out.push(...specialAlerts(p));
  const g = p.vitals?.glucose;
  if (has(g)) {
    if (+g < 54) out.push(`血糖 ${g}：嚴重低血糖`);
    else if (+g < 70) out.push(`血糖 ${g}：低血糖`);
    else if (+g > 300) out.push(`血糖 ${g}：明顯偏高`);
  }
  if (p.vitals?.avpu && p.vitals.avpu !== '清醒') out.push(`意識異常：${p.vitals.avpu}`);
  return out;
}

export function fmtVitals(p) {
  const v = p.vitals || {};
  const scored = news2(p)?.scores || {};
  return Object.entries(VITAL_FIELDS)
    .filter(([k]) => has(v[k]) || ['temp', 'hr', 'rr', 'bp', 'spo2'].includes(k))
    .map(([k, f]) => (has(v[k]) ? `${scored[k] ? '⚠' : ''}${f.label} ${v[k]}（${v.at?.[k] || ''}）` : `${f.label} 未量`))
    .join('｜');
}

/** 由未作廢的歷史紀錄重算「最新值」，作廢打錯的紀錄後會回到前一次 */
export function latestFrom(history = []) {
  const v = { at: {} };
  [...history].filter((h) => !h.voided).sort((a, b) => a.time.localeCompare(b.time)).forEach((h) => {
    Object.keys(VITAL_FIELDS).forEach((k) => { if (has(h[k])) { v[k] = h[k]; v.at[k] = h.time; } });
    // 改回室內空氣時，舊的氧氣裝置不可沿用
    if (h.o2 === '室內空氣') { delete v.o2Device; delete v.at.o2Device; }
    v.updatedAt = h.time;
  });
  return v;
}
