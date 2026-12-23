// ປະກາດຂອງອົງກອນ: ຮັບອາສາສະໝັກ, ກິດຈະກຳ, ກອງປະຊຸມ, ຝຶກອົບຮົມ, ງົບປະມານ/ອຸປະກອນ ... ແລະ ການສະໝັກເຂົ້າຮ່ວມ
import { bad, conflict, forbidden, notFound, tooMany } from '../lib/errors.js';
import { CODES } from '../../public/js/regions.js';
import { same, by, text, oneOf, phone, httpUrl, imageUrl, intlPhone, parseList } from '../lib/util.js';
import { orgOf, verified } from './users.js';

export const KINDS = { Volunteer: 'ຮັບສະໝັກອາສາສະໝັກ', Activity: 'ກິດຈະກຳ', Meeting: 'ກອງປະຊຸມ', Training: 'ຝຶກອົບຮົມ', Support: 'ຊ່ວຍເຫຼືອງົບປະມານ ຫຼື ອຸປະກອນ', Other: 'ອື່ນໆ' };
const DATE = /^20\d\d-(0[1-9]|1[0-2])-([0-2]\d|3[01])$/, TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

export function createNotices(ctx) {
  const { db, now, files, events, push, limiter, background, impact } = ctx;
  const today = () => now().slice(0, 10), path = (n) => '#/notice/' + n.ID;
  const orgOnly = (me) => { if (me.UserType !== 'Org') throw forbidden('ສະເພາະບັນຊີອົງກອນເທົ່ານັ້ນ'); };
  const past = (n) => { const d = n.EndDate || n.StartDate || n.Deadline; return !!d && d < today(); };
  const joinsOf = async (id) => (await db.all('Joins')).filter((j) => same(j.NoticeID, id));
  const active = (u) => u && !['Suspended', 'Deleted'].includes(u.Status);
  const visible = (n, org) => n.Status !== 'Hidden' && active(org) && verified(org);

  async function present(rows, me) {
    const joins = await db.memo('joins', 'Joins', (all) => Map.groupBy(all, (j) => String(j.NoticeID))), people = new Map();
    for (const n of rows) if (!people.has(String(n.OrgID))) people.set(String(n.OrgID), await db.find('Users', n.OrgID));
    return rows.map((n) => {
      const org = people.get(String(n.OrgID)), js = joins.get(String(n.ID)) || [], over = past(n), late = !!n.Deadline && n.Deadline < today(), seats = Number(n.Seats) || 0;
      return {
        id: n.ID, kind: n.Kind, province: n.Province || '', near: !n.Province || !me?.Province || n.Province === me.Province, title: n.Title, content: n.Content, place: n.Place, mapUrl: httpUrl(n.MapURL), startDate: n.StartDate, startTime: n.StartTime, endDate: n.EndDate, deadline: n.Deadline,
        seats, phone: n.Phone, tel: n.Phone ? '+' + intlPhone(n.Phone) : '', whatsapp: n.WhatsApp ? intlPhone(n.WhatsApp) : '', email: n.Email, link: httpUrl(n.LinkURL), images: parseList(n.Images).filter((u) => imageUrl(u)), imageAlt: n.ImageAlt, files: parseList(n.Files),
        joinable: n.Joinable === 'yes', status: n.Status, note: n.Note || '', past: over, count: js.length, createdAt: n.CreatedAt, updatedAt: n.UpdatedAt,
        canJoin: n.Joinable === 'yes' && n.Status === 'Open' && !over && !late && (!seats || js.length < seats), full: !!seats && js.length >= seats, late,
        joined: !!me && js.some((j) => same(j.UserID, me.ID)), mine: !!me && same(n.OrgID, me.ID), live: visible(n, org), orgProvince: org?.Province || '', org: { name: orgOf(org) || 'ບັນຊີທີ່ລຶບແລ້ວ', photoUrl: imageUrl(org?.PhotoURL), verified: verified(org) }
      };
    });
  }
  const when = (n) => (n.startDate ? n.startDate + ' ' + (n.startTime || '') : '9999');
  /** ທີ່ຍັງບໍ່ຜ່ານ: ໃກ້ສຸດກ່ອນ; ບໍ່ມີວັນທີ: ໃໝ່ສຸດກ່ອນ */
  async function list(me) {
    const all = (await present(await db.all('Notices'), me)).filter((n) => n.live && n.status === 'Open' && !n.past);
    return all.sort((a, b) => when(a).localeCompare(when(b)) || b.id - a.id);
  }
  async function own(me) { orgOnly(me); return (await present((await db.all('Notices')).filter((n) => same(n.OrgID, me.ID)), me)).sort((a, b) => b.id - a.id); }
  async function joined(me) { const ids = new Set((await db.all('Joins')).filter((j) => same(j.UserID, me.ID)).map((j) => String(j.NoticeID))); return (await present((await db.all('Notices')).filter((n) => ids.has(String(n.ID))), me)).filter((n) => n.live).sort((a, b) => when(b).localeCompare(when(a))); }
  async function get(me, id) {
    const n = await db.find('Notices', id), [v] = n ? await present([n], me) : [];
    if (!v || (!v.live && !v.mine)) throw notFound('ບໍ່ພົບປະກາດນີ້ (ອາດຖືກລຶບ ຫຼື ປິດແລ້ວ)'); return v;
  }

  async function fields(me, b, old = {}) {
    const date = (v, label) => { const s = String(v || ''); if (s && !DATE.test(s)) throw bad(`${label}ບໍ່ຖືກຕ້ອງ`); return s; };
    const link = (v, label) => { if (!String(v ?? '').trim()) return ''; const u = httpUrl(v); if (!u) throw bad(`${label}ຕ້ອງຂຶ້ນຕົ້ນດ້ວຍ https://`); return u; };
    const email = text(b?.email ?? '', 'ອີເມວ', { min: 0, max: 150 }); if (email && !/^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']+$/.test(email)) throw bad('ອີເມວບໍ່ຖືກຕ້ອງ');
    const seats = b?.seats === '' || b?.seats == null ? 0 : Number(b.seats); if (!Number.isInteger(seats) || seats < 0 || seats > 10000) throw bad('ຈຳນວນຄົນບໍ່ຖືກຕ້ອງ');
    const images = Array.isArray(b?.images) ? b.images : [], docs = Array.isArray(b?.files) ? b.files : [];
    if (images.length > 4) throw bad('ແນບຮູບໄດ້ສູງສຸດ 4 ຮູບ'); if (docs.length > 3) throw bad('ແນບເອກະສານໄດ້ສູງສຸດ 3 ໄຟລ໌');
    for (const u of [...images, ...docs.map((f) => f?.url)]) if (!(await files.owned(u, 'u' + me.ID))) throw bad('ໄຟລ໌ບໍ່ຖືກຕ້ອງ ກະລຸນາແນບໃໝ່');
    const r = {
      Kind: oneOf(b?.kind, Object.keys(KINDS), 'ປະເພດປະກາດ'), Title: text(b?.title, 'ຫົວຂໍ້', { max: 150 }), Content: text(b?.content, 'ລາຍລະອຽດ', { max: 5000, multiline: true }),
      Province: b?.province ? oneOf(b.province, CODES, 'ແຂວງ') : '', Place: text(b?.place ?? '', 'ສະຖານທີ່', { min: 0, max: 200 }), MapURL: link(b?.mapUrl, 'ລິ້ງແຜນທີ່'), StartDate: date(b?.startDate, 'ວັນທີເລີ່ມ'), StartTime: String(b?.startTime || ''), EndDate: date(b?.endDate, 'ວັນທີສິ້ນສຸດ'), Deadline: date(b?.deadline, 'ວັນປິດຮັບສະໝັກ'),
      Seats: seats, Phone: phone(b?.phone, 'ເບີໂທ', false) || '', WhatsApp: phone(b?.whatsapp, 'ເບີ WhatsApp', false) || '', Email: email, LinkURL: link(b?.link, 'ລິ້ງ'),
      Images: JSON.stringify(images), ImageAlt: text(b?.imageAlt ?? '', 'ຄຳບັນຍາຍຮູບ', { min: 0, max: 500 }), Files: JSON.stringify(docs.map((f) => ({ url: f.url, name: String(f.name || 'ເອກະສານ').replace(/[\r\n"\\/<>]/g, '').slice(0, 120) }))), Joinable: b?.joinable === false ? '' : 'yes'
    };
    if (r.StartTime && !TIME.test(r.StartTime)) throw bad('ເວລາບໍ່ຖືກຕ້ອງ'); if (r.StartTime && !r.StartDate) throw bad('ກະລຸນາເລືອກວັນທີເລີ່ມ');
    if (r.EndDate && r.StartDate && r.EndDate < r.StartDate) throw bad('ວັນທີສິ້ນສຸດຕ້ອງຢູ່ຫຼັງວັນທີເລີ່ມ');
    if (r.StartDate && r.StartDate !== old.StartDate && (r.EndDate || r.StartDate) < today()) throw bad('ວັນທີຜ່ານມາແລ້ວ ກະລຸນາເລືອກວັນໃໝ່');
    if (!r.Phone && !r.WhatsApp && !r.Email && !r.LinkURL) throw bad('ກະລຸນາໃສ່ຊ່ອງທາງການຕິດຕໍ່ຢ່າງໜ້ອຍ 1 ຢ່າງ');
    return r;
  }
  const urls = (n) => [...parseList(n.Images), ...parseList(n.Files).map((f) => f.url)];
  async function create(me, b) {
    orgOnly(me); if (!verified(me)) throw forbidden('ອົງກອນຕ້ອງຜ່ານການກວດເອກະສານກ່ອນ ຈຶ່ງລົງປະກາດໄດ້', 'unverified');
    const r = await fields(me, b);
    if (limiter.count('notice:' + me.ID) >= 10) throw tooMany('ມື້ນີ້ລົງປະກາດຫຼາຍແລ້ວ ກະລຸນາລໍຖ້າມື້ອື່ນ'); limiter.hit('notice:' + me.ID, 86400000);
    const quiet = (await db.all('Notices')).some((n) => same(n.OrgID, me.ID) && String(n.PushedAt).startsWith(today()));          // ແຈ້ງເຕືອນມື້ລະເທື່ອຕໍ່ອົງກອນ
    const n = await db.insert('Notices', { OrgID: me.ID, ...r, Status: 'Open', Note: '', CreatedAt: now(), UpdatedAt: now(), PushedAt: quiet ? '' : now(), RemindedAt: '' });
    events.toAll({ type: 'notices' });
    ctx.admin.alert({ title: 'ອົງກອນລົງປະກາດໃໝ່', body: `${orgOf(me)}: ${n.Title}`, path: 'admin#/notices', province: me.Province });
    if (!quiet) {
      const msg = { type: 'announce', title: `${KINDS[n.Kind]}: ${orgOf(me)}`, body: n.Title, path: path(n) };
      const ids = (await db.all('Users')).filter((u) => active(u) && u.UserType !== 'Org' && (n.Kind !== 'Volunteer' || u.UserType === 'Volunteer') && (!n.Province || !u.Province || u.Province === n.Province)).map((u) => u.ID);
      background(push.toUsers(ids, msg));
    }
    return get(me, n.ID);
  }
  async function mine(me, id) { orgOnly(me); const n = await db.find('Notices', id); if (!n || !same(n.OrgID, me.ID)) throw notFound('ບໍ່ພົບປະກາດນີ້'); return n; }
  const tellJoined = async (n, title) => { for (const j of await joinsOf(n.ID)) { const msg = { title, body: n.Title, path: path(n) }; events.toUser(j.UserID, { type: 'notice', ...msg }); background(push.toUser(j.UserID, { type: 'announce', ...msg })); } };
  async function edit(me, id, b) {
    const old = await mine(me, id), r = await fields(me, b, old), moved = ['StartDate', 'StartTime', 'Place', 'EndDate'].some((k) => String(r[k]) !== String(old[k]));
    const n = await db.update('Notices', id, { ...r, UpdatedAt: now(), ...(moved && { RemindedAt: '' }) }), keep = new Set(urls(n));
    for (const u of urls(old)) if (!keep.has(u)) await files.drop(u).catch(() => {});
    if (moved) await tellJoined(n, 'ວັນ, ເວລາ ຫຼື ສະຖານທີ່ມີການປ່ຽນແປງ');
    events.toAll({ type: 'notices' }); return get(me, id);
  }
  async function setOpen(me, id, open) {
    await mine(me, id);
    await db.update('Notices', id, (n) => { if (n.Status === 'Hidden') throw forbidden('ປະກາດນີ້ຖືກຜູ້ດູແລເຊື່ອງໄວ້ ກະລຸນາຕິດຕໍ່ຜູ້ດູແລ'); return { Status: open ? 'Open' : 'Closed', UpdatedAt: now() }; });
    events.toAll({ type: 'notices' }); return get(me, id);
  }
  async function drop(n, tell) {
    if (tell && !past(n)) await tellJoined(n, 'ປະກາດນີ້ຖືກຍົກເລີກ');
    for (const u of urls(n)) await files.drop(u).catch(() => {});
    await db.removeWhere('Joins', (j) => same(j.NoticeID, n.ID)); await db.remove('Notices', n.ID); events.toAll({ type: 'notices' });
  }
  const remove = async (me, id) => drop(await mine(me, id), true);

  // ---------- ສະໝັກເຂົ້າຮ່ວມ ----------
  async function join(me, id, b) {
    if (me.UserType === 'Org') throw forbidden('ໃຊ້ບັນຊີສ່ວນຕົວເພື່ອສະໝັກເຂົ້າຮ່ວມ');
    const message = text(b?.message ?? '', 'ຂໍ້ຄວາມ', { min: 0, max: 300 }), v = await get(me, id);
    await db.lock('join:' + v.id, async () => {
      const js = await joinsOf(v.id); if (js.some((j) => same(j.UserID, me.ID))) throw conflict('ທ່ານສະໝັກແລ້ວ');
      if (v.seats && js.length >= v.seats) throw conflict('ຄົນເຕັມແລ້ວ'); if (!v.canJoin) throw conflict('ປິດຮັບສະໝັກແລ້ວ');
      await db.insert('Joins', { NoticeID: v.id, UserID: me.ID, Message: message, CreatedAt: now() });
    });
    const n = await db.find('Notices', id), msg = { title: 'ມີຄົນສະໝັກເຂົ້າຮ່ວມ', body: `${me.FullName}: ${n.Title}`, path: path(n) };
    events.toUser(n.OrgID, { type: 'notice', ...msg }); events.toUser(n.OrgID, { type: 'notices' }); background(push.toUser(n.OrgID, { type: 'join', ...msg }));
    return get(me, id);
  }
  async function leave(me, id) {
    const n = await db.find('Notices', id); await db.removeWhere('Joins', (j) => same(j.NoticeID, id) && same(j.UserID, me.ID)); if (n) events.toUser(n.OrgID, { type: 'notices' }); return get(me, id);
  }
  async function attendees(me, id) {
    await mine(me, id); const people = by(await db.all('Users'), 'ID');
    return (await joinsOf(id)).sort((a, b) => a.ID - b.ID).map((j) => ({ j, u: people.get(String(j.UserID)) })).filter((x) => active(x.u)).map(({ j, u }) => ({ id: j.ID, name: u.FullName, phone: String(u.Phone || ''), userType: u.UserType, verified: verified(u), message: j.Message, createdAt: j.CreatedAt }));
  }
  async function remind() {
    const t = now();
    for (const n of await db.all('Notices')) {
      if (n.Status !== 'Open' || n.RemindedAt || !n.StartDate) continue;
      const left = impact.minutes(t, `${n.StartDate} ${n.StartTime || '08:00'}:00`); if (!(left > 0 && left <= 1440)) continue;
      await db.update('Notices', n.ID, { RemindedAt: t }); await tellJoined(n, `${n.StartDate === t.slice(0, 10) ? 'ມື້ນີ້' : 'ມື້ອື່ນ'}${n.StartTime ? ' ' + n.StartTime + ' ໂມງ' : ''}: ${KINDS[n.Kind]}`);
    }
  }
  // ---------- ຜູ້ດູແລ ----------
  const all = async () => (await present(await db.all('Notices'))).sort((a, b) => b.id - a.id);
  async function moderate(id, b) {
    const hide = b?.hidden === true, note = text(b?.note ?? '', 'ເຫດຜົນ', { min: 0, max: 200 }), n = await db.update('Notices', id, { Status: hide ? 'Hidden' : 'Open', Note: hide ? note : '' }); if (!n) throw notFound();
    const msg = { title: hide ? 'ປະກາດຂອງທ່ານຖືກເຊື່ອງ' : 'ປະກາດຂອງທ່ານສະແດງແລ້ວ', body: note || n.Title, path: path(n) };
    events.toAll({ type: 'notices' }); events.toUser(n.OrgID, { type: 'notice', ...msg }); background(push.toUser(n.OrgID, { type: 'announce', ...msg })); return n;
  }
  async function adminRemove(id) { const n = await db.find('Notices', id); if (!n) throw notFound(); await drop(n, true); return n; }
  async function forget(userId) { await db.removeWhere('Joins', (j) => same(j.UserID, userId)); for (const n of (await db.all('Notices')).filter((x) => same(x.OrgID, userId))) await drop(n, true); }
  return { list, own, joined, get, create, edit, setOpen, remove, join, leave, attendees, remind, all, moderate, adminRemove, forget };
}
