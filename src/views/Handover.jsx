import React, { useState } from 'react';
import * as A from '../actions.js';

function Item({ i }) {
  return (
    <div>
      <strong>{i.bedNo} {i.name}</strong>｜{i.status}
      {i.warnings.length > 0 && <div className="notice notice-danger">⚠ {i.warnings.join('；')}</div>}
      <div><strong>S 現況：</strong>{i.diagnosis || '未填診斷'}；{i.careNote || '未填照護重點'}</div>
      <div><strong>B 背景：</strong>入院 {i.admissionDate}；{i.chiefComplaint}；主治 {i.attending || '未填'}<br />{i.safety}</div>
      <div><strong>A 評估：</strong>{i.vitals}；異常檢驗 {i.abnormal.join('、') || '無'}；已通報 {i.notified.join('、') || '無'}</div>
      <div><strong>醫囑：</strong>{i.orders.join('、') || '無'}</div>
      <div><strong>R 待追蹤：</strong>{i.open.join('、') || '無'}</div>
    </div>
  );
}

export default function Handover({ state, user, users, run }) {
  const [to, setTo] = useState('');
  const [note, setNote] = useState('');
  const [ack, setAck] = useState(false);
  const [checked, setChecked] = useState({});
  const pending = state.handovers.filter((h) => !h.time && [h.fromId, h.toId].includes(user.id));
  const mine = pending.find((h) => h.fromId === user.id);
  const items = user.role === 'nurse' && !mine ? A.handoverItems(state, user.id) : [];
  const warnings = items.reduce((n, i) => n + i.warnings.length, 0);
  return (
    <>
      {pending.map((h) => {
        const receiver = h.toId === user.id;
        return (
          <div className="card" key={h.id}>
            <h3 style={{ marginTop: 0 }}>待接班：{h.fromNurse} → {h.toNurse}（{h.sentAt}）</h3>
            <div>備註：{h.note}</div>
            {h.items.map((i) => <div className="sbar" key={i.patientId}><Item i={i} />
              {receiver && <label className="check"><input type="checkbox" checked={!!checked[`${h.id}${i.patientId}`]} onChange={(e) => setChecked({ ...checked, [`${h.id}${i.patientId}`]: e.target.checked })} /> 已核對此病人</label>}</div>)}
            {!receiver && <p>請 {h.toNurse} 登入自己的帳號確認。</p>}
            <div className="row-actions">
              {receiver && <button className="btn btn-primary" disabled={!h.items.every((i) => checked[`${h.id}${i.patientId}`])} onClick={() => run((s) => A.acceptHandover(s, user, h.id))}>確認接班</button>}
              <button className="btn" onClick={() => run((s) => A.withdrawHandover(s, user, h.id))}>撤回交班</button>
            </div>
          </div>
        );
      })}
      {user.role === 'nurse' && !mine && (
        <div className="card">
          <h3 style={{ marginTop: 0 }}>我的交班摘要（SBAR）</h3>
          {!items.length && <div className="muted">你名下沒有需要交班的病人</div>}
          {items.map((i) => <div className="sbar" key={i.patientId}><Item i={i} /></div>)}
          <div className="grid-2">
            <div className="form-row"><label>接班護理師</label><select value={to} onChange={(e) => setTo(e.target.value)} aria-label="接班護理師"><option value="">請選擇</option>{users.filter((u) => u.role === 'nurse' && u.id !== user.id).map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select></div>
            <div className="form-row"><label>交班備註</label><input aria-label="交班備註" maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} /></div>
          </div>
          {warnings > 0 && <label className="check"><input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} /> 我已看到 {warnings} 項提醒，未完成事項會明確交給下一班</label>}
          <button className="btn btn-primary" disabled={!items.length || (warnings > 0 && !ack)} onClick={() => { if (run((s) => A.submitHandover(s, user, to, note, users)) !== false) { setNote(''); setAck(false); } }}>送出交班</button>
        </div>
      )}
      <div className="card"><h3 style={{ marginTop: 0 }}>歷史交班</h3>
        {!state.handovers.some((h) => h.time) && <div className="muted">尚無紀錄</div>}
        {state.handovers.filter((h) => h.time).map((h) => (
          <details key={h.id} style={{ padding: '8px 0' }}><summary>{h.fromShift} → {h.toShift}｜{h.fromNurse} 交給 {h.toNurse}（{h.time}）</summary>{h.items.map((i) => <div className="sbar" key={i.patientId}><Item i={i} /></div>)}</details>
        ))}
      </div>
    </>
  );
}
