// ລາຍງານບັນຫາຈາກສະມາຊິກ ເຖິງຜູ້ດູແລ
import { conflict, forbidden, notFound, tooMany } from '../lib/errors.js';
import { same, by, text, oneOf } from '../lib/util.js';

export const REASONS = ['ຮູ້ສຶກບໍ່ປອດໄພ', 'ເວົ້າ ຫຼື ເຮັດບໍ່ສຸພາບ', 'ຂໍເງິນ ຫຼື ຫຼອກລວງ', 'ບໍ່ມາຕາມນັດ', 'ອື່ນໆ'];

export function createReports(ctx) {
  const { db, now, limiter, events, push, users, background } = ctx;

  const provinceOf = async (r) => (await db.find('Users', r.TargetID))?.Province || (await db.find('Users', r.ReporterID))?.Province || '';
  async function create(me, requestId, b) {
    const r = await db.find('Requests', requestId);
    if (!r) throw notFound('ບໍ່ພົບຄຳຂໍນີ້');
    let target;
    if (same(r.RequesterID, me.ID)) target = r.VolunteerID;
    else if (same(r.VolunteerID, me.ID) || (r.Status === 'Pending' && await users.mayHelp(me))) target = r.RequesterID;
    else throw forbidden();
    if (!target) throw conflict('ຄຳຂໍນີ້ຍັງບໍ່ມີອາສາສະໝັກ');
    const rec = { ReporterID: me.ID, TargetID: target, RequestID: r.ID, Topic: r.Topic, Reason: oneOf(b?.reason, REASONS, 'ເຫດຜົນ'), Detail: text(b?.detail, 'ລາຍລະອຽດ', { max: 1500, multiline: true }), Status: 'Open', Note: '', CreatedAt: now(), ClosedAt: '' };
    if (limiter.count('report:' + me.ID) >= 10) throw tooMany();
    limiter.hit('report:' + me.ID, 86400000);
    await db.insert('Reports', rec, { check: (rows) => { if (rows.some((x) => x.Status === 'Open' && same(x.ReporterID, me.ID) && same(x.RequestID, r.ID) && same(x.TargetID, target))) throw conflict('ທ່ານລາຍງານແລ້ວ ຜູ້ດູແລກຳລັງກວດ'); } });
    ctx.admin.alert({ title: 'ມີລາຍງານບັນຫາໃໝ່', body: rec.Reason, path: 'admin#/reports', province: await provinceOf(rec) });     // ບໍ່ໃສ່ລາຍລະອຽດໃນໜ້າຈໍລັອກ
  }
  async function createForNotice(me, noticeId, b) {
    const n = await db.find('Notices', noticeId); if (!n) throw notFound('ບໍ່ພົບປະກາດນີ້'); if (same(n.OrgID, me.ID)) throw forbidden();
    const rec = { ReporterID: me.ID, TargetID: n.OrgID, RequestID: '', NoticeID: n.ID, Topic: 'ປະກາດ: ' + n.Title, Reason: oneOf(b?.reason, REASONS, 'ເຫດຜົນ'), Detail: text(b?.detail, 'ລາຍລະອຽດ', { max: 1500, multiline: true }), Status: 'Open', Note: '', CreatedAt: now(), ClosedAt: '' };
    if (limiter.hit('report:' + me.ID, 86400000) > 10) throw tooMany();
    await db.insert('Reports', rec, { check: (rows) => { if (rows.some((x) => x.Status === 'Open' && same(x.ReporterID, me.ID) && same(x.NoticeID, n.ID))) throw conflict('ທ່ານລາຍງານແລ້ວ ຜູ້ດູແລກຳລັງກວດ'); } });
    ctx.admin.alert({ title: 'ມີລາຍງານບັນຫາໃໝ່', body: rec.Reason, path: 'admin#/reports', province: await provinceOf(rec) });
  }
  async function list() {
    const people = by(await db.all('Users'), 'ID'), rows = await db.all('Reports');
    const who = (id) => { const u = people.get(String(id)); return { id: Number(id), name: u?.OrgName || u?.FullName || 'ບັນຊີທີ່ລຶບແລ້ວ', phone: String(u?.Phone || ''), userType: u?.UserType || 'Deleted', status: u?.Status || 'Deleted', reports: rows.filter((x) => same(x.TargetID, id)).length }; };
    return rows.sort((a, b) => (b.Status === 'Open') - (a.Status === 'Open') || b.ID - a.ID).map((x) => ({ id: x.ID, province: people.get(String(x.TargetID))?.Province || people.get(String(x.ReporterID))?.Province || '', open: x.Status === 'Open', reason: x.Reason, detail: x.Detail, topic: x.Topic, requestId: x.RequestID, noticeId: x.NoticeID || '', note: x.Note, createdAt: x.CreatedAt, closedAt: x.ClosedAt, reporter: who(x.ReporterID), target: who(x.TargetID) }));
  }
  async function close(id, b) {
    const note = text(b?.note ?? '', 'ບັນທຶກ', { min: 0, max: 500, multiline: true });
    const x = await db.update('Reports', id, (r) => { if (r.Status !== 'Open') throw conflict('ລາຍງານນີ້ປິດແລ້ວ'); return { Status: 'Closed', Note: note, ClosedAt: now() }; });
    if (!x) throw notFound();
    const msg = { title: 'ຜູ້ດູແລກວດລາຍງານຂອງທ່ານແລ້ວ', body: 'ຂອບໃຈທີ່ຊ່ວຍໃຫ້ຊຸມຊົນປອດໄພ', path: '#/' };
    events.toUser(x.ReporterID, { type: 'notice', ...msg }); background(push.toUser(x.ReporterID, { type: 'report', ...msg }));
    return x;
  }
  const find = async (id) => { const r = await db.find('Reports', id); if (!r) throw notFound(); return r; };
  const messages = async (id) => ctx.chat.forReport(await find(id));
  const voice = async (id, messageId) => ctx.chat.reportVoice(await find(id), messageId);
  return { create, createForNotice, list, close, messages, voice, find, provinceOf };
}
