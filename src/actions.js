// 所有資料變更集中在這裡。成功回傳新的 state，不通過回傳錯誤訊息（字串）
import { nowText, later, today, TIME_RE } from './domain/time.js';
import { validateVitals, latestFrom, news2, specialAlerts, LEVELS, VITAL_FIELDS } from './domain/vitals.js';
import { checkAllergy } from './domain/allergy.js';
import { doseProblem } from './domain/meds.js';
import { LAB_ITEMS, labName } from './domain/labs.js';
import { isOpen, orderText, isHighAlert, EXAM_FLOW, handoverScope, summarize, sameClinical } from './domain/clinical.js';
import { SHIFTS } from './data.js';

export const uid = (prefix) => `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
const findP = (s, id) => s.patients.find((p) => p.id === id);
const line = (user, title, detail) => ({ id: uid('t'), time: nowText(), title, detail: `${detail}（${user.name}）` });
const patch = (s, pid, change, entry) => ({ ...s, patients: s.patients.map((p) => (p.id === pid
  ? { ...p, ...change(p), timeline: entry ? [entry, ...(p.timeline || [])] : p.timeline } : p)) });
const patchItem = (s, pid, list, id, change, entry) => patch(s, pid, (p) => ({ [list]: p[list].map((x) => (x.id === id ? { ...x, ...change } : x)) }), entry);
const patchTodo = (s, id, change) => ({ ...s, todos: s.todos.map((t) => (t.id === id ? { ...t, ...change } : t)) });
const locked = (p) => !p || p.archived || p.voided;
const show = (v) => (v === true ? '是' : v === false ? '否' : v || v === 0 ? v : '空');
const need = (reason) => (!reason?.trim() ? '請填寫原因' : null);

function autoTodo(s, p, kind, title, minutes) {
  const dueAt = later(minutes);
  const open = s.todos.find((t) => t.patientId === p.id && t.auto === kind && isOpen(t));
  // 已有同類待辦時，只在病情需要更早處理時提前期限
  if (open) return dueAt < open.dueAt ? patchTodo(s, open.id, { title, dueAt }) : s;
  return { ...s, todos: [...s.todos, { id: uid('td'), patientId: p.id, auto: kind, title, type: '評估', dueAt, nurseId: p.nurseId, priority: '高', status: '待執行', note: '系統自動建立，時間為示範值' }] };
}

const LABELS = { chartNo: '病歷號', name: '姓名', age: '年齡', gender: '性別', department: '病房', bedNo: '床號', admissionDate: '入院日期', attending: '主治醫師',
  chiefComplaint: '主訴', diagnosis: '診斷', status: '狀態', nurseId: '負責護理師', allergyStatus: '過敏狀態', allergy: '過敏原', dnr: 'DNR', isolation: '隔離', diet: '飲食',
  fallRisk: '跌倒風險', pressureRisk: '壓傷風險', tubeWound: '管路／傷口', tubeDue: '管路更換日', careNote: '照護重點', spo2Scale2: '血氧目標 88–92%', pregnant: '懷孕' };

export function savePatient(s, user, form) {
  const f = { ...form, name: form.name?.trim(), chartNo: form.chartNo?.trim(), bedNo: form.bedNo?.trim() || '' };
  if (!f.name || !f.chartNo) return '請填寫姓名與病歷號';
  if (!(Number.isInteger(Number(f.age)) && f.age !== '' && f.age >= 0 && f.age <= 130)) return '年齡請填 0–130 的整數';
  if (f.allergyStatus === '有過敏' && !f.allergy?.trim()) return '請填寫過敏原與反應';
  if (f.admissionDate > today()) return '入院日期不可晚於今天';
  if (f.tubeDue && !f.tubeWound?.trim()) return '填了管路更換日，請同時填管路名稱';
  const others = s.patients.filter((p) => p.id !== f.id && !p.voided && !p.archived);
  if (others.some((p) => p.chartNo.toLowerCase() === f.chartNo.toLowerCase())) return '病歷號重複';
  if (f.bedNo && others.some((p) => p.bedNo === f.bedNo)) return '床號已有病人使用';
  f.age = Number(f.age);
  if (f.allergyStatus !== '有過敏') f.allergy = '';
  if (!f.id) {
    const p = { ...f, id: uid('p'), visitDate: today(), vitals: {}, vitalsHistory: [], labs: [], exams: [], orders: [], timeline: [line(user, '建立病人資料', f.department)] };
    return { ...s, patients: [...s.patients, p] };
  }
  const old = findP(s, f.id);
  const keys = ['chartNo', 'name', 'age', 'gender', 'department', 'bedNo', 'admissionDate', 'attending', 'chiefComplaint', 'diagnosis', 'status', 'nurseId', 'allergyStatus', 'allergy', 'dnr', 'isolation', 'diet', 'fallRisk', 'pressureRisk', 'tubeWound', 'tubeDue', 'careNote', 'spo2Scale2', 'pregnant'];
  const changed = keys.filter((k) => String(old[k] ?? '') !== String(f[k] ?? ''));
  if (!changed.length) return s;
  return patch(s, f.id, () => Object.fromEntries(changed.map((k) => [k, f[k]])),
    line(user, '更新病人資料', changed.map((k) => (k === 'nurseId' ? '負責護理師已變更' : `${LABELS[k]}「${show(old[k])}」→「${show(f[k])}」`)).join('；')));
}

export const closePatient = (s, user, pid) => patch(s, pid, () => ({ archived: true }), line(user, '病人結案', '移至已結案清單'));
export const reopenPatient = (s, user, pid) => {
  const p = findP(s, pid);
  if (s.patients.some((x) => x.id !== pid && !x.archived && !x.voided && p.bedNo && x.bedNo === p.bedNo)) return `床號 ${p.bedNo} 已有其他病人，請先調整`;
  return patch(s, pid, () => ({ archived: false }), line(user, '取消結案', '復原為進行中'));
};
export const voidPatient = (s, user, pid, { reason }) => need(reason)
  || patch(s, pid, () => ({ voided: { by: user.name, at: nowText(), reason } }), line(user, '作廢病人紀錄', reason));

export function saveVitals(s, user, pid, form) {
  const p = findP(s, pid);
  if (locked(p)) return '病人已結案';
  const values = Object.fromEntries(Object.entries(form).filter(([k, v]) => VITAL_FIELDS[k] && v !== ''));
  if (!Object.keys(values).length) return '請至少輸入一項本次量測值';
  const error = validateVitals(values);
  if (error) return error;
  if (!TIME_RE.test(form.time) || form.time > nowText()) return '量測時間不可空白或晚於現在';
  const history = [...(p.vitalsHistory || []), { id: uid('v'), time: form.time, by: user.name, ...values }];
  const vitals = latestFrom(history);
  let next = patch(s, pid, () => ({ vitalsHistory: history, vitals }),
    line(user, '生命徵象紀錄', Object.entries(values).map(([k, v]) => `${VITAL_FIELDS[k].label} ${v}`).join('／')));
  const n = news2({ ...p, vitals });
  if (n && LEVELS[n.level].recheck) next = autoTodo(next, p, 'news', `NEWS2 ${n.total} 分複評（${LEVELS[n.level].text}）`, LEVELS[n.level].recheck);
  if (specialAlerts({ ...p, vitals }).length) next = autoTodo(next, p, 'special', '兒童／孕產婦異常生命徵象複評', 15);
  if (Number(values.pain) >= 4) next = autoTodo(next, p, 'pain', `疼痛再評估（${values.pain}/10，處置後回評）`, 60);
  if (values.glucose && Number(values.glucose) < 70) next = autoTodo(next, p, 'glucose', `低血糖 ${values.glucose} 處置後複測`, 15);
  return next;
}

export function voidVital(s, user, pid, id, { reason }) {
  if (need(reason)) return need(reason);
  const p = findP(s, pid);
  const history = p.vitalsHistory.map((h) => (h.id === id ? { ...h, voided: { by: user.name, at: nowText(), reason } } : h));
  return patch(s, pid, () => ({ vitalsHistory: history, vitals: latestFrom(history) }), line(user, '作廢生命徵象', reason));
}

export function saveLab(s, user, pid, form) {
  const p = findP(s, pid);
  if (locked(p)) return '病人已結案';
  if (!form.code) return '請選擇檢驗項目';
  const item = form.code === 'OTHER' ? form.item?.trim() : LAB_ITEMS[form.code].name;
  if (!item) return '請填寫項目名稱';
  if (form.value === '' || Number.isNaN(Number(form.value))) return '檢驗數值必須是數字';
  if (form.min !== '' && form.max !== '' && Number(form.min) > Number(form.max)) return '參考下限不可大於上限';
  if (!TIME_RE.test(form.time) || form.time > nowText()) return '檢驗時間不可空白或晚於現在';
  const lab = { ...form, item, value: Number(form.value) };
  const entry = line(user, form.id ? '修改檢驗數值' : '新增檢驗', `${item} ${form.value} ${form.unit}`);
  if (!form.id) return patch(s, pid, (x) => ({ labs: [{ ...lab, id: uid('l') }, ...x.labs] }), entry);
  return patch(s, pid, (x) => ({ labs: x.labs.map((l) => {
    if (l.id !== form.id) return l;
    if (l.code === lab.code && l.value === lab.value && l.time === lab.time) return { ...l, ...lab };
    const { history = [], notify, ...before } = l;
    const { notify: stale, history: h, ...rest } = lab; // 數值改了，原通報不再適用
    return { ...rest, history: [...history, { ...before, notify, changedBy: user.name, changedAt: nowText() }] };
  }) }), entry);
}
export const voidLab = (s, user, pid, id, { reason }) => need(reason)
  || patchItem(s, pid, 'labs', id, { voided: { by: user.name, at: nowText(), reason } }, line(user, '作廢檢驗', reason));

export function notifyLab(s, user, pid, id, form) {
  if (!form.to?.trim() || !form.action?.trim() || !form.readback) return '請填通報對象、處置，並確認已覆誦';
  const p = findP(s, pid);
  const lab = p.labs.find((l) => l.id === id);
  const next = patchItem(s, pid, 'labs', id, { notify: { to: form.to, action: form.action, by: user.name, at: nowText() } },
    line(user, '危急值通報', `${labName(lab)} ${lab.value} → ${form.to}；${form.action}`));
  return autoTodo(next, p, `crit-${id}`, `危急值追蹤：${labName(lab)} ${lab.value}（評估、處置、複檢）`, 60);
}

export function saveOrder(s, user, pid, form) {
  const p = findP(s, pid);
  if (locked(p)) return '病人已結案';
  const med = form.kind === '藥物';
  if (med && !(form.drug?.trim() && form.dose?.trim() && form.route && form.freq?.trim())) return '藥名、劑量、途徑、頻次都要填';
  if (!med && !form.text?.trim()) return '請填寫醫囑內容';
  const doctor = user.role === 'doctor';
  if (!doctor && !form.by?.trim()) return '請填開立醫師姓名';
  if (!doctor && !form.readback) return '請確認已覆誦醫囑';
  const order = { id: uid('o'), kind: form.kind, at: nowText(), by: doctor ? user.name : form.by.trim(), status: doctor ? '已確認' : '待醫師補簽', enteredBy: user.name,
    ...(med ? { drug: form.drug.trim(), dose: form.dose.trim(), route: form.route, freq: form.freq.trim(), prn: !!form.prn } : { text: form.text.trim() }) };
  if (med) {
    if (p.allergyStatus !== '有過敏' && p.allergyStatus !== '無已知過敏') return '開立藥物前須先詢問並記錄過敏狀態';
    const hit = checkAllergy(p, orderText(order));
    if (hit?.level === 'block') return `已阻止：${hit.reason}`;
    if (hit && !form.override?.trim()) return `${hit.reason}。如醫師確認仍要使用，請填寫理由`;
    if (hit) order.override = form.override.trim();
  }
  return patch(s, pid, (x) => ({ orders: [order, ...x.orders] }), line(user, '新增醫囑', orderText(order)));
}

export const cosignOrder = (s, user, pid, oid) => (user.role !== 'doctor' ? '只有醫師能補簽'
  : patchItem(s, pid, 'orders', oid, { status: '已確認', cosignedBy: user.name, cosignedAt: nowText() }, line(user, '醫囑補簽', orderText(findP(s, pid).orders.find((o) => o.id === oid)))));

export function stopOrder(s, user, pid, oid, { reason }) {
  if (user.role !== 'doctor') return '只有醫師能停用醫囑';
  if (need(reason)) return need(reason);
  const next = patchItem(s, pid, 'orders', oid, { status: '已停用', stoppedBy: user.name, stoppedAt: nowText(), stopReason: reason }, line(user, '停用醫囑', reason));
  return { ...next, todos: next.todos.map((t) => (t.orderId === oid && isOpen(t) ? { ...t, status: '已取消', cancelReason: `醫囑停用：${reason}`, cancelledBy: user.name } : t)) };
}

export function scheduleMed(s, user, pid, oid, form) {
  const p = findP(s, pid);
  const order = p.orders.find((o) => o.id === oid);
  if (locked(p) || !order || order.status === '已停用') return '醫囑已停用或病人已結案';
  if (!TIME_RE.test(form.dueAt)) return '請填寫給藥時間';
  if (checkAllergy(p, orderText(order))?.level === 'block') return '藥物與過敏紀錄衝突，請通知醫師';
  return { ...s, todos: [...s.todos, { id: uid('td'), patientId: pid, orderId: oid, type: '給藥', title: orderText(order), highAlert: isHighAlert(order.drug), dueAt: form.dueAt, nurseId: form.nurseId || p.nurseId, priority: '高', status: '待執行', note: '' }] };
}

export function recordAdmin(s, user, todoId, form) {
  const t = s.todos.find((x) => x.id === todoId);
  if (!t || !isOpen(t)) return '此給藥已處理過';
  const p = findP(s, t.patientId);
  const order = p.orders.find((o) => o.id === t.orderId);
  if (form.outcome !== '已給') {
    if (need(form.reason)) return need(form.reason);
    if (form.outcome === '延後') {
      if (!TIME_RE.test(form.newDue) || form.newDue <= nowText()) return '請填寫新的給藥時間（需晚於現在）';
      return patch(patchTodo(s, todoId, { dueAt: form.newDue, delays: [...(t.delays || []), { from: t.dueAt, reason: form.reason, by: user.name }], note: `延後：${form.reason}` }),
        p.id, () => ({}), line(user, '給藥延後', `${t.title}：${form.reason}`));
    }
    return patch(patchTodo(s, todoId, { status: '未給藥', admin: { outcome: form.outcome, reason: form.reason, by: user.id, byName: user.name, at: nowText() } }),
      p.id, () => ({}), line(user, form.outcome === '拒絕' ? '病人拒絕服藥' : '未給藥', `${t.title}：${form.reason}`));
  }
  if (!order || order.status === '已停用') return '醫囑已停用，不可給藥';
  if (p.allergyStatus === '尚未詢問') return '請先確認過敏狀態';
  if (checkAllergy(p, t.title)?.level === 'block') return '藥物與過敏紀錄衝突，未記錄，請通知醫師';
  if (!form.checked) return '請逐項完成核對';
  if (!TIME_RE.test(form.at) || form.at > nowText()) return '實際給藥時間不可空白或晚於現在';
  if (order.prn && need(form.reason)) return 'PRN 藥物請填給藥原因';
  const problem = doseProblem(p, s.todos, t, order, form.at, form.earlyReason);
  if (problem) return `${problem}，未記錄，請與醫師確認`;
  const high = t.highAlert || isHighAlert(t.title);
  if (high && !form.witness) return '高警訊藥物需第二位護理師覆核';
  if (high && (form.witness.user.id === user.id || form.witness.user.role !== 'nurse')) return '須由另一位護理師覆核';
  const admin = { outcome: '已給', at: form.at, by: user.id, byName: user.name, reason: form.reason || '',
    ...(form.earlyReason?.trim() ? { earlyReason: form.earlyReason.trim() } : {}),
    ...(high ? { witnessId: form.witness.user.id, witnessName: form.witness.user.name, witnessToken: form.witness.token } : {}) };
  return patch(patchTodo(s, todoId, { status: '已完成', completedAt: nowText(), completedBy: user.name, admin }),
    p.id, () => ({}), line(user, '給藥完成', `${t.title}，實際時間 ${form.at}${admin.earlyReason ? `，提早給藥理由：${admin.earlyReason}` : ''}${high ? `，覆核 ${admin.witnessName}` : ''}`));
}

export function saveTodo(s, user, form) {
  if (!form.patientId || !form.title?.trim()) return '請選擇病人並填寫待辦名稱';
  if (locked(findP(s, form.patientId))) return '病人已結案，不能新增待辦';
  if (!TIME_RE.test(form.dueAt)) return '請填寫執行期限';
  if (!form.id) return { ...s, todos: [...s.todos, { ...form, id: uid('td'), createdAt: nowText() }] };
  if (!isOpen(s.todos.find((t) => t.id === form.id) || { status: '已取消' })) return '此待辦已結束';
  return patchTodo(s, form.id, form);
}
export const completeTodo = (s, user, id) => (s.todos.find((t) => t.id === id)?.type === '給藥' ? '給藥請用「給藥紀錄」完成'
  : patchTodo(s, id, { status: '已完成', completedAt: nowText(), completedBy: user.name }));
export const cancelTodo = (s, user, id, { reason }) => need(reason) || patchTodo(s, id, { status: '已取消', cancelReason: reason, cancelledBy: user.name, cancelledAt: nowText() });

export function saveExam(s, user, pid, form) {
  if (locked(findP(s, pid))) return '病人已結案';
  if (!form.name?.trim()) return '請輸入檢查名稱';
  if (!TIME_RE.test(form.scheduledAt)) return '請填寫檢查日期時間';
  if (form.id) return patchItem(s, pid, 'exams', form.id, form, line(user, '檢查改期／修改', `${form.name} → ${form.scheduledAt}`));
  return patch(s, pid, (p) => ({ exams: [{ ...form, id: uid('e'), status: '已排程' }, ...p.exams] }), line(user, '新增檢查', form.name));
}
export function advanceExam(s, user, pid, id, form = {}) {
  const exam = findP(s, pid).exams.find((e) => e.id === id);
  const status = EXAM_FLOW[EXAM_FLOW.indexOf(exam.status) + 1];
  if (!status) return '檢查已完成流程';
  if (status === '已回報' && !form.result?.trim()) return '請填寫報告摘要';
  return patchItem(s, pid, 'exams', id, { status, ...(status === '已回報' ? { result: form.result.trim() } : {}) }, line(user, `檢查${status}`, exam.name));
}
export const cancelExam = (s, user, pid, id, { reason }) => need(reason)
  || patchItem(s, pid, 'exams', id, { status: '已取消', cancelReason: reason }, line(user, '取消檢查', reason));

// 病情較急的病人排前面
export const handoverItems = (s, fromId) => handoverScope(s.patients, s.todos, fromId)
  .sort((a, b) => (news2(b)?.total || 0) - (news2(a)?.total || 0)).map((p) => summarize(p, s.todos));

export function submitHandover(s, user, toId, note, users) {
  if (user.role !== 'nurse') return '僅護理師可交班';
  if (s.handovers.some((h) => !h.time && h.fromId === user.id)) return '你已有一筆待確認交班';
  if (!toId || toId === user.id) return '請選擇本人以外的接班護理師';
  const items = handoverItems(s, user.id);
  if (!items.length) return '你名下沒有需要交班的病人';
  const shift = SHIFTS.find((x) => x.id === s.shift);
  return { ...s, handovers: [{ id: uid('ho'), sentAt: nowText(), fromId: user.id, toId, fromNurse: user.name, toNurse: users.find((u) => u.id === toId).name,
    fromShift: shift.name, nextShiftId: shift.next, toShift: SHIFTS.find((x) => x.id === shift.next).name, note: note || '無額外備註', items }, ...s.handovers] };
}

export function acceptHandover(s, user, id) {
  const h = s.handovers.find((x) => x.id === id);
  if (!h || h.time) return '這筆交班已處理';
  if (user.id !== h.toId) return '須由接班護理師本人確認';
  if (!sameClinical(handoverItems(s, h.fromId), h.items)) return '送出後病人資料有變動，請交班者撤回後重新送出';
  const ids = h.items.map((i) => i.patientId);
  return { ...s, shift: h.nextShiftId,
    handovers: s.handovers.map((x) => (x.id === id ? { ...x, time: nowText() } : x)),
    patients: s.patients.map((p) => (ids.includes(p.id) && p.nurseId === h.fromId ? { ...p, nurseId: h.toId, timeline: [line(user, '完成交班', `${h.fromNurse} → ${h.toNurse}`), ...p.timeline] } : p)),
    todos: s.todos.map((t) => (ids.includes(t.patientId) && t.nurseId === h.fromId && isOpen(t) ? { ...t, nurseId: h.toId, transferredFrom: h.fromNurse } : t)) };
}
export function withdrawHandover(s, user, id) {
  const h = s.handovers.find((x) => x.id === id);
  if (!h || h.time || ![h.fromId, h.toId].includes(user.id)) return '只有交班者或接班者可撤回';
  return { ...s, handovers: s.handovers.filter((x) => x.id !== id) };
}
