import { seed, DEMO_USERS } from './data.js';
import { toRecords } from './domain/records.js';

export class ApiError extends Error {
  constructor(status, message, keys) { super(message); this.status = status; this.keys = keys; }
}

async function call(path, body) {
  let res;
  try {
    res = await fetch(`/api/${path}`, body === undefined ? undefined : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  } catch { throw new ApiError(0, '無法連線到伺服器'); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, data.error || '伺服器錯誤', data.keys);
  return data;
}

const server = {
  demo: false,
  me: async () => (await call('me')).user,
  login: async (username, password) => (await call('login', { username, password })).user,
  logout: () => call('logout', {}),
  users: async () => (await call('users')).users,
  addUser: (form) => call('users', form),
  load: async () => (await call('records')).records,
  save: async (changes) => (await call('changes', { changes })).versions,
  audit: async () => (await call('audit')).entries,
  witness: (username, password, todoId) => call('witness', { username, password, todoId }),
};

// 線上展示版（GitHub Pages）：沒有後端，資料只存在瀏覽器，權限僅由畫面模擬
const KEY = 'careflow4_demo';
const SESSION = 'careflow4_demo_user';
const read = () => JSON.parse(localStorage.getItem(KEY) || 'null')
  || { records: [...toRecords(seed()).values()].map((r) => ({ ...r, v: 1 })), audit: [] };
const write = (db) => localStorage.setItem(KEY, JSON.stringify(db));
const find = (username, password) => {
  const u = DEMO_USERS.find((x) => x.username === username);
  if (!u || password !== 'demo1234') throw new ApiError(401, '帳號或密碼錯誤');
  return u;
};
const demo = {
  demo: true,
  me: async () => { const u = DEMO_USERS.find((x) => x.id === sessionStorage.getItem(SESSION)); if (!u) throw new ApiError(401, '請先登入'); return u; },
  login: async (username, password) => { const u = find(username, password); sessionStorage.setItem(SESSION, u.id); return u; },
  logout: async () => sessionStorage.removeItem(SESSION),
  users: async () => DEMO_USERS,
  load: async () => { const db = read(); write(db); return db.records; },
  save: async (changes) => {
    const db = read();
    const map = new Map(db.records.map((r) => [`${r.c}/${r.id}`, r]));
    const keys = changes.filter((c) => (map.get(`${c.c}/${c.id}`)?.v || 0) !== c.base).map((c) => `${c.c}/${c.id}`);
    if (keys.length) throw new ApiError(409, 'conflict', keys);
    const user = DEMO_USERS.find((x) => x.id === sessionStorage.getItem(SESSION));
    const versions = {};
    changes.forEach((c) => {
      const key = `${c.c}/${c.id}`;
      if (c.c !== 'checks') db.audit.unshift({ seq: Date.now() + Math.random(), at: new Date().toLocaleString('sv-SE').slice(0, 16), user: user?.name, action: c.data === null ? '刪除' : map.has(key) ? '修改' : '新增', collection: c.c, id: c.id });
      if (c.data === null) map.delete(key); else { versions[key] = c.base + 1; map.set(key, { c: c.c, id: c.id, v: c.base + 1, data: c.data }); }
    });
    write({ records: [...map.values()], audit: db.audit.slice(0, 50) });
    return versions;
  },
  audit: async () => read().audit,
  witness: async (username, password) => ({ user: find(username, password), token: 'demo' }),
  reset: () => localStorage.removeItem(KEY),
};

export const api = import.meta.env.VITE_DEMO ? demo : server;
