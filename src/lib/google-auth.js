// ຂໍ OAuth2 access token ຂອງ Google ດ້ວຍ Service Account (JWT RS256)
import crypto from 'node:crypto';

const b64 = (o) => Buffer.from(typeof o === 'string' ? o : JSON.stringify(o)).toString('base64url');

export function createGoogleAuth(sa, fetchImpl = fetch) {
  const cache = new Map();
  const pending = new Map();
  async function fetchToken(scope) {
    const now = Math.floor(Date.now() / 1000);
    const body = b64({ alg: 'RS256', typ: 'JWT' }) + '.' + b64({
      iss: sa.clientEmail, scope, aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600
    });
    const sig = crypto.createSign('RSA-SHA256').update(body).sign(sa.privateKey).toString('base64url');
    const res = await fetchImpl('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: body + '.' + sig }),
      signal: AbortSignal.timeout(15000)
    });
    const j = await res.json().catch(() => ({}));
    if (!res.ok || !j.access_token) throw new Error('Google auth ບໍ່ສຳເລັດ (' + res.status + '): ' + (j.error_description || j.error || ''));
    cache.set(scope, { token: j.access_token, exp: Date.now() + ((j.expires_in || 3600) - 300) * 1000 });
    return j.access_token;
  }
  return {
    invalidate(scope) { cache.delete(scope); },
    async token(scope) {
      const hit = cache.get(scope);
      if (hit && hit.exp > Date.now()) return hit.token;
      if (!pending.has(scope)) pending.set(scope, fetchToken(scope).finally(() => pending.delete(scope)));
      return pending.get(scope);
    }
  };
}
