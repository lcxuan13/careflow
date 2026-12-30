import React, { useEffect, useState } from 'react';
import { safetyText, patientWarnings } from '../domain/clinical.js';
import { news2 } from '../domain/vitals.js';
import { toInput, fromInput } from '../domain/time.js';

export function Modal({ title, onClose, children }) {
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="modal-backdrop">
      <div className="modal" role="dialog" aria-modal="true" aria-label={title}>
        <h3 style={{ marginTop: 0 }}>{title}</h3>
        {children}
      </div>
    </div>
  );
}

export function Field({ f, value, onChange }) {
  if (f.type === 'checkbox') return <label className="check"><input type="checkbox" checked={!!value} onChange={(e) => onChange(e.target.checked)} /> {f.label}</label>;
  const props = { value: value ?? '', onChange: (e) => onChange(e.target.value), 'aria-label': f.label };
  let input;
  if (f.options) {
    input = <select {...props}>{f.options.map((o) => {
      const [v, text] = Array.isArray(o) ? o : [o, o || '請選擇'];
      return <option key={v} value={v}>{text}</option>;
    })}</select>;
  } else if (f.type === 'textarea') input = <textarea rows={2} maxLength={f.max || 1000} {...props} />;
  else if (f.type === 'datetime') input = <input type="datetime-local" {...props} value={toInput(value)} onChange={(e) => onChange(fromInput(e.target.value))} />;
  else input = <input type={f.type || 'text'} maxLength={f.max || 200} placeholder={f.placeholder} disabled={f.disabled} {...props} />;
  return <div className="form-row"><label>{f.label}{f.required && ' *'}</label>{input}</div>;
}

/** onSubmit 回傳 false 代表沒通過，視窗保持開啟 */
export function FormModal({ title, fields, initial, header, onSubmit, onClose, submitText = '儲存', onChange }) {
  const [form, setForm] = useState(initial);
  const set = (k, v) => setForm((old) => { const next = { ...old, [k]: v }; return onChange ? onChange(next, k) : next; });
  const list = typeof fields === 'function' ? fields(form) : fields;
  return (
    <Modal title={title} onClose={onClose}>
      {typeof header === 'function' ? header(form) : header}
      <div className="grid-2">{list.map((f) => <div key={f.k} style={f.wide ? { gridColumn: '1 / -1' } : undefined}><Field f={f} value={form[f.k]} onChange={(v) => set(f.k, v)} /></div>)}</div>
      <div className="modal-actions">
        <button className="btn" onClick={onClose}>取消</button>
        <button className="btn btn-primary" onClick={() => onSubmit(form) !== false && onClose()}>{submitText}</button>
      </div>
    </Modal>
  );
}

export function NewsBadge({ p }) {
  const n = news2(p);
  if (!n) return <span className="badge">NEWS2 不適用</span>;
  const cls = n.level === 'high' ? 'badge-danger' : n.level === 'low' ? 'badge-success' : 'badge-warning';
  return <span className={`badge ${cls}`} title={n.missing.length ? `未量：${n.missing.join('、')}` : ''}>NEWS2 {n.total}{n.missing.length > 0 && '（資料不全）'}</span>;
}

export const Who = ({ p }) => <div className="notice"><strong>{p.bedNo} {p.name}（{p.chartNo}）</strong> {p.age} 歲・{p.gender}<div><strong>{safetyText(p)}</strong></div></div>;

export function Warnings({ p, todos }) {
  const list = patientWarnings(p, todos);
  if (!list.length) return null;
  return (
    <ul className="chips" aria-label="提醒事項">
      {list.map((w) => <li className={/NEWS2|危急|衝突|低血糖|意識/.test(w) ? 'chip chip-danger' : 'chip chip-warn'} key={w}>{w}</li>)}
    </ul>
  );
}
