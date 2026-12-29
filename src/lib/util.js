import { bad } from './errors.js';

export function clock(timeZone) {
  const f = new Intl.DateTimeFormat('sv-SE', { timeZone, dateStyle: 'short', timeStyle: 'medium' });
  return (d = new Date()) => f.format(d);          // yyyy-MM-dd HH:mm:ss (ຄືກັບລະບົບເກົ່າ)
}
export const same = (a, b) => String(a) === String(b);
export const by = (rows, key) => { const m = new Map(); for (const r of rows) m.set(String(r[key]), r); return m; };
export const parseList = (raw) => { try { const v = JSON.parse(raw || '[]'); return Array.isArray(v) ? v : []; } catch { return []; } };

/** ເບີໂທລາວ -> ຮູບແບບສາກົນ (ຕົວເລກເທົ່ານັ້ນ) ເຊັ່ນ 020 5555 1234 -> 8562055551234 */
export function intlPhone(raw) {
  const s = String(raw ?? '').trim();
  let d = s.replace(/\D/g, '');
  if (!d) return '';
  if (s.startsWith('+')) return d;
  if (d.startsWith('00')) return d.slice(2);
  if (d.startsWith('856') && d.length >= 11) return d;
  if (d.startsWith('0')) d = d.slice(1);
  return '856' + d;
}

export function httpUrl(raw, max = 1000) {
  const s = String(raw ?? '').trim();
  if (!s) return '';
  try { const u = new URL(s); return (u.protocol === 'https:' || u.protocol === 'http:') && s.length <= max ? u.href : ''; } catch { return ''; }
}

/** ລິ້ງເວັບ ຫຼື ອີເມວ (ພິມອີເມວລ້າໆກໍໄດ້) */
export function contactUrl(raw) {
  const s = String(raw ?? '').trim(), m = /^(?:mailto:)?([\w.+-]{1,64}@[a-z0-9-]+(?:\.[a-z0-9-]+)+)$/i.exec(s);
  return m && s.length <= 200 ? 'mailto:' + m[1] : httpUrl(s);
}

/** ຮູບເກົ່າໃນ Google Drive (uc?id=) ໃຊ້ໃນ <img> ບໍ່ໄດ້ແລ້ວ -> ໃຊ້ thumbnail ແທນ */
export function driveId(u) {
  const s = String(u || '');
  if (!/^https:\/\/(drive|docs)\.google\.com\//.test(s)) return '';
  return (/[?&]id=([\w-]{10,})/.exec(s) || /\/d\/([\w-]{10,})/.exec(s) || [])[1] || '';
}
export function imageUrl(u) {
  const s = String(u || '');
  if (/^\/files\/[\w-]+$/.test(s)) return s;
  const id = driveId(s);
  if (id) return 'https://drive.google.com/thumbnail?sz=w1000&id=' + id;
  return /^https:\/\//.test(s) ? s : '';
}

// ---- ກວດຂໍ້ມູນທີ່ຮັບມາ ----
export function text(v, label, { min = 1, max = 200, multiline = false } = {}) {
  let s = typeof v === 'string' || typeof v === 'number' ? String(v).trim() : '';
  // eslint-disable-next-line no-control-regex
  s = s.replace(multiline ? /[\u0000-\u0009\u000b-\u001f\u007f]/g : /[\u0000-\u001f\u007f]/g, multiline ? '' : ' ');
  if (s.length < min) throw bad(min === 1 ? `ກະລຸນາປ້ອນ${label}` : `${label}ຕ້ອງມີຢ່າງໜ້ອຍ ${min} ຕົວອັກສອນ`);
  if (s.length > max) throw bad(`${label}ຍາວເກີນໄປ (ສູງສຸດ ${max} ຕົວອັກສອນ)`);
  return s;
}
export function oneOf(v, list, label) { if (!list.includes(v)) throw bad(`ກະລຸນາເລືອກ${label}`); return v; }
export function age(v) {
  const n = Number(v);
  if (!Number.isInteger(n) || n < 1 || n > 120) throw bad('ອາຍຸຕ້ອງເປັນເລກ 1 ຫາ 120');
  return n;
}
export function phone(v, label = 'ເບີໂທ', required = true) {
  const s = String(v ?? '').trim();
  if (!s && !required) return '';
  const d = s.replace(/\D/g, '');
  if (d.length < 7 || d.length > 15 || !/^[+\d\s().-]+$/.test(s)) throw bad(`${label}ບໍ່ຖືກຕ້ອງ`);
  return s.slice(0, 30);
}

export const samePhone = (a, b) => { const x = intlPhone(a); return !!x && x === intlPhone(b); };
