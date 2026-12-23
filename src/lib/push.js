// ແຈ້ງເຕືອນ: ແອັບ Android ຜ່ານ FCM, browser ຜ່ານມາດຕະຖານ Web Push (ບໍ່ຕ້ອງຕັ້ງຄ່າ Firebase ຝັ່ງເວັບ)
import crypto from 'node:crypto';
import * as webpush from 'web-push';
import { parseList, same } from './util.js';
import { bad } from './errors.js';

const FCM_SCOPE = 'https://www.googleapis.com/auth/firebase.messaging';
const MAX_DEVICES = 6;
const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /^updates\.push\.services\.mozilla\.com$/, /\.push\.apple\.com$/, /\.notify\.windows\.com$/];

/** ກຸນແຈ VAPID ສ້າງຈາກຄວາມລັບຂອງເຊີບເວີ ຈຶ່ງຄົງທີ່ ແລະ ບໍ່ຕ້ອງຕັ້ງຄ່າ */
export function vapidFrom(secret) {
  for (let i = 0; ; i++) {
    const priv = crypto.createHmac('sha256', secret).update('houseasa-vapid-' + i).digest();
    try {
      const e = crypto.createECDH('prime256v1'); e.setPrivateKey(priv);
      return { publicKey: e.getPublicKey().toString('base64url'), privateKey: priv.toString('base64url') };
    } catch { /* ຄ່ານອກຂອບເຂດ (ໂອກາດໜ້ອຍຫຼາຍ): ລອງຕໍ່ */ }
  }
}

/** ກວດຂໍ້ມູນອຸປະກອນທີ່ browser ຫຼື ແອັບສົ່ງມາ */
function parseDevice(body) {
  if (body?.type === 'fcm') {
    const value = String(body.token || '');
    if (!/^[\w:.-]{20,500}$/.test(value)) throw bad('token ບໍ່ຖືກຕ້ອງ');
    return { col: 'FcmTokens', value, match: (x) => x === value };
  }
  const s = body?.subscription; let host = '';
  try { const u = new URL(s.endpoint); if (u.protocol === 'https:') host = u.hostname; } catch { /* ກວດລຸ່ມນີ້ */ }
  if (!PUSH_HOSTS.some((r) => r.test(host)) || !s?.keys?.p256dh || !s?.keys?.auth || String(s.endpoint).length > 1000) throw bad('ຂໍ້ມູນການແຈ້ງເຕືອນບໍ່ຖືກຕ້ອງ');
  const value = { endpoint: s.endpoint, keys: { p256dh: String(s.keys.p256dh).slice(0, 200), auth: String(s.keys.auth).slice(0, 100) } };
  return { col: 'WebPush', value, match: (x) => x.endpoint === value.endpoint };
}
const deviceKey = (b) => crypto.createHash('sha256').update(String(b?.type === 'fcm' ? b.token : b?.endpoint || b?.subscription?.endpoint)).digest('hex').slice(0, 32);

export function createPush({ cfg, db, auth, log, fetchImpl = fetch, sendWeb = webpush.sendNotification }) {
  const vapid = vapidFrom(cfg.tokenSecret);
  const subject = cfg.contactEmail ? 'mailto:' + cfg.contactEmail : (cfg.publicUrl.startsWith('https://') ? cfg.publicUrl : 'mailto:admin@houseasa.org');
  const link = (path) => (cfg.publicUrl ? cfg.publicUrl + '/' + path : '');

  async function toAndroid(token, msg) {
    if (!auth) return 'skip';
    const data = Object.fromEntries(Object.entries({ type: msg.type, url: link(msg.path) }).map(([k, v]) => [k, String(v ?? '')]));
    const res = await fetchImpl(`https://fcm.googleapis.com/v1/projects/${cfg.projectId}/messages:send`, {
      method: 'POST', signal: AbortSignal.timeout(15000),
      headers: { 'content-type': 'application/json', authorization: 'Bearer ' + await auth.token(FCM_SCOPE) },
      body: JSON.stringify({ message: {
        token, data, notification: { title: msg.title, body: msg.body },
        android: { priority: 'HIGH', notification: { channel_id: 'jobs', default_sound: true } }
      } })
    });
    if (res.ok) return 'ok';
    const t = await res.text();
    if (res.status === 404 || /UNREGISTERED|not a valid FCM registration token/i.test(t)) return 'gone';
    throw new Error('FCM ' + res.status + ' ' + t.slice(0, 200));
  }
  async function toWeb(sub, msg) {
    try {
      await sendWeb(sub, JSON.stringify({ title: msg.title, body: msg.body, path: msg.path, tag: msg.type, admin: msg.admin }), {
        vapidDetails: { subject, ...vapid }, TTL: 6 * 3600, urgency: 'high', timeout: 15000
      });
      return 'ok';
    } catch (e) { if (e.statusCode === 404 || e.statusCode === 410) return 'gone'; throw e; }
  }
  async function deliver(user, msg) {
    const jobs = [
      ...parseList(user.FcmTokens).map((t) => [() => toAndroid(t, msg), 'FcmTokens', (x) => x === t]),
      ...parseList(user.WebPush).map((s) => [() => toWeb(s, msg), 'WebPush', (x) => x.endpoint === s.endpoint])
    ];
    await Promise.all(jobs.map(async ([send, col, match]) => {
      try { if (await send() === 'gone') await drop(user.ID, col, match); } catch (e) { log.warn('push', e.message); }
    }));
  }
  const drop = (uid, col, match) => db.update('Users', uid, (u) => {
    const cur = parseList(u[col]), next = cur.filter((x) => !match(x));
    return next.length === cur.length ? null : { [col]: JSON.stringify(next) };
  });
  async function sendAll(filter, msg) {
    try {
      const users = (await db.all('Users')).filter((u) => u.Status !== 'Suspended' && u.Status !== 'Deleted' && filter(u));
      for (let i = 0; i < users.length; i += 20) await Promise.all(users.slice(i, i + 20).map((u) => deliver(u, msg)));
    } catch (e) { log.warn('push', e.message); }
  }

  return {
    vapidPublicKey: vapid.publicKey,
    toUser: (id, msg) => sendAll((u) => same(u.ID, id), msg),
    /** ids = ອາສາສະໝັກທີ່ຮັບວຽກໄດ້ */
    toUsers: (ids, msg) => { const set = new Set([...ids].map(String)); return sendAll((u) => set.has(String(u.ID)), msg); },
    toEveryone: (msg) => sendAll(() => true, msg),
    async register(user, body) {
      const { col, value, match } = parseDevice(body);
      // ອຸປະກອນດຽວເປັນຂອງບັນຊີດຽວ: ຖ້າປ່ຽນບັນຊີໃນເຄື່ອງເກົ່າ ຕ້ອງບໍ່ໃຫ້ບັນຊີກ່ອນໄດ້ຮັບແຈ້ງເຕືອນ
      for (const u of await db.all('Users')) if (!same(u.ID, user.ID) && parseList(u[col]).some(match)) await drop(u.ID, col, match);
      await db.update('Users', user.ID, (u) => {
        const cur = parseList(u[col]);
        return cur.some(match) ? null : { [col]: JSON.stringify([...cur, value].slice(-MAX_DEVICES)) };
      });
    },
    // ---------- ອຸປະກອນຂອງຜູ້ດູແລ. fp ປ່ຽນເມື່ອປ່ຽນລະຫັດຜູ້ດູແລ: ອຸປະກອນເກົ່າຈະບໍ່ໄດ້ຮັບອີກ ----------
    async addAdmin(body, fp) {
      const { value } = parseDevice(body), id = deviceKey(body), rec = { ID: id, Device: JSON.stringify(value), Fp: fp };
      if (await db.find('AdminDevices', id)) await db.update('AdminDevices', id, rec); else await db.insert('AdminDevices', rec, { id });
    },
    removeAdmin: (body) => db.remove('AdminDevices', deviceKey(body)),
    hasAdmin: async (body, fp) => (await db.find('AdminDevices', deviceKey(body)))?.Fp === fp,
    async toAdmin(msg, fp) {
      await Promise.all((await db.all('AdminDevices')).filter((d) => d.Fp === fp).map(async (d) => {
        const v = JSON.parse(d.Device);
        try { if (await (typeof v === 'string' ? toAndroid(v, msg) : toWeb(v, { ...msg, admin: true })) === 'gone') await db.remove('AdminDevices', d.ID); } catch (e) { log.warn('push', e.message); }
      }));
    },
    unregister: (user, body) => (body?.type === 'fcm'
      ? drop(user.ID, 'FcmTokens', (x) => x === body.token)
      : drop(user.ID, 'WebPush', (x) => x.endpoint === body?.endpoint))
  };
}
