// ບ່ອນເກັບຂໍ້ມູນໃນ Supabase ຜ່ານ function hs_* (ເບິ່ງ supabase/schema.sql)
import crypto from 'node:crypto';
import { ConflictError } from './backends.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms)), PAGE = 1000, BINARY = new Set(['Files', 'Documents', 'BackupData']);
/** ກຸນແຈສ້າງຈາກຄວາມລັບທີ່ເຊີບເວີມີຢູ່ແລ້ວ ຈຶ່ງບໍ່ຕ້ອງວາງກຸນແຈໃໝ່ */
export const supabaseKey = (secret) => crypto.createHmac('sha256', secret).update('houseasa-supabase-v1').digest('hex');
export const keyHash = (key) => crypto.createHash('sha256').update(key).digest('hex');

/** Buffer (ຊ່ອງ Data) ເກັບແຍກເປັນ bytea; ຄ່າຫວ່າງເປັນ '' ຄືກັບ Firestore */
export function split(rec) {
  const r = {}; let bin = null;
  for (const [k, v] of Object.entries(rec)) {
    if (Buffer.isBuffer(v)) { if (k !== 'Data') throw new Error('Buffer ຢູ່ນອກຊ່ອງ Data'); bin = v.toString('base64'); }
    else r[k] = v === undefined || v === null ? '' : typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'boolean' ? v : String(v).replaceAll('\u0000', '');
  }
  return { rec: r, bin };
}
const join = (d) => ({ id: d.id, ver: d.ver, rec: d.bin === null ? d.rec : { ...d.rec, Data: Buffer.from(d.bin, 'base64') } });

export class SupabaseBackend {
  constructor({ url, publishableKey, key, fetchImpl = fetch }) { this.url = url.replace(/\/+$/, '') + '/rest/v1/rpc/'; this.head = { 'content-type': 'application/json', apikey: publishableKey, 'x-houseasa-key': key }; this.fetch = fetchImpl; }
  async rpc(name, args = {}, { once = false } = {}) {
    let last;
    for (let i = 0; i < 4; i++) {
      if (i) await sleep(300 * 2 ** (i - 1));
      let res, text;
      try { res = await this.fetch(this.url + name, { method: 'POST', headers: this.head, body: JSON.stringify(args), signal: AbortSignal.timeout(30000) }); text = await res.text(); }
      catch (e) { last = e; if (once) throw e; continue; }                        // once: ອາດບັນທຶກສຳເລັດແລ້ວ ຈຶ່ງບໍ່ສົ່ງຊ້ຳ
      if (res.ok) return text ? JSON.parse(text) : null;
      last = new Error(`Supabase ${res.status}: ${text.slice(0, 300)}`);
      if (res.status !== 429 && res.status < 500) throw last;
    }
    throw last;
  }
  state() { return this.rpc('hs_state'); }
  /** ກຸນແຈທີ່ທາງ Supabase (supabase/functions/houseasa) ໃຊ້ຢືນຢັນຕົວກັບເຊີບເວີ */
  gatewayKey() { return this.rpc('hs_gateway'); }
  async list(table) {
    const out = [], lim = BINARY.has(table) ? 10 : PAGE; let after = '';
    for (;;) { const rows = await this.rpc('hs_list', { t: table, after, lim }); for (const r of rows) out.push(join(r)); if (rows.length < lim) return out; after = rows.at(-1).id; }
  }
  async get(table, id) { const d = await this.rpc('hs_get', { t: table, i: id }); return d ? join(d) : null; }
  async create(table, id, rec) {
    const s = split(rec), ver = await this.rpc('hs_create', { t: table, i: id, r: s.rec, b: s.bin }, { once: true });
    if (!ver) throw new ConflictError(id); return { id, ver, rec: { ...rec } };
  }
  async update(table, id, patch, ver) {
    const s = split(patch); if (s.bin) throw new Error('ແກ້ຊ່ອງ Data ບໍ່ໄດ້');
    const v = await this.rpc('hs_update', { t: table, i: id, p: s.rec, v: ver || '' }, { once: true });
    if (!v) throw new ConflictError(id); return { ver: v };
  }
  async remove(table, id) { await this.rpc('hs_remove', { t: table, i: id }); }
  import(rows) { return this.rpc('hs_import', { rows }); }
  finish(note) { return this.rpc('hs_migrated', { note }); }
}
