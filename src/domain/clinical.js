import { nowText, today, TIME_RE } from './time.js';
import { checkAllergy } from './allergy.js';
import { vitalAlerts, fmtVitals, news2, staleHours } from './vitals.js';
import { stable } from './records.js';
import HIGH_ALERT from './highalert.json' with { type: 'json' };
import { isApap, doseMg, freqHours } from './meds.js';
import { labName, latestAbnormal, pendingCritical, critical } from './labs.js';

export { HIGH_ALERT };
export const isHighAlert = (text = '') => HIGH_ALERT.some((x) => text.toLowerCase().includes(x));
export const EXAM_FLOW = ['已排程', '已執行', '已回報', '已確認'];
export const isOpen = (t) => !['已完成', '已取消', '未給藥'].includes(t.status);
export const effStatus = (t, now = nowText()) => (isOpen(t) && TIME_RE.test(t.dueAt) && t.dueAt < now ? '逾期' : t.status);
export const activeOrders = (p) => (p.orders || []).filter((o) => o.status !== '已停用');
export const orderText = (o) => (o.kind === '藥物' ? [o.drug, o.dose, o.route, o.freq, o.prn && 'PRN'].filter(Boolean).join(' ') : o.text);

export const lastGiven = (todos, orderId) => todos.filter((t) => t.orderId === orderId && t.admin?.outcome === '已給')
  .map((t) => t.admin.at).sort().pop();

export const safetyText = (p) => [
  `過敏：${p.allergyStatus === '有過敏' ? p.allergy : p.allergyStatus || '尚未詢問'}`,
  `DNR：${p.dnr || '尚未確認'}`,
  p.isolation && p.isolation !== '無' && `隔離：${p.isolation}`,
  p.diet && `飲食：${p.diet}`,
  `跌倒：${p.fallRisk || '未評估'}`,
  `壓傷：${p.pressureRisk || '未評估'}`,
  p.tubeWound && `管路／傷口：${p.tubeWound}${p.tubeDue ? `（更換日 ${p.tubeDue}）` : ''}`,
].filter(Boolean).join('｜');

export function allergyConflicts(p, todos) {
  const items = [
    ...activeOrders(p).filter((o) => o.kind === '藥物').map((o) => orderText(o)),
    ...todos.filter((t) => t.patientId === p.id && t.type === '給藥' && isOpen(t)).map((t) => t.title),
  ];
  return [...new Set(items)].map((x) => ({ x, hit: checkAllergy(p, x) })).filter((r) => r.hit)
    .map((r) => `過敏${r.hit.level === 'block' ? '衝突' : '注意'}：${r.x}（${r.hit.reason}）`);
}

/** 單一來源：儀表板、基本必做、交班都用同一份提醒 */
export function patientWarnings(p, todos, now = nowText()) {
  return [
    ...vitalAlerts(p),
    p.vitals?.updatedAt && staleHours(p.vitals.updatedAt, now) >= 12 && '生命徵象超過 12 小時未更新',
    !news2(p) && (p.pregnant ? '孕產婦：NEWS2 不適用，僅提供單項警示，請併用院內產科預警表' : Number(p.age) < 16 && '兒童：NEWS2 不適用，僅提供單項警示，請併用院內 PEWS'),
    ...pendingCritical(p).map((l) => `危急值未通報：${labName(l)} ${l.value}`),
    ...allergyConflicts(p, todos),
    ...activeOrders(p).filter((o) => o.kind === '藥物' && !freqHours(o.freq) && !/^(stat|once)$/i.test(o.freq.trim())).map((o) => `頻次無法判斷，系統未檢查給藥間隔：${orderText(o)}`),
    ...activeOrders(p).filter((o) => o.kind === '藥物' && isApap(o.drug) && doseMg(o.dose) === null).map((o) => `Acetaminophen 劑量無法換算，請人工核算每日總量：${orderText(o)}`),
    (!p.allergyStatus || p.allergyStatus === '尚未詢問') && '過敏尚未詢問',
    !p.dnr && 'DNR 意願尚未確認',
    !p.diagnosis?.trim() && '缺少主要診斷',
    !p.careNote?.trim() && '缺少照護重點',
    !p.vitals?.updatedAt && '尚無生命徵象',
    ...(p.exams || []).filter((e) => e.status === '已回報').map((e) => `報告未確認：${e.name}`),
    ...todos.filter((t) => t.patientId === p.id && effStatus(t, now) === '逾期').map((t) => `逾期：${t.title}`),
    p.tubeDue && p.tubeDue <= today() && `管路到期／應更換：${p.tubeWound}`,
    Number(p.vitals?.pain) >= 4 && `疼痛 ${p.vitals.pain}/10，需處置後再評估`,
    ...activeOrders(p).filter((o) => o.status === '待醫師補簽').map((o) => `醫囑待醫師補簽：${orderText(o)}`),
    !p.fallRisk && '跌倒風險未評估',
    !p.pressureRisk && '壓傷風險未評估',
  ].filter(Boolean);
}

export function summarize(p, todos) {
  const mine = todos.filter((t) => t.patientId === p.id);
  return {
    patientId: p.id, name: `${p.name}・${p.age} 歲${p.gender} (${p.chartNo})`, bedNo: p.bedNo || '', status: p.status,
    diagnosis: p.diagnosis || '', careNote: p.careNote || '', chiefComplaint: p.chiefComplaint || '',
    admissionDate: p.admissionDate || '', attending: p.attending || '', safety: safetyText(p), vitals: fmtVitals(p),
    warnings: patientWarnings(p, todos),
    abnormal: latestAbnormal(p.labs).map((l) => `${labName(l)} ${l.value} ${l.unit}${critical(l) ? '（危急值）' : ''}`),
    notified: (p.labs || []).filter((l) => !l.voided && l.notify).map((l) => `${labName(l)} ${l.value} → ${l.notify.to} ${l.notify.at}，${l.notify.action}`),
    orders: activeOrders(p).map((o) => {
      const last = lastGiven(mine, o.id);
      return `${orderText(o)}（${o.status}${o.kind === '藥物' ? `，上次給藥 ${last || '無紀錄'}` : ''}）`;
    }),
    open: [
      ...(p.exams || []).filter((e) => !['已確認', '已取消'].includes(e.status)).map((e) => `${e.name}（${e.status}，${e.scheduledAt}）`),
      ...mine.filter(isOpen).sort((a, b) => a.dueAt.localeCompare(b.dueAt)).map((t) => `${t.title}（期限 ${t.dueAt}）`),
    ],
  };
}
export const isActive = (p) => !p.voided && !p.archived;
export const handoverScope = (patients, todos, from) => patients.filter((p) => isActive(p)
  && (p.nurseId === from || todos.some((t) => t.patientId === p.id && t.nurseId === from && isOpen(t))));
/** 接班時比對臨床資料是否變動；提醒文字會隨時間改變，不列入比對 */
export const sameClinical = (a, b) => {
  // 後端回傳的 JSON 欄位順序可能不同，需依欄位名排序後再比
  const strip = (items) => stable(items.map(({ warnings, ...rest }) => rest).sort((x, y) => x.patientId.localeCompare(y.patientId)));
  return strip(a) === strip(b);
};
