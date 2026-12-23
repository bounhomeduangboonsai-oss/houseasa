import crypto from 'node:crypto';
import { bad, unauthorized, notFound, tooMany } from '../lib/errors.js';
import { hashPassword, safeEqual, verifyPassword } from '../lib/security.js';
import { modesOf, orgOf } from './users.js';
import { same, text, oneOf, imageUrl, parseList } from '../lib/util.js';

const TTL = 8 * 3600000;

export function createAdmin(ctx) {
  const { db, cfg, tokens, limiter, now, users, requests, content, events, files, push, background, backup, reports } = ctx;
  const print = () => tokens.fingerprint('admin|' + cfg.adminUser + '|' + (cfg.adminPassword || cfg.adminPassHash));

  async function login(b, ip) {
    const k = 'admin:' + ip;
    if (limiter.count(k) >= 6 || limiter.count('admin') >= 60) throw tooMany('ໃສ່ລະຫັດຜິດຫຼາຍເທື່ອເກີນໄປ ກະລຸນາລໍຖ້າ 15 ນາທີ');
    const pass = String(b?.password ?? '').trim().slice(0, 200);
    let okPass = false;
    if (cfg.adminPassword) okPass = safeEqual(pass, cfg.adminPassword.trim());
    else okPass = (await verifyPassword(pass, cfg.adminPassHash, cfg.legacyPepper)).ok && cfg.adminPassHash.includes('$');
    if (!(safeEqual(String(b?.username ?? '').trim(), cfg.adminUser) && okPass)) {
      limiter.hit(k, 900000); limiter.hit('admin', 900000);
      throw bad('ຊື່ຜູ້ໃຊ້ ຫຼື ລະຫັດຜ່ານ ບໍ່ຖືກຕ້ອງ', 'bad_login');
    }
    limiter.reset(k);
    await audit('ເຂົ້າສູ່ລະບົບ', '');
    return { token: tokens.issue({ t: 'a', fp: print(), exp: Date.now() + TTL }) };
  }
  function authenticate(token) {
    const p = tokens.read(token);
    if (!p || p.t !== 'a' || p.fp !== print()) throw unauthorized('ກະລຸນາເຂົ້າສູ່ລະບົບຜູ້ດູແລໃໝ່');
  }
  const audit = (action, target, detail = '') => db.insert('AuditLog', { At: now(), Action: action, Target: String(target), Detail: String(detail).slice(0, 300) });
  const auditLog = async () => (await db.all('AuditLog')).sort((a, b) => b.ID - a.ID).slice(0, 100).map((a) => ({ id: a.ID, at: a.At, action: a.Action, target: a.Target, detail: a.Detail }));

  const alert = (msg) => background(push.toAdmin({ type: 'admin', ...msg }, print()));
  const device = { add: (b) => push.addAdmin(b, print()), remove: (b) => push.removeAdmin(b), state: async (b) => ({ on: await push.hasAdmin(b, print()) }) };
  async function alerts() {
    return { documents: (await db.all('Users')).filter((u) => u.DocStatus === 'Pending' && u.Status !== 'Deleted').length, reports: (await db.all('Reports')).filter((r) => r.Status === 'Open').length, certificates: (await db.all('Certificates')).filter((c) => c.Status === 'Pending').length };
  }
  async function overview() {
    const rq = await db.all('Requests'), n = (s) => rq.filter((r) => r.Status === s).length;
    const ratings = await db.all('Ratings'), us = await db.all('Users');
    return {
      members: await users.stats(), requests: { pending: n('Pending'), accepted: n('Accepted'), completed: n('Completed'), cancelled: n('Cancelled') },
      rating: { count: ratings.length, average: ratings.length ? Math.round(ratings.reduce((s, r) => s + Number(r.Stars), 0) / ratings.length * 10) / 10 : 0 },
      waiting: await requests.present(rq.filter((r) => r.Status === 'Pending').sort((a, b) => String(a.CreatedAt).localeCompare(String(b.CreatedAt))).slice(0, 5)),
      system: {
        database: cfg.demo ? 'ໂໝດຕົວຢ່າງ (ຂໍ້ມູນຫາຍເມື່ອປິດ)' : 'Firestore: ' + cfg.projectId, androidPush: !!cfg.serviceAccount,
        devices: us.reduce((s, u) => s + parseList(u.FcmTokens).length + parseList(u.WebPush).length, 0), online: events.count(),
        documentsWaiting: us.filter((u) => u.DocStatus === 'Pending' && u.Status !== 'Deleted').length, driveFiles: (await content.driveLinks()).length, retentionDays: cfg.retentionDays, lastBackup: await backup.last()
      }
    };
  }
  async function members() {
    const rate = await users.ratingMap();
    return (await db.all('Users')).filter((u) => u.Status !== 'Deleted').sort((a, b) => b.ID - a.ID).map((u) => ({
      id: u.ID, username: u.Username, fullName: u.FullName, age: u.Age, gender: u.Gender, phone: String(u.Phone ?? ''), whatsapp: String(u.WhatsApp ?? ''),
      userType: u.UserType, status: u.Status === 'Suspended' ? 'Suspended' : 'Active', photoUrl: imageUrl(u.PhotoURL), createdAt: u.CreatedAt,
      org: orgOf(u), helpModes: modesOf(u), documentType: u.DocType || '', documentStatus: u.DocStatus || '', hasDocument: !!u.DocID,
      rating: rate(u), helped: Number(u.HelpedCount) || 0, received: Number(u.ReceivedHelpCount) || 0
    }));
  }
  const member = async (id) => { const u = await db.find('Users', id); if (!u || u.Status === 'Deleted') throw notFound('ບໍ່ພົບສະມາຊິກ'); return u; };
  async function editMember(id, b) {
    const u = await member(id), patch = {};
    if (b?.status !== undefined) patch.Status = oneOf(b.status, ['Active', 'Suspended'], 'ສະຖານະ');
    if (b?.userType !== undefined && u.UserType === 'Org') throw bad('ບັນຊີອົງກອນປ່ຽນປະເພດບໍ່ໄດ້');
    if (b?.userType !== undefined) {
      patch.UserType = oneOf(b.userType, ['Helper', 'Volunteer'], 'ປະເພດສະມາຊິກ');
      if (patch.UserType !== u.UserType && (await db.all('Requests')).some((r) => ['Pending', 'Accepted'].includes(r.Status) && (same(r.RequesterID, id) || same(r.VolunteerID, id)))) throw bad('ສະມາຊິກຄົນນີ້ຍັງມີຄຳຂໍ ຫຼື ວຽກທີ່ບໍ່ສຳເລັດ ຈຶ່ງປ່ຽນປະເພດບໍ່ໄດ້');
    }
    await db.update('Users', id, patch);
    events.kick(id);
    await audit(patch.Status === 'Suspended' ? 'ລະງັບບັນຊີ' : patch.Status ? 'ເປີດໃຊ້ບັນຊີ' : 'ປ່ຽນປະເພດສະມາຊິກ', u.FullName, patch.UserType || '');
  }
  async function resetPassword(id) {
    const u = await member(id);
    const abc = 'abcdefghjkmnpqrstuvwxyz23456789';
    const pass = Array.from({ length: 10 }, () => abc[crypto.randomInt(abc.length)]).join('');
    await db.update('Users', id, { Password: await hashPassword(pass) });
    limiter.reset('login:' + String(u.Username).toLowerCase());
    events.kick(id);
    await audit('ຕັ້ງລະຫັດຜ່ານໃໝ່', u.FullName);
    return { password: pass };
  }
  async function document(id) {
    const u = await member(id), f = await files.readDocument(u.DocID);
    if (!f) throw notFound('ບໍ່ມີຮູບເອກະສານ ຫຼື ເປີດບໍ່ໄດ້ ໃຫ້ສະມາຊິກສົ່ງໃໝ່');
    await audit('ເບິ່ງເອກະສານ', u.FullName, u.DocType);
    return f;
  }
  async function verify(id, b) {
    const u = await member(id), status = oneOf(b?.status, ['Verified', 'Rejected'], 'ຜົນການກວດ');
    if (!u.DocType) throw bad('ສະມາຊິກຄົນນີ້ຍັງບໍ່ໄດ້ສົ່ງເອກະສານ');
    const drop = status === 'Rejected' || b?.removeImage === true;       // ບໍ່ຜ່ານ: ບໍ່ມີເຫດຜົນເກັບຮູບໄວ້
    await db.update('Users', id, { DocStatus: status, DocNote: status === 'Rejected' ? text(b?.note ?? '', 'ເຫດຜົນ', { min: 0, max: 200 }) : '', ...(drop && { DocID: '' }) });
    if (drop) await files.dropDocument(u.DocID).catch(() => {});
    await audit(status === 'Verified' ? 'ຢືນຢັນຕົວຕົນ' : 'ເອກະສານບໍ່ຜ່ານ', u.FullName, drop && status === 'Verified' ? 'ລຶບຮູບເອກະສານແລ້ວ' : '');
    const msg = status === 'Verified' ? { title: 'ຢືນຢັນຕົວຕົນແລ້ວ', body: 'ເອກະສານຂອງທ່ານຜ່ານການກວດແລ້ວ' } : { title: 'ເອກະສານບໍ່ຜ່ານ', body: 'ກະລຸນາສົ່ງເອກະສານໃໝ່ໃນເມນູ “ຂ້ອຍ”' };
    events.toUser(id, { type: 'notice', path: '#/document', ...msg });
    background(push.toUser(id, { type: 'document', path: '#/document', ...msg }));
  }
  async function removeMember(id) { const u = await member(id); await users.erase(id); await audit('ລຶບສະມາຊິກ', 'ID ' + u.ID); }

  const csvCell = (v) => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
  async function exportCsv(what) {
    let head, rows;
    if (what === 'members') {
      head = ['ID', 'ຊື່ຜູ້ໃຊ້', 'ຊື່ ແລະ ນາມສະກຸນ', 'ອາຍຸ', 'ເພດ', 'ເບີໂທ', 'WhatsApp', 'ໃນນາມ', 'ຊື່ອົງກອນ', 'ປະເພດ', 'ຮູບແບບການຊ່ວຍເຫຼືອ', 'ເອກະສານ', 'ຜົນກວດເອກະສານ', 'ສະຖານະ', 'ຄະແນນ', 'ຊ່ວຍສຳເລັດ', 'ໄດ້ຮັບການຊ່ວຍ', 'ວັນທີສະໝັກ'];
      rows = (await members()).map((u) => [u.id, u.username, u.fullName, u.age, u.gender, u.phone, u.whatsapp, u.org ? 'ອົງກອນ (CSO)' : 'ສ່ວນຕົວ', u.org, u.userType, u.helpModes.join(' + '), u.documentType, u.documentStatus, u.status, u.rating.average, u.helped, u.received, u.createdAt]);
    } else {
      head = ['ID', 'ສະຖານະ', 'ຮູບແບບ', 'ຫົວຂໍ້', 'ລາຍລະອຽດ', 'ຜູ້ຂໍ', 'ອາສາສະໝັກ', 'ຕົ້ນທາງ', 'ປາຍທາງ', 'ວັນທີ', 'ເວລາ', 'ສ້າງເມື່ອ', 'ສຳເລັດເມື່ອ'];
      rows = (await db.all('Requests')).map((r) => [r.ID, r.Status, r.HelpMode || 'Offline', r.Topic, r.Details, r.RequesterName, r.VolunteerName, r.OriginName, r.DestName, r.Date, r.Time, r.CreatedAt, r.CompletedAt]);
    }
    await audit('ດາວໂຫຼດຂໍ້ມູນ', what === 'members' ? 'ສະມາຊິກ' : 'ຄຳຂໍ');
    return '\ufeff' + [head, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n');
  }
  const allRequests = async () => requests.present((await db.all('Requests')).sort((a, b) => b.ID - a.ID));
  const closeReport = async (id, b) => { const r = await reports.close(id, b); await audit('ປິດລາຍງານບັນຫາ', r.Topic, r.Reason); };
  async function decideCertificate(id, b) { const name = await ctx.impact.decide(id, b); await audit({ Issued: 'ອອກໃບຢັ້ງຢືນ', Rejected: 'ບໍ່ອອກໃບຢັ້ງຢືນ', Revoked: 'ຍົກເລີກໃບຢັ້ງຢືນ' }[b.status], name, b.note || ''); }
  async function setHours(id, b) { const s = await ctx.impact.setHours(id, b); await audit('ແກ້ຊົ່ວໂມງອາສາ', 'ລາຍການ ' + s.ID, s.Hours + ' ຊົ່ວໂມງ'); }
  async function moderate(id, b) { const n = await ctx.notices.moderate(id, b); await audit(b?.hidden ? 'ເຊື່ອງປະກາດ' : 'ສະແດງປະກາດ', n.Title, b?.note || ''); }
  async function removeNotice(id) { const n = await ctx.notices.adminRemove(id); await audit('ລຶບປະກາດ', n.Title); }
  const reportMessages = async (id) => { const out = await reports.messages(id); await audit('ເບິ່ງຂໍ້ຄວາມໃນລາຍງານ', 'ລາຍງານ ' + id); return out; };
  async function restoreMember(id, memberId) { const r = await backup.restoreMember(id, memberId); await audit('ກູ້ຄືນສະມາຊິກ', r.name); return r; }
  async function restoreContent(id) { const r = await backup.restoreContent(id); await audit('ກູ້ຄືນເນື້ອຫາ', r.restored + ' ລາຍການ'); return r; }
  async function downloadBackup(id) { const r = await backup.download(id); await audit('ດາວໂຫຼດຂໍ້ມູນສຳຮອງ', r.at); return r; }
  return { login, authenticate, alert, alerts, device, closeReport, decideCertificate, setHours, moderate, removeNotice, reportMessages, restoreMember, restoreContent, downloadBackup, audit, auditLog, overview, members, editMember, resetPassword, document, verify, removeMember, exportCsv, allRequests };
}
