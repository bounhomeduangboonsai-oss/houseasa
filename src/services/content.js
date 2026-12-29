// ຂໍ້ຄວາມໜ້າເວັບ, ກ່ຽວກັບໂຄງການ, ຊ່ອງທາງຕິດຕໍ່ ແລະ ໂພສປະຊາສຳພັນ
import { bad, forbidden, notFound, tooMany } from '../lib/errors.js';
import { same, by, text, httpUrl, contactUrl, imageUrl, driveId } from '../lib/util.js';

export const DEFAULTS = {
  WelcomeTitle: 'ສະບາຍດີ! ຍິນດີຕ້ອນຮັບທຸກໆທ່ານເຂົ້າສູ່ ເຮົາອາສາ',
  TaglineText: 'ເຮົາອາສາເຊື່ອມຕໍ່ຫົວໃຈ ຊ່ວຍເຫຼືອ ດ້ວຍຄວາມສະໝັກໃຈ',
  FooterText: '© ໂຄງການພວກເຮົາອາສາ ຍິນດີໃຫ້ບໍລິການທຸກຄົນດ້ວຍຄວາມສະໝັກໃຈ',
  WelcomeMessage: 'ຍິນດີຕ້ອນຮັບສູ່ “ເຮົາອາສາ” ເຄືອຂ່າຍແຫ່ງການແບ່ງປັນ. ພື້ນທີ່ເຊື່ອມຕໍ່ລະຫວ່າງຜູ້ຕ້ອງການຄວາມຊ່ວຍເຫຼືອ ແລະ ອາສາສະໝັກ ດ້ວຍຄວາມໄວ້ວາງໃຈ ແລະ ຄວາມປອດໄພ.',
  PrivacyPolicy: 'ພວກເຮົາເກັບຮັກສາຂໍ້ມູນພຽງທີ່ຈຳເປັນ (ຊື່, ອາຍຸ, ເບີໂທ, ຮູບ ແລະ ເອກະສານອ້າງອີງ) ແລະ ປົກປ້ອງຂໍ້ມູນສ່ວນຕົວຂອງທ່ານ. ອາສາສະໝັກເຫັນເບີໂທຂອງທ່ານເພື່ອຕິດຕໍ່ຊ່ວຍເຫຼືອເທົ່ານັ້ນ. ຮູບເອກະສານອ້າງອີງໃຊ້ເພື່ອຢືນຢັນຕົວຕົນ ແລະ ມີແຕ່ຜູ້ດູແລໂຄງການທີ່ເຫັນ.',
  LogoURL: '', NotificationSoundURL: '',
  // ຂໍ້ມູນໂຄງການ (ສະແດງໃນໜ້າລົງທະບຽນ, ເຂົ້າລະບົບ ແລະ ກ່ຽວກັບໂຄງການ)
  ProjectAddress: '', ProjectMapLink: '', ContactPhone: '', ContactWhatsApp: '', ContactEmail: '',
  FacebookLink: '', TikTokLink: '', YouTubeLink: '', WebsiteLink: '',
  CertSigner: '', CertSignerTitle: '',
  RequirePhoto: 'yes', RequireDocument: 'yes', VerifyVolunteers: 'yes'
};
const order = (a, b) => (Number(a.SortOrder) || 0) - (Number(b.SortOrder) || 0) || a.ID - b.ID;

export function createContent(ctx) {
  const { db, now, files, push, events, limiter, background } = ctx;
  async function settings() {
    const out = { ...DEFAULTS };
    for (const r of await db.all('Settings')) if (r.Key in out && r.Value !== undefined) out[r.Key] = String(r.Value);
    out.LogoURL = imageUrl(out.LogoURL);
    if (!out.NotificationSoundURL.startsWith('/files/')) out.NotificationSoundURL = '';      // ບໍ່ມີໄຟລ໌ໃໝ່: ໜ້າເວັບໃຊ້ສຽງໃນຕົວ
    return out;
  }
  async function putSetting(key, value) {
    const old = await db.find('Settings', key);
    if (old) await db.update('Settings', key, { Value: value });
    else await db.insert('Settings', { Key: key, Value: value }, { id: key });
    if (old && /URL$/.test(key) && old.Value !== value) await files.drop(old.Value).catch(() => {});
  }
  async function saveSettings(b) {
    for (const [k, v] of Object.entries(b || {})) {
      if (!(k in DEFAULTS)) throw bad('ບໍ່ຮູ້ຈັກຄ່າ: ' + k);
      if (/URL$/.test(k)) { if (v !== '' && !(await files.owned(v, 'admin'))) throw bad('ໄຟລ໌ບໍ່ຖືກຕ້ອງ'); }
      else if (typeof v !== 'string' || v.length > 5000) throw bad('ຂໍ້ຄວາມຍາວເກີນໄປ');
      else if (/Link$/.test(k) && v.trim() && !httpUrl(v)) throw bad('ລິ້ງຕ້ອງຂຶ້ນຕົ້ນດ້ວຍ https://');
      else if (/^(Require|Verify)/.test(k) && !['yes', 'no'].includes(v)) throw bad('ຄ່າບໍ່ຖືກຕ້ອງ');
      else if (k === 'ContactEmail' && v.trim() && !/^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']+$/.test(v.trim())) throw bad('ອີເມວບໍ່ຖືກຕ້ອງ');
    }
    for (const [k, v] of Object.entries(b || {})) await putSetting(k, typeof v === 'string' ? v.trim() : v);
    return settings();
  }

  const about = async () => (await db.all('AboutTopics')).sort(order).map((t) => ({ id: t.ID, title: t.Title, content: t.Content }));
  const aboutRec = (b) => ({ Title: text(b?.title, 'ຫົວຂໍ້', { max: 150 }), Content: text(b?.content, 'ເນື້ອຫາ', { min: 0, max: 5000, multiline: true }) });
  async function addAbout(b) { const n = (await db.all('AboutTopics')).length; await db.insert('AboutTopics', { ...aboutRec(b), SortOrder: n + 1 }); }
  async function editAbout(id, b) { if (!(await db.update('AboutTopics', id, aboutRec(b)))) throw notFound(); }

  async function contacts() {
    const subs = (await db.all('ComplaintSubTopics')).sort(order);
    return (await db.all('ComplaintTopics')).sort(order).map((t) => ({
      id: t.ID, title: t.Title,
      items: subs.filter((s) => same(s.TopicID, t.ID)).map((s) => ({ id: s.ID, text: s.Text || '', phone: String(s.Phone || ''), url: contactUrl(s.URL) }))
    }));
  }
  const title = (b) => ({ Title: text(b?.title, 'ຊື່ຫົວຂໍ້', { max: 150 }) });
  async function addContact(b) { const n = (await db.all('ComplaintTopics')).length; await db.insert('ComplaintTopics', { ...title(b), SortOrder: n + 1 }); }
  async function editContact(id, b) { if (!(await db.update('ComplaintTopics', id, title(b)))) throw notFound(); }
  async function removeContact(id) { await db.remove('ComplaintTopics', id); await db.removeWhere('ComplaintSubTopics', (s) => same(s.TopicID, id)); }
  function itemRec(b) {
    const r = { Text: text(b?.text, 'ຂໍ້ຄວາມ', { min: 0, max: 300 }), Phone: text(b?.phone, 'ເບີໂທ', { min: 0, max: 40 }), URL: contactUrl(b?.url) };
    if (String(b?.url || '').trim() && !r.URL) throw bad('ໃສ່ອີເມວ ເຊັ່ນ name@example.org ຫຼື ລິ້ງທີ່ຂຶ້ນຕົ້ນດ້ວຍ https://');
    if (!r.Text && !r.Phone && !r.URL) throw bad('ກະລຸນາປ້ອນຂໍ້ມູນຢ່າງໜ້ອຍ 1 ຊ່ອງ');
    return r;
  }
  async function addItem(topicId, b) {
    if (!(await db.find('ComplaintTopics', topicId))) throw notFound();
    const n = (await db.all('ComplaintSubTopics')).filter((s) => same(s.TopicID, topicId)).length;
    await db.insert('ComplaintSubTopics', { TopicID: Number(topicId), ...itemRec(b), SortOrder: n + 1 });
  }
  async function editItem(id, b) { if (!(await db.update('ComplaintSubTopics', id, itemRec(b)))) throw notFound(); }

  // ---------- ໂພສ ----------
  const tally = (rows) => { const m = new Map(); for (const r of rows) m.set(String(r.PostID), (m.get(String(r.PostID)) || 0) + 1); return (id) => m.get(String(id)) || 0; };
  async function posts(meId) {
    const likes = await db.all('PostLikes'), nl = tally(likes), ns = tally(await db.all('PostShares')), nc = tally(await db.all('PostComments'));
    const mine = new Set(likes.filter((l) => meId && same(l.UserID, meId)).map((l) => String(l.PostID)));
    return (await db.all('Posts')).sort((a, b) => b.ID - a.ID).map((p) => ({
      id: p.ID, title: p.Title, content: p.Content, imageUrl: imageUrl(p.ImageURL), createdAt: p.CreatedAt,
      likes: nl(p.ID), shares: ns(p.ID), comments: nc(p.ID), liked: mine.has(String(p.ID))
    }));
  }
  /** ID 0 ແມ່ນຕົວແອັບເອງ: ສະມາຊິກໄລ, ແຊ ແລະ ຂຽນຄຳເຫັນຕໍ່ແອັບໄດ້ */
  const post = async (id) => { if (same(id, 0)) return { ID: 0 }; const p = await db.find('Posts', id); if (!p) throw notFound('ບໍ່ພົບໂພສນີ້ (ອາດຖືກລຶບແລ້ວ)'); return p; };
  const countOf = async (t, id) => (await db.all(t)).filter((r) => same(r.PostID, id)).length;

  /** ຍອດລວມແທ້ຂອງທັງແອັບ: ຕົວແອັບ ແລະ ຂ່າວທຸກອັນ */
  async function social() {
    const [likes, shares, comments] = await Promise.all(['PostLikes', 'PostShares', 'PostComments'].map((t) => db.all(t)));
    return { likes: likes.length, shares: shares.length, comments: comments.length };
  }
  const appSocial = async (me) => ({ liked: (await db.all('PostLikes')).some((l) => same(l.PostID, 0) && same(l.UserID, me.ID)), total: await social() });

  /** liked = true/false ກຳນົດສະຖານະໂດຍກົງ: ສົ່ງຊ້ຳບໍ່ເຮັດໃຫ້ຍອດຜິດ */
  const like = (me, id, liked) => db.lock('like:' + me.ID, async () => {
    await post(id);
    const has = (l) => same(l.PostID, id) && same(l.UserID, me.ID);
    if (!liked) await db.removeWhere('PostLikes', has);
    else if (!(await db.all('PostLikes')).some(has)) await db.insert('PostLikes', { PostID: Number(id), UserID: me.ID, CreatedAt: now() });
    return { liked, likes: await countOf('PostLikes', id) };
  });
  const share = (me, id) => db.lock('share:' + me.ID, async () => {
    await post(id);
    if (!(await db.all('PostShares')).some((s) => same(s.PostID, id) && same(s.UserID, me.ID))) await db.insert('PostShares', { PostID: Number(id), UserID: me.ID, CreatedAt: now() });
    return { shares: await countOf('PostShares', id) };
  });
  async function comments(id, meId) {
    await post(id);
    const people = by(await db.all('Users'), 'ID');
    return (await db.all('PostComments')).filter((c) => same(c.PostID, id)).sort((a, b) => a.ID - b.ID).map((c) => {
      const u = people.get(String(c.UserID));
      return { id: c.ID, name: u?.FullName || c.UserName, photoUrl: imageUrl(u ? u.PhotoURL : ''), text: c.Text, createdAt: c.CreatedAt, mine: !!meId && same(c.UserID, meId) };
    });
  }
  async function addComment(me, id, b) {
    const t = text(b?.text, 'ຄຳຄິດເຫັນ', { max: 500, multiline: true });
    await post(id);
    if (limiter.count('cm:' + me.ID) >= 30) throw tooMany();
    limiter.hit('cm:' + me.ID, 600000);
    await db.insert('PostComments', { PostID: Number(id), UserID: me.ID, UserName: me.OrgName || me.FullName, PhotoURL: '', Text: t, CreatedAt: now() });
    events.toAll({ type: 'comments', id: Number(id) });
  }
  async function removeComment(id, me /* null = ຜູ້ດູແລ */) {
    const c = await db.find('PostComments', id);
    if (!c) throw notFound('ບໍ່ພົບຄຳຄິດເຫັນ');
    if (me && !same(c.UserID, me.ID)) throw forbidden('ລຶບໄດ້ສະເພາະຄຳຄິດເຫັນຂອງຕົນເອງ');
    await db.remove('PostComments', id);
    events.toAll({ type: 'comments', id: c.PostID });
  }
  async function postRec(b) {
    const r = { Title: text(b?.title, 'ຫົວຂໍ້', { max: 150 }), Content: text(b?.content, 'ເນື້ອຫາ', { min: 0, max: 5000, multiline: true }) };
    if (b.imageUrl !== undefined) { if (b.imageUrl && !(await files.owned(b.imageUrl, 'admin'))) throw bad('ຮູບບໍ່ຖືກຕ້ອງ'); r.ImageURL = b.imageUrl || ''; }
    return r;
  }
  async function addPost(b) {
    const p = await db.insert('Posts', { ImageURL: '', ...(await postRec(b)), CreatedAt: now() });
    events.toAll({ type: 'posts' });
    if (b.notify === true) background(push.toEveryone({ type: 'post', title: p.Title, body: String(p.Content).slice(0, 120), path: '#/post/' + p.ID }));
    return { id: p.ID };
  }
  async function editPost(id, b) {
    if (same(id, 0)) throw notFound();
    const old = await post(id), rec = await postRec(b);
    await db.update('Posts', id, rec);
    if (rec.ImageURL !== undefined && rec.ImageURL !== old.ImageURL) await files.drop(old.ImageURL).catch(() => {});
    events.toAll({ type: 'posts' });
  }
  async function removePost(id) {
    if (same(id, 0)) throw notFound();
    const p = await post(id);
    await db.remove('Posts', id);
    for (const t of ['PostLikes', 'PostShares', 'PostComments']) await db.removeWhere(t, (r) => same(r.PostID, id));
    await files.drop(p.ImageURL).catch(() => {});
    events.toAll({ type: 'posts' });
  }

  // ---------- ຍ້າຍຮູບ ແລະ ສຽງເກົ່າອອກຈາກ Google Drive ----------
  async function driveLinks() {
    const out = [];
    for (const u of await db.all('Users')) if (driveId(u.PhotoURL)) out.push({ table: 'Users', id: u.ID, col: 'PhotoURL', url: u.PhotoURL, kind: 'image', owner: 'u' + u.ID });
    for (const p of await db.all('Posts')) if (driveId(p.ImageURL)) out.push({ table: 'Posts', id: p.ID, col: 'ImageURL', url: p.ImageURL, kind: 'image', owner: 'admin' });
    for (const s of await db.all('Settings')) if (/URL$/.test(s.Key) && driveId(s.Value)) out.push({ table: 'Settings', id: s.Key, col: 'Value', url: s.Value, kind: s.Key === 'LogoURL' ? 'image' : 'audio', owner: 'admin' });
    return out;
  }
  async function migrateDrive(fetchImpl = fetch) {
    const list = await driveLinks(), failed = []; let moved = 0;
    for (const x of list.slice(0, 40)) {                        // ເທື່ອລະ 40 ໄຟລ໌ ເພື່ອບໍ່ໃຫ້ໝົດເວລາ
      try {
        const id = driveId(x.url);
        // ຮູບ: ໃຊ້ສະບັບຫຍໍ້ຂອງ Drive ກ່ອນ ເພາະຕົ້ນສະບັບອາດໃຫຍ່ເກີນ
        const src = x.kind === 'image' ? 'https://drive.google.com/thumbnail?sz=w1280&id=' + id : 'https://drive.usercontent.google.com/download?export=download&id=' + id;
        const res = await fetchImpl(src, { signal: AbortSignal.timeout(20000) });
        if (!res.ok) throw new Error('Drive ຕອບ ' + res.status);
        const url = await files.save(Buffer.from(await res.arrayBuffer()), x.kind, x.owner);
        await db.update(x.table, x.id, { [x.col]: url }); moved++;
      } catch (e) { failed.push(`${x.table} ${x.id}: ${e.message}`); }
    }
    return { moved, failed, remaining: (await driveLinks()).length };
  }
  return { settings, saveSettings, about, addAbout, editAbout, removeAbout: (id) => db.remove('AboutTopics', id),
    contacts, addContact, editContact, removeContact, addItem, editItem, removeItem: (id) => db.remove('ComplaintSubTopics', id),
    posts, social, appSocial, like, share, comments, addComment, removeComment, addPost, editPost, removePost, driveLinks, migrateDrive };
}
