import { createHash } from 'node:crypto';
import { loadConfig } from './config.js';
import { createContext } from './context.js';
import { createApp } from './app.js';

try { process.loadEnvFile(); } catch { /* ບໍ່ມີ .env: ໃຊ້ຄ່າຈາກ hosting */ }
let cfg;
try { cfg = loadConfig(process.env, process.argv); } catch (e) { console.error('\n' + e.message + '\n'); process.exit(1); }
const ctx = createContext(cfg);
// ລາຍນິ້ວມື (ບໍ່ແມ່ນຄ່າຈິງ) ໃຊ້ທຽບວ່າວາງ PASSWORD_PEPPER ຖືກອັນບໍ່
if (cfg.legacyPepper) ctx.log.info('config', `PASSWORD_PEPPER ຍາວ ${cfg.legacyPepper.length} ຕົວ, ລາຍນິ້ວມື ${createHash('sha256').update(cfg.legacyPepper).digest('hex').slice(0, 8)}`);
else if (!cfg.demo) ctx.log.warn('config', 'ບໍ່ມີ PASSWORD_PEPPER: ບັນຊີເກົ່າຈະເຂົ້າລະບົບບໍ່ໄດ້');
if (cfg.demo) await (await import('./demo.js')).seed(ctx);

const server = createApp(ctx).listen(cfg.port, (err) => {
  if (err) { console.error('ເປີດພອດ ' + cfg.port + ' ບໍ່ໄດ້: ' + err.message); process.exit(1); }
  ctx.log.info('start', `ເປີດແລ້ວທີ່ http://localhost:${cfg.port} (${cfg.demo ? 'ໂໝດຕົວຢ່າງ' : 'Firestore ' + cfg.projectId})`);
  if (cfg.demo) console.log('\n  ອາສາສະໝັກ: volunteer / demo1234\n  ຜູ້ຂໍ:       helper / demo1234\n  ຜູ້ດູແລ:     admin / admin1234  (ທີ່ /admin)\n');
});
const cleanup = () => ctx.background(ctx.requests.purge().then((n) => n && ctx.log.info('purge', `ລຶບຄຳຂໍເກົ່າ ${n} ລາຍການ`)));
if (!cfg.demo) { ctx.background(ctx.users.stats().then((s) => ctx.log.info('database', `ເຊື່ອມຕໍ່ໄດ້ ສະມາຊິກ ${s.total} ຄົນ`))); cleanup(); }
setInterval(cleanup, 6 * 3600000).unref();
const backup = () => ctx.background(ctx.backup.daily().catch((e) => ctx.log.error('backup', 'ສຳຮອງຂໍ້ມູນບໍ່ສຳເລັດ: ' + e.message)));
backup();
const remind = () => { ctx.background(ctx.impact.remind()); ctx.background(ctx.notices.remind()); };
remind();
setInterval(remind, 5 * 60000).unref();
setInterval(backup, 3600000).unref();

async function stop() {
  ctx.events.close();
  server.close();
  await Promise.race([Promise.allSettled([...ctx.jobs]), new Promise((r) => setTimeout(r, 8000))]);
  process.exit(0);
}
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
process.on('unhandledRejection', (e) => ctx.log.error('unhandledRejection', e?.stack || String(e)));
