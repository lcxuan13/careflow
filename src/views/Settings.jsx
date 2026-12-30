import React, { useEffect, useState } from 'react';
import { api } from '../api.js';
import { Field } from '../ui/components.jsx';

export default function Settings({ user, users, state, refreshUsers, toast }) {
  const [entries, setEntries] = useState([]);
  const [f, setF] = useState({ username: '', name: '', password: '', role: 'nurse' });
  useEffect(() => { api.audit().then(setEntries).catch(() => toast('無法讀取稽核紀錄')); }, [state]);
  const who = (e) => (e.collection === 'patients' ? state.patients.find((p) => p.id === e.id)?.name
    : e.collection === 'todos' ? state.todos.find((t) => t.id === e.id)?.title : '') || '';
  const add = async () => {
    try { await api.addUser(f); await refreshUsers(); setF({ username: '', name: '', password: '', role: 'nurse' }); toast('已新增帳號'); } catch (e) { toast(e.message); }
  };
  return (
    <>
      <div className="card"><h3 style={{ marginTop: 0 }}>人員帳號</h3>
        <div className="row-actions">{users.map((u) => <span className="badge badge-info" key={u.id}>{u.name}</span>)}</div>
        {user.admin && !api.demo && <><div className="grid-2" style={{ marginTop: 12 }}>
          {[{ k: 'username', label: '帳號' }, { k: 'name', label: '顯示姓名' }, { k: 'password', label: '密碼（至少 8 字）', type: 'password' }, { k: 'role', label: '身分', options: [['nurse', '護理師'], ['doctor', '醫師']] }]
            .map((x) => <Field key={x.k} f={x} value={f[x.k]} onChange={(v) => setF({ ...f, [x.k]: v })} />)}
        </div><button className="btn btn-primary" onClick={add}>新增帳號</button></>}
      </div>
      <div className="card"><h3 style={{ marginTop: 0 }}>操作稽核紀錄（最近 50 筆）</h3>
        {!entries.length && <div className="muted">尚無紀錄</div>}
        {entries.map((e) => <div className="list-row" key={e.seq}><span><strong>{e.user}</strong> {e.action} {{ patients: '病人', todos: '待辦', handovers: '交班', meta: '班別' }[e.collection]} {who(e)} <span className="muted">{e.detail}</span></span><span className="muted">{e.at}</span></div>)}
      </div>
      {api.demo && <button className="btn btn-danger" onClick={() => { api.reset(); sessionStorage.removeItem(`careflow4_outbox_${user.id}`); location.reload(); }}>重置展示資料</button>}
    </>
  );
}
