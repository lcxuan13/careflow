import React from 'react';
import { isActive, safetyText } from '../domain/clinical.js';
import { Warnings } from '../ui/components.jsx';
import { today, later } from '../domain/time.js';

// 示範內容，須由臨床護理師依病房常規修訂
const PHASES = [
  ['接班時', ['用兩種方式核對病人身分', '確認過敏、DNR、隔離', '知道目前最大的問題', '看意識、呼吸、生命徵象是否穩定', '檢查管路、輸液、氧氣、傷口', '確認跌倒與壓傷防護']],
  ['當班中', ['給藥前三讀五對', '到時間量生命徵象並記錄', '追檢驗與檢查報告', '處置後回評效果']],
  ['交班前', ['紀錄補齊', '未完成事項寫原因與下一步', '依 SBAR 整理', '不確定的事向同事確認']],
];
const CALL = '意識改變、呼吸變喘、血氧下降、血壓明顯異常、胸痛、跌倒、給錯藥、危急值：先顧病人，立刻請同事協助，依院內流程通報。';

export default function Checklist({ state, user, update, open }) {
  // 大夜班過午夜仍算同一班
  const day = state.shift === 'night' && new Date().getHours() < 12 ? later(-1440).slice(0, 10) : today();
  const mine = state.patients.filter((p) => isActive(p) && p.nurseId === user.id);
  const list = (owner) => PHASES.map(([phase, items]) => (
    <div key={phase}><h4 style={{ margin: '12px 0 4px' }}>{phase}</h4>
      {items.map((text, i) => {
        const key = `${day}|${state.shift}|${user.id}|${owner}|${phase}|${i}`;
        return <label className="check" key={key}><input type="checkbox" checked={!!state.checks[key]} onChange={() => update({ ...state, checks: { ...state.checks, [key]: state.checks[key] ? null : { at: new Date().toISOString() } } })} /> {text}</label>;
      })}
    </div>
  ));
  return (
    <>
      <div className="notice notice-danger">立刻求助：{CALL}</div>
      {!mine.length && <div className="card"><div className="muted">名下沒有病人，可先熟悉通用流程。</div>{list('general')}</div>}
      {mine.map((p) => (
        <div className="card" key={p.id}>
          <h3 style={{ marginTop: 0 }}>{p.bedNo} {p.name}</h3>
          <div style={{ marginBottom: 8 }}>{safetyText(p)}</div>
          <Warnings p={p} todos={state.todos} />
          <button className="btn btn-sm" onClick={() => open(p.id)}>看病人資料</button>
          {list(p.id)}
        </div>
      ))}
    </>
  );
}
