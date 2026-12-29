// ເກັບຮູບ ແລະ ສຽງໃນຖານຂໍ້ມູນ (ຕາຕະລາງ "Files") ເປັນຕອນໆ ບໍ່ຕ້ອງໃຊ້ Google Drive ຫຼື Cloud Storage
import crypto from 'node:crypto';
import { bad } from './errors.js';
import { sealer } from './security.js';

const CHUNK = 700 * 1024;                    // ຂະໜາດຕໍ່ແຖວ (Firestore ຮັບໄດ້ບໍ່ເກີນ 1 MiB)
const CACHE_MAX = 32 * 1024 * 1024;
export const MAX_IMAGE = 3 * 1024 * 1024, MAX_AUDIO = 4 * 1024 * 1024, MAX_DOC = 5 * 1024 * 1024;

/** ກວດຊະນິດໄຟລ໌ຈາກເນື້ອຫາຈິງ ບໍ່ເຊື່ອຊື່ ຫຼື Content-Type ທີ່ສົ່ງມາ */
export function sniff(b) {
  const a = (s, e) => b.subarray(s, e).toString('latin1');
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (a(0, 8) === '\x89PNG\r\n\x1a\n') return 'image/png';
  if (/^GIF8[79]a/.test(a(0, 6))) return 'image/gif';
  if (a(0, 4) === 'RIFF' && a(8, 12) === 'WEBP') return 'image/webp';
  if (a(0, 4) === 'RIFF' && a(8, 12) === 'WAVE') return 'audio/wav';
  if (a(0, 3) === 'ID3' || (b[0] === 0xff && (b[1] & 0xe6) === 0xe2)) return 'audio/mpeg';
  if (a(0, 4) === 'OggS') return 'audio/ogg';
  if (a(4, 8) === 'ftyp' && /^(M4A |M4B |mp4[12]|iso[m2-9])/.test(a(8, 12))) return 'audio/mp4';
  if (b.length > 4 && b.readUInt32BE(0) === 0x1a45dfa3) return 'audio/webm';                 // ສຽງທີ່ອັດໃນ Chrome
  if (a(0, 5) === '%PDF-') return 'application/pdf';
  if (a(0, 4) === 'PK\x03\x04' && b.includes('[Content_Types].xml') && !b.includes('vbaProject')) {      // Word, Excel, PowerPoint ທີ່ບໍ່ມີ macro
    for (const [dir, t] of [['word/', 'wordprocessingml.document'], ['xl/', 'spreadsheetml.sheet'], ['ppt/', 'presentationml.presentation']]) if (b.includes(dir)) return 'application/vnd.openxmlformats-officedocument.' + t;
  }
  return '';
}

export function createFiles({ db, now, cfg }) {
  const be = db.backend, cache = new Map(); let size = 0;
  const remember = (id, f) => {
    if (f.data.length > CACHE_MAX / 4) return;
    cache.set(id, f); size += f.data.length;
    for (const [k, v] of cache) { if (size <= CACHE_MAX) break; cache.delete(k); size -= v.data.length; }
  };
  const idOf = (url) => (/^\/files\/([a-f0-9]{24})$/.exec(String(url || '')) || [])[1];
  // ເອກະສານຢືນຢັນຕົວຕົນ: ເຂົ້າລະຫັດ AES-256-GCM, ຢູ່ collection ແຍກ ແລະ ບໍ່ມີ URL ສາທາລະນະ
  const { seal, open: unseal } = sealer(cfg.tokenSecret, 'houseasa-documents-v1');
  function check(buf, kind) {
      const mime = Buffer.isBuffer(buf) ? sniff(buf) : '';
      if (kind === 'image' && !mime.startsWith('image/')) throw bad('ຮອງຮັບສະເພາະຮູບ JPG, PNG, WebP ຫຼື GIF');
      if (kind === 'audio' && !mime.startsWith('audio/')) throw bad('ຮອງຮັບສະເພາະສຽງ MP3, WAV, OGG ຫຼື M4A');
      if (kind === 'doc' && !mime.startsWith('application/')) throw bad('ຮອງຮັບສະເພາະ PDF, Word (.docx), Excel (.xlsx) ແລະ PowerPoint (.pptx)');
      const max = kind === 'doc' ? MAX_DOC : kind === 'audio' ? MAX_AUDIO : MAX_IMAGE;
      if (buf.length > max) throw bad(`ໄຟລ໌ໃຫຍ່ເກີນໄປ (ສູງສຸດ ${max / 1048576} MB)`);
      return mime;
  }
  return {
    check,
    fromBase64(v, kind, label) {
      if (typeof v !== 'string') throw bad(`${label}ບໍ່ຖືກຕ້ອງ`);
      const buf = Buffer.from(v, 'base64'); check(buf, kind); return buf;
    },
    async saveDocument(buf, owner, kind = 'image') {
      const mime = check(buf, kind), data = seal(buf), id = crypto.randomBytes(12).toString('hex'), parts = Math.ceil(data.length / CHUNK);
      for (let i = parts - 1; i >= 0; i--) {
        const part = data.subarray(i * CHUNK, (i + 1) * CHUNK);
        await be.create('Documents', i ? `${id}_${i}` : id, i ? { Data: part } : { Mime: mime, Parts: parts, Owner: String(owner), CreatedAt: now(), Data: part });
      }
      return id;
    },
    /** ເອກະສານຫຼາຍຮູບ: ຄືນລະຫັດຄັ່ນດ້ວຍ , */
    async saveDocuments(list, owner) {
      const ids = [];
      try { for (const b of list) ids.push(await this.saveDocument(b, owner)); } catch (e) { await this.dropDocument(ids.join(',')).catch(() => {}); throw e; }
      return ids.join(',');
    },
    async readDocument(ids, n = 0) {
      const id = String(ids || '').split(',')[n];
      const head = /^[a-f0-9]{24}$/.test(id || '') ? await be.get('Documents', id) : null;
      if (!head) return null;
      const rest = await Promise.all(Array.from({ length: head.rec.Parts - 1 }, (_, i) => be.get('Documents', `${id}_${i + 1}`)));
      if (rest.some((r) => !r)) return null;
      try { return { mime: head.rec.Mime, data: unseal(Buffer.concat([head.rec.Data, ...rest.map((r) => r.rec.Data)])) }; } catch { return null; }   // ກຸນແຈເຊີບເວີປ່ຽນ: ເປີດບໍ່ໄດ້
    },
    async dropDocument(ids) {
      for (const id of String(ids || '').split(',')) {
        const head = /^[a-f0-9]{24}$/.test(id) ? await be.get('Documents', id) : null;
        for (let i = 0; head && i < (head.rec.Parts || 1); i++) await be.remove('Documents', i ? `${id}_${i}` : id);
      }
    },
    async save(buf, kind, owner = '', name = '') {
      const mime = check(buf, kind);
      const id = crypto.randomBytes(12).toString('hex'), parts = Math.ceil(buf.length / CHUNK);
      for (let i = parts - 1; i >= 0; i--) {                 // ຂຽນຕອນທຳອິດເປັນອັນສຸດທ້າຍ: ຖ້າມີຕອນທຳອິດ = ຄົບແລ້ວ
        const data = buf.subarray(i * CHUNK, (i + 1) * CHUNK);
        await be.create('Files', i ? `${id}_${i}` : id, i ? { Data: data } : { Mime: mime, Size: buf.length, Parts: parts, Owner: String(owner), Name: String(name).slice(0, 120), CreatedAt: now(), Data: data });
      }
      return '/files/' + id;
    },
    async read(id) {
      const hit = cache.get(id);
      if (hit) return hit;
      const head = await be.get('Files', id);
      if (!head || !head.rec.Mime) return null;
      const rest = await Promise.all(Array.from({ length: head.rec.Parts - 1 }, (_, i) => be.get('Files', `${id}_${i + 1}`)));
      if (rest.some((r) => !r)) return null;
      const f = { mime: head.rec.Mime, name: head.rec.Name || '', data: Buffer.concat([head.rec.Data, ...rest.map((r) => r.rec.Data)]) };
      remember(id, f);
      return f;
    },
    /** ກວດວ່າ URL ເປັນໄຟລ໌ທີ່ຜູ້ໃຊ້ຄົນນີ້ອັບໂຫຼດເອງ */
    async owned(url, owner) {
      const id = idOf(url); if (!id) return false;
      return (await be.get('Files', id))?.rec.Owner === String(owner);
    },
    async drop(url) {
      const id = idOf(url); if (!id) return;
      const head = await be.get('Files', id); if (!head) return;
      for (let i = 0; i < (head.rec.Parts || 1); i++) await be.remove('Files', i ? `${id}_${i}` : id);
      const c = cache.get(id); if (c) { cache.delete(id); size -= c.data.length; }
    }
  };
}
