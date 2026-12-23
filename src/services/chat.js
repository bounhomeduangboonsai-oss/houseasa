// ຂໍ້ຄວາມ ແລະ ສຽງ ລະຫວ່າງຜູ້ຂໍ ກັບ ອາສາສະໝັກທີ່ຮັບຄຳຂໍ. ລຶບພ້ອມກັບຄຳຂໍ.
import { bad, conflict, forbidden, notFound, tooMany } from '../lib/errors.js';
import { same, text } from '../lib/util.js';

export function createChat(ctx) {
  const { db, now, files, limiter, events, push, background } = ctx;

  async function pair(me, id) {
    const r = await db.find('Requests', id);
    if (!r) throw notFound('ບໍ່ພົບຄຳຂໍນີ້');
    const other = same(r.RequesterID, me.ID) ? r.VolunteerID : same(r.VolunteerID, me.ID) ? r.RequesterID : null;
    if (other === null) throw forbidden();
    if (!other) throw conflict('ສົ່ງຂໍ້ຄວາມໄດ້ ຫຼັງຈາກມີອາສາສະໝັກຮັບແລ້ວ');
    return { r, other };
  }
  // ຖ້າອາສາສະໝັກຄືນຄຳຂໍ ຄົນໃໝ່ຕ້ອງບໍ່ເຫັນຂໍ້ຄວາມຂອງຄົນເກົ່າ: ເອົາສະເພາະຂໍ້ຄວາມລະຫວ່າງ 2 ຄົນນີ້
  const between = async (requestId, a, b) => (await db.all('Messages')).filter((m) => same(m.RequestID, requestId) && ((same(m.SenderID, a) && same(m.ToID, b)) || (same(m.SenderID, b) && same(m.ToID, a)))).sort((x, y) => x.ID - y.ID);
  const view = (m, meId) => ({ id: m.ID, mine: same(m.SenderID, meId), text: m.Text, voice: !!m.VoiceID, createdAt: m.CreatedAt });

  async function list(me, id) {
    const { r, other } = await pair(me, id), rows = await between(id, me.ID, other);
    for (const m of rows) if (same(m.ToID, me.ID) && !m.ReadAt) await db.update('Messages', m.ID, { ReadAt: now() });
    const u = await db.find('Users', other);
    return { with: u?.FullName || '', topic: r.Topic, open: r.Status === 'Accepted', messages: rows.map((m) => view(m, me.ID)) };
  }
  async function send(me, id, b) {
    const { r, other } = await pair(me, id);
    if (r.Status !== 'Accepted') throw conflict('ວຽກນີ້ຈົບແລ້ວ ຈຶ່ງສົ່ງຂໍ້ຄວາມບໍ່ໄດ້');
    const voice = b?.voice ? files.fromBase64(b.voice, 'audio', 'ສຽງ') : null;
    const body = voice ? '' : text(b?.text, 'ຂໍ້ຄວາມ', { max: 1000, multiline: true });
    if (limiter.count('msg:' + me.ID) >= 200) throw tooMany();
    limiter.hit('msg:' + me.ID, 3600000);
    const VoiceID = voice ? await files.saveDocument(voice, 'r' + r.ID, 'audio') : '';
    const m = await db.insert('Messages', { RequestID: r.ID, SenderID: me.ID, ToID: other, Text: body, VoiceID, CreatedAt: now(), ReadAt: '' });
    events.toUser(other, { type: 'message', id: r.ID }); events.toUser(me.ID, { type: 'message', id: r.ID });
    const msg = { title: `${voice ? 'ຂໍ້ຄວາມສຽງ' : 'ຂໍ້ຄວາມ'}ໃໝ່ຈາກ ${me.FullName}`, body: r.Topic, path: '#/chat/' + r.ID };     // ບໍ່ໃສ່ເນື້ອຫາໃນໜ້າຈໍລັອກ
    events.toUser(other, { type: 'notice', sound: true, chat: r.ID, ...msg }); background(push.toUser(other, { type: 'message', ...msg }));
    return view(m, me.ID);
  }
  async function voice(me, id, messageId) {
    const { other } = await pair(me, id), m = (await between(id, me.ID, other)).find((x) => same(x.ID, messageId));
    return open(m);
  }
  async function open(m) {
    const f = m?.VoiceID ? await files.readDocument(m.VoiceID) : null;
    if (!f) throw notFound('ບໍ່ພົບສຽງນີ້'); return f;
  }
  async function unread(me) {
    const n = {}; for (const m of await db.all('Messages')) if (same(m.ToID, me.ID) && !m.ReadAt) n[m.RequestID] = (n[m.RequestID] || 0) + 1;
    return n;
  }
  async function drop(pred) {
    for (const m of (await db.all('Messages')).filter(pred)) { if (m.VoiceID) await files.dropDocument(m.VoiceID).catch(() => {}); await db.remove('Messages', m.ID); }
  }
  /** ຜູ້ດູແລເບິ່ງໄດ້ສະເພາະຄູ່ທີ່ມີລາຍງານບັນຫາ */
  const forReport = async (rep) => (await between(rep.RequestID, rep.ReporterID, rep.TargetID)).map((m) => ({ ...view(m, rep.ReporterID), mine: undefined, byReporter: same(m.SenderID, rep.ReporterID) }));
  const reportVoice = async (rep, messageId) => open((await between(rep.RequestID, rep.ReporterID, rep.TargetID)).find((x) => same(x.ID, messageId)));
  return { list, send, voice, unread, drop, forReport, reportVoice };
}
