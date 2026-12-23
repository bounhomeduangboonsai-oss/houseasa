// ຊັ້ນຖານຂໍ້ມູນ: ເກັບຕາຕະລາງໄວ້ໃນໜ່ວຍຄວາມຈຳ (ອ່ານໄວ, ປະຢັດໂຄຕ້າ Firestore) ແລະ ຂຽນຜ່ານທັນທີ.
// ການແກ້ໄຂໃຊ້ເງື່ອນໄຂ updateTime: ຖ້າຂໍ້ມູນຖືກແກ້ຈາກບ່ອນອື່ນ ຈະໂຫຼດໃໝ່ ແລ້ວກວດເງື່ອນໄຂຄືນກ່ອນຂຽນ.
import { ConflictError, MissingError } from './backends.js';

/** ID ຂອງ document ຕ້ອງຄືກັບລະບົບເກົ່າ: ເລກເຕີມ 0 ໃຫ້ຄົບ 10 ຫຼັກ; Settings ໃຊ້ Key */
export function docId(table, first) {
  const raw = String(first ?? '').trim();
  if (table !== 'Settings' && /^\d{1,10}$/.test(raw)) return raw.padStart(10, '0');
  const safe = raw.replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 200);
  if (!safe) throw new Error('ID ຫວ່າງ');
  return safe;
}

export class Db {
  constructor(backend, { ttlMs = 6 * 3600000 } = {}) {
    this.backend = backend; this.ttlMs = ttlMs;
    this.cache = new Map(); this.loading = new Map(); this.locks = new Map(); this.highest = new Map(); this.writes = new Map(); this.memos = new Map();
  }
  async load(table, force = false) {
    const hit = this.cache.get(table);
    if (!force && hit && Date.now() - hit.at < this.ttlMs) return hit.docs;
    if (!this.loading.has(table)) {
      this.loading.set(table, (async () => {
        let rows, before;                                    // ຖ້າມີການຂຽນລະຫວ່າງໂຫຼດ ໃຫ້ໂຫຼດອີກ ເພື່ອບໍ່ໃຫ້ຄ້າງຂໍ້ມູນເກົ່າ
        for (let i = 0; i < 4; i++) {
          before = this.writes.get(table) || 0;
          rows = await this.backend.list(table);
          if ((this.writes.get(table) || 0) === before) break;
        }
        const docs = new Map(rows.map((r) => [r.id, r]));
        this.cache.set(table, { at: Date.now(), docs });
        return docs;
      })().finally(() => this.loading.delete(table)));
    }
    return this.loading.get(table);
  }
  /** ບັນທຶກຜົນການຂຽນໃສ່ຕາຕະລາງໃນໜ່ວຍຄວາມຈຳ */
  wrote(table, docs, id, doc) {
    this.writes.set(table, (this.writes.get(table) || 0) + 1);
    for (const m of new Set([docs, this.cache.get(table)?.docs])) if (m) { if (doc) m.set(id, doc); else m.delete(id); }
  }
  clear() { this.cache.clear(); }
  async all(table) { return [...(await this.load(table)).values()].map((d) => d.rec); }
  async find(table, id) { return (await this.load(table)).get(docId(table, id))?.rec || null; }

  /** ຜົນທີ່ຄິດໄລ່ຈາກຕາຕະລາງ: ຄິດໃໝ່ສະເພາະເມື່ອຂໍ້ມູນປ່ຽນ (ສຳຄັນເມື່ອມີສະມາຊິກຫຼາຍໝື່ນຄົນ) */
  async memo(key, table, fn) {
    const docs = await this.load(table), stamp = (this.writes.get(table) || 0) + ':' + (this.cache.get(table)?.at || 0), hit = this.memos.get(key);
    if (hit?.stamp === stamp && hit.docs === docs) return hit.value;
    const value = fn([...docs.values()].map((d) => d.rec)); this.memos.set(key, { stamp, docs, value }); return value;
  }

  /** ໃຫ້ວຽກທີ່ໃຊ້ key ດຽວກັນເຮັດເທື່ອລະອັນ */
  async lock(key, fn) {
    const prev = this.locks.get(key) || Promise.resolve();
    const run = prev.catch(() => {}).then(fn);
    const tail = run.catch(() => {});
    this.locks.set(key, tail);
    tail.then(() => { if (this.locks.get(key) === tail) this.locks.delete(key); });
    return run;
  }

  /** ເພີ່ມແຖວໃໝ່. check(rows) ໃຊ້ກວດຂໍ້ມູນຊ້ຳ (ເຮັດຢູ່ໃນ lock). floor = ເລກ ID ຕ່ຳສຸດທີ່ຫ້າມໃຊ້ຊ້ຳ */
  insert(table, rec, { check, floor = 0, id: fixedId } = {}) {
    return this.lock('insert:' + table, async () => {
      for (let i = 0; i < 4; i++) {
        const docs = await this.load(table, i > 0);
        if (check) await check([...docs.values()].map((d) => d.rec));
        let full = rec;
        if (fixedId === undefined) {
          let max = Math.max(floor, this.highest.get(table) || 0);
          for (const d of docs.values()) { const n = parseInt(d.rec.ID, 10); if (n > max) max = n; }
          full = { ID: max + 1, ...rec };
        }
        const id = docId(table, fixedId ?? full.ID);
        try {
          const made = await this.backend.create(table, id, full);
          this.wrote(table, docs, id, { id, ver: made.ver, rec: { ...full } });
          if (fixedId === undefined) this.highest.set(table, full.ID);
          return { ...full };
        } catch (e) { if (!(e instanceof ConflictError)) throw e; }
      }
      throw new Error('ບັນທຶກບໍ່ສຳເລັດ ກະລຸນາລອງໃໝ່');
    });
  }

  /** ແກ້ໄຂ: change ເປັນ object ຫຼື function(ແຖວປັດຈຸບັນ) -> patch | null. function ສາມາດ throw ເພື່ອປະຕິເສດ */
  update(table, rowId, change) {
    const id = docId(table, rowId);
    return this.lock(table + '/' + id, async () => {
      for (let i = 0; i < 4; i++) {
        const docs = await this.load(table, i > 0);
        const d = docs.get(id);
        if (!d) return null;
        const patch = typeof change === 'function' ? await change({ ...d.rec }) : change;
        if (!patch || !Object.keys(patch).length) return { ...d.rec };
        try {
          const r = await this.backend.update(table, id, patch, d.ver);
          const next = { id, ver: r.ver, rec: { ...d.rec, ...patch } };
          this.wrote(table, docs, id, next);
          return { ...next.rec };
        } catch (e) { if (!(e instanceof ConflictError || e instanceof MissingError)) throw e; }
      }
      throw new Error('ຂໍ້ມູນຖືກແກ້ພ້ອມກັນຫຼາຍຄັ້ງ ກະລຸນາລອງໃໝ່');
    });
  }
  async remove(table, rowId) {
    const id = docId(table, rowId);
    return this.lock(table + '/' + id, async () => {
      const docs = await this.load(table);
      const had = docs.has(id);
      if (had) { const n = parseInt(docs.get(id).rec.ID, 10); if (n > (this.highest.get(table) || 0)) this.highest.set(table, n); }
      await this.backend.remove(table, id);
      this.wrote(table, docs, id, null);
      return had;
    });
  }
  async removeWhere(table, pred) {
    const rows = (await this.all(table)).filter(pred);
    for (let i = 0; i < rows.length; i += 10) await Promise.all(rows.slice(i, i + 10).map((r) => this.remove(table, r.ID)));
    return rows.length;
  }
}
