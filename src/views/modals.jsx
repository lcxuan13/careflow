import React, { useState } from 'react';
import * as A from '../actions.js';
import { api } from '../api.js';
import { FormModal, Modal, Field, Who } from '../ui/components.jsx';
import { DEPARTMENTS, STATUSES } from '../data.js';
import { VITAL_FIELDS } from '../domain/vitals.js';
import { LAB_ITEMS, refRange, labName } from '../domain/labs.js';
import { checkAllergy } from '../domain/allergy.js';
import { orderText, lastGiven, isActive, isHighAlert } from '../domain/clinical.js';
import { nowText, later } from '../domain/time.js';

const RISK = [['', '未評估'], '低風險', '中風險', '高風險'];

export default function Modals({ modal, close, state, user, users, run }) {
  if (!modal) return null;
  const { type } = modal;
  const p = state.patients.find((x) => x.id === modal.pid);
  const nurses = users.filter((u) => u.role === 'nurse').map((u) => [u.id, u.name]);
  const props = { onClose: close, header: p && <Who p={p} /> };

  if (type === 'reason') return <FormModal title={modal.title} onClose={close} initial={{ reason: '' }} submitText="確定"
    fields={[{ k: 'reason', label: '原因', required: true, wide: true }]} onSubmit={(f) => run((s) => modal.action(s, f))} />;
  if (type === 'confirm') return <FormModal title="確認操作" onClose={close} initial={{}} fields={[]} submitText="確定"
    header={<p>{modal.message}</p>} onSubmit={() => run(modal.action)} />;

  if (type === 'patient') {
    const initial = modal.patient || { chartNo: '', name: '', age: '', gender: '男', department: DEPARTMENTS[0], status: STATUSES[0], nurseId: user.role === 'nurse' ? user.id : nurses[0]?.[0], allergyStatus: '尚未詢問', allergy: '', dnr: '', isolation: '無', bedNo: '', admissionDate: nowText().slice(0, 10) };
    return <FormModal title={modal.patient ? '編輯病人' : '新增病人'} onClose={close} initial={initial} onSubmit={(f) => run((s) => A.savePatient(s, user, f))} fields={(f) => [
      { k: 'chartNo', label: '病歷號', required: true, max: 30 }, { k: 'name', label: '姓名／匿名代碼', required: true, max: 50 },
      { k: 'age', label: '年齡', type: 'number', required: true }, { k: 'gender', label: '性別', options: ['男', '女', '其他'] },
      { k: 'bedNo', label: '床號', max: 20 }, { k: 'department', label: '病房', options: DEPARTMENTS },
      { k: 'admissionDate', label: '入院日期', type: 'date' }, { k: 'attending', label: '主治醫師', max: 50 },
      { k: 'status', label: '病人狀態', options: STATUSES }, { k: 'nurseId', label: '負責護理師', options: nurses },
      { k: 'chiefComplaint', label: '主訴', wide: true }, { k: 'diagnosis', label: '診斷', wide: true, max: 200 },
      { k: 'allergyStatus', label: '過敏狀態', options: ['尚未詢問', '無已知過敏', '有過敏'] },
      { k: 'allergy', label: '過敏原（反應寫在括號內）', disabled: f.allergyStatus !== '有過敏', placeholder: 'Penicillin（皮疹）', max: 200 },
      { k: 'dnr', label: 'DNR／急救意願', options: [['', '尚未確認'], '全力急救', 'DNR', '部分急救（詳見醫囑）'] },
      { k: 'isolation', label: '隔離', options: ['無', '接觸隔離', '飛沫隔離', '空氣隔離', '保護隔離'] },
      { k: 'diet', label: '飲食', max: 50 }, { k: 'spo2Scale2', label: '血氧目標 88–92%（醫師指定，NEWS2 量表 2）', type: 'checkbox' },
      { k: 'pregnant', label: '懷孕中（不使用 NEWS2）', type: 'checkbox' },
      { k: 'fallRisk', label: '跌倒風險', options: RISK }, { k: 'pressureRisk', label: '壓傷風險', options: RISK },
      { k: 'tubeWound', label: '管路／傷口', max: 100 }, { k: 'tubeDue', label: '管路到期／更換日', type: 'date' },
      { k: 'careNote', label: '照護重點', type: 'textarea', wide: true, max: 500 },
    ]} />;
  }

  if (type === 'vitals') return <FormModal title="新增生命徵象" {...props} initial={{ time: nowText(), ...Object.fromEntries(Object.keys(VITAL_FIELDS).map((k) => [k, ''])) }}
    onSubmit={(f) => run((s) => A.saveVitals(s, user, p.id, f))}
    fields={[{ k: 'time', label: '實際量測時間', type: 'datetime', wide: true },
      ...Object.entries(VITAL_FIELDS).map(([k, f]) => ({ k, label: `${f.label}${f.unit ? ` (${f.unit})` : ''}`, options: f.options && [['', '本次未評估'], ...f.options] }))]} />;

  if (type === 'lab') return <FormModal title={modal.lab ? '修改檢驗' : '新增檢驗'} {...props}
    initial={modal.lab || { code: '', item: '', value: '', unit: '', min: '', max: '', time: nowText() }}
    onChange={(next, k) => (k === 'code' ? { ...next, ...refRange(next.code, p.gender), item: '' } : next)}
    onSubmit={(f) => run((s) => A.saveLab(s, user, p.id, f))} fields={(f) => [
      { k: 'code', label: '項目', required: true, options: [['', '請選擇'], ...Object.entries(LAB_ITEMS).map(([k, v]) => [k, v.name])] },
      ...(f.code === 'OTHER' ? [{ k: 'item', label: '項目名稱', required: true, max: 50 }] : []),
      { k: 'value', label: '數值', type: 'number', required: true },
      { k: 'unit', label: '單位', disabled: f.code !== 'OTHER' },
      { k: 'time', label: '採檢時間', type: 'datetime' },
      { k: 'min', label: '參考下限', type: 'number' }, { k: 'max', label: '參考上限', type: 'number' },
    ]} />;

  if (type === 'notify') return <FormModal title={`危急值通報：${labName(modal.lab)} ${modal.lab.value} ${modal.lab.unit}`} {...props} initial={{ to: '', action: '', readback: false }}
    onSubmit={(f) => run((s) => A.notifyLab(s, user, p.id, modal.lab.id, f))}
    fields={[{ k: 'to', label: '通報對象', required: true, max: 50 }, { k: 'action', label: '醫囑／處置', required: true, type: 'textarea', wide: true }, { k: 'readback', label: '已覆誦確認', type: 'checkbox' }]} />;

  if (type === 'order') return <FormModal title={user.role === 'doctor' ? '開立醫囑' : '代登口頭醫囑（待醫師補簽）'} onClose={close}
    header={(f) => { const hit = f.kind === '藥物' && checkAllergy(p, f.drug || ''); return <><Who p={p} />{hit && <div className="notice notice-danger">{hit.level === 'block' ? '不可開立：' : '交叉過敏提醒：'}{hit.reason}</div>}</>; }}
    initial={{ kind: '藥物', route: 'PO' }} onSubmit={(f) => run((s) => A.saveOrder(s, user, p.id, f))} fields={(f) => [
      { k: 'kind', label: '類型', options: ['藥物', '處置'] },
      ...(f.kind === '藥物' ? [{ k: 'drug', label: '藥名', required: true, max: 80 }, { k: 'dose', label: '劑量', required: true, max: 40 },
        { k: 'route', label: '途徑', options: ['PO', 'IV', 'IM', 'SC', '吸入', '外用', '其他'] }, { k: 'freq', label: '頻次', required: true, placeholder: 'q6h／TID／STAT', max: 40 },
        { k: 'prn', label: 'PRN（需要時）', type: 'checkbox' },
        ...(checkAllergy(p, f.drug || '')?.level === 'warn' ? [{ k: 'override', label: '仍要使用的理由', required: true, wide: true }] : [])]
        : [{ k: 'text', label: '醫囑內容', type: 'textarea', required: true, wide: true }]),
      ...(user.role === 'doctor' ? [] : [{ k: 'by', label: '開立醫師', required: true, max: 50 }, { k: 'readback', label: '已向醫師覆誦並確認', type: 'checkbox' }]),
    ]} />;

  if (type === 'schedule') return <FormModal title={`排定給藥：${orderText(modal.order)}`} {...props} initial={{ dueAt: later(30), nurseId: p.nurseId }}
    onSubmit={(f) => run((s) => A.scheduleMed(s, user, p.id, modal.order.id, f))}
    fields={[{ k: 'dueAt', label: '預定給藥時間', type: 'datetime' }, { k: 'nurseId', label: '負責護理師', options: nurses }]} />;

  if (type === 'admin') return <AdminModal todo={modal.todo} state={state} user={user} run={run} close={close} />;

  if (type === 'todo') {
    const initial = modal.todo || { patientId: modal.pid || '', title: '', type: '檢查追蹤', dueAt: '', nurseId: user.role === 'nurse' ? user.id : nurses[0]?.[0], priority: '中', status: '待執行', note: '' };
    return <FormModal title={modal.todo ? '編輯待辦' : '新增待辦'} onClose={close} initial={initial} onSubmit={(f) => run((s) => A.saveTodo(s, user, f))} fields={[
      { k: 'patientId', label: '病人', required: true, options: [['', '請選擇病人'], ...state.patients.filter(isActive).map((x) => [x.id, `${x.bedNo} ${x.name}`])] },
      { k: 'title', label: '待辦名稱', required: true, max: 200 },
      { k: 'type', label: '類型（給藥請由醫囑排定）', options: ['檢驗', '檢查追蹤', '會診追蹤', '治療', '照護', '評估', '交班', '其他'] },
      { k: 'dueAt', label: '執行期限', type: 'datetime', required: true },
      { k: 'priority', label: '優先程度', options: ['高', '中', '低'] }, { k: 'status', label: '狀態', options: ['待執行', '執行中'] },
      { k: 'nurseId', label: '負責護理師', options: nurses }, { k: 'note', label: '備註（未完成寫原因與下一步）', type: 'textarea', wide: true },
    ]} />;
  }

  if (type === 'exam') return <FormModal title={modal.exam ? '修改／改期檢查' : '新增檢查'} {...props} initial={modal.exam || { type: '抽血', name: '', scheduledAt: later(60), prep: '' }}
    onSubmit={(f) => run((s) => A.saveExam(s, user, p.id, f))} fields={[
      { k: 'type', label: '類型', options: ['抽血', '影像', '心電圖', '其他'] }, { k: 'name', label: '檢查名稱', required: true, max: 100 },
      { k: 'scheduledAt', label: '排程時間', type: 'datetime' }, { k: 'prep', label: '檢查前準備（NPO、顯影劑過敏、同意書）', type: 'textarea', wide: true }]} />;

  if (type === 'result') return <FormModal title={`登錄報告：${modal.exam.name}`} {...props} initial={{ result: '' }}
    onSubmit={(f) => run((s) => A.advanceExam(s, user, p.id, modal.exam.id, f))} fields={[{ k: 'result', label: '報告摘要', type: 'textarea', required: true, wide: true }]} />;
  return null;
}

const CHECKS = ['病人正確（兩種識別方式，不只看床號）', '藥物正確', '劑量正確', '途徑正確', '時間正確', '過敏與醫囑已確認'];

function AdminModal({ todo, state, user, run, close }) {
  const p = state.patients.find((x) => x.id === todo.patientId);
  const order = p.orders.find((o) => o.id === todo.orderId);
  const [f, setF] = useState({ outcome: '已給', at: nowText(), reason: '', earlyReason: '', newDue: later(60), ticks: {}, username: '', password: '' });
  const [error, setError] = useState('');
  const set = (k) => (v) => setF((old) => ({ ...old, [k]: v }));
  const given = f.outcome === '已給';
  const high = todo.highAlert || isHighAlert(todo.title);
  const submit = async () => {
    let witness;
    if (given && high) {
      try { witness = await api.witness(f.username, f.password, todo.id); } catch (e) { return setError(e.message); }
    }
    if (run((s) => A.recordAdmin(s, user, todo.id, { ...f, checked: CHECKS.every((c) => f.ticks[c]), witness })) !== false) close();
    return null;
  };
  return (
    <Modal title="給藥紀錄" onClose={close}>
      <Who p={p} />
      <div className="notice"><strong>{todo.title}</strong>｜預定 {todo.dueAt}{order && <div>上次給藥：{lastGiven(state.todos, order.id) || '無紀錄'}</div>}</div>
      {high && <div className="notice notice-danger">高警訊藥物：需第二位護理師覆核</div>}
      <Field f={{ label: '結果', options: ['已給', '未給', '拒絕', '延後'] }} value={f.outcome} onChange={set('outcome')} />
      {given && CHECKS.map((c) => <Field key={c} f={{ label: c, type: 'checkbox' }} value={f.ticks[c]} onChange={(v) => set('ticks')({ ...f.ticks, [c]: v })} />)}
      {given && <Field f={{ label: '實際給藥時間', type: 'datetime' }} value={f.at} onChange={set('at')} />}
      <Field f={{ label: given ? (order?.prn ? 'PRN 給藥原因' : '備註') : '原因', required: !given || order?.prn }} value={f.reason} onChange={set('reason')} />
      {given && order && !order.prn && <Field f={{ label: '提早給藥理由（間隔不足時才需填）' }} value={f.earlyReason} onChange={set('earlyReason')} />}
      {f.outcome === '延後' && <Field f={{ label: '新的給藥時間', type: 'datetime' }} value={f.newDue} onChange={set('newDue')} />}
      {given && high && <div className="grid-2">
        <Field f={{ label: '覆核者帳號' }} value={f.username} onChange={set('username')} />
        <Field f={{ label: '覆核者密碼', type: 'password' }} value={f.password} onChange={set('password')} />
      </div>}
      {error && <div className="notice notice-danger" role="alert">{error}</div>}
      <div className="modal-actions"><button className="btn" onClick={close}>取消</button><button className="btn btn-success" onClick={submit}>儲存紀錄</button></div>
    </Modal>
  );
}
