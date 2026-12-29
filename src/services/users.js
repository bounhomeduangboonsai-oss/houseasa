import { bad, unauthorized, forbidden, tooMany, conflict } from '../lib/errors.js';
import { hashPassword, verifyPassword } from '../lib/security.js';
import { CODES } from '../../public/js/regions.js';
import { CSO_DOC, ID_CARD, SHOTS } from '../../public/js/docs.js';
import { same, text, oneOf, age, phone, intlPhone, imageUrl, samePhone } from '../lib/util.js';

export const GENDERS = ['ຊາຍ', 'ຍິງ', 'ອື່ນໆ'];
/** 1 ອົງກອນ 1 ບັນຊີ: ທຽບຊື່ໂດຍບໍ່ສົນຍະຫວ່າງ, ເຄື່ອງໝາຍ ແລະ ຄຳວ່າ ສະມາຄົມ/ອົງກອນ ຢູ່ໜ້າ */
const orgKey = (s) => String(s || '').toLowerCase().replace(/[\s.,()'"“”‘’\u200b-]/g, '').replace(/^(ສະມາຄົມ|ອົງກອນ|ອົງການ)/, '');
/** ຊື່ສະມາຄົມ ຖ້າລົງທະບຽນໃນນາມສະມາຄົມ, '' ຖ້າສ່ວນຕົວ (ລວມບັນຊີເກົ່າ) */
export const orgOf = (u) => (u?.AccountType === 'CSO' ? String(u.OrgName || '') : '');
export const HELP_MODES = ['Online', 'Offline'];
export const modesOf = (u) => String(u?.HelpModes || '').split(',').filter((m) => HELP_MODES.includes(m));
export const verified = (u) => u?.DocStatus === 'Verified';
const TTL = 30 * 24 * 3600000, WINDOW = 15 * 60000;
const DUP_PHONE = 'ເບີໂທລະສັບນີ້ຖືກລົງທະບຽນແລ້ວ ກະລຸນາໃສ່ເບີອື່ນ';

export function createUsers(ctx) {
  const { db, tokens, limiter, cfg, now, files, events, log } = ctx;
  const issue = (u) => tokens.issue({ t: 'u', id: u.ID, fp: tokens.fingerprint(u.Password), exp: Date.now() + TTL });
  const newPassword = (v) => { const s = text(v, 'ລະຫັດຜ່ານ', { min: 8, max: 100 }); return s; };
  /** ລົງໃນນາມສ່ວນຕົວ ຫຼື ສະມາຄົມ (CSO) */
  function account(b) {
    const AccountType = oneOf(b?.accountType ?? 'Person', ['Person', 'CSO'], 'ການລົງທະບຽນໃນນາມ');
    const OrgName = AccountType === 'CSO' ? text(b?.orgName, 'ຊື່ອົງກອນ', { max: 150 }) : ''; if (OrgName && !orgKey(OrgName)) throw bad('ກະລຸນາໃສ່ຊື່ເຕັມຂອງອົງກອນ');
    return { AccountType, OrgName };
  }
  const taken = (rows, name, exceptId) => { if (name && rows.some((x) => !same(x.ID, exceptId) && orgKey(orgOf(x)) === orgKey(name))) throw conflict('ອົງກອນນີ້ມີບັນຊີແລ້ວ. 1 ອົງກອນ ມີໄດ້ 1 ບັນຊີ. ຖ້າທ່ານເປັນຜູ້ຮັບຜິດຊອບ ກະລຸນາຕິດຕໍ່ຜູ້ດູແລໂຄງການ', 'org_taken'); };
  const isOrg = (u) => u.UserType === 'Org';                       // ຜູ້ຕາງໜ້າມີບັນຊີສ່ວນຕົວດ້ວຍເບີດຽວກັນໄດ້
  const docKind = (v, org) => { if (v === ID_CARD && !org) throw bad('ກະລຸນາເລືອກວ່າ ບັດປະຈຳຕົວ ອັນເກົ່າ ຫຼື ອັນໃໝ່.' + STALE); const t = oneOf(v, Object.keys(SHOTS), 'ປະເພດເອກະສານ'); if ((t === CSO_DOC) !== !!org) throw bad(org ? 'ບັນຊີອົງກອນໃຊ້ໃບອະນຸຍາດອົງກອນ' : 'ໃບອະນຸຍາດໃຊ້ໄດ້ສະເພາະບັນຊີອົງກອນ'); return t; };
  const STALE = ' ຖ້າບໍ່ເຫັນຊ່ອງນີ້ ກະລຸນາປິດແອັບ ແລ້ວເປີດຄືນ.';
  /** ກວດຈຳນວນຮູບຕາມຊະນິດເອກະສານ. ຮັບ base64 ຫຼື Buffer */
  function shots(type, list) {
    const need = SHOTS[type], bufs = (Array.isArray(list) ? list : []).slice(0, 10).map((x, i) => (Buffer.isBuffer(x) ? (files.check(x, 'image'), x) : files.fromBase64(x, 'image', need[i] || 'ຮູບ')));
    if (bufs.length !== need.length) throw bad(`${type} ຕ້ອງມີ ${need.length} ຮູບ: ${need.join(', ')}.${STALE}`);
    if (bufs.some((b, i) => bufs.slice(0, i).some((x) => x.equals(b)))) throw bad('ມີຮູບຊ້ຳກັນ. ກະລຸນາເລືອກຮູບໃໝ່ໃຫ້ແຕ່ລະຊ່ອງ');
    return bufs;
  }
  const area = (b) => ({ Province: oneOf(b?.province, CODES, 'ແຂວງ'), District: text(b?.district ?? '', 'ເມືອງ', { min: 0, max: 80 }) });
  function helpModes(v) {
    const list = Array.isArray(v) ? HELP_MODES.filter((m) => v.includes(m)) : [];
    if (!list.length) throw bad('ກະລຸນາເລືອກຮູບແບບການຊ່ວຍເຫຼືອຢ່າງໜ້ອຍ 1 ຢ່າງ');
    return list.join(',');
  }
  function image(b64, label, required) {
    if (!b64) { if (required) throw bad(`ກະລຸນາເລືອກ${label}`); return null; }
    return files.fromBase64(b64, 'image', label);
  }

  /** ຄະແນນສະເລ່ຍຂອງທຸກຄົນ ແຍກຕາມບົດບາດ */
  async function ratingMap() {
    const m = await db.memo('ratings', 'Ratings', (rows) => {
      const t = new Map();
      for (const r of rows) { const k = r.Direction + ':' + r.RateeID, c = t.get(k) || { sum: 0, count: 0 }; c.sum += Number(r.Stars) || 0; c.count++; t.set(k, c); }
      return t;
    });
    return (u) => {
      const c = m.get((u.UserType === 'Volunteer' ? 'toVolunteer:' : 'toRequester:') + u.ID);
      return c ? { average: Math.round(c.sum / c.count * 10) / 10, count: c.count } : { average: 0, count: 0 };
    };
  }
  /** ຮັບວຽກໄດ້ບໍ: ອາສາສະໝັກຕ້ອງຜ່ານການກວດເອກະສານກ່ອນ (ຜູ້ດູແລປິດກົດນີ້ໄດ້) */
  const strict = async () => (await ctx.content.settings()).VerifyVolunteers === 'yes';
  const mayHelp = async (u) => u.UserType === 'Volunteer' && (verified(u) || !(await strict()));
  async function helpers(mode, province) { const all = !(await strict()); return (await db.all('Users')).filter((u) => u.UserType === 'Volunteer' && u.Status !== 'Suspended' && u.Status !== 'Deleted' && (all || verified(u))).filter((u, i, list) => {
    // ແຈ້ງສະເພາະຄົນທີ່ຊ່ວຍຮູບແບບນີ້ໄດ້; ຖ້າບໍ່ມີໃຜເລີຍ ໃຫ້ແຈ້ງທຸກຄົນ
    return !mode || modeFits(u, mode) || !list.some((x) => modeFits(x, mode)); }).filter((u, i, list) => {
    // ອັອບລາຍ: ແຈ້ງຄົນໃນແຂວງດຽວກັນ (ລວມຄົນທີ່ຍັງບໍ່ໄດ້ໃສ່ແຂວງ); ຖ້າທັງແຂວງບໍ່ມີອາສາສະໝັກ ແຈ້ງທົ່ວປະເທດ
    const near = (x) => !x.Province || x.Province === province; return mode === 'Online' || !province || near(u) || !list.some((x) => x.Province === province); }).map((u) => u.ID); }
  const modeFits = (u, mode) => !modesOf(u).length || modesOf(u).includes(mode);
  async function profile(u) {
    return {
      id: u.ID, username: u.Username, fullName: u.FullName, age: u.Age, gender: u.Gender, phone: String(u.Phone ?? ''), whatsapp: String(u.WhatsApp ?? ''),
      userType: u.UserType, photoUrl: imageUrl(u.PhotoURL), createdAt: u.CreatedAt,
      rating: (await ratingMap())(u), accountType: u.AccountType === 'CSO' ? 'CSO' : 'Person', orgName: orgOf(u), province: u.Province || '', district: u.District || '', canHelp: await mayHelp(u), hidePhone: u.HidePhone === 'yes', helpModes: modesOf(u), documentType: u.DocType || '', documentStatus: u.DocStatus || '', documentNote: u.DocNote || '', helpCount: Number(u.UserType === 'Volunteer' ? u.HelpedCount : u.ReceivedHelpCount) || 0
    };
  }

  async function authenticate(token) {
    const p = tokens.read(token);
    if (!p || p.t !== 'u') throw unauthorized();
    const u = await db.find('Users', p.id);
    if (!u || u.Status === 'Deleted' || tokens.fingerprint(u.Password) !== p.fp) throw unauthorized();
    if (u.Status === 'Suspended') throw unauthorized('ບັນຊີນີ້ຖືກລະງັບ ກະລຸນາຕິດຕໍ່ຜູ້ດູແລລະບົບ');
    return u;
  }

  async function register(body, ip) {
    if (limiter.count('reg:' + ip) >= 300) throw tooMany();
    const username = text(body?.username, 'ຊື່ຜູ້ໃຊ້', { min: 3, max: 40 });
    if (/\s/.test(username)) throw bad('ຊື່ຜູ້ໃຊ້ຕ້ອງບໍ່ມີຍະຫວ່າງ');
    const password = newPassword(body?.password);
    if (password.toLowerCase() === username.toLowerCase()) throw bad('ລະຫັດຜ່ານຕ້ອງບໍ່ຄືກັບຊື່ຜູ້ໃຊ້');
    const ph = phone(body?.phone), acc = account(body), org = !!acc.OrgName;
    const rec = {
      Username: username, Password: '', FullName: text(body?.fullName, 'ຊື່ ແລະ ນາມສະກຸນ', { max: 100 }), Age: org ? '' : age(body?.age),
      Gender: org ? '' : oneOf(body?.gender, GENDERS, 'ເພດ'), Phone: ph, WhatsApp: phone(body?.whatsapp, 'ເບີ WhatsApp', false) || ph,
      UserType: org ? 'Org' : oneOf(body?.userType, ['Helper', 'Volunteer'], 'ປະເພດສະມາຊິກ'), AvgRating: 0, RatingCount: 0, CreatedAt: now(),
      PhotoURL: '', HelpedCount: 0, ReceivedHelpCount: 0, FcmTokens: '[]', WebPush: '[]', Status: 'Active',
      ...acc, ...area(body), HelpModes: org ? '' : helpModes(body?.helpModes), DocType: '', DocID: '', DocStatus: '', DocNote: ''
    };
    const rules = await ctx.content.settings();
    const photo = image(body?.photo, 'ຮູບຂອງທ່ານ', !org && rules.RequirePhoto === 'yes');
    const sent = (Array.isArray(body?.documents) ? body.documents : [body?.document]).filter(Boolean), docType = sent.length ? org ? CSO_DOC : docKind(body?.documentType, '') : '';
    if (!sent.length && rules.RequireDocument === 'yes') throw bad('ກະລຸນາເລືອກຮູບເອກະສານອ້າງອີງ');
    const docs = sent.length ? shots(docType, sent) : null;
    if (body?.acceptPolicy !== true) throw bad('ກະລຸນາຍອມຮັບນະໂຍບາຍຄວາມເປັນສ່ວນຕົວກ່ອນ');
    rec.Password = await hashPassword(password);
    limiter.hit('reg:' + ip, 3600000);
    let u = await db.insert('Users', rec, { check: (rows) => {
      if (rows.some((x) => String(x.Username).toLowerCase() === username.toLowerCase())) throw conflict('ຊື່ຜູ້ໃຊ້ນີ້ຖືກໃຊ້ແລ້ວ ກະລຸນາເລືອກຊື່ອື່ນ', 'username_taken');
      taken(rows, acc.OrgName);
      if (rows.some((x) => isOrg(x) === org && samePhone(x.Phone, ph))) throw conflict(DUP_PHONE, 'phone_taken');
    } });
    if (photo || docs) {
      const patch = {};
      try {
        if (photo) patch.PhotoURL = await files.save(photo, 'image', 'u' + u.ID);
        if (docs) Object.assign(patch, { DocID: await files.saveDocuments(docs, 'u' + u.ID), DocType: docType, DocStatus: 'Pending' });
        u = await db.update('Users', u.ID, patch);
      } catch (e) {                                              // ເກັບຮູບບໍ່ສຳເລັດ: ບໍ່ປະບັນຊີເຄິ່ງໆກາງໆໄວ້
        await files.drop(patch.PhotoURL).catch(() => {}); await files.dropDocument(patch.DocID).catch(() => {});
        await db.remove('Users', u.ID); throw e;
      }
    }
    ctx.impact.count({ [org ? 'NewOrgs' : u.UserType === 'Volunteer' ? 'NewVolunteers' : 'NewHelpers']: 1 }, u.Province);
    ctx.admin.alert({ title: docs ? 'ມີສະມາຊິກໃໝ່ ລໍຖ້າກວດເອກະສານ' : 'ມີສະມາຊິກໃໝ່', body: `${orgOf(u) || u.FullName} (${org ? 'ອົງກອນ' : u.UserType === 'Volunteer' ? 'ອາສາສະໝັກ' : 'ຜູ້ຂໍຄວາມຊ່ວຍເຫຼືອ'})`, path: 'admin#/members', province: u.Province });
    return { token: issue(u), user: await profile(u) };
  }

  async function login(body, ip) {
    const name = String(body?.username ?? '').trim().toLowerCase(), pass = String(body?.password ?? '').trim();
    if (!name || !pass) throw bad('ກະລຸນາປ້ອນຊື່ຜູ້ໃຊ້ ແລະ ລະຫັດຜ່ານ');
    if (name.length > 100 || pass.length > 200) throw bad('ຊື່ຜູ້ໃຊ້ ຫຼື ລະຫັດຜ່ານ ບໍ່ຖືກຕ້ອງ');
    const k1 = 'login:' + name + ':' + ip, k2 = 'login:' + name, k3 = 'loginip:' + ip;
    if (limiter.count(k1) >= 10 || limiter.count(k2) >= 60 || limiter.count(k3) >= 500) throw tooMany('ໃສ່ລະຫັດຜິດຫຼາຍເທື່ອເກີນໄປ ກະລຸນາລໍຖ້າ 15 ນາທີ ແລ້ວລອງໃໝ່');
    let u = (await db.all('Users')).find((x) => x.Status !== 'Deleted' && String(x.Username).trim().toLowerCase() === name);
    let v = { ok: false };
    try { v = await verifyPassword(pass, u ? u.Password : 's2$16384$AAAAAAAAAAAAAAAAAAAAAA$AA', cfg.legacyPepper); }
    catch (e) {
      if (e.code !== 'NO_PEPPER') throw e;
      log.error('login', 'ບັນຊີເກົ່າເຂົ້າບໍ່ໄດ້: ຕ້ອງຕັ້ງ PASSWORD_PEPPER ໃຫ້ຄືກັບໃນ Apps Script');
      throw forbidden('ລະບົບຍັງຕັ້ງຄ່າບໍ່ຄົບສຳລັບບັນຊີເກົ່າ ກະລຸນາແຈ້ງຜູ້ດູແລລະບົບ');
    }
    if (!u || !v.ok) {
      log.info('login', 'ບໍ່ສຳເລັດ: ' + (u ? 'ພົບບັນຊີ ID ' + u.ID + ' ແຕ່ລະຫັດບໍ່ກົງ (ຮູບແບບ ' + (/^(v1|s2)\$/.exec(String(u.Password))?.[1] || 'ເກົ່າ') + ')' : 'ບໍ່ມີຊື່ຜູ້ໃຊ້ນີ້'));
      [k1, k2, k3].forEach((k) => limiter.hit(k, WINDOW));
      throw bad('ຊື່ຜູ້ໃຊ້ ຫຼື ລະຫັດຜ່ານ ບໍ່ຖືກຕ້ອງ', 'bad_login');
    }
    if (u.Status === 'Suspended') throw forbidden('ບັນຊີນີ້ຖືກລະງັບ ກະລຸນາຕິດຕໍ່ຜູ້ດູແລລະບົບ');
    limiter.reset(k1); limiter.reset(k2);
    if (v.upgrade) u = await db.update('Users', u.ID, { Password: await hashPassword(pass) });
    return { token: issue(u), user: await profile(u) };
  }

  async function updateMe(me, body) {
    const patch = {}; let staleDoc = '';
    if (body.fullName !== undefined) patch.FullName = text(body.fullName, 'ຊື່ ແລະ ນາມສະກຸນ', { max: 100 });
    if (body.age !== undefined) patch.Age = age(body.age);
    if (body.gender !== undefined) patch.Gender = oneOf(body.gender, GENDERS, 'ເພດ');
    if (body.phone !== undefined) patch.Phone = phone(body.phone);
    if (body.whatsapp !== undefined) patch.WhatsApp = phone(body.whatsapp, 'ເບີ WhatsApp', false) || patch.Phone || me.Phone;
    if (body.helpModes !== undefined) patch.HelpModes = helpModes(body.helpModes);
    if (body.province !== undefined) Object.assign(patch, area(body));
    if (body.orgName !== undefined && isOrg(me)) {
      const next = account({ accountType: 'CSO', orgName: body.orgName });
      if (next.OrgName !== orgOf(me)) {
        Object.assign(patch, next);
        if (me.DocStatus) { Object.assign(patch, { DocStatus: '', DocType: '', DocID: '', DocNote: '' }); staleDoc = me.DocID; }   // ປ່ຽນຊື່ອົງກອນ: ຕ້ອງກວດຄືນ
      }
    }
    if (body.hidePhone !== undefined) patch.HidePhone = body.hidePhone === true ? 'yes' : '';
    if (body.photoUrl !== undefined) {
      if (body.photoUrl && !(await files.owned(body.photoUrl, 'u' + me.ID))) throw bad('ຮູບບໍ່ຖືກຕ້ອງ');
      patch.PhotoURL = body.photoUrl || '';
    }
    const u = await db.lock('insert:Users', async () => {        // lock ດຽວກັບການສະໝັກ ເພື່ອກັນເບີຊ້ຳ
      taken(await db.all('Users'), patch.OrgName, me.ID);
      if (patch.Phone && (await db.all('Users')).some((x) => !same(x.ID, me.ID) && isOrg(x) === isOrg(me) && samePhone(x.Phone, patch.Phone))) throw conflict(DUP_PHONE, 'phone_taken');
      return db.update('Users', me.ID, patch);
    });
    if (patch.PhotoURL !== undefined && me.PhotoURL !== patch.PhotoURL) await files.drop(me.PhotoURL).catch(() => {});
    if (staleDoc) await files.dropDocument(staleDoc).catch(() => {});
    return profile(u);
  }

  /** ສົ່ງເອກະສານໃໝ່ (ສະມາຊິກເກົ່າ ຫຼື ເອກະສານບໍ່ຜ່ານ) */
  async function submitDocument(me, type, images) {
    const id = await files.saveDocuments(shots(docKind(type, orgOf(me)), images), 'u' + me.ID);
    const u = await db.update('Users', me.ID, { DocType: type, DocID: id, DocStatus: 'Pending', DocNote: '' });
    await files.dropDocument(me.DocID).catch(() => {});
    ctx.admin.alert({ title: 'ມີເອກະສານລໍຖ້າກວດ', body: orgOf(u) || u.FullName, path: 'admin#/members', province: u.Province });
    return profile(u);
  }

  async function checkPassword(me, pass) {
    const k = 'pw:' + me.ID;
    if (limiter.count(k) >= 10) throw tooMany();
    if (!(await verifyPassword(String(pass ?? '').trim(), me.Password, cfg.legacyPepper)).ok) { limiter.hit(k, WINDOW); throw bad('ລະຫັດຜ່ານປັດຈຸບັນບໍ່ຖືກຕ້ອງ'); }
  }
  async function changePassword(me, body) {
    await checkPassword(me, body?.current);
    const u = await db.update('Users', me.ID, { Password: await hashPassword(newPassword(body?.next)) });
    events.kick(me.ID);
    return { token: issue(u) };                                  // token ເກົ່າໃນເຄື່ອງອື່ນໃຊ້ບໍ່ໄດ້ອີກ
  }

  /** ລຶບບັນຊີ: ລ້າງຂໍ້ມູນສ່ວນຕົວ ແຕ່ເກັບແຖວ (ID) ໄວ້ ເພື່ອບໍ່ໃຫ້ຄົນໃໝ່ໄດ້ ID ແລະ ຄະແນນຂອງຄົນເກົ່າ */
  async function erase(id, deletedBy = 'admin') {
    const u = await db.find('Users', id);
    if (!u) return;
    const reqs = await db.all('Requests');
    if (reqs.some((r) => r.Status === 'Accepted' && (same(r.VolunteerID, id) || same(r.RequesterID, id)))) throw conflict('ຍັງມີວຽກທີ່ກຳລັງດຳເນີນຢູ່ ກະລຸນາສຳເລັດ, ຄືນ ຫຼື ຍົກເລີກກ່ອນລຶບບັນຊີ');
    for (const r of reqs) {
      if (same(r.RequesterID, id)) await ctx.requests.drop(r);
      else if (same(r.VolunteerID, id)) await db.update('Requests', r.ID, { VolunteerName: 'ບັນຊີທີ່ລຶບແລ້ວ' });
    }
    await ctx.notices.forget(id);
    await ctx.impact.forget(id);
    await ctx.chat.drop((m) => same(m.SenderID, id) || same(m.ToID, id));
    for (const t of ['PostLikes', 'PostShares', 'PostComments']) await db.removeWhere(t, (x) => same(x.UserID, id));
    await files.drop(u.PhotoURL).catch(() => {});
    await files.dropDocument(u.DocID).catch(() => {});
    await db.update('Users', id, { Username: '', Password: '', FullName: 'ບັນຊີທີ່ລຶບແລ້ວ', Age: '', Gender: '', Phone: '', WhatsApp: '', PhotoURL: '', HelpModes: '', DocType: '', DocID: '', DocStatus: '', DocNote: '', FcmTokens: '[]', WebPush: '[]', UserType: 'Deleted', Status: 'Deleted', AccountType: '', OrgName: '', District: '', DeletedBy: deletedBy });
    events.kick(id); events.toVolunteers({ type: 'requests' }); events.toAll({ type: 'posts' });
  }
  async function deleteMe(me, body) { await checkPassword(me, body?.password); await erase(me.ID, 'self'); }

  async function stats(province) {
    const us = (await db.all('Users')).filter((u) => u.Status !== 'Deleted' && (!province || u.Province === province));
    const n = (t) => us.filter((u) => u.UserType === t).length;
    return { orgs: n('Org'), helpers: n('Helper'), volunteers: n('Volunteer'), total: us.length, helped: us.reduce((s, u) => s + (Number(u.HelpedCount) || 0), 0) };
  }
  return { register, login, authenticate, profile, ratingMap, updateMe, submitDocument, changePassword, deleteMe, erase, stats, mayHelp, helpers };
}
