import React, { useEffect, useRef, useState } from 'react';
import { LayoutDashboard, Users, ClipboardList, ArrowLeftRight, Settings as Gear, CheckCircle2, LogOut } from 'lucide-react';
import { api } from './api.js';
import { useStore } from './useStore.js';
import { SHIFTS } from './data.js';
import { isActive } from './domain/clinical.js';
import { pendingCritical, labName } from './domain/labs.js';
import { news2, specialAlerts } from './domain/vitals.js';
import Dashboard from './views/Dashboard.jsx';
import Checklist from './views/Checklist.jsx';
import Patients from './views/Patients.jsx';
import PatientDetail from './views/PatientDetail.jsx';
import Todos from './views/Todos.jsx';
import Handover from './views/Handover.jsx';
import Settings from './views/Settings.jsx';
import Modals from './views/modals.jsx';

const NAV = [['dashboard', '儀表板總覽', LayoutDashboard], ['checklist', '基本必做', CheckCircle2], ['patients', '病人管理', Users],
  ['todos', '待辦追蹤', ClipboardList], ['handover', '交班管理', ArrowLeftRight], ['settings', '系統設定', Gear]];

function Login({ onLogin }) {
  const [f, setF] = useState({ username: '', password: '' });
  const [error, setError] = useState('');
  const submit = async (e) => { e.preventDefault(); try { onLogin(await api.login(f.username.trim(), f.password)); } catch (x) { setError(x.message); } };
  return (
    <form className="login card" onSubmit={submit}>
      <h2 style={{ marginTop: 0 }}>CareFlow</h2>
      <p className="muted">護理工作管理與交班系統（作品集原型，全部為虛構資料）</p>
      <div className="form-row"><label htmlFor="u">帳號</label><input id="u" autoComplete="username" value={f.username} onChange={(e) => setF({ ...f, username: e.target.value })} /></div>
      <div className="form-row"><label htmlFor="p">密碼</label><input id="p" type="password" autoComplete="current-password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} /></div>
      {error && <div className="notice notice-danger" role="alert">{error}</div>}
      <button className="btn btn-primary">登入</button>
      {api.demo && <p className="muted">展示帳號：lin／chen（護理師）、dr（醫師），密碼 demo1234</p>}
    </form>
  );
}

export default function App() {
  const [user, setUser] = useState(undefined);
  useEffect(() => { api.me().then(setUser).catch(() => setUser(null)); }, []);
  if (user === undefined) return <div className="login muted">載入中…</div>;
  if (!user) return <Login onLogin={setUser} />;
  return <Workspace key={user.id} user={user} onLogout={async () => { await api.logout().catch(() => {}); setUser(null); }} />;
}

function Workspace({ user, onLogout }) {
  const [view, setView] = useState('dashboard');
  const [pid, setPid] = useState(null);
  const [modal, setModal] = useState(null);
  const [users, setUsers] = useState([user]);
  const [message, setMessage] = useState('');
  const paused = useRef(false);
  paused.current = !!modal;
  const { state, stateRef, pending, discard, update, ready, status, problem, clearProblem } = useStore(user, paused, onLogout);
  const timer = useRef(null);
  const toast = (m) => { setMessage(m); clearTimeout(timer.current); timer.current = setTimeout(() => setMessage(''), 4000); };
  const refreshUsers = () => api.users().then(setUsers).catch(() => {});
  useEffect(() => { refreshUsers(); }, [ready]);
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 30000); return () => clearInterval(t); }, []);

  // 所有操作都套用在最新的 state 上
  const run = (action) => {
    const next = action(stateRef.current);
    if (typeof next === 'string') { toast(next); return false; }
    update(next);
    toast('已記錄');
    return true;
  };
  const open = (id) => { setPid(id); setView('detail'); };
  useEffect(() => { window.scrollTo(0, 0); }, [view, pid]);
  const userName = (id) => users.find((u) => u.id === id)?.name || '未指派';
  const shared = { state, user, users, userName, run, update, open, setModal, toast, refreshUsers };
  const patient = state.patients.find((p) => p.id === pid);
  const active = state.patients.filter(isActive);
  const urgent = [
    ...active.flatMap((x) => specialAlerts(x).map((w) => `${x.bedNo} ${x.name} ${w}`)),
    ...active.filter((p) => news2(p)?.level === 'high').map((p) => `${p.bedNo} ${p.name} NEWS2 ${news2(p).total}`),
    ...active.flatMap((p) => pendingCritical(p).map((l) => `${p.bedNo} ${p.name} ${labName(l)} ${l.value} 未通報`)),
  ];
  const shift = SHIFTS.find((s) => s.id === state.shift);

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand"><div>CareFlow<span>護理工作管理與交班系統</span></div></div>
        {NAV.map(([id, label, Icon]) => <button key={id} className={`nav-btn ${view === id || (id === 'patients' && view === 'detail') ? 'active' : ''}`} onClick={() => setView(id)}><Icon size={18} /> {label}</button>)}
      </aside>
      <main className="main">
        <header className="topbar">
          <div><strong>一般病房</strong><div className="muted">{shift.name}（{shift.time}）｜{user.name}</div><div className="muted" data-testid="status">● {status}</div></div>
          <div className="topbar-controls">
            <select aria-label="班別" value={state.shift} onChange={(e) => update({ ...stateRef.current, shift: e.target.value })}>{SHIFTS.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
            <button className="btn" onClick={() => { if (pending() && !window.confirm('還有修改沒有送出，登出會遺失。確定登出？')) return; discard(); onLogout(); }}><LogOut size={16} /> 登出</button>
          </div>
        </header>
        <div className="notice"><strong>作品集原型：只使用虛構資料，不可作為正式臨床紀錄或取代醫囑與專業判斷。</strong></div>
        {problem && <div className="notice notice-danger" role="alert">{problem} <button className="btn btn-sm" onClick={clearProblem}>知道了</button></div>}
        {urgent.length > 0 && <div className="notice notice-danger" role="alert">需要立即處理：{urgent.join('；')}</div>}
        {!ready ? <div className="card muted">讀取資料中…</div> : <>
          {view === 'dashboard' && <Dashboard {...shared} />}
          {view === 'checklist' && <Checklist {...shared} />}
          {view === 'patients' && <Patients {...shared} />}
          {view === 'detail' && patient && <PatientDetail {...shared} p={patient} back={() => setView('patients')} />}
          {view === 'todos' && <Todos {...shared} />}
          {view === 'handover' && <Handover {...shared} />}
          {view === 'settings' && <Settings {...shared} />}
        </>}
      </main>
      <Modals modal={modal} close={() => setModal(null)} {...shared} />
      {message && <div className="toast" role="status" aria-live="polite">{message}</div>}
    </div>
  );
}
