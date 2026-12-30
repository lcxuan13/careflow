import React from 'react';
import { isActive, isOpen, effStatus, patientWarnings, safetyText } from '../domain/clinical.js';
import { news2, specialAlerts } from '../domain/vitals.js';
import { latestAbnormal } from '../domain/labs.js';
import { NewsBadge } from '../ui/components.jsx';

const RANK = { high: 3, medium: 2, single: 1, low: 0 };
const rank = (p) => (specialAlerts(p).length ? 3 : RANK[news2(p)?.level] || 0);
export const byUrgency = (todos) => (a, b) => rank(b) - rank(a)
  || patientWarnings(b, todos).length - patientWarnings(a, todos).length;

export default function Dashboard({ state, user, userName, open }) {
  const active = state.patients.filter(isActive);
  const todos = state.todos.filter((t) => isOpen(t) && active.some((p) => p.id === t.patientId));
  const stats = [
    [`我負責的病人（全病房 ${active.length}）`, active.filter((p) => p.nurseId === user.id).length],
    [`未完成待辦（逾期 ${todos.filter((t) => effStatus(t) === '逾期').length}）`, todos.length],
    ['生命徵象需評估', active.filter((p) => rank(p) > 0).length],
    ['異常檢驗', active.reduce((n, p) => n + latestAbnormal(p.labs).length, 0)],
  ];
  return (
    <>
      <div className="stats-grid">{stats.map(([label, value]) => <div className="stat-card" key={label}><div className="stat-label">{label}</div><div className="stat-value">{value}</div></div>)}</div>
      <div className="card">
        <h3 style={{ marginTop: 0 }}>病人清單（依緊急程度排序）</h3>
        <div className="table-wrap"><table className="stack">
          <thead><tr><th>床號／姓名</th><th>診斷／安全資訊</th><th>早期預警</th><th>提醒</th><th>護理師</th><th>操作</th></tr></thead>
          <tbody>
            {!active.length && <tr><td colSpan={6} className="muted">目前沒有進行中病人</td></tr>}
            {[...active].sort(byUrgency(state.todos)).map((p) => {
              const w = patientWarnings(p, state.todos);
              return (
                <tr key={p.id}>
                  <td data-label="病人"><div><strong>{p.bedNo} {p.name}</strong><div className="muted">{p.chartNo}</div></div></td>
                  <td data-label="診斷"><div><div>{p.diagnosis}</div><div className="muted">{safetyText(p)}</div></div></td>
                  <td data-label="早期預警"><NewsBadge p={p} /></td>
                  <td data-label="提醒"><div>{w.length ? <><span className="badge badge-warning">{w.length} 項</span><div className="muted">{w[0]}</div></> : '無'}</div></td>
                  <td data-label="護理師" className="nowrap">{userName(p.nurseId)}</td>
                  <td><button className="btn btn-sm btn-primary" onClick={() => open(p.id)}>詳細資料</button></td>
                </tr>
              );
            })}
          </tbody>
        </table></div>
      </div>
    </>
  );
}
