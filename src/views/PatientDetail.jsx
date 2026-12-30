import React from 'react';
import * as A from '../actions.js';
import { isOpen, effStatus, orderText, lastGiven, safetyText } from '../domain/clinical.js';
import { fmtVitals, news2, VITAL_FIELDS } from '../domain/vitals.js';
import { labName, evalLab, critical } from '../domain/labs.js';
import { NewsBadge, Warnings } from '../ui/components.jsx';
import Trend from './Trend.jsx'; 

export default function PatientDetail({ p, state, user, userName, back, setModal, run }) {
  const edit = !p.archived && !p.voided;
  const doctor = user.role === 'doctor';
  const n = news2(p);
  const reason = (title, action) => setModal({ type: 'reason', title, action });
  const open = (type, extra) => setModal({ type, pid: p.id, ...extra });
  const todos = state.todos.filter((t) => t.patientId === p.id);
  return (
    <>
      <div className="row-actions" style={{ marginBottom: 12 }}>
        <button className="btn" onClick={back}>返回病人清單</button>
        {edit ? <>
          <button className="btn btn-primary" onClick={() => open('vitals')}>新增生命徵象</button>
          <button className="btn" onClick={() => open('patient', { patient: p })}>編輯病人</button>
          <button className="btn" onClick={() => open('order')}>{doctor ? '開立醫囑' : '代登醫囑'}</button>
          <button className="btn" onClick={() => open('lab')}>新增檢驗</button>
          <button className="btn" onClick={() => open('exam')}>新增檢查</button>
          <button className="btn" onClick={() => open('todo')}>新增待辦</button>
        </> : <span className="badge badge-warning">已結案，僅供查閱</span>}
      </div>

      <div className="card">
        <h2 style={{ margin: '0 0 6px' }}>{p.bedNo} {p.name} <span className="muted">({p.chartNo})</span> <NewsBadge p={p} /></h2>
        <div className="muted">{p.age} 歲・{p.gender}・{p.department}・入院 {p.admissionDate}・主治 {p.attending || '未填'}・護理師 {userName(p.nurseId)}</div>
        <div className="notice" style={{ marginTop: 10 }}><strong>{safetyText(p)}</strong></div>
        <Warnings p={p} todos={state.todos} />
        <div className="grid-2">
          <div><strong>主訴：</strong>{p.chiefComplaint}</div><div><strong>診斷：</strong>{p.diagnosis}</div>
          <div><strong>照護重點：</strong>{p.careNote || '未填'}</div><div><strong>最新生命徵象：</strong>{fmtVitals(p)}</div>
        </div>
        {n && n.stale.length > 0 && <div className="muted">NEWS2 沿用舊的異常值：{n.stale.join('、')}（請重新量測）</div>}
        {n && n.missing.length > 0 && <div className="muted">NEWS2 缺少：{n.missing.join('、')}（分數可能低估）</div>}
      </div>

      <div className="card"><h3 style={{ marginTop: 0 }}>醫囑</h3>
        {!p.orders.length && <div className="muted">尚無醫囑</div>}
        {p.orders.map((o) => (
          <div className="list-row" key={o.id}>
            <div><strong className={o.status === '已停用' ? 'struck' : ''}>{orderText(o)}</strong> <span className={`badge ${o.status === '已確認' ? 'badge-success' : 'badge-warning'}`}>{o.status}</span>
              <div className="muted">開立 {o.by}｜{o.at}{o.kind === '藥物' && `｜上次給藥 ${lastGiven(todos, o.id) || '無'}`}{o.override && `｜過敏覆寫理由：${o.override}`}{o.stopReason && `｜停用：${o.stopReason}`}</div></div>
            {edit && o.status !== '已停用' && <div className="row-actions">
              {o.kind === '藥物' && <button className="btn btn-sm btn-primary" onClick={() => open('schedule', { order: o })}>排定給藥</button>}
              {doctor && o.status === '待醫師補簽' && <button className="btn btn-sm btn-success" onClick={() => run((s) => A.cosignOrder(s, user, p.id, o.id))}>補簽</button>}
              {doctor && <button className="btn btn-sm btn-danger" onClick={() => reason('停用醫囑', (s, f) => A.stopOrder(s, user, p.id, o.id, f))}>停用</button>}
              {!doctor && o.status === '待醫師補簽' && <span className="muted">請醫師登入補簽</span>}
            </div>}
          </div>
        ))}
      </div>

      <div className="grid-2">
        <div className="card"><h3 style={{ marginTop: 0 }}>檢驗</h3>
          {!p.labs.length && <div className="muted">尚無檢驗</div>}
          {p.labs.map((l) => (
            <div className="list-row" key={l.id}>
              <div><strong className={l.voided ? 'struck' : ''}>{labName(l)} {l.value} {l.unit}</strong>{' '}
                {!l.voided && <span className={`badge ${evalLab(l) === '正常' ? 'badge-success' : 'badge-danger'}`}>{critical(l) ? '⚠ 危急值' : evalLab(l)}</span>}
                <div className="muted">{l.time}｜參考 {l.min}–{l.max}{l.notify && `｜已通報 ${l.notify.to}：${l.notify.action}`}{l.voided && `｜作廢：${l.voided.reason}`}</div></div>
              {edit && !l.voided && <div className="row-actions">
                {critical(l) && !l.notify && <button className="btn btn-sm btn-primary" onClick={() => open('notify', { lab: l })}>記錄通報</button>}
                <button className="btn btn-sm" onClick={() => open('lab', { lab: l })}>修改</button>
                <button className="btn btn-sm btn-danger" onClick={() => reason('作廢檢驗', (s, f) => A.voidLab(s, user, p.id, l.id, f))}>作廢</button>
              </div>}
            </div>
          ))}
        </div>
        <div className="card"><h3 style={{ marginTop: 0 }}>檢查與待辦</h3>
          {!p.exams.length && !todos.some(isOpen) && <div className="muted">尚無檢查或待辦</div>}
          {p.exams.map((e) => (
            <div className="list-row" key={e.id}>
              <div><strong className={e.status === '已取消' ? 'struck' : ''}>{e.name}</strong> <span className="badge badge-info">{e.status}</span>
                <div className="muted">{e.scheduledAt}{e.prep && `｜準備：${e.prep}`}{e.result && `｜報告：${e.result}`}{e.cancelReason && `｜取消：${e.cancelReason}`}</div></div>
              {edit && !['已確認', '已取消'].includes(e.status) && <div className="row-actions">
                <button className="btn btn-sm btn-primary" onClick={() => (e.status === '已執行' ? open('result', { exam: e })
                  : e.status === '已回報' ? setModal({ type: 'confirm', message: `確認已看過「${e.name}」報告並處理？\n${e.result}`, action: (s) => A.advanceExam(s, user, p.id, e.id) })
                    : run((s) => A.advanceExam(s, user, p.id, e.id)))}>{{ 已排程: '標記已執行', 已執行: '登錄報告', 已回報: '確認報告' }[e.status]}</button>
                {e.status === '已排程' && <><button className="btn btn-sm" onClick={() => open('exam', { exam: e })}>改期</button>
                  <button className="btn btn-sm btn-danger" onClick={() => reason('取消檢查', (s, f) => A.cancelExam(s, user, p.id, e.id, f))}>取消</button></>}
              </div>}
            </div>
          ))}
          {todos.filter(isOpen).map((t) => (
            <div className="list-row" key={t.id}>
              <div><strong>{t.title}</strong><div className="muted">期限 {t.dueAt}｜{effStatus(t)}</div></div>
              {edit && !doctor && <button className="btn btn-sm btn-success" onClick={() => (t.type === '給藥' ? setModal({ type: 'admin', todo: t }) : run((s) => A.completeTodo(s, user, t.id)))}>{t.type === '給藥' ? '給藥紀錄' : '完成'}</button>}
            </div>
          ))}
        </div>
      </div>
        <div className="card"><h3 style={{ marginTop: 0 }}>趨勢圖</h3>
        <div className="grid-2">
          <Trend history={p.vitalsHistory || []} label="收縮壓" pick={(v) => v.bp?.split('/')[0]} />
          <Trend history={p.vitalsHistory || []} label="舒張壓" pick={(v) => v.bp?.split('/')[1]} />
          <Trend history={p.vitalsHistory || []} label="心率" pick={(v) => v.hr} />
          <Trend history={p.vitalsHistory || []} label="血糖" pick={(v) => v.glucose} />
        </div>
      </div>
      <div className="card"><h3 style={{ marginTop: 0 }}>生命徵象歷史</h3>
        {!p.vitalsHistory?.length && <div className="muted">尚無紀錄</div>}
        {[...(p.vitalsHistory || [])].sort((a, b) => b.time.localeCompare(a.time)).map((v) => (
          <div className="list-row" key={v.id}>
            <div className={v.voided ? 'struck' : ''}><strong>{v.time}</strong> <span className="muted">{v.by}{v.voided && `｜作廢：${v.voided.reason}`}</span>
              <div>{Object.entries(VITAL_FIELDS).filter(([k]) => v[k] !== undefined).map(([k, f]) => `${f.label} ${v[k]}`).join('｜')}</div></div>
            {edit && !v.voided && <button className="btn btn-sm" onClick={() => reason('作廢這筆生命徵象（打錯請作廢後重新輸入）', (s, f) => A.voidVital(s, user, p.id, v.id, f))}>作廢</button>}
          </div>
        ))}
      </div>

      <div className="card"><h3 style={{ marginTop: 0 }}>病況時間軸</h3>
        {!p.timeline.length && <div className="muted">尚無紀錄</div>}
        <div className="timeline">{p.timeline.map((i) => <div className="timeline-item" key={i.id}><strong>{i.title}</strong> <span className="muted">{i.time}</span><div className="muted">{i.detail}</div></div>)}</div>
      </div>
    </>
  );
}
