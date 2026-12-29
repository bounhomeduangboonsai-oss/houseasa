// ຈື່ຂໍ້ມູນທີ່ເຫັນຫຼ້າສຸດໄວ້ໃນເຄື່ອງ: ເປີດໜ້າໄດ້ທັນທີ ລະຫວ່າງລໍຂໍ້ມູນໃໝ່. ລຶບອອກເມື່ອອອກຈາກລະບົບ
import { store } from './lib.js';

const KEY = 'houseasa_seen', PUBLIC = ['/config', '/about'], DAYS = 7 * 86400000;
const KEEP = /^\/(config|about|me|me\/notices|notices|posts|social|requests\/(active|to-rate|pending|history))$/;
let seen = {}, peek = null, timer = 0;
try { const s = JSON.parse(store.get(KEY)); if (Date.now() - s.at < DAYS) seen = s.data || {}; } catch { /* ຍັງບໍ່ມີ */ }
const copy = (x) => JSON.parse(JSON.stringify(x));
const save = () => { clearTimeout(timer); timer = setTimeout(() => { const t = JSON.stringify({ at: Date.now(), data: seen }); store.set(KEY, t.length < 1e6 ? t : ''); }, 200); };

export const glance = (path) => (seen[path] === undefined ? null : copy(seen[path]));
export const keep = (path, data) => { seen[path] = copy(data); save(); };
/** ລຶບສິ່ງທີ່ອາດເກົ່າແລ້ວ. ບໍ່ໃສ່ຫຍັງ = ທຸກຢ່າງຂອງສະມາຊິກຄົນນີ້ */
export function forget(...paths) {
  for (const k of Object.keys(seen)) if (!PUBLIC.includes(k) && (!paths.length || paths.some((p) => k.startsWith(p)))) delete seen[k];
  save();
}
/** ຫຸ້ມ api: ຈື່ຄຳຕອບ GET ແລະ ລືມເມື່ອມີການປ່ຽນແປງ. fresh = ເອົາຈາກເຊີບເວີສະເໝີ */
export const remember = (call) => async (method, path, body, opt) => {
  if (method === 'GET' && peek && !opt?.fresh) {
    if (seen[path] !== undefined) return copy(seen[path]);
    peek.miss = true; throw new Error('miss');
  }
  const who = store.get('houseasa_token'), r = await call(method, path, body, opt);
  if (method !== 'GET') { if (/^\/(posts|comments)\b/.test(path)) forget('/posts', '/social'); else if (!/^\/(push|nettest)\b/.test(path)) { const me = /^\/me\b/.test(path) ? (r?.username ? r : null) : seen['/me']; forget(); if (me) keep('/me', me); } }
  else if (KEEP.test(path) && who === store.get('houseasa_token')) keep(path, r);
  return r;
};
/** ລອງສ້າງໜ້າຈາກສິ່ງທີ່ຈື່ໄວ້ເທົ່ານັ້ນ. ຄືນ null ຖ້າຂາດຂໍ້ມູນໃດໜຶ່ງ */
export async function glimpse(make) {
  const mine = peek = { miss: false };
  try { const v = await make(); return mine.miss ? null : v; } catch { return null; } finally { if (peek === mine) peek = null; }
}
