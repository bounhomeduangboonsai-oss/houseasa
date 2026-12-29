// ທົດສອບກັບ PostgreSQL ແທ້ (pglite) ໂດຍໃຊ້ supabase/schema.sql ອັນດຽວກັບທີ່ໃຊ້ຈິງ
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fsp from 'node:fs/promises';
import http from 'node:http';
import crypto from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { mockFirestore } from './mock-firestore.js';
import { loadConfig } from '../src/config.js';
import { openDatabase } from '../src/lib/migrate.js';
import { SupabaseBackend, keyHash } from '../src/lib/supabase.js';
import { ConflictError, FirestoreBackend } from '../src/lib/backends.js';
import { createContext } from '../src/context.js';

let pg, srv, url, fire; const logs = [], log = { info: (w, m) => logs.push(m) };
before(async () => {
  pg = new PGlite(); await pg.exec('create role anon; create role authenticated; create role service_role; grant usage on schema public to anon, authenticated;');
  const sql = await fsp.readFile(new URL('../supabase/schema.sql', import.meta.url), 'utf8'); await pg.exec(sql); await pg.exec(sql);        // ແລ່ນຊ້ຳໄດ້
  srv = http.createServer(async (req, res) => {                         // PostgREST ຈຳລອງ: ແລ່ນໃນນາມ role anon
    let b = ''; for await (const c of req) b += c; const fn = req.url.split('/').pop(), a = JSON.parse(b);
    try {
      const v = await pg.transaction(async (tx) => {
        await tx.query(`select set_config('request.headers', $1, true)`, [JSON.stringify(req.headers)]); await tx.exec('set local role anon');
        const k = Object.keys(a), cast = (x) => (x !== null && typeof x === 'object' ? '::jsonb' : typeof x === 'number' ? '::int' : '::text');
        return (await tx.query(`select public.${fn}(${k.map((x, i) => `${x} => $${i + 1}${cast(a[x])}`).join(', ')}) as v`, k.map((x) => (a[x] !== null && typeof a[x] === 'object' ? JSON.stringify(a[x]) : a[x])))).rows[0].v;
      });
      res.end(JSON.stringify(v === '' ? null : v));
    } catch (e) { res.writeHead(e.code === '42501' ? 401 : 400); res.end(JSON.stringify({ message: e.message })); }
  });
  await new Promise((r) => srv.listen(0, r)); url = 'http://127.0.0.1:' + srv.address().port; fire = await mockFirestore();
});
after(async () => { srv.closeAllConnections(); srv.close(); fire.close(); await pg.close(); });
const cfg = (x = {}) => loadConfig({ FIRESTORE_EMULATOR_HOST: fire.host, SUPABASE_URL: url, SUPABASE_PUBLISHABLE_KEY: 'pub', TOKEN_SECRET: 'x'.repeat(40), ADMIN_USER: 'boss', ADMIN_PASSWORD: 'super-secret', ...x });

test('ຍ້າຍຈາກ Firestore ຄົບທຸກແຖວ ແລະ ບໍ່ທັບຂອງໃໝ່', async () => {
  const c = cfg(), f = new FirestoreBackend({ projectId: 'emulator', emulator: fire.host }), img = crypto.randomBytes(600 * 1024);
  for (let i = 1; i <= 25; i++) fire.put('Users', String(i).padStart(10, '0'), { ID: i, FullName: 'ສະມາຊິກ "' + i + '"', Phone: '0201234' + i, Password: 'v1$x' });
  fire.put('Settings', 'WelcomeTitle', { Key: 'WelcomeTitle', Value: 'ສະບາຍດີ' }); fire.put('OldThing', 'a-b', { X: 1 });
  await f.create('Files', 'f'.repeat(24), { Mime: 'image/png', Parts: 1, Rate: 1.5, Ok: true, None: null, Data: img });
  const one = await openDatabase(c, null, log); assert.ok(one.backend instanceof FirestoreBackend, 'ຍັງບໍ່ລົງທະບຽນ: ໃຊ້ Firestore ຕໍ່'); assert.ok(logs.at(-1).endsWith(keyHash(c.supabase.key))); assert.ok(!logs.join().includes(c.supabase.key));
  await pg.query('insert into houseasa.keys(hash) values ($1)', [keyHash(c.supabase.key)]);
  await assert.rejects(openDatabase(cfg({ TOKEN_SECRET: 'y'.repeat(40) }), null, log), /ບໍ່ຮັບກຸນແຈ/);
  const two = await openDatabase(c, null, log); assert.ok(two.backend instanceof SupabaseBackend); assert.match(logs.at(-1), /28 ແຖວ/);
  assert.deepEqual((await two.backend.get('Files', 'f'.repeat(24))).rec, { Mime: 'image/png', Parts: 1, Rate: 1.5, Ok: true, None: '', Data: img }); assert.equal((await two.backend.list('Users')).length, 25);
  // ແຖວຕົກຄ້າງ: ເອົາຂອງໃໝ່ຈາກ Firestore ແຕ່ບໍ່ທັບແຖວທີ່ແກ້ໃນ Supabase ແລ້ວ
  const u1 = await two.backend.get('Users', '0000000001'); await two.backend.update('Users', '0000000001', { FullName: 'ໃໝ່ໃນ Supabase' }, u1.ver);
  for (const [i, n] of [[1, 'ເກົ່າ'], [2, 'ແກ້ທີຫຼັງ'], [26, 'ຄົນໃໝ່']]) { const id = String(i).padStart(10, '0'); fire.put('Users', id, { ID: i, FullName: n }); fire.docs.get('/Users/' + id).updateTime = new Date(Date.now() + 1000).toISOString(); }
  assert.equal(await two.catchUp(), 2); const names = Object.fromEntries((await two.backend.list('Users')).map((d) => [d.rec.ID, d.rec.FullName])); assert.equal(names[1], 'ໃໝ່ໃນ Supabase'); assert.equal(names[2], 'ແກ້ທີຫຼັງ'); assert.equal(names[26], 'ຄົນໃໝ່');
  const three = await openDatabase(c, null, log); assert.equal(three.catchUp, undefined, 'ຍ້າຍເທື່ອດຽວ');
});
test('ກຸນແຈຜິດ ຫຼື ບໍ່ມີກຸນແຈ: ອ່ານ ແລະ ຂຽນບໍ່ໄດ້', async () => {
  for (const key of ['', 'wrong', keyHash(cfg().supabase.key)]) {
    const b = new SupabaseBackend({ url, publishableKey: 'pub', key });
    for (const f of [() => b.list('Users'), () => b.get('Users', '0000000001'), () => b.create('Users', 'z', {}), () => b.update('Users', '0000000001', { A: 1 }), () => b.remove('Users', '0000000001'), () => b.import([]), () => b.finish('x')]) await assert.rejects(f(), /houseasa_denied/);
    assert.deepEqual(await b.state(), { ok: false, migrated: null, registered: true });
  }
  for (const q of ['select * from houseasa.docs', 'select * from houseasa.members', 'select * from houseasa.keys', 'select houseasa.guard()']) for (const r of ['anon', 'authenticated']) await assert.rejects(pg.transaction(async (tx) => { await tx.exec('set local role ' + r); await tx.query(q); }), /permission denied/);
});
test('ແອັບທັງລະບົບເທິງ Supabase', async () => {
  const c = cfg(), { backend } = await openDatabase(c, null, log), noop = async () => {}, ctx = createContext(c, { backend, push: { toUser: noop, toUsers: noop, toAdmin: noop, toEveryone: noop } });
  const a = await backend.create('T', 'x', { N: 1 }); await assert.rejects(backend.create('T', 'x', {}), ConflictError); await backend.update('T', 'x', { N: 2 }, a.ver); await assert.rejects(backend.update('T', 'x', { N: 3 }, a.ver), ConflictError); await assert.rejects(backend.update('T', 'nope', { N: 3 }), ConflictError);
  await Promise.all(Array.from({ length: 10 }, () => ctx.db.update('T', 'x', (r) => ({ N: r.N + 1 })))); assert.equal((await backend.get('T', 'x')).rec.N, 12);
  const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', reg = (username, userType, phone) => ctx.users.register({ username, password: 'password9', fullName: username, age: 30, gender: 'ຊາຍ', phone, userType, province: 'VT', helpModes: ['Online'], photo: png, document: png, documentType: 'ບັດປະຈຳຕົວ (ອັນເກົ່າ)', acceptPolicy: true }, '1');
  const h = await reg('sbhelper', 'Helper', '02055550001'), v = await reg('sbvol', 'Volunteer', '02055550002'); assert.ok(h.user.id > 26);
  await ctx.admin.verify(v.user.id, { status: 'Verified' }); const H = await ctx.db.find('Users', h.user.id), V = await ctx.db.find('Users', v.user.id);
  const voice = Buffer.concat([Buffer.from('1a45dfa3', 'hex'), crypto.randomBytes(1500 * 1024)]), day = ctx.now(new Date(Date.now() + 864e5)).slice(0, 10);
  const r = await ctx.requests.create(H, { fullName: 'x', age: 30, gender: 'ຊາຍ', mode: 'Online', voice: voice.toString('base64'), date: day, time: '10:00' }); assert.deepEqual((await ctx.requests.voice(V, r.id)).data, voice);
  await ctx.requests.accept(V, r.id); await ctx.chat.send(H, r.id, { text: 'ສະບາຍດີ' }); await ctx.requests.complete(V, r.id, { hours: 2 });
  const b = await ctx.backup.create('manual'); await ctx.users.erase(h.user.id); await ctx.backup.restoreMember(b.ID, h.user.id); ctx.db.clear(); assert.equal((await ctx.db.find('Users', h.user.id)).FullName, 'sbhelper');
  await Promise.all([...ctx.jobs]); const m = (await pg.query(`select * from houseasa.members where full_name = 'sbvol'`)).rows[0]; assert.equal(m.province, 'VT'); assert.ok(!JSON.stringify(m).includes('s2$'));
});
