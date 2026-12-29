// ສົ່ງການປ່ຽນແປງໄປໜ້າຈໍທັນທີ (Server-Sent Events) ແທນການຖາມເຊີບເວີທຸກ 15 ວິນາທີ
import { same } from './util.js';

export function createEvents() {
  const clients = new Set();
  const beat = setInterval(() => { for (const c of clients) c.res.write(': ok\n\n'); }, 25000);
  beat.unref();
  let n = Date.now();                                             // ເລີ່ມຕ່າງກັນທຸກເທື່ອທີ່ເຊີບເວີເປີດໃໝ່
  const emit = (filter, event) => { n++; const s = 'data: ' + JSON.stringify({ ...event, n }) + '\n\n'; for (const c of clients) if (filter(c.user)) c.res.write(s); };
  return {
    add(user, res) {
      const mine = [...clients].filter((c) => same(c.user.ID, user.ID));
      if (mine.length >= 5) { mine[0].res.end(); clients.delete(mine[0]); }
      const c = { user, res };
      clients.add(c);
      res.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-cache, no-transform', 'x-accel-buffering': 'no' });
      res.write('data: ' + JSON.stringify({ type: 'hello', n }) + '\n\n');
      res.on('close', () => clients.delete(c));
    },
    toUser: (id, e) => emit((u) => same(u.ID, id), e),
    toVolunteers: (e) => emit((u) => u.UserType === 'Volunteer', e),
    toAll: (e) => emit(() => true, e),
    kick(id) { for (const c of clients) if (same(c.user.ID, id)) { c.res.end(); clients.delete(c); } },
    count: () => clients.size,
    close() { clearInterval(beat); for (const c of clients) c.res.end(); clients.clear(); }
  };
}
