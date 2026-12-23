import { bad, forbidden, notFound, conflict, tooMany } from '../lib/errors.js';
import { CODES } from '../../public/js/regions.js';
import { same, text, oneOf, age, httpUrl, imageUrl, intlPhone } from '../lib/util.js';
import { hoursOf } from './impact.js';
import { GENDERS, HELP_MODES, modesOf, orgOf, verified } from './users.js';

const st = (r) => String(r.Status || '').trim().toLowerCase();
const LABEL = { pending: 'ລໍຖ້າ', accepted: 'ຮັບແລ້ວ', completed: 'ສຳເລັດ', cancelled: 'ຍົກເລີກ' };

export function createRequests(ctx) {
  const { db, now, cfg, limiter, push, events, users, background, files } = ctx;
  const modeOf = (r) => (r.HelpMode === 'Online' ? 'Online' : 'Offline');              // ຄຳຂໍເກົ່າ = ອັອບລາຍ
  const path = (id) => '#/request/' + id;

  async function present(rows) {
    const rate = await users.ratingMap(), people = new Map();
    for (const r of rows) for (const id of [r.RequesterID, r.VolunteerID]) if (id && !people.has(String(id))) people.set(String(id), await db.find('Users', id));
    const person = (id, name) => {
      if (!id) return null;
      const u = people.get(String(id));
      return { name: name || u?.FullName || '', photoUrl: imageUrl(u?.PhotoURL), org: orgOf(u), verified: verified(u), helpModes: modesOf(u), rating: u ? rate(u) : { average: 0, count: 0 } };
    };
    return rows.map((r) => ({
      id: r.ID, status: st(r), topic: r.Topic, details: r.Details, mode: modeOf(r), province: r.Province || '', district: r.District || '', voice: !!r.VoiceID, age: r.Age, gender: r.Gender,
      origin: { name: r.OriginName, url: httpUrl(r.OriginLocation) }, dest: { name: r.DestName, url: httpUrl(r.DestLocation) },
      date: String(r.Date || ''), time: String(r.Time || '').slice(0, 5), createdAt: r.CreatedAt, updatedAt: r.UpdatedAt || r.CreatedAt,
      acceptedAt: r.AcceptedAt || '', completedAt: r.CompletedAt || '', cancelledAt: r.CancelledAt || '',
      requester: person(r.RequesterID, r.RequesterName), volunteer: person(r.VolunteerID, r.VolunteerName)
    }));
  }
  const when = (r) => `${r.Date} ${r.Time}`;
  const mine = (r, me) => same(r.RequesterID, me.ID) || (r.VolunteerID && same(r.VolunteerID, me.ID));
  const volunteerOnly = (me) => { if (me.UserType !== 'Volunteer') throw forbidden('ສະເພາະອາສາສະໝັກເທົ່ານັ້ນ'); };
  /** ຂໍ້ມູນຜູ້ຂໍ (ທີ່ຢູ່, ເບີໂທ) ໃຫ້ສະເພາະອາສາສະໝັກທີ່ຢືນຢັນຕົວຕົນແລ້ວ */
  const helperOnly = async (me) => { volunteerOnly(me); if (!(await users.mayHelp(me))) throw forbidden('ທ່ານຈະເບິ່ງ ແລະ ຮັບຄຳຂໍໄດ້ ຫຼັງຈາກຜູ້ດູແລກວດເອກະສານຂອງທ່ານແລ້ວ', 'unverified'); };
  const callHelpers = async (msg, mode, province, exceptId) => { const ids = (await users.helpers(mode, province)).filter((x) => !same(x, exceptId)); for (const x of ids) events.toUser(x, { ...msg, type: 'notice', sound: true }); background(push.toUsers(ids, msg)); };
  const changed = (r) => {
    events.toVolunteers({ type: 'requests' });
    for (const id of new Set([r.RequesterID, r.VolunteerID])) if (id) events.toUser(id, { type: 'mine', id: r.ID });
  };
  const tell = (id, title, body, r) => {
    events.toUser(id, { type: 'notice', title, body, path: path(r.ID) });
    background(push.toUser(id, { type: 'request', title, body, path: path(r.ID) }));
  };

  async function pending(me) {
    await helperOnly(me);
    const can = modesOf(me), near = (r) => modeOf(r) === 'Online' || !me.Province || !r.Province || r.Province === me.Province;
    const fits = (r) => (near(r) ? 2 : 0) + (!can.length || can.includes(modeOf(r)) ? 1 : 0);   // ໃກ້ ແລະ ຮູບແບບທີ່ຊ່ວຍໄດ້ຂຶ້ນກ່ອນ
    const rows = (await db.all('Requests')).filter((r) => st(r) === 'pending')
      .sort((a, b) => fits(b) - fits(a) || String(b.UpdatedAt || b.CreatedAt).localeCompare(String(a.UpdatedAt || a.CreatedAt))).slice(0, 100);
    return (await present(rows)).map((o, i) => ({ ...o, near: near(rows[i]) }));
  }
  const active = async (me) => { const n = await ctx.chat.unread(me); return (await present((await db.all('Requests'))
    .filter((r) => mine(r, me) && ['pending', 'accepted'].includes(st(r))).sort((a, b) => when(a).localeCompare(when(b))))).map((r) => ({ ...r, unread: n[r.id] || 0 })); };

  async function history(me) {
    const rows = (await db.all('Requests')).filter((r) => mine(r, me) && ['completed', 'cancelled'].includes(st(r)))
      .sort((a, b) => String(b.UpdatedAt).localeCompare(String(a.UpdatedAt)));
    const ratings = await db.all('Ratings');
    const out = await present(rows);
    return out.map((o, i) => {
      const of = ratings.filter((x) => same(x.RequestID, o.id));
      const pick = (f) => { const x = of.find(f); return x ? { stars: Number(x.Stars), comment: x.Comment || '' } : null; };
      return { ...o, role: same(rows[i].RequesterID, me.ID) ? 'requester' : 'volunteer', given: pick((x) => same(x.RaterID, me.ID)), received: pick((x) => same(x.RateeID, me.ID)) };
    });
  }
  async function toRate(me) {
    const rated = new Set((await db.all('Ratings')).filter((x) => same(x.RaterID, me.ID)).map((x) => String(x.RequestID)));
    const rows = (await db.all('Requests')).filter((r) => st(r) === 'completed' && r.VolunteerID && mine(r, me) && !rated.has(String(r.ID)))
      .sort((a, b) => String(b.CompletedAt).localeCompare(String(a.CompletedAt)));
    return (await present(rows)).map((o, i) => ({ ...o, other: same(rows[i].RequesterID, me.ID) ? o.volunteer : o.requester }));
  }
  async function get(me, id) {
    const r = await db.find('Requests', id);
    if (!r) throw notFound('ບໍ່ພົບຄຳຂໍນີ້ (ອາດຖືກລຶບແລ້ວ)');
    if (!mine(r, me) && !(me.UserType === 'Volunteer' && st(r) === 'pending')) throw forbidden(st(r) === 'accepted' ? 'ຄຳຂໍນີ້ມີອາສາສະໝັກຄົນອື່ນຮັບແລ້ວ' : undefined);
    if (!mine(r, me)) await helperOnly(me);
    const [o] = await present([r]);
    const rated = (await db.all('Ratings')).some((x) => same(x.RequestID, r.ID) && same(x.RaterID, me.ID));
    const unread = mine(r, me) ? (await ctx.chat.unread(me))[r.ID] || 0 : 0;
    const hours = st(r) === 'completed' ? Number((await ctx.impact.forRequest(r.ID))?.Hours) || 0 : 0;
    return { ...o, unread, hours, role: same(r.RequesterID, me.ID) ? 'requester' : same(r.VolunteerID, me.ID) ? 'volunteer' : 'viewer', canRate: st(r) === 'completed' && !!r.VolunteerID && mine(r, me) && !rated };
  }

  async function create(me, b) {
    if (me.UserType !== 'Helper') throw forbidden(me.UserType === 'Org' ? 'ບັນຊີອົງກອນໃຊ້ “ປະກາດ” ແທນການສົ່ງຄຳຂໍ' : 'ບັນຊີອາສາສະໝັກສົ່ງຄຳຂໍບໍ່ໄດ້');
    const mode = oneOf(b?.mode ?? 'Offline', HELP_MODES, 'ຮູບແບບການຊ່ວຍເຫຼືອ'), voice = b?.voice ? files.fromBase64(b.voice, 'audio', 'ສຽງ') : null;
    const need = voice || mode === 'Online' ? 0 : 1;                 // ມີສຽງ ຫຼື ຊ່ວຍທາງອອນລາຍ: ບໍ່ບັງຄັບສະຖານທີ່
    const Province = b?.province || mode === 'Offline' ? oneOf(b?.province || me.Province, CODES, 'ແຂວງ') : me.Province || '';
    const rec = {
      Province, District: text(b?.district ?? me.District ?? '', 'ເມືອງ', { min: 0, max: 80 }), RequesterID: me.ID, RequesterName: text(b?.fullName, 'ຊື່', { max: 100 }), Age: age(b?.age), Gender: oneOf(b?.gender, GENDERS, 'ເພດ'),
      Topic: text(b?.topic ?? '', 'ຫົວຂໍ້', { min: voice ? 0 : 1, max: 120 }) || 'ຂໍຄວາມຊ່ວຍເຫຼືອ (ສຽງ)', Details: text(b?.details ?? '', 'ລາຍລະອຽດ', { min: voice ? 0 : 1, max: 1500, multiline: true }), HelpMode: mode, VoiceID: '',
      OriginName: text(b?.originName ?? '', 'ຕົ້ນທາງ', { min: need, max: 200 }), OriginLocation: link(b?.originUrl, 'ຕົ້ນທາງ'),
      DestName: text(b?.destName ?? '', 'ປາຍທາງ', { min: need, max: 200 }), DestLocation: link(b?.destUrl, 'ປາຍທາງ'),
      Date: String(b?.date || ''), Time: String(b?.time || ''), Status: 'Pending', VolunteerID: '', VolunteerName: '',
      CreatedAt: now(), CompletedAt: '', AcceptedAt: '', UpdatedAt: now(), CancelledAt: '', ReleasedCount: 0
    };
    if (!/^20\d\d-(0[1-9]|1[0-2])-([0-2]\d|3[01])$/.test(rec.Date)) throw bad('ກະລຸນາເລືອກວັນທີ');
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(rec.Time)) throw bad('ກະລຸນາເລືອກເວລາ');
    if (rec.Date < now().slice(0, 10)) throw bad('ວັນທີຜ່ານມາແລ້ວ ກະລຸນາເລືອກວັນໃໝ່');
    if (limiter.count('req:' + me.ID) >= 10) throw tooMany('ສົ່ງຄຳຂໍຫຼາຍເກີນໄປ ກະລຸນາລໍຖ້າສັກຄູ່ ແລ້ວລອງໃໝ່');
    limiter.hit('req:' + me.ID, 3600000);
    // ຄຳຂໍເກົ່າຖືກລຶບອັດຕະໂນມັດ ແຕ່ຄະແນນຍັງອ້າງເຖິງ ID ເກົ່າ: ຫ້າມໃຊ້ ID ຊ້ຳ
    let floor = 0;
    for (const t of ['Ratings', 'Service', 'Reports']) for (const x of await db.all(t)) floor = Math.max(floor, Number(x.RequestID) || 0);
    if (voice) rec.VoiceID = await files.saveDocument(voice, 'u' + me.ID, 'audio');
    let r;
    try { r = await db.insert('Requests', rec, { floor }); } catch (e) { await files.dropDocument(rec.VoiceID).catch(() => {}); throw e; }
    changed(r); ctx.impact.count({ Created: 1, Online: mode === 'Online' ? 1 : 0 }, r.Province);
    const msg = { type: 'request', title: 'ມີຄຳຂໍໃໝ່', body: `${r.RequesterName} ຕ້ອງການ: ${r.Topic}`, path: path(r.ID) };
    await callHelpers(msg, rec.HelpMode, rec.Province);
    return get(me, r.ID);
  }
  function link(v, label) {
    if (!String(v ?? '').trim()) return '';
    const u = httpUrl(v); if (!u) throw bad(`ລິ້ງແຜນທີ່${label}ບໍ່ຖືກຕ້ອງ`); return u;
  }

  async function change(id, fn) {
    const r = await db.update('Requests', id, fn);
    if (!r) throw notFound('ບໍ່ພົບຄຳຂໍນີ້');
    return r;
  }
  async function accept(me, id) {
    await helperOnly(me);
    const r = await change(id, (x) => {
      if (st(x) !== 'pending') throw conflict('ຄຳຂໍນີ້ມີອາສາສະໝັກຄົນອື່ນຮັບແລ້ວ', 'taken');
      if (same(x.RequesterID, me.ID)) throw forbidden('ທ່ານຮັບຄຳຂໍຂອງຕົນເອງບໍ່ໄດ້');
      return { Status: 'Accepted', VolunteerID: me.ID, VolunteerName: me.FullName, AcceptedAt: now(), UpdatedAt: now(), RemindedAt: '' };
    });
    ctx.impact.count({ Accepted: 1, WaitMinutes: Math.max(0, Math.round(ctx.impact.minutes(r.CreatedAt, r.AcceptedAt))) }, r.Province);
    changed(r); tell(r.RequesterID, 'ມີອາສາສະໝັກຮັບແລ້ວ', `${me.FullName} ຈະຊ່ວຍ: ${r.Topic}`, r);
    return get(me, id);
  }
  async function release(me, id) {
    const r = await change(id, (x) => {
      if (!same(x.VolunteerID, me.ID)) throw forbidden('ທ່ານບໍ່ໄດ້ຮັບຜິດຊອບຄຳຂໍນີ້');
      if (st(x) !== 'accepted') throw conflict('ຄືນຄຳຂໍນີ້ບໍ່ໄດ້ ເພາະສະຖານະແມ່ນ “' + LABEL[st(x)] + '”');
      return { Status: 'Pending', VolunteerID: '', VolunteerName: '', AcceptedAt: '', UpdatedAt: now(), ReleasedCount: (Number(x.ReleasedCount) || 0) + 1 };
    });
    changed(r); events.toUser(me.ID, { type: 'mine', id: r.ID });
    tell(r.RequesterID, 'ກຳລັງຫາອາສາສະໝັກຄົນໃໝ່', `ອາສາສະໝັກຄົນເກົ່າຄືນຄຳຂໍ “${r.Topic}”`, r);
    await callHelpers({ type: 'request', title: 'ຄຳຂໍຕ້ອງການອາສາສະໝັກຄົນໃໝ່', body: r.Topic, path: path(r.ID) }, modeOf(r), r.Province, me.ID);
  }
  async function cancel(id, me /* null = ຜູ້ດູແລ */) {
    const r = await change(id, (x) => {
      if (me && !same(x.RequesterID, me.ID)) throw forbidden('ທ່ານບໍ່ມີສິດຍົກເລີກຄຳຂໍນີ້');
      if (!['pending', 'accepted'].includes(st(x))) throw conflict('ຍົກເລີກບໍ່ໄດ້ ເພາະສະຖານະແມ່ນ “' + LABEL[st(x)] + '”');
      return { Status: 'Cancelled', CancelledAt: now(), UpdatedAt: now() };
    });
    changed(r); ctx.impact.count({ Cancelled: 1 }, r.Province);
    const who = me ? 'ຜູ້ຂໍ' : 'ຜູ້ດູແລລະບົບ';
    if (r.VolunteerID) tell(r.VolunteerID, 'ຄຳຂໍຖືກຍົກເລີກ', `“${r.Topic}” ຖືກຍົກເລີກໂດຍ${who}`, r);
    if (!me) tell(r.RequesterID, 'ຄຳຂໍຖືກຍົກເລີກ', `“${r.Topic}” ຖືກຍົກເລີກໂດຍ${who}`, r);
    return r;
  }
  async function complete(me, id, b) {
    const hours = hoursOf(b?.hours);
    const r = await change(id, (x) => {
      if (!mine(x, me)) throw forbidden('ທ່ານບໍ່ມີສິດປິດວຽກນີ້');
      if (st(x) !== 'accepted') throw conflict('ປິດວຽກບໍ່ໄດ້ ເພາະສະຖານະແມ່ນ “' + LABEL[st(x)] + '”');
      return { Status: 'Completed', CompletedAt: now(), UpdatedAt: now() };
    });
    await ctx.impact.record(r, hours, same(r.RequesterID, me.ID));
    await db.update('Users', r.VolunteerID, (u) => ({ HelpedCount: (Number(u.HelpedCount) || 0) + 1 }));
    await db.update('Users', r.RequesterID, (u) => ({ ReceivedHelpCount: (Number(u.ReceivedHelpCount) || 0) + 1 }));
    changed(r);
    const other = same(r.VolunteerID, me.ID) ? r.RequesterID : r.VolunteerID;
    tell(other, 'ວຽກສຳເລັດແລ້ວ', `“${r.Topic}” ສຳເລັດແລ້ວ ກະລຸນາໃຫ້ຄະແນນ`, r);
    return get(me, id);
  }
  async function contact(me, id) {
    const r = await db.find('Requests', id);
    if (!r) throw notFound('ບໍ່ພົບຄຳຂໍນີ້');
    let other;
    if (same(r.RequesterID, me.ID)) other = r.VolunteerID;
    else if (same(r.VolunteerID, me.ID)) other = r.RequesterID;
    else if (cfg.contactBeforeAccept && st(r) === 'pending' && await users.mayHelp(me)) other = r.RequesterID;
    else throw forbidden('ທ່ານບໍ່ມີສິດເບິ່ງຂໍ້ມູນຕິດຕໍ່ນີ້');
    const u = other && await db.find('Users', other);
    if (!u || u.Status === 'Deleted') throw notFound('ຍັງບໍ່ມີຂໍ້ມູນຕິດຕໍ່');
    if (u.HidePhone === 'yes') return { name: u.FullName, hidden: true };
    return { name: u.FullName, phone: String(u.Phone || ''), tel: '+' + intlPhone(u.Phone), whatsapp: intlPhone(u.WhatsApp || u.Phone) };
  }
  async function rate(me, id, b) {
    const stars = Number(b?.stars);
    if (!Number.isInteger(stars) || stars < 1 || stars > 5) throw bad('ກະລຸນາເລືອກ 1 ຫາ 5 ດາວ');
    const hours = hoursOf(b?.hours), comment = text(b?.comment ?? '', 'ຄຳຄິດເຫັນ', { min: 0, max: 500, multiline: true });
    const r = await db.find('Requests', id);
    if (!r) throw notFound('ບໍ່ພົບຄຳຂໍນີ້');
    if (!mine(r, me)) throw forbidden();
    if (st(r) !== 'completed') throw conflict('ໃຫ້ຄະແນນໄດ້ຫຼັງຈາກວຽກສຳເລັດເທົ່ານັ້ນ');
    const asRequester = same(r.RequesterID, me.ID), direction = asRequester ? 'toVolunteer' : 'toRequester';
    await db.insert('Ratings', { RequestID: r.ID, RaterID: me.ID, RateeID: asRequester ? r.VolunteerID : r.RequesterID, Direction: direction, Stars: stars, Comment: comment, CreatedAt: now() }, {
      check: (rows) => { if (rows.some((x) => same(x.RequestID, r.ID) && same(x.RaterID, me.ID))) throw conflict('ທ່ານໃຫ້ຄະແນນລາຍການນີ້ແລ້ວ'); }
    });
    if (asRequester) await ctx.impact.confirm(r.ID, hours);
  }
  async function voice(me, id) {
    await get(me, id);                                               // ສິດຄືກັບການເບິ່ງຄຳຂໍ
    const f = await files.readDocument((await db.find('Requests', id)).VoiceID); if (!f) throw notFound('ບໍ່ພົບສຽງນີ້'); return f;
  }
  async function drop(r) {
    await ctx.chat.drop((m) => same(m.RequestID, r.ID));
    if (r.VoiceID) await files.dropDocument(r.VoiceID).catch(() => {});
    await db.remove('Requests', r.ID);
  }
  /** ລຶບຄຳຂໍທີ່ສຳເລັດ ຫຼື ຍົກເລີກເກີນ retentionDays ວັນ (0 = ບໍ່ລຶບ) */
  async function purge() {
    if (!(cfg.retentionDays > 0)) return 0;
    const cutoff = now(new Date(Date.now() - cfg.retentionDays * 86400000));
    const held = new Set((await db.all('Reports')).filter((x) => x.Status === 'Open').map((x) => String(x.RequestID)));   // ມີລາຍງານຄ້າງ: ເກັບໄວ້ກ່ອນ
    const old = (await db.all('Requests')).filter((r) => {
      const ref = st(r) === 'completed' ? r.CompletedAt : st(r) === 'cancelled' ? r.CancelledAt : '';
      return ref && String(ref) < cutoff && !held.has(String(r.ID));
    });
    for (const r of old) await drop(r);
    return old.length;
  }
  return { pending, active, history, toRate, get, create, accept, release, cancel, complete, contact, rate, purge, present, voice, drop };
}
