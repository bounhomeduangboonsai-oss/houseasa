// ລະຫັດຜ່ານ, token ແລະ ການຈຳກັດຈຳນວນຄັ້ງ
import crypto from 'node:crypto';
import { promisify } from 'node:util';

const scrypt = promisify(crypto.scrypt);
const N = 16384, R = 8, P = 1;

export const safeEqual = (a, b) => {
  const h = (s) => crypto.createHash('sha256').update(String(s)).digest();
  return crypto.timingSafeEqual(h(a), h(b));
};
const hmac = (key, data) => crypto.createHmac('sha256', key).update(data).digest();

export async function hashPassword(plain) {
  const salt = crypto.randomBytes(16);
  const key = await scrypt(String(plain).normalize('NFC'), salt, 32, { N, r: R, p: P });
  return `s2$${N}$${salt.toString('base64url')}$${key.toString('base64url')}`;
}

/** ຮູບແບບເກົ່າຂອງ Apps Script: v1$<ຮອບ>$<salt>$<hash> (HMAC-SHA256 + pepper) */
export function legacyDigest(plain, salt, iter, pepper) {
  let sig = hmac(pepper, salt + ':' + plain);
  for (let i = 1; i < iter; i++) sig = hmac(pepper, sig);
  return sig.toString('base64url');
}

/** ຄືນ {ok, upgrade}. upgrade = ຄວນປ່ຽນເປັນ hash ແບບໃໝ່ຫຼັງເຂົ້າລະບົບສຳເລັດ */
export async function verifyPassword(plain, stored, pepper) {
  stored = String(stored ?? '').trim();
  if (!stored) return { ok: false };
  const p = stored.split('$');
  if (p[0] === 's2' && p.length === 4) {
    const key = await scrypt(String(plain).normalize('NFC'), Buffer.from(p[2], 'base64url'), 32, { N: Number(p[1]), r: R, p: P });
    return { ok: safeEqual(key.toString('base64url'), p[3]), upgrade: false };
  }
  if (/^v1\$\d+\$[0-9a-f]{32}\$[A-Za-z0-9_-]+$/.test(stored)) {
    if (!pepper) { const e = new Error('ຂາດ PASSWORD_PEPPER'); e.code = 'NO_PEPPER'; throw e; }
    return { ok: safeEqual(legacyDigest(plain, p[2], Math.min(Number(p[1]), 100000), pepper), p[3]), upgrade: true };
  }
  return { ok: safeEqual(plain, stored), upgrade: true };        // ລະຫັດເກົ່າຫຼາຍທີ່ຍັງບໍ່ໄດ້ hash
}

export function createTokens(secret) {
  const sign = (body) => hmac(secret, body).toString('base64url');
  const issue = (payload) => { const b = Buffer.from(JSON.stringify(payload)).toString('base64url'); return b + '.' + sign(b); };
  const read = (token) => {
    const [b, s, extra] = String(token || '').split('.');
    if (!b || !s || extra !== undefined || !safeEqual(sign(b), s)) return null;
    try { const p = JSON.parse(Buffer.from(b, 'base64url').toString('utf8')); return p.exp > Date.now() ? p : null; } catch { return null; }
  };
  const fingerprint = (stored) => hmac(secret, 'pw|' + String(stored ?? '')).toString('base64url').slice(0, 16);
  return { issue, read, fingerprint };
}

/** ນັບຈຳນວນຄັ້ງຕໍ່ key ພາຍໃນຊ່ວງເວລາ */
export class Limiter {
  constructor() { this.m = new Map(); this.timer = setInterval(() => this.sweep(), 60000); this.timer.unref(); }
  sweep() { const now = Date.now(); for (const [k, v] of this.m) if (v.until <= now) this.m.delete(k); }
  count(key) { const v = this.m.get(key); return v && v.until > Date.now() ? v.n : 0; }
  hit(key, windowMs) {
    const v = this.m.get(key);
    if (v && v.until > Date.now()) return ++v.n;
    this.m.set(key, { n: 1, until: Date.now() + windowMs }); return 1;
  }
  reset(key) { this.m.delete(key); }
}

/** ເຂົ້າລະຫັດ AES-256-GCM ດ້ວຍກຸນແຈທີ່ສ້າງຈາກຄວາມລັບຂອງເຊີບເວີ (label ແຍກກຸນແຈແຕ່ລະວຽກ) */
export function sealer(secretText, label) {
  const secret = crypto.createHmac('sha256', secretText).update(label).digest();
  return {
    seal(b) { const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', secret, iv), e = Buffer.concat([c.update(b), c.final()]); return Buffer.concat([iv, c.getAuthTag(), e]); },
    open(b) { const d = crypto.createDecipheriv('aes-256-gcm', secret, b.subarray(0, 12)); d.setAuthTag(b.subarray(12, 28)); return Buffer.concat([d.update(b.subarray(28)), d.final()]); }
  };
}
