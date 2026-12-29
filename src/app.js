import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import helmet from 'helmet';
import compression from 'compression';
import { AppError, bad, notFound, tooMany } from './lib/errors.js';
import { CODES } from '../public/js/regions.js';
import { HOSTS } from '../public/js/nettest.js';
import { MAX_DOC } from './lib/files.js';

const PUBLIC = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');

// ທາງໄປຫາເຊີບເວີ (public/js/route.js) ແລະ ເວັບອື່ນທີ່ໃຊ້ເຊີບເວີນີ້ໄດ້
const ROUTES = ['https://bdoednaisgwysmkzxpvi.supabase.co', 'https://houseasa.onrender.com'];
const SITES = new Set(['https://house-asa.web.app', 'https://house-asa.firebaseapp.com']);

export function createApp(ctx) {
  const { cfg, db, users, requests, content, admin, files, push, events, limiter, log, backup, reports, chat, impact, notices } = ctx;
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', cfg.trustProxy);
  app.use(helmet({
    contentSecurityPolicy: { useDefaults: false, directives: {
      defaultSrc: ["'self'"], scriptSrc: ["'self'"], styleSrc: ["'self'"], fontSrc: ["'self'"], connectSrc: ["'self'", ...ROUTES, ...SITES, ...Object.values(HOSTS).map(([, h]) => 'https://' + h)],
      imgSrc: ["'self'", 'data:', 'blob:', ...ROUTES, 'https://drive.google.com', 'https://*.googleusercontent.com'], mediaSrc: ["'self'", 'blob:', ...ROUTES],
      workerSrc: ["'self'"], manifestSrc: ["'self'"], objectSrc: ["'none'"], baseUri: ["'none'"], formAction: ["'self'"], frameAncestors: ["'none'"]
    } },
    crossOriginEmbedderPolicy: false, referrerPolicy: { policy: 'strict-origin-when-cross-origin' }
  }));
  app.use((req, res, next) => { res.setHeader('X-App', 'houseasa'); res.setHeader('Permissions-Policy', 'geolocation=(self), camera=(), microphone=(self), payment=()'); next(); });
  app.use(compression({ filter: (req, res) => !/event-stream/.test(String(res.getHeader('content-type'))) && compression.filter(req, res) }));

  // ຜູ້ໃຊ້ທີ່ມາທາງ Supabase: ເຊື່ອ IP ທີ່ສົ່ງມາ ສະເພາະເມື່ອມີກຸນແຈຂອງທາງນັ້ນ
  const gateway = (req) => { const k = ctx.gatewayKey || '', g = req.get('x-houseasa-gateway') || ''; return k.length > 30 && g.length === k.length && crypto.timingSafeEqual(Buffer.from(g), Buffer.from(k)); };
  const ip = (req) => (gateway(req) && req.get('x-houseasa-ip')) || (cfg.onRender && req.get('cf-connecting-ip')) || req.ip || '';
  const bearer = (req) => (/^Bearer (.+)$/.exec(req.get('authorization') || '') || [])[1];
  const h = (fn) => async (req, res) => { const out = await fn(req, res); if (!res.headersSent) res.json(out ?? { ok: true }); };

  app.use(['/api', '/files', '/healthz'], (req, res, next) => {
    const o = req.get('origin');
    if (!SITES.has(o)) return next();
    res.set({ 'Access-Control-Allow-Origin': o, Vary: 'Origin', 'Access-Control-Expose-Headers': 'Content-Disposition, Content-Range, Accept-Ranges' });
    if (req.method !== 'OPTIONS') return next();
    res.set({ 'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE', 'Access-Control-Allow-Headers': 'authorization, content-type, range', 'Access-Control-Max-Age': '7200' }).status(204).end();
  });
  app.get('/healthz', (req, res) => res.json({ ok: true }));
  app.get('/files/:id', async (req, res) => {
    const f = /^[a-f0-9]{24}$/.test(req.params.id) ? await files.read(req.params.id) : null;
    if (!f) throw notFound('ບໍ່ພົບໄຟລ໌');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.type(f.mime);
    if (!/^(image|audio)\//.test(f.mime)) res.setHeader('Content-Disposition', `attachment; filename="document"; filename*=UTF-8''${encodeURIComponent(f.name || 'document').replace(/['()*]/g, (c) => '%' + c.charCodeAt(0).toString(16))}`);
    const m = /^bytes=(\d+)-(\d*)$/.exec(req.get('range') || '');      // ເຄື່ອງຫຼິ້ນສຽງໃນ iPhone ຕ້ອງການ Range
    if (m && Number(m[1]) < f.data.length) {
      const a = Number(m[1]), b = Math.min(m[2] ? Number(m[2]) : Infinity, f.data.length - 1);
      if (b >= a) return res.status(206).set({ 'Accept-Ranges': 'bytes', 'Content-Range': `bytes ${a}-${b}/${f.data.length}` }).send(f.data.subarray(a, b + 1));
    }
    res.set('Accept-Ranges', 'bytes').send(f.data);
  });

  const api = express.Router();
  api.use((req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    // ໂທລະສັບຫຼາຍຄົນໃຊ້ IP ດຽວກັນ (CGNAT): ຈຳກັດຕາມບັນຊີເປັນຫຼັກ, ຕາມ IP ໄວ້ສູງ
    const tok = bearer(req);
    if (limiter.hit('ip:' + ip(req), 60000) > 20000 || (tok ? limiter.hit('tok:' + tok.slice(-24), 60000) > 600 : limiter.hit('anon:' + ip(req), 60000) > 3000)) throw tooMany();
    next();
  });
  const upload = express.raw({ type: () => true, limit: MAX_DOC + 1024 });
  const json = express.json({ limit: '64kb' });
  const voiceJson = express.json({ limit: '3mb' });                 // ສຽງສູງສຸດ 2 ນາທີ
  api.use((req, res, next) => (/\/(uploads|documents?|register|files)$/.test(req.path) ? next() : (req.method === 'POST' && req.get('authorization') && /^\/requests(\/\d+\/messages)?$/.test(req.path) ? voiceJson : json)(req, res, next)));
  const media = (fn) => async (req, res) => { const f = await fn(req); res.type(f.mime).send(f.data); };

  // ---------- ບໍ່ຕ້ອງເຂົ້າສູ່ລະບົບ ----------
  api.get('/config', h(async () => ({ settings: await content.settings(), vapidKey: push.vapidPublicKey, demo: cfg.demo, stats: await users.stats(), social: await content.social() })));
  api.get('/about', h(async () => ({ topics: await content.about(), contacts: await content.contacts() })));
  const big = express.json({ limit: '9mb' });                       // ມີຮູບ ແລະ ເອກະສານນຳ
  api.post('/auth/register', (req, res, next) => { if (limiter.hit('regtry:' + ip(req), 3600000) > 600) throw tooMany(); next(); }, big, h((req) => users.register(req.body, ip(req))));
  api.post('/auth/login', h((req) => users.login(req.body, ip(req))));

  api.get('/certificates/:code', h((req) => { if (limiter.hit('cert:' + ip(req), 3600000) > 100) throw tooMany(); return impact.verify(req.params.code); }));

  // ຜົນກວດເຄືອຂ່າຍ (#/nettest): ບັນທຶກສະເພາະເຄືອຂ່າຍ /24 ແລະ ທີ່ຢູ່ທີ່ເປີດໄດ້
  api.post('/nettest', h((req) => {
    if (limiter.hit('net:' + ip(req), 3600000) > 60) throw tooMany();
    const r = req.body?.r; if (!r || typeof r !== 'object') throw bad('ຂໍ້ມູນບໍ່ຖືກຕ້ອງ');
    const ok = Object.keys(HOSTS).filter((k) => Number(r[k]) > 0), no = Object.keys(HOSTS).filter((k) => !(Number(r[k]) > 0));
    log.info('nettest', `${String(ip(req)).split('.').slice(0, 3).join('.')} ${req.body.app === true ? 'app' : 'web'} ໄດ້: ${ok.join(' ') || '-'} | ບໍ່ໄດ້: ${no.join(' ') || '-'}`);
  }));

  // ປະກາດຂອງອົງກອນ: ເບິ່ງໄດ້ໂດຍບໍ່ຕ້ອງເຂົ້າລະບົບ ເພື່ອແຊໃຫ້ຄົນນອກໄດ້
  const guest = async (req) => (bearer(req) ? users.authenticate(bearer(req)) : null);
  api.get('/notices', h(async (req) => notices.list(await guest(req))));
  api.get('/notices/:id', h(async (req) => notices.get(await guest(req), id(req))));

  // ---------- ຜູ້ດູແລ ----------
  api.post('/admin/login', h((req) => admin.login(req.body, ip(req))));
  const adm = express.Router();
  adm.use(async (req, res, next) => { const who = await admin.authenticate(bearer(req)); await admin.authorize(who, req.method, req.path.replace(/\/+$/, '')); admin.run(who, next); });
  adm.get('/me', h(() => admin.me()));
  adm.post('/me/password', h((req) => admin.myPassword(req.body)));
  adm.get('/staff', h(() => admin.staffList()));
  adm.post('/staff', h((req) => admin.addStaff(req.body)));
  adm.patch('/staff/:id', h((req) => admin.editStaff(id(req), req.body)));
  adm.delete('/staff/:id', h((req) => admin.removeStaff(id(req))));
  const id = (req) => { const n = Number(req.params.id); if (!Number.isInteger(n) || n < 1) throw notFound(); return n; };
  const postId = (req) => (req.params.id === '0' ? 0 : id(req));      // 0 = ຕົວແອັບເອງ
  const act = (action, fn, target = (req) => req.body?.title || req.params.id || '') => h(async (req) => { const out = await fn(req); await admin.audit(action, target(req)); return out; });
  // ສຳຮອງກ່ອນລຶບສິ່ງສຳຄັນທຸກເທື່ອ: ຖ້າສຳຮອງບໍ່ໄດ້ ຈະບໍ່ລຶບ
  adm.delete(/^\/(members|posts|notices|about|contacts|contact-items)\/\d+$/, async (req, res, next) => { await backup.create('delete', req.path.slice(1)); next(); });
  adm.get('/alerts', h(() => admin.alerts()));
  adm.post('/push', h((req) => admin.device.add(req.body)));
  adm.post('/push/remove', h((req) => admin.device.remove(req.body).then(() => null)));
  adm.post('/push/state', h((req) => admin.device.state(req.body)));
  adm.get('/reports', h(async () => admin.mineOnly(await reports.list())));
  adm.post('/reports/:id/close', h((req) => admin.closeReport(id(req), req.body)));
  adm.get('/reports/:id/messages', h((req) => admin.reportMessages(id(req))));
  adm.get('/reports/:id/messages/:message/voice', media((req) => reports.voice(id(req), req.params.message)));
  adm.get('/notices', h(async () => admin.mineOnly(await notices.all(), (n) => n.orgProvince)));
  adm.patch('/notices/:id', h((req) => admin.moderate(id(req), req.body)));
  adm.delete('/notices/:id', h((req) => admin.removeNotice(id(req))));
  adm.get('/certificates', h(async () => admin.mineOnly(await impact.list())));
  adm.post('/certificates/:id', h((req) => admin.decideCertificate(id(req), req.body)));
  adm.patch('/service/:id', h((req) => admin.setHours(id(req), req.body)));
  adm.get('/monthly', h((req) => impact.reports(req.query.month, admin.scope() || (CODES.includes(req.query.province) ? req.query.province : ''))));
  adm.get('/backups', h(() => backup.list()));
  adm.post('/backups', act('ສຳຮອງຂໍ້ມູນ', () => backup.create('manual', '', true).then(() => null), () => ''));
  adm.get('/backups/:id', h((req) => backup.preview(id(req))));
  adm.get('/backups/:id/download', h((req) => admin.downloadBackup(id(req))));
  adm.post('/backups/:id/members/:member', h((req) => admin.restoreMember(id(req), Number(req.params.member))));
  adm.post('/backups/:id/content', h((req) => admin.restoreContent(id(req))));
  adm.get('/overview', h(() => admin.overview()));
  adm.get('/members', h((req) => admin.members(req.query)));
  adm.patch('/members/:id', h((req) => admin.editMember(id(req), req.body)));
  adm.post('/members/:id/password', h((req) => admin.resetPassword(id(req))));
  adm.get('/members/:id/document', async (req, res) => { const f = await admin.document(id(req), Math.min(9, Math.max(0, Math.trunc(Number(req.query.n)) || 0))); res.type(f.mime).send(f.data); });
  adm.post('/members/:id/verify', h((req) => admin.verify(id(req), req.body)));
  adm.delete('/members/:id', h((req) => admin.removeMember(id(req))));
  adm.get('/requests', h((req) => admin.allRequests(req.query)));
  adm.post('/requests/:id/cancel', h(async (req) => { const r = await requests.cancel(id(req), null); await admin.audit('ຍົກເລີກຄຳຂໍ', r.Topic); }));
  adm.get('/posts', h(() => content.posts(null)));
  adm.post('/posts', act('ເພີ່ມໂພສ', (req) => content.addPost(req.body)));
  adm.put('/posts/:id', act('ແກ້ໄຂໂພສ', (req) => content.editPost(id(req), req.body)));
  adm.delete('/posts/:id', act('ລຶບໂພສ', (req) => content.removePost(id(req))));
  adm.get('/posts/:id/comments', h((req) => content.comments(postId(req), null)));
  adm.delete('/comments/:id', act('ລຶບຄຳຄິດເຫັນ', (req) => content.removeComment(id(req), null)));
  adm.put('/settings', act('ແກ້ໄຂການຕັ້ງຄ່າ', (req) => content.saveSettings(req.body), (req) => Object.keys(req.body || {}).join(', ')));
  adm.post('/about', act('ເພີ່ມຫົວຂໍ້ກ່ຽວກັບໂຄງການ', (req) => content.addAbout(req.body)));
  adm.put('/about/:id', act('ແກ້ໄຂຫົວຂໍ້ກ່ຽວກັບໂຄງການ', (req) => content.editAbout(id(req), req.body)));
  adm.delete('/about/:id', act('ລຶບຫົວຂໍ້ກ່ຽວກັບໂຄງການ', (req) => content.removeAbout(id(req))));
  adm.post('/contacts', act('ເພີ່ມຊ່ອງທາງຕິດຕໍ່', (req) => content.addContact(req.body)));
  adm.put('/contacts/:id', act('ແກ້ໄຂຊ່ອງທາງຕິດຕໍ່', (req) => content.editContact(id(req), req.body)));
  adm.delete('/contacts/:id', act('ລຶບຊ່ອງທາງຕິດຕໍ່', (req) => content.removeContact(id(req))));
  adm.post('/contacts/:id/items', act('ເພີ່ມລາຍການຕິດຕໍ່', (req) => content.addItem(id(req), req.body), (req) => req.body?.text || ''));
  adm.put('/contact-items/:id', act('ແກ້ໄຂລາຍການຕິດຕໍ່', (req) => content.editItem(id(req), req.body), (req) => req.body?.text || ''));
  adm.delete('/contact-items/:id', act('ລຶບລາຍການຕິດຕໍ່', (req) => content.removeItem(id(req))));
  adm.post('/uploads', upload, h(async (req) => ({ url: await files.save(req.body, req.query.kind === 'audio' ? 'audio' : 'image', 'admin') })));
  adm.get('/audit', h(() => admin.auditLog()));
  adm.post('/reload', h(() => { db.clear(); }));
  adm.post('/migrate-drive', act('ຍ້າຍໄຟລ໌ຈາກ Google Drive', () => content.migrateDrive()));
  adm.get('/export/:what', async (req, res) => {
    if (!['members', 'requests'].includes(req.params.what)) throw notFound();
    const csv = await admin.exportCsv(req.params.what);
    res.set({ 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="houseasa-${req.params.what}.csv"` }).send(csv);
  });
  api.use('/admin', adm, () => { throw notFound('ບໍ່ພົບທີ່ຢູ່ນີ້'); });

  // ---------- ສະມາຊິກ ----------
  const u = express.Router();
  u.use(async (req, res, next) => { req.me = await users.authenticate(bearer(req)); next(); });
  u.get('/me', h((req) => users.profile(req.me)));
  u.patch('/me', h((req) => users.updateMe(req.me, req.body || {})));
  u.post('/me/password', h((req) => users.changePassword(req.me, req.body)));
  u.post('/me/delete', h((req) => users.deleteMe(req.me, req.body)));
  u.post('/me/uploads', (req, res, next) => { const k = 'up:' + req.me.ID; if (limiter.hit(k, 3600000) > 20) throw tooMany(); next(); }, upload,
    h(async (req) => ({ url: await files.save(req.body, 'image', 'u' + req.me.ID) })));
  u.post('/me/document', (req, res, next) => { if (limiter.hit('doc:' + req.me.ID, 3600000) > 10) throw tooMany(); next(); }, upload, h((req) => users.submitDocument(req.me, req.query.type, [req.body])));
  u.post('/me/documents', (req, res, next) => { if (limiter.hit('doc:' + req.me.ID, 3600000) > 10) throw tooMany(); next(); }, big, h((req) => users.submitDocument(req.me, req.body?.documentType, req.body?.documents)));
  u.post('/push', h((req) => push.register(req.me, req.body)));
  u.post('/push/remove', h((req) => push.unregister(req.me, req.body)));
  u.get('/events', (req, res) => events.add(req.me, res));
  u.get('/requests/pending', h((req) => requests.pending(req.me)));
  u.get('/requests/active', h((req) => requests.active(req.me)));
  u.get('/requests/history', h((req) => requests.history(req.me)));
  u.get('/requests/to-rate', h((req) => requests.toRate(req.me)));
  u.post('/requests', h((req) => requests.create(req.me, req.body)));
  u.get('/requests/:id', h((req) => requests.get(req.me, id(req))));
  u.get('/requests/:id/contact', h((req) => requests.contact(req.me, id(req))));
  u.post('/requests/:id/accept', h((req) => requests.accept(req.me, id(req))));
  u.post('/requests/:id/release', h((req) => requests.release(req.me, id(req))));
  u.post('/requests/:id/cancel', h(async (req) => { await requests.cancel(id(req), req.me); }));
  u.post('/requests/:id/complete', h((req) => requests.complete(req.me, id(req), req.body)));
  u.get('/requests/:id/voice', media((req) => requests.voice(req.me, id(req))));
  u.get('/requests/:id/messages', h((req) => chat.list(req.me, id(req))));
  u.post('/requests/:id/messages', h((req) => chat.send(req.me, id(req), req.body)));
  u.get('/requests/:id/messages/:message/voice', media((req) => chat.voice(req.me, id(req), req.params.message)));
  u.post('/requests/:id/report', h((req) => reports.create(req.me, id(req), req.body)));
  u.post('/requests/:id/rating', h((req) => requests.rate(req.me, id(req), req.body)));
  u.get('/me/service', h((req) => impact.mine(req.me)));
  u.post('/me/certificates', h((req) => impact.request(req.me)));
  u.get('/me/notices', h((req) => (req.me.UserType === 'Org' ? notices.own(req.me) : notices.joined(req.me))));
  u.post('/me/files', (req, res, next) => { if (req.me.UserType !== 'Org') throw notFound(); if (limiter.hit('file:' + req.me.ID, 3600000) > 30) throw tooMany(); next(); }, upload,
    h(async (req) => { const name = String(req.query.name || 'document'); return { url: await files.save(req.body, 'doc', 'u' + req.me.ID, name), name }; }));
  u.post('/notices', h((req) => notices.create(req.me, req.body)));
  u.put('/notices/:id', h((req) => notices.edit(req.me, id(req), req.body)));
  u.post('/notices/:id/open', h((req) => notices.setOpen(req.me, id(req), req.body?.open === true)));
  u.delete('/notices/:id', h((req) => notices.remove(req.me, id(req))));
  u.post('/notices/:id/join', h((req) => notices.join(req.me, id(req), req.body)));
  u.delete('/notices/:id/join', h((req) => notices.leave(req.me, id(req))));
  u.get('/notices/:id/attendees', h((req) => notices.attendees(req.me, id(req))));
  u.post('/notices/:id/report', h((req) => reports.createForNotice(req.me, id(req), req.body)));
  u.get('/posts', h((req) => content.posts(req.me.ID)));
  u.put('/posts/:id/like', h((req) => { if (typeof req.body?.liked !== 'boolean') throw bad('ຂໍ້ມູນບໍ່ຖືກຕ້ອງ'); return content.like(req.me, postId(req), req.body.liked); }));
  u.post('/posts/:id/share', h((req) => content.share(req.me, postId(req))));
  u.get('/posts/:id/comments', h((req) => content.comments(postId(req), req.me.ID)));
  u.get('/social', h((req) => content.appSocial(req.me)));
  u.post('/posts/:id/comments', h((req) => content.addComment(req.me, postId(req), req.body)));
  u.delete('/comments/:id', h((req) => content.removeComment(id(req), req.me)));
  api.use(u);
  api.use(() => { throw notFound('ບໍ່ພົບທີ່ຢູ່ນີ້'); });
  app.use('/api', api);

  // ---------- ໜ້າເວັບ ----------
  // ໜ້າຈໍທັງຊຸດໃນໄຟລ໌ດຽວ: ແອັບ Android ເກັບໄວ້ໃນເຄື່ອງ ແລະ ອັບເດດເອງ
  const ui = (() => {
    const out = { '/': 'index.html', '/admin': 'admin.html', '/manifest.webmanifest': 'manifest.webmanifest' };
    for (const d of ['css', 'js']) for (const f of fs.readdirSync(path.join(PUBLIC, d)).sort()) out[`/${d}/${f}`] = d + '/' + f;
    const files = Object.fromEntries(Object.entries(out).map(([k, f]) => [k, fs.readFileSync(path.join(PUBLIC, f), 'utf8')]));
    const hash = crypto.createHash('sha256').update(JSON.stringify(files)).digest('hex').slice(0, 16);
    return { hash, files, sw: fs.readFileSync(path.join(PUBLIC, 'sw.js'), 'utf8').replace("'houseasa-dev'", `'houseasa-${hash}'`) };
  })();
  // ຊື່ບ່ອນເກັບປ່ຽນຕາມໜ້າຈໍ: browser ດາວໂຫຼດຊຸດໃໝ່ທັງໝົດພ້ອມກັນ ສະເພາະເມື່ອມີການປ່ຽນແປງ
  app.get('/sw.js', (req, res) => res.set('Cache-Control', 'no-cache').type('text/javascript').send(ui.sw));
  // ການຕັ້ງຄ່າສາທາລະນະ: ເອົາໄປໄວ້ກັບ Firebase Hosting ເພື່ອສະແດງໜ້າເຂົ້າລະບົບໄດ້ກ່ອນເຊີບເວີຕື່ນ
  app.get('/config.json', h(async () => ({ settings: await content.settings(), vapidKey: push.vapidPublicKey, demo: cfg.demo })));
  app.get('/ui.json', (req, res) => {
    if (req.query.have === ui.hash) return res.status(204).end();
    const headers = Object.fromEntries(['Content-Security-Policy', 'Permissions-Policy', 'Referrer-Policy', 'X-Content-Type-Options'].map((k) => [k, res.getHeader(k)]));
    res.set('Cache-Control', 'no-cache').json({ hash: ui.hash, headers, files: ui.files });
  });
  app.get('/admin', (req, res) => res.set('Cache-Control', 'no-cache').sendFile(path.join(PUBLIC, 'admin.html')));
  app.use(express.static(PUBLIC, {
    setHeaders: (res, file) => res.setHeader('Cache-Control', /[\\/](fonts|icons)[\\/]/.test(file) ? 'public, max-age=2592000' : 'no-cache')
  }));
  app.use((req, res) => res.redirect(302, '/'));

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (res.headersSent) return res.end();
    if (err instanceof AppError) return res.status(err.status).json({ error: { code: err.code, message: err.message } });
    if (err.type === 'entity.too.large') return res.status(413).json({ error: { code: 'too_large', message: 'ຂໍ້ມູນ ຫຼື ໄຟລ໌ໃຫຍ່ເກີນໄປ' } });
    if (err.status >= 400 && err.status < 500) return res.status(err.status).json({ error: { code: 'invalid', message: 'ຂໍ້ມູນບໍ່ຖືກຕ້ອງ' } });
    log.error(req.method + ' ' + req.path, err.stack || err.message);
    res.status(503).json({ error: { code: 'server', message: 'ເຊີບເວີມີບັນຫາຊົ່ວຄາວ ກະລຸນາລອງໃໝ່ອີກຄັ້ງ' } });
  });
  return app;
}
