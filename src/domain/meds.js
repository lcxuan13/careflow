// 給藥間隔與每日上限（示範值，正式版須依院方藥典與病人肝腎功能）
import LIMITS from './medlimits.json' with { type: 'json' };
import allergy from './allergy.json' with { type: 'json' };

const APAP = allergy.classes['乙醯胺酚'];
export const isApap = (drug = '') => APAP.some((w) => drug.toLowerCase().includes(w));
export function doseMg(dose = '') {
  const m = dose.trim().match(/^(\d+(?:\.\d+)?)\s*(mg|g)$/i);
  return m ? Number(m[1]) * (m[2].toLowerCase() === 'g' ? 1000 : 1) : null;
}
const isOnce = (freq) => /^(stat|once)$/i.test(freq.trim());
/** 解析頻次，回傳名目間隔（小時）。AC／PC 只是餐前後，不算次數；HS 併用時多一次。0 = 無法判斷 */
export function freqHours(freq = '') {
  const f = freq.toLowerCase().replace(/\./g, '').replace(/(qid|tid|bid|qd)(ac|pc)/g, '$1 $2');
  const q = Number(f.match(/q\s*(\d+)\s*h/)?.[1]);
  if (q) return 24 / (24 / q);
  if (/\bqod\b/.test(f)) return 48;
  if (/\bqw\b|\bbiw\b|\btiw\b/.test(f)) return 0;
  const word = f.match(/\b(qid|tid|bid|qd|daily|qn)\b/)?.[1];
  const base = word ? (LIMITS.perDay[word] || 1) : 0;
  const times = base + (/\bhs\b/.test(f) ? 1 : 0);
  return times ? 24 / times : 0;
}
/** 兩劑最短間隔（小時）。PRN 用完整間隔；固定時間給藥容許提早，只擋明顯重複 */
export function minHours(order) {
  const q = freqHours(order.freq);
  return order.prn ? q : q * LIMITS.scheduledRatio;
}
const ms = (t) => new Date(t.replace(' ', 'T')).getTime();

/** 回傳阻擋原因，或 null */
export function doseProblem(patient, todos, todo, order, at, earlyReason = '') {
  const orders = new Map((patient.orders || []).map((o) => [o.id, o]));
  const given = todos.filter((t) => t.id !== todo.id && t.patientId === patient.id && t.admin?.outcome === '已給' && orders.has(t.orderId))
    .map((t) => ({ at: t.admin.at, order: orders.get(t.orderId) }));
  if (isOnce(order.freq) && given.some((g) => g.order.id === order.id)) return '單次醫囑（STAT／ONCE）已給過';
  const same = (d) => d.toLowerCase() === order.drug.toLowerCase() || (isApap(d) && isApap(order.drug));
  const hours = minHours(order);
  // 同一張固定時間醫囑的時間挪移，可填理由放行；PRN、跨醫囑重複、單次與每日上限一律不放行
  const excused = (g) => earlyReason.trim() && !order.prn && g.order.id === order.id;
  const near = given.find((g) => same(g.order.drug) && Math.abs(ms(at) - ms(g.at)) < hours * 3600000 && !excused(g));
  if (near) return `與另一次給藥（${near.at}）間隔未滿 ${hours} 小時`;
  if (!isApap(order.drug)) return null;
  const doses = [...given.filter((g) => isApap(g.order.drug)), { at, order }].map((g) => ({ t: ms(g.at), mg: doseMg(g.order.dose) }));
  // 補登較早的時間時，之後的 24 小時區間也要檢查
  const over = doses.some((end) => end.t >= ms(at) && end.t - ms(at) < 86400000
    && doses.filter((d) => d.t <= end.t && end.t - d.t < 86400000).reduce((n, d) => n + (d.mg || 0), 0) > LIMITS.acetaminophenMaxMg);
  return over ? `Acetaminophen 24 小時總量會超過 ${LIMITS.acetaminophenMaxMg} mg` : null;
}
