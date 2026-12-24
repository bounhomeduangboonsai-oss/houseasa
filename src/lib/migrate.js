// ເລືອກຖານຂໍ້ມູນຕອນເປີດເຊີບເວີ ແລະ ຍ້າຍຂໍ້ມູນຈາກ Firestore ມາ Supabase ເທື່ອດຽວ. Firestore ບໍ່ຖືກແກ້ ຫຼື ລຶບ.
import { isDeepStrictEqual } from 'node:util';
import { FirestoreBackend } from './backends.js';
import { SupabaseBackend, keyHash, split } from './supabase.js';

const BATCH = 1024 * 1024;

async function copy(from, to, only = () => true) {
  let n = 0, batch = [], size = 0; const counts = {};
  const flush = async () => { if (batch.length) n += await to.import(batch); batch = []; size = 0; };
  for (const t of await from.collections()) {
    const docs = (await from.list(t)).filter(only); counts[t] = docs.length;
    for (const d of docs) { const s = split(d.rec), row = { t, id: d.id, ...s }, len = JSON.stringify(row).length; if (size + len > BATCH) await flush(); batch.push(row); size += len; }
  }
  await flush(); return { n, counts };
}
/** ທຽບທຸກແຖວ ທຸກຊ່ອງ ກັບຕົ້ນສະບັບ */
async function verify(from, to, counts) {
  const clean = (r) => { const s = split(r); return { ...s.rec, bin: s.bin }; };
  for (const t of Object.keys(counts)) {
    const a = await from.list(t), b = new Map((await to.list(t)).map((d) => [d.id, d]));
    for (const d of a) if (!b.has(d.id) || !isDeepStrictEqual(clean(d.rec), clean(b.get(d.id).rec))) throw new Error(`ກວດບໍ່ຜ່ານ: ${t}/${d.id}`);
  }
}

export async function openDatabase(cfg, auth, log, fetchImpl = fetch) {
  const fire = new FirestoreBackend({ projectId: cfg.projectId, auth, emulator: cfg.emulator, fetchImpl });
  if (!cfg.supabase) return { backend: fire, name: 'Firestore ' + cfg.projectId };
  const sb = new SupabaseBackend({ ...cfg.supabase, fetchImpl }), name = 'Supabase ' + new URL(cfg.supabase.url).hostname.split('.')[0], st = await sb.state();
  if (!st.registered) {                                                        // ຍັງບໍ່ໄດ້ເປີດໃຊ້: ໃຊ້ Firestore ຄືເກົ່າ
    log.info('supabase', 'ລໍຖ້າລົງທະບຽນກຸນແຈ sha256=' + keyHash(cfg.supabase.key)); return { backend: fire, name: 'Firestore ' + cfg.projectId };
  }
  if (!st.ok) throw new Error('Supabase ບໍ່ຮັບກຸນແຈຂອງເຊີບເວີ (ກຸນແຈ Firebase ອາດຖືກປ່ຽນ). sha256=' + keyHash(cfg.supabase.key));    // ຫ້າມກັບໄປ Firestore ເພາະຂໍ້ມູນເກົ່າແລ້ວ
  if (st.migrated) return { backend: sb, name };
  const t0 = new Date(Date.now() - 120000).toISOString();
  const { n, counts } = await copy(fire, sb); await verify(fire, sb, counts);
  await sb.finish(JSON.stringify({ at: new Date().toISOString(), counts }));
  log.info('supabase', `ຍ້າຍຂໍ້ມູນສຳເລັດ ${n} ແຖວ, ກວດທຽບທຸກແຖວແລ້ວ: ${JSON.stringify(counts)}`);
  // ເຊີບເວີເກົ່າອາດຂຽນໃສ່ Firestore ອີກຈັກວິນາທີກ່ອນປິດ: ເກັບສ່ວນທີ່ຕົກຄ້າງ
  const catchUp = async () => { const r = await copy(fire, sb, (d) => d.ver > t0); log.info('supabase', `ກວດຂໍ້ມູນຕົກຄ້າງແລ້ວ ${r.n} ແຖວ`); return r.n; };
  return { backend: sb, name, catchUp };
}
