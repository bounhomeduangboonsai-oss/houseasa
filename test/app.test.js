import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { mockFirestore } from './mock-firestore.js';
import { loadConfig } from '../src/config.js';
import { createContext } from '../src/context.js';
import { createApp } from '../src/app.js';
import { legacyDigest } from '../src/lib/security.js';
import { intlPhone, httpUrl, imageUrl } from '../src/lib/util.js';

const PEPPER = 'pepper-from-apps-script-0123456789';
let fs, ctx, srv, base; const sent = [];
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

function start(env = {}) {
  const cfg = loadConfig({ FIRESTORE_EMULATOR_HOST: fs.host, TOKEN_SECRET: 'x'.repeat(40), PASSWORD_PEPPER: PEPPER, ADMIN_USER: 'boss', ADMIN_PASSWORD: 'super-secret', ...env });
  const rec = (to) => async (a, b) => { sent.push(to === 'user' ? { to: a, ...b } : { to, ...a }); };
  const c = createContext(cfg, { push: { vapidPublicKey: 'k', toUser: rec('user'), toUsers: async (ids, m) => { sent.push({ to: 'helpers', ids, ...m }); }, toAdmin: async (m) => { sent.push({ to: 'admin', ...m }); }, addAdmin() {}, removeAdmin: async () => true, hasAdmin: async () => false, toEveryone: rec('all'), register() {}, unregister() {} } });
  return { c, s: createApp(c).listen(0) };
}
async function call(method, path, { token, body, raw } = {}) {
  const res = await fetch(base + '/api' + path, {
    method, headers: { ...(token && { authorization: 'Bearer ' + token }), ...(raw ? { 'content-type': 'image/png' } : { 'content-type': 'application/json' }) },
    body: raw || (body ? JSON.stringify(body) : undefined)
  });
  const t = await res.text(); let j; try { j = JSON.parse(t); } catch { j = t; }
  return { status: res.status, body: j };
}
const ok = async (...a) => { const r = await call(...a); assert.equal(r.status, 200, JSON.stringify(r.body)); return r.body; };
const ID = { province: 'VT', district: 'ສີໂຄດ', helpModes: ['Online', 'Offline'], photo: PNG.toString('base64'), document: PNG.toString('base64'), documentType: 'ບັດປະຈຳຕົວ (ອັນເກົ່າ)' };
let phoneNo = 55550000;
const signup = async (username, userType, verify = true) => { const r = await ok('POST', '/auth/register', { body: { username, password: 'password9', fullName: 'ທ້າວ ' + username, age: 30, gender: 'ຊາຍ', phone: '020' + ++phoneNo, userType, acceptPolicy: true, ...ID } }); if (verify) await ctx.db.update('Users', r.user.id, { DocStatus: 'Verified' }); return r; };
const tomorrow = () => ctx.now(new Date(Date.now() + 86400000)).slice(0, 10);
const newReq = (extra = {}) => ({ fullName: 'ນາງ ກ', age: 60, gender: 'ຍິງ', topic: 'ຂໍລົດ', details: 'ໄປໂຮງໝໍ', originName: 'A', destName: 'B', date: tomorrow(), time: '08:30', ...extra });

before(async () => {
  fs = await mockFirestore();
  // ຂໍ້ມູນແບບທີ່ Apps Script ບັນທຶກໄວ້
  const salt = crypto.randomBytes(16).toString('hex');
  const u = (ID, Username, Password, UserType, Phone) => fs.put('Users', String(ID).padStart(10, '0'), { ID, Username, Password, FullName: 'ເກົ່າ ' + ID, Age: '40', Gender: 'ຊາຍ', Phone, WhatsApp: Phone, UserType, AvgRating: 0, RatingCount: 0, CreatedAt: '2026-01-01 10:00:00', PhotoURL: '', HelpedCount: 3, ReceivedHelpCount: 0, FcmTokens: '[]' });
  u(1, 'OldHashed', `v1$1000$${salt}$${legacyDigest('oldpass', salt, 1000, PEPPER)}`, 'Volunteer', '02011112222');
  u(2, 'oldplain', '1234', 'Helper', '02033334444');
  fs.put('Settings', 'WelcomeTitle', { Key: 'WelcomeTitle', Value: 'ຂໍ້ຄວາມເກົ່າ' });
  fs.put('Ratings', '0000000001', { ID: 1, RequestID: 57, RaterID: 2, RateeID: 1, Direction: 'toVolunteer', Stars: 4, Comment: '', CreatedAt: '2026-01-02 10:00:00' });
  const r = start(); ctx = r.c; srv = r.s; base = 'http://127.0.0.1:' + srv.address().port;
});
after(() => { ctx.events.close(); srv.closeAllConnections(); srv.close(); fs.close(); });

test('ບັນຊີເກົ່າເຂົ້າໄດ້ ແລະ ລະຫັດຖືກອັບເກຣດ', async () => {
  const a = await ok('POST', '/auth/login', { body: { username: 'oldhashed', password: 'oldpass' } });
  assert.equal(a.user.rating.average, 4); assert.equal(a.user.helpCount, 3);
  await ok('POST', '/auth/login', { body: { username: 'oldplain', password: '1234' } });
  for (const id of ['0000000001', '0000000002']) assert.match(fs.docs.get('/Users/' + id).fields.Password.stringValue, /^s2\$/);
  await ok('GET', '/me', { token: a.token });
  await ok('POST', '/auth/login', { body: { username: 'oldhashed', password: 'oldpass' } });
  assert.equal((await call('POST', '/auth/login', { body: { username: 'oldhashed', password: 'wrong' } })).status, 400);
  assert.equal((await ok('GET', '/config')).settings.WelcomeTitle, 'ຂໍ້ຄວາມເກົ່າ');
});
test('ຂາດ PASSWORD_PEPPER ຕ້ອງບອກຊັດເຈນ ບໍ່ແມ່ນ “ລະຫັດຜິດ”', async () => {
  fs.put('Users', '0000000003', { ID: 3, Username: 'nop', Password: `v1$1000$${'a'.repeat(32)}$abc`, UserType: 'Helper', Phone: '02099998888', FullName: 'x' });
  const r = start({ PASSWORD_PEPPER: '' });
  await assert.rejects(r.c.users.login({ username: 'nop', password: 'x' }, '1'), /ຕັ້ງຄ່າບໍ່ຄົບ/);
  r.s.close();
});
test('ສະໝັກ: ກັນຊື່ ແລະ ເບີຊ້ຳ, ກວດຂໍ້ມູນ', async () => {
  const b = { username: 'dup', password: 'password9', fullName: 'x', age: 20, gender: 'ຊາຍ', phone: '+856 20 1111 2222', userType: 'Helper', acceptPolicy: true, ...ID };
  assert.equal((await call('POST', '/auth/register', { body: b })).body.error.code, 'phone_taken');
  assert.equal((await call('POST', '/auth/register', { body: { ...b, phone: '02077776666', username: 'OLDPLAIN' } })).body.error.code, 'username_taken');
  assert.equal((await call('POST', '/auth/register', { body: { ...b, phone: '02077776666', userType: 'Admin' } })).status, 400);
  assert.equal((await call('POST', '/auth/register', { body: { ...b, phone: '02077776666', password: '1234567' } })).status, 400);
  const rs = await Promise.all([1, 2, 3].map(() => call('POST', '/auth/register', { body: { ...b, phone: '02077776666', username: 'race' } })));
  assert.deepEqual(rs.map((r) => r.status).sort(), [200, 409, 409]);
});
test('ວົງຈອນຄຳຂໍ: ສ້າງ, ຮັບພ້ອມກັນ, ຄືນ, ສຳເລັດ, ໃຫ້ຄະແນນ', async () => {
  const h = await signup('helper1', 'Helper'), v1 = await signup('vol1', 'Volunteer'), v2 = await signup('vol2', 'Volunteer'), x = await signup('other', 'Helper');
  assert.equal((await call('POST', '/requests', { token: v1.token, body: newReq() })).status, 403);
  assert.equal((await call('POST', '/requests', { token: h.token, body: newReq({ originUrl: 'javascript:alert(1)' }) })).status, 400);
  assert.equal((await call('POST', '/requests', { token: h.token, body: newReq({ date: '2020-01-01' }) })).status, 400);
  const r = await ok('POST', '/requests', { token: h.token, body: newReq() });
  assert.equal(r.id, 58, 'ID ຕ້ອງບໍ່ຊ້ຳກັບຄຳຂໍເກົ່າ (57) ທີ່ຍັງມີຄະແນນ');
  assert.equal((await call('GET', '/requests/pending', { token: h.token })).status, 403);
  assert.equal((await ok('GET', '/requests/pending', { token: v1.token })).length, 1);
  assert.equal((await call('GET', '/requests/' + r.id, { token: x.token })).status, 403);
  assert.equal((await call('GET', `/requests/${r.id}/contact`, { token: x.token })).status, 403);
  assert.match((await ok('GET', `/requests/${r.id}/contact`, { token: v1.token })).whatsapp, /^85620/);
  const both = await Promise.all([v1, v2].map((v) => call('POST', `/requests/${r.id}/accept`, { token: v.token })));
  assert.deepEqual(both.map((b) => b.status).sort(), [200, 409]);
  const [win, lose] = both[0].status === 200 ? [v1, v2] : [v2, v1];
  assert.equal((await call('GET', '/requests/' + r.id, { token: lose.token })).status, 403);
  assert.equal((await call('POST', `/requests/${r.id}/release`, { token: lose.token })).status, 403);
  await ok('POST', `/requests/${r.id}/release`, { token: win.token });
  await ok('POST', `/requests/${r.id}/accept`, { token: lose.token });
  assert.equal((await call('POST', `/requests/${r.id}/rating`, { token: h.token, body: { stars: 5 } })).status, 409);
  await ok('POST', `/requests/${r.id}/complete`, { token: lose.token });
  assert.equal((await call('POST', `/requests/${r.id}/complete`, { token: lose.token })).status, 409);
  assert.equal((await call('POST', `/requests/${r.id}/cancel`, { token: h.token })).status, 409);
  assert.equal((await ok('GET', '/requests/to-rate', { token: h.token })).length, 1);
  await ok('POST', `/requests/${r.id}/rating`, { token: h.token, body: { stars: 5, comment: 'ດີ' } });
  assert.equal((await call('POST', `/requests/${r.id}/rating`, { token: h.token, body: { stars: 1 } })).status, 409);
  const me = await ok('GET', '/me', { token: lose.token });
  assert.equal(me.helpCount, 1); assert.equal(me.rating.average, 5);
  assert.equal((await ok('GET', '/requests/history', { token: lose.token }))[0].received.stars, 5);
  assert.ok(sent.some((s) => s.to === 'helpers') && sent.some((s) => String(s.to) === String(h.user.id)));
});
test('ຂໍ້ມູນຖືກແກ້ຈາກບ່ອນອື່ນ (cache ເກົ່າ): ຕ້ອງບໍ່ຂຽນທັບ', async () => {
  const h = await signup('helper2', 'Helper'), v = await signup('vol3', 'Volunteer');
  const r = await ok('POST', '/requests', { token: h.token, body: newReq() });
  const key = '/Requests/' + String(r.id).padStart(10, '0'), d = fs.docs.get(key);
  fs.docs.set(key, { ...d, updateTime: '2030-01-01T00:00:00Z', fields: { ...d.fields, Status: { stringValue: 'Accepted' }, VolunteerID: { integerValue: '1' } } });
  assert.equal((await call('POST', `/requests/${r.id}/accept`, { token: v.token })).body.error.code, 'taken');
});
test('ລຶບຄຳຂໍເກົ່າ ແຕ່ບໍ່ໃຊ້ ID ຊ້ຳ', async () => {
  const h = await signup('helper3', 'Helper');
  const r = await ok('POST', '/requests', { token: h.token, body: newReq() });
  await ok('POST', `/requests/${r.id}/cancel`, { token: h.token });
  await ctx.db.update('Requests', r.id, { CancelledAt: '2020-01-01 00:00:00' });
  assert.equal(await ctx.requests.purge(), 1);
  assert.ok((await ok('POST', '/requests', { token: h.token, body: newReq() })).id > r.id);
});
test('ໄຟລ໌: ຕ້ອງເຂົ້າລະບົບ, ກວດຊະນິດ, ໃຊ້ໄຟລ໌ຂອງຄົນອື່ນບໍ່ໄດ້', async () => {
  const a = await signup('pic1', 'Helper'), b = await signup('pic2', 'Helper');
  assert.equal((await call('POST', '/me/uploads', { raw: PNG })).status, 401);
  assert.equal((await call('POST', '/me/uploads', { token: a.token, raw: Buffer.from('<script>alert(1)</script>') })).status, 400);
  const { url } = await ok('POST', '/me/uploads', { token: a.token, raw: PNG });
  assert.equal((await call('PATCH', '/me', { token: b.token, body: { photoUrl: url } })).status, 400);
  assert.equal((await ok('PATCH', '/me', { token: a.token, body: { photoUrl: url } })).photoUrl, url);
  const f = await fetch(base + url); assert.equal(f.headers.get('content-type'), 'image/png'); assert.deepEqual(Buffer.from(await f.arrayBuffer()), PNG);
  const big = Buffer.concat([Buffer.from('ID3'), crypto.randomBytes(1700 * 1024)]);       // ຫຼາຍຕອນ
  const u2 = await ctx.files.save(big, 'audio', 'admin'), fresh = start();
  assert.deepEqual((await fresh.c.files.read(u2.split('/').pop())).data, big); fresh.s.close();
  const part = await fetch(base + u2, { headers: { range: 'bytes=0-9' } }); assert.equal(part.status, 206); assert.equal((await part.arrayBuffer()).byteLength, 10);
  await ok('PATCH', '/me', { token: a.token, body: { photoUrl: '' } });
  assert.equal((await fetch(base + url)).status, 404);
});
test('ໂພສ, ໄລ, ແຊ, ຄອມເມັນ ແລະ ສິດຜູ້ດູແລ', async () => {
  const u = await signup('reader', 'Helper'), w = await signup('reader2', 'Volunteer');
  assert.equal((await call('POST', '/admin/posts', { token: u.token, body: { title: 'x' } })).status, 401);
  assert.equal((await call('POST', '/admin/login', { body: { username: 'boss', password: 'nope' } })).status, 400);
  const { token } = await ok('POST', '/admin/login', { body: { username: 'boss', password: 'super-secret' } });
  assert.equal((await call('GET', '/me', { token })).status, 401);
  const p = await ok('POST', '/admin/posts', { token, body: { title: 'ຂ່າວ', content: 'ກ\nຂ', notify: true } });
  assert.ok(sent.some((s) => s.to === 'all'));
  const L = (t, liked) => ok('PUT', `/posts/${p.id}/like`, { token: t, body: { liked } });
  await Promise.all([L(u.token, true), L(u.token, true)]); assert.equal((await L(w.token, true)).likes, 2); assert.equal((await L(u.token, false)).likes, 1);
  await ok('POST', `/posts/${p.id}/share`, { token: u.token }); assert.equal((await ok('POST', `/posts/${p.id}/share`, { token: u.token })).shares, 1);
  await ok('POST', `/posts/${p.id}/comments`, { token: u.token, body: { text: '<b>hi</b>' } });
  const [c] = await ok('GET', `/posts/${p.id}/comments`, { token: w.token });
  assert.equal((await call('DELETE', '/comments/' + c.id, { token: w.token })).status, 403);
  assert.equal((await ok('GET', '/posts', { token: w.token }))[0].comments, 1);
  await ok('DELETE', '/admin/posts/' + p.id, { token });
  assert.equal((await ctx.db.all('PostComments')).length, 0);
  // ໄລ, ແຊ, ຄຳເຫັນຕໍ່ຕົວແອັບ (id 0) ແລະ ຍອດລວມ
  const before = (await ok('GET', '/config')).social;
  for (const x of [u, u, w]) await ok('PUT', '/posts/0/like', { token: x.token, body: { liked: true } });
  for (const x of [u, u]) await ok('POST', '/posts/0/share', { token: x.token });
  await ok('POST', '/posts/0/comments', { token: w.token, body: { text: 'ດີຫຼາຍ' } });
  assert.deepEqual((await ok('GET', '/config')).social, { likes: before.likes + 2, shares: before.shares + 1, comments: before.comments + 1 });
  const p2 = await ok('POST', '/admin/posts', { token, body: { title: 'ຂ່າວ 2' } });
  await ok('PUT', `/posts/${p2.id}/like`, { token: u.token, body: { liked: true } });
  assert.deepEqual(await ok('GET', '/social', { token: u.token }), { liked: true, total: { likes: before.likes + 3, shares: before.shares + 1, comments: before.comments + 1 } });
  await ok('PUT', '/posts/0/like', { token: u.token, body: { liked: false } });
  assert.equal((await ok('GET', '/social', { token: u.token })).liked, false);
  assert.equal((await call('GET', '/social')).status, 401);
  assert.equal((await call('PUT', '/posts/0/like', { body: { liked: true } })).status, 401);
  assert.equal((await call('DELETE', '/admin/posts/0', { token })).status, 404);
  assert.equal((await ok('GET', '/admin/posts/0/comments', { token }))[0].text, 'ດີຫຼາຍ');
  // ເນື້ອຫາອື່ນໆ
  await ok('POST', '/admin/about', { token, body: { title: 'A', content: 'B' } });
  await ok('POST', '/admin/contacts', { token, body: { title: 'C' } });
  let a = await ok('GET', '/about');
  await ok('POST', `/admin/contacts/${a.contacts[0].id}/items`, { token, body: { text: 't', phone: '021', url: 'https://x.la' } });
  for (const url of ['javascript:1', 'mailto:a@b.la?bcc=x@y.la', 'a@b', 'mailto:']) assert.equal((await call('POST', `/admin/contacts/${a.contacts[0].id}/items`, { token, body: { text: 't', url } })).status, 400, url);
  await ok('POST', `/admin/contacts/${a.contacts[0].id}/items`, { token, body: { text: '', url: ' info@rdalaos.org ' } });
  { const it = (await ok('GET', '/about')).contacts[0].items; assert.equal(it.at(-1).url, 'mailto:info@rdalaos.org'); await ok('DELETE', '/admin/contact-items/' + it.at(-1).id, { token }); }
  a = await ok('GET', '/about'); assert.equal(a.contacts[0].items[0].url, 'https://x.la/');
  assert.equal((await ok('PUT', '/admin/settings', { token, body: { FooterText: 'ໃໝ່' } })).FooterText, 'ໃໝ່');
  assert.equal((await call('PUT', '/admin/settings', { token, body: { Hacked: '1' } })).status, 400);
  assert.ok((await ok('GET', '/admin/audit', { token })).length > 3);
  assert.ok((await ok('GET', '/admin/overview', { token })).members.total > 3);
});
test('ຜູ້ດູແລ: ລະງັບ, ຕັ້ງລະຫັດໃໝ່, ສົ່ງອອກ, ລຶບ', async () => {
  const { token } = await ok('POST', '/admin/login', { body: { username: 'boss', password: 'super-secret' } });
  const u = await signup('target', 'Helper');
  await ok('PATCH', '/admin/members/' + u.user.id, { token, body: { status: 'Suspended' } });
  assert.equal((await call('GET', '/me', { token: u.token })).status, 401);
  assert.equal((await call('POST', '/auth/login', { body: { username: 'target', password: 'password9' } })).status, 403);
  await ok('PATCH', '/admin/members/' + u.user.id, { token, body: { status: 'Active' } });
  const { password } = await ok('POST', `/admin/members/${u.user.id}/password`, { token });
  assert.equal((await call('GET', '/me', { token: u.token })).status, 401);
  const again = await ok('POST', '/auth/login', { body: { username: 'target', password } });
  await ctx.db.update('Users', u.user.id, { FullName: '=HYPERLINK("x")' });
  const csv = await ok('GET', '/admin/export/members', { token });
  assert.ok(csv.includes(`"'=HYPERLINK(""x"")"`)); assert.ok(!/s2\$/.test(csv));
  assert.ok(!JSON.stringify(await ok('GET', '/admin/members', { token })).includes('s2$'));
  const ch = await ok('POST', '/me/password', { token: again.token, body: { current: password, next: 'brandnew99' } });
  assert.equal((await call('GET', '/me', { token: again.token })).status, 401);
  assert.equal((await call('POST', '/me/delete', { token: ch.token, body: { password: 'bad' } })).status, 400);
  await ok('POST', '/me/delete', { token: ch.token, body: { password: 'brandnew99' } });
  assert.equal((await call('GET', '/me', { token: ch.token })).status, 401);
  assert.equal(fs.docs.get('/Users/' + String(u.user.id).padStart(10, '0')).fields.Phone.stringValue, '');
  assert.ok((await signup('nextone', 'Helper')).user.id > u.user.id);
});
test('ລົງທະບຽນ: ຮູບ, ເອກະສານ, ຮູບແບບການຊ່ວຍເຫຼືອ ແລະ ການກວດ', async () => {
  const b = { username: 'docs', password: 'password9', fullName: 'x', age: 20, gender: 'ຊາຍ', phone: '02044443333', userType: 'Volunteer', acceptPolicy: true, ...ID };
  for (const wrong of [{ helpModes: [] }, { helpModes: 'Online' }, { photo: '' }, { document: '' }, { documentType: 'ອື່ນ' }, { document: Buffer.from('<svg>').toString('base64') }]) assert.equal((await call('POST', '/auth/register', { body: { ...b, ...wrong } })).status, 400, JSON.stringify(wrong).slice(0, 60));
  const r = await ok('POST', '/auth/register', { body: b }), key = '/Users/' + String(r.user.id).padStart(10, '0');
  assert.deepEqual(r.user.helpModes, ['Online', 'Offline']); assert.equal(r.user.documentStatus, 'Pending'); assert.match(r.user.photoUrl, /^\/files\//);
  const docId = fs.docs.get(key).fields.DocID.stringValue, saved = Buffer.from(fs.docs.get('/Documents/' + docId).fields.Data.bytesValue, 'base64');
  assert.ok(!saved.includes(PNG.subarray(0, 8)), 'ຕ້ອງເຂົ້າລະຫັດໃນຖານຂໍ້ມູນ');
  assert.equal((await fetch(base + '/files/' + docId)).status, 404); assert.ok(!JSON.stringify(r).includes(docId));
  const other = await signup('peeker', 'Helper');
  assert.equal((await call('GET', `/admin/members/${r.user.id}/document`, { token: other.token })).status, 401);
  const { token } = await ok('POST', '/admin/login', { body: { username: 'boss', password: 'super-secret' } });
  const img = await fetch(`${base}/api/admin/members/${r.user.id}/document`, { headers: { authorization: 'Bearer ' + token } });
  assert.deepEqual(Buffer.from(await img.arrayBuffer()), PNG); assert.equal(img.headers.get('cache-control'), 'no-store');
  assert.ok((await ok('GET', '/admin/audit', { token })).some((a) => a.action === 'ເບິ່ງເອກະສານ'));
  await ok('POST', `/admin/members/${r.user.id}/verify`, { token, body: { status: 'Rejected', note: 'ມົວ' } });
  assert.ok(!fs.docs.has('/Documents/' + docId)); assert.equal((await ok('GET', '/me', { token: r.token })).documentNote, 'ມົວ');
  assert.equal((await call('POST', '/me/document?type=' + encodeURIComponent('ປຶ້ມຜ່ານແດນ'), { token: r.token, raw: PNG })).status, 400);
  await ok('POST', '/me/document?type=' + encodeURIComponent('ບັດນັກສຶກສາ'), { token: r.token, raw: PNG });
  await ok('POST', `/admin/members/${r.user.id}/verify`, { token, body: { status: 'Verified', removeImage: true } });
  assert.equal((await ok('GET', '/me', { token: r.token })).documentStatus, 'Verified'); assert.equal(fs.docs.get(key).fields.DocID.stringValue, '');
  assert.equal((await call('PUT', '/admin/settings', { token, body: { FacebookLink: 'javascript:1' } })).status, 400);
  await ok('PUT', '/admin/settings', { token, body: { RequirePhoto: 'no', RequireDocument: 'no', ProjectAddress: 'ວຽງຈັນ' } });
  await ok('POST', '/auth/register', { body: { ...b, username: 'nodoc', phone: '02044443332', photo: null, document: null, documentType: undefined } });
  await ok('PUT', '/admin/settings', { token, body: { RequirePhoto: 'yes', RequireDocument: 'yes' } });
  const gone = await signup('leaver', 'Helper'), gk = '/Users/' + String(gone.user.id).padStart(10, '0'), gd = fs.docs.get(gk).fields.DocID.stringValue;
  await ok('POST', '/me/delete', { token: gone.token, body: { password: 'password9' } }); assert.ok(!fs.docs.has('/Documents/' + gd));
});
test('ເອກະສານ: ຈຳນວນຮູບຕາມຊະນິດ', async () => {
  const pic = (n) => Buffer.concat([PNG, Buffer.from('pic' + n)]).toString('base64'), many = (n) => Array.from({ length: n }, (_, i) => pic(i));
  const need = { 'ບັດປະຈຳຕົວ (ອັນເກົ່າ)': 1, 'ບັດປະຈຳຕົວ (ອັນໃໝ່)': 2, 'ປຶ້ມສຳມະໂນຄົວ': 3, 'ບັດນັກສຶກສາ': 1, 'ປຶ້ມຜ່ານແດນ': 2 };
  const { token } = await ok('POST', '/admin/login', { body: { username: 'boss', password: 'super-secret' } }), docs = () => [...fs.docs.keys()].filter((k) => k.startsWith('/Documents/')).length;
  let k = 0;
  for (const [documentType, n] of Object.entries(need)) {
    const b = { username: 'shots' + ++k, password: 'password9', fullName: 'x', age: 20, gender: 'ຊາຍ', phone: '0204433220' + k, userType: 'Volunteer', acceptPolicy: true, ...ID, document: undefined, documentType }, before = docs();
    for (const wrong of [n - 1, n + 1]) assert.equal((await call('POST', '/auth/register', { body: { ...b, documents: many(wrong) } })).status, 400, documentType + wrong);
    if (n > 1) assert.match((await call('POST', '/auth/register', { body: { ...b, documents: Array(n).fill(pic(1)) } })).body.error.message, /ຊ້ຳ/);
    assert.equal(docs(), before);
    const r = await ok('POST', '/auth/register', { body: { ...b, documents: many(n) } }); assert.equal(r.user.documentType, documentType); assert.equal(docs(), before + n);
    const row = (await ok('GET', '/admin/members?q=shots' + k, { token })).rows[0]; assert.equal(row.documentCount, n);
    for (let i = 0; i < n; i++) { const f = await fetch(`${base}/api/admin/members/${r.user.id}/document?n=${i}`, { headers: { authorization: 'Bearer ' + token } }); assert.equal(Buffer.from(await f.arrayBuffer()).toString('base64'), pic(i)); }
    assert.equal((await call('GET', `/admin/members/${r.user.id}/document?n=${n}`, { token })).status, 404);
    if (k === 3) { await ok('POST', '/me/documents', { token: r.token, body: { documentType: 'ປຶ້ມຜ່ານແດນ', documents: many(2) } }); assert.equal(docs(), before + 2); assert.equal((await ok('GET', '/me', { token: r.token })).documentStatus, 'Pending'); }
    await ok('POST', `/admin/members/${r.user.id}/verify`, { token, body: k % 2 ? { status: 'Verified', removeImage: true } : { status: 'Rejected' } }); assert.equal(docs(), before, 'ຕ້ອງລຶບຮູບທຸກໃບ');
  }
  assert.match((await call('POST', '/auth/register', { body: { username: 'plainid', password: 'password9', fullName: 'x', age: 20, gender: 'ຊາຍ', phone: '02044332299', userType: 'Helper', acceptPolicy: true, ...ID, documentType: 'ບັດປະຈຳຕົວ' } })).body.error.message, /ອັນໃໝ່/);
});
test('ອາສາສະໝັກຕ້ອງຜ່ານການກວດກ່ອນເບິ່ງ ແລະ ຮັບຄຳຂໍ', async () => {
  const h = await signup('vhelp', 'Helper'), v = await signup('vvol', 'Volunteer', false), { token } = await ok('POST', '/admin/login', { body: { username: 'boss', password: 'super-secret' } });
  assert.ok(sent.some((s) => s.to === 'admin' && s.body.includes('vvol')));
  sent.length = 0; const r = await ok('POST', '/requests', { token: h.token, body: newReq() });
  assert.ok(!sent.find((s) => s.to === 'helpers').ids.includes(v.user.id)); assert.equal(v.user.canHelp, false);
  for (const [m, p] of [['GET', '/requests/pending'], ['GET', '/requests/' + r.id], ['GET', `/requests/${r.id}/contact`], ['POST', `/requests/${r.id}/accept`], ['POST', `/requests/${r.id}/report`]]) assert.equal((await call(m, p, { token: v.token, ...(m === 'POST' && { body: { reason: 'ອື່ນໆ', detail: 'x' } }) })).status, 403, p);
  await ok('PUT', '/admin/settings', { token, body: { VerifyVolunteers: 'no' } }); await ok('GET', '/requests/' + r.id, { token: v.token });
  await ok('PUT', '/admin/settings', { token, body: { VerifyVolunteers: 'yes' } }); await ok('POST', `/admin/members/${v.user.id}/verify`, { token, body: { status: 'Verified' } });
  assert.equal((await ok('GET', '/me', { token: v.token })).canHelp, true); await ok('POST', `/requests/${r.id}/accept`, { token: v.token });
  // ລາຍງານບັນຫາ
  const x = await signup('vother', 'Helper');
  assert.equal((await call('POST', `/requests/${r.id}/report`, { token: x.token, body: { reason: 'ອື່ນໆ', detail: 'x' } })).status, 403);
  assert.equal((await call('POST', `/requests/${r.id}/report`, { token: h.token, body: { reason: 'ບໍ່ຮູ້', detail: 'x' } })).status, 400);
  await ok('POST', `/requests/${r.id}/report`, { token: h.token, body: { reason: 'ບໍ່ມາຕາມນັດ', detail: 'ລໍຖ້າ 2 ຊົ່ວໂມງ' } });
  assert.equal((await call('POST', `/requests/${r.id}/report`, { token: h.token, body: { reason: 'ອື່ນໆ', detail: 'x' } })).status, 409);
  assert.equal((await call('GET', '/admin/reports', { token: h.token })).status, 401);
  const [rep] = await ok('GET', '/admin/reports', { token }); assert.equal(rep.target.id, v.user.id); assert.equal(rep.reporter.id, h.user.id);
  assert.ok(!sent.some((s) => s.to === 'admin' && JSON.stringify(s).includes('ລໍຖ້າ 2')));
  assert.equal((await ok('GET', '/admin/alerts', { token })).reports, 1);
  await ok('POST', `/admin/reports/${rep.id}/close`, { token, body: { note: 'ໂທຫາແລ້ວ' } }); assert.equal((await call('POST', `/admin/reports/${rep.id}/close`, { token, body: {} })).status, 409);
});
test('ສຳຮອງ ແລະ ກູ້ຄືນ', async () => {
  const { token } = await ok('POST', '/admin/login', { body: { username: 'boss', password: 'super-secret' } });
  const day = await ctx.backup.daily(); assert.equal(day.Kind, 'daily'); assert.equal(await ctx.backup.daily(), null, 'ມື້ລະເທື່ອ');
  const h = await signup('lost', 'Helper'), self = await signup('selfgone', 'Helper'), r = await ok('POST', '/requests', { token: h.token, body: newReq({ topic: 'ຄຳຂໍທີ່ຫາຍ' }) });
  const post = await ok('POST', '/admin/posts', { token, body: { title: 'ຂ່າວຫາຍ', content: 'x' } });
  await ok('POST', '/me/delete', { token: self.token, body: { password: 'password9' } });
  const beforeCount = (await ok('GET', '/admin/backups', { token })).length;
  await ok('DELETE', '/admin/members/' + h.user.id, { token });
  const list = await ok('GET', '/admin/backups', { token }); assert.equal(list.length, beforeCount + 1); assert.equal(list[0].kind, 'delete');
  const raw = [...fs.docs].filter(([k]) => k.startsWith('/BackupData/')).map(([, d]) => Buffer.from(d.fields.Data.bytesValue, 'base64')); assert.ok(raw.length && raw.every((b) => b[0] !== 0x1f || b[1] !== 0x8b));
  assert.equal((await call('POST', '/auth/login', { body: { username: 'lost', password: 'password9' } })).status, 400);
  const p = await ok('GET', '/admin/backups/' + list[0].id, { token }); assert.ok(p.members.some((m) => m.id === h.user.id)); assert.ok(!p.members.some((m) => m.id === self.user.id));
  await ok('POST', `/admin/backups/${list[0].id}/members/${h.user.id}`, { token });
  const back = await ok('POST', '/auth/login', { body: { username: 'lost', password: 'password9' } }); assert.equal(back.user.photoUrl, '');
  assert.equal((await ok('GET', '/requests/' + r.id, { token: back.token })).topic, 'ຄຳຂໍທີ່ຫາຍ');
  assert.equal((await call('POST', `/admin/backups/${list[0].id}/members/${h.user.id}`, { token })).status, 409);
  await ctx.backup.create('manual'); const m = (await ok('GET', '/admin/backups', { token }))[0].id;
  assert.equal((await call('POST', `/admin/backups/${m}/members/${self.user.id}`, { token })).status, 404);
  await ok('DELETE', '/admin/posts/' + post.id, { token }); assert.equal((await ok('POST', `/admin/backups/${m}/content`, { token })).restored, 1);
  assert.ok((await ok('GET', '/admin/posts', { token })).some((x) => x.title === 'ຂ່າວຫາຍ'));
  const dl = JSON.stringify(await ok('GET', `/admin/backups/${m}/download`, { token })); assert.ok(!/s2\$|"Password"/.test(dl));
  // ລຶບຊຸດເກົ່າ ແຕ່ເຫຼືອຢ່າງໜ້ອຍ 7
  for (const b of await ctx.db.all('Backups')) await ctx.db.update('Backups', b.ID, { At: '2020-01-01 00:00:00' });
  for (let i = 0; i < 9; i++) await ctx.backup.create('manual');
  const left = await ctx.db.all('Backups'); assert.ok(left.every((b) => !b.At.startsWith('2020')) && left.length === 9);
  assert.equal([...fs.docs.keys()].filter((k) => k.startsWith('/BackupData/')).length, left.reduce((s, b) => s + b.Parts, 0));
});
test('ອຸປະກອນແຈ້ງເຕືອນຜູ້ດູແລ', async () => {
  const { createPush } = await import('../src/lib/push.js'); const got = [];
  const push = createPush({ ...ctx, auth: null, sendWeb: async (s, p) => { got.push([s.endpoint, JSON.parse(p)]); } });
  const body = { type: 'web', subscription: { endpoint: 'https://fcm.googleapis.com/x/1', keys: { p256dh: 'a', auth: 'b' } } };
  await assert.rejects(push.addAdmin({ subscription: { ...body.subscription, endpoint: 'https://evil.test/' } }, 'f1'));
  await push.addAdmin(body, 'f1'); await push.addAdmin(body, 'f1'); await push.toAdmin({ title: 't', path: 'admin#/reports' }, 'f1');
  assert.equal(got.length, 1); assert.equal(got[0][1].admin, true);
  assert.equal(await push.hasAdmin({ type: 'web', endpoint: body.subscription.endpoint }, 'f1'), true);
  await push.toAdmin({ title: 't' }, 'f2'); assert.equal(got.length, 1, 'ປ່ຽນລະຫັດຜູ້ດູແລແລ້ວ ອຸປະກອນເກົ່າບໍ່ໄດ້ຮັບ');
  await push.removeAdmin({ type: 'web', endpoint: body.subscription.endpoint }); await push.toAdmin({ title: 't' }, 'f1'); assert.equal(got.length, 1);
});
test('ຂໍດ້ວຍສຽງ, ຈັບຄູ່ຮູບແບບ, ຂໍ້ຄວາມໃນແອັບ', async () => {
  const WEBM = Buffer.concat([Buffer.from('1a45dfa3', 'hex'), crypto.randomBytes(900 * 1024)]), voice = WEBM.toString('base64');
  const h = await signup('sayer', 'Helper'), on = await signup('vonline', 'Volunteer'), off = await signup('voffline', 'Volunteer'), raw = await signup('vraw', 'Volunteer', false);
  await ctx.db.update('Users', on.user.id, { HelpModes: 'Online' }); await ctx.db.update('Users', off.user.id, { HelpModes: 'Offline' });
  const blank = { topic: '', details: '', originName: '', destName: '' };
  assert.equal((await call('POST', '/requests', { token: h.token, body: newReq({ ...blank, mode: 'Offline' }) })).status, 400);
  assert.equal((await call('POST', '/requests', { token: h.token, body: newReq({ ...blank, mode: 'Offline', voice: PNG.toString('base64') }) })).status, 400);
  assert.equal((await call('POST', '/requests', { token: h.token, body: newReq({ originName: '', destName: '', mode: 'Offline' }) })).status, 400);
  sent.length = 0;
  const r = await ok('POST', '/requests', { token: h.token, body: newReq({ ...blank, mode: 'Online', voice }) });
  assert.equal(r.voice, true); assert.equal(r.mode, 'Online');
  const ids = sent.find((s) => s.to === 'helpers').ids; assert.ok(ids.includes(on.user.id) && !ids.includes(off.user.id) && !ids.includes(raw.user.id));
  const audio = (t, p) => fetch(base + '/api' + p, { headers: { authorization: 'Bearer ' + t } });
  const got = await audio(on.token, `/requests/${r.id}/voice`); assert.equal(got.headers.get('content-type'), 'audio/webm'); assert.deepEqual(Buffer.from(await got.arrayBuffer()), WEBM);
  assert.equal((await audio(raw.token, `/requests/${r.id}/voice`)).status, 403);
  const vid = (await ctx.db.find('Requests', r.id)).VoiceID; assert.equal((await fetch(base + '/files/' + vid)).status, 404); assert.ok(fs.docs.has('/Documents/' + vid + '_1'));
  // ຂໍ້ຄວາມ
  assert.equal((await call('GET', `/requests/${r.id}/messages`, { token: h.token })).status, 409);
  await ok('POST', `/requests/${r.id}/accept`, { token: on.token });
  sent.length = 0; await ok('POST', `/requests/${r.id}/messages`, { token: h.token, body: { text: 'ຄວາມລັບ 1' } });
  assert.ok(sent.length === 1 && !JSON.stringify(sent).includes('ຄວາມລັບ'), 'ບໍ່ສົ່ງເນື້ອຫາໄປໜ້າຈໍລັອກ');
  assert.equal((await ok('GET', '/requests/active', { token: on.token })).find((x) => x.id === r.id).unread, 1);
  const vm = await ok('POST', `/requests/${r.id}/messages`, { token: on.token, body: { voice } });
  const log = await ok('GET', `/requests/${r.id}/messages`, { token: on.token }); assert.deepEqual(log.messages.map((m) => [m.mine, m.voice]), [[false, false], [true, true]]);
  assert.equal((await ok('GET', '/requests/' + r.id, { token: on.token })).unread, 0);
  assert.equal((await audio(h.token, `/requests/${r.id}/messages/${vm.id}/voice`)).status, 200);
  for (const t of [off.token, raw.token]) { assert.equal((await call('GET', `/requests/${r.id}/messages`, { token: t })).status, 403); assert.equal((await audio(t, `/requests/${r.id}/messages/${vm.id}/voice`)).status, 403); }
  // ເຊື່ອງເບີໂທ
  assert.ok((await ok('GET', `/requests/${r.id}/contact`, { token: on.token })).phone);
  await ok('PATCH', '/me', { token: h.token, body: { hidePhone: true } }); assert.deepEqual(Object.keys(await ok('GET', `/requests/${r.id}/contact`, { token: on.token })), ['name', 'hidden']);
  // ຜູ້ດູແລເຫັນຂໍ້ຄວາມສະເພາະເມື່ອມີລາຍງານ
  await ok('POST', `/requests/${r.id}/report`, { token: h.token, body: { reason: 'ອື່ນໆ', detail: 'x' } });
  const { token } = await ok('POST', '/admin/login', { body: { username: 'boss', password: 'super-secret' } }), rep = (await ok('GET', '/admin/reports', { token })).find((x) => x.open);
  assert.deepEqual((await ok('GET', `/admin/reports/${rep.id}/messages`, { token })).map((m) => m.byReporter), [true, false]);
  assert.equal((await audio(token, `/admin/reports/${rep.id}/messages/${vm.id}/voice`)).status, 200);
  // ຄົນໃໝ່ບໍ່ເຫັນຂໍ້ຄວາມເກົ່າ
  await ok('POST', `/requests/${r.id}/release`, { token: on.token }); await ok('POST', `/requests/${r.id}/accept`, { token: off.token });
  assert.equal((await ok('GET', `/requests/${r.id}/messages`, { token: off.token })).messages.length, 0); assert.equal((await ok('GET', `/requests/${r.id}/messages`, { token: h.token })).messages.length, 0);
  // ລຶບຕາມອາຍຸ: ລໍຖ້າລາຍງານປິດກ່ອນ ແລ້ວລຶບສຽງ ແລະ ຂໍ້ຄວາມນຳ
  await ok('POST', `/requests/${r.id}/complete`, { token: off.token }); assert.equal((await call('POST', `/requests/${r.id}/messages`, { token: h.token, body: { text: 'x' } })).status, 409);
  await ctx.db.update('Requests', r.id, { CompletedAt: '2020-01-01 00:00:00' }); await ctx.requests.purge(); assert.ok(await ctx.db.find('Requests', r.id));
  await ok('POST', `/admin/reports/${rep.id}/close`, { token, body: {} }); await ctx.requests.purge();
  assert.equal(await ctx.db.find('Requests', r.id), null); assert.ok(!(await ctx.db.all('Messages')).some((m) => m.RequestID === r.id)); assert.ok(![...fs.docs.keys()].some((k) => k.includes(vid)));
});
test('ຊົ່ວໂມງອາສາ, ໃບຢັ້ງຢືນ, ລາຍງານ, ເຕືອນນັດ', async () => {
  const { token } = await ok('POST', '/admin/login', { body: { username: 'boss', password: 'super-secret' } }), before = (await ok('GET', '/admin/monthly', { token })).report;
  const h = await signup('cho', 'Helper'), v = await signup('cvol', 'Volunteer'), pad = (n) => ctx.now(new Date(Date.now() + n * 60000));
  const job = async () => { const r = await ok('POST', '/requests', { token: h.token, body: newReq() }); await ok('POST', `/requests/${r.id}/accept`, { token: v.token }); return r.id; };
  // ເຕືອນ: ໃນ 60 ນາທີ, ເທື່ອດຽວ, ບໍ່ເຕືອນຖ້າຫາກໍ່ຮັບ
  const a = await job(); await ctx.db.update('Requests', a, { Date: pad(45).slice(0, 10), Time: pad(45).slice(11, 16), AcceptedAt: pad(-300) }); sent.length = 0;
  assert.equal(await ctx.impact.remind(), 1); assert.equal(await ctx.impact.remind(), 0); assert.deepEqual(sent.filter((s) => s.type === 'reminder').map((s) => s.to).sort(), [h.user.id, v.user.id].sort());
  const b = await job(); await ctx.db.update('Requests', b, { Date: pad(45).slice(0, 10), Time: pad(45).slice(11, 16) }); assert.equal(await ctx.impact.remind(), 0);
  // ຊົ່ວໂມງ
  assert.equal((await call('POST', '/me/certificates', { token: v.token })).status, 409); assert.equal((await call('POST', '/me/certificates', { token: h.token })).status, 403);
  assert.equal((await call('POST', `/requests/${a}/complete`, { token: v.token, body: { hours: 99 } })).status, 400);
  await ok('POST', `/requests/${a}/complete`, { token: v.token, body: { hours: 8 } }); await ok('POST', `/requests/${b}/complete`, { token: h.token, body: { hours: 1.5 } });
  assert.equal((await ok('GET', '/requests/' + a, { token: h.token })).hours, 8);
  await ok('POST', `/requests/${a}/rating`, { token: h.token, body: { stars: 4, hours: 2 } });
  await ok('POST', `/requests/${a}/rating`, { token: v.token, body: { stars: 5, hours: 12 } });
  let s = await ok('GET', '/me/service', { token: v.token }); assert.equal(s.hours, 3.5, 'ຜູ້ຂໍແກ້ໄດ້ ອາສາສະໝັກແກ້ຫຼັງບໍ່ໄດ້'); assert.ok(s.jobs.every((j) => j.confirmed));
  // ໃບຢັ້ງຢືນ
  await ok('POST', '/me/certificates', { token: v.token }); assert.equal((await call('POST', '/me/certificates', { token: v.token })).status, 409);
  const c = (await ok('GET', '/admin/certificates', { token }))[0]; assert.equal(c.list.length, 2); await ok('PATCH', '/admin/service/' + c.list[0].id, { token, body: { hours: 3 } });
  await ok('POST', '/admin/certificates/' + c.id, { token, body: { status: 'Issued' } }); s = await ok('GET', '/me/service', { token: v.token }); const cert = s.certificates[0]; assert.equal(s.canRequest, false); assert.equal(cert.jobs, 2);
  const pub = await ok('GET', '/certificates/' + cert.code.toLowerCase()); assert.equal(pub.name, 'ທ້າວ cvol'); assert.ok(!('id' in pub) && !JSON.stringify(pub).includes('020')); assert.equal((await call('GET', '/certificates/AAAAAAAAAA')).status, 404);
  // ລາຍງານ
  const m = (await ok('GET', '/admin/monthly', { token })).report; assert.equal(m.requests - before.requests, 2); assert.equal(m.completed - before.completed, 2); assert.equal(m.helped - before.helped, 1); assert.equal(m.newVolunteers - before.newVolunteers, 1); assert.equal((await call('GET', '/admin/monthly?month=x', { token })).status, 400);
  await ok('POST', '/admin/certificates/' + c.id, { token, body: { status: 'Revoked' } }); assert.equal((await call('GET', '/certificates/' + cert.code)).status, 404);
  assert.equal((await ok('GET', '/me/service', { token: v.token })).canRequest, true);
  // ກູ້ຄືນສະມາຊິກ: ຊົ່ວໂມງກັບມານຳ
  await ok('DELETE', '/admin/members/' + v.user.id, { token }); assert.equal((await ok('GET', '/admin/monthly', { token })).report.completed, m.completed);
  const bk = (await ok('GET', '/admin/backups', { token }))[0]; await ok('POST', `/admin/backups/${bk.id}/members/${v.user.id}`, { token });
  const v2 = await ok('POST', '/auth/login', { body: { username: 'cvol', password: 'password9' } }); assert.equal((await ok('GET', '/me/service', { token: v2.token })).jobs.length, 2);
});
test('ອົງກອນ: 1 ບັນຊີ, ປະກາດ, ສະໝັກເຂົ້າຮ່ວມ', async () => {
  const { token } = await ok('POST', '/admin/login', { body: { username: 'boss', password: 'super-secret' } });
  const b = { username: 'org1', password: 'password9', fullName: 'ຜູ້ຕາງໜ້າ', phone: '02066665555', acceptPolicy: true, document: ID.document, accountType: 'CSO', orgName: 'ສະມາຄົມ ກ ຂ', province: 'VT' };
  assert.equal((await call('POST', '/auth/register', { body: { ...b, orgName: 'ສະມາຄົມ' } })).status, 400); assert.equal((await call('POST', '/auth/register', { body: { ...b, document: '' } })).status, 400);
  const o = await ok('POST', '/auth/register', { body: b }); assert.equal(o.user.userType, 'Org'); assert.equal(o.user.documentType, 'ໃບອະນຸຍາດອົງກອນ');
  assert.equal((await call('POST', '/auth/register', { body: { ...b, username: 'org2', phone: '02066665554', orgName: ' ກຂ ' } })).body.error.code, 'org_taken');
  await ok('POST', '/auth/register', { body: { ...b, ...ID, accountType: 'Person', userType: 'Helper', username: 'rep1', age: 40, gender: 'ຍິງ' } });      // ເບີດຽວກັບອົງກອນ ແຕ່ເປັນບັນຊີສ່ວນຕົວ
  assert.equal((await call('POST', '/requests', { token: o.token, body: newReq() })).status, 403); assert.equal((await call('PATCH', '/admin/members/' + o.user.id, { token, body: { userType: 'Volunteer' } })).status, 400);
  const day = (n) => ctx.now(new Date(Date.now() + n * 86400000)).slice(0, 10), body = { kind: 'Training', title: 'ຝຶກອົບຮົມ', content: 'ເນື້ອຫາ', phone: '02066665555', startDate: day(1), startTime: '09:00', seats: 1 };
  assert.equal((await call('POST', '/notices', { token: o.token, body })).body.error.code, 'unverified');
  await ok('POST', `/admin/members/${o.user.id}/verify`, { token, body: { status: 'Verified' } });
  const v = await signup('jvol', 'Volunteer'), h = await signup('jhelp', 'Helper'); assert.equal((await call('POST', '/notices', { token: v.token, body })).status, 403);
  // ໄຟລ໌ແນບ
  const pdf = Buffer.concat([Buffer.from('%PDF-1.7\n'), crypto.randomBytes(900 * 1024)]), f = await ok('POST', '/me/files?name=' + encodeURIComponent('ແຜນ ງານ.pdf'), { token: o.token, raw: pdf });
  for (const bad of ['MZ evil', '<html>', 'PK\x03\x04[Content_Types].xml word/vbaProject.bin']) assert.equal((await call('POST', '/me/files?name=x.docx', { token: o.token, raw: Buffer.from(bad) })).status, 400);
  assert.equal((await call('POST', '/me/files?name=x.pdf', { token: v.token, raw: pdf })).status, 404);
  const res = await fetch(base + f.url); assert.match(res.headers.get('content-disposition'), /^attachment;.*UTF-8''%E0/); assert.deepEqual(Buffer.from(await res.arrayBuffer()), pdf);
  const img = (await ok('POST', '/me/uploads', { token: o.token, raw: PNG })).url, theirs = (await ok('POST', '/me/uploads', { token: v.token, raw: PNG })).url;
  for (const w of [{ kind: 'X' }, { title: '' }, { phone: '' }, { startDate: '2020-01-01' }, { endDate: '2020-01-01' }, { images: [theirs] }, { mapUrl: 'javascript:1' }, { files: [{ url: '/files/x', name: 'a' }] }]) assert.equal((await call('POST', '/notices', { token: o.token, body: { ...body, ...w } })).status, 400, JSON.stringify(w));
  sent.length = 0; const n = await ok('POST', '/notices', { token: o.token, body: { ...body, images: [img], files: [f], mapUrl: 'https://maps.app.goo.gl/x' } });
  assert.ok(sent.find((s) => s.to === 'helpers').ids.includes(h.user.id)); sent.length = 0; const n2 = await ok('POST', '/notices', { token: o.token, body: { ...body, kind: 'Support', seats: '' } }); assert.ok(!sent.some((s) => s.to === 'helpers'), 'ແຈ້ງເຕືອນມື້ລະເທື່ອ');
  // ຄົນນອກເບິ່ງໄດ້, ສະໝັກ, ທີ່ນັ່ງ
  const pub = await ok('GET', '/notices/' + n.id); assert.equal(pub.org.name, 'ສະມາຄົມ ກ ຂ'); assert.equal(pub.files[0].name, 'ແຜນ ງານ.pdf'); assert.equal((await ok('GET', '/notices')).length, 2);
  assert.equal((await call('POST', `/notices/${n.id}/join`, { body: {} })).status, 401);
  const rs = await Promise.all([v, h].map((x) => call('POST', `/notices/${n.id}/join`, { token: x.token, body: { message: 'ໃຊ້ລໍ້ເລື່ອນ' } }))); assert.deepEqual(rs.map((r) => r.status).sort(), [200, 409]);
  const win = rs[0].status === 200 ? v : h, lose = win === v ? h : v;
  assert.equal((await call('GET', `/notices/${n.id}/attendees`, { token: lose.token })).status, 403); const at = await ok('GET', `/notices/${n.id}/attendees`, { token: o.token }); assert.equal(at[0].message, 'ໃຊ້ລໍ້ເລື່ອນ');
  assert.equal((await ok('GET', '/me/notices', { token: win.token })).length, 1);
  sent.length = 0; await ctx.notices.remind(); await ctx.notices.remind(); assert.equal(sent.filter((s) => s.to === win.user.id).length, ctx.now().slice(11, 16) >= '09:00' ? 1 : 0);
  sent.length = 0; await ok('PUT', '/notices/' + n.id, { token: o.token, body: { ...body, place: 'ບ່ອນໃໝ່', images: [], files: [f] } }); assert.ok(sent.some((s) => s.to === win.user.id)); assert.equal((await fetch(base + img)).status, 404);
  // ລາຍງານ ແລະ ຜູ້ດູແລ
  await ok('POST', `/notices/${n2.id}/report`, { token: v.token, body: { reason: 'ຂໍເງິນ ຫຼື ຫຼອກລວງ', detail: 'x' } }); assert.equal((await ok('GET', '/admin/reports', { token })).find((r) => r.noticeId === n2.id).target.name, 'ສະມາຄົມ ກ ຂ');
  await ok('PATCH', '/admin/notices/' + n2.id, { token, body: { hidden: true, note: 'ກວດ' } }); assert.equal((await call('GET', '/notices/' + n2.id)).status, 404); assert.equal((await call('POST', `/notices/${n2.id}/open`, { token: o.token, body: { open: true } })).status, 403);
  // ປ່ຽນຊື່ = ກວດຄືນ, ປະກາດຖືກເຊື່ອງຊົ່ວຄາວ
  assert.equal((await ok('PATCH', '/me', { token: o.token, body: { orgName: 'ສະມາຄົມ ຄ' } })).documentStatus, ''); assert.equal((await ok('GET', '/notices')).length, 0);
  // ລຶບ ແລະ ກູ້ຄືນ
  await ok('DELETE', '/admin/members/' + o.user.id, { token }); assert.equal((await ctx.db.all('Joins')).length, 0); assert.equal((await fetch(base + f.url)).status, 404);
  const bk = (await ok('GET', '/admin/backups', { token }))[0]; await ok('POST', `/admin/backups/${bk.id}/members/${o.user.id}`, { token }); const back = (await ctx.db.find('Notices', n.id)); assert.equal(back.Files, '[]'); assert.equal((await ctx.db.all('Joins')).length, 1);
});
test('ລະດັບປະເທດ: ຈັບຄູ່ຕາມແຂວງ ແລະ ຜູ້ດູແລແຂວງ', async () => {
  const { token } = await ok('POST', '/admin/login', { body: { username: 'boss', password: 'super-secret' } }), setP = (u, Province) => ctx.db.update('Users', u.user.id, { Province });
  const h = await signup('phelp', 'Helper'), vt = await signup('pvt', 'Volunteer'), lp = await signup('plp', 'Volunteer'); await setP(h, 'LP'); await setP(lp, 'LP');
  assert.equal((await call('PATCH', '/me', { token: h.token, body: { province: 'ZZ' } })).status, 400);
  sent.length = 0; const r = await ok('POST', '/requests', { token: h.token, body: newReq({ mode: 'Offline', district: 'ນານ' }) }); assert.equal(r.province, 'LP');
  let ids = sent.find((s) => s.to === 'helpers').ids; assert.ok(ids.includes(lp.user.id) && !ids.includes(vt.user.id));
  sent.length = 0; await ok('POST', '/requests', { token: h.token, body: newReq({ mode: 'Online' }) }); ids = sent.find((s) => s.to === 'helpers').ids; assert.ok(ids.includes(vt.user.id));
  sent.length = 0; await ok('POST', '/requests', { token: h.token, body: newReq({ mode: 'Offline', province: 'AT' }) }); assert.ok(sent.find((s) => s.to === 'helpers').ids.includes(vt.user.id), 'ແຂວງບໍ່ມີອາສາ: ແຈ້ງທົ່ວປະເທດ');
  const seen = await ok('GET', '/requests/pending', { token: vt.token }); assert.equal(seen.find((x) => x.id === r.id).near, false);
  // ຜູ້ດູແລແຂວງ
  assert.equal((await call('POST', '/admin/staff', { token, body: { username: 'boss', name: 'x', province: 'LP' } })).status, 409);
  const s = await ok('POST', '/admin/staff', { token, body: { username: 'lpadmin', name: 'ທ້າວ ຫຼວງ', province: 'LP' } }); assert.equal(s.password.length, 10);
  const st = (await ok('POST', '/admin/login', { body: { username: 'LPadmin', password: s.password } })).token, A = (m, p, body) => call(m, '/admin' + p, { token: st, ...(body && { body }) });
  assert.deepEqual((await A('GET', '/me')).body, { root: false, name: 'ທ້າວ ຫຼວງ', province: 'LP' });
  const list = (await A('GET', '/members')).body; assert.ok(list.rows.length === 2 && list.rows.every((m) => m.province === 'LP')); assert.equal((await A('GET', '/members?province=VT')).body.total, 0);
  assert.ok((await A('GET', '/requests')).body.rows.every((x) => x.province === 'LP'));
  for (const [m, p, b] of [['GET', '/staff'], ['POST', '/staff', {}], ['GET', '/backups'], ['PUT', '/settings', {}], ['GET', '/export/members'], ['GET', '/audit'], ['DELETE', '/members/' + h.user.id], ['POST', '/posts', {}], ['POST', '/uploads'], ['GET', '/Members'],
    ['PATCH', '/members/' + vt.user.id, { status: 'Suspended' }], ['POST', `/members/${vt.user.id}/password`, {}], ['GET', `/members/${vt.user.id}/document`], ['POST', `/members/${vt.user.id}/verify`, { status: 'Verified' }], ['GET', '/members/999999/document']]) assert.equal((await A(m, p, b)).status, 403, m + p);
  assert.equal((await A('POST', `/members/${lp.user.id}/verify`, { status: 'Rejected', note: 'ມົວ' })).status, 200); assert.equal((await ok('GET', '/admin/audit', { token }))[0].actor, 'ທ້າວ ຫຼວງ (ຫຼວງພະບາງ)');
  assert.equal((await A('GET', '/monthly?province=VT')).body.province, 'LP'); assert.equal((await A('GET', '/monthly')).body.report.requests, 2);
  const nat = await ok('GET', '/admin/monthly', { token }); assert.equal(nat.provinces.find((x) => x.code === 'LP').staff, 1); assert.ok(nat.provinces.length >= 18);
  assert.equal((await A('POST', '/me/password', { current: 'x', next: 'newpassword1' })).status, 400); const st2 = (await A('POST', '/me/password', { current: s.password, next: 'newpassword1' })).body.token;
  assert.equal((await A('GET', '/me')).status, 401, 'ລະຫັດປ່ຽນ: token ເກົ່າໃຊ້ບໍ່ໄດ້'); assert.equal((await call('GET', '/admin/me', { token: st2 })).status, 200);
  await ok('PATCH', '/admin/staff/' + (await ok('GET', '/admin/staff', { token }))[0].id, { token, body: { active: false } }); assert.equal((await call('GET', '/admin/me', { token: st2 })).status, 401);
  assert.equal((await call('GET', '/admin/me', { token: h.token })).status, 401);
});
test('ໃສ່ລະຫັດຜິດຫຼາຍເທື່ອຖືກລັອກ', async () => {
  for (let i = 0; i < 10; i++) await call('POST', '/auth/login', { body: { username: 'vol1', password: 'x' } });
  assert.equal((await call('POST', '/auth/login', { body: { username: 'vol1', password: 'password9' } })).status, 429);
});
test('ອັບເດດທັນທີ (SSE)', async () => {
  const h = await signup('live1', 'Helper'), v = await signup('live2', 'Volunteer');
  const res = await fetch(base + '/api/events', { headers: { authorization: 'Bearer ' + v.token } });
  const rd = res.body.getReader(), dec = new TextDecoder(); let got = '';
  await ok('POST', '/requests', { token: h.token, body: newReq({ topic: 'ດ່ວນ' }) });
  while (!got.includes('ດ່ວນ')) got += dec.decode((await rd.read()).value, { stream: true });
  assert.match(got, /"sound":true/); await rd.cancel();
});
test('ອ່ານ Firestore ໜ້ອຍ: ໃຊ້ cache', async () => {
  const v = await signup('cachey', 'Volunteer'); await ok('GET', '/requests/pending', { token: v.token });
  const n = fs.calls.runQuery; for (let i = 0; i < 20; i++) await ok('GET', '/requests/pending', { token: v.token });
  assert.equal(fs.calls.runQuery, n);
});
test('ຍ້າຍໄຟລ໌ຈາກ Google Drive', async () => {
  await ctx.db.update('Users', 1, { PhotoURL: 'https://drive.google.com/uc?id=1AbCdEfGhIjKlMn' });
  await ctx.db.update('Users', 2, { PhotoURL: 'https://drive.google.com/uc?id=broken0000000' });
  const r = await ctx.content.migrateDrive(async (u) => (u.includes('1AbC') ? new Response(PNG) : new Response('<html>', { status: 200 })));
  assert.equal(r.moved, 1); assert.equal(r.failed.length, 1); assert.match((await ctx.db.find('Users', 1)).PhotoURL, /^\/files\//);
});
test('Web Push: ສົ່ງແບບເຂົ້າລະຫັດ, ລຶບອຸປະກອນທີ່ໝົດອາຍຸ, ກັນ SSRF', async () => {
  const { createPush, vapidFrom } = await import('../src/lib/push.js');
  const e = crypto.createECDH('prime256v1'); e.generateKeys();
  const keys = { p256dh: e.getPublicKey().toString('base64url'), auth: crypto.randomBytes(16).toString('base64url') };
  const wp = await import('web-push'); let detail;
  const push = createPush({ ...ctx, auth: null, sendWeb: async (s, p, o) => { detail = wp.generateRequestDetails(s, p, o); throw Object.assign(new Error('gone'), { statusCode: 410 }); } });
  assert.deepEqual(vapidFrom('a'), vapidFrom('a'));
  const me = await ctx.db.find('Users', 1);
  await assert.rejects(push.register(me, { subscription: { endpoint: 'https://169.254.169.254/x', keys } }));
  await push.register(me, { subscription: { endpoint: 'https://fcm.googleapis.com/fcm/send/abc', keys } });
  assert.equal(JSON.parse((await ctx.db.find('Users', 1)).WebPush).length, 1);
  await push.toUser(1, { title: 't', body: 'b', path: '#/', type: 'x' });
  assert.match(detail.headers.Authorization, /vapid t=/);
  assert.equal((await ctx.db.find('Users', 1)).WebPush, '[]');
});
test('ເບີໂທ ແລະ ລິ້ງ', () => {
  for (const x of ['020 5555 1234', '2055551234', '+856 20 5555 1234', '00856 2055551234', '8562055551234']) assert.equal(intlPhone(x), '8562055551234');
  assert.equal(httpUrl('javascript:alert(1)'), ''); assert.equal(imageUrl('https://drive.google.com/uc?id=1234567890abc').includes('thumbnail'), true); assert.equal(imageUrl('javascript:1'), '');
});
test('ທາງ Supabase: ເຊື່ອ IP ສະເພາະເມື່ອກຸນແຈຖືກ ແລະ ຊຸດໜ້າຈໍສຳລັບ Android', async () => {
  ctx.gatewayKey = 'k'.repeat(64);
  const n = (ip) => ctx.limiter.count('anon:' + ip), hit = (key, ip) => fetch(base + '/api/config', { headers: { 'x-houseasa-gateway': key, 'x-houseasa-ip': ip } });
  await hit('k'.repeat(64), '9.9.9.1'); assert.equal(n('9.9.9.1'), 1);
  await hit('x'.repeat(64), '9.9.9.2'); await hit('', '9.9.9.2'); assert.equal(n('9.9.9.2'), 0);
  ctx.gatewayKey = ''; await hit('', '9.9.9.3'); assert.equal(n('9.9.9.3'), 0);
  const r = await fetch(base + '/ui.json'), ui = await r.json();
  assert.match(ui.files['/'], /<title>/); assert.ok(ui.files['/admin'] && ui.files['/js/route.js'] && ui.files['/css/app.css']); assert.match(ui.headers['Content-Security-Policy'], /connect-src 'self' https:\/\/[a-z]+\.supabase\.co/);
  assert.equal((await fetch(base + '/ui.json?have=' + ui.hash)).status, 204);
});
test('Firebase Hosting: ເອົາຂຶ້ນສະເພາະເມື່ອປ່ຽນ ແລະ ໜ້າແນະນຳ 2 ບ່ອນຄືກັນ', async () => {
  const { publishSite } = await import('../src/lib/hosting.js'), fs = await import('node:fs/promises'), dir = new URL('../public', import.meta.url).pathname;
  const calls = [], live = []; let labels, config, uploads = 0;
  const fetchImpl = async (url, o) => {
    calls.push(o.method + ' ' + url.replace(/^https:\/\/[^/]+\//, '')); const j = (x, status = 200) => new Response(JSON.stringify(x), { status }); assert.equal(o.headers.authorization, 'Bearer t');
    if (o.method === 'GET') return live.length ? j({ releases: [{ version: { labels } }] }) : j({ error: 'none' }, 404);
    if (url.endsWith('/versions')) { ({ labels, config } = JSON.parse(o.body)); return j({ name: 'sites/p/versions/1' }); }
    if (url.endsWith(':populateFiles')) { const f = JSON.parse(o.body).files; assert.ok(f['/index.html'] && f['/js/route.js'] && f['/info/index.html'] && f['/sw.js']); return j({ uploadRequiredHashes: Object.values(f).slice(0, 2), uploadUrl: 'https://up.example/x' }); }
    if (url.startsWith('https://up.example/')) { uploads++; return new Response(''); }
    if (url.includes('/releases?')) live.push(1);
    return j({});
  };
  const go = (x = 'a') => publishSite({ project: 'p', extra: { '/config.json': x }, auth: { token: async () => 't' }, dir, headers: { 'Content-Security-Policy': 'x' }, fetchImpl });
  assert.equal((await go()).changed, true); assert.equal(uploads, 2); assert.ok(calls.includes('POST v1beta1/projects/p/sites?siteId=p')); assert.equal(config.headers[0].headers['Content-Security-Policy'], 'x');
  const n = calls.length; assert.equal((await go()).changed, false); assert.equal(calls.length, n + 1); assert.equal((await go('b')).changed, true);
  for (const f of ['index.html', 'style.css', 'wake.js']) assert.equal(await fs.readFile(dir + '/info/' + f, 'utf8'), await fs.readFile(dir + '/../site/' + f, 'utf8'));
});
test('ໜ້າຈໍເກັບໄວ້ໃນເຄື່ອງ: ຊື່ບ່ອນເກັບປ່ຽນຕາມລຸ້ນ ແລະ ໄຟລ໌ຄົບ', async () => {
  const root = base.replace(/\/api$/, ''), sw = await (await fetch(root + '/sw.js')).text(), ui = await (await fetch(root + '/ui.json')).json();
  assert.ok(sw.includes(`'houseasa-${ui.hash}'`) && !sw.includes('houseasa-dev'));
  const shell = new Function('return ' + sw.match(/const SHELL = (\[[\s\S]*?\]);/)[1])();
  for (const u of shell) { const r = await fetch(root + u, { redirect: 'manual' }); assert.equal(r.status, 200, u); assert.equal(r.headers.get('x-app'), 'houseasa', u); }
  // ທຸກໄຟລ໌ທີ່ app.js ໃຊ້ ຕ້ອງຢູ່ໃນຊຸດ ແລະ ໂຫຼດລ່ວງໜ້າ
  const need = new Set(), walk = (f) => { if (need.has(f)) return; need.add(f); for (const m of ui.files[f].matchAll(/from '\.\/([\w.]+)'/g)) walk('/js/' + m[1]); }; walk('/js/app.js');
  for (const f of need) { assert.ok(shell.includes(f), f); assert.ok(ui.files['/'].includes(`modulepreload" href="${f}"`), f); }
  const c = await (await fetch(root + '/config.json')).json(); assert.ok(c.settings && c.vapidKey); assert.equal(c.stats, undefined);
});
test('ກວດເຄືອຂ່າຍ', async () => {
  await ok('POST', '/nettest', { body: { r: { supabase: 120, webapp: 0, bad: 5 }, app: true } });
  assert.equal((await call('POST', '/nettest', { body: { r: 'x' } })).status, 400);
});
test('CORS ສະເພາະເວັບຂອງເຮົາ', async () => {
  const o = (origin) => fetch(base + '/api/config', { method: 'OPTIONS', headers: { origin } });
  assert.equal((await o('https://house-asa.web.app')).headers.get('access-control-allow-origin'), 'https://house-asa.web.app');
  assert.equal((await o('https://evil.example')).headers.get('access-control-allow-origin'), null);
});
