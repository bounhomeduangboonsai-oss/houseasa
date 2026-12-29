import crypto from 'node:crypto';
import { AsyncLocalStorage } from 'node:async_hooks';
import { CODES, provinceName } from '../../public/js/regions.js';
import { bad, conflict, forbidden, unauthorized, notFound, tooMany } from '../lib/errors.js';
import { hashPassword, safeEqual, verifyPassword } from '../lib/security.js';
import { modesOf, orgOf } from './users.js';
import { same, text, oneOf, imageUrl, parseList } from '../lib/util.js';

const TTL = 8 * 3600000, PAGE = 50;
/** ສິ່ງທີ່ຜູ້ດູແລແຂວງເຮັດໄດ້. ນອກຈາກນີ້ແມ່ນຂອງຜູ້ດູແລໃຫຍ່ເທົ່ານັ້ນ */
const STAFF_CAN = [/^GET \/(me|alerts|overview|members|requests|reports|notices|certificates|monthly)$/, /^POST \/push(\/remove|\/state)?$/, /^POST \/me\/password$/, /^PATCH \/members\/\d+$/, /^POST \/members\/\d+\/(password|verify)$/, /^GET \/members\/\d+\/document$/, /^POST \/requests\/\d+\/cancel$/, /^GET \/reports\/\d+\/messages(\/\d+\/voice)?$/, /^POST \/reports\/\d+\/close$/, /^PATCH \/notices\/\d+$/, /^POST \/certificates\/\d+$/, /^PATCH \/service\/\d+$/];

export function createAdmin(ctx) {
  const { db, cfg, tokens, limiter, now, users, requests, content, events, files, push, background, backup, reports } = ctx;
  const print = () => tokens.fingerprint('admin|' + cfg.adminUser + '|' + (cfg.adminPassword || cfg.adminPassHash));

  const als = new AsyncLocalStorage(), actor = () => als.getStore() || { root: true, name: cfg.adminUser, province: '' };
  const staffPrint = (s) => tokens.fingerprint('staff|' + s.ID + '|' + s.Password), myPrint = () => actor().print || print();
  const scope = () => actor().province;                            // '' = ທົ່ວປະເທດ
  async function login(b, ip) {
    const k = 'admin:' + ip;
    if (limiter.count(k) >= 6 || limiter.count('admin') >= 60) throw tooMany('ໃສ່ລະຫັດຜິດຫຼາຍເທື່ອເກີນໄປ ກະລຸນາລໍຖ້າ 15 ນາທີ');
    const pass = String(b?.password ?? '').trim().slice(0, 200);
    let okPass = false;
    if (cfg.adminPassword) okPass = safeEqual(pass, cfg.adminPassword.trim());
    else okPass = (await verifyPassword(pass, cfg.adminPassHash, cfg.legacyPepper)).ok && cfg.adminPassHash.includes('$');
    const name = String(b?.username ?? '').trim(), isRoot = safeEqual(name, cfg.adminUser);
    if (!isRoot) {
      const s = (await db.all('Staff')).find((x) => String(x.Username).toLowerCase() === name.toLowerCase());
      if (s && s.Status === 'Active' && (await verifyPassword(pass, s.Password)).ok) {
        limiter.reset(k); await db.update('Staff', s.ID, { LastLogin: now() });
        await als.run({ name: s.Name, province: s.Province }, () => audit('ເຂົ້າສູ່ລະບົບ', ''));
        return { token: tokens.issue({ t: 's', id: s.ID, fp: staffPrint(s), exp: Date.now() + TTL }) };
      }
    }
    if (!(isRoot && okPass)) {
      limiter.hit(k, 900000); limiter.hit('admin', 900000);
      throw bad('ຊື່ຜູ້ໃຊ້ ຫຼື ລະຫັດຜ່ານ ບໍ່ຖືກຕ້ອງ', 'bad_login');
    }
    limiter.reset(k);
    await audit('ເຂົ້າສູ່ລະບົບ', '');
    return { token: tokens.issue({ t: 'a', fp: print(), exp: Date.now() + TTL }) };
  }
  async function authenticate(token) {
    const p = tokens.read(token), no = () => unauthorized('ກະລຸນາເຂົ້າສູ່ລະບົບຜູ້ດູແລໃໝ່');
    if (p?.t === 'a' && p.fp === print()) return { root: true, name: cfg.adminUser, province: '' };
    const s = p?.t === 's' && await db.find('Staff', p.id);
    if (!s || s.Status !== 'Active' || p.fp !== staffPrint(s)) throw no();
    return { id: s.ID, name: s.Name, province: s.Province, print: staffPrint(s) };
  }
  const run = (who, fn) => als.run(who, fn);
  /** ຜູ້ດູແລແຂວງ: ກວດທັງຊະນິດຄຳສັ່ງ ແລະ ແຂວງຂອງລາຍການນັ້ນ */
  async function authorize(who, method, path) {
    if (who.root) return;
    if (!STAFF_CAN.some((r) => r.test(`${method} ${path}`))) throw forbidden('ສະເພາະຜູ້ດູແລໃຫຍ່ເທົ່ານັ້ນ');
    const [, what, id] = /^\/([a-z]+)\/(\d+)/.exec(path) || []; if (!id) return;
    const user = async (x) => (await db.find('Users', x))?.Province, at = {
      members: () => user(id), requests: async () => (await db.find('Requests', id))?.Province, reports: async () => { const r = await db.find('Reports', id); return r && reports.provinceOf(r); },
      notices: async () => user((await db.find('Notices', id))?.OrgID ?? 0), certificates: async () => user((await db.find('Certificates', id))?.UserID ?? 0), service: async () => user((await db.find('Service', id))?.VolunteerID || 0)
    }[what];
    if (!at || (await at()) !== who.province) throw forbidden('ລາຍການນີ້ບໍ່ຢູ່ໃນແຂວງຂອງທ່ານ');
  }
  const mineOnly = (rows, get = (x) => x.province) => (scope() ? rows.filter((x) => get(x) === scope()) : rows);
  const me = () => { const a = actor(); return { root: !!a.root, name: a.name, province: a.province }; };
  const page = (rows, n) => { const pages = Math.max(1, Math.ceil(rows.length / PAGE)), p = Math.min(pages, Math.max(1, Number(n) || 1)); return { total: rows.length, page: p, pages, rows: rows.slice((p - 1) * PAGE, p * PAGE) }; };

  // ---------- ບັນຊີຜູ້ດູແລແຂວງ ----------
  const newPass = () => { const abc = 'abcdefghjkmnpqrstuvwxyz23456789'; return Array.from({ length: 10 }, () => abc[crypto.randomInt(abc.length)]).join(''); };
  const staffList = async () => (await db.all('Staff')).sort((a, b) => a.ID - b.ID).map((s) => ({ id: s.ID, username: s.Username, name: s.Name, phone: s.Phone, province: s.Province, active: s.Status === 'Active', lastLogin: s.LastLogin }));
  async function addStaff(b) {
    const username = text(b?.username, 'ຊື່ຜູ້ໃຊ້', { min: 3, max: 40 }), pass = newPass(); if (/\s/.test(username)) throw bad('ຊື່ຜູ້ໃຊ້ຕ້ອງບໍ່ມີຍະຫວ່າງ');
    if (username.toLowerCase() === cfg.adminUser.toLowerCase()) throw conflict('ຊື່ຜູ້ໃຊ້ນີ້ຖືກໃຊ້ແລ້ວ');
    const s = await db.insert('Staff', { Username: username, Password: await hashPassword(pass), Name: text(b?.name, 'ຊື່ ແລະ ນາມສະກຸນ', { max: 100 }), Phone: text(b?.phone ?? '', 'ເບີໂທ', { min: 0, max: 30 }), Province: oneOf(b?.province, CODES, 'ແຂວງ'), Status: 'Active', CreatedAt: now(), LastLogin: '' }, { check: (rows) => { if (rows.some((x) => String(x.Username).toLowerCase() === username.toLowerCase())) throw conflict('ຊື່ຜູ້ໃຊ້ນີ້ຖືກໃຊ້ແລ້ວ'); } });
    await audit('ເພີ່ມຜູ້ດູແລແຂວງ', s.Name, provinceName(s.Province)); return { username, password: pass };
  }
  async function editStaff(id, b) {
    const old = await db.find('Staff', id); if (!old) throw notFound(); const patch = {}; let pass;
    if (b?.active !== undefined) patch.Status = b.active ? 'Active' : 'Suspended';
    if (b?.province !== undefined) patch.Province = oneOf(b.province, CODES, 'ແຂວງ');
    if (b?.resetPassword) { pass = newPass(); patch.Password = await hashPassword(pass); }
    await db.update('Staff', id, patch); await audit(pass ? 'ຕັ້ງລະຫັດຜູ້ດູແລແຂວງໃໝ່' : patch.Status === 'Suspended' ? 'ລະງັບຜູ້ດູແລແຂວງ' : 'ແກ້ໄຂຜູ້ດູແລແຂວງ', old.Name); return pass ? { username: old.Username, password: pass } : null;
  }
  async function removeStaff(id) { const s = await db.find('Staff', id); if (!s) throw notFound(); await db.remove('Staff', id); await audit('ລຶບຜູ້ດູແລແຂວງ', s.Name); }
  async function myPassword(b) {
    const s = await db.find('Staff', actor().id || 0); if (!s) throw forbidden('ລະຫັດຜູ້ດູແລໃຫຍ່ ປ່ຽນໃນ Render ເທົ່ານັ້ນ');
    if (!(await verifyPassword(String(b?.current ?? '').trim(), s.Password)).ok) throw bad('ລະຫັດຜ່ານປັດຈຸບັນບໍ່ຖືກຕ້ອງ');
    const next = String(b?.next ?? '').trim(); if (next.length < 8 || next.length > 200) throw bad('ລະຫັດຜ່ານຕ້ອງມີຢ່າງໜ້ອຍ 8 ຕົວອັກສອນ');
    const u = await db.update('Staff', s.ID, { Password: await hashPassword(next) }); return { token: tokens.issue({ t: 's', id: u.ID, fp: staffPrint(u), exp: Date.now() + TTL }) };
  }

  const audit = (action, target, detail = '') => db.insert('AuditLog', { At: now(), Action: action, Target: String(target), Detail: String(detail).slice(0, 300), Actor: actor().root ? '' : `${actor().name} (${provinceName(actor().province)})` });
  const auditLog = async () => (await db.all('AuditLog')).sort((a, b) => b.ID - a.ID).slice(0, 100).map((a) => ({ id: a.ID, at: a.At, action: a.Action, target: a.Target, detail: a.Detail, actor: a.Actor || 'ຜູ້ດູແລໃຫຍ່' }));

  /** ແຈ້ງຜູ້ດູແລໃຫຍ່ ແລະ ຜູ້ດູແລຂອງແຂວງນັ້ນ */
  const alert = ({ province, ...msg }) => background((async () => {
    const m = { type: 'admin', ...msg }; await push.toAdmin(m, print());
    if (province) for (const s of await db.all('Staff')) if (s.Province === province && s.Status === 'Active') await push.toAdmin(m, staffPrint(s));
  })());
  const device = { add: (b) => push.addAdmin(b, myPrint()), remove: (b) => push.removeAdmin(b), state: async (b) => ({ on: await push.hasAdmin(b, myPrint()) }) };
  async function alerts() {
    return { documents: mineOnly(await db.all('Users'), (u) => u.Province).filter((u) => u.DocStatus === 'Pending' && u.Status !== 'Deleted').length, reports: mineOnly((await reports.list()).filter((r) => r.open)).length, certificates: mineOnly((await ctx.impact.list()).filter((c) => c.status === 'Pending')).length };
  }
  async function overview() {
    const rq = mineOnly(await db.all('Requests'), (r) => r.Province), n = (s) => rq.filter((r) => r.Status === s).length;
    const us = mineOnly(await db.all('Users'), (u) => u.Province), here = new Set(us.map((u) => String(u.ID))), ratings = (await db.all('Ratings')).filter((r) => !scope() || here.has(String(r.RateeID)));
    return {
      province: scope(), members: await users.stats(scope()), requests: { pending: n('Pending'), accepted: n('Accepted'), completed: n('Completed'), cancelled: n('Cancelled') },
      rating: { count: ratings.length, average: ratings.length ? Math.round(ratings.reduce((s, r) => s + Number(r.Stars), 0) / ratings.length * 10) / 10 : 0 },
      waiting: await requests.present(rq.filter((r) => r.Status === 'Pending').sort((a, b) => String(a.CreatedAt).localeCompare(String(b.CreatedAt))).slice(0, 5)),
      documentsWaiting: us.filter((u) => u.DocStatus === 'Pending' && u.Status !== 'Deleted').length,
      system: scope() ? null : {
        noProvince: us.filter((u) => u.Status !== 'Deleted' && !u.Province).length, database: cfg.demo ? 'ໂໝດຕົວຢ່າງ (ຂໍ້ມູນຫາຍເມື່ອປິດ)' : ctx.databaseName, androidPush: !!cfg.serviceAccount,
        devices: us.reduce((s, u) => s + parseList(u.FcmTokens).length + parseList(u.WebPush).length, 0), online: events.count(),
        driveFiles: (await content.driveLinks()).length, retentionDays: cfg.retentionDays, lastBackup: await backup.last()
      }
    };
  }
  async function memberRows(list) {
    const rate = await users.ratingMap();
    return list.map((u) => ({
      id: u.ID, username: u.Username, fullName: u.FullName, age: u.Age, gender: u.Gender, phone: String(u.Phone ?? ''), whatsapp: String(u.WhatsApp ?? ''), province: u.Province || '', district: u.District || '',
      userType: u.UserType, status: u.Status === 'Suspended' ? 'Suspended' : 'Active', photoUrl: imageUrl(u.PhotoURL), createdAt: u.CreatedAt,
      org: orgOf(u), helpModes: modesOf(u), documentType: u.DocType || '', documentStatus: u.DocStatus || '', hasDocument: !!u.DocID, documentCount: u.DocID ? String(u.DocID).split(',').length : 0,
      rating: rate(u), helped: Number(u.HelpedCount) || 0, received: Number(u.ReceivedHelpCount) || 0
    }));
  }
  const inProvince = (want, p) => !want || (want === 'none' ? !p : p === want);
  const everyone = async () => mineOnly(await db.all('Users'), (u) => u.Province).filter((u) => u.Status !== 'Deleted').sort((a, b) => b.ID - a.ID);
  async function members(f = {}) {
    const q = String(f.q || '').trim().toLowerCase(), t = String(f.type || '');
    const p = page((await everyone()).filter((u) => (!t || (t === 'Suspended' ? u.Status === t : t === 'Pending' ? u.DocStatus === t : u.UserType === t)) && inProvince(f.province, u.Province) && (!q || [u.FullName, u.Username, u.Phone, u.OrgName, u.District].some((x) => String(x ?? '').toLowerCase().includes(q)))), f.page);
    return { ...p, rows: await memberRows(p.rows) };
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
    const pass = newPass();
    await db.update('Users', id, { Password: await hashPassword(pass) });
    limiter.reset('login:' + String(u.Username).toLowerCase());
    events.kick(id);
    await audit('ຕັ້ງລະຫັດຜ່ານໃໝ່', u.FullName);
    return { password: pass };
  }
  async function document(id, n = 0) {
    const u = await member(id), f = await files.readDocument(u.DocID, n);
    if (!f) throw notFound('ບໍ່ມີຮູບເອກະສານ ຫຼື ເປີດບໍ່ໄດ້ ໃຫ້ສະມາຊິກສົ່ງໃໝ່');
    if (n === 0) await audit('ເບິ່ງເອກະສານ', u.FullName, u.DocType);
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
      head = ['ID', 'ຊື່ຜູ້ໃຊ້', 'ຊື່ ແລະ ນາມສະກຸນ', 'ອາຍຸ', 'ເພດ', 'ເບີໂທ', 'WhatsApp', 'ແຂວງ', 'ເມືອງ', 'ໃນນາມ', 'ຊື່ອົງກອນ', 'ປະເພດ', 'ຮູບແບບການຊ່ວຍເຫຼືອ', 'ເອກະສານ', 'ຜົນກວດເອກະສານ', 'ສະຖານະ', 'ຄະແນນ', 'ຊ່ວຍສຳເລັດ', 'ໄດ້ຮັບການຊ່ວຍ', 'ວັນທີສະໝັກ'];
      rows = (await memberRows(await everyone())).map((u) => [u.id, u.username, u.fullName, u.age, u.gender, u.phone, u.whatsapp, provinceName(u.province), u.district, u.org ? 'ອົງກອນ (CSO)' : 'ສ່ວນຕົວ', u.org, u.userType, u.helpModes.join(' + '), u.documentType, u.documentStatus, u.status, u.rating.average, u.helped, u.received, u.createdAt]);
    } else {
      head = ['ID', 'ສະຖານະ', 'ຮູບແບບ', 'ແຂວງ', 'ຫົວຂໍ້', 'ລາຍລະອຽດ', 'ຜູ້ຂໍ', 'ອາສາສະໝັກ', 'ຕົ້ນທາງ', 'ປາຍທາງ', 'ວັນທີ', 'ເວລາ', 'ສ້າງເມື່ອ', 'ສຳເລັດເມື່ອ'];
      rows = (await db.all('Requests')).map((r) => [r.ID, r.Status, r.HelpMode || 'Offline', provinceName(r.Province), r.Topic, r.Details, r.RequesterName, r.VolunteerName, r.OriginName, r.DestName, r.Date, r.Time, r.CreatedAt, r.CompletedAt]);
    }
    await audit('ດາວໂຫຼດຂໍ້ມູນ', what === 'members' ? 'ສະມາຊິກ' : 'ຄຳຂໍ');
    return '\ufeff' + [head, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n');
  }
  async function allRequests(f = {}) {
    const p = page(mineOnly(await db.all('Requests'), (r) => r.Province).filter((r) => (!f.status || String(r.Status).toLowerCase() === f.status) && inProvince(f.province, r.Province)).sort((a, b) => b.ID - a.ID), f.page);
    return { ...p, rows: await requests.present(p.rows) };
  }
  const closeReport = async (id, b) => { const r = await reports.close(id, b); await audit('ປິດລາຍງານບັນຫາ', r.Topic, r.Reason); };
  async function decideCertificate(id, b) { const name = await ctx.impact.decide(id, b); await audit({ Issued: 'ອອກໃບຢັ້ງຢືນ', Rejected: 'ບໍ່ອອກໃບຢັ້ງຢືນ', Revoked: 'ຍົກເລີກໃບຢັ້ງຢືນ' }[b.status], name, b.note || ''); }
  async function setHours(id, b) { const s = await ctx.impact.setHours(id, b); await audit('ແກ້ຊົ່ວໂມງອາສາ', 'ລາຍການ ' + s.ID, s.Hours + ' ຊົ່ວໂມງ'); }
  async function moderate(id, b) { const n = await ctx.notices.moderate(id, b); await audit(b?.hidden ? 'ເຊື່ອງປະກາດ' : 'ສະແດງປະກາດ', n.Title, b?.note || ''); }
  async function removeNotice(id) { const n = await ctx.notices.adminRemove(id); await audit('ລຶບປະກາດ', n.Title); }
  const reportMessages = async (id) => { const out = await reports.messages(id); await audit('ເບິ່ງຂໍ້ຄວາມໃນລາຍງານ', 'ລາຍງານ ' + id); return out; };
  async function restoreMember(id, memberId) { const r = await backup.restoreMember(id, memberId); await audit('ກູ້ຄືນສະມາຊິກ', r.name); return r; }
  async function restoreContent(id) { const r = await backup.restoreContent(id); await audit('ກູ້ຄືນເນື້ອຫາ', r.restored + ' ລາຍການ'); return r; }
  async function downloadBackup(id) { const r = await backup.download(id); await audit('ດາວໂຫຼດຂໍ້ມູນສຳຮອງ', r.at); return r; }
  return { login, authenticate, authorize, run, me, mineOnly, scope, staffList, addStaff, editStaff, removeStaff, myPassword, alert, alerts, device, closeReport, decideCertificate, setHours, moderate, removeNotice, reportMessages, restoreMember, restoreContent, downloadBackup, audit, auditLog, overview, members, editMember, resetPassword, document, verify, removeMember, exportCsv, allRequests };
}
