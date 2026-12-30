import React, { useState } from 'react';
import * as A from '../actions.js';
import { isOpen, effStatus } from '../domain/clinical.js';

export default function Todos({ state, user, setModal, run }) {
  const [filter, setFilter] = useState('未完成');
  const patient = (id) => state.patients.find((p) => p.id === id);
  const list = state.todos.filter((t) => patient(t.patientId) && !patient(t.patientId).voided)
    .filter((t) => filter === '全部' || (filter === '未完成' ? isOpen(t) : effStatus(t) === filter))
    .sort((a, b) => a.dueAt.localeCompare(b.dueAt));
  return (
    <div className="card">
      <div className="row-actions" style={{ marginBottom: 14 }}>
        <select value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="篩選">{['未完成', '逾期', '已完成', '未給藥', '已取消', '全部'].map((x) => <option key={x}>{x}</option>)}</select>
        <button className="btn btn-primary" onClick={() => setModal({ type: 'todo' })}>新增待辦</button>
      </div>
      <div className="table-wrap"><table className="stack">
        <thead><tr><th>病人</th><th>待辦</th><th>期限</th><th>優先</th><th>狀態</th><th>操作</th></tr></thead>
        <tbody>
          {!list.length && <tr><td colSpan={6} className="muted">沒有符合條件的待辦</td></tr>}
          {list.map((t) => (
            <tr key={t.id}>
              <td data-label="病人" className="nowrap">{patient(t.patientId).bedNo} {patient(t.patientId).name}</td>
              <td data-label="待辦"><div><strong>{t.title}</strong> {t.highAlert && <span className="badge badge-danger">高警訊</span>}<div className="muted">{[t.type, t.note, t.admin?.reason && `${t.admin.outcome}：${t.admin.reason}`, t.cancelReason && `取消：${t.cancelReason}`, t.completedBy && `完成：${t.completedBy}`].filter(Boolean).join('｜')}</div></div></td>
              <td data-label="期限" className="nowrap">{t.dueAt}</td><td data-label="優先">{t.priority}</td>
              <td data-label="狀態"><span className={`badge ${effStatus(t) === '逾期' ? 'badge-danger' : isOpen(t) ? 'badge-info' : 'badge-success'}`}>{effStatus(t)}</span></td>
              <td>{isOpen(t) && user.role === 'nurse' && <div className="row-actions">
                <button className="btn btn-sm btn-success" onClick={() => (t.type === '給藥' ? setModal({ type: 'admin', todo: t }) : run((s) => A.completeTodo(s, user, t.id)))}>{t.type === '給藥' ? '給藥紀錄' : '完成'}</button>
                {t.type !== '給藥' && <><button className="btn btn-sm" onClick={() => setModal({ type: 'todo', todo: t })}>編輯</button>
                  <button className="btn btn-sm btn-danger" onClick={() => setModal({ type: 'reason', title: '取消待辦', action: (s, f) => A.cancelTodo(s, user, t.id, f) })}>取消</button></>}
              </div>}</td>
            </tr>
          ))}
        </tbody>
      </table></div>
    </div>
  );
}
