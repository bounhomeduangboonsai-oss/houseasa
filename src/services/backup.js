// ສຳຮອງຂໍ້ມູນທຸກມື້: gzip + AES-256-GCM ເກັບໃນຖານຂໍ້ມູນ. ຮູບ ແລະ ເອກະສານບໍ່ຢູ່ໃນນີ້.
import crypto from 'node:crypto';
import { promisify } from 'node:util';
import zlib from 'node:zlib';
import { bad, conflict, notFound } from '../lib/errors.js';
import { sealer } from '../lib/security.js';
import { same, samePhone, by, parseList } from '../lib/util.js';

const gzip = promisify(zlib.gzip), gunzip = promisify(zlib.gunzip);
const TABLES = ['Users', 'Requests', 'Ratings', 'Settings', 'Posts', 'PostLikes', 'PostShares', 'PostComments', 'AboutTopics', 'ComplaintTopics', 'ComplaintSubTopics', 'Reports', 'Service', 'Certificates', 'Notices', 'Joins', 'Staff', 'Stats', 'AuditLog'];
const CONTENT = ['Posts', 'AboutTopics', 'ComplaintTopics', 'ComplaintSubTopics'];
const CHUNK = 700 * 1024, KEEP_DAYS = 14, KEEP_MIN = 7;

export function createBackup(ctx) {
  const { db, cfg, now, files, users, log } = ctx, be = db.backend;
  const box = sealer(cfg.tokenSecret, 'houseasa-backup-v1');
  const chunkId = (key, i) => `${key}_${i}`;

  /** fresh = ອ່ານຈາກຖານຂໍ້ມູນໃໝ່ (ສຳຮອງປະຈຳມື້); ກ່ອນລຶບໃຊ້ຂໍ້ມູນໃນໜ່ວຍຄວາມຈຳກໍ່ພໍ */
  const create = (kind, note = '', fresh = false) => db.lock('backup', async () => {
    const tables = {};
    for (const t of TABLES) { if (fresh) await db.load(t, true); tables[t] = await db.all(t); }
    const data = box.seal(await gzip(JSON.stringify({ at: now(), tables })));
    const key = crypto.randomBytes(12).toString('hex'), parts = Math.ceil(data.length / CHUNK);
    for (let i = 0; i < parts; i++) await be.create('BackupData', chunkId(key, i), { Data: data.subarray(i * CHUNK, (i + 1) * CHUNK) });
    const row = await db.insert('Backups', { At: now(), Kind: kind, Note: String(note).slice(0, 200), Key: key, Parts: parts, Size: data.length, Members: tables.Users.filter((u) => u.Status !== 'Deleted').length, Requests: tables.Requests.length });
    await prune().catch((e) => log.warn('backup', e.message));
    return row;
  });
  async function prune() {
    const cutoff = now(new Date(Date.now() - KEEP_DAYS * 86400000));
    const old = (await db.all('Backups')).sort((a, b) => b.ID - a.ID).filter((b, i) => i >= KEEP_MIN && String(b.At) < cutoff);
    for (const b of old) { for (let i = 0; i < b.Parts; i++) await be.remove('BackupData', chunkId(b.Key, i)); await db.remove('Backups', b.ID); }
  }
  /** ມື້ລະເທື່ອ: ເອີ້ນຕອນເປີດເຊີບເວີ ແລະ ທຸກຊົ່ວໂມງ ເພາະ hosting ຟຣີອາດຫຼັບໃນຕອນກາງຄືນ */
  async function daily() {
    const today = now().slice(0, 10);
    if ((await db.all('Backups')).some((b) => b.Kind === 'daily' && String(b.At).startsWith(today))) return null;
    const b = await create('daily', '', true);
    log.info('backup', `ສຳຮອງຂໍ້ມູນແລ້ວ: ສະມາຊິກ ${b.Members} ຄົນ, ${Math.ceil(b.Size / 1024)} KB`);
    return b;
  }
  const view = (b) => ({ id: b.ID, at: b.At, kind: b.Kind, note: b.Note, size: b.Size, members: b.Members, requests: b.Requests });
  const list = async () => (await db.all('Backups')).sort((a, b) => b.ID - a.ID).map(view);
  const last = async () => (await list())[0]?.at || '';

  async function open(id) {
    const b = await db.find('Backups', id); if (!b) throw notFound('ບໍ່ພົບຂໍ້ມູນສຳຮອງນີ້');
    const parts = await Promise.all(Array.from({ length: b.Parts }, (_, i) => be.get('BackupData', chunkId(b.Key, i))));
    try { return { row: b, tables: JSON.parse(await gunzip(box.open(Buffer.concat(parts.map((p) => p.rec.Data))))).tables }; }
    catch { throw bad('ເປີດຂໍ້ມູນສຳຮອງນີ້ບໍ່ໄດ້ (ກຸນແຈເຊີບເວີອາດຖືກປ່ຽນ)'); }
  }
  /** ຄົນທີ່ລຶບບັນຊີດ້ວຍຕົນເອງ ບໍ່ໃຫ້ກູ້ຄືນ: ເປັນສິດຂອງເຈົ້າຂອງຂໍ້ມູນ */
  const gone = (current) => !current || (current.Status === 'Deleted' && current.DeletedBy !== 'self');
  async function preview(id) {
    const { row, tables } = await open(id), live = by(await db.all('Users'), 'ID');
    const missing = async (t) => { const have = by(await db.all(t), 'ID'); return (tables[t] || []).filter((r) => !have.has(String(r.ID))); };
    const content = [];
    for (const t of CONTENT) for (const r of await missing(t)) content.push({ type: t, title: r.Title || r.Text || r.Phone || '' });
    return { ...view(row), members: tables.Users.filter((u) => u.Status !== 'Deleted' && gone(live.get(String(u.ID)))).map((u) => ({ id: u.ID, name: u.OrgName || u.FullName, username: u.Username, userType: u.UserType })), content };
  }
  async function putBack(table, rows) {
    const have = by(await db.all(table), 'ID'); let n = 0;
    for (const r of rows) if (!have.has(String(r.ID))) { await db.insert(table, r, { id: r.ID }); n++; }
    return n;
  }
  const photo = async (url) => { const id = String(url || '').split('/files/')[1]; return !id || await files.read(id) ? url || '' : ''; };

  async function restoreMember(backupId, memberId) {
    const { tables } = await open(backupId), old = tables.Users.find((u) => same(u.ID, memberId) && u.Status !== 'Deleted');
    if (!old) throw notFound('ບໍ່ພົບສະມາຊິກໃນຂໍ້ມູນສຳຮອງນີ້');
    await db.lock('insert:Users-restore', async () => {
      const all = await db.all('Users'), cur = all.find((u) => same(u.ID, memberId));
      if (!gone(cur)) throw conflict(cur.DeletedBy === 'self' ? 'ສະມາຊິກລຶບບັນຊີດ້ວຍຕົນເອງ ຈຶ່ງກູ້ຄືນບໍ່ໄດ້' : 'ສະມາຊິກຄົນນີ້ຍັງຢູ່');
      const others = all.filter((u) => u.Status !== 'Deleted' && !same(u.ID, memberId));
      if (others.some((u) => String(u.Username).toLowerCase() === String(old.Username).toLowerCase())) throw conflict('ມີຄົນອື່ນໃຊ້ຊື່ຜູ້ໃຊ້ນີ້ແລ້ວ');
      if (others.some((u) => (u.UserType === 'Org') === (old.UserType === 'Org') && samePhone(u.Phone, old.Phone))) throw conflict('ເບີໂທນີ້ມີບັນຊີໃໝ່ແລ້ວ');
      let hasDoc = !!old.DocID; for (let i = 0; hasDoc && i < old.DocID.split(',').length; i++) hasDoc = !!(await files.readDocument(old.DocID, i));
      const rec = { ...old, FcmTokens: '[]', WebPush: '[]', DeletedBy: '', PhotoURL: await photo(old.PhotoURL), DocID: hasDoc ? old.DocID : '',
        ...(!hasDoc && old.DocStatus === 'Pending' && { DocStatus: '', DocType: '' }) };
      if (cur) await db.update('Users', memberId, rec); else await db.insert('Users', rec, { id: old.ID });
    });
    const rq = [];
    for (const r of tables.Requests) if (same(r.RequesterID, memberId)) rq.push({ ...r, VoiceID: r.VoiceID && await files.readDocument(r.VoiceID) ? r.VoiceID : '' });   // ສຽງບໍ່ຢູ່ໃນຂໍ້ມູນສຳຮອງ
    await putBack('Requests', rq);
    for (const r of await db.all('Requests')) if (same(r.VolunteerID, memberId)) await db.update('Requests', r.ID, { VolunteerName: old.FullName });
    for (const s of tables.Service || []) if (same(s.VolunteerID, memberId)) await db.update('Service', s.ID, { VolunteerID: old.ID });
    await putBack('Certificates', (tables.Certificates || []).filter((c) => same(c.UserID, memberId)));
    const alive = async (list, url) => { const out = []; for (const x of parseList(list)) if (await photo(url(x))) out.push(x); return JSON.stringify(out); }, nt = [];
    for (const n of tables.Notices || []) if (same(n.OrgID, memberId)) nt.push({ ...n, Images: await alive(n.Images, (x) => x), Files: await alive(n.Files, (x) => x.url) });
    await putBack('Notices', nt);
    const there = by(await db.all('Notices'), 'ID'), people = by(await db.all('Users'), 'ID');
    await putBack('Joins', (tables.Joins || []).filter((j) => there.has(String(j.NoticeID)) && (same(j.UserID, memberId) || nt.some((n) => same(n.ID, j.NoticeID))) && !['Deleted', undefined].includes(people.get(String(j.UserID))?.Status)));
    const posts = by(await db.all('Posts'), 'ID'); posts.set('0', {});                 // 0 = ຕົວແອັບເອງ
    for (const t of ['PostLikes', 'PostShares', 'PostComments']) await putBack(t, tables[t].filter((x) => same(x.UserID, memberId) && posts.has(String(x.PostID))));
    ctx.events.toAll({ type: 'requests' });
    return { name: old.FullName };
  }
  async function restoreContent(backupId) {
    const { tables } = await open(backupId); let n = 0;
    const live = by(await db.all('Users'), 'ID'), active = (r) => { const u = live.get(String(r.UserID)); return u && u.Status !== 'Deleted'; };
    for (const t of CONTENT) {
      const rows = []; for (const r of tables[t]) rows.push(t === 'Posts' ? { ...r, ImageURL: await photo(r.ImageURL) } : r);
      n += await putBack(t, rows);
    }
    const posts = by(await db.all('Posts'), 'ID'); posts.set('0', {});                 // 0 = ຕົວແອັບເອງ
    for (const t of ['PostLikes', 'PostShares', 'PostComments']) await putBack(t, tables[t].filter((x) => posts.has(String(x.PostID)) && active(x)));
    ctx.events.toAll({ type: 'posts' });
    return { restored: n };
  }
  /** ໄຟລ໌ໃຫ້ຜູ້ດູແລເກັບໄວ້ນອກຖານຂໍ້ມູນ: ບໍ່ມີລະຫັດຜ່ານ ຫຼື ກຸນແຈອຸປະກອນ */
  async function download(id) {
    const { row, tables } = await open(id);
    return { app: 'houseasa', at: row.At, tables: { ...tables, Staff: undefined, Users: tables.Users.map(({ Password, FcmTokens, WebPush, DocID, ...u }) => u) } };
  }
  return { create, daily, list, last, preview, restoreMember, restoreContent, download };
}
