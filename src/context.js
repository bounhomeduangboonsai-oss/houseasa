// ປະກອບທຸກສ່ວນເຂົ້າກັນ
import { createGoogleAuth } from './lib/google-auth.js';
import { FirestoreBackend, MemoryBackend } from './lib/backends.js';
import { Db } from './lib/db.js';
import { createTokens, Limiter } from './lib/security.js';
import { createPush } from './lib/push.js';
import { createEvents } from './lib/events.js';
import { createFiles } from './lib/files.js';
import { createUsers } from './services/users.js';
import { createRequests } from './services/requests.js';
import { createContent } from './services/content.js';
import { createBackup } from './services/backup.js';
import { createChat } from './services/chat.js';
import { createImpact } from './services/impact.js';
import { createNotices } from './services/notices.js';
import { createReports } from './services/reports.js';
import { createAdmin } from './services/admin.js';
import { clock } from './lib/util.js';

const line = (level) => (where, msg) => console[level === 'info' ? 'log' : level](JSON.stringify({ time: new Date().toISOString(), level, where, msg }));

export function createContext(cfg, over = {}) {
  const ctx = { cfg, log: { info: line('info'), warn: line('warn'), error: line('error') }, now: clock(cfg.timeZone), limiter: new Limiter(), ...over };
  ctx.jobs = new Set();
  ctx.background = (p) => { const q = p.catch((e) => ctx.log.warn('background', e.message)).finally(() => ctx.jobs.delete(q)); ctx.jobs.add(q); };
  ctx.auth ??= cfg.serviceAccount ? createGoogleAuth(cfg.serviceAccount) : null;
  if (over.backend) ctx.db = new Db(over.backend, { ttlMs: cfg.cacheTtlMs });
  ctx.databaseName ??= 'Firestore ' + cfg.projectId;
  ctx.db ??= new Db(cfg.demo ? new MemoryBackend() : new FirestoreBackend({ projectId: cfg.projectId, auth: ctx.auth, emulator: cfg.emulator }), { ttlMs: cfg.cacheTtlMs });
  ctx.tokens = createTokens(cfg.tokenSecret);
  ctx.events = createEvents();
  ctx.push ??= createPush(ctx);
  ctx.files = createFiles(ctx);
  ctx.users = createUsers(ctx);
  ctx.requests = createRequests(ctx);
  ctx.impact = createImpact(ctx);
  ctx.notices = createNotices(ctx);
  ctx.chat = createChat(ctx);
  ctx.content = createContent(ctx);
  ctx.backup = createBackup(ctx);
  ctx.reports = createReports(ctx);
  ctx.admin = createAdmin(ctx);
  return ctx;
}
