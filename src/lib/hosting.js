// ເອົາໜ້າຈໍຂຶ້ນ Firebase Hosting (https://<project>.firebaseapp.com ແລະ .web.app): ບໍ່ຫຼັບ ແລະ ເປີດໄດ້ໃນເຄືອຂ່າຍທີ່ເຂົ້າ onrender.com ບໍ່ໄດ້.
// ເຮັດເອງຕອນເຊີບເວີເປີດ ສະເພາະເມື່ອໜ້າຈໍປ່ຽນ. ຂໍ້ມູນຍັງມາຈາກເຊີບເວີ (public/js/route.js).
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import zlib from 'node:zlib';

const API = 'https://firebasehosting.googleapis.com/v1beta1/', SCOPE = 'https://www.googleapis.com/auth/firebase';
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');

export async function publishSite({ project, site = project, auth, dir, headers = {}, extra = {}, fetchImpl = fetch }) {
  const call = async (method, url, body, raw) => {
    const res = await fetchImpl(url.startsWith('https:') ? url : API + url, { method, signal: AbortSignal.timeout(60000), body: raw || (body && JSON.stringify(body)),
      headers: { authorization: 'Bearer ' + await auth.token(SCOPE), 'content-type': raw ? 'application/octet-stream' : 'application/json' } });
    const text = await res.text();
    if (!res.ok) throw Object.assign(new Error(`Hosting ${res.status} ${method} ${url.replace(/^https:.*/, 'upload')}: ${text.replace(/\s+/g, ' ').slice(0, 300)}`), { status: res.status });
    return text && !raw ? JSON.parse(text) : {};
  };
  const files = {}, data = new Map(), add = (name, body) => { const gz = zlib.gzipSync(body, { level: 9 }), h = sha(gz); files[name] = h; data.set(h, gz); };
  for (const e of (await fs.readdir(dir, { recursive: true, withFileTypes: true })).filter((x) => x.isFile())) {
    const full = path.join(e.parentPath, e.name); add('/' + path.relative(dir, full).split(path.sep).join('/'), await fs.readFile(full));
  }
  for (const [name, text] of Object.entries(extra)) add(name, text);      // ໄຟລ໌ທີ່ເຊີບເວີສ້າງເອງ (ແທນອັນໃນໂຟນເດີ)
  const config = {
    headers: [
      { glob: '**', headers: { ...headers, 'X-App': 'houseasa', 'Cache-Control': 'no-cache' } },
      { glob: '/@(fonts|icons)/**', headers: { 'Cache-Control': 'public, max-age=2592000' } },
      { glob: '/config.json', headers: { 'Access-Control-Allow-Origin': '*' } }
    ],
    rewrites: [{ glob: '/admin', path: '/admin.html' }, { glob: '**', path: '/index.html' }]
  };
  const build = sha(JSON.stringify([config, Object.entries(files).sort()])).slice(0, 32);
  let live;
  try { live = (await call('GET', `sites/${site}/releases?pageSize=1`)).releases?.[0]?.version; }
  catch (e) { if (e.status !== 404) throw e; await call('POST', `projects/${project}/sites?siteId=${site}`, {}); }
  if (live?.labels?.build === build) return { changed: false, build };
  const v = (await call('POST', `sites/${site}/versions`, { config, labels: { build } })).name;
  const need = await call('POST', v + ':populateFiles', { files });
  for (const h of need.uploadRequiredHashes || []) await call('POST', need.uploadUrl + '/' + h, null, data.get(h));
  await call('PATCH', v + '?update_mask=status', { status: 'FINALIZED' });
  await call('POST', `sites/${site}/releases?versionName=${v}`);
  return { changed: true, build, files: Object.keys(files).length };
}
