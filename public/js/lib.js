import { reach, inbound, outbound } from './route.js';
import { PROVINCES } from './regions.js';
// ເຄື່ອງມືທີ່ໃຊ້ຮ່ວມກັນລະຫວ່າງແອັບ ແລະ ໜ້າຜູ້ດູແລ
import { ICONS } from './icons.js';

// ---------- HTML ທີ່ປອດໄພ: ທຸກຄ່າຖືກ escape ອັດຕະໂນມັດ ----------
class Safe { constructor(s) { this.s = s; } toString() { return this.s; } }
const MAP = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const put = (v) => (v === null || v === undefined || v === false || v === true ? '' : v instanceof Safe ? v.s : Array.isArray(v) ? v.map(put).join('') : String(v).replace(/[&<>"']/g, (c) => MAP[c]));
export const html = (s, ...v) => new Safe(s.reduce((a, x, i) => a + put(v[i - 1]) + x));
export const icon = (name, cls = '') => new Safe(`<svg class="i ${cls}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name] || ''}</svg>`);
export const $ = (s, el = document) => el.querySelector(s);
export const $$ = (s, el = document) => [...el.querySelectorAll(s)];

export function linkify(t) {
  const out = []; let last = 0;
  for (const m of String(t || '').matchAll(/https?:\/\/[^\s<>"']+/g)) {
    out.push(html`${t.slice(last, m.index)}`, html`<a href="${m[0]}" target="_blank" rel="noopener noreferrer">${m[0]}</a>`);
    last = m.index + m[0].length;
  }
  return [...out, html`${String(t || '').slice(last)}`];
}

// ---------- ວັນເວລາ (ເຊີບເວີເກັບເປັນເວລາລາວ) ----------
const toDate = (s) => new Date(String(s).replace(' ', 'T') + '+07:00');
const MONTHS = ['ມັງກອນ', 'ກຸມພາ', 'ມີນາ', 'ເມສາ', 'ພຶດສະພາ', 'ມິຖຸນາ', 'ກໍລະກົດ', 'ສິງຫາ', 'ກັນຍາ', 'ຕຸລາ', 'ພະຈິກ', 'ທັນວາ'];
const DAYS = ['ວັນອາທິດ', 'ວັນຈັນ', 'ວັນອັງຄານ', 'ວັນພຸດ', 'ວັນພະຫັດ', 'ວັນສຸກ', 'ວັນເສົາ'];
export const laoToday = (add = 0) => new Date(Date.now() + 7 * 3600000 + add * 86400000).toISOString().slice(0, 10);
export function ago(s) {
  if (!s) return '';
  const d = toDate(s); if (isNaN(d)) return String(s);
  const m = Math.max(0, Math.floor((Date.now() - d) / 60000));
  if (m < 1) return 'ຫາກໍ່ນີ້';
  if (m < 60) return m + ' ນາທີກ່ອນ';
  if (m < 1440) return Math.floor(m / 60) + ' ຊົ່ວໂມງກ່ອນ';
  if (m < 10080) return Math.floor(m / 1440) + ' ວັນກ່ອນ';
  return dayText(String(s).slice(0, 10));
}
export function dayText(d) {
  if (d === laoToday()) return 'ມື້ນີ້';
  if (d === laoToday(1)) return 'ມື້ອື່ນ';
  if (d === laoToday(-1)) return 'ມື້ວານ';
  const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(d); if (!m) return d;
  const x = new Date(Date.UTC(m[1], m[2] - 1, m[3]));
  return `${DAYS[x.getUTCDay()]} ທີ ${+m[3]} ${MONTHS[m[2] - 1]}${m[1] === laoToday().slice(0, 4) ? '' : ' ' + m[1]}`;
}

// ---------- ເອີ້ນເຊີບເວີ ----------
export class ApiError extends Error { constructor(status, code, message) { super(message); this.status = status; this.code = code; } }
let waiting = 0;
const slow = (on) => {
  waiting += on ? 1 : -1; const el = $('#slow');
  el.hidden = waiting <= 0; el.textContent = waiting > 0 ? 'ກຳລັງປຸກເຊີບເວີ ອາດໃຊ້ເວລາປະມານ 1 ນາທີ…' : '';
};
export function createApi({ base, getToken, onExpired }) {
  return async function api(method, path, body, { quiet } = {}) {
    const token = getToken(), raw = body instanceof Blob, sent = raw || body === undefined ? undefined : outbound(JSON.stringify(body)); let shown = false, res;
    const t = quiet ? 0 : setTimeout(() => { shown = true; slow(true); }, 5000);
    try {
      res = await reach(base + path, {
        method, signal: AbortSignal.timeout(sent?.length > 500000 ? 140000 : 90000),      // ຮູບຫຼາຍໃບໃນເນັດຊ້າ
        headers: { ...(token && { authorization: 'Bearer ' + token }), ...(body !== undefined && { 'content-type': raw ? body.type || 'application/octet-stream' : 'application/json' }) },
        body: raw ? body : sent
      });
    } catch { throw new ApiError(0, 'offline', navigator.onLine === false ? 'ບໍ່ມີອິນເຕີເນັດ ກະລຸນາກວດການເຊື່ອມຕໍ່ ແລ້ວລອງໃໝ່' : 'ຕິດຕໍ່ເຊີບເວີບໍ່ໄດ້ ກະລຸນາລອງໃໝ່'); }
    finally { clearTimeout(t); if (shown) slow(false); }
    if (res.ok && /csv|^(image|audio)\//.test(res.headers.get('content-type') || '')) return res.blob();
    const j = await res.text().then((t) => JSON.parse(inbound(t))).catch(() => null);
    if (res.ok && j !== null) return j;
    const e = new ApiError(res.status, j?.error?.code || 'server', j?.error?.message || 'ເຊີບເວີມີບັນຫາຊົ່ວຄາວ ກະລຸນາລອງໃໝ່');
    if (e.status === 401 && token && token === getToken()) onExpired(e);
    throw e;
  };
}
export const store = {
  get(k) { try { return localStorage.getItem(k) || ''; } catch { return ''; } },
  set(k, v) { try { v ? localStorage.setItem(k, v) : localStorage.removeItem(k); } catch { /* ໂໝດສ່ວນຕົວ */ } }
};

// ---------- ຂໍ້ຄວາມ ແລະ ກ່ອງຢືນຢັນ ----------
export function toast(message, { kind = 'ok', title = '', path = '' } = {}) {
  const el = document.createElement(path ? 'a' : 'div');
  el.className = 'toast ' + kind; if (path) el.href = path;
  el.innerHTML = html`${icon(kind === 'error' ? 'info' : kind === 'news' ? 'bell' : 'check')}<span>${title && html`<strong>${title}</strong>`}${message}</span>`;
  const box = $('#toasts'); box.append(el); while (box.children.length > 2) box.firstChild.remove();
  el.addEventListener('click', () => el.remove());
  setTimeout(() => el.remove(), kind === 'ok' ? 4000 : 8000);
}
export const fail = (e) => { if (e.status !== 401) toast(e.message, { kind: 'error' }); };

/** ກ່ອງຢືນຢັນ. ຄືນ true/false ຫຼື ຄ່າຂອງຟອມ ຖ້າມີ fields */
export function ask({ title, text = '', yes, no = 'ກັບຄືນ', danger = false, body = '' }) {
  return new Promise((resolve) => {
    const d = document.createElement('dialog'), back = document.activeElement;
    d.setAttribute('aria-labelledby', 'askTitle');
    d.innerHTML = html`<form method="dialog"><h2 id="askTitle">${title}</h2>${text && html`<p>${text}</p>`}${body}
      <div class="actions"><button class="btn ${danger ? 'danger' : 'primary'}" value="yes">${yes}</button>${no && html`<button class="btn plain" value="no" formnovalidate>${no}</button>`}</div></form>`;
    document.body.append(d);
    d.addEventListener('close', () => { const ok = d.returnValue === 'yes'; d.remove(); back?.isConnected && back.focus(); resolve(ok); });
    d.showModal();
  });
}
/** ປິດປຸ່ມລະຫວ່າງເຮັດວຽກ ເພື່ອບໍ່ໃຫ້ກົດຊ້ຳ */
export async function busy(btn, fn) {
  if (btn?.getAttribute('aria-busy') === 'true') return;
  btn?.setAttribute('aria-busy', 'true');
  try { return await fn(); } catch (e) { fail(e); } finally { btn?.removeAttribute('aria-busy'); }
}
/** ສະແດງຂໍ້ຜິດພາດໃນຟອມ ແລະ ໃຫ້ screen reader ອ່ານ */
export async function submit(form, fn) {
  const box = $('.form-error', form); if (box) box.textContent = '';
  const btn = $('button[type=submit], button:not([type])', form);
  if (btn?.getAttribute('aria-busy') === 'true') return;
  btn?.setAttribute('aria-busy', 'true');
  try { await fn(Object.fromEntries(new FormData(form))); }
  catch (e) { if (!(e instanceof ApiError)) console.error(e); if (box) { box.textContent = e.message; box.scrollIntoView({ block: 'nearest' }); } else fail(e); }
  finally { btn?.removeAttribute('aria-busy'); }
}

// ---------- ສ່ວນປະກອບໜ້າຈໍ ----------
export const LABEL = { pending: 'ລໍຖ້າອາສາສະໝັກ', accepted: 'ມີຄົນຮັບແລ້ວ', completed: 'ສຳເລັດ', cancelled: 'ຍົກເລີກ' };
export const badge = (s) => html`<span class="badge ${s}">${LABEL[s] || s}</span>`;
export const avatar = (url, cls = '') => (url ? html`<img class="avatar ${cls}" src="${url}" alt="" loading="lazy">` : html`<span class="avatar ${cls}">${icon('user')}</span>`);
export const stars = (r) => (r?.count ? html`<span class="rate">${icon('star', 'fill')}<span class="sr">ຄະແນນ </span>${r.average}<span class="soft"> (${r.count})</span></span>` : html`<span class="soft">ຍັງບໍ່ມີຄະແນນ</span>`);
export const field = (name, label, { type = 'text', value = '', hint = '', required = true, ...attrs } = {}) => {
  const id = 'f-' + name, more = new Safe(Object.entries(attrs).filter(([, v]) => v !== false && v !== undefined).map(([k, v]) => ` ${k}="${put(String(v === true ? '' : v))}"`).join(''));
  const common = html`id="${id}" name="${name}"${required ? new Safe(' required') : ''}${hint ? html` aria-describedby="${id}-h"` : ''}${more}`;
  return html`<div class="field"><label for="${id}">${label}${!required && type !== 'search' && html` <span class="soft">(ບໍ່ບັງຄັບ)</span>`}</label>
    ${type === 'textarea' ? html`<textarea ${common}>${value}</textarea>` : html`<input type="${type}" value="${value}" ${common}${type === 'password' && html` autocapitalize="none" autocorrect="off" spellcheck="false"`}>`}${type === 'password' && html`<label class="tick show-pw"><input type="checkbox" data-show="${id}"><span>${/^ລະຫັດ/.test(label) ? 'ສະແດງ' + label : 'ສະແດງລະຫັດຜ່ານ'}</span></label>`}${hint && html`<p class="hint" id="${id}-h">${hint}</p>`}</div>`;
};
// ກ່ອງ “ສະແດງລະຫັດຜ່ານ”: ປິດໄວ້ຕັ້ງແຕ່ຕົ້ນ ແລະ ເຊື່ອງຄືນຕອນສົ່ງ ເພື່ອບໍ່ໃຫ້ browser ຈື່ລະຫັດເປັນຂໍ້ຄວາມທຳມະດາ
const showPw = (box, on) => { const x = document.getElementById(box.dataset.show); if (x) x.type = on ? 'text' : 'password'; };
document.addEventListener('change', (e) => { if (e.target.dataset?.show) showPw(e.target, e.target.checked); });
document.addEventListener('submit', (e) => $$('[data-show]:checked', e.target).forEach((b) => { b.checked = false; showPw(b, false); }), true);
export const choice = (name, legend, options, value, required = true) => html`<fieldset class="field"><legend>${legend}${!required && html` <span class="soft">(ບໍ່ບັງຄັບ)</span>`}</legend><div class="choices">${options.map(([v, l]) => html`<label class="choice"><input type="radio" name="${name}" value="${v}"${required && html` required`}${v === value ? new Safe(' checked') : ''}><span>${l}</span></label>`)}</div></fieldset>`;
/** ເລືອກໄດ້ຫຼາຍຢ່າງ */
export const checks = (name, legend, options, values = [], hint = '') => html`<fieldset class="field"${hint && html` aria-describedby="c-${name}-h"`}><legend>${legend}</legend>${hint && html`<p class="hint above" id="c-${name}-h">${hint}</p>`}<div class="roles">${options.map(([v, l, d]) => html`<label class="role"><input type="checkbox" name="${name}" value="${v}"${values.includes(v) && html` checked`}><span><strong>${l}</strong>${d}</span></label>`)}</div></fieldset>`;
export const MODES = [['Online', 'ອອນລາຍ', 'ຊ່ວຍຜ່ານໂທລະສັບ, ວິດີໂອ ຫຼື ຂໍ້ຄວາມ'], ['Offline', 'ອັອບລາຍ', 'ພົບກັນ ຫຼື ໄປຊ່ວຍເຖິງບ່ອນ']];
export const modeText = (list) => MODES.filter(([v]) => list?.includes(v)).map(([, l]) => l).join(' ແລະ ');
export const ACCOUNTS = [['Person', 'ລົງໃນນາມສ່ວນຕົວ'], ['CSO', 'ອົງກອນ ຫຼື ສະມາຄົມ (CSO)']];
export const orgTag = (p) => p?.org && html`<span class="org">${icon('users')}ໃນນາມ ${p.org}</span>`;
export const DOC_STATUS = { Pending: 'ກຳລັງກວດ', Verified: 'ຢືນຢັນແລ້ວ', Rejected: 'ບໍ່ຜ່ານ ກະລຸນາສົ່ງໃໝ່', '': 'ຍັງບໍ່ໄດ້ສົ່ງ' };
export const verifiedTag = (p) => p?.verified && html`<span class="idok">${icon('shield')}ຢືນຢັນຕົວຕົນແລ້ວ</span>`;
export const toBase64 = (blob) => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1]); r.onerror = () => no(new Error('ອ່ານຮູບບໍ່ສຳເລັດ')); r.readAsDataURL(blob); });
export const HOURS = [0.5, 1, 1.5, 2, 2.5, 3, 4, 5, 6, 7, 8, 10, 12];
export const hoursField = (value = 1, hint = '') => html`<div class="field"><label for="f-hours">ໃຊ້ເວລາຊ່ວຍເຫຼືອຈັກຊົ່ວໂມງ</label><select id="f-hours" name="hours"${hint && html` aria-describedby="f-hours-h"`}>${HOURS.map((h) => html`<option value="${h}"${h === value && html` selected`}>${h === 0.5 ? 'ເຄິ່ງຊົ່ວໂມງ' : h + ' ຊົ່ວໂມງ'}</option>`)}</select>${hint && html`<p class="hint" id="f-hours-h">${hint}</p>`}</div>`;
export const select = (name, label, options, value = '', { hint = '', required = true, id = 'f-' + name } = {}) => html`<div class="field"><label for="${id}">${label}</label><select id="${id}" name="${name}"${required && html` required`}${hint && html` aria-describedby="${id}-h"`}>${options.map(([v, l]) => html`<option value="${v}"${v === value && html` selected`}>${l}</option>`)}</select>${hint && html`<p class="hint" id="${id}-h">${hint}</p>`}</div>`;
export const areaFields = (m = {}, hint = '') => html`<div class="pair area">${select('province', 'ແຂວງ', [['', 'ເລືອກແຂວງ'], ...PROVINCES], m.province || '', { hint })}${field('district', 'ເມືອງ', { value: m.district || '', maxlength: 80, required: false })}</div>`;
export const GENDERS = [['ຊາຍ', 'ຊາຍ'], ['ຍິງ', 'ຍິງ'], ['ອື່ນໆ', 'ອື່ນໆ']];
export const empty = (ic, title, text, action = '') => html`<div class="empty">${icon(ic)}<h2>${title}</h2><p>${text}</p>${action}</div>`;

/** ຫຍໍ້ຮູບກ່ອນອັບໂຫຼດ (ລຶບຂໍ້ມູນຕຳແໜ່ງ GPS ໃນຮູບອອກນຳ) */
export async function shrinkImage(file, max = 1280) {
  let bmp; try { bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch { throw new Error('ເປີດຮູບນີ້ບໍ່ໄດ້ ກະລຸນາເລືອກຮູບ JPG ຫຼື PNG'); }
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height)), c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(bmp.width * k)); c.height = Math.max(1, Math.round(bmp.height * k));
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(bmp, 0, 0, c.width, c.height);
  return new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('ຫຍໍ້ຮູບບໍ່ສຳເລັດ'))), 'image/jpeg', 0.85));
}
// ຮູບທີ່ໂຫຼດບໍ່ໄດ້: ເຊື່ອງໄວ້ ບໍ່ໃຫ້ເຫັນໄອຄອນຮູບເສຍ
document.addEventListener('error', (e) => { if (e.target.tagName === 'IMG') e.target.classList.add('broken'); }, true);
