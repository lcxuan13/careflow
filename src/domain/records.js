// 畫面資料 <-> 逐筆紀錄。只送有變動的那幾筆，並帶版本號讓後端擋下舊資料
export const LISTS = ['patients', 'todos', 'handovers'];
export const emptyState = () => ({ patients: [], todos: [], handovers: [], checks: {}, shift: 'morning' });

export const stable = (x) => JSON.stringify(x, (_, v) => (v && typeof v === 'object' && !Array.isArray(v)
  ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, v[k]])) : v));

export function toRecords(state) {
  const out = new Map();
  LISTS.forEach((c) => state[c].forEach((r) => out.set(`${c}/${r.id}`, { c, id: r.id, data: r })));
  Object.entries(state.checks).forEach(([id, v]) => { if (v) out.set(`checks/${id}`, { c: 'checks', id, data: v }); });
  out.set('meta/shift', { c: 'meta', id: 'shift', data: { value: state.shift } });
  return out;
}

export function fromRecords(records) {
  const s = emptyState();
  records.forEach(({ c, id, data }) => {
    if (LISTS.includes(c)) s[c].push(data);
    else if (c === 'checks') s.checks[id] = data;
    else if (c === 'meta' && id === 'shift') s.shift = data.value;
  });
  s.patients.sort((a, b) => (a.bedNo || '').localeCompare(b.bedNo || ''));
  s.handovers.sort((a, b) => b.sentAt.localeCompare(a.sentAt));
  return s;
}

/** base: Map<key, {v, data}> 是上次跟後端一致的版本 */
export function diff(base, state) {
  const now = toRecords(state);
  const changes = [];
  now.forEach((r, key) => {
    const old = base.get(key);
    if (!old || stable(old.data) !== stable(r.data)) changes.push({ c: r.c, id: r.id, base: old?.v || 0, data: r.data });
  });
  base.forEach((old, key) => {
    if (now.has(key)) return;
    const [c, ...rest] = key.split('/');
    changes.push({ c, id: rest.join('/'), base: old.v, data: null });
  });
  return changes;
}
