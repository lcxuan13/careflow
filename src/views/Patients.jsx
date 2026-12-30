import React, { useState } from 'react';
import * as A from '../actions.js';
import { isOpen } from '../domain/clinical.js';

export default function Patients({ state, user, userName, open, setModal, run }) {
  const [search, setSearch] = useState('');
  const [archived, setArchived] = useState(false);
  const q = search.trim().toLowerCase();
  const list = state.patients.filter((p) => !p.voided && !!p.archived === archived
    && `${p.chartNo} ${p.name} ${p.bedNo} ${p.diagnosis || ''} ${p.chiefComplaint || ''}`.toLowerCase().includes(q));
  const close = (p) => {
    const left = [...state.todos.filter((t) => t.patientId === p.id && isOpen(t)).map((t) => t.title),
      ...p.exams.filter((e) => !['已確認', '已取消'].includes(e.status)).map((e) => e.name)];
    setModal({ type: 'confirm', message: `確定將 ${p.name} 結案？${left.length ? `尚有未完成：${left.join('、')}` : ''}`, action: (s) => A.closePatient(s, user, p.id) });
  };
  return (
    <div className="card">
      <div className="row-actions" style={{ marginBottom: 14 }}>
        <input placeholder="搜尋姓名、床號、病歷號、診斷" value={search} onChange={(e) => setSearch(e.target.value)} />
        <button className="btn" onClick={() => setArchived(!archived)}>{archived ? '返回進行中病人' : '查看已結案清單'}</button>
        <button className="btn btn-primary" onClick={() => setModal({ type: 'patient' })}>新增病人</button>
      </div>
      <div className="table-wrap"><table className="stack">
        <thead><tr><th>床號／姓名</th><th>年齡／性別</th><th>主訴</th><th>狀態</th><th>護理師</th><th>操作</th></tr></thead>
        <tbody>
          {!list.length && <tr><td colSpan={6} className="muted">沒有符合條件的病人</td></tr>}
          {list.map((p) => (
            <tr key={p.id}>
              <td data-label="病人"><div><strong>{p.bedNo} {p.name}</strong><div className="muted">{p.chartNo}</div></div></td>
              <td data-label="年齡／性別" className="nowrap">{p.age}／{p.gender}</td><td data-label="主訴">{p.chiefComplaint}</td><td data-label="狀態" className="nowrap">{archived ? '已結案' : p.status}</td><td data-label="護理師" className="nowrap">{userName(p.nurseId)}</td>
              <td><div className="row-actions">
                <button className="btn btn-sm btn-primary" onClick={() => open(p.id)}>詳細</button>
                {archived ? <button className="btn btn-sm" onClick={() => run((s) => A.reopenPatient(s, user, p.id))}>取消結案</button>
                  : <button className="btn btn-sm" onClick={() => close(p)}>結案</button>}
                <button className="btn btn-sm btn-danger" onClick={() => setModal({ type: 'reason', title: `作廢 ${p.name} 的紀錄`, action: (s, f) => A.voidPatient(s, user, p.id, f) })}>作廢</button>
              </div></td>
            </tr>
          ))}
        </tbody>
      </table></div>
    </div>
  );
}
