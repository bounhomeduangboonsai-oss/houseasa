// ຊົ່ວໂມງອາສາ, ໃບຢັ້ງຢືນ, ລາຍງານປະຈຳເດືອນ ແລະ ເຕືອນນັດໝາຍ.
// ຄຳຂໍຖືກລຶບຫຼັງຈົບວຽກ 7 ມື້ ຈຶ່ງເກັບສະຖິຕິແຍກ ໂດຍບໍ່ເກັບຊື່ຜູ້ຂໍ ຫຼື ເລື່ອງທີ່ຂໍ.
import crypto from 'node:crypto';
import { bad, conflict, forbidden, notFound } from '../lib/errors.js';
import { CODES } from '../../public/js/regions.js';
import { orgOf } from './users.js';
import { same, by, text, oneOf } from '../lib/util.js';

const COUNTS = ['Created', 'Online', 'Cancelled', 'NewHelpers', 'NewVolunteers', 'NewOrgs', 'Accepted', 'WaitMinutes'];
const sum = (list, f) => Math.round(list.reduce((s, x) => s + (Number(f(x)) || 0), 0) * 10) / 10;
export const hoursOf = (v) => {
  if (v === undefined || v === null || v === '') return 0;
  const n = Number(v); if (!(n >= 0.5 && n <= 12 && Number.isInteger(n * 2))) throw bad('ຊົ່ວໂມງຕ້ອງຢູ່ລະຫວ່າງ 0.5 ຫາ 12'); return n;
};

export function createImpact(ctx) {
  const { db, cfg, now, events, push, background, log } = ctx;
  const month = (s) => String(s || '').slice(0, 7), minutes = (a, b) => (Date.parse(String(b).replace(' ', 'T') + 'Z') - Date.parse(String(a).replace(' ', 'T') + 'Z')) / 60000;
  const who = (id) => crypto.createHmac('sha256', cfg.tokenSecret).update('helped-' + id).digest('hex').slice(0, 16);      // ນັບຄົນບໍ່ຊ້ຳ ໂດຍບໍ່ຮູ້ວ່າແມ່ນໃຜ

  // ---------- ຕົວນັບລາຍເດືອນ ----------
  const statKey = (m, p) => (p ? m + '_' + p : m);
  const bumpOne = (add, p) => db.lock('stats', async () => {
    const m = month(now()), key = statKey(m, p), here = (x) => !p || x.Province === p;
    if (await db.find('Stats', key)) return db.update('Stats', key, (s) => Object.fromEntries(Object.entries(add).map(([k, v]) => [k, (Number(s[k]) || 0) + v])));
    // ເດືອນທຳອິດທີ່ໃຊ້: ນັບຈາກຂໍ້ມູນທີ່ມີຢູ່ (ລວມລາຍການທີ່ຫາກໍ່ເກີດ)
    const rq = (await db.all('Requests')).filter(here), made = rq.filter((r) => month(r.CreatedAt) === m), us = (await db.all('Users')).filter((u) => here(u) && month(u.CreatedAt) === m), acc = rq.filter((r) => month(r.AcceptedAt) === m);
    return db.insert('Stats', { Month: m, Province: p || '', Created: made.length, Online: made.filter((r) => r.HelpMode === 'Online').length, Cancelled: rq.filter((r) => month(r.CancelledAt) === m).length, NewHelpers: us.filter((u) => u.UserType === 'Helper').length, NewVolunteers: us.filter((u) => u.UserType === 'Volunteer').length, NewOrgs: us.filter((u) => u.UserType === 'Org').length, Accepted: acc.length, WaitMinutes: Math.round(acc.reduce((s, r) => s + minutes(r.CreatedAt, r.AcceptedAt), 0)) }, { id: key });
  }).catch((e) => log.warn('stats', e.message));
  const bump = async (add, p) => { await bumpOne(add); if (p) await bumpOne(add, p); };
  const count = (add, p) => background(bump(add, p));

  // ---------- ຊົ່ວໂມງ ----------
  async function record(r, hours, byRequester) {
    await db.insert('Service', { RequestID: r.ID, VolunteerID: r.VolunteerID, Province: r.Province || '', Who: who(r.RequesterID), Hours: hours, Mode: r.HelpMode === 'Online' ? 'Online' : 'Offline', Date: [String(r.Date), String(r.CompletedAt).slice(0, 10)].sort()[0], CompletedAt: r.CompletedAt, Confirmed: byRequester && hours ? 'yes' : '' });
  }
  const forRequest = async (id) => (await db.all('Service')).find((s) => same(s.RequestID, id));
  async function confirm(requestId, hours) {
    const s = await forRequest(requestId); if (!s) return;
    await db.update('Service', s.ID, { ...(hours && { Hours: hours }), ...((hours || s.Hours) && { Confirmed: 'yes' }) });
  }
  const jobs = async (userId) => (await db.all('Service')).filter((s) => same(s.VolunteerID, userId)).sort((a, b) => String(b.CompletedAt).localeCompare(String(a.CompletedAt)));
  const jobView = (s) => ({ id: s.ID, date: s.Date, mode: s.Mode, hours: Number(s.Hours) || 0, confirmed: !!s.Confirmed });

  // ---------- ໃບຢັ້ງຢືນ ----------
  const certView = (c) => ({ id: c.ID, code: c.Status === 'Issued' ? c.Code : '', status: c.Status, name: c.FullName, org: c.OrgName || '', jobs: c.Jobs, hours: c.Hours, from: c.FromDate, to: c.ToDate, requestedAt: c.RequestedAt, issuedAt: c.IssuedAt, note: c.Note, signer: c.Signer, signerTitle: c.SignerTitle });
  async function mine(me) {
    const list = await jobs(me.ID), certs = (await db.all('Certificates')).filter((c) => same(c.UserID, me.ID)).sort((a, b) => b.ID - a.ID);
    const last = certs.find((c) => ['Pending', 'Issued'].includes(c.Status)), good = list.filter((s) => Number(s.Hours) > 0);
    return { hours: sum(list, (s) => s.Hours), jobs: list.map(jobView), certificates: certs.map(certView), canRequest: good.length > 0 && last?.Status !== 'Pending' && !(last && last.Jobs === good.length && Number(last.Hours) === sum(list, (s) => s.Hours)) };
  }
  async function request(me) {
    if (me.UserType !== 'Volunteer') throw forbidden('ສະເພາະອາສາສະໝັກເທົ່ານັ້ນ');
    const m = await mine(me); if (!m.canRequest) throw conflict(m.certificates[0]?.status === 'Pending' ? 'ທ່ານຂໍໃບຢັ້ງຢືນແລ້ວ ກະລຸນາລໍຖ້າຜູ້ດູແລ' : 'ຍັງບໍ່ມີຊົ່ວໂມງອາສາໃໝ່');
    await db.insert('Certificates', { UserID: me.ID, FullName: me.FullName, Code: '', Status: 'Pending', Jobs: 0, Hours: 0, FromDate: '', ToDate: '', RequestedAt: now(), IssuedAt: '', Note: '', Signer: '', SignerTitle: '' }, { check: (rows) => { if (rows.some((c) => same(c.UserID, me.ID) && c.Status === 'Pending')) throw conflict('ທ່ານຂໍໃບຢັ້ງຢືນແລ້ວ ກະລຸນາລໍຖ້າຜູ້ດູແລ'); } });
    ctx.admin.alert({ title: 'ມີຄົນຂໍໃບຢັ້ງຢືນ', body: me.FullName, path: 'admin#/certificates', province: me.Province });
    return mine(me);
  }
  async function list() {
    const people = by(await db.all('Users'), 'ID'), out = [];
    for (const c of (await db.all('Certificates')).sort((a, b) => (b.Status === 'Pending') - (a.Status === 'Pending') || b.ID - a.ID)) {
      const pending = c.Status === 'Pending', js = pending ? await jobs(c.UserID) : [];
      out.push({ ...certView(c), province: people.get(String(c.UserID))?.Province || '', ...(pending && { name: people.get(String(c.UserID))?.FullName || c.FullName, org: orgOf(people.get(String(c.UserID))), hours: sum(js, (s) => s.Hours), list: js.map(jobView) }) });
    }
    return out;
  }
  async function decide(id, b) {
    const status = oneOf(b?.status, ['Issued', 'Rejected', 'Revoked'], 'ຜົນ'), c = await db.find('Certificates', id); if (!c) throw notFound();
    const note = text(b?.note ?? '', 'ເຫດຜົນ', { min: 0, max: 200 }), u = await db.find('Users', c.UserID), need = status === 'Revoked' ? 'Issued' : 'Pending';
    let patch = { Status: status, Note: note };
    if (status === 'Issued') {
      const js = (await jobs(c.UserID)).filter((s) => Number(s.Hours) > 0); if (!js.length) throw bad('ຍັງບໍ່ມີຊົ່ວໂມງອາສາ');
      const days = js.map((s) => String(s.Date)).sort(), set = await ctx.content.settings();
      patch = { ...patch, FullName: u.FullName, OrgName: orgOf(u), Code: Array.from({ length: 10 }, () => 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'[crypto.randomInt(31)]).join(''), Jobs: js.length, Hours: sum(js, (s) => s.Hours), FromDate: days[0], ToDate: days.at(-1), IssuedAt: now(), Signer: set.CertSigner, SignerTitle: set.CertSignerTitle };
    }
    await db.update('Certificates', id, (x) => { if (x.Status !== need) throw conflict('ໃບຢັ້ງຢືນນີ້ຖືກຈັດການແລ້ວ'); return patch; });
    const msg = { path: '#/service', ...(status === 'Issued' ? { title: 'ໄດ້ຮັບໃບຢັ້ງຢືນແລ້ວ', body: `${patch.Hours} ຊົ່ວໂມງອາສາ ຂອບໃຈຫຼາຍໆ` } : { title: status === 'Revoked' ? 'ໃບຢັ້ງຢືນຖືກຍົກເລີກ' : 'ຍັງອອກໃບຢັ້ງຢືນບໍ່ໄດ້', body: note || 'ກະລຸນາຕິດຕໍ່ຜູ້ດູແລ' }) };
    events.toUser(c.UserID, { type: 'notice', ...msg }); background(push.toUser(c.UserID, { type: 'certificate', ...msg }));
    return u?.FullName || c.FullName;
  }
  async function setHours(id, b) {
    const h = hoursOf(b?.hours); if (!h) throw bad('ກະລຸນາປ້ອນຊົ່ວໂມງ');
    const s = await db.update('Service', id, { Hours: h, Confirmed: 'admin' }); if (!s) throw notFound(); return s;
  }
  /** ໃຜມີລະຫັດກໍ່ກວດໄດ້ (ມະຫາວິທະຍາໄລ, ນາຍຈ້າງ) */
  async function verify(code) {
    const k = String(code || '').toUpperCase(), c = /^[A-Z2-9]{10}$/.test(k) && (await db.all('Certificates')).find((x) => x.Code === k && x.Status === 'Issued');
    if (!c) throw notFound('ບໍ່ພົບໃບຢັ້ງຢືນນີ້ ຫຼື ຖືກຍົກເລີກແລ້ວ'); const { id, note, requestedAt, ...v } = certView(c); return v;
  }
  /** ລຶບບັນຊີ: ລຶບໃບຢັ້ງຢືນ, ເກັບຊົ່ວໂມງໄວ້ໃນລາຍງານລວມແບບບໍ່ມີຊື່ */
  async function forget(id) {
    for (const s of await jobs(id)) await db.update('Service', s.ID, { VolunteerID: '' });
    await db.removeWhere('Certificates', (c) => same(c.UserID, id));
  }

  // ---------- ລາຍງານປະຈຳເດືອນ ----------
  async function report(m, p) {
    if (!/^20\d\d-(0[1-9]|1[0-2])$/.test(m)) throw bad('ເດືອນບໍ່ຖືກຕ້ອງ');
    const from = new Map((p ? await db.all('Users') : []).map((u) => [String(u.ID), u.Province])), of = (id) => !p || from.get(String(id)) === p;
    const s = (await db.find('Stats', statKey(m, p))) || {}, sv = (await db.all('Service')).filter((x) => month(x.CompletedAt) === m && (!p || x.Province === p)), rt = (await db.all('Ratings')).filter((x) => month(x.CreatedAt) === m && x.Direction === 'toVolunteer' && of(x.RateeID));
    const n = Object.fromEntries(COUNTS.map((k) => [k, Number(s[k]) || 0])), nt = (await db.all('Notices')).filter((x) => of(x.OrgID)), ids = new Set(nt.map((x) => String(x.ID)));
    return {
      month: m, requests: n.Created, online: n.Online, offline: n.Created - n.Online, cancelled: n.Cancelled, completed: sv.length, hours: sum(sv, (x) => x.Hours),
      helped: new Set(sv.map((x) => x.Who)).size, volunteers: new Set(sv.filter((x) => x.VolunteerID).map((x) => String(x.VolunteerID))).size,
      newHelpers: n.NewHelpers, newVolunteers: n.NewVolunteers, newOrgs: n.NewOrgs, notices: nt.filter((x) => month(x.CreatedAt) === m).length, joins: (await db.all('Joins')).filter((x) => month(x.CreatedAt) === m && ids.has(String(x.NoticeID))).length, waitMinutes: n.Accepted ? Math.round(n.WaitMinutes / n.Accepted) : null, ratings: rt.length, rating: rt.length ? sum(rt, (x) => x.Stars / rt.length) : null
    };
  }
  /** ທຽບທຸກແຂວງໃນເດືອນດຽວ */
  async function byProvince(m) {
    const us = (await db.all('Users')).filter((u) => u.Status !== 'Deleted'), sv = (await db.all('Service')).filter((x) => month(x.CompletedAt) === m), staff = await db.all('Staff'), out = [];
    for (const c of [...CODES, '']) {
      const here = us.filter((u) => (u.Province || '') === c), did = sv.filter((x) => (x.Province || '') === c); if (!c && !here.length && !did.length) continue;
      out.push({ code: c, helpers: here.filter((u) => u.UserType === 'Helper').length, volunteers: here.filter((u) => u.UserType === 'Volunteer').length, orgs: here.filter((u) => u.UserType === 'Org').length, requests: c ? Number((await db.find('Stats', statKey(m, c)))?.Created) || 0 : null, completed: did.length, hours: sum(did, (x) => x.Hours), staff: staff.filter((x) => x.Province === c && x.Status === 'Active').length });
    }
    return out;
  }
  async function reports(want, p) {
    await bump({}, p);
    const cur = month(now()), months = new Set([cur, ...(await db.all('Stats')).filter((s) => (s.Province || '') === (p || '')).map((s) => s.Month)]), list = [...months].sort().reverse();
    const m = want || cur, [y, mm] = m.split('-').map(Number), prev = mm === 1 ? `${y - 1}-12` : `${y}-${String(mm - 1).padStart(2, '0')}`;
    return { months: list, current: cur, province: p || '', report: await report(m, p), previous: months.has(prev) ? await report(prev, p) : null, members: await ctx.users.stats(p), provinces: p ? null : await byProvince(m) };
  }

  // ---------- ເຕືອນນັດໝາຍ ----------
  async function remind() {
    const t = now(); let n = 0;
    for (const r of await db.all('Requests')) {
      if (r.Status !== 'Accepted' || r.RemindedAt) continue;
      const left = Math.round(minutes(t, `${r.Date} ${String(r.Time).slice(0, 5)}:00`));
      if (!(left > 0 && left <= 60)) continue;
      const u = await db.update('Requests', r.ID, (x) => (x.Status === 'Accepted' && !x.RemindedAt ? { RemindedAt: t } : null)); if (u?.RemindedAt !== t) continue;
      if (minutes(r.AcceptedAt, t) < 20) continue;                       // ຫາກໍ່ຮັບ: ທັງສອງຍັງຈື່ໄດ້
      n++;
      for (const [id, other] of [[r.RequesterID, r.VolunteerName], [r.VolunteerID, r.RequesterName]]) {
        const msg = { title: `ນັດໝາຍອີກ ${left} ນາທີ`, body: `${String(r.Time).slice(0, 5)} ໂມງ ກັບ ${other}: ${r.Topic}`, path: '#/request/' + r.ID };
        events.toUser(id, { type: 'notice', sound: true, ...msg }); background(push.toUser(id, { type: 'reminder', ...msg }));
      }
    }
    return n;
  }
  return { count, record, forRequest, confirm, mine, request, list, decide, setHours, verify, forget, reports, remind, minutes };
}
