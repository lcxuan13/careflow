import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from './api.js';
import { diff, fromRecords, emptyState } from './domain/records.js';

const toBase = (records) => new Map(records.map((r) => [`${r.c}/${r.id}`, { v: r.v, data: r.data }]));
const label = (state, key) => {
  const [c, id] = key.split('/');
  const rec = state[c]?.find?.((x) => x.id === id);
  if (c === 'patients') return `病人 ${rec?.name || id}`;
  if (c === 'todos') return `待辦 ${rec?.title || id}`;
  return c === 'handovers' ? '交班' : '班別／清單';
};

/**
 * 逐筆同步：永遠從「最新畫面」與「上次一致版本」算差異，不排隊舊快照。
 * 尚未送出的修改只存在這個分頁（sessionStorage）：重新整理不會不見，關閉分頁即清除。
 * 共用工作站不在硬碟長期留下病人資料；仍未送出就要關閉時會跳出提醒。
 */
export function useStore(user, paused, onLogout) {
  const [state, setState] = useState(emptyState);
  const [ready, setReady] = useState(false);
  const [status, setStatus] = useState('連線中');
  const [problem, setProblem] = useState('');
  const stateRef = useRef(state);
  const base = useRef(new Map());
  const busy = useRef(false);
  const timer = useRef(null);
  const outbox = `careflow4_outbox_${user.id}`;

  const put = (next) => { stateRef.current = next; setState(next); };
  const persist = () => {
    try {
      if (diff(base.current, stateRef.current).length) sessionStorage.setItem(outbox, JSON.stringify({ base: [...base.current], state: stateRef.current }));
      else sessionStorage.removeItem(outbox);
    } catch { setProblem('瀏覽器無法暫存資料，斷線時請勿關閉分頁'); }
  };
  const reload = async () => {
    const records = await api.load();
    base.current = toBase(records);
    put(fromRecords(records));
  };

  const flush = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    clearTimeout(timer.current);
    try {
      for (;;) {
        const changes = diff(base.current, stateRef.current);
        if (!changes.length) break;
        const versions = await api.save(changes);
        changes.forEach((c) => {
          const key = `${c.c}/${c.id}`;
          if (c.data === null) base.current.delete(key); else base.current.set(key, { v: versions[key], data: c.data });
        });
        persist();
      }
      setStatus(api.demo ? '展示模式：資料只存在這個瀏覽器' : '已儲存');
    } catch (e) {
      if (e.status === 401) onLogout();
      else if ([400, 403, 409].includes(e.status)) {
        // 後端拒收：整批不存，載回最新資料，明確列出哪些要重做
        const what = [...new Set(diff(base.current, stateRef.current).map((c) => label(stateRef.current, `${c.c}/${c.id}`)))].join('、');
        const why = e.status === 409 && e.message === 'conflict' ? '其他人剛更新了同一筆資料' : e.message;
        try {
          await reload();
          sessionStorage.removeItem(outbox);
          setProblem(`⚠ 剛才的操作沒有儲存（${why}）。請確認後重新操作：${what}`);
          setStatus('已載入最新資料');
        } catch { setStatus('無法連線'); }
      } else {
        setStatus('離線：修改已暫存在本機，恢復連線後自動補送');
        timer.current = setTimeout(flush, 5000);
      }
    } finally { busy.current = false; }
  }, []);

  useEffect(() => {
    let cancelled = false;
    let retry;
    const start = async () => {
      let saved = null;
      try { saved = JSON.parse(sessionStorage.getItem(outbox)); } catch { /* 損壞的暫存直接忽略 */ }
      try {
        if (saved) { base.current = new Map(saved.base); put(saved.state); } else await reload();
        if (cancelled) return;
        setReady(true);
        flush();
      } catch (e) {
        if (e.status === 401) return onLogout();
        setStatus('無法連線，5 秒後重試');
        retry = setTimeout(start, 5000);
      }
    };
    start();
    const poll = setInterval(async () => {
      if (busy.current || paused.current || diff(base.current, stateRef.current).length) return flush();
      try {
        const records = await api.load();
        if (!busy.current && !paused.current && !diff(base.current, stateRef.current).length) {
          base.current = toBase(records);
          put(fromRecords(records));
        }
      } catch { setStatus('無法連線'); }
    }, 10000);
    return () => { cancelled = true; clearInterval(poll); clearTimeout(retry); clearTimeout(timer.current); };
  }, []);

  const pending = () => diff(base.current, stateRef.current).length > 0;
  const discard = () => sessionStorage.removeItem(outbox);
  useEffect(() => {
    localStorage.removeItem(outbox); // 清掉舊版留在硬碟上的暫存
    const warn = (e) => { if (pending()) { e.preventDefault(); e.returnValue = ''; } };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, []);

  const update = (next) => { put(next); persist(); flush(); };
  return { state, stateRef, pending, discard, update, ready, status, problem, clearProblem: () => setProblem('') };
}
