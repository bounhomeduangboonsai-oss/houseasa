import { html, icon, $, $$, linkify, ago, dayText, laoToday, createApi, store, toast, fail, ask, busy, submit, badge, avatar, stars, field, choice, GENDERS, empty, shrinkImage, checks, MODES, modeText, DOC_STATUS, verifiedTag, toBase64, hoursField, ACCOUNTS, orgTag, areaFields } from './lib.js';
import { CSO_DOC, ID_CARD, ID_KINDS, SHOTS, DOC_CHOICES, MAX_SHOTS, docType, docChoice } from './docs.js';
import { areaText, provinceName } from './regions.js';
import { createNoticeViews, noticeCard } from './notices.js';
import { drawCertificate, longDay } from './certificate.js';
import { recorder, player, voiceTake, resetVoice, toggleRecord, dropTake, play, canRecord } from './voice.js';
import { base, inbound, SITE } from './route.js';
import { remember, glimpse, glance, keep, forget } from './seen.js';
import { HOSTS, testNetwork } from './nettest.js';
import { enablePush, disablePush, pushState, isNative, iosBrowser } from './push.js';

const root = $('#root');
const iosGuide = () => iosBrowser() && html`<details class="policy"><summary>ຕິດຕັ້ງໃນ iPhone ຫຼື iPad</summary><p>ຕິດຕັ້ງແລ້ວຈຶ່ງຈະຮັບແຈ້ງເຕືອນໄດ້. ຕ້ອງໃຊ້ iOS 16.4 ຂຶ້ນໄປ.</p><ol><li>ເປີດເວັບນີ້ໃນ Safari</li><li>ກົດປຸ່ມ ແບ່ງປັນ (Share). ຖ້າບໍ່ພົບ ໃຫ້ກົດປຸ່ມ ເພີ່ມເຕີມ (More) ກ່ອນ</li><li>ເລືອກ ເພີ່ມໄປໜ້າຈໍຫຼັກ (Add to Home Screen)</li><li>ຖ້າມີ Open as Web App ໃຫ້ເປີດໄວ້ ແລ້ວກົດ ເພີ່ມ (Add)</li><li>ເປີດ ເຮົາອາສາ ຈາກໜ້າຈໍຫຼັກ ແລ້ວເຂົ້າສູ່ລະບົບ</li><li>ກົດ ເປີດແຈ້ງເຕືອນ ແລ້ວກົດ ອະນຸຍາດ (Allow)</li></ol></details>`;
const S = { token: store.get('houseasa_token'), me: null, config: null, installer: null };
const api = remember(createApi({ base: '/api', getToken: () => S.token, onExpired: (e) => { signOut(); toast(e.message, { kind: 'error' }); } }));
const org = () => S.me?.accountType === 'CSO';
const volunteer = () => S.me?.userType === 'Volunteer';

// ---------- ສ່ວນປະກອບສະເພາະຂອງແອັບ ----------
/** ເສັ້ນຝ້າຍ: ຜູກຕົ້ນທາງກັບປາຍທາງ */
const mapLink = (p) => p.url && html` <a class="map" href="${p.url}" target="_blank" rel="noopener noreferrer">${icon('map')}ແຜນທີ່<span class="sr"> ຂອງ ${p.name}</span></a>`;
const route = (r, links = false) => (r.origin.name || r.dest.name) && html`<ul class="route"><li><span class="sr">ຕົ້ນທາງ: </span>${r.origin.name}${links && mapLink(r.origin)}</li><li><span class="sr">ປາຍທາງ: </span>${r.dest.name}${links && mapLink(r.dest)}</li></ul>`;
const STEPS = ['ສົ່ງຄຳຂໍ', 'ມີຄົນຮັບ', 'ສຳເລັດ'];
const progress = (r) => {
  if (r.status === 'cancelled') return html`<p class="cancelled">${icon('ban')}ຄຳຂໍນີ້ຖືກຍົກເລີກແລ້ວ</p>`;
  const at = { pending: 0, accepted: 1, completed: 2 }[r.status];
  return html`<ol class="steps" aria-label="ຄວາມຄືບໜ້າ">${STEPS.map((s, i) => html`<li class="${i <= at ? 'done' : ''}"${i === at && html` aria-current="step"`}>${s}</li>`)}</ol>`;
};
const modeTag = (r) => html`<span class="mode">${icon(r.mode === 'Online' ? 'phone' : 'map')}${modeText([r.mode])}</span>`;
const when = (r) => `${dayText(r.date)} ${r.time}`;
const card = (r, who) => html`<li><a class="card req ${r.status}" id="r-${r.id}" href="#/request/${r.id}">
  <span class="req-top"><strong>${r.topic}</strong>${who !== 'none' && badge(r.status)}</span>
  <span class="soft">${modeTag(r)}${r.province && html` ${areaText(r.district, r.province)}`}${r.voice && html` ${icon('sound')}ມີສຽງ`}</span>${r.unread > 0 && html`<span class="new-msg">${icon('chat')}ຂໍ້ຄວາມໃໝ່ ${r.unread}</span>`}
  ${route(r)}
  <span class="req-foot"><span>${icon('clock')}${when(r)}</span>${who === 'none' ? html`<span class="soft">${ago(r.updatedAt)}</span>` : html`<span class="soft">${who === 'requester' ? (r.volunteer ? r.volunteer.name : 'ຍັງບໍ່ມີອາສາສະໝັກ') : r.requester.name}</span>`}</span></a></li>`;
const rateCard = (r) => html`<li><a class="card due" id="d-${r.id}" href="#/rate/${r.id}">${icon('star')}<span><strong>ໃຫ້ຄະແນນ ${r.other.name}</strong><span class="soft">${r.topic}</span></span>${icon('next')}</a></li>`;
const postCard = (p) => html`<li><article class="card post">${p.imageUrl && html`<img class="cover" src="${p.imageUrl}" alt="" loading="lazy">`}
  <h2><a id="p-${p.id}" href="#/post/${p.id}">${p.title}</a></h2><p class="soft">${ago(p.createdAt)}</p>
  <p class="excerpt">${p.content.slice(0, 180)}${p.content.length > 180 && '…'}</p>${postBar(p)}</article></li>`;
const postBar = (p) => html`<div class="bar"><button type="button" class="quiet ${p.liked ? 'on' : ''}" id="like-${p.id}" data-do="like" data-id="${p.id}" aria-pressed="${String(p.liked)}">${icon('heart', p.liked ? 'fill' : '')}ໄລ ${p.likes}</button>
  <a class="quiet" href="#/post/${p.id}">${icon('chat')}ຄຳຄິດເຫັນ ${p.comments}</a>
  <button type="button" class="quiet" id="share-${p.id}" data-do="share" data-id="${p.id}">${icon('share')}ແຊ ${p.shares}</button></div>`;
const back = (to, label) => html`<a class="back" href="${to}">${icon('back')}${label}</a>`;
const REASONS = ['ຮູ້ສຶກບໍ່ປອດໄພ', 'ເວົ້າ ຫຼື ເຮັດບໍ່ສຸພາບ', 'ຂໍເງິນ ຫຼື ຫຼອກລວງ', 'ບໍ່ມາຕາມນັດ', 'ອື່ນໆ'];
/** ອາສາສະໝັກທີ່ຍັງບໍ່ຜ່ານການກວດເອກະສານ */
const bubble = (id, name, x) => html`<li class="${x.mine ? 'mine' : ''}" data-id="${x.id}"><strong class="sr">${x.mine ? 'ທ່ານ' : name}: </strong>${x.voice ? player(`/requests/${id}/messages/${x.id}/voice`, x.mine ? 'ຂອງທ່ານ' : 'ຈາກ ' + name) : html`<p class="pre">${linkify(x.text)}</p>`}<span class="soft">${ago(x.createdAt)}</span></li>`;
/** ອັດສຽງແລ້ວ ຫຼື ຊ່ວຍທາງອອນລາຍ: ບໍ່ບັງຄັບຊ່ອງທີ່ບໍ່ຈຳເປັນ */
function requestNeeds() {
  const f = $('form[data-form=request]'); if (!f) return; const voice = !!voiceTake(), online = f.elements.mode.value === 'Online';
  for (const k of ['topic', 'details']) f.elements[k].required = !voice;
  for (const k of ['originName', 'destName']) f.elements[k].required = !voice && !online;
  $$('.place', f).forEach((p) => { p.hidden = online; });
}
const calendar = (r) => { const t = Date.parse(`${r.date}T${r.time}:00Z`) - 7 * 3600000, f = (x) => new Date(x).toISOString().replace(/[-:]|\.\d{3}/g, ''); return `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent('ນັດໝາຍ ເຮົາອາສາ')}&dates=${f(t)}/${f(t + 3600000)}`; };
const noArea = () => html`<div class="nudge">${icon('map')}<p><strong>ທ່ານຢູ່ແຂວງໃດ?</strong><br>ເລືອກແຂວງ ເພື່ອຈັບຄູ່ກັບຄົນທີ່ຢູ່ໃກ້ທ່ານ.</p><a class="btn small" href="#/edit">ເລືອກແຂວງ</a></div>`;
const waitVerify = () => {
  const st = S.me.documentStatus;
  return html`<div class="nudge">${icon('shield')}<p><strong>${st === 'Pending' ? 'ຜູ້ດູແລກຳລັງກວດເອກະສານຂອງທ່ານ' : st === 'Rejected' ? 'ເອກະສານຂອງທ່ານບໍ່ຜ່ານ' : 'ກະລຸນາສົ່ງເອກະສານອ້າງອີງກ່ອນ'}</strong><br>ເພື່ອຄວາມປອດໄພຂອງຜູ້ຂໍ ທ່ານຈະເບິ່ງ ແລະ ຮັບຄຳຂໍໄດ້ຫຼັງຈາກຜ່ານການກວດ.${st === 'Pending' && ' ພວກເຮົາຈະແຈ້ງທ່ານ.'}</p>${st !== 'Pending' && html`<a class="btn small" href="#/document">ສົ່ງເອກະສານ</a>`}</div>`;
};
/** ສະແດງຊ່ອງຂອງອົງກອນ ຫຼື ຊ່ອງຂອງບຸກຄົນ. ຊ່ອງທີ່ເຊື່ອງຖືກປິດໃຊ້ ຈຶ່ງບໍ່ບັງຄັບ */
function accountNeeds() {
  const f = $('form[data-form=register]'); if (!f) return; const cso = f.elements.accountType.value === 'CSO';
  for (const el of $$('.if-person, .if-org', f)) { const on = el.classList.contains('if-org') === cso; el.hidden = !on; $$('input', el).forEach((x) => { x.disabled = !on; }); }
  $('label[for=f-fullName]', f).textContent = cso ? 'ຊື່ ແລະ ນາມສະກຸນ ຜູ້ຕາງໜ້າ' : 'ຊື່ ແລະ ນາມສະກຸນ';
  docNeeds();
}
const docFields = (required, cur = '', cso = false) => { const [type, kind] = docChoice(cur); return html`${!cso && html`<div class="if-person stack">${choice('documentType', 'ປະເພດເອກະສານອ້າງອີງ', DOC_CHOICES.map((t) => [t, t]), type, required)}
    <div id="id-kind" hidden>${choice('idKind', 'ບັດປະຈຳຕົວຂອງທ່ານແມ່ນອັນໃດ', ID_KINDS, kind, required)}</div></div>`}
  <div class="shots stack" data-required="${required ? '1' : ''}" data-cso="${cso ? '1' : ''}"><p class="hint" id="doc-say" role="status"></p>
    ${Array.from({ length: MAX_SHOTS }, (_, i) => field('shot' + i, 'ຮູບ', { type: 'file', accept: 'image/*', required: false, disabled: true, 'aria-describedby': i ? undefined : 'doc-h' }))}
    <p class="hint" id="doc-h">ຖ່າຍໃຫ້ເຫັນທັງໃບ ແລະ ອ່ານຊື່ໄດ້. ມີແຕ່ຜູ້ດູແລໂຄງການທີ່ເຫັນຮູບນີ້ ເພື່ອຢືນຢັນຕົວຕົນ, ສະມາຊິກຄົນອື່ນບໍ່ເຫັນ.</p></div>`; };
const docOf = (f) => ($('.shots', f).dataset.cso || f.elements.accountType?.value === 'CSO' ? CSO_DOC : docType(f.elements.documentType.value, f.elements.idKind.value));
/** ສະແດງຊ່ອງຮູບຕາມຊະນິດເອກະສານ: ບັດໃໝ່ ແລະ ປຶ້ມຜ່ານແດນ 2 ຮູບ, ສຳມະໂນຄົວ 3 ຮູບ, ນອກນັ້ນ 1 ຮູບ */
function docNeeds() {
  const f = $('form[data-form=register], form[data-form=document]'), box = f && $('.shots', f); if (!box) return;
  const cso = docOf(f) === CSO_DOC, idc = !cso && f.elements.documentType.value === ID_CARD, kind = $('#id-kind', f);
  if (kind) { kind.hidden = !idc; $$('input', kind).forEach((x) => { x.disabled = !idc; }); }
  const type = docOf(f), shots = SHOTS[type] || [], had = $$('input[type=file]', box).some((x) => x.files.length) && box.dataset.type !== type;
  $$('.field', box).forEach((el, i) => {
    const x = $('input', el), on = i < shots.length; el.hidden = !on; x.disabled = !on; x.required = on && !!box.dataset.required;
    if (on) $('label', el).textContent = shots[i];
    if (box.dataset.type !== type) { x.value = ''; $('.preview', el)?.remove(); }      // ຮູບຂອງເອກະສານຊະນິດອື່ນ ໃຊ້ບໍ່ໄດ້
  });
  box.dataset.type = type; $('#doc-h', f).hidden = !shots.length;
  $('#doc-say', f).textContent = cso ? '' : shots.length ? `${type}: ຖ່າຍ ${shots.length} ຮູບ.${had ? ' ຮູບເກົ່າຖືກເອົາອອກແລ້ວ.' : ''}` : idc ? 'ເລືອກວ່າເປັນບັດອັນເກົ່າ ຫຼື ອັນໃໝ່ ແລ້ວຊ່ອງຮູບຈະຂຶ້ນ.' : 'ເລືອກປະເພດເອກະສານກ່ອນ ແລ້ວຊ່ອງຮູບຈະຂຶ້ນ.';
}
/** ຮູບເອກະສານທັງໝົດ (base64) ຫຼື null ຖ້າບໍ່ໄດ້ໃສ່ ແລະ ບໍ່ບັງຄັບ */
async function docShots(f) {
  const type = docOf(f), box = $('.shots', f), need = (SHOTS[type] || []).map((l, i) => [l, f.elements['shot' + i]]);
  if (!need.some(([, x]) => x.files.length) && !box.dataset.required) return null;
  if (!type) { (f.elements.documentType.value ? f.elements.idKind[0] : f.elements.documentType[0]).focus(); throw new Error('ກະລຸນາເລືອກປະເພດເອກະສານໃຫ້ຄົບ'); }
  const miss = need.find(([, x]) => !x.files.length); if (miss) { miss[1].focus(); throw new Error('ຍັງຂາດ ' + miss[0]); }
  const images = []; for (const [l, x] of need) { const b = await toBase64(await shrinkImage(x.files[0], 1600)); if (images.includes(b)) { x.focus(); throw new Error(l + ' ຊ້ຳກັບຮູບກ່ອນໜ້າ. ກະລຸນາເລືອກຮູບໃໝ່'); } images.push(b); }
  return { documentType: type, documents: images };
}
/** ທີ່ຕັ້ງ, ຊ່ອງທາງຕິດຕໍ່ ແລະ ຊ່ອງທາງຕິດຕາມ ຂອງໂຄງການ (ຜູ້ດູແລຕັ້ງຄ່າ) */
const projectInfo = () => {
  const s = S.config.settings, digits = (p) => p.replace(/[^\d+]/g, '');
  const wa = (p) => { const d = p.replace(/\D/g, ''); return p.trim().startsWith('+') || d.startsWith('856') ? d : '856' + d.replace(/^0/, ''); };
  const row = (label, text, href, act, ic) => html`<li><div class="menu-row"><span>${label}${text && html`<span class="soft">${text}</span>`}</span>${href && html`<a class="btn small" href="${href}"${/^http/.test(href) && html` target="_blank" rel="noopener noreferrer"`}>${icon(ic)}${act}<span class="sr"> ${label}</span></a>`}</div></li>`;
  const contact = [s.ContactPhone && row('ໂທລະສັບ', s.ContactPhone, 'tel:' + digits(s.ContactPhone), 'ໂທ', 'phone'), s.ContactWhatsApp && row('WhatsApp', s.ContactWhatsApp, 'https://wa.me/' + wa(s.ContactWhatsApp), 'ສົ່ງຂໍ້ຄວາມ', 'chat'), s.ContactEmail && row('ອີເມວ', s.ContactEmail, 'mailto:' + s.ContactEmail, 'ຂຽນອີເມວ', 'text')].filter(Boolean);
  const follow = [['Facebook', s.FacebookLink], ['TikTok', s.TikTokLink], ['YouTube', s.YouTubeLink], ['ເວັບໄຊ', s.WebsiteLink]].filter(([, u]) => u).map(([l, u]) => row(l, '', u, 'ເປີດ', 'link'));
  return html`${(s.ProjectAddress || s.ProjectMapLink) && html`<h2>ທີ່ຕັ້ງຂອງໂຄງການ</h2><ul class="menu">${row(s.ProjectAddress || 'ແຜນທີ່', '', s.ProjectMapLink, 'ແຜນທີ່', 'map')}</ul>`}${contact.length > 0 && html`<h2>ຊ່ອງທາງການຕິດຕໍ່</h2><ul class="menu">${contact}</ul>`}${follow.length > 0 && html`<h2>ຊ່ອງທາງການຕິດຕາມ</h2><ul class="menu">${follow}</ul>`}`;
};
const Cord = html`<svg class="tie" viewBox="0 0 320 120" aria-hidden="true"><path class="cord-b" d="M52 46C100 116 220 116 268 46"/><path class="cord-t" d="M52 46C100 116 220 116 268 46"/><circle class="a" cx="52" cy="40" r="30"/><circle class="b" cx="268" cy="40" r="30"/><path class="w" d="M52 26a9 9 0 1 1 0 18 9 9 0 0 1 0-18m-17 33c2-9 9-12 17-12s15 3 17 12M268 26a9 9 0 1 1 0 18 9 9 0 0 1 0-18m-17 33c2-9 9-12 17-12s15 3 17 12"/><path class="h" d="M160 114c-14-10-23-18-23-29a11.500 11.500 0 0 1 23-5 11.500 11.500 0 0 1 23 5c0 11-9 19-23 29z"/></svg>`;

// ---------- ໜ້າຕ່າງໆ: ຄືນ {title, body, live, after} ----------
/** ໜ້າໃບຢັ້ງຢືນ: ເປີດໄດ້ທຸກຄົນທີ່ມີລິ້ງ */
const verifyView = async (code) => {
  const c = await api('GET', '/certificates/' + encodeURIComponent(code || '')), link = SITE + '/#/verify/' + c.code;
  return { title: 'ໃບຢັ້ງຢືນ ' + c.name, wide: true, body: html`${S.me && back('#/service', 'ຊົ່ວໂມງອາສາ')}<h1 tabindex="-1">ໃບຢັ້ງຢືນຖືກຕ້ອງ</h1>
    <p class="idok">${icon('shield')}ອອກໂດຍໂຄງການ ເຮົາອາສາ</p>
    <dl class="facts"><div><dt>ຊື່</dt><dd>${c.name}</dd></div>${c.org && html`<div><dt>ໃນນາມ</dt><dd>${c.org}</dd></div>`}<div><dt>ຊ່ວຍເຫຼືອ</dt><dd>${c.jobs} ຄັ້ງ, ${c.hours} ຊົ່ວໂມງ</dd></div><div><dt>ໄລຍະເວລາ</dt><dd>${longDay(c.from)}${c.from !== c.to && ` ຫາ ${longDay(c.to)}`}</dd></div><div><dt>ວັນທີອອກ</dt><dd>${longDay(c.issuedAt)}</dd></div><div><dt>ລະຫັດ</dt><dd>${c.code}</dd></div></dl>
    <div id="cert" class="cert"></div>
    <div class="actions">${isNative() ? html`<button type="button" class="btn primary" data-do="cert-share" data-link="${link}" data-name="${c.name}">${icon('share')}ສົ່ງລິ້ງໃບຢັ້ງຢືນ</button><p class="hint">ເປີດລິ້ງໃນ Chrome ເພື່ອດາວໂຫຼດ ຫຼື ພິມ.</p>` : html`<a class="btn primary" id="cert-file" hidden>${icon('download')}ດາວໂຫຼດຮູບໃບຢັ້ງຢືນ</a><button type="button" class="btn" data-do="print">ພິມ</button><button type="button" class="btn plain" data-do="cert-share" data-link="${link}" data-name="${c.name}">${icon('share')}ແຊລິ້ງ</button>`}</div>`,
  after: async () => {
    const blob = await drawCertificate(c, { logo: S.config.settings.LogoURL || '/icons/icon.svg', address: link.replace(/^https?:\/\//, '') }), box = $('#cert'); if (!box || !blob) return;
    const url = URL.createObjectURL(blob); box.innerHTML = html`<img src="${url}" alt="ໃບຢັ້ງຢືນຂອງ ${c.name}">`;
    const a = $('#cert-file'); if (a) { a.href = url; a.download = `houseasa-certificate-${c.code}.png`; a.hidden = false; }
  } };
};
/** ຍອດໄລ, ຄຳຄິດເຫັນ ແລະ ແຊ ລວມຂອງທັງແອັບ */
const num = (n) => Number(n).toLocaleString('en-US');
const totals = (t) => html`<dl class="totals"><div><dt>${icon('heart')}ໄລ</dt><dd id="t-likes">${num(t.likes)}</dd></div><div><dt>${icon('chat')}ຄຳຄິດເຫັນ</dt><dd id="t-comments">${num(t.comments)}</dd></div><div><dt>${icon('share')}ແຊ</dt><dd id="t-shares">${num(t.shares)}</dd></div></dl>`;
const publicTotals = () => { const t = S.config.social; return t && t.likes + t.comments + t.shares > 0 && html`<h2>ສຽງຕອບຮັບຈາກສະມາຊິກ</h2>${totals(t)}`; };
const appSocial = (s, link = true) => html`<section aria-labelledby="h-app"><h2 id="h-app">ສຽງຕອບຮັບຕໍ່ແອັບ ເຮົາອາສາ</h2>${totals(s.total)}
  <div class="bar"><button type="button" class="quiet ${s.liked ? 'on' : ''}" id="app-like" data-do="app-like" aria-pressed="${String(s.liked)}">${icon('heart', s.liked ? 'fill' : '')}ໄລແອັບນີ້</button>
  ${link && html`<a class="quiet" href="#/feedback">${icon('chat')}ຄຳຄິດເຫັນ</a>`}<button type="button" class="quiet" data-do="app-share">${icon('share')}ແຊແອັບ</button></div></section>`;
const socialNow = () => api('GET', '/social', undefined, { quiet: true }).catch(() => null);
const nettest = () => ({ title: 'ກວດການເຊື່ອມຕໍ່', body: html`${back(S.me ? '#/me' : '#/login', 'ກັບຄືນ')}<h1 tabindex="-1">ກວດການເຊື່ອມຕໍ່</h1>
  <p>ກວດວ່າເຄືອຂ່າຍທີ່ທ່ານໃຊ້ຢູ່ ເປີດທີ່ຢູ່ໃດໄດ້ແດ່. ຜົນຈະສົ່ງໃຫ້ທີມງານ ເພື່ອແກ້ບັນຫາການເຂົ້າແອັບ. ບໍ່ມີຂໍ້ມູນສ່ວນຕົວ.</p>
  <button type="button" class="btn primary big" data-do="nettest">ເລີ່ມກວດ</button><div id="net" role="status"></div>` });
const guest = {
  nettest,
  verify: verifyView,
  async login() {
    return { title: 'ເຂົ້າສູ່ລະບົບ', body: html`<form class="stack" data-form="login"><h1 tabindex="-1">ເຂົ້າສູ່ລະບົບ</h1>
      ${field('username', 'ຊື່ຜູ້ໃຊ້', { autocomplete: 'username', autocapitalize: 'none' })}${field('password', 'ລະຫັດຜ່ານ', { type: 'password', autocomplete: 'current-password' })}
      <p class="form-error" role="alert"></p><button class="btn primary big">ເຂົ້າສູ່ລະບົບ</button>
      <p class="center">ຍັງບໍ່ມີບັນຊີ? <a href="#/register">ສະໝັກສະມາຊິກ</a></p><p class="center"><a href="#/notices">ເບິ່ງປະກາດຈາກອົງກອນ</a></p>
      <p class="center soft">ລືມລະຫັດຜ່ານ? ຕິດຕໍ່ຜູ້ດູແລ ເພື່ອຕັ້ງລະຫັດໃໝ່</p><p class="center"><a class="soft" href="#/nettest">ກວດການເຊື່ອມຕໍ່</a></p></form>${iosGuide()}${publicTotals()}${projectInfo()}<div id="help"></div>`,
    after: () => showContacts($('#help')) };
  },
  async register() {
    return { title: 'ສະໝັກສະມາຊິກ', body: html`<form class="stack" data-form="register">${back('#/login', 'ເຂົ້າສູ່ລະບົບ')}<h1 tabindex="-1">ສະໝັກສະມາຊິກ</h1>
      ${choice('accountType', 'ລົງທະບຽນໃນນາມ', ACCOUNTS, 'Person')}
      <div class="if-org" hidden>${field('orgName', 'ຊື່ອົງກອນ', { maxlength: 150, hint: '1 ອົງກອນ ມີໄດ້ 1 ບັນຊີ. ໃສ່ຊື່ເຕັມຕາມໃບອະນຸຍາດ.' })}</div>
      <div class="if-person stack"><fieldset class="field"><legend>ທ່ານຕ້ອງການ</legend><div class="roles">
        <label class="role help"><input type="radio" name="userType" value="Helper" required>${icon('hand')}<span><strong>ຂໍຄວາມຊ່ວຍເຫຼືອ</strong>ສົ່ງຄຳຂໍ ແລ້ວມີອາສາສະໝັກມາຊ່ວຍ</span></label>
        <label class="role vol"><input type="radio" name="userType" value="Volunteer">${icon('heart')}<span><strong>ເປັນອາສາສະໝັກ</strong>ເບິ່ງຄຳຂໍ ແລະ ຮັບຊ່ວຍເຫຼືອ</span></label></div></fieldset>
      ${checks('helpModes', 'ຮູບແບບການຊ່ວຍເຫຼືອ', MODES, [], 'ເລືອກໄດ້ທັງສອງ')}</div>
      ${areaFields({}, 'ໃຊ້ຈັບຄູ່ກັບຄົນໃນແຂວງດຽວກັນ')}
      ${field('fullName', 'ຊື່ ແລະ ນາມສະກຸນ', { autocomplete: 'name', maxlength: 100 })}
      <div class="if-person stack">${field('age', 'ອາຍຸ', { type: 'number', min: 1, max: 120, inputmode: 'numeric' })}${choice('gender', 'ເພດ', GENDERS)}</div>
      ${field('phone', 'ເບີໂທ', { type: 'tel', autocomplete: 'tel', hint: 'ຕົວຢ່າງ 020 5555 1234' })}${field('whatsapp', 'ເບີ WhatsApp', { type: 'tel', required: false, hint: 'ປ້ອນສະເພາະຖ້າຕ່າງຈາກເບີໂທ' })}
      <div class="if-org" hidden>${field('logo', 'ໂລໂກ້ອົງກອນ', { type: 'file', accept: 'image/*', required: false })}</div>
      <div class="if-person">${field('photo', 'ຮູບຂອງທ່ານ', { type: 'file', accept: 'image/*', required: S.config.settings.RequirePhoto === 'yes', hint: 'ຮູບໜ້າຊັດເຈນ. ຜູ້ຂໍ ແລະ ອາສາສະໝັກຈະເຫັນຮູບນີ້ ເພື່ອຈື່ກັນໄດ້ຕອນພົບກັນ.' })}</div>
      ${docFields(S.config.settings.RequireDocument === 'yes')}
      ${field('username', 'ຊື່ຜູ້ໃຊ້', { autocomplete: 'username', autocapitalize: 'none', minlength: 3, maxlength: 40, hint: 'ຢ່າງໜ້ອຍ 3 ຕົວ ບໍ່ມີຍະຫວ່າງ' })}
      ${field('password', 'ລະຫັດຜ່ານ', { type: 'password', autocomplete: 'new-password', minlength: 8, hint: 'ຢ່າງໜ້ອຍ 8 ຕົວອັກສອນ' })}
      <details class="policy"><summary>ນະໂຍບາຍຄວາມເປັນສ່ວນຕົວ</summary><p>${S.config.settings.PrivacyPolicy}</p></details>
      <label class="tick"><input type="checkbox" name="acceptPolicy" required><span>ຂ້ອຍຍອມຮັບນະໂຍບາຍຄວາມເປັນສ່ວນຕົວ</span></label>
      <p class="form-error" role="alert"></p><button class="btn primary big">ສະໝັກສະມາຊິກ</button></form>${projectInfo()}`, after: accountNeeds };
  }
};

const views = {
  async home() {
    if (org()) { const [v, s] = await Promise.all([N.orgHome(), socialNow()]); return { ...v, body: html`${v.body}${s && appSocial(s)}` }; }
    const vol = volunteer();
    if (vol && !S.me.canHelp) S.me = await api('GET', '/me');
    const [notices, active, due, posts, pending, soc, push] = await Promise.all([api('GET', '/notices'), api('GET', '/requests/active'), api('GET', '/requests/to-rate'), api('GET', '/posts'), vol && S.me.canHelp ? api('GET', '/requests/pending') : [], socialNow(), pushState().catch(() => 'unsupported')]);
    const close = pending.filter((r) => r.near), nots = [...notices].sort((a, b) => b.near - a.near);
    const act = html`<section aria-labelledby="h-act"><h2 id="h-act">${vol ? 'ວຽກທີ່ທ່ານຮັບໄວ້' : 'ຄຳຂໍຂອງທ່ານ'}</h2><ul class="list">${active.slice(0, 5).map((r) => card(r, vol ? 'volunteer' : 'requester'))}</ul></section>`;
    return { title: 'ໜ້າຫຼັກ', live: ['requests', 'mine', 'posts', 'notices'], body: html`
      <header class="hero"><h1 tabindex="-1">ສະບາຍດີ, ${S.me.fullName}</h1><p>${S.config.settings.TaglineText}</p></header>
      ${!vol && html`<a class="ask" href="#/new">${icon('hand')}<span><strong>ຂໍຄວາມຊ່ວຍເຫຼືອ</strong>ບອກວ່າຕ້ອງການຫຍັງ, ໄປໃສ, ເວລາໃດ</span>${icon('next')}</a>`}
      ${vol && !S.me.canHelp ? waitVerify() : ['', 'Rejected'].includes(S.me.documentStatus) && S.config.settings.RequireDocument === 'yes' && html`<div class="nudge">${icon('shield')}<p>${S.me.documentStatus ? 'ເອກະສານຂອງທ່ານບໍ່ຜ່ານ. ກະລຸນາສົ່ງໃໝ່.' : 'ສົ່ງເອກະສານອ້າງອີງ ເພື່ອຢືນຢັນຕົວຕົນຂອງທ່ານ'}</p><a class="btn small" href="#/document">ສົ່ງເອກະສານ</a></div>`}
      ${!S.me.province && noArea()}
      ${due.length > 0 && html`<section aria-labelledby="h-due"><h2 id="h-due">ລໍຖ້າທ່ານໃຫ້ຄະແນນ</h2><ul class="list">${due.slice(0, 3).map(rateCard)}</ul></section>`}
      ${push === 'off' && !isNative() && html`<div class="nudge">${icon('bell')}<p>${vol ? 'ຮັບແຈ້ງເຕືອນທັນທີເມື່ອມີຄົນຕ້ອງການຄວາມຊ່ວຍເຫຼືອ' : 'ຮັບແຈ້ງເຕືອນເມື່ອມີອາສາສະໝັກຮັບຄຳຂໍຂອງທ່ານ'}</p><button type="button" class="btn small" data-do="push-on">ເປີດແຈ້ງເຕືອນ</button></div>`}
      ${active.length > 0 && act}
      ${vol && S.me.canHelp && html`<section aria-labelledby="h-pen"><h2 id="h-pen">ຄົນທີ່ລໍຖ້າຄວາມຊ່ວຍເຫຼືອ${close.length > 0 && html` <span class="count">${close.length}</span>`}</h2>
        ${close.length ? html`<ul class="list">${close.slice(0, 5).map((r) => card(r, 'none'))}</ul>${pending.length > 5 && html`<a class="btn plain" href="#/requests">ເບິ່ງທັງໝົດ</a>`}` : html`<p class="quietbox">ຕອນນີ້ບໍ່ມີຄຳຂໍລໍຖ້າ. ເມື່ອມີຄຳຂໍໃໝ່ ມັນຈະຂຶ້ນຢູ່ນີ້ທັນທີ.</p>`}</section>`}
      ${notices.length > 0 && html`<section aria-labelledby="h-not"><h2 id="h-not">ປະກາດຈາກອົງກອນ</h2><ul class="list">${nots.slice(0, 3).map(noticeCard)}</ul>${notices.length > 3 && html`<a class="btn plain" href="#/notices">ເບິ່ງທັງໝົດ ${notices.length} ປະກາດ</a>`}</section>`}
      ${posts[0] && html`<section aria-labelledby="h-news"><h2 id="h-news">ຂ່າວຫຼ້າສຸດ</h2><ul class="list">${postCard(posts[0])}</ul></section>`}${soc && appSocial(soc)}` , data: { posts } };
  },
  async requests(tab) {
    const vol = volunteer(), tabs = vol ? [['', 'ລໍຖ້າ'], ['active', 'ທີ່ຂ້ອຍຮັບ'], ['history', 'ປະຫວັດ']] : [['', 'ກຳລັງດຳເນີນ'], ['history', 'ປະຫວັດ']];
    if (!tabs.some(([t]) => t === (tab || ''))) tab = '';
    const kind = tab === 'history' ? 'history' : vol && !tab ? 'pending' : 'active';
    if (kind === 'pending' && !S.me.canHelp) S.me = await api('GET', '/me');
    const locked = kind === 'pending' && !S.me.canHelp, full = locked ? [] : await api('GET', '/requests/' + kind), far = kind === 'pending' ? full.filter((r) => !r.near).length : 0, list = far && !S.wide ? full.filter((r) => r.near) : full;
    const none = { pending: ['check', 'ບໍ່ມີຄຳຂໍລໍຖ້າ', 'ເມື່ອມີຄົນຕ້ອງການຄວາມຊ່ວຍເຫຼືອ ຄຳຂໍຈະຂຶ້ນຢູ່ນີ້ທັນທີ.'], active: vol ? ['hand', 'ທ່ານຍັງບໍ່ໄດ້ຮັບວຽກ', 'ເລືອກຄຳຂໍໃນແຖບ “ລໍຖ້າ” ເພື່ອເລີ່ມຊ່ວຍເຫຼືອ.'] : ['hand', 'ຍັງບໍ່ມີຄຳຂໍ', 'ສົ່ງຄຳຂໍ ແລ້ວອາສາສະໝັກຈະຕິດຕໍ່ຫາທ່ານ.'], history: ['log', 'ຍັງບໍ່ມີປະຫວັດ', 'ຄຳຂໍທີ່ສຳເລັດ ຫຼື ຍົກເລີກແລ້ວ ຈະຢູ່ນີ້.'] }[kind];
    const given = (h) => (h.given || h.received) && html`<dl class="given">${h.received && html`<div><dt>ທ່ານໄດ້ຮັບ</dt><dd>${stars({ count: 1, average: h.received.stars })}${h.received.comment && html` “${h.received.comment}”`}</dd></div>`}${h.given && html`<div><dt>ທ່ານໃຫ້</dt><dd>${stars({ count: 1, average: h.given.stars })}</dd></div>`}</dl>`;
    return { title: vol ? 'ວຽກຊ່ວຍເຫຼືອ' : 'ຄຳຂໍຂອງຂ້ອຍ', live: ['requests', 'mine'], body: html`<div class="head"><h1 tabindex="-1">${vol ? 'ວຽກຊ່ວຍເຫຼືອ' : 'ຄຳຂໍຂອງຂ້ອຍ'}</h1>${!vol && html`<a class="btn primary small" href="#/new">${icon('plus')}ສົ່ງຄຳຂໍ</a>`}</div>
      <nav class="tabs" aria-label="ປະເພດລາຍການ">${tabs.map(([t, l]) => html`<a href="#/requests${t && '/' + t}" id="tab-${t || 'first'}"${t === (tab || '') && html` aria-current="page"`}>${l}</a>`)}</nav>
      ${far > 0 && html`<p>${S.wide ? 'ສະແດງທົ່ວປະເທດ' : `ສະແດງ${S.me.province === 'VT' ? '' : 'ແຂວງ'}${provinceName(S.me.province)} ແລະ ອອນລາຍ`}. <button type="button" class="btn small" id="wide" data-do="wide">${S.wide ? 'ສະເພາະໃກ້ຂ້ອຍ' : `ເບິ່ງແຂວງອື່ນ ${far} ຄຳຂໍ`}</button></p>`}
      ${locked ? waitVerify() : list.length ? html`<ul class="list">${list.map((r) => (kind === 'history' ? html`${card(r, r.role)}${given(r)}` : card(r, kind === 'pending' ? 'none' : vol ? 'volunteer' : 'requester')))}</ul>` : empty(...none, kind === 'active' && !vol && html`<a class="btn primary" href="#/new">ສົ່ງຄຳຂໍ</a>`)}` };
  },
  async request(id) {
    const r = await api('GET', '/requests/' + id), other = r.role === 'requester' ? r.volunteer : r.requester;
    const live = r.status === 'pending' || r.status === 'accepted';
    return { title: r.topic, live: ['requests', 'mine'], body: html`${back('#/requests', 'ກັບຄືນ')}<h1 tabindex="-1">${r.topic}</h1>
      ${progress(r)}
      <dl class="facts"><div><dt>${icon('clock')}ວັນເວລາ</dt><dd>${when(r)}</dd></div><div><dt>${icon('hand')}ຮູບແບບ</dt><dd>${modeText([r.mode])}</dd></div>${r.province && html`<div><dt>${icon('map')}ພື້ນທີ່</dt><dd>${areaText(r.district, r.province)}</dd></div>`}</dl>
      ${r.status === 'accepted' && html`<p class="soft">ພວກເຮົາຈະເຕືອນທ່ານທັງສອງກ່ອນເວລານັດ 1 ຊົ່ວໂມງ. <a href="${calendar(r)}" target="_blank" rel="noopener noreferrer">ເພີ່ມໃສ່ Google ປະຕິທິນ</a></p>`}
      ${route(r, true)}
      <h2>ລາຍລະອຽດ</h2>${r.voice && player(`/requests/${r.id}/voice`, 'ທີ່ຜູ້ຂໍອັດໄວ້')}${r.details && html`<p class="pre">${linkify(r.details)}</p>`}
      <h2>${r.role === 'requester' ? 'ອາສາສະໝັກ' : 'ຜູ້ຂໍ'}</h2>
      ${other ? html`<div class="person">${avatar(other.photoUrl)}<div><strong>${other.name}</strong>${orgTag(other)}${r.role !== 'requester' && html`<span class="soft">ອາຍຸ ${r.age} ປີ, ${r.gender}</span>`}${stars(other.rating)}${verifiedTag(other)}${other.helpModes.length > 0 && html`<span class="soft">ຮູບແບບການຊ່ວຍເຫຼືອ: ${modeText(other.helpModes)}</span>`}</div></div>` : html`<p class="quietbox">ກຳລັງລໍຖ້າອາສາສະໝັກ. ທ່ານຈະໄດ້ຮັບແຈ້ງເຕືອນເມື່ອມີຄົນຮັບ.</p>`}
      ${other && r.role !== 'viewer' && r.status !== 'cancelled' && html`<p><a class="btn${r.unread > 0 ? ' primary' : ''}" id="chat-${r.id}" href="#/chat/${r.id}">${icon('chat')}ຂໍ້ຄວາມໃນແອັບ${r.unread > 0 && ` (${r.unread} ໃໝ່)`}</a></p>`}
      ${live && other && html`<div id="contact" class="contact"></div>`}
      <div class="actions sticky">
        ${r.role === 'viewer' && html`<button type="button" class="btn primary big" data-do="accept" data-id="${r.id}">${icon('hand')}ຮັບຊ່ວຍເຫຼືອ</button>`}
        ${r.role === 'volunteer' && r.status === 'accepted' && html`<button type="button" class="btn primary big" data-do="complete" data-id="${r.id}">${icon('check')}ສຳເລັດວຽກ</button><button type="button" class="btn plain" data-do="release" data-id="${r.id}">${icon('undo')}ຄືນຄຳຂໍໃຫ້ຄົນອື່ນຮັບ</button>`}
        ${r.role === 'requester' && live && html`<button type="button" class="btn plain red" data-do="cancel" data-id="${r.id}">${icon('ban')}ຍົກເລີກຄຳຂໍ</button>`}
        ${r.canRate && html`<a class="btn primary big" href="#/rate/${r.id}">${icon('star')}ໃຫ້ຄະແນນ ${other.name}</a>`}
      </div>
      ${other && html`<p><a class="btn small plain" href="#/report/${r.id}">${icon('shield')}ລາຍງານບັນຫາກັບ${r.role === 'requester' ? 'ອາສາສະໝັກ' : 'ຜູ້ຂໍ'}</a></p>`}`,
    after: async () => {
      const box = $('#contact'); if (!box) return;
      const c = await api('GET', `/requests/${id}/contact`).catch(() => null);
      if (c?.hidden && box.isConnected) { box.innerHTML = html`<p class="soft">${c.name} ບໍ່ໄດ້ເປີດເຜີຍເບີໂທ.${r.role === 'viewer' ? ' ຮັບຄຳຂໍແລ້ວ ຈຶ່ງສົ່ງຂໍ້ຄວາມຫາກັນໄດ້.' : ' ກະລຸນາໃຊ້ຂໍ້ຄວາມໃນແອັບ.'}</p>`; return; }
      if (c && box.isConnected) box.innerHTML = html`<a class="btn" id="tel" href="tel:${c.tel}">${icon('phone')}ໂທ ${c.phone}</a><a class="btn" id="wa" href="https://wa.me/${c.whatsapp}" target="_blank" rel="noopener noreferrer">${icon('chat')}WhatsApp</a>`;
    } };
  },
  async new() {
    const m = S.me, topics = ['ຂໍລົດຮັບສົ່ງ', 'ພາໄປໂຮງໝໍ', 'ພາໄປຕະຫຼາດ', 'ຊ່ວຍຍົກເຄື່ອງ', 'ຊ່ວຍອ່ານເອກະສານ', 'ພາຍ່າງ / ນຳທາງ'];
    const place = (k, l) => html`<fieldset class="place"><legend>${l}</legend>${field(k + 'Name', 'ຊື່ສະຖານທີ່', { maxlength: 200 })}${field(k + 'Url', 'ລິ້ງແຜນທີ່', { type: 'url', required: false, placeholder: 'https://maps.app.goo.gl/…' })}
      <button type="button" class="btn small" data-do="locate" data-for="f-${k}Url">${icon('locate')}ໃຊ້ຕຳແໜ່ງປັດຈຸບັນ</button></fieldset>`;
    return { title: 'ຂໍຄວາມຊ່ວຍເຫຼືອ', body: html`${back('#/', 'ໜ້າຫຼັກ')}<h1 tabindex="-1">ຂໍຄວາມຊ່ວຍເຫຼືອ</h1><form class="stack" data-form="request">
      ${canRecord() && html`<section class="say" aria-labelledby="say-h"><h2 id="say-h">ເວົ້າແທນການພິມ</h2>${recorder('ບອກວ່າຕ້ອງການຫຍັງ ແລະ ຢູ່ໃສ. ຫຼັງຈາກອັດແລ້ວ ເລືອກພຽງຮູບແບບ, ວັນທີ ແລະ ເວລາ. ສູງສຸດ 2 ນາທີ.')}</section>`}
      ${choice('mode', 'ຮູບແບບການຊ່ວຍເຫຼືອ', MODES.map(([v, l, d]) => [v, `${l}: ${d}`]), m.helpModes.length === 1 ? m.helpModes[0] : '')}
      ${areaFields(m, 'ບ່ອນທີ່ຕ້ອງການຄວາມຊ່ວຍເຫຼືອ')}
      <div>${field('topic', 'ຕ້ອງການໃຫ້ຊ່ວຍຫຍັງ', { maxlength: 120 })}<div class="chips" role="group" aria-label="ຫົວຂໍ້ທີ່ໃຊ້ເລື້ອຍ">${topics.map((t) => html`<button type="button" data-do="topic">${t}</button>`)}</div></div>
      ${field('details', 'ລາຍລະອຽດ', { type: 'textarea', rows: 4, maxlength: 1500, hint: 'ບອກສິ່ງທີ່ອາສາສະໝັກຄວນຮູ້ ເຊັ່ນ ໃຊ້ລໍ້ເລື່ອນ, ເບິ່ງບໍ່ເຫັນ, ມີເຄື່ອງໜັກ' })}
      <div class="pair">${field('date', 'ວັນທີ', { type: 'date', min: laoToday(), value: laoToday() })}${field('time', 'ເວລາ', { type: 'time' })}</div>
      ${place('origin', 'ຕົ້ນທາງ')}${place('dest', 'ປາຍທາງ')}
      <details class="policy"><summary>ຜູ້ທີ່ຕ້ອງການຄວາມຊ່ວຍເຫຼືອ: ${m.fullName}, ${m.age} ປີ</summary><p>ແກ້ໄຂໄດ້ ຖ້າທ່ານຂໍແທນຄົນອື່ນ.</p>${field('fullName', 'ຊື່ ແລະ ນາມສະກຸນ', { value: m.fullName, maxlength: 100 })}${field('age', 'ອາຍຸ', { type: 'number', min: 1, max: 120, value: m.age })}${choice('gender', 'ເພດ', GENDERS, m.gender)}</details>
      <p class="hint">${m.hidePhone ? 'ອາສາສະໝັກຈະເຫັນຊື່ ແລະ ອາຍຸ ແຕ່ບໍ່ເຫັນເບີໂທຂອງທ່ານ.' : 'ອາສາສະໝັກຈະເຫັນຊື່, ອາຍຸ ແລະ ເບີໂທຂອງທ່ານ ເພື່ອຕິດຕໍ່ຫາ. ຖ້າບໍ່ຢາກໃຫ້ເບີໂທ ປິດໄດ້ໃນ ຂ້ອຍ, ແກ້ໄຂໂປຣໄຟລ໌.'}</p>
      <p class="form-error" role="alert"></p><button class="btn orange big">ສົ່ງຄຳຂໍ</button></form>`, after: requestNeeds };
  },
  async chat(id) {
    const c = await api('GET', `/requests/${id}/messages`);
    return { title: 'ຂໍ້ຄວາມກັບ ' + c.with, chat: id, body: html`${back('#/request/' + id, 'ຄຳຂໍ')}<h1 tabindex="-1">ຂໍ້ຄວາມກັບ ${c.with}</h1><p class="soft">${c.topic}</p>
      <ol id="log" class="chat" role="log" aria-live="polite" aria-label="ຂໍ້ຄວາມ">${c.messages.map((x) => bubble(id, c.with, x))}</ol>${!c.messages.length && html`<p class="quietbox" id="nochat">ຍັງບໍ່ມີຂໍ້ຄວາມ. ທັກທາຍ ແລະ ນັດໝາຍກັນໄດ້ຢູ່ນີ້.</p>`}
      ${c.open ? html`<form class="stack say" data-form="message" data-id="${id}">${field('text', 'ຂຽນຂໍ້ຄວາມ', { type: 'textarea', rows: 2, maxlength: 1000, required: false })}${recorder('ຫຼື ສົ່ງເປັນສຽງ ສູງສຸດ 2 ນາທີ')}<p class="form-error" role="alert"></p><button class="btn primary big">${icon('send')}ສົ່ງ</button></form>` : html`<p class="quietbox">ວຽກນີ້ຈົບແລ້ວ ຈຶ່ງສົ່ງຂໍ້ຄວາມອີກບໍ່ໄດ້.</p>`}`,
    after: () => { const l = $('#log').lastElementChild; if (l && c.messages.length > 4) l.scrollIntoView({ block: 'center' }); } };
  },
  verify: verifyView,
  async service() {
    if (!volunteer()) { go('#/me'); return null; }
    const v = await api('GET', '/me/service'), say = { Pending: 'ລໍຖ້າຜູ້ດູແລອະນຸມັດ', Rejected: 'ບໍ່ໄດ້ອອກ', Revoked: 'ຖືກຍົກເລີກ' };
    return { title: 'ຊົ່ວໂມງອາສາ', body: html`${back('#/me', 'ຂ້ອຍ')}<h1 tabindex="-1">ຊົ່ວໂມງອາສາ</h1><p class="total"><strong>${v.hours}</strong> ຊົ່ວໂມງ ຈາກ ${v.jobs.length} ຄັ້ງ</p>
      <h2>ໃບຢັ້ງຢືນ</h2>${v.certificates.length > 0 && html`<ul class="menu">${v.certificates.map((c) => html`<li>${c.code ? html`<a href="#/verify/${c.code}">${icon('shield')}<span>${c.hours} ຊົ່ວໂມງ<span class="soft">ອອກວັນທີ ${longDay(c.issuedAt)}</span></span>${icon('next')}</a>` : html`<div class="menu-row"><span>${say[c.status]}<span class="soft">ຂໍວັນທີ ${longDay(c.requestedAt)}${c.note && html`. ${c.note}`}</span></span></div>`}</li>`)}</ul>`}
      ${v.canRequest ? html`<button type="button" class="btn primary" data-do="cert-ask">ຂໍໃບຢັ້ງຢືນ</button><p class="hint">ໃຊ້ສະແດງໃຫ້ມະຫາວິທະຍາໄລ ຫຼື ບ່ອນເຮັດວຽກ. ຜູ້ດູແລຈະກວດຊົ່ວໂມງກ່ອນອອກໃຫ້.</p>` : !v.certificates.length && html`<p class="soft">ຊ່ວຍເຫຼືອສຳເລັດຢ່າງໜ້ອຍ 1 ຄັ້ງ ແລ້ວຈຶ່ງຂໍໃບຢັ້ງຢືນໄດ້.</p>`}
      ${v.jobs.length > 0 && html`<h2>ລາຍການ</h2><ul class="menu">${v.jobs.map((j) => html`<li><div class="menu-row"><span>${longDay(j.date)}<span class="soft">${modeText([j.mode])}${!j.confirmed && ', ຜູ້ຂໍຍັງບໍ່ທັນຢືນຢັນ'}</span></span><strong>${j.hours || '–'} ຊມ</strong></div></li>`)}</ul>`}` };
  },
  async report(id) {
    const r = await api('GET', '/requests/' + id), o = r.role === 'requester' ? r.volunteer : r.requester; if (!o) { go('#/request/' + id); return null; }
    return { title: 'ລາຍງານບັນຫາ', body: html`${back('#/request/' + id, 'ກັບຄືນ')}<h1 tabindex="-1">ລາຍງານບັນຫາ</h1><p>ກ່ຽວກັບ <strong>${o.name}</strong> ໃນຄຳຂໍ “${r.topic}”. ມີແຕ່ຜູ້ດູແລໂຄງການທີ່ເຫັນລາຍງານນີ້, ${o.name} ຈະບໍ່ເຫັນ. ຜູ້ດູແລຈະເບິ່ງຂໍ້ຄວາມລະຫວ່າງທ່ານທັງສອງໃນຄຳຂໍນີ້ໄດ້ ເພື່ອກວດສອບ.</p>
      <div class="nudge">${icon('phone')}<p>ຖ້າທ່ານຢູ່ໃນອັນຕະລາຍຕອນນີ້ ໃຫ້ໂທທັນທີ</p><a class="btn small" href="tel:1191">ຕຳຫຼວດ 1191</a><a class="btn small" href="tel:1195">ລົດໂຮງໝໍ 1195</a></div>
      <form class="stack" data-form="report" data-id="${id}">${choice('reason', 'ເກີດຫຍັງຂຶ້ນ', REASONS.map((x) => [x, x]))}
      ${field('detail', 'ລາຍລະອຽດ', { type: 'textarea', maxlength: 1500, rows: 5, hint: 'ບອກວ່າເກີດຫຍັງຂຶ້ນ, ເວລາໃດ ແລະ ຢູ່ໃສ' })}<p class="form-error" role="alert"></p><button class="btn primary big">ສົ່ງລາຍງານ</button></form>` };
  },
  async rate(id) {
    const r = await api('GET', '/requests/' + id); if (!r.canRate) { go('#/request/' + id); return null; }
    const o = r.role === 'requester' ? r.volunteer : r.requester;
    return { title: 'ໃຫ້ຄະແນນ', body: html`${back('#/request/' + id, 'ກັບຄືນ')}<h1 tabindex="-1">ໃຫ້ຄະແນນ ${o.name}</h1><p class="soft">${r.topic}</p>
      <form class="stack" data-form="rate" data-id="${id}"><fieldset class="starpick"><legend>ການຊ່ວຍເຫຼືອຄັ້ງນີ້ເປັນແນວໃດ</legend><div>${[1, 2, 3, 4, 5].map((n) => html`<label><input type="radio" name="stars" value="${n}" required>${icon('star', 'fill')}<span class="sr">${n} ດາວ</span></label>`)}</div></fieldset>
      ${r.role === 'requester' && hoursField(r.hours || 1, r.hours ? 'ອາສາສະໝັກບັນທຶກໄວ້. ແກ້ໄດ້ຖ້າບໍ່ຖືກ.' : 'ໃຊ້ນັບຊົ່ວໂມງອາສາໃຫ້ອາສາສະໝັກ')}
      ${field('comment', 'ຄຳຄິດເຫັນ', { type: 'textarea', required: false, maxlength: 500, rows: 3 })}<p class="form-error" role="alert"></p><button class="btn primary big">ສົ່ງຄະແນນ</button></form>` };
  },
  async news() {
    const posts = await api('GET', '/posts');
    return { title: 'ຂ່າວ', live: ['posts', 'comments'], data: { posts }, body: html`<h1 tabindex="-1">ຂ່າວປະຊາສຳພັນ</h1>${posts.length ? html`<ul class="list">${posts.map(postCard)}</ul>` : empty('news', 'ຍັງບໍ່ມີຂ່າວ', 'ຂ່າວຈາກໂຄງການຈະຂຶ້ນຢູ່ນີ້.')}` };
  },
  async post(id) {
    const [posts, list] = await Promise.all([api('GET', '/posts'), api('GET', `/posts/${id}/comments`)]), p = posts.find((x) => String(x.id) === String(id));
    return { title: p.title, data: { posts }, comments: id, body: html`${back('#/news', 'ຂ່າວທັງໝົດ')}<article class="post full">${p.imageUrl && html`<img class="cover" src="${p.imageUrl}" alt="">`}
      <h1 tabindex="-1">${p.title}</h1><p class="soft">${ago(p.createdAt)}</p><div class="pre">${linkify(p.content)}</div>${postBar(p)}</article>
      <section aria-labelledby="h-cm"><h2 id="h-cm">ຄຳຄິດເຫັນ</h2><div id="comments">${commentList(list)}</div>
      <form class="stack" data-form="comment" data-id="${id}">${field('text', 'ຂຽນຄຳຄິດເຫັນ', { type: 'textarea', rows: 2, maxlength: 500 })}<p class="form-error" role="alert"></p><button class="btn primary">ສົ່ງຄຳຄິດເຫັນ</button></form></section>` };
  },
  nettest,
  async feedback() {
    const [s, list] = await Promise.all([api('GET', '/social'), api('GET', '/posts/0/comments')]);
    return { title: 'ຄຳຄິດເຫັນຕໍ່ແອັບ', comments: '0', body: html`${back('#/home', 'ໜ້າຫຼັກ')}<h1 tabindex="-1">ຄຳຄິດເຫັນຕໍ່ແອັບ</h1><p class="soft">ບອກວ່າມັກຫຍັງ ຫຼື ຢາກໃຫ້ປັບປຸງຫຍັງ. ສະມາຊິກທຸກຄົນຈະເຫັນຊື່ ແລະ ຄຳຄິດເຫັນຂອງທ່ານ.</p>
      <form class="stack" data-form="comment" data-id="0">${field('text', 'ຂຽນຄຳຄິດເຫັນ', { type: 'textarea', rows: 3, maxlength: 500 })}<p class="form-error" role="alert"></p><button class="btn primary">ສົ່ງຄຳຄິດເຫັນ</button></form>
      <section aria-labelledby="h-cm"><h2 id="h-cm">ຄຳຄິດເຫັນຂອງສະມາຊິກ</h2><div id="comments">${commentList(list)}</div></section>${appSocial(s, false)}` };
  },
  async me() {
    S.me = await api('GET', '/me');
    const m = S.me, push = await pushState().catch(() => 'unsupported');
    const say = { on: 'ເປີດຢູ່', off: 'ປິດຢູ່', denied: 'ຖືກປິດໃນການຕັ້ງຄ່າຂອງ browser', unsupported: 'browser ນີ້ບໍ່ຮອງຮັບ' }[push];
    const row = (href, ic, l) => html`<li><a href="${href}">${icon(ic)}<span>${l}</span>${icon('next')}</a></li>`;
    return { title: 'ຂ້ອຍ', body: html`<div class="profile">${avatar(m.photoUrl, 'xl')}<div><h1 tabindex="-1">${m.orgName || m.fullName}</h1><p>${m.province && html`${areaText(m.district, m.province)}<br>`}${org() ? `ອົງກອນ. ຜູ້ຕາງໜ້າ ${m.fullName}` : volunteer() ? 'ອາສາສະໝັກ' : 'ຜູ້ຂໍຄວາມຊ່ວຍເຫຼືອ'}${m.helpModes.length > 0 && html`, ${modeText(m.helpModes)}`}</p></div></div>
      ${!org() && html`<dl class="facts two"><div><dt>ຄະແນນ</dt><dd>${stars(m.rating)}</dd></div><div><dt>${volunteer() ? 'ຊ່ວຍສຳເລັດ' : 'ໄດ້ຮັບການຊ່ວຍ'}</dt><dd>${m.helpCount} ຄັ້ງ</dd></div></dl>`}
      ${iosGuide()}<ul class="menu"><li><div class="menu-row">${icon('bell')}<span>ແຈ້ງເຕືອນ<span class="soft">${say}</span></span>${push === 'off' && html`<button type="button" class="btn small" data-do="push-on">ເປີດ</button>`}${push === 'on' && !isNative() && html`<button type="button" class="btn small" data-do="push-off">ປິດ</button>`}${push === 'on' && isNative() && html`<button type="button" class="btn small" data-do="push-settings">ຕັ້ງຄ່າ</button>`}</div></li>
        ${S.installer && html`<li><button type="button" data-do="install">${icon('download')}<span>ຕິດຕັ້ງແອັບໃນໜ້າຈໍຫຼັກ</span></button></li>`}
        ${volunteer() && row('#/service', 'clock', 'ຊົ່ວໂມງອາສາ ແລະ ໃບຢັ້ງຢືນ')}${row('#/edit', 'edit', 'ແກ້ໄຂໂປຣໄຟລ໌')}${row('#/document', 'shield', (org() ? 'ໃບອະນຸຍາດອົງກອນ: ' : 'ເອກະສານອ້າງອີງ: ') + DOC_STATUS[m.documentStatus])}${row('#/password', 'key', 'ປ່ຽນລະຫັດຜ່ານ')}${row('#/about', 'info', 'ກ່ຽວກັບໂຄງການ ແລະ ຕິດຕໍ່')}${row('#/nettest', 'link', 'ກວດການເຊື່ອມຕໍ່')}
        <li><button type="button" data-do="logout">${icon('logout')}<span>ອອກຈາກລະບົບ</span></button></li></ul>
      <p class="center"><a class="soft" href="#/delete">ລຶບບັນຊີຂອງຂ້ອຍ</a></p><p class="center soft">${S.config.settings.FooterText}</p>` };
  },
  async edit() {
    const m = S.me;
    return { title: 'ແກ້ໄຂໂປຣໄຟລ໌', body: html`${back('#/me', 'ຂ້ອຍ')}<h1 tabindex="-1">ແກ້ໄຂໂປຣໄຟລ໌</h1><form class="stack" data-form="edit">
      <div class="photo"><span id="pic">${avatar(m.photoUrl, 'xl')}</span><div><label class="btn small" for="photo">${icon('camera')}ເລືອກຮູບ</label><input class="sr" type="file" id="photo" accept="image/*">${m.photoUrl && html`<button type="button" class="btn small plain red" data-do="no-photo">ລຶບຮູບ</button>`}</div></div>
      ${org() && field('orgName', 'ຊື່ອົງກອນ', { value: m.orgName, maxlength: 150, hint: 'ຖ້າປ່ຽນຊື່ ຕ້ອງສົ່ງໃບອະນຸຍາດໃຫ້ກວດຄືນ.' })}
      ${areaFields(m)}
      ${field('fullName', org() ? 'ຊື່ ແລະ ນາມສະກຸນ ຜູ້ຕາງໜ້າ' : 'ຊື່ ແລະ ນາມສະກຸນ', { value: m.fullName, maxlength: 100 })}${!org() && html`${field('age', 'ອາຍຸ', { type: 'number', min: 1, max: 120, value: m.age })}${choice('gender', 'ເພດ', GENDERS, m.gender)}
      ${checks('helpModes', 'ຮູບແບບການຊ່ວຍເຫຼືອ', MODES, m.helpModes, 'ເລືອກໄດ້ທັງສອງ')}`}
      ${field('phone', 'ເບີໂທ', { type: 'tel', value: m.phone })}${field('whatsapp', 'ເບີ WhatsApp', { type: 'tel', value: m.whatsapp, required: false })}
      ${!org() && html`<label class="tick"><input type="checkbox" name="hidePhone"${m.hidePhone && html` checked`}><span>ບໍ່ໃຫ້ຄູ່ຊ່ວຍເຫຼືອເຫັນເບີໂທຂອງຂ້ອຍ (ໃຊ້ຂໍ້ຄວາມໃນແອັບແທນ)</span></label>`}
      <p class="form-error" role="alert"></p><button class="btn primary big">ບັນທຶກ</button></form>` };
  },
  async document() {
    S.me = await api('GET', '/me');
    const m = S.me, st = m.documentStatus;
    return { title: 'ເອກະສານອ້າງອີງ', body: html`${back('#/me', 'ຂ້ອຍ')}<h1 tabindex="-1">ເອກະສານອ້າງອີງ</h1>
      <p><strong>ສະຖານະ: ${DOC_STATUS[st]}</strong>${m.documentType && html`<br><span class="soft">${m.documentType}</span>`}</p>${m.documentNote && html`<p class="quietbox">ເຫດຜົນ: ${m.documentNote}</p>`}
      ${st === 'Verified' ? html`<p>ທ່ານບໍ່ຕ້ອງສົ່ງຫຍັງອີກ.</p>` : html`<form class="stack" data-form="document">${docFields(true, m.documentType, org())}<p class="form-error" role="alert"></p><button class="btn primary big">ສົ່ງເອກະສານ</button></form>`}`, after: docNeeds };
  },
  async password() {
    return { title: 'ປ່ຽນລະຫັດຜ່ານ', body: html`${back('#/me', 'ຂ້ອຍ')}<h1 tabindex="-1">ປ່ຽນລະຫັດຜ່ານ</h1><p class="soft">ອຸປະກອນອື່ນທີ່ເຂົ້າລະບົບໄວ້ ຈະຕ້ອງເຂົ້າໃໝ່.</p><form class="stack" data-form="password"><input type="hidden" name="u" autocomplete="username" value="${S.me.username}">
      ${field('current', 'ລະຫັດຜ່ານປັດຈຸບັນ', { type: 'password', autocomplete: 'current-password' })}${field('next', 'ລະຫັດຜ່ານໃໝ່', { type: 'password', autocomplete: 'new-password', minlength: 8, hint: 'ຢ່າງໜ້ອຍ 8 ຕົວອັກສອນ' })}
      <p class="form-error" role="alert"></p><button class="btn primary big">ປ່ຽນລະຫັດຜ່ານ</button></form>` };
  },
  async delete() {
    return { title: 'ລຶບບັນຊີ', body: html`${back('#/me', 'ຂ້ອຍ')}<h1 tabindex="-1">ລຶບບັນຊີຂອງຂ້ອຍ</h1><p>ຊື່, ເບີໂທ, ຮູບ, ຄຳຂໍ ແລະ ຄຳຄິດເຫັນຂອງທ່ານຈະຖືກລຶບຖາວອນ. ກູ້ຄືນບໍ່ໄດ້.</p><form class="stack" data-form="delete">${field('password', 'ປ້ອນລະຫັດຜ່ານເພື່ອຢືນຢັນ', { type: 'password', autocomplete: 'current-password' })}
      <p class="form-error" role="alert"></p><button class="btn danger big">ລຶບບັນຊີຖາວອນ</button></form>` };
  },
  async about() {
    const a = await api('GET', '/about'); if (!S.config.stats) S.config = await api('GET', '/config');
    const s = S.config.settings, n = S.config.stats;
    return { title: 'ກ່ຽວກັບໂຄງການ', body: html`${back('#/me', 'ຂ້ອຍ')}<h1 tabindex="-1">ກ່ຽວກັບໂຄງການ</h1><p class="lead">${s.WelcomeMessage}</p>
      <p>ຕອນນີ້ມີອາສາສະໝັກ ${n.volunteers} ຄົນ ແລະ ຜູ້ຂໍຄວາມຊ່ວຍເຫຼືອ ${n.helpers} ຄົນ. ຊ່ວຍເຫຼືອສຳເລັດແລ້ວ ${n.helped} ຄັ້ງ.</p>
      ${a.topics.map((t) => html`<h2>${t.title}</h2><p class="pre">${linkify(t.content)}</p>`)}${publicTotals()}${projectInfo()}${contacts(a.contacts)}<h2>ນະໂຍບາຍຄວາມເປັນສ່ວນຕົວ</h2><p class="pre">${s.PrivacyPolicy}</p>
      <p class="center"><a class="soft" href="/admin">ສຳລັບຜູ້ດູແລລະບົບ</a></p>` };
  }
};
const contacts = (list) => list.map((c) => html`<h2>${c.title}</h2><ul class="menu">${c.items.map((i) => { const mail = /^mailto:/.test(i.url) && i.url.slice(7); return html`<li><div class="menu-row"><span>${i.text || i.phone || mail || i.url}${i.text && i.phone && html`<span class="soft">${i.phone}</span>`}${mail && (i.text || i.phone) && html`<span class="soft">${mail}</span>`}</span>${i.phone && html`<a class="btn small" href="tel:${i.phone.replace(/[^\d+]/g, '')}">${icon('phone')}ໂທ<span class="sr"> ${i.phone}</span></a>`}${mail ? html`<a class="btn small" href="${i.url}">${icon('text')}ຂຽນອີເມວ<span class="sr"> ຫາ ${mail}</span></a>` : i.url && html`<a class="btn small" href="${i.url}" target="_blank" rel="noopener noreferrer">${icon('link')}ເປີດ</a>`}</div></li>`; })}</ul>`);
async function showContacts(el) {
  const fill = (a) => { const t = a && String(html`${contacts(a.contacts)}`); if (t && el?.isConnected && el.dataset.t !== t) { el.dataset.t = t; el.innerHTML = t; } };
  fill(glance('/about')); fill(await api('GET', '/about', undefined, { quiet: true, fresh: true }).catch(() => null));
}
const commentList = (list) => (list.length ? html`<ul class="comments">${list.map((c) => html`<li>${avatar(c.photoUrl)}<div><p><strong>${c.name}</strong> <span class="soft">${ago(c.createdAt)}</span></p><p class="pre">${c.text}</p>${c.mine && html`<button type="button" class="textbtn red" data-do="del-comment" data-id="${c.id}">ລຶບ</button>`}</div></li>`)}</ul>` : html`<p class="quietbox">ຍັງບໍ່ມີຄຳຄິດເຫັນ. ຂຽນເປັນຄົນທຳອິດໄດ້ເລີຍ.</p>`);

// ---------- ນຳທາງ ----------
let page = null, seq = 0;
const go = (h) => { if (location.hash === h) render(); else location.hash = h; };
const parse = () => { const [n = '', arg] = location.hash.replace(/^#\/?/, '').split('/').map(decodeURIComponent); return [n || 'home', arg]; };
const NAV = () => [['#/', 'home', 'ໜ້າຫຼັກ', ['home', 'new']], !org() && ['#/requests', 'hand', volunteer() ? 'ວຽກ' : 'ຄຳຂໍ', ['requests', 'request', 'rate', 'report', 'chat']], ['#/notices', 'megaphone', 'ປະກາດ', ['notices', 'notice', 'post-notice', 'edit-notice', 'report-notice']], ['#/news', 'news', 'ຂ່າວ', ['news', 'post']], ['#/me', 'user', 'ຂ້ອຍ', ['me', 'edit', 'document', 'password', 'delete', 'about', 'service', 'verify']]].filter(Boolean);
const logo = (cls = '') => html`<img class="logo ${cls}" src="${S.config?.settings.LogoURL || '/icons/icon.svg'}" alt="">`;

function shell() {
  const mode = S.me ? 'member' : 'guest';
  if (root.dataset.mode !== mode) {
    root.dataset.mode = mode;
    root.innerHTML = S.me ? html`<div class="app"><nav class="nav" aria-label="ເມນູຫຼັກ"><a class="brand" href="#/">${logo()}<span>ເຮົາອາສາ</span></a><div id="nav"></div></nav><main id="main"></main></div>`
      : html`<div class="auth"><div class="auth-side">${logo('big')}<p class="wordmark">ເຮົາອາສາ</p>${Cord}<p class="welcome">${S.config.settings.WelcomeTitle}</p><p>${S.config.settings.TaglineText}</p></div><main id="main"></main></div>`;
  }
}
function paintNav(name) {
  const el = $('#nav'); if (!el) return;
  el.innerHTML = html`${NAV().map(([h, i, l, names]) => html`<a href="${h}"${names.includes(name) && html` aria-current="page"`}>${icon(i)}<span>${l}</span></a>`)}`;
}
const problem = (e) => ({ title: 'ເປີດໜ້ານີ້ບໍ່ໄດ້', body: html`<h1 tabindex="-1" class="sr">ເປີດໜ້ານີ້ບໍ່ໄດ້</h1>${empty('info', e.message, '', e.status === 403 || e.status === 404 ? html`<a class="btn" href="#/">ໄປໜ້າຫຼັກ</a>` : html`<button type="button" class="btn" data-do="retry">ລອງໃໝ່</button>`)}` });

/** ໜ້າທີ່ສະແດງຈາກຂໍ້ມູນຫຼ້າສຸດໃນເຄື່ອງກ່ອນ ແລ້ວຄ່ອຍປ່ຽນເມື່ອຂໍ້ມູນໃໝ່ມາຮອດ */
const QUICK = new Set(['home', 'requests', 'notices', 'news', 'me', 'about']);
/** ປ່ຽນສະເພາະສ່ວນທີ່ຕ່າງກັນ ເພື່ອບໍ່ໃຫ້ screen reader ເສຍຕຳແໜ່ງທີ່ກຳລັງອ່ານ */
function swap(old, now) {
  const a = [...old.childNodes], b = [...now.childNodes]; let i = 0, j = 0;
  while (i < a.length && i < b.length && a[i].isEqualNode(b[i])) i++;
  while (j < a.length - i && j < b.length - i && a[a.length - 1 - j].isEqualNode(b[b.length - 1 - j])) j++;
  const tail = a[a.length - j] || null;
  a.slice(i, a.length - j).forEach((n) => n.remove()); b.slice(i, b.length - j).forEach((n) => old.insertBefore(n, tail));
}
function paint(v, name, arg, refresh) {
  const main = $('#main'), at = main.contains(document.activeElement) ? document.activeElement : null, focusId = at?.id;
  page = { ...v, name, arg };
  const box = document.createElement('div'); box.innerHTML = html`<div class="view v-${name}${v.wide ? ' wide' : ''}">${v.body}</div>`;
  const now = box.firstElementChild, old = main.firstElementChild;
  if (refresh && old?.className === now.className) swap(old, now); else main.replaceChildren(now);
  document.title = v.title + (S.me ? ' | ເຮົາອາສາ' : ' | ເຮົາອາສາ House Asa');
  paintNav(name);
  if (!refresh) { scrollTo(0, 0); $('h1', main)?.focus({ preventScroll: true }); }
  else if (at && !at.isConnected) (focusId ? document.getElementById(focusId) : at.tagName === 'H1' && $('h1', main))?.focus({ preventScroll: true });
  v.after?.();
}
/** refresh = ໂຫຼດຂໍ້ມູນໜ້າເກົ່າຄືນ ໂດຍບໍ່ເລື່ອນຈໍ ແລະ ບໍ່ຍ້າຍ focus */
const N = createNoticeViews({ S, api, go: (h) => go(h), back, render: (o) => render(o), REASONS });
Object.assign(views, N.views); guest.notices = N.views.notices; guest.notice = N.views.notice;
async function render({ refresh = false } = {}) {
  const my = ++seq; let [name, arg] = parse();
  if (org() && ['requests', 'request', 'new', 'service'].includes(name)) name = 'home';
  const set = S.me ? views : guest;
  if (!Object.hasOwn(set, name)) { if (!S.me) { if (name !== 'home') S.next = location.hash; name = 'login'; } else name = 'home'; }
  shell();
  const first = !refresh && QUICK.has(name) && await glimpse(() => set[name](arg));
  if (my !== seq) return;
  if (first) { paint(first, name, arg); refresh = true; }
  const main = $('#main'), wait = refresh ? 0 : setTimeout(() => { if (my === seq) { main.innerHTML = html`<p class="loading" role="status">ກຳລັງໂຫຼດ…</p>`; } }, 250);
  let v;
  try { v = await set[name](arg); } catch (e) {
    if (refresh || e.status === 401) { clearTimeout(wait); if (first && my === seq && e.status !== 401) { S.late = true; toast('ຍັງຕໍ່ເຊີບເວີບໍ່ໄດ້. ກຳລັງສະແດງຂໍ້ມູນຫຼ້າສຸດທີ່ມີ.', { kind: 'error' }); } return; } if (!e.status && e.name !== 'ApiError' && e.code === undefined) console.error(e); v = problem(e); }
  clearTimeout(wait);
  if (my !== seq || !v) return;
  paint(v, name, arg, refresh);
}
addEventListener('hashchange', () => { resetVoice(); render(); });
let soon = 0;
const refreshSoon = (spread = 0) => { clearTimeout(soon); soon = setTimeout(() => { if (S.me && page?.live && !$('#main [data-do=play][aria-busy]') && !$$('#main audio').some((a) => !a.ended)) render({ refresh: true }); }, 150 + Math.random() * spread); };      // spread: ບໍ່ໃຫ້ທຸກຄົນໂຫຼດພ້ອມກັນ

// ---------- ເຂົ້າ / ອອກ ----------
async function signIn(res) {
  S.token = res.token; S.me = res.user; store.set('houseasa_token', res.token); forget(); keep('/me', res.user);
  connect(); enablePush(api, S.config.vapidKey, false).catch(() => {});
  const next = S.next || '#/'; S.next = ''; go(next);
}
function signOut() {
  S.token = ''; S.me = null; page = null; store.set('houseasa_token', ''); forget(); stream?.abort(); stream = null;
  if (location.hash && !/^#\/(login|register)?$/.test(location.hash)) location.hash = '#/login'; else render();
}

// ---------- ອັບເດດທັນທີ ----------
let stream = null, chimeReady = null;
async function connect() {
  stream?.abort(); const ctl = stream = new AbortController(); let wait = 1000, first = true, seen;
  while (S.me && stream === ctl) {
    try {
      const res = await fetch(base() + '/api/events', { headers: { authorization: 'Bearer ' + S.token }, signal: ctl.signal });
      if (!res.ok) { if (res.status === 401) { api('GET', '/me', undefined, { quiet: true }).catch(() => {}); return; } throw new Error('stream'); }
      wait = 1000;
      const rd = res.body.pipeThrough(new TextDecoderStream()).getReader(); let buf = '';
      for (;;) {
        const { value, done } = await rd.read(); if (done) break;
        buf += value; const parts = buf.split('\n\n'); buf = parts.pop();
        for (const p of parts) if (p.startsWith('data: ')) {
          const e = JSON.parse(p.slice(6));
          if (e.type === 'hello' && (S.late || (!first && e.n !== seen))) { S.late = false; refreshSoon(); }             // ມີການປ່ຽນແປງລະຫວ່າງຂາດການເຊື່ອມຕໍ່
          first = false; seen = e.n; onEvent(e);
        }
      }
    } catch { if (ctl.signal.aborted) return; }
    await new Promise((r) => setTimeout(r, wait)); wait = Math.min(wait * 2, 60000);
  }
}
function onEvent(e) {
  if (e.type !== 'hello') forget(...({ posts: ['/posts', '/social'], comments: ['/posts', '/social'], notices: ['/notices', '/me/notices'] }[e.type] || ['/requests', '/notices']));
  if (e.type === 'message') { if (String(page?.chat) === String(e.id)) reloadChat(); else if (page?.live?.includes('mine')) refreshSoon(); return; }
  if (e.type === 'notice' && e.chat && String(page?.chat) === String(e.chat) && !document.hidden) return;      // ກຳລັງເປີດໜ້າຂໍ້ຄວາມນີ້ຢູ່
  if (e.type === 'notice') { toast(e.body, { kind: 'news', title: e.title, path: e.path }); if (e.sound) chime(); return; }
  if (e.type === 'comments' && page?.comments && String(page.comments) === String(e.id)) { reloadComments(); return; }
  if (page?.live?.includes(e.type)) refreshSoon(e.type === 'mine' ? 0 : 4000);
}
/** ເພີ່ມສະເພາະຂໍ້ຄວາມໃໝ່ ເພື່ອໃຫ້ screen reader ອ່ານສະເພາະອັນໃໝ່ */
let chatting = null;
function reloadChat() {
  const id = page?.chat; if (!id || document.hidden) return;
  chatting = (chatting || Promise.resolve()).then(async () => {
    const c = await api('GET', `/requests/${id}/messages`, undefined, { quiet: true }).catch(() => null), log = $('#log'); if (!c || !log || page?.chat !== id) return;
    const have = new Set([...log.children].map((l) => l.dataset.id)), add = c.messages.filter((x) => !have.has(String(x.id))); if (!add.length) return;
    $('#nochat')?.remove(); log.insertAdjacentHTML('beforeend', html`${add.map((x) => bubble(id, c.with, x))}`); log.lastElementChild.scrollIntoView({ block: 'nearest' });
  });
  return chatting;
}
async function reloadComments() {
  const id = page?.comments, list = await api('GET', `/posts/${id}/comments`, undefined, { quiet: true }).catch(() => null);
  if (list && page?.comments === id && $('#comments')) $('#comments').innerHTML = html`${commentList(list)}`;
  if (id === '0') await reTotal();
}
async function reTotal() {
  const s = await socialNow(); if (!s) return; S.config.social = s.total;
  for (const k of ['likes', 'comments', 'shares']) { const el = $('#t-' + k); if (el) el.textContent = num(s.total[k]); }
  const b = $('#app-like'); if (b) { b.setAttribute('aria-pressed', String(s.liked)); b.classList.toggle('on', s.liked); b.querySelector('.i').classList.toggle('fill', s.liked); }
}
/** ສຽງແຈ້ງເຕືອນ: ໄຟລ໌ຂອງຜູ້ດູແລ ຫຼື ສຽງລະຄັງ 2 ໂນດໃນຕົວ */
function chime() {
  if (!chimeReady) return;
  const url = S.config.settings.NotificationSoundURL;
  if (url) { new Audio(url).play().catch(() => {}); return; }
  [[880, 0], [1174.7, 0.18]].forEach(([f, t]) => {
    const o = chimeReady.createOscillator(), g = chimeReady.createGain(), at = chimeReady.currentTime + t;
    o.frequency.value = f; g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(0.25, at + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, at + 0.9);
    o.connect(g).connect(chimeReady.destination); o.start(at); o.stop(at + 1);
  });
}
addEventListener('pointerdown', () => { try { chimeReady ||= new AudioContext(); } catch { /* ບໍ່ຮອງຮັບ */ } }, { once: true });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && S.me) { chimeReady?.resume(); refreshSoon(); reloadChat(); } });
setInterval(() => { if (S.me && document.visibilityState === 'visible') refreshSoon(); }, 4 * 60000);

// ---------- ການກະທຳ ----------
const post = (id) => page?.data?.posts?.find((p) => String(p.id) === String(id));
const repaint = (p) => { const el = document.getElementById('like-' + p.id)?.closest('.bar'); if (!el) return; const f = document.activeElement?.id; el.outerHTML = html`${postBar(p)}`; if (f) document.getElementById(f)?.focus(); };
const actions = {
  retry: () => render(),
  wide: async () => { S.wide = !S.wide; await render({ refresh: true }); $('#wide')?.focus(); },
  print: () => window.print(),
  'cert-ask': async (b) => { if (await ask({ title: 'ຂໍໃບຢັ້ງຢືນບໍ?', text: `ຊື່ໃນໃບຢັ້ງຢືນຈະເປັນ “${S.me.fullName}”. ຖ້າຊື່ບໍ່ຖືກ ໃຫ້ແກ້ໃນໂປຣໄຟລ໌ກ່ອນ. ໃຜທີ່ມີລິ້ງໃບຢັ້ງຢືນຈະເຫັນຊື່ ແລະ ຊົ່ວໂມງຂອງທ່ານ.`, yes: 'ຂໍໃບຢັ້ງຢືນ' })) await busy(b, async () => { await api('POST', '/me/certificates'); toast('ສົ່ງຄຳຂໍແລ້ວ ຜູ້ດູແລຈະກວດໃຫ້'); await render(); }); },
  'cert-share': async (b) => {
    const { link, name } = b.dataset, t = `ໃບຢັ້ງຢືນອາສາສະໝັກ ${name}`;
    try { if (isNative()) window.HouseAsaNative.shareText(t, t + '\n' + link); else if (navigator.share) await navigator.share({ title: t, url: link }); else { await navigator.clipboard.writeText(link); toast('ຄັດລອກລິ້ງແລ້ວ'); } } catch (e) { if (e.name !== 'AbortError') toast('ແຊບໍ່ສຳເລັດ', { kind: 'error' }); }
  },
  rec: (b) => toggleRecord(b, requestNeeds),
  'rec-drop': () => dropTake(requestNeeds),
  play: (b) => play(b, api),
  topic: (b) => { $('#f-topic').value = b.textContent; $('#f-details').focus(); },
  locate: (b) => busy(b, async () => {
    if (!navigator.geolocation) throw new Error('ອຸປະກອນນີ້ບໍ່ຮອງຮັບການບອກຕຳແໜ່ງ');
    const pos = await new Promise((ok, no) => navigator.geolocation.getCurrentPosition(ok, () => no(new Error('ຫາຕຳແໜ່ງບໍ່ໄດ້ ກະລຸນາເປີດ GPS ແລະ ອະນຸຍາດໃຫ້ແອັບໃຊ້ຕຳແໜ່ງ')), { enableHighAccuracy: true, timeout: 20000 }));
    document.getElementById(b.dataset.for).value = `https://www.google.com/maps?q=${pos.coords.latitude.toFixed(6)},${pos.coords.longitude.toFixed(6)}`;
    toast('ໃສ່ຕຳແໜ່ງປັດຈຸບັນແລ້ວ');
  }),
  accept: async (b) => {
    if (!await ask({ title: 'ຮັບຊ່ວຍເຫຼືອຄຳຂໍນີ້ບໍ?', text: 'ຜູ້ຂໍຈະໄດ້ຮັບແຈ້ງເຕືອນວ່າທ່ານຈະຊ່ວຍ. ກະລຸນາຕິດຕໍ່ຫາເພື່ອນັດໝາຍ.', yes: 'ຮັບຊ່ວຍເຫຼືອ' })) return;
    await busy(b, async () => { await api('POST', `/requests/${b.dataset.id}/accept`); toast('ຮັບຊ່ວຍເຫຼືອແລ້ວ ກະລຸນາຕິດຕໍ່ຜູ້ຂໍ'); }); await render();
  },
  complete: async (b) => {
    const sure = ask({ title: 'ວຽກນີ້ສຳເລັດແລ້ວບໍ?', body: hoursField(1, 'ໃຊ້ນັບຊົ່ວໂມງອາສາ. ຜູ້ຂໍຈະຢືນຢັນຕອນໃຫ້ຄະແນນ.'), yes: 'ສຳເລັດແລ້ວ' }), pick = $('dialog #f-hours');
    if (!await sure) return;
    await busy(b, async () => { await api('POST', `/requests/${b.dataset.id}/complete`, { hours: Number(pick.value) }); toast('ສຳເລັດແລ້ວ ຂອບໃຈທີ່ຊ່ວຍເຫຼືອ'); go('#/rate/' + b.dataset.id); });
  },
  release: async (b) => {
    if (!await ask({ title: 'ຄືນຄຳຂໍນີ້ບໍ?', text: 'ຄຳຂໍຈະກັບໄປລໍຖ້າ ໃຫ້ອາສາສະໝັກຄົນອື່ນຮັບແທນ.', yes: 'ຄືນຄຳຂໍ' })) return;
    await busy(b, async () => { await api('POST', `/requests/${b.dataset.id}/release`); toast('ຄືນຄຳຂໍແລ້ວ'); go('#/requests/active'); });
  },
  cancel: async (b) => {
    if (!await ask({ title: 'ຍົກເລີກຄຳຂໍນີ້ບໍ?', text: 'ຍົກເລີກແລ້ວກູ້ຄືນບໍ່ໄດ້. ຖ້າມີອາສາສະໝັກຮັບແລ້ວ ລາວຈະໄດ້ຮັບແຈ້ງ.', yes: 'ຍົກເລີກຄຳຂໍ', danger: true })) return;
    await busy(b, async () => { await api('POST', `/requests/${b.dataset.id}/cancel`); toast('ຍົກເລີກຄຳຂໍແລ້ວ'); go('#/requests'); });
  },
  nettest: (b) => busy(b, async () => {
    const out = $('#net'); out.innerHTML = html`<p>ກຳລັງກວດ. ລໍຖ້າບໍ່ເກີນ 15 ວິນາທີ…</p>`;
    const r = await testNetwork(), ok = Object.values(r).filter(Boolean).length;
    const sent = await api('POST', '/nettest', { r, app: isNative() }, { quiet: true }).then(() => true, () => false);
    out.innerHTML = html`<h2>ຜົນ: ເປີດໄດ້ ${ok} ໃນ ${Object.keys(r).length}</h2><p>${sent ? 'ສົ່ງຜົນໃຫ້ທີມງານແລ້ວ. ປ່ຽນຊິມ ຫຼື Wi-Fi ແລ້ວກົດ ເລີ່ມກວດ ອີກ.' : 'ສົ່ງຜົນບໍ່ໄດ້. ກະລຸນາຖ່າຍຮູບໜ້ານີ້ສົ່ງໃຫ້ທີມງານ.'}</p><ul class="menu">${Object.entries(r).map(([k, ms]) => html`<li><div class="menu-row"><span>${HOSTS[k][0]}<span class="soft">${HOSTS[k][1]}</span></span><strong>${ms ? 'ໄດ້' : 'ບໍ່ໄດ້'}</strong></div></li>`)}</ul>`;
  }),
  'app-like': async (b) => {
    if (b.dataset.busy) return; b.dataset.busy = '1'; const liked = b.getAttribute('aria-pressed') !== 'true';
    try { await api('PUT', '/posts/0/like', { liked }); await reTotal(); toast(liked ? 'ຂອບໃຈທີ່ໄລແອັບ ເຮົາອາສາ' : 'ຖອນໄລແລ້ວ'); } catch (e) { fail(e); } delete b.dataset.busy;
  },
  'app-share': async () => {
    const t = 'ເຮົາອາສາ House Asa', url = SITE + '/', text = 'ແອັບເຊື່ອມຕໍ່ຜູ້ຕ້ອງການຄວາມຊ່ວຍເຫຼືອກັບອາສາສະໝັກໃນລາວ';
    try {
      if (isNative() && window.HouseAsaNative.shareText) window.HouseAsaNative.shareText(t, t + ': ' + text + '\n' + url);
      else if (navigator.share) await navigator.share({ title: t, text, url });
      else { await navigator.clipboard.writeText(t + ': ' + text + '\n' + url); toast('ຄັດລອກລິ້ງແລ້ວ ນຳໄປວາງເພື່ອແຊໄດ້'); }
    } catch (e) { if (e.name !== 'AbortError') toast('ແຊບໍ່ສຳເລັດ', { kind: 'error' }); return; }
    try { await api('POST', '/posts/0/share'); await reTotal(); } catch (e) { fail(e); }
  },
  like: async (b) => {
    const p = post(b.dataset.id); if (!p || p.busy) return; p.busy = true;
    const old = { liked: p.liked, likes: p.likes }; p.liked = !p.liked; p.likes += p.liked ? 1 : -1; repaint(p);
    try { Object.assign(p, await api('PUT', `/posts/${p.id}/like`, { liked: p.liked })); } catch (e) { Object.assign(p, old); fail(e); } p.busy = false; repaint(p);
  },
  share: async (b) => {
    const p = post(b.dataset.id); if (!p) return;
    const url = SITE + '/', short = p.content.replace(/\s+/g, ' ').slice(0, 140), text = p.title + (short ? '\n\n' + short : '') + '\n\n' + url;
    try {
      if (isNative() && window.HouseAsaNative.shareText) window.HouseAsaNative.shareText(p.title, text);
      else if (navigator.share) await navigator.share({ title: p.title, text });
      else { await navigator.clipboard.writeText(text); toast('ຄັດລອກຂໍ້ຄວາມແລ້ວ ນຳໄປວາງເພື່ອແຊໄດ້'); }
    } catch (e) { if (e.name !== 'AbortError') toast('ແຊບໍ່ສຳເລັດ', { kind: 'error' }); return; }
    try { Object.assign(p, await api('POST', `/posts/${p.id}/share`)); repaint(p); } catch (e) { fail(e); }
  },
  'del-comment': async (b) => { if (await ask({ title: 'ລຶບຄຳຄິດເຫັນນີ້ບໍ?', yes: 'ລຶບ', danger: true })) await busy(b, async () => { await api('DELETE', '/comments/' + b.dataset.id); await reloadComments(); toast('ລຶບຄຳຄິດເຫັນແລ້ວ'); }); },
  'push-on': (b) => busy(b, async () => { await enablePush(api, S.config.vapidKey, true); if (await pushState() === 'on') toast('ເປີດແຈ້ງເຕືອນແລ້ວ'); await render({ refresh: true }); }),
  'push-off': (b) => busy(b, async () => { await disablePush(api); toast('ປິດແຈ້ງເຕືອນແລ້ວ'); await render({ refresh: true }); }),
  'push-settings': () => window.HouseAsaNative.openNotificationSettings(),
  install: async () => { const p = S.installer; S.installer = null; await p.prompt(); render({ refresh: true }); },
  'no-photo': (b) => { S.photo = ''; $('#pic').innerHTML = html`${avatar('', 'xl')}`; b.remove(); },
  logout: async () => {
    if (!await ask({ title: 'ອອກຈາກລະບົບບໍ?', yes: 'ອອກຈາກລະບົບ' })) return;
    await Promise.race([disablePush(api, { unsubscribe: false }).catch(() => {}), new Promise((r) => setTimeout(r, 3000))]); signOut();
  }
};
document.addEventListener('click', (e) => { const b = e.target.closest('[data-do]'); if (b && actions[b.dataset.do]) actions[b.dataset.do](b); });
$('#skip').addEventListener('click', (e) => { e.preventDefault(); const h = $('#main h1') || $('#main'); h.tabIndex = -1; h.focus(); });

Object.assign(actions, N.actions(() => page));
const modesIn = (f) => { const l = new FormData(f).getAll('helpModes'); if (!l.length) { f.elements.helpModes[0].focus(); throw new Error('ກະລຸນາເລືອກຮູບແບບການຊ່ວຍເຫຼືອຢ່າງໜ້ອຍ 1 ຢ່າງ'); } return l; };
const pick = (f, name, max) => { const x = f.elements[name].files[0]; return x ? shrinkImage(x, max) : null; };
const forms = {
  login: async (d) => signIn(await api('POST', '/auth/login', d)),
  register: async (d, f) => {
    const cso = d.accountType === 'CSO', helpModes = cso ? [] : modesIn(f), photo = await pick(f, cso ? 'logo' : 'photo', 900); delete d.logo; const doc = await docShots(f); for (let i = 0; i < MAX_SHOTS; i++) delete d['shot' + i]; delete d.idKind; delete d.documentType;
    const r = await api('POST', '/auth/register', { ...d, ...doc, helpModes, photo: photo && await toBase64(photo), acceptPolicy: !!d.acceptPolicy }); toast('ສະໝັກສະມາຊິກສຳເລັດ'); await signIn(r); },
  message: async (d, f) => {
    const v = voiceTake(); if (!v && !d.text.trim()) { $('#f-text').focus(); throw new Error('ກະລຸນາຂຽນຂໍ້ຄວາມ ຫຼື ອັດສຽງ'); }
    if (d.text.trim()) await api('POST', `/requests/${f.dataset.id}/messages`, { text: d.text });
    $('#f-text').value = '';
    if (v) { await api('POST', `/requests/${f.dataset.id}/messages`, { voice: await toBase64(v) }); resetVoice(); $('#rec-take').innerHTML = ''; $('#rec-say').textContent = ''; $('#rec span').textContent = 'ອັດສຽງ'; }
    await reloadChat(); $('#f-text').focus();
  },
  request: async (d) => { if (voiceTake()) d.voice = await toBase64(voiceTake()); if (d.mode === 'Online') for (const k of ['originName', 'originUrl', 'destName', 'destUrl']) d[k] = ''; const r = await api('POST', '/requests', d); toast('ສົ່ງຄຳຂໍແລ້ວ ກຳລັງແຈ້ງອາສາສະໝັກ'); go('#/request/' + r.id); },
  report: async (d, f) => { await api('POST', `/requests/${f.dataset.id}/report`, d); toast('ສົ່ງລາຍງານແລ້ວ ຜູ້ດູແລຈະກວດເບິ່ງ'); go('#/request/' + f.dataset.id); },
  rate: async (d, f) => { await api('POST', `/requests/${f.dataset.id}/rating`, { stars: Number(d.stars), comment: d.comment, hours: d.hours && Number(d.hours) }); toast('ສົ່ງຄະແນນແລ້ວ ຂອບໃຈ'); go('#/requests/history'); },
  comment: async (d, f) => { await api('POST', `/posts/${f.dataset.id}/comments`, d); f.reset(); await reloadComments(); toast('ສົ່ງຄຳຄິດເຫັນແລ້ວ'); },
  document: async (d, f) => { S.me = await api('POST', '/me/documents', await docShots(f)); toast('ສົ່ງເອກະສານແລ້ວ ຜູ້ດູແລຈະກວດໃຫ້'); go('#/me'); },
  edit: async (d, f) => { const old = S.me.documentStatus; if (!org()) { d.helpModes = modesIn(f); d.hidePhone = !!d.hidePhone; } if (S.photo instanceof Blob) d.photoUrl = (await api('POST', '/me/uploads', S.photo)).url; else if (S.photo === '') d.photoUrl = ''; S.me = await api('PATCH', '/me', d); toast(old && !S.me.documentStatus ? 'ບັນທຶກແລ້ວ. ກະລຸນາສົ່ງເອກະສານຄືນ' : 'ບັນທຶກແລ້ວ'); go(old && !S.me.documentStatus ? '#/document' : '#/me'); },
  password: async (d) => {
    stream?.abort();                                               // ເຊີບເວີຈະຕັດການເຊື່ອມຕໍ່ທີ່ໃຊ້ token ເກົ່າ
    try { const r = await api('POST', '/me/password', d); S.token = r.token; store.set('houseasa_token', r.token); } finally { connect(); }
    toast('ປ່ຽນລະຫັດຜ່ານແລ້ວ'); go('#/me'); },
  delete: async (d) => { await api('POST', '/me/delete', d); signOut(); toast('ລຶບບັນຊີແລ້ວ'); }
};
Object.assign(forms, N.forms);
document.addEventListener('submit', (e) => { const f = e.target.closest('[data-form]'); if (!f) return; e.preventDefault(); submit(f, (d) => forms[f.dataset.form](d, f)); });
document.addEventListener('change', async (e) => {
  if (['kindFilter', 'areaFilter'].includes(e.target.id)) { N.onFilter(e, page); return; }
  if (e.target.name === 'accountType') { accountNeeds(); return; }
  if (e.target.name === 'mode') { requestNeeds(); return; }
  if (['documentType', 'idKind'].includes(e.target.name)) { docNeeds(); return; }
  if (/^f-(photo|logo|shot\d)$/.test(e.target.id)) {
    e.target.parentElement.querySelector('.preview')?.remove(); const x = e.target.files[0]; if (!x) return;
    const im = new Image(); im.className = 'preview'; im.alt = 'ເລືອກແລ້ວ: ' + (e.target.labels[0]?.firstChild.textContent.trim() || 'ຮູບ'); im.src = URL.createObjectURL(x); e.target.after(im); return;
  }
  if (e.target.id !== 'photo' || !e.target.files[0]) return;
  try { S.photo = await shrinkImage(e.target.files[0], 640); $('#pic').innerHTML = html`${avatar(URL.createObjectURL(S.photo), 'xl')}`; toast('ເລືອກຮູບແລ້ວ ກົດບັນທຶກເພື່ອໃຊ້ຮູບນີ້'); } catch (x) { fail(x); }
});
addEventListener('hashchange', () => { S.photo = undefined; });
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); S.installer = e; });

// ---------- ເລີ່ມຕົ້ນ ----------
/** ລອງໃໝ່ເອງຢູ່ເບື້ອງຫຼັງ ຈົນກວ່າຈະຕໍ່ໄດ້ */
let retrying = 0;
function retry() {
  const n = ++retrying, on = () => { if (n === retrying && $('#again')) api('GET', '/config', undefined, { quiet: true }).then(() => { if (n === retrying && $('#again')) boot(); }, () => {}); };
  addEventListener('online', on, { once: true });
  const t = setInterval(() => { if (n !== retrying || !$('#again')) clearInterval(t); else if (!document.hidden) on(); }, 10000);
}
const start = () => { if (S.me) { connect(); enablePush(api, S.config.vapidKey, false).catch(() => {}); } render(); };
/** ການຕັ້ງຄ່າທີ່ເກັບໄວ້ກັບໜ້າເວັບ: ສະແດງໜ້າເຂົ້າລະບົບໄດ້ ລະຫວ່າງເຊີບເວີຕື່ນ */
const snapshot = async () => { const r = await fetch(SITE + '/config.json', { cache: 'no-cache', signal: AbortSignal.timeout(8000) }), c = JSON.parse(inbound(await r.text())); if (!r.ok || !c.settings) throw new Error('snapshot'); return c; };
/** ເປີດຈາກຂໍ້ມູນເກົ່າແລ້ວ: ເອົາການຕັ້ງຄ່າ ແລະ ໂປຣໄຟລ໌ຫຼ້າສຸດມາແທນ */
function latest(config = api('GET', '/config', undefined, { quiet: true, fresh: true })) {
  config.then((c) => {
    const same = JSON.stringify(c.settings) === JSON.stringify(S.config.settings); S.config = c;
    if (!same && ['login', 'about'].includes(page?.name) && !$('[data-show]:checked')) { render({ refresh: true }); return; }      // ຜູ້ດູແລຫາກໍ່ປ່ຽນຂໍ້ມູນຕິດຕໍ່ ຫຼື ຂໍ້ຄວາມ
    if (c.social) for (const k of ['likes', 'comments', 'shares']) { const el = $('#t-' + k); if (el) el.textContent = num(c.social[k]); }
  }, () => {});
  const t = S.token; if (!t || !S.me) return;
  api('GET', '/me', undefined, { quiet: true, fresh: true }).then((m) => { if (S.token !== t) return; const same = JSON.stringify(m) === JSON.stringify(S.me); S.me = m; if (!same && page?.name === 'home') refreshSoon(); }, () => {});
}
async function boot() {
  const old = glance('/config'), me = S.token && glance('/me');
  if (old && (me || !S.token)) { S.config = old; S.me = me || null; start(); latest(); return; }
  try {
    const real = api('GET', '/config'); let live = false; real.then(() => { live = true; }, () => {});
    if (!S.token) { S.config = await Promise.any([real, snapshot()]).catch(() => real); if (!live) latest(real); }
    else [S.config, S.me] = await Promise.all([real, api('GET', '/me').catch((e) => { if (e.status === 401) return null; throw e; })]);
  } catch (e) { root.innerHTML = html`<main class="boot">${empty('info', e.message, '', html`<button type="button" class="btn" id="again">ລອງໃໝ່</button>`)}</main>`; $('#again').onclick = boot; retry(); return; }
  start();
}
if ('serviceWorker' in navigator && !isNative()) {
  // ໜ້າຈໍລຸ້ນໃໝ່ມາຮອດແລ້ວ: ໂຫຼດຄືນຕອນຜູ້ໃຊ້ກັບເຂົ້າມາ ບໍ່ແມ່ນລະຫວ່າງກຳລັງອ່ານ ຫຼື ພິມ
  let newer = false, checked = Date.now(); const had = !!navigator.serviceWorker.controller, reg = navigator.serviceWorker.register('/sw.js').catch(() => null);
  navigator.serviceWorker.addEventListener('controllerchange', () => { newer = had; });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) return;
    if (newer && QUICK.has(page?.name) && !$('dialog[open]')) location.reload();
    else if (Date.now() - checked > 3600000) { checked = Date.now(); reg.then((r) => r?.update()).catch(() => {}); }
  });
  navigator.serviceWorker.addEventListener('message', (e) => { if (typeof e.data?.go === 'string' && e.data.go.startsWith('#/')) go(e.data.go); });
}
boot();
