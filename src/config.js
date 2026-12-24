// ອ່ານຄ່າຕັ້ງຄ່າທັງໝົດຈາກ environment variables. ຄວາມລັບບໍ່ຢູ່ໃນໂຄດ.
import fs from 'node:fs';
import crypto from 'node:crypto';
import { supabaseKey } from './lib/supabase.js';

// ໂປຣເຈັກ Supabase. ກຸນແຈນີ້ເປັນກຸນແຈສາທາລະນະ (publishable): ຢ່າງດຽວເປີດຂໍ້ມູນບໍ່ໄດ້
const SUPABASE = { url: 'https://bdoednaisgwysmkzxpvi.supabase.co', publishableKey: 'sb_publishable_9Pn96Uc6obZVnHd5uDhFWQ_8FnmFTER' };

function readServiceAccount(env) {
  let raw = env.FIREBASE_SERVICE_ACCOUNT || '';
  if (!raw && env.GOOGLE_APPLICATION_CREDENTIALS) raw = fs.readFileSync(env.GOOGLE_APPLICATION_CREDENTIALS, 'utf8');
  if (raw) {
    raw = raw.trim();
    if (!raw.startsWith('{')) raw = Buffer.from(raw, 'base64').toString('utf8');
    let j;
    try { j = JSON.parse(raw); } catch { throw new Error('FIREBASE_SERVICE_ACCOUNT ບໍ່ແມ່ນ JSON ທີ່ຖືກຕ້ອງ (ຕ້ອງວາງເນື້ອຫາໄຟລ໌ທັງໝົດ)'); }
    return { projectId: j.project_id, clientEmail: j.client_email, privateKey: String(j.private_key || '').replace(/\\n/g, '\n') };
  }
  if (env.FIREBASE_PROJECT_ID && env.FIREBASE_CLIENT_EMAIL && env.FIREBASE_PRIVATE_KEY) {
    return { projectId: env.FIREBASE_PROJECT_ID, clientEmail: env.FIREBASE_CLIENT_EMAIL, privateKey: env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, '\n') };
  }
  return null;
}

const int = (v, d) => (v === undefined || v === '' || !Number.isFinite(Number(v)) ? d : Number(v));

export function loadConfig(rawEnv = process.env, argv = []) {
  // ຕັດຍະຫວ່າງ/ແຖວໃໝ່ທີ່ຕິດມາຕອນວາງຄ່າ
  const env = Object.fromEntries(Object.entries(rawEnv).map(([k, v]) => [k, typeof v === 'string' ? v.trim() : v]));
  const demo = argv.includes('--demo');
  const emulator = env.FIRESTORE_EMULATOR_HOST || '';
  const sa = demo ? null : readServiceAccount(env);
  const problems = [];
  if (!demo) {
    if (!sa && !emulator) problems.push('ຂາດ FIREBASE_SERVICE_ACCOUNT');
    if (!env.ADMIN_USER) problems.push('ຂາດ ADMIN_USER');
    if (!env.ADMIN_PASSWORD && !env.ADMIN_PASS_HASH) problems.push('ຂາດ ADMIN_PASSWORD');
    if (env.ADMIN_PASSWORD && env.ADMIN_PASSWORD.length < 8) problems.push('ADMIN_PASSWORD ຕ້ອງມີຢ່າງໜ້ອຍ 8 ຕົວອັກສອນ');
    if (env.PASSWORD_PEPPER && env.PASSWORD_PEPPER.length < 20) problems.push('PASSWORD_PEPPER ສັ້ນເກີນໄປ ກະລຸນາຄັດລອກໃໝ່ໃຫ້ຄົບ');
    if (!sa && !env.TOKEN_SECRET) problems.push('ຂາດ TOKEN_SECRET');
  }
  if (problems.length) {
    throw new Error('ຕັ້ງຄ່າບໍ່ຄົບ:\n - ' + problems.join('\n - ') + '\nເບິ່ງ .env.example ຫຼື ລອງແບບຕົວຢ່າງດ້ວຍ: npm run demo');
  }
  // ຖ້າບໍ່ໄດ້ຕັ້ງ TOKEN_SECRET ໃຫ້ສ້າງຈາກ private key (ຄົງທີ່ ແລະ ເປັນຄວາມລັບ)
  const tokenSecret = env.TOKEN_SECRET
    || (sa ? crypto.createHmac('sha256', sa.privateKey).update('houseasa-token-v3').digest('hex') : crypto.randomBytes(32).toString('hex'));
  return {
    demo,
    port: int(env.PORT, 3000),
    projectId: sa?.projectId || env.FIREBASE_PROJECT_ID || (demo ? 'demo' : 'emulator'),
    serviceAccount: sa,
    emulator,
    supabase: demo || env.DATABASE === 'firestore' || (emulator && !env.SUPABASE_URL) ? null : { url: env.SUPABASE_URL || SUPABASE.url, publishableKey: env.SUPABASE_PUBLISHABLE_KEY || SUPABASE.publishableKey, key: supabaseKey(tokenSecret) },
    tokenSecret,
    legacyPepper: env.PASSWORD_PEPPER || '',
    adminUser: demo ? 'admin' : env.ADMIN_USER,
    adminPassword: demo ? 'admin1234' : (env.ADMIN_PASSWORD || ''),
    adminPassHash: demo ? '' : (env.ADMIN_PASS_HASH || ''),
    publicUrl: (env.PUBLIC_URL || env.RENDER_EXTERNAL_URL || '').replace(/\/+$/, ''),
    onRender: !!env.RENDER,
    trustProxy: int(env.TRUST_PROXY, 1),
    timeZone: env.TIME_ZONE || 'Asia/Vientiane',
    retentionDays: int(env.RETENTION_DAYS, 7),
    contactBeforeAccept: env.CONTACT_BEFORE_ACCEPT !== 'false',
    cacheTtlMs: int(env.CACHE_TTL_MINUTES, 360) * 60000,
    contactEmail: env.CONTACT_EMAIL || ''
  };
}
