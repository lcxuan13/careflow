const pad = (n) => String(n).padStart(2, '0');
export const fmt = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
export const nowText = () => fmt(new Date());
export const later = (minutes, from = new Date()) => fmt(new Date(from.getTime() + minutes * 60000));
export const today = () => nowText().slice(0, 10);
export const TIME_RE = /^\d{4}-\d\d-\d\d \d\d:\d\d$/;
export const toInput = (v) => (v || '').replace(' ', 'T');
export const fromInput = (v) => (v || '').replace('T', ' ');
