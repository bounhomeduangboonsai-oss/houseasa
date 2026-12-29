import { html, icon, $, ago, dayText, createApi, toast, ask, busy, submit, badge, avatar, stars, field, empty, shrinkImage, choice, modeText, DOC_STATUS, HOURS, orgTag, select } from './lib.js';
import { SHOTS } from './docs.js';
import { PROVINCES, provinceName, areaText } from './regions.js';
import { longDay, monthName } from './certificate.js';
import { kindName } from './notices.js';
import { player, play } from './voice.js';
import { isNative, enablePush, disablePush, thisDevice, pushState } from './push.js';

const root = $('#root'), KEY = 'houseasa_admin';
let token = ''; try { token = sessionStorage.getItem(KEY) || ''; } catch { /* ໂໝດສ່ວນຕົວ */ }
const setToken = (t) => { token = t; try { t ? sessionStorage.setItem(KEY, t) : sessionStorage.removeItem(KEY); } catch { /* ໂໝດສ່ວນຕົວ */ } };
const open = createApi({ base: '/api', getToken: () => '', onExpired: () => {} });
const api = createApi({ base: '/api/admin', getToken: () => token, onExpired: (e) => { setToken(''); toast(e.message, { kind: 'error' }); render(); } });
const TYPE = { Helper: 'ຜູ້ຂໍຄວາມຊ່ວຍເຫຼືອ', Volunteer: 'ອາສາສະໝັກ', Org: 'ອົງກອນ' };
const NAV = [['overview', 'gauge', 'ພາບລວມ'], ['members', 'users', 'ສະມາຊິກ'], ['requests', 'list', 'ຄຳຂໍ'], ['reports', 'shield', 'ລາຍງານບັນຫາ'], ['certificates', 'star', 'ໃບຢັ້ງຢືນ'], ['monthly', 'log', 'ລາຍງານປະຈຳເດືອນ'], ['notices', 'megaphone', 'ປະກາດອົງກອນ'], ['posts', 'news', 'ຂ່າວ'], ['project', 'map', 'ຂໍ້ມູນໂຄງການ'], ['texts', 'text', 'ຂໍ້ຄວາມ ແລະ ໂລໂກ້'], ['about', 'info', 'ກ່ຽວກັບໂຄງການ'], ['contacts', 'contact', 'ຊ່ອງທາງຕິດຕໍ່'], ['backups', 'download', 'ສຳຮອງຂໍ້ມູນ'], ['staff', 'key', 'ຜູ້ດູແລແຂວງ'], ['log', 'log', 'ບັນທຶກການແກ້ໄຂ']];
/** ເມນູຂອງຜູ້ດູແລແຂວງ */
const STAFF_NAV = ['overview', 'members', 'requests', 'reports', 'certificates', 'monthly', 'notices', 'mypass'];
let who = null;
const nav = () => (who?.root ? NAV : [...NAV.filter(([n]) => STAFF_NAV.includes(n)), ['mypass', 'key', 'ປ່ຽນລະຫັດຜ່ານ']]);
const provincePick = () => who?.root && select('province', 'ແຂວງ', [['', 'ທຸກແຂວງ'], ...PROVINCES, ['none', 'ຍັງບໍ່ໄດ້ໃສ່ແຂວງ']], '', { id: 'province', required: false });
const pager = (d) => d.pages > 1 && html`<nav class="pager" aria-label="ໜ້າລາຍການ"><button type="button" class="btn small" data-do="page" data-page="${d.page - 1}"${d.page === 1 && html` disabled`}>ກ່ອນໜ້າ</button><span>ໜ້າ ${d.page} ຈາກ ${d.pages}</span><button type="button" class="btn small" data-do="page" data-page="${d.page + 1}"${d.page === d.pages && html` disabled`}>ຕໍ່ໄປ</button></nav>`;
let data = {}, alerts = {};
const KIND = { daily: 'ປະຈຳມື້', delete: 'ກ່ອນລຶບ', manual: 'ສຳຮອງເອງ' };
const PART = { Posts: 'ຂ່າວ', AboutTopics: 'ກ່ຽວກັບໂຄງການ', ComplaintTopics: 'ຫົວຂໍ້ຕິດຕໍ່', ComplaintSubTopics: 'ລາຍການຕິດຕໍ່' };
const err = html`<p class="form-error" role="alert"></p>`;

const memberRows = () => {
  const list = data.members;
  return html`<div class="scroll"><table class="cards"><caption>${data.paged.total} ບັນຊີ</caption><thead><tr><th>ຊື່</th><th>ປະເພດ</th><th>ເບີໂທ</th><th>ເອກະສານ</th><th>ຄະແນນ</th><th><span class="sr">ຈັດການ</span></th></tr></thead><tbody>
    ${list.map((m) => html`<tr><td><strong>${m.org || m.fullName}</strong><small>${m.username}, ${m.org ? 'ຜູ້ຕາງໜ້າ ' + m.fullName : `${m.age} ປີ, ${m.gender}`}</small><small>${areaText(m.district, m.province) || 'ຍັງບໍ່ໄດ້ໃສ່ແຂວງ'}</small>${m.status === 'Suspended' && html`<span class="off">ຖືກລະງັບ</span>`}</td><td>${TYPE[m.userType] || m.userType}${!m.org && html`<small>${m.userType === 'Volunteer' ? 'ຊ່ວຍ ' + m.helped : 'ໄດ້ຮັບ ' + m.received} ຄັ້ງ</small>`}</td><td>${m.phone}<small>${modeText(m.helpModes)}</small></td><td>${DOC_STATUS[m.documentStatus]}<small>${m.documentType}</small></td><td>${stars(m.rating)}</td><td><button type="button" class="btn small" data-do="member" data-id="${m.id}">ຈັດການ<span class="sr"> ${m.fullName}</span></button></td></tr>`)}</tbody></table></div>${pager(data.paged)}`;
};
const requestRows = () => {
  const list = data.requests;
  return list.length ? html`<div class="scroll"><table class="cards"><caption>${data.paged.total} ຄຳຂໍ</caption><thead><tr><th>ຄຳຂໍ</th><th>ຜູ້ຂໍ / ອາສາສະໝັກ</th><th>ວັນເວລາ</th><th>ສະຖານະ</th><th><span class="sr">ຈັດການ</span></th></tr></thead><tbody>
    ${list.map((r) => html`<tr><td><strong>${r.topic}</strong><small>${r.province && provinceName(r.province) + ', '}${modeText([r.mode])}${r.origin.name && `, ${r.origin.name} ໄປ ${r.dest.name}`}${r.voice && ', ມີສຽງ'}</small></td><td>${r.requester?.name}<small>${r.volunteer?.name || 'ຍັງບໍ່ມີອາສາສະໝັກ'}</small></td><td>${dayText(r.date)} ${r.time}<small>ສົ່ງ ${ago(r.createdAt)}</small></td><td>${badge(r.status)}</td><td>${['pending', 'accepted'].includes(r.status) && html`<button type="button" class="btn small" data-do="cancel-request" data-id="${r.id}">ຍົກເລີກ<span class="sr"> ${r.topic}</span></button>`}</td></tr>`)}</tbody></table></div>${pager(data.paged)}` : empty('list', 'ບໍ່ມີຄຳຂໍ', 'ບໍ່ມີຄຳຂໍໃນສະຖານະນີ້.');
};
const exporter = (what) => (!who?.root ? '' : isNative() ? html`<p class="soft">ດາວໂຫຼດ CSV ໄດ້ໃນ browser ຄອມພິວເຕີ</p>` : html`<button type="button" class="btn small" data-do="export" data-what="${what}">${icon('download')}ດາວໂຫຼດ CSV</button>`);
/** ໂຫຼດເທື່ອລະ 50 ລາຍການ ຕາມຕົວກັ່ນຕອງໃນໜ້າຈໍ */
let rowSeq = 0;
async function loadRows(kind, page = 1, draw = false) {
  const my = ++rowSeq, val = (id) => $(id)?.value || '', q = new URLSearchParams(kind === 'members' ? { q: val('#f-q'), type: val('#type'), province: val('#province'), page } : { status: val('#status'), province: val('#province'), page });
  const d = await api('GET', `/${kind}?${q}`); if (my !== rowSeq) return;
  data.paged = d; data[kind] = d.rows; if (draw && $('#rows')) { $('#rows').innerHTML = kind === 'members' ? memberRows() : requestRows(); }
}
const views = {
  async overview() {
    const o = await api('GET', '/overview'), s = o.system, dev = await thisDevice().catch(() => null), on = dev && (await api('POST', '/push/state', dev)).on, can = await pushState().catch(() => 'unsupported');
    return html`<h1 tabindex="-1">ພາບລວມ${o.province && ' ' + provinceName(o.province)}</h1>
      <div class="nudge">${icon('bell')}<p>${on ? 'ອຸປະກອນນີ້ຮັບແຈ້ງເຕືອນຜູ້ດູແລຢູ່: ສະມາຊິກໃໝ່, ເອກະສານລໍຖ້າກວດ ແລະ ລາຍງານບັນຫາ' : can === 'unsupported' ? 'browser ນີ້ບໍ່ຮອງຮັບການແຈ້ງເຕືອນ. ໃຊ້ Chrome ຫຼື ແອັບເຮົາອາສາ' : can === 'denied' ? 'ການແຈ້ງເຕືອນຖືກປິດໄວ້ໃນການຕັ້ງຄ່າຂອງ browser' : 'ຮັບແຈ້ງເຕືອນໃນອຸປະກອນນີ້ ເມື່ອມີສະມາຊິກໃໝ່, ເອກະສານ ຫຼື ລາຍງານບັນຫາ'}</p>${on ? html`<button type="button" class="btn small" data-do="push-off">ປິດແຈ້ງເຕືອນ</button>` : !['unsupported', 'denied'].includes(can) && html`<button type="button" class="btn small primary" data-do="push-on">ເປີດແຈ້ງເຕືອນຜູ້ດູແລ</button>`}</div>
      <h2>ຄຳຂໍ</h2><dl class="figures"><div><dt>ລໍຖ້າອາສາສະໝັກ</dt><dd>${o.requests.pending}</dd></div><div><dt>ກຳລັງຊ່ວຍເຫຼືອ</dt><dd>${o.requests.accepted}</dd></div><div><dt>ຊ່ວຍສຳເລັດທັງໝົດ</dt><dd>${o.members.helped}</dd></div><div><dt>ຄະແນນສະເລ່ຍ</dt><dd>${o.rating.count ? o.rating.average : '–'}</dd></div></dl>
      <h2>ສະມາຊິກ</h2><dl class="figures"><div><dt>ອາສາສະໝັກ</dt><dd>${o.members.volunteers}</dd></div><div><dt>ຜູ້ຂໍຄວາມຊ່ວຍເຫຼືອ</dt><dd>${o.members.helpers}</dd></div><div><dt>ອົງກອນ (CSO)</dt><dd>${o.members.orgs}</dd></div><div><dt>ລໍຖ້າກວດເອກະສານ</dt><dd>${o.documentsWaiting}</dd></div>${s && html`<div><dt>ຍັງບໍ່ໄດ້ໃສ່ແຂວງ</dt><dd>${s.noProvince}</dd></div><div><dt>ອຸປະກອນຮັບແຈ້ງເຕືອນ</dt><dd>${s.devices}</dd></div><div><dt>ເປີດແອັບຢູ່ຕອນນີ້</dt><dd>${s.online}</dd></div>`}</dl>
      ${o.waiting.length > 0 && html`<h2>ລໍຖ້າດົນທີ່ສຸດ</h2><div class="scroll"><table><tbody>${o.waiting.map((r) => html`<tr><td><strong>${r.topic}</strong><small>${r.requester?.name}</small></td><td>${ago(r.createdAt)}</td></tr>`)}</tbody></table></div>`}
      ${s && html`<h2>ລະບົບ</h2><div class="block"><p>${s.database}</p><p>ສຳຮອງຂໍ້ມູນຫຼ້າສຸດ: ${s.lastBackup ? ago(s.lastBackup) : 'ຍັງບໍ່ມີ'}</p><p>ແຈ້ງເຕືອນແອັບ Android: ${s.androidPush ? 'ພ້ອມໃຊ້' : 'ຍັງບໍ່ໄດ້ຕັ້ງຄ່າ Firebase'}</p><p>${s.retentionDays > 0 ? `ຄຳຂໍທີ່ສຳເລັດ ຫຼື ຍົກເລີກ ຖືກລຶບອັດຕະໂນມັດຫຼັງ ${s.retentionDays} ວັນ` : 'ບໍ່ລຶບຄຳຂໍເກົ່າ'}</p>
        <div class="inline"><button type="button" class="btn small" data-do="reload">${icon('refresh')}ອ່ານຖານຂໍ້ມູນໃໝ່</button>${s.driveFiles > 0 && html`<button type="button" class="btn small primary" data-do="drive">ຍ້າຍ ${s.driveFiles} ໄຟລ໌ອອກຈາກ Google Drive</button>`}</div><p class="hint">ກົດ “ອ່ານຖານຂໍ້ມູນໃໝ່” ຫຼັງຈາກແກ້ຂໍ້ມູນໃນ Firebase Console ໂດຍກົງ.</p></div>`}`;
  },
  async members() {
    await loadRows('members');
    return html`<h1 tabindex="-1">ສະມາຊິກ</h1><div class="tools">${field('q', 'ຄົ້ນຫາຊື່, ອົງກອນ ຫຼື ເບີໂທ', { type: 'search', required: false })}<div><label for="type">ສະແດງ</label><select id="type"><option value="">ທັງໝົດ</option><option value="Volunteer">ອາສາສະໝັກ</option><option value="Helper">ຜູ້ຂໍຄວາມຊ່ວຍເຫຼືອ</option><option value="Org">ອົງກອນ (CSO)</option><option value="Pending">ລໍຖ້າກວດເອກະສານ</option><option value="Suspended">ຖືກລະງັບ</option></select></div>${provincePick()}${exporter('members')}</div><div id="rows">${memberRows()}</div>`;
  },
  async requests() {
    await loadRows('requests');
    return html`<h1 tabindex="-1">ຄຳຂໍ</h1><div class="tools"><div><label for="status">ສະຖານະ</label><select id="status"><option value="">ທັງໝົດ</option><option value="pending">ລໍຖ້າ</option><option value="accepted">ມີຄົນຮັບແລ້ວ</option><option value="completed">ສຳເລັດ</option><option value="cancelled">ຍົກເລີກ</option></select></div>${provincePick()}${exporter('requests')}</div><div id="rows">${requestRows()}</div>`;
  },
  async posts() {
    data.posts = await api('GET', '/posts');
    const form = (p) => html`<form class="stack" data-form="post" data-id="${p?.id || ''}">${field('title', 'ຫົວຂໍ້', { value: p?.title, maxlength: 150 })}${field('content', 'ເນື້ອຫາ', { type: 'textarea', value: p?.content, required: false, maxlength: 5000, rows: 5 })}
      ${p?.imageUrl && html`<img class="thumb" src="${p.imageUrl}" alt="ຮູບປັດຈຸບັນ"><label class="tick"><input type="checkbox" name="noImage"><span>ລຶບຮູບນີ້ອອກ</span></label>`}${field('image', p?.imageUrl ? 'ປ່ຽນຮູບ' : 'ຮູບປະກອບ', { type: 'file', accept: 'image/*', required: false })}
      ${!p && html`<label class="tick"><input type="checkbox" name="notify"><span>ສົ່ງແຈ້ງເຕືອນຫາສະມາຊິກທຸກຄົນ</span></label>`}${err}<div class="inline"><button class="btn primary">${p ? 'ບັນທຶກ' : 'ໂພສຂ່າວ'}</button>${p && html`<button type="button" class="btn" data-do="comments" data-id="${p.id}">ຄຳຄິດເຫັນ ${p.comments}</button><button type="button" class="btn plain red" data-do="del-post" data-id="${p.id}">ລຶບຂ່າວ</button>`}</div>${p && html`<div id="cm-${p.id}"></div>`}</form>`;
    const soc = (await open('GET', '/config')).social;
    return html`<h1 tabindex="-1">ຂ່າວ</h1><form class="block"><h2>ສຽງຕອບຮັບລວມຂອງແອັບ</h2><p>${soc.likes} ໄລ, ${soc.comments} ຄຳຄິດເຫັນ, ${soc.shares} ແຊ. ນັບຈາກສະມາຊິກແທ້ ທັງຕໍ່ແອັບ ແລະ ຕໍ່ຂ່າວ.</p><button type="button" class="btn small" data-do="comments" data-id="0">ອ່ານຄຳຄິດເຫັນຕໍ່ແອັບ</button><div id="cm-0"></div></form>${wrap(html`<details class="block"${!data.posts.length && html` open`}><summary>ຂຽນຂ່າວໃໝ່</summary>${form()}</details>`)}${data.posts.map((p) => wrap(html`<details class="block" id="post-${p.id}"><summary>${p.title} <span class="soft">${ago(p.createdAt)}, ${p.likes} ໄລ, ${p.comments} ຄຳຄິດເຫັນ, ${p.shares} ແຊ</span></summary>${form(p)}</details>`))}`;
  },
  async project() {
    const { settings: s } = await open('GET', '/config'), f = (k, l, o = {}) => field(k, l, { value: s[k], required: false, ...o }), link = { type: 'url', placeholder: 'https://' };
    const yn = [['yes', 'ບັງຄັບ'], ['no', 'ບໍ່ບັງຄັບ']];
    return html`<h1 tabindex="-1">ຂໍ້ມູນໂຄງການ ແລະ ການລົງທະບຽນ</h1><p class="soft">ຂໍ້ມູນນີ້ສະແດງໃນໜ້າລົງທະບຽນ, ໜ້າເຂົ້າລະບົບ ແລະ ກ່ຽວກັບໂຄງການ. ຊ່ອງທີ່ເປົ່າຫວ່າງຈະບໍ່ສະແດງ.</p><form class="block stack" data-form="texts">
      <h2>ທີ່ຕັ້ງຂອງໂຄງການ</h2>${f('ProjectAddress', 'ທີ່ຢູ່', { type: 'textarea', rows: 2 })}${f('ProjectMapLink', 'ລິ້ງແຜນທີ່', link)}
      <h2>ຊ່ອງທາງການຕິດຕໍ່</h2>${f('ContactPhone', 'ເບີໂທ', { type: 'tel' })}${f('ContactWhatsApp', 'ເບີ WhatsApp', { type: 'tel' })}${f('ContactEmail', 'ອີເມວ', { type: 'email' })}
      <h2>ຊ່ອງທາງການຕິດຕາມ</h2>${f('FacebookLink', 'ລິ້ງ Facebook', link)}${f('TikTokLink', 'ລິ້ງ TikTok', link)}${f('YouTubeLink', 'ລິ້ງ YouTube', link)}${f('WebsiteLink', 'ລິ້ງເວັບໄຊ', link)}
      <h2>ຜູ້ເຊັນໃບຢັ້ງຢືນ</h2>${f('CertSigner', 'ຊື່ ແລະ ນາມສະກຸນ')}${f('CertSignerTitle', 'ຕຳແໜ່ງ', { placeholder: 'ເຊັ່ນ ຫົວໜ້າໂຄງການ' })}
      <h2>ການລົງທະບຽນ</h2>${choice('RequirePhoto', 'ຮູບຂອງສະມາຊິກ', yn, s.RequirePhoto)}${choice('RequireDocument', 'ເອກະສານອ້າງອີງ', yn, s.RequireDocument)}${choice('VerifyVolunteers', 'ອາສາສະໝັກຕ້ອງຜ່ານການກວດເອກະສານກ່ອນຮັບວຽກ', [['yes', 'ຕ້ອງຜ່ານກ່ອນ'], ['no', 'ຮັບວຽກໄດ້ເລີຍ']], s.VerifyVolunteers)}${err}<button class="btn primary">ບັນທຶກ</button></form>`;
  },
  async texts() {
    const { settings: s } = await open('GET', '/config');
    return html`<h1 tabindex="-1">ຂໍ້ຄວາມ ແລະ ໂລໂກ້</h1><form class="block stack" data-form="texts">
      ${field('WelcomeTitle', 'ຂໍ້ຄວາມຕ້ອນຮັບ (ໜ້າເຂົ້າລະບົບ)', { value: s.WelcomeTitle })}${field('TaglineText', 'ຄຳຂວັນ', { value: s.TaglineText })}${field('WelcomeMessage', 'ແນະນຳໂຄງການ', { type: 'textarea', value: s.WelcomeMessage })}${field('PrivacyPolicy', 'ນະໂຍບາຍຄວາມເປັນສ່ວນຕົວ', { type: 'textarea', value: s.PrivacyPolicy, rows: 6 })}${field('FooterText', 'ຂໍ້ຄວາມທ້າຍໜ້າ', { value: s.FooterText })}${err}<button class="btn primary">ບັນທຶກຂໍ້ຄວາມ</button></form>
      <form class="block stack" data-form="logo"><h2>ໂລໂກ້</h2><img class="logo big" src="${s.LogoURL || '/icons/icon.svg'}" alt="ໂລໂກ້ປັດຈຸບັນ">${field('file', 'ເລືອກຮູບໂລໂກ້ໃໝ່', { type: 'file', accept: 'image/*' })}${err}<div class="inline"><button class="btn primary">ປ່ຽນໂລໂກ້</button>${s.LogoURL && html`<button type="button" class="btn plain" data-do="clear" data-key="LogoURL">ໃຊ້ໂລໂກ້ເດີມຂອງແອັບ</button>`}</div></form>
      ${wrap(html`<form class="block stack" data-form="sound"><h2>ສຽງແຈ້ງເຕືອນ</h2>${s.NotificationSoundURL ? html`<audio controls src="${s.NotificationSoundURL}"></audio>` : html`<p class="soft">ຕອນນີ້ໃຊ້ສຽງລະຄັງໃນຕົວຂອງແອັບ.</p>`}${field('file', 'ເລືອກໄຟລ໌ສຽງໃໝ່', { type: 'file', accept: 'audio/*', hint: 'MP3, WAV, OGG ຫຼື M4A ບໍ່ເກີນ 4 MB' })}${err}<div class="inline"><button class="btn primary">ປ່ຽນສຽງ</button>${s.NotificationSoundURL && html`<button type="button" class="btn plain" data-do="clear" data-key="NotificationSoundURL">ໃຊ້ສຽງລະຄັງໃນຕົວ</button>`}</div></form>`)}`;
  },
  async about() {
    const { topics } = await open('GET', '/about');
    const form = (t) => wrap(html`<form class="block stack" data-form="about" data-id="${t?.id || ''}">${!t && html`<h2>ເພີ່ມຫົວຂໍ້ໃໝ່</h2>`}${field('title', 'ຫົວຂໍ້', { value: t?.title, maxlength: 150 })}${field('content', 'ເນື້ອຫາ', { type: 'textarea', value: t?.content, required: false })}${err}<div class="inline"><button class="btn primary">${t ? 'ບັນທຶກ' : 'ເພີ່ມຫົວຂໍ້'}</button>${t && html`<button type="button" class="btn plain red" data-do="del" data-path="/about/${t.id}" data-name="${t.title}">ລຶບ</button>`}</div></form>`);
    return html`<h1 tabindex="-1">ກ່ຽວກັບໂຄງການ</h1>${topics.map(form)}${form()}`;
  },
  async contacts() {
    const { contacts: list } = await open('GET', '/about');
    const item = (c, i) => wrap(html`<form class="stack" data-form="item" data-id="${i?.id || ''}" data-topic="${c.id}"><div class="trio">${field('text', 'ຂໍ້ຄວາມ', { value: i?.text, required: false })}${field('phone', 'ເບີໂທ', { type: 'tel', value: i?.phone, required: false })}${field('url', 'ລິ້ງ ຫຼື ອີເມວ', { value: i?.url.replace(/^mailto:/, ''), required: false, autocapitalize: 'none', placeholder: 'https:// ຫຼື name@example.org' })}</div>${err}<div class="inline"><button class="btn small${i ? '' : ' primary'}">${i ? 'ບັນທຶກ' : 'ເພີ່ມລາຍການ'}</button>${i && html`<button type="button" class="btn small plain red" data-do="del" data-path="/contact-items/${i.id}" data-name="${i.text || i.phone || i.url.replace(/^mailto:/, '')}">ລຶບ</button>`}</div></form>`);
    return html`<h1 tabindex="-1">ຊ່ອງທາງຕິດຕໍ່</h1>${list.map((c) => wrap(html`<section class="block"><form class="tools" data-form="contact" data-id="${c.id}">${field('title', 'ຊື່ຫົວຂໍ້', { value: c.title })}<button class="btn">ບັນທຶກ</button><button type="button" class="btn plain red" data-do="del" data-path="/contacts/${c.id}" data-name="${c.title}">ລຶບຫົວຂໍ້</button></form><div class="items">${c.items.map((i) => item(c, i))}${item(c)}</div></section>`))}
      ${wrap(html`<form class="block tools" data-form="contact" data-id="">${field('title', 'ເພີ່ມຫົວຂໍ້ໃໝ່', { placeholder: 'ເຊັ່ນ ຮ້ອງຮຽນການບໍລິການ' })}<button class="btn primary">ເພີ່ມຫົວຂໍ້</button></form>`)}`;
  },
  async reports() {
    data.reports = await api('GET', '/reports');
    const who = (l, p) => html`<div><dt>${l}</dt><dd><strong>${p.name}</strong>${TYPE[p.userType] && html`, ${TYPE[p.userType]}`}${p.phone && html`<br><a href="tel:${p.phone.replace(/[^\d+]/g, '')}">${p.phone}</a>`}${p.status === 'Suspended' && html`<br><span class="off">ຖືກລະງັບ</span>`}</dd></div>`;
    const item = (r) => wrap(html`<section class="block" aria-label="ລາຍງານ ${r.id}"><h2>${r.reason}</h2><p class="soft">${ago(r.createdAt)}, ${r.noticeId ? r.topic : `ໃນຄຳຂໍ “${r.topic}”`}</p><p class="pre">${r.detail}</p>
      ${r.noticeId ? html`<p><a class="btn small" href="/#/notice/${r.noticeId}" target="_blank" rel="noopener">ເປີດປະກາດ</a></p>` : html`<p><button type="button" class="btn small" data-do="report-chat" data-id="${r.id}">${icon('chat')}ເບິ່ງຂໍ້ຄວາມລະຫວ່າງ 2 ຄົນ</button></p>`}<div class="rchat"></div>
      <dl class="who">${who('ຜູ້ລາຍງານ', r.reporter)}${who('ຜູ້ຖືກລາຍງານ', r.target)}</dl>${r.target.reports > 1 && html`<p class="off">ຄົນນີ້ຖືກລາຍງານທັງໝົດ ${r.target.reports} ຄັ້ງ</p>`}
      ${r.open ? html`<form class="stack" data-form="closeReport" data-id="${r.id}">${field('note', 'ບັນທຶກວ່າຈັດການແນວໃດ', { type: 'textarea', required: false, maxlength: 500, rows: 2, hint: 'ເຫັນສະເພາະຜູ້ດູແລ' })}${err}<div class="inline"><button class="btn primary">ປິດລາຍງານນີ້</button>${r.target.status === 'Active' && html`<button type="button" class="btn plain red" data-do="suspend" data-id="${r.target.id}" data-name="${r.target.name}">ລະງັບບັນຊີ ${r.target.name}</button>`}</div></form>` : html`<p class="soft">ປິດແລ້ວ ${ago(r.closedAt)}${r.note && html`: ${r.note}`}</p>`}</section>`);
    const o = data.reports.filter((r) => r.open), c = data.reports.filter((r) => !r.open);
    return html`<h1 tabindex="-1">ລາຍງານບັນຫາ</h1>${o.length ? o.map(item) : empty('check', 'ບໍ່ມີລາຍງານໃໝ່', 'ເມື່ອສະມາຊິກລາຍງານບັນຫາ ມັນຈະຂຶ້ນຢູ່ນີ້.')}${c.length > 0 && html`<details class="block"><summary>ປິດແລ້ວ ${c.length}</summary>${c.map(item)}</details>`}`;
  },
  async notices() {
    const list = await api('GET', '/notices'), say = { Open: 'ສະແດງຢູ່', Closed: 'ອົງກອນປິດແລ້ວ', Hidden: 'ຖືກເຊື່ອງ' };
    return html`<h1 tabindex="-1">ປະກາດຂອງອົງກອນ</h1><p class="soft">ອົງກອນທີ່ຜ່ານການກວດແລ້ວ ລົງປະກາດໄດ້ເອງ. ຖ້າບໍ່ເໝາະສົມ ໃຫ້ເຊື່ອງໄວ້.</p>${list.length ? html`<div class="scroll"><table class="cards"><thead><tr><th>ປະກາດ</th><th>ອົງກອນ</th><th>ວັນທີ</th><th>ສະຖານະ</th><th><span class="sr">ຈັດການ</span></th></tr></thead><tbody>${list.map((n) => html`<tr><td><strong>${n.title}</strong><small>${kindName(n.kind)}, ສະໝັກ ${n.count} ຄົນ</small></td><td>${n.org.name}</td><td>${n.startDate ? longDay(n.startDate) : '–'}<small>ລົງ ${ago(n.createdAt)}</small></td><td>${n.status === 'Open' && n.past ? 'ຜ່ານໄປແລ້ວ' : say[n.status]}</td><td><a class="btn small" href="/#/notice/${n.id}" target="_blank" rel="noopener">ເປີດ<span class="sr"> ${n.title}</span></a> <button type="button" class="btn small" data-do="notice-hide" data-id="${n.id}" data-name="${n.title}" data-hide="${n.status === 'Hidden' ? '' : '1'}">${n.status === 'Hidden' ? 'ສະແດງຄືນ' : 'ເຊື່ອງ'}<span class="sr"> ${n.title}</span></button> ${who.root && html`<button type="button" class="btn small plain red" data-do="del" data-path="/notices/${n.id}" data-name="${n.title}">ລຶບ<span class="sr"> ${n.title}</span></button>`}</td></tr>`)}</tbody></table></div>` : empty('news', 'ຍັງບໍ່ມີປະກາດ', '')}`;
  },
  async certificates() {
    const list = await api('GET', '/certificates'), wait = list.filter((c) => c.status === 'Pending'), done = list.filter((c) => c.status !== 'Pending'), say = { Issued: 'ອອກແລ້ວ', Rejected: 'ບໍ່ໄດ້ອອກ', Revoked: 'ຍົກເລີກແລ້ວ' };
    return html`<h1 tabindex="-1">ໃບຢັ້ງຢືນ</h1><p class="soft">ກວດຊົ່ວໂມງກ່ອນອອກ. ລາຍການທີ່ຜູ້ຂໍຍັງບໍ່ຢືນຢັນ ຄວນໂທຖາມກ່ອນ.</p>
      ${wait.length ? wait.map((c) => wrap(html`<section class="block"><h2>${c.name}</h2>${orgTag(c)}<p>ລວມ <strong>${c.hours} ຊົ່ວໂມງ</strong> ຈາກ ${c.list.length} ຄັ້ງ. ຂໍ${ago(c.requestedAt)}</p>
        <div class="scroll"><table class="cards"><thead><tr><th>ວັນທີ</th><th>ຮູບແບບ</th><th>ຢືນຢັນ</th><th>ຊົ່ວໂມງ</th></tr></thead><tbody>${c.list.map((j) => html`<tr><td>${longDay(j.date)}</td><td>${modeText([j.mode])}</td><td>${j.confirmed ? 'ຢືນຢັນແລ້ວ' : html`<span class="off">ຍັງບໍ່ຢືນຢັນ</span>`}</td><td><select data-hours="${j.id}" aria-label="ຊົ່ວໂມງ ວັນທີ ${longDay(j.date)}">${!j.hours && html`<option value="" selected>ບໍ່ໄດ້ບັນທຶກ</option>`}${HOURS.map((h) => html`<option value="${h}"${h === j.hours && html` selected`}>${h}</option>`)}</select></td></tr>`)}</tbody></table></div>
        <form class="stack" data-form="certificate" data-id="${c.id}">${field('note', 'ເຫດຜົນ ຖ້າບໍ່ອອກ', { required: false, maxlength: 200 })}${err}<div class="inline"><button class="btn primary" value="Issued">ອອກໃບຢັ້ງຢືນ</button><button class="btn plain red" value="Rejected">ບໍ່ອອກ</button></div></form></section>`)) : empty('check', 'ບໍ່ມີຄຳຂໍໃໝ່', 'ເມື່ອອາສາສະໝັກຂໍໃບຢັ້ງຢືນ ມັນຈະຂຶ້ນຢູ່ນີ້.')}
      ${done.length > 0 && html`<h2>ທີ່ຜ່ານມາ</h2><div class="scroll"><table class="cards"><thead><tr><th>ຊື່</th><th>ຊົ່ວໂມງ</th><th>ສະຖານະ</th><th><span class="sr">ຈັດການ</span></th></tr></thead><tbody>${done.map((c) => html`<tr><td><strong>${c.name}</strong></td><td>${c.hours}</td><td>${say[c.status]}<small>${longDay(c.issuedAt || c.requestedAt)}</small></td><td>${c.status === 'Issued' && html`<a class="btn small" href="/#/verify/${c.code}" target="_blank" rel="noopener">ເປີດ<span class="sr">ໃບຢັ້ງຢືນ ${c.name}</span></a> <button type="button" class="btn small plain red" data-do="revoke" data-id="${c.id}" data-name="${c.name}">ຍົກເລີກ<span class="sr"> ${c.name}</span></button>`}</td></tr>`)}</tbody></table></div>`}`;
  },
  async monthly() {
    const d = data.monthly = await api('GET', '/monthly?' + new URLSearchParams({ ...(data.month && { month: data.month }), ...(data.area && { province: data.area }) })), r = d.report, p = d.previous;
    const wait = (m) => (m === null ? '–' : m < 60 ? m + ' ນາທີ' : m < 2880 ? Math.round(m / 6) / 10 + ' ຊົ່ວໂມງ' : Math.round(m / 144) / 10 + ' ມື້');
    const rows = [['ຄຳຂໍຄວາມຊ່ວຍເຫຼືອ', 'requests'], ['  ແບບອອນລາຍ', 'online'], ['  ແບບອັອບລາຍ', 'offline'], ['ຊ່ວຍສຳເລັດ', 'completed'], ['ຍົກເລີກ', 'cancelled'], ['ຊົ່ວໂມງອາສາ', 'hours'], ['ຄົນທີ່ໄດ້ຮັບການຊ່ວຍ', 'helped'], ['ອາສາສະໝັກທີ່ອອກຊ່ວຍ', 'volunteers'], ['ເວລາສະເລ່ຍກ່ອນມີຄົນຮັບ', 'waitMinutes', wait], ['ຄະແນນສະເລ່ຍຂອງອາສາສະໝັກ', 'rating', (x) => x ?? '–'], ['ຜູ້ຂໍຄວາມຊ່ວຍເຫຼືອໃໝ່', 'newHelpers'], ['ອາສາສະໝັກໃໝ່', 'newVolunteers'], ['ອົງກອນໃໝ່', 'newOrgs'], ['ປະກາດຂອງອົງກອນ', 'notices'], ['ຄົນສະໝັກເຂົ້າຮ່ວມປະກາດ', 'joins']];
    const val = (o, k, f) => (f ? f(o[k]) : String(o[k])), name = monthName(r.month) + (r.month === d.current ? ' (ຍັງບໍ່ຈົບເດືອນ)' : '');
    data.reportRows = rows.map(([l, k, f]) => [l.trim(), val(r, k, f), p ? val(p, k, f) : '']);
    data.reportText = `ລາຍງານໂຄງການ ເຮົາອາສາ ${d.province ? provinceName(d.province) + ' ' : ''}ເດືອນ${name}\n\nໃນເດືອນນີ້ ມີຄຳຂໍຄວາມຊ່ວຍເຫຼືອ ${r.requests} ຄຳຂໍ. ອາສາສະໝັກ ${r.volunteers} ຄົນ ຊ່ວຍສຳເລັດ ${r.completed} ຄັ້ງ ໃຫ້ ${r.helped} ຄົນ, ລວມ ${r.hours} ຊົ່ວໂມງອາສາ.${r.rating !== null ? ` ຜູ້ຮັບການຊ່ວຍໃຫ້ຄະແນນສະເລ່ຍ ${r.rating} ຈາກ 5.` : ''}\nມີອາສາສະໝັກໃໝ່ ${r.newVolunteers} ຄົນ ແລະ ຜູ້ຂໍຄວາມຊ່ວຍເຫຼືອໃໝ່ ${r.newHelpers} ຄົນ. ປັດຈຸບັນມີສະມາຊິກທັງໝົດ ${d.members.total} ຄົນ.`;
    return html`<h1 tabindex="-1">ລາຍງານປະຈຳເດືອນ</h1><div class="tools noprint"><div><label for="month">ເດືອນ</label><select id="month">${d.months.map((m) => html`<option value="${m}"${m === r.month && html` selected`}>${monthName(m)}</option>`)}</select></div>${who?.root && select('area', 'ພື້ນທີ່', [['', 'ທົ່ວປະເທດ'], ...PROVINCES], data.area || '', { id: 'area', required: false })}<button type="button" class="btn small" data-do="copy-report">ຄັດລອກຂໍ້ຄວາມ</button>${!isNative() && html`<button type="button" class="btn small" data-do="print">ພິມ ຫຼື ບັນທຶກ PDF</button><button type="button" class="btn small" data-do="csv-report">${icon('download')}CSV</button>`}</div>
      <section class="block sheet"><h2>${d.province && provinceName(d.province) + ' '}ເດືອນ${name}</h2><p class="pre">${data.reportText.split('\n').slice(2).join('\n')}</p>
      <div class="scroll"><table><caption class="sr">ຕົວເລກເດືອນ${name}</caption><thead><tr><th>ລາຍການ</th><th>${monthName(r.month)}</th>${p && html`<th>${monthName(p.month)}</th>`}</tr></thead><tbody>${rows.map(([l, k, f]) => html`<tr><th scope="row"${l.startsWith(' ') && html` class="sub"`}>${l.trim()}</th><td>${val(r, k, f)}</td>${p && html`<td>${val(p, k, f)}</td>`}</tr>`)}</tbody></table></div><p class="soft">ຊົ່ວໂມງອາສາເລີ່ມນັບວັນທີ 23 ທັນວາ 2026. ລາຍງານນີ້ບໍ່ມີຊື່ຜູ້ຂໍຄວາມຊ່ວຍເຫຼືອ.</p></section>
      ${d.provinces && html`<section class="block sheet"><h2>ແຍກຕາມແຂວງ</h2><div class="scroll"><table><caption class="sr">ຕົວເລກແຍກຕາມແຂວງ ເດືອນ${name}</caption><thead><tr><th>ແຂວງ</th><th>ຜູ້ຂໍ</th><th>ອາສາສະໝັກ</th><th>ອົງກອນ</th><th>ຄຳຂໍ</th><th>ສຳເລັດ</th><th>ຊົ່ວໂມງ</th><th>ຜູ້ດູແລ</th></tr></thead><tbody>${d.provinces.map((x) => html`<tr><th scope="row">${provinceName(x.code) || 'ຍັງບໍ່ໄດ້ໃສ່ແຂວງ'}</th><td>${x.helpers}</td><td>${x.volunteers}</td><td>${x.orgs}</td><td>${x.requests ?? '–'}</td><td>${x.completed}</td><td>${x.hours}</td><td>${x.staff}</td></tr>`)}</tbody></table></div></section>`}`;
  },
  async backups() {
    const list = await api('GET', '/backups');
    return html`<h1 tabindex="-1">ສຳຮອງຂໍ້ມູນ</h1><div class="block"><p>ລະບົບສຳຮອງເອງທຸກມື້ ແລະ ກ່ອນລຶບສະມາຊິກ ຫຼື ເນື້ອຫາທຸກເທື່ອ. ເກັບໄວ້ປະມານ 14 ມື້.</p><p class="soft">ຮູບ ແລະ ຮູບເອກະສານບໍ່ຢູ່ໃນຂໍ້ມູນສຳຮອງ. ຄົນທີ່ລຶບບັນຊີດ້ວຍຕົນເອງຈະກູ້ຄືນບໍ່ໄດ້.</p><button type="button" class="btn primary" data-do="backup-now">ສຳຮອງດຽວນີ້</button></div>
      ${list.length ? html`<div class="scroll"><table class="cards"><caption>${list.length} ຊຸດ</caption><thead><tr><th>ເວລາ</th><th>ຊະນິດ</th><th>ສະມາຊິກ</th><th><span class="sr">ຈັດການ</span></th></tr></thead><tbody>${list.map((b) => html`<tr><td><strong>${b.at.slice(0, 16)}</strong></td><td>${KIND[b.kind]}</td><td>${b.members} ຄົນ</td><td><button type="button" class="btn small" data-do="backup" data-id="${b.id}">ເປີດເບິ່ງ<span class="sr"> ${b.at.slice(0, 16)}</span></button></td></tr>`)}</tbody></table></div>` : empty('download', 'ຍັງບໍ່ມີຂໍ້ມູນສຳຮອງ', '')}`;
  },
  async staff() {
    const list = await api('GET', '/staff'), have = new Set(list.filter((x) => x.active).map((x) => x.province)), empties = PROVINCES.filter(([c]) => !have.has(c));
    return html`<h1 tabindex="-1">ຜູ້ດູແລແຂວງ</h1><p>ແຕ່ລະຄົນເຫັນ ແລະ ຈັດການໄດ້ສະເພາະສະມາຊິກ, ຄຳຂໍ, ລາຍງານ, ໃບຢັ້ງຢືນ ແລະ ປະກາດໃນແຂວງຂອງຕົນ. ບໍ່ສາມາດລຶບສະມາຊິກ, ແກ້ການຕັ້ງຄ່າ ຫຼື ເບິ່ງຂໍ້ມູນສຳຮອງ.</p>
      ${list.length > 0 && html`<div class="scroll"><table class="cards"><thead><tr><th>ຊື່</th><th>ແຂວງ</th><th>ເຂົ້າລະບົບຫຼ້າສຸດ</th><th><span class="sr">ຈັດການ</span></th></tr></thead><tbody>${list.map((x) => html`<tr><td><strong>${x.name}</strong><small>${x.username}${x.phone && ', ' + x.phone}</small>${!x.active && html`<span class="off">ຖືກລະງັບ</span>`}</td><td>${provinceName(x.province)}</td><td>${x.lastLogin ? ago(x.lastLogin) : 'ຍັງບໍ່ເຄີຍ'}</td><td><button type="button" class="btn small" data-do="staff-pass" data-id="${x.id}" data-name="${x.name}">ລະຫັດໃໝ່<span class="sr"> ${x.name}</span></button> <button type="button" class="btn small" data-do="staff-off" data-id="${x.id}" data-name="${x.name}" data-on="${x.active ? '' : '1'}">${x.active ? 'ລະງັບ' : 'ເປີດໃຊ້'}<span class="sr"> ${x.name}</span></button> <button type="button" class="btn small plain red" data-do="staff-del" data-id="${x.id}" data-name="${x.name}">ລຶບ<span class="sr"> ${x.name}</span></button></td></tr>`)}</tbody></table></div>`}
      <form class="block stack" data-form="staff"><h2>ເພີ່ມຜູ້ດູແລແຂວງ</h2>${select('province', 'ແຂວງ', [['', 'ເລືອກແຂວງ'], ...PROVINCES])}${field('name', 'ຊື່ ແລະ ນາມສະກຸນ', { maxlength: 100 })}${field('phone', 'ເບີໂທ', { type: 'tel', required: false })}${field('username', 'ຊື່ຜູ້ໃຊ້', { autocapitalize: 'none', minlength: 3, maxlength: 40, autocomplete: 'off', hint: 'ຕົວຢ່າງ luangprabang1' })}${err}<button class="btn primary">ເພີ່ມຜູ້ດູແລ</button></form>
      ${empties.length > 0 && html`<p class="soft">ແຂວງທີ່ຍັງບໍ່ມີຜູ້ດູແລ ${empties.length}: ${empties.map(([, l]) => l).join(', ')}. ຜູ້ດູແລໃຫຍ່ຈະຮັບຜິດຊອບແທນ.</p>`}`;
  },
  async mypass() { return html`<h1 tabindex="-1">ປ່ຽນລະຫັດຜ່ານ</h1><form class="block stack" data-form="mypass">${field('current', 'ລະຫັດຜ່ານປັດຈຸບັນ', { type: 'password', autocomplete: 'current-password' })}${field('next', 'ລະຫັດຜ່ານໃໝ່', { type: 'password', autocomplete: 'new-password', minlength: 8, hint: 'ຢ່າງໜ້ອຍ 8 ຕົວອັກສອນ' })}${err}<button class="btn primary">ປ່ຽນລະຫັດຜ່ານ</button></form>`; },
  async log() {
    const list = await api('GET', '/audit');
    return html`<h1 tabindex="-1">ບັນທຶກການແກ້ໄຂ</h1><div class="scroll"><table><caption>100 ລາຍການຫຼ້າສຸດ</caption><thead><tr><th>ເວລາ</th><th>ການກະທຳ</th><th>ລາຍການ</th></tr></thead><tbody>${list.map((a) => html`<tr><td>${a.at}</td><td>${a.action}<small>${a.actor}</small></td><td>${a.target}${a.detail && html`<small>${a.detail}</small>`}</td></tr>`)}</tbody></table></div>`;
  }
};
/** ຟອມຫຼາຍອັນໃນໜ້າດຽວ: ໃຫ້ id ບໍ່ຊ້ຳກັນ */
let formNo = 0;
function wrap(h) { const n = ++formNo, out = html``; out.s = String(h).replace(/ (id|for|aria-describedby)="f-/g, ` $1="f${n}-`); return out; }

const badgeOf = (n) => { const c = { members: [alerts.documents, 'ເອກະສານລໍຖ້າກວດ'], reports: [alerts.reports, 'ລາຍງານໃໝ່'], certificates: [alerts.certificates, 'ຄຳຂໍໃໝ່'] }[n]; return c?.[0] > 0 && html`<span class="pill">${c[0]}<span class="sr"> ${c[1]}</span></span>`; };
const drawNav = (name) => { $('#nav').innerHTML = html`${nav().map(([n, i, l]) => html`<a href="#/${n}"${n === name && html` aria-current="page"`}>${icon(i)}<span>${l}</span>${badgeOf(n)}</a>`)}<button type="button" data-do="logout">${icon('logout')}<span>ອອກຈາກລະບົບ</span></button>`; };
/** ຈຳນວນວຽກທີ່ລໍຖ້າ: ກວດທຸກ 2 ນາທີ ຕອນເປີດໜ້າຢູ່ ແລະ ບອກ screen reader ເມື່ອມີໃໝ່ */
async function checkAlerts(say) {
  if (!token || (say && document.hidden)) return;
  const old = alerts; try { alerts = await api('GET', '/alerts', undefined, { quiet: true }); } catch { return; }
  if (old.documents === alerts.documents && old.reports === alerts.reports && old.certificates === alerts.certificates) return;
  if (say && alerts.reports > (old.reports || 0)) toast('ມີລາຍງານບັນຫາໃໝ່'); else if (say && alerts.certificates > (old.certificates || 0)) toast('ມີຄົນຂໍໃບຢັ້ງຢືນ'); else if (say && alerts.documents > (old.documents || 0)) toast('ມີເອກະສານລໍຖ້າກວດ');
  if (root.dataset.in && !$('#nav').contains(document.activeElement)) drawNav(current());
}
setInterval(() => checkAlerts(true), 120000);
const current = () => { const n = location.hash.slice(2); return Object.hasOwn(views, n) && nav().some(([x]) => x === n) ? n : 'overview'; };

let seq = 0;
async function render(keep = false) {
  const my = ++seq;
  if (!token) {
    root.innerHTML = html`<main id="main"><form class="login stack" data-form="login"><h1 tabindex="-1">ເຂົ້າສູ່ລະບົບຜູ້ດູແລ</h1>${field('username', 'ຊື່ຜູ້ໃຊ້', { autocomplete: 'username', autocapitalize: 'none' })}${field('password', 'ລະຫັດຜ່ານ', { type: 'password', autocomplete: 'current-password' })}${err}<button class="btn primary big">ເຂົ້າສູ່ລະບົບ</button><p class="center"><a href="/">ກັບໄປແອັບ</a></p></form></main>`;
    root.dataset.in = ''; return;
  }
  if (!who) { try { who = await api('GET', '/me'); } catch (e) { if (e.status !== 401) root.innerHTML = html`<main id="main">${empty('info', e.message, '', html`<button type="button" class="btn" data-do="retry">ລອງໃໝ່</button>`)}</main>`; return; } if (my !== seq) return; }
  const name = current();
  if (!root.dataset.in) { root.innerHTML = html`<div class="app"><nav class="nav" aria-label="ເມນູຜູ້ດູແລ"><div class="brand">ຜູ້ດູແລ ເຮົາອາສາ${!who.root && html`<br><small>${who.name}, ${provinceName(who.province)}</small>`}</div><div id="nav"></div></nav><main id="main"></main></div>`; root.dataset.in = '1'; }
  drawNav(name);
  if (!keep) $('#main').innerHTML = html`<p class="loading" role="status">ກຳລັງໂຫຼດ…</p>`;
  checkAlerts(false);
  let body; try { body = await views[name](); } catch (e) { if (e.status === 401) return; if (!e.status) console.error(e); body = empty('info', e.message, '', html`<button type="button" class="btn" data-do="retry">ລອງໃໝ່</button>`); }
  if (my !== seq) return;
  const y = scrollY; $('#main').innerHTML = body;
  document.title = nav().find((n) => n[0] === name)[2] + ' | ຜູ້ດູແລ ເຮົາອາສາ';
  if (keep) scrollTo(0, y); else { scrollTo(0, 0); $('h1')?.focus({ preventScroll: true }); $('#nav [aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'center' }); }
}
addEventListener('hashchange', () => render());

const upload = async (file, kind) => {
  if (kind === 'audio' && file.size > 4 * 1048576) throw new Error('ໄຟລ໌ສຽງໃຫຍ່ເກີນ 4 MB');
  return (await api('POST', '/uploads?kind=' + kind, kind === 'audio' ? file : await shrinkImage(file))).url;
};
const showPass = (name, r) => ask({ title: 'ບັນຊີຂອງ ' + name, body: html`<p>ສົ່ງໃຫ້ລາວ ແລະ ບອກໃຫ້ປ່ຽນລະຫັດເອງຫຼັງເຂົ້າລະບົບ. ລະຫັດຈະບໍ່ສະແດງອີກ.</p><p>ບ່ອນເຂົ້າ: ${location.host}/admin<br>ຊື່ຜູ້ໃຊ້: <strong>${r.username}</strong></p><code class="pass">${r.password}</code>`, yes: 'ຈົດໄວ້ແລ້ວ', no: '' });
const forms = {
  login: async (d) => { const r = await open('POST', '/admin/login', d); setToken(r.token); who = null; render(); },
  staff: async (d) => { const r = await api('POST', '/staff', d); await showPass(d.name, r); await render(true); },
  mypass: async (d, f) => { const r = await api('POST', '/me/password', d); setToken(r.token); f.reset(); toast('ປ່ຽນລະຫັດຜ່ານແລ້ວ. ອຸປະກອນທີ່ຮັບແຈ້ງເຕືອນ ຕ້ອງເປີດໃໝ່'); },
  post: async (d, f) => {
    const b = { title: d.title, content: d.content }, file = f.elements.image.files[0];
    if (file) b.imageUrl = await upload(file, 'image'); else if (d.noImage) b.imageUrl = '';
    if (f.dataset.id) await api('PUT', '/posts/' + f.dataset.id, b); else await api('POST', '/posts', { ...b, notify: !!d.notify });
    toast(f.dataset.id ? 'ບັນທຶກແລ້ວ' : 'ໂພສຂ່າວແລ້ວ'); await render(true);
  },
  certificate: async (d, f, e) => {
    const status = e?.submitter?.value || 'Issued'; if (status === 'Issued' && !await ask({ title: 'ອອກໃບຢັ້ງຢືນບໍ?', text: 'ອາສາສະໝັກຈະໄດ້ຮັບແຈ້ງ ແລະ ໃຜທີ່ມີລິ້ງຈະກວດໄດ້.', yes: 'ອອກໃບຢັ້ງຢືນ' })) return;
    await api('POST', '/certificates/' + f.dataset.id, { status, note: d.note }); toast(status === 'Issued' ? 'ອອກໃບຢັ້ງຢືນແລ້ວ' : 'ແຈ້ງອາສາສະໝັກແລ້ວ'); await render(true);
  },
  closeReport: async (d, f) => { await api('POST', `/reports/${f.dataset.id}/close`, d); toast('ປິດລາຍງານແລ້ວ'); await render(true); },
  texts: async (d) => { await api('PUT', '/settings', d); toast('ບັນທຶກແລ້ວ'); },
  logo: async (d, f) => { await api('PUT', '/settings', { LogoURL: await upload(f.elements.file.files[0], 'image') }); toast('ປ່ຽນໂລໂກ້ແລ້ວ'); await render(true); },
  sound: async (d, f) => { await api('PUT', '/settings', { NotificationSoundURL: await upload(f.elements.file.files[0], 'audio') }); toast('ປ່ຽນສຽງແລ້ວ'); await render(true); },
  about: async (d, f) => { await api(f.dataset.id ? 'PUT' : 'POST', '/about' + (f.dataset.id && '/' + f.dataset.id), d); toast('ບັນທຶກແລ້ວ'); await render(true); },
  contact: async (d, f) => { await api(f.dataset.id ? 'PUT' : 'POST', '/contacts' + (f.dataset.id && '/' + f.dataset.id), d); toast('ບັນທຶກແລ້ວ'); await render(true); },
  item: async (d, f) => { await (f.dataset.id ? api('PUT', '/contact-items/' + f.dataset.id, d) : api('POST', `/contacts/${f.dataset.topic}/items`, d)); toast('ບັນທຶກແລ້ວ'); await render(true); }
};
document.addEventListener('submit', (e) => { const f = e.target.closest('[data-form]'); if (f) { e.preventDefault(); submit(f, (d) => forms[f.dataset.form](d, f, e)); } });
document.addEventListener('change', async (e) => {
  if (e.target.id === 'area') { data.area = e.target.value; data.month = ''; await render(true); $('#area')?.focus(); }
  if (e.target.id === 'month') { data.month = e.target.value; await render(true); $('#month')?.focus(); }
  if (e.target.dataset?.hours && e.target.value) { const id = e.target.dataset.hours; await busy(null, async () => { await api('PATCH', '/service/' + id, { hours: Number(e.target.value) }); toast('ແກ້ຊົ່ວໂມງແລ້ວ'); await render(true); }); $(`[data-hours="${id}"]`)?.focus(); }
});
let typing = 0;
document.addEventListener('input', (e) => { if (['f-q', 'type', 'status', 'province'].includes(e.target.id) && $('#rows')) { clearTimeout(typing); typing = setTimeout(() => busy(null, () => loadRows(current(), 1, true)), e.target.id === 'f-q' ? 350 : 0); } });

const yes = async (o, b, fn) => { if (await ask(o)) await busy(b, fn); };
async function reviewDocument(m, url) {
  const names = SHOTS[m.documentType] || [], pics = await Promise.all(Array.from({ length: m.documentCount || 1 }, async (_, i) => URL.createObjectURL(await api('GET', url + '/document?n=' + i)))), d = document.createElement('dialog');
  d.className = 'wide'; d.setAttribute('aria-labelledby', 'docTitle');
  d.innerHTML = html`<form method="dialog"><h2 id="docTitle">ເອກະສານຂອງ ${m.fullName}</h2>${orgTag(m)}<p>${m.documentType}. ສະຖານະ: ${DOC_STATUS[m.documentStatus]}</p>${names.length > 0 && pics.length !== names.length && html`<p class="quietbox">ສົ່ງມາ ${pics.length} ຮູບ ຈາກ ${names.length} ຮູບທີ່ຕ້ອງມີ.</p>`}${pics.map((src, i) => { const t = pics.length > 1 || names.length === 1 ? names[i] || `ຮູບທີ ${i + 1}` : 'ຮູບ' + m.documentType; return html`<figure class="shot"><figcaption>${pics.length > 1 && `${i + 1} ໃນ ${pics.length}: `}${t}</figcaption><img class="document" src="${src}" alt="${t} ຂອງ ${m.fullName}"></figure>`; })}
    ${m.documentStatus === 'Pending' && field('note', 'ເຫດຜົນ ຖ້າບໍ່ຜ່ານ', { required: false, maxlength: 200, placeholder: 'ເຊັ່ນ ຮູບມົວ ອ່ານຊື່ບໍ່ໄດ້' })}
    <div class="actions">${m.documentStatus === 'Pending' ? html`<button class="btn primary" value="ok-drop">ຢືນຢັນ ແລະ ລຶບຮູບເອກະສານ</button><button class="btn" value="ok">ຢືນຢັນ ແລະ ເກັບຮູບໄວ້</button><button class="btn plain red" value="no">ບໍ່ຜ່ານ</button>` : html`<button class="btn" value="ok-drop">ລຶບຮູບເອກະສານ</button>`}<button class="btn plain" value="">ປິດ</button></div></form>`;
  document.body.append(d); d.showModal();
  const [v, note] = await new Promise((r) => d.addEventListener('close', () => { const n = $('#f-note', d)?.value || ''; d.remove(); pics.forEach((x) => URL.revokeObjectURL(x)); r([d.returnValue, n]); }));
  if (!v) return;
  await api('POST', url + '/verify', v === 'no' ? { status: 'Rejected', note } : { status: 'Verified', removeImage: v === 'ok-drop' });
  toast(v === 'no' ? 'ແຈ້ງສະມາຊິກໃຫ້ສົ່ງໃໝ່ແລ້ວ' : 'ຢືນຢັນຕົວຕົນແລ້ວ'); await render(true);
}
const actions = {
  retry: () => render(),
  page: async (b) => { await busy(b, () => loadRows(current(), Number(b.dataset.page), true)); $('#rows').scrollIntoView({ block: 'start' }); $('.pager span')?.setAttribute('tabindex', '-1'); $('.pager span')?.focus(); },
  logout: () => { setToken(''); who = null; render(); },
  reload: (b) => busy(b, async () => { await api('POST', '/reload'); toast('ອ່ານຖານຂໍ້ມູນໃໝ່ແລ້ວ'); await render(true); }),
  drive: (b) => busy(b, async () => {
    toast('ກຳລັງຍ້າຍໄຟລ໌ ອາດໃຊ້ເວລາຫຼາຍນາທີ'); const r = await api('POST', '/migrate-drive');
    toast(`ຍ້າຍແລ້ວ ${r.moved} ໄຟລ໌, ຍັງເຫຼືອ ${r.remaining}`, { kind: r.failed.length ? 'error' : 'ok', title: r.failed.length ? `ຍ້າຍບໍ່ໄດ້ ${r.failed.length} ໄຟລ໌ (ໄຟລ໌ອາດຖືກລຶບ ຫຼື ບໍ່ໄດ້ແຊສາທາລະນະ)` : '' }); await render(true);
  }),
  'push-on': (b) => busy(b, async () => {
    if (!isNative()) await navigator.serviceWorker?.register('/sw.js');
    await enablePush(api, (await open('GET', '/config')).vapidKey, true); toast('ເປີດແຈ້ງເຕືອນຜູ້ດູແລແລ້ວ'); await render(true);
  }),
  'push-off': (b) => busy(b, async () => { await disablePush(api, { unsubscribe: false }); toast('ປິດແຈ້ງເຕືອນຜູ້ດູແລແລ້ວ'); await render(true); }),
  'staff-pass': (b) => yes({ title: `ຕັ້ງລະຫັດໃໝ່ໃຫ້ ${b.dataset.name} ບໍ?`, text: 'ລະຫັດເກົ່າຈະໃຊ້ບໍ່ໄດ້ທັນທີ.', yes: 'ຕັ້ງລະຫັດໃໝ່' }, b, async () => showPass(b.dataset.name, await api('PATCH', '/staff/' + b.dataset.id, { resetPassword: true }))),
  'staff-off': (b) => yes({ title: `${b.dataset.on ? 'ເປີດໃຊ້' : 'ລະງັບ'} ${b.dataset.name} ບໍ?`, yes: b.dataset.on ? 'ເປີດໃຊ້' : 'ລະງັບ', danger: !b.dataset.on }, b, async () => { await api('PATCH', '/staff/' + b.dataset.id, { active: !!b.dataset.on }); toast('ບັນທຶກແລ້ວ'); await render(true); }),
  'staff-del': (b) => yes({ title: `ລຶບຜູ້ດູແລ ${b.dataset.name} ບໍ?`, yes: 'ລຶບ', danger: true }, b, async () => { await api('DELETE', '/staff/' + b.dataset.id); toast('ລຶບແລ້ວ'); await render(true); }),
  play: (b) => play(b, api),
  print: () => window.print(),
  'copy-report': async () => { try { await navigator.clipboard.writeText(data.reportText + '\n\n' + data.reportRows.map((r) => `${r[0]}: ${r[1]}`).join('\n')); toast('ຄັດລອກແລ້ວ ນຳໄປວາງໃນ Word ຫຼື WhatsApp ໄດ້'); } catch { toast('ຄັດລອກບໍ່ໄດ້', { kind: 'error' }); } },
  'csv-report': () => { const a = document.createElement('a'), q = (v) => '"' + String(v).replace(/"/g, '""') + '"'; a.href = URL.createObjectURL(new Blob(['\ufeff' + [['ລາຍການ', data.monthly.report.month, data.monthly.previous?.month || ''], ...data.reportRows].map((r) => r.map(q).join(',')).join('\r\n')], { type: 'text/csv' })); a.download = `houseasa-${data.monthly.report.month}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 10000); },
  'notice-hide': async (b) => {
    const hide = !!b.dataset.hide, sure = ask({ title: `${hide ? 'ເຊື່ອງ' : 'ສະແດງ'} “${b.dataset.name}” ບໍ?`, text: 'ອົງກອນຈະໄດ້ຮັບແຈ້ງ.', body: hide ? field('note', 'ເຫດຜົນ', { required: false, maxlength: 200 }) : '', yes: hide ? 'ເຊື່ອງປະກາດ' : 'ສະແດງຄືນ', danger: hide }), note = $('dialog #f-note');
    if (await sure) await busy(b, async () => { await api('PATCH', '/notices/' + b.dataset.id, { hidden: hide, note: note?.value || '' }); toast(hide ? 'ເຊື່ອງແລ້ວ' : 'ສະແດງແລ້ວ'); await render(true); });
  },
  revoke: (b) => yes({ title: `ຍົກເລີກໃບຢັ້ງຢືນຂອງ ${b.dataset.name} ບໍ?`, text: 'ລິ້ງກວດສອບຈະໃຊ້ບໍ່ໄດ້ອີກ ແລະ ລາວຈະໄດ້ຮັບແຈ້ງ.', yes: 'ຍົກເລີກໃບຢັ້ງຢືນ', danger: true }, b, async () => { await api('POST', '/certificates/' + b.dataset.id, { status: 'Revoked' }); toast('ຍົກເລີກແລ້ວ'); await render(true); }),
  'report-chat': (b) => busy(b, async () => {
    const list = await api('GET', `/reports/${b.dataset.id}/messages`), r = data.reports.find((x) => String(x.id) === b.dataset.id), box = b.closest('section').querySelector('.rchat');
    box.innerHTML = html`<ul class="comments" tabindex="-1" aria-label="ຂໍ້ຄວາມ">${list.length ? list.map((x) => html`<li><div><p><strong>${x.byReporter ? r.reporter.name : r.target.name}</strong> <span class="soft">${x.createdAt.slice(0, 16)}</span></p>${x.voice ? player(`/reports/${r.id}/messages/${x.id}/voice`, '') : html`<p class="pre">${x.text}</p>`}</div></li>`) : html`<li>ບໍ່ມີຂໍ້ຄວາມໃນແອັບລະຫວ່າງ 2 ຄົນນີ້.</li>`}</ul>`; box.firstElementChild.focus();
  }),
  suspend: (b) => yes({ title: `ລະງັບບັນຊີ ${b.dataset.name} ບໍ?`, text: 'ລາວຈະຖືກອອກຈາກລະບົບ ແລະ ເຂົ້າບໍ່ໄດ້ຈົນກວ່າທ່ານຈະເປີດໃຊ້ຄືນ.', yes: 'ລະງັບບັນຊີ', danger: true }, b, async () => { await api('PATCH', '/members/' + b.dataset.id, { status: 'Suspended' }); toast('ລະງັບບັນຊີແລ້ວ'); await render(true); }),
  'backup-now': (b) => busy(b, async () => { await api('POST', '/backups'); toast('ສຳຮອງຂໍ້ມູນແລ້ວ'); await render(true); }),
  backup: (b) => busy(b, async () => {
    const p = await api('GET', '/backups/' + b.dataset.id), d = document.createElement('dialog'); d.className = 'wide'; d.setAttribute('aria-labelledby', 'bTitle');
    d.innerHTML = html`<form method="dialog"><h2 id="bTitle">ຂໍ້ມູນສຳຮອງ ${p.at.slice(0, 16)}</h2><p>ສະມາຊິກ${p.members.length ? '' : 'ທຸກຄົນໃນຊຸດນີ້ຍັງຢູ່ຄົບ ຫຼື ລຶບບັນຊີດ້ວຍຕົນເອງ.'}${p.members.length > 0 && html`ທີ່ຖືກລຶບໄປ ${p.members.length} ຄົນ:`}</p>
      ${p.members.length > 0 && html`<ul class="restore">${p.members.map((m) => html`<li><span><strong>${m.name}</strong><small>${m.username}, ${TYPE[m.userType]}</small></span><button class="btn small" value="m${m.id}">ກູ້ຄືນ<span class="sr"> ${m.name}</span></button></li>`)}</ul>`}
      ${p.content.length > 0 && html`<h3>ເນື້ອຫາທີ່ຖືກລຶບໄປ</h3><ul>${p.content.map((c) => html`<li>${PART[c.type]}: ${c.title}</li>`)}</ul><button class="btn small" value="content">ກູ້ຄືນເນື້ອຫາທັງໝົດນີ້</button>`}
      <div class="actions">${!isNative() && html`<button class="btn" value="file">${icon('download')}ດາວໂຫຼດໄຟລ໌ເກັບໄວ້</button>`}<button class="btn plain" value="" autofocus>ປິດ</button></div></form>`;
    document.body.append(d); d.showModal();
    const v = await new Promise((r) => d.addEventListener('close', () => { d.remove(); b.focus(); r(d.returnValue); })), url = '/backups/' + p.id;
    if (v === 'file') {
      if (!await ask({ title: 'ດາວໂຫຼດຂໍ້ມູນສຳຮອງບໍ?', text: 'ໄຟລ໌ມີຊື່ ແລະ ເບີໂທຂອງສະມາຊິກທຸກຄົນ. ເກັບໄວ້ບ່ອນປອດໄພ ແລະ ຢ່າສົ່ງຕໍ່.', yes: 'ດາວໂຫຼດ' })) return;
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(await api('GET', url + '/download'), null, 1)], { type: 'application/json' })); a.download = `houseasa-backup-${p.at.slice(0, 10)}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    } else if (v === 'content') { const r = await api('POST', url + '/content'); toast(`ກູ້ຄືນແລ້ວ ${r.restored} ລາຍການ`); }
    else if (v[0] === 'm') { const r = await api('POST', `${url}/members/${v.slice(1)}`); toast(`ກູ້ຄືນ ${r.name} ແລ້ວ`); }
  }),
  export: (b) => busy(b, async () => {
    const blob = await api('GET', '/export/' + b.dataset.what), a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = `houseasa-${b.dataset.what}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  }),
  member: async (b) => {
    const m = data.members.find((x) => String(x.id) === b.dataset.id), d = document.createElement('dialog');
    d.setAttribute('aria-labelledby', 'mTitle');
    d.innerHTML = html`<form method="dialog"><div class="person">${avatar(m.photoUrl)}<div><h2 id="mTitle">${m.org || m.fullName}</h2><span class="soft">${TYPE[m.userType]}, ສະໝັກ ${String(m.createdAt).slice(0, 10)}${m.org && `. ຜູ້ຕາງໜ້າ ${m.fullName}`}</span></div></div>
      <div class="actions">${m.hasDocument && html`<button class="btn primary" value="document">${icon('eye')}ເບິ່ງ ແລະ ກວດເອກະສານ</button>`}<button class="btn" value="reset">${icon('key')}ຕັ້ງລະຫັດຜ່ານໃໝ່</button>${!m.org && html`<button class="btn" value="type">${icon('users')}ປ່ຽນເປັນ${TYPE[m.userType === 'Volunteer' ? 'Helper' : 'Volunteer']}</button>`}<button class="btn" value="status">${icon('ban')}${m.status === 'Suspended' ? 'ເປີດໃຊ້ບັນຊີ' : 'ລະງັບບັນຊີ'}</button>${who.root && html`<button class="btn plain red" value="delete">${icon('trash')}ລຶບບັນຊີຖາວອນ</button>`}<button class="btn plain" value="">ປິດ</button></div></form>`;
    document.body.append(d); d.showModal();
    const v = await new Promise((r) => d.addEventListener('close', () => { d.remove(); b.focus(); r(d.returnValue); }));
    const url = '/members/' + m.id;
    if (v === 'document') await busy(b, () => reviewDocument(m, url));
    if (v === 'reset') await yes({ title: `ຕັ້ງລະຫັດຜ່ານໃໝ່ໃຫ້ ${m.fullName} ບໍ?`, text: 'ລະຫັດເກົ່າຈະໃຊ້ບໍ່ໄດ້ ແລະ ທຸກອຸປະກອນຕ້ອງເຂົ້າລະບົບໃໝ່. ກວດໃຫ້ແນ່ໃຈວ່າຄົນທີ່ຂໍແມ່ນເຈົ້າຂອງບັນຊີ.', yes: 'ຕັ້ງລະຫັດໃໝ່' }, b, async () => {
      const r = await api('POST', url + '/password');
      await ask({ title: 'ລະຫັດຜ່ານໃໝ່', body: html`<p>ສົ່ງລະຫັດນີ້ໃຫ້ ${m.fullName} ແລະ ບອກໃຫ້ປ່ຽນເອງໃນເມນູ “ຂ້ອຍ”. ມັນຈະບໍ່ສະແດງອີກ.</p><code class="pass">${r.password}</code>`, yes: 'ຈົດໄວ້ແລ້ວ', no: '' });
    });
    if (v === 'status') { const off = m.status !== 'Suspended'; await yes({ title: off ? `ລະງັບບັນຊີ ${m.fullName} ບໍ?` : `ເປີດໃຊ້ບັນຊີ ${m.fullName} ບໍ?`, text: off ? 'ລາວຈະຖືກອອກຈາກລະບົບ ແລະ ເຂົ້າບໍ່ໄດ້ຈົນກວ່າທ່ານຈະເປີດໃຊ້ຄືນ.' : '', yes: off ? 'ລະງັບບັນຊີ' : 'ເປີດໃຊ້ບັນຊີ', danger: off }, b, async () => { await api('PATCH', url, { status: off ? 'Suspended' : 'Active' }); toast(off ? 'ລະງັບບັນຊີແລ້ວ' : 'ເປີດໃຊ້ບັນຊີແລ້ວ'); await render(true); }); }
    if (v === 'type') { const t = m.userType === 'Volunteer' ? 'Helper' : 'Volunteer'; await yes({ title: `ປ່ຽນ ${m.fullName} ເປັນ${TYPE[t]}ບໍ?`, yes: 'ປ່ຽນປະເພດ' }, b, async () => { await api('PATCH', url, { userType: t }); toast('ປ່ຽນປະເພດແລ້ວ'); await render(true); }); }
    if (v === 'delete') await yes({ title: `ລຶບບັນຊີ ${m.fullName} ຖາວອນບໍ?`, text: 'ຂໍ້ມູນສ່ວນຕົວ, ຄຳຂໍ ແລະ ຄຳຄິດເຫັນຈະຖືກລຶບ. ກູ້ຄືນໄດ້ປະມານ 14 ມື້ ໃນເມນູ “ສຳຮອງຂໍ້ມູນ” ແຕ່ຮູບ ແລະ ເອກະສານຈະກູ້ຄືນບໍ່ໄດ້.', yes: 'ລຶບຖາວອນ', danger: true }, b, async () => { await api('DELETE', url); toast('ລຶບບັນຊີແລ້ວ'); await render(true); });
  },
  'cancel-request': (b) => yes({ title: 'ຍົກເລີກຄຳຂໍນີ້ບໍ?', text: 'ຜູ້ຂໍ ແລະ ອາສາສະໝັກຈະໄດ້ຮັບແຈ້ງ. ກູ້ຄືນບໍ່ໄດ້.', yes: 'ຍົກເລີກຄຳຂໍ', danger: true }, b, async () => { await api('POST', `/requests/${b.dataset.id}/cancel`); toast('ຍົກເລີກຄຳຂໍແລ້ວ'); await render(true); }),
  del: (b) => yes({ title: `ລຶບ “${b.dataset.name}” ບໍ?`, text: 'ກູ້ຄືນໄດ້ປະມານ 14 ມື້ ໃນເມນູ “ສຳຮອງຂໍ້ມູນ”.', yes: 'ລຶບ', danger: true }, b, async () => { await api('DELETE', b.dataset.path); toast('ລຶບແລ້ວ'); await render(true); }),
  'del-post': (b) => yes({ title: 'ລຶບຂ່າວນີ້ບໍ?', text: 'ຄຳຄິດເຫັນ ແລະ ຍອດໄລຂອງຂ່າວນີ້ຈະຖືກລຶບນຳ.', yes: 'ລຶບຂ່າວ', danger: true }, b, async () => { await api('DELETE', '/posts/' + b.dataset.id); toast('ລຶບຂ່າວແລ້ວ'); await render(true); }),
  comments: (b) => busy(b, async () => {
    const list = await api('GET', `/posts/${b.dataset.id}/comments`), el = b.closest('form').querySelector('[id^=cm-]');
    el.innerHTML = list.length ? html`<ul class="comments">${list.map((c) => html`<li><div><p><strong>${c.name}</strong> <span class="soft">${ago(c.createdAt)}</span></p><p class="pre">${c.text}</p><button type="button" class="textbtn red" data-do="del-comment" data-id="${c.id}">ລຶບ</button></div></li>`)}</ul>` : html`<p class="soft">ຍັງບໍ່ມີຄຳຄິດເຫັນ</p>`;
  }),
  'del-comment': (b) => yes({ title: 'ລຶບຄຳຄິດເຫັນນີ້ບໍ?', yes: 'ລຶບ', danger: true }, b, async () => { await api('DELETE', '/comments/' + b.dataset.id); b.closest('li').remove(); toast('ລຶບຄຳຄິດເຫັນແລ້ວ'); }),
  clear: (b) => yes({ title: 'ກັບໄປໃຊ້ຄ່າເດີມຂອງແອັບບໍ?', yes: 'ໃຊ້ຄ່າເດີມ' }, b, async () => { await api('PUT', '/settings', { [b.dataset.key]: '' }); toast('ບັນທຶກແລ້ວ'); await render(true); })
};
document.addEventListener('click', (e) => { const b = e.target.closest('[data-do]'); if (b && actions[b.dataset.do]) actions[b.dataset.do](b); });
$('#skip').addEventListener('click', (e) => { e.preventDefault(); $('#main h1')?.focus(); });
render();
