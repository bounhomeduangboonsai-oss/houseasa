// ບ່ອນເກັບຂໍ້ມູນ 2 ແບບ: Firestore (ໃຊ້ຈິງ) ແລະ ໜ່ວຍຄວາມຈຳ (ໂໝດ demo / ທົດສອບ)
// ທຸກ backend ມີ: list, create, update, remove. ver = ເວີຊັນຂອງ document ໃຊ້ກັນການຂຽນທັບກັນ.
export class ConflictError extends Error {}   // ມີ ID ນີ້ແລ້ວ ຫຼື ຂໍ້ມູນຖືກແກ້ໂດຍຄົນອື່ນ
export class MissingError extends Error {}

const SCOPE = 'https://www.googleapis.com/auth/datastore';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function encodeValue(v) {
  if (v === undefined || v === null) return { stringValue: '' };
  if (Buffer.isBuffer(v)) return { bytesValue: v.toString('base64') };
  if (typeof v === 'number' && Number.isFinite(v)) return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (typeof v === 'boolean') return { booleanValue: v };
  return { stringValue: String(v) };
}
export function decodeValue(f) {
  if (!f) return '';
  if ('stringValue' in f) return f.stringValue;
  if ('integerValue' in f) return Number(f.integerValue);
  if ('doubleValue' in f) return Number(f.doubleValue);
  if ('booleanValue' in f) return f.booleanValue;
  if ('timestampValue' in f) return f.timestampValue;
  if ('bytesValue' in f) return Buffer.from(f.bytesValue, 'base64');
  return '';
}
const encodeFields = (rec) => Object.fromEntries(Object.entries(rec).map(([k, v]) => [k, encodeValue(v)]));
const decodeDoc = (d) => ({
  id: d.name.split('/').pop(), ver: d.updateTime || '',
  rec: Object.fromEntries(Object.entries(d.fields || {}).map(([k, v]) => [k, decodeValue(v)]))
});

export class FirestoreBackend {
  constructor({ projectId, auth, emulator, fetchImpl = fetch }) {
    this.auth = auth; this.emulator = emulator; this.fetch = fetchImpl;
    this.base = (emulator ? 'http://' + emulator : 'https://firestore.googleapis.com')
      + '/v1/projects/' + projectId + '/databases/(default)/documents';
  }
  async call(method, url, body) {
    let last;
    for (let i = 0; i < 4; i++) {
      if (i) await sleep(300 * 2 ** (i - 1));
      let res;
      try {
        res = await this.fetch(url, {
          method, signal: AbortSignal.timeout(30000),
          headers: { 'content-type': 'application/json', authorization: 'Bearer ' + (this.auth ? await this.auth.token(SCOPE) : 'owner') },
          body: body ? JSON.stringify(body) : undefined
        });
      } catch (e) {
        last = e;
        if (method === 'POST' && !/:(runQuery|listCollectionIds)$/.test(url)) throw e;   // ບໍ່ສົ່ງຊ້ຳການສ້າງ ເພາະອາດສ້າງສຳເລັດແລ້ວ
        continue;
      }
      if (res.ok) return res.json();
      const text = await res.text();
      if (res.status === 404) throw new MissingError(text.slice(0, 200));
      if (res.status === 409 || /FAILED_PRECONDITION/.test(text)) throw new ConflictError(text.slice(0, 200));
      last = new Error('Firestore ' + res.status + ': ' + text.slice(0, 300));
      if (res.status === 401 && this.auth) { this.auth.invalidate(SCOPE); continue; }
      if (res.status === 429 || res.status >= 500) continue;
      throw last;
    }
    throw last;
  }
  async collections() {
    const out = []; let pageToken = '';
    do { const r = await this.call('POST', this.base + ':listCollectionIds', { pageSize: 100, ...(pageToken && { pageToken }) }); out.push(...(r.collectionIds || [])); pageToken = r.nextPageToken || ''; } while (pageToken);
    return out.sort();
  }
  async list(table) {
    const rows = await this.call('POST', this.base + ':runQuery', {
      structuredQuery: { from: [{ collectionId: table }], orderBy: [{ field: { fieldPath: '__name__' }, direction: 'ASCENDING' }] }
    });
    return rows.filter((r) => r.document).map((r) => decodeDoc(r.document));
  }
  async get(table, id) {
    try { return decodeDoc(await this.call('GET', `${this.base}/${table}/${encodeURIComponent(id)}`)); }
    catch (e) { if (e instanceof MissingError) return null; throw e; }
  }
  async create(table, id, rec) {
    return decodeDoc(await this.call('POST', `${this.base}/${table}?documentId=${encodeURIComponent(id)}`, { fields: encodeFields(rec) }));
  }
  async update(table, id, patch, ver) {
    const mask = Object.keys(patch).map((k) => 'updateMask.fieldPaths=' + encodeURIComponent(k)).join('&');
    const pre = ver ? 'currentDocument.updateTime=' + encodeURIComponent(ver) : 'currentDocument.exists=true';
    const d = await this.call('PATCH', `${this.base}/${table}/${encodeURIComponent(id)}?${pre}&${mask}`, { fields: encodeFields(patch) });
    return { ver: d.updateTime || '' };
  }
  async remove(table, id) {
    try { await this.call('DELETE', `${this.base}/${table}/${encodeURIComponent(id)}`); } catch (e) { if (!(e instanceof MissingError)) throw e; }
  }
}

export class MemoryBackend {
  constructor() { this.t = new Map(); this.n = 0; }
  table(name) { if (!this.t.has(name)) this.t.set(name, new Map()); return this.t.get(name); }
  async list(name) {
    return [...this.table(name)].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([id, d]) => ({ id, ver: d.ver, rec: { ...d.rec } }));
  }
  async get(name, id) { const d = this.table(name).get(id); return d ? { id, ver: d.ver, rec: { ...d.rec } } : null; }
  async create(name, id, rec) {
    if (this.table(name).has(id)) throw new ConflictError(id);
    const d = { ver: String(++this.n), rec: { ...rec } };
    this.table(name).set(id, d);
    return { id, ver: d.ver, rec: { ...rec } };
  }
  async update(name, id, patch, ver) {
    const d = this.table(name).get(id);
    if (!d || (ver && d.ver !== ver)) throw new ConflictError(id);
    Object.assign(d.rec, patch); d.ver = String(++this.n);
    return { ver: d.ver };
  }
  async remove(name, id) { this.table(name).delete(id); }
}
