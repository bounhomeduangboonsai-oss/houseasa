// ປະກາດຂອງອົງກອນ: ລາຍການ, ລາຍລະອຽດ, ສ້າງ/ແກ້ໄຂ, ສະໝັກເຂົ້າຮ່ວມ
import { html, icon, $, linkify, ago, dayText, laoToday, toast, ask, busy, avatar, field, choice, empty, shrinkImage, select } from './lib.js';
import { PROVINCES, provinceName } from './regions.js';
import { isNative } from './push.js';
import { SITE } from './route.js';

export const KINDS = [['Volunteer', 'ຮັບສະໝັກອາສາສະໝັກ'], ['Activity', 'ກິດຈະກຳ'], ['Meeting', 'ກອງປະຊຸມ'], ['Training', 'ຝຶກອົບຮົມ'], ['Support', 'ຊ່ວຍເຫຼືອງົບປະມານ ຫຼື ອຸປະກອນ'], ['Other', 'ອື່ນໆ']];
export const kindName = (k) => (KINDS.find(([v]) => v === k) || KINDS[5])[1];
const JOIN = { Volunteer: 'ສະໝັກເປັນອາສາສະໝັກ', Support: 'ແຈ້ງຄວາມສົນໃຈ' }, joinText = (n) => JOIN[n.kind] || 'ສະໝັກເຂົ້າຮ່ວມ';
const dates = (n) => n.startDate && `${dayText(n.startDate)}${n.startTime && ' ' + n.startTime}${n.endDate && n.endDate !== n.startDate ? ' ຫາ ' + dayText(n.endDate) : ''}`;
const state = (n) => (n.status === 'Hidden' ? 'ຖືກຜູ້ດູແລເຊື່ອງ' : n.status === 'Closed' ? 'ປິດແລ້ວ' : n.past ? 'ຜ່ານໄປແລ້ວ' : n.late ? 'ປິດຮັບສະໝັກແລ້ວ' : n.full ? 'ຄົນເຕັມແລ້ວ' : '');
const people = (n) => n.joinable && (n.seats ? `ສະໝັກແລ້ວ ${n.count} ຈາກ ${n.seats} ຄົນ` : `ສະໝັກແລ້ວ ${n.count} ຄົນ`);
export const noticeCard = (n) => html`<li><a class="card notice" id="n-${n.id}" href="#/notice/${n.id}">${n.images[0] && html`<img class="cover" src="${n.images[0]}" alt="" loading="lazy">`}
  <span class="kind">${kindName(n.kind)}</span><strong>${n.title}</strong><span class="soft">${n.org.name}, ${n.province ? provinceName(n.province) : 'ທົ່ວປະເທດ'}</span>
  ${dates(n) && html`<span>${icon('clock')}${dates(n)}</span>`}${n.place && html`<span>${icon('map')}${n.place}</span>`}
  <span class="soft">${[n.joined && 'ທ່ານສະໝັກແລ້ວ', state(n), n.mine && people(n)].filter(Boolean).join('. ') || ago(n.createdAt)}</span></a></li>`;

export function createNoticeViews({ S, api, go, back, render, REASONS }) {
  const org = () => S.me?.accountType === 'CSO';
  let filter = '', area = '';
  const listHtml = (all) => { const l = all.filter((n) => (!filter || n.kind === filter) && (!area || !n.province || n.province === area)); return l.length ? html`<p class="soft" role="status">${l.length} ປະກາດ</p><ul class="list">${l.map(noticeCard)}</ul>` : empty('news', 'ຍັງບໍ່ມີປະກາດ', filter ? 'ລອງເລືອກປະເພດອື່ນ.' : 'ເມື່ອອົງກອນລົງປະກາດ ມັນຈະຂຶ້ນຢູ່ນີ້.'); };
  const form = (n = {}) => {
    const v = (k) => n[k] ?? '', file = (f, i) => html`<label class="tick"><input type="checkbox" name="keepFile" value="${i}" checked><span>ເກັບ ${f.name}</span></label>`;
    return html`<form class="stack" data-form="notice" data-id="${n.id || ''}">
      ${choice('kind', 'ປະເພດປະກາດ', KINDS, n.kind)}${field('title', 'ຫົວຂໍ້', { value: v('title'), maxlength: 150 })}
      ${field('content', 'ລາຍລະອຽດ', { type: 'textarea', rows: 7, maxlength: 5000, value: v('content'), hint: 'ເຊັ່ນ ຈຸດປະສົງ, ໃຜເຂົ້າຮ່ວມໄດ້, ຕ້ອງກຽມຫຍັງ, ມີຄ່າເດີນທາງບໍ່, ສະຖານທີ່ໃຊ້ລໍ້ເລື່ອນໄດ້ບໍ່' })}
      <fieldset class="place"><legend>ວັນ ແລະ ເວລາ</legend><div class="pair">${field('startDate', 'ວັນທີເລີ່ມ', { type: 'date', value: v('startDate'), required: false })}${field('startTime', 'ເວລາ', { type: 'time', value: v('startTime'), required: false })}</div><div class="pair">${field('endDate', 'ວັນທີສິ້ນສຸດ', { type: 'date', value: v('endDate'), required: false })}${field('deadline', 'ປິດຮັບສະໝັກ', { type: 'date', value: v('deadline'), required: false })}</div></fieldset>
      <fieldset class="place"><legend>ສະຖານທີ່</legend>${select('province', 'ປະກາດນີ້ສຳລັບ', [['', 'ທົ່ວປະເທດ'], ...PROVINCES], n.id ? v('province') : S.me.province, { required: false, hint: 'ແຈ້ງເຕືອນສະເພາະສະມາຊິກໃນແຂວງທີ່ເລືອກ' })}${field('place', 'ຊື່ສະຖານທີ່', { value: v('place'), maxlength: 200, required: false, hint: 'ຖ້າເປັນອອນລາຍ ໃຫ້ຂຽນວ່າ ອອນລາຍ' })}${field('mapUrl', 'ລິ້ງແຜນທີ່', { type: 'url', value: v('mapUrl'), required: false, placeholder: 'https://maps.app.goo.gl/…' })}<button type="button" class="btn small" data-do="locate" data-for="f-mapUrl">${icon('locate')}ໃຊ້ຕຳແໜ່ງປັດຈຸບັນ</button></fieldset>
      <fieldset class="place"><legend>ຮູບພາບ ແລະ ເອກະສານ</legend>
        ${n.images?.length > 0 && html`<div class="keep">${n.images.map((u, i) => html`<label class="tick"><input type="checkbox" name="keepImage" value="${i}" checked><span>ເກັບຮູບທີ ${i + 1}</span><img class="thumb" src="${u}" alt=""></label>`)}</div>`}
        ${field('images', n.images?.length ? 'ເພີ່ມຮູບ' : 'ຮູບພາບ', { type: 'file', accept: 'image/*', multiple: true, required: false, hint: 'ສູງສຸດ 4 ຮູບ' })}${field('imageAlt', 'ບັນຍາຍຮູບ ສຳລັບຄົນຕາບອດ', { value: v('imageAlt'), maxlength: 500, required: false, hint: 'ບອກວ່າໃນຮູບມີຫຍັງ ແລະ ມີຂໍ້ຄວາມຫຍັງ' })}
        ${n.files?.length > 0 && n.files.map(file)}${field('files', n.files?.length ? 'ເພີ່ມເອກະສານ' : 'ເອກະສານ', { type: 'file', accept: '.pdf,.docx,.xlsx,.pptx', multiple: true, required: false, hint: 'PDF, Word, Excel ຫຼື PowerPoint. ສູງສຸດ 3 ໄຟລ໌, ໄຟລ໌ລະ 5 MB. ທຸກຄົນດາວໂຫຼດໄດ້ ຈຶ່ງບໍ່ຄວນມີຂໍ້ມູນສ່ວນຕົວ.' })}</fieldset>
      <fieldset class="place"><legend>ຊ່ອງທາງການຕິດຕໍ່</legend><p class="hint">ໃສ່ຢ່າງໜ້ອຍ 1 ຢ່າງ. ທຸກຄົນເຫັນໄດ້.</p>${field('phone', 'ເບີໂທ', { type: 'tel', value: n.id ? v('phone') : S.me.phone, required: false })}${field('whatsapp', 'ເບີ WhatsApp', { type: 'tel', value: n.id ? (n.whatsapp && '+' + n.whatsapp) : S.me.whatsapp, required: false })}${field('email', 'ອີເມວ', { type: 'email', value: v('email'), required: false })}${field('link', 'ລິ້ງ Facebook, ເວັບໄຊ ຫຼື ແບບຟອມ', { type: 'url', value: v('link'), required: false, placeholder: 'https://' })}</fieldset>
      <label class="tick"><input type="checkbox" name="joinable"${(n.joinable ?? true) && html` checked`}><span>ໃຫ້ຄົນສະໝັກຜ່ານແອັບ</span></label>${field('seats', 'ຮັບຈັກຄົນ', { type: 'number', min: 1, max: 10000, value: n.seats || '', required: false, hint: 'ບໍ່ໃສ່ = ບໍ່ຈຳກັດຈຳນວນ' })}
      <p class="form-error" role="alert"></p><button class="btn primary big">${n.id ? 'ບັນທຶກ' : 'ລົງປະກາດ'}</button></form>`;
  };
  const views = {
    async notices(tab) {
      const mine = tab === 'mine' && S.me, all = await api('GET', mine ? '/me/notices' : '/notices');
      const tabs = S.me && [['', 'ທັງໝົດ'], ['mine', org() ? 'ຂອງພວກເຮົາ' : 'ທີ່ຂ້ອຍສະໝັກ']];
      return { title: 'ປະກາດ', live: ['notices'], notices: all, body: html`${!S.me && back('#/login', 'ເຂົ້າສູ່ລະບົບ')}<div class="head"><h1 tabindex="-1">ປະກາດຈາກອົງກອນ</h1>${org() && S.me.documentStatus === 'Verified' && html`<a class="btn primary small" href="#/post-notice">${icon('plus')}ລົງປະກາດ</a>`}</div>
        ${tabs && html`<nav class="tabs" aria-label="ປະເພດລາຍການ">${tabs.map(([t, l]) => html`<a href="#/notices${t && '/' + t}" id="nt-${t || 'all'}"${t === (mine ? 'mine' : '') && html` aria-current="page"`}>${l}</a>`)}</nav>`}
        <div class="field"><label for="kindFilter">ສະແດງ</label><select id="kindFilter"><option value="">ທຸກປະເພດ</option>${KINDS.map(([k, l]) => html`<option value="${k}"${k === filter && html` selected`}>${l}</option>`)}</select></div>${select('areaFilter', 'ແຂວງ', [['', 'ທຸກແຂວງ'], ...PROVINCES], area, { required: false, id: 'areaFilter' })}<div id="noticeList">${listHtml(all)}</div>` };
    },
    async notice(id) {
      const n = await api('GET', '/notices/' + id), st = state(n), link = SITE + '/#/notice/' + n.id;
      const att = n.mine && n.joinable ? await api('GET', `/notices/${id}/attendees`) : [], contact = (ic, l, t, href, act) => html`<li><div class="menu-row"><span>${l}<span class="soft">${t}</span></span><a class="btn small" href="${href}"${/^http/.test(href) && html` target="_blank" rel="noopener noreferrer"`}>${icon(ic)}${act}<span class="sr"> ${l}</span></a></div></li>`;
      return { title: n.title, live: ['notices'], notice: n, attendees: att, body: html`${back('#/notices' + (n.mine ? '/mine' : ''), 'ປະກາດ')}<p class="kind">${kindName(n.kind)}</p><h1 tabindex="-1">${n.title}</h1>
        <div class="person">${avatar(n.org.photoUrl)}<div><strong>${n.org.name}</strong>${n.org.verified && html`<span class="idok">${icon('shield')}ອົງກອນຢືນຢັນແລ້ວ</span>`}<span class="soft">${ago(n.createdAt)}</span></div></div>
        ${st && html`<p class="quietbox"><strong>${st}</strong>${n.note && html`. ເຫດຜົນ: ${n.note}`}</p>`}${n.mine && !n.live && n.status !== 'Hidden' && html`<p class="quietbox">ຄົນອື່ນຍັງບໍ່ເຫັນປະກາດນີ້ ຈົນກວ່າອົງກອນຈະຜ່ານການກວດເອກະສານ.</p>`}
        <dl class="facts">${dates(n) && html`<div><dt>${icon('clock')}ວັນເວລາ</dt><dd>${dates(n)}</dd></div>`}<div><dt>${icon('map')}ພື້ນທີ່</dt><dd>${n.province ? provinceName(n.province) : 'ທົ່ວປະເທດ'}</dd></div>${(n.place || n.mapUrl) && html`<div><dt>${icon('map')}ສະຖານທີ່</dt><dd>${n.place || 'ເບິ່ງໃນແຜນທີ່'}${n.mapUrl && html` <a class="map" href="${n.mapUrl}" target="_blank" rel="noopener noreferrer">ເປີດແຜນທີ່</a>`}</dd></div>`}${n.deadline && html`<div><dt>${icon('info')}ປິດຮັບສະໝັກ</dt><dd>${dayText(n.deadline)}</dd></div>`}${people(n) && html`<div><dt>${icon('users')}ຜູ້ສະໝັກ</dt><dd>${people(n)}</dd></div>`}</dl>
        <h2>ລາຍລະອຽດ</h2><p class="pre">${linkify(n.content)}</p>
        ${n.images.length > 0 && html`<div class="shots">${n.images.map((u, i) => html`<img src="${u}" loading="lazy" alt="${i ? `ຮູບທີ ${i + 1} ຂອງ ${n.title}` : n.imageAlt || 'ຮູບປະກອບ ' + n.title}">`)}</div>`}
        ${n.files.length > 0 && html`<h2>ເອກະສານແນບ</h2><ul class="menu">${n.files.map((f) => html`<li>${isNative() ? html`<button type="button" data-do="file" data-url="${f.url}" data-name="${f.name}">${icon('download')}<span>${f.name}</span></button>` : html`<a href="${f.url}" download="${f.name}">${icon('download')}<span>${f.name}</span></a>`}</li>`)}</ul>`}
        <h2>ຊ່ອງທາງການຕິດຕໍ່</h2><ul class="menu">${n.phone && contact('phone', 'ໂທລະສັບ', n.phone, 'tel:' + n.tel, 'ໂທ')}${n.whatsapp && contact('chat', 'WhatsApp', '+' + n.whatsapp, 'https://wa.me/' + n.whatsapp, 'ສົ່ງຂໍ້ຄວາມ')}${n.email && contact('text', 'ອີເມວ', n.email, 'mailto:' + n.email, 'ຂຽນ')}${n.link && contact('link', 'ລິ້ງ', new URL(n.link).hostname, n.link, 'ເປີດ')}</ul>
        ${n.kind === 'Support' && !n.mine && html`<p class="hint">ໂຄງການ ເຮົາອາສາ ບໍ່ໄດ້ຮັບເງິນແທນອົງກອນ. ໂທກວດກັບອົງກອນກ່ອນໂອນເງິນ ຫຼື ໃຫ້ຂໍ້ມູນທະນາຄານທຸກເທື່ອ.</p>`}
        <div class="actions sticky">${!n.mine && !org() && (n.joined ? html`<p class="idok" role="status">${icon('check')}ທ່ານສະໝັກແລ້ວ</p><button type="button" class="btn plain red" data-do="notice-leave" data-id="${n.id}">ຍົກເລີກການສະໝັກ</button>` : n.canJoin && (S.me ? html`<button type="button" class="btn primary big" data-do="notice-join" data-id="${n.id}">${icon('hand')}${joinText(n)}</button>` : html`<a class="btn primary big" href="#/login" data-do="login-join">ເຂົ້າສູ່ລະບົບ ເພື່ອ${joinText(n)}</a>`))}
          ${n.mine && html`<a class="btn primary" href="#/edit-notice/${n.id}">${icon('edit')}ແກ້ໄຂ</a>${n.status !== 'Hidden' && html`<button type="button" class="btn" data-do="notice-open" data-id="${n.id}" data-open="${n.status === 'Open' ? '' : '1'}">${n.status === 'Open' ? 'ປິດປະກາດ' : 'ເປີດຄືນ'}</button>`}<button type="button" class="btn plain red" data-do="notice-del" data-id="${n.id}">${icon('trash')}ລຶບປະກາດ</button>`}
          <button type="button" class="btn plain" data-do="notice-share" data-link="${link}" data-title="${n.title}">${icon('share')}ແຊປະກາດ</button></div>
        ${n.mine && n.joinable && html`<h2>ລາຍຊື່ຜູ້ສະໝັກ ${att.length} ຄົນ</h2>${att.length ? html`<ul class="menu">${att.map((a) => html`<li><div class="menu-row"><span><strong>${a.name}</strong><span class="soft">${a.phone}${a.userType === 'Volunteer' && ', ອາສາສະໝັກ'}${a.verified && ', ຢືນຢັນຕົວຕົນແລ້ວ'}</span>${a.message && html`<span class="pre">${a.message}</span>`}</span><a class="btn small" href="tel:${a.phone.replace(/[^\d+]/g, '')}">${icon('phone')}ໂທ<span class="sr"> ${a.name}</span></a></div></li>`)}</ul>${!isNative() && html`<button type="button" class="btn small" data-do="notice-csv">${icon('download')}ດາວໂຫຼດລາຍຊື່ CSV</button>`}<p class="hint">ໃຊ້ຊື່ ແລະ ເບີໂທສຳລັບປະກາດນີ້ເທົ່ານັ້ນ.</p>` : html`<p class="quietbox">ຍັງບໍ່ມີຄົນສະໝັກ.</p>`}`}
        ${S.me && !n.mine && html`<p><a class="btn small plain" href="#/report-notice/${n.id}">${icon('shield')}ລາຍງານປະກາດນີ້</a></p>`}` };
    },
    async 'post-notice'() {
      if (!org()) { go('#/notices'); return null; }
      return { title: 'ລົງປະກາດ', body: html`${back('#/notices/mine', 'ປະກາດ')}<h1 tabindex="-1">ລົງປະກາດ</h1>${form()}` };
    },
    async 'edit-notice'(id) { const n = await api('GET', '/notices/' + id); if (!n.mine) { go('#/notice/' + id); return null; } return { title: 'ແກ້ໄຂປະກາດ', notice: n, body: html`${back('#/notice/' + id, 'ກັບຄືນ')}<h1 tabindex="-1">ແກ້ໄຂປະກາດ</h1>${form(n)}` }; },
    async 'report-notice'(id) {
      const n = await api('GET', '/notices/' + id);
      return { title: 'ລາຍງານປະກາດ', body: html`${back('#/notice/' + id, 'ກັບຄືນ')}<h1 tabindex="-1">ລາຍງານປະກາດ</h1><p>“${n.title}” ຂອງ ${n.org.name}. ມີແຕ່ຜູ້ດູແລໂຄງການທີ່ເຫັນລາຍງານນີ້.</p><form class="stack" data-form="reportNotice" data-id="${id}">${choice('reason', 'ເກີດຫຍັງຂຶ້ນ', REASONS.map((x) => [x, x]))}${field('detail', 'ລາຍລະອຽດ', { type: 'textarea', rows: 5, maxlength: 1500 })}<p class="form-error" role="alert"></p><button class="btn primary big">ສົ່ງລາຍງານ</button></form>` };
    }
  };
  /** ໜ້າຫຼັກຂອງອົງກອນ */
  async function orgHome() {
    if (S.me.documentStatus !== 'Verified') S.me = await api('GET', '/me');
    const m = S.me, st = m.documentStatus, list = await api('GET', '/me/notices');
    return { title: 'ໜ້າຫຼັກ', live: ['notices'], body: html`<header class="hero"><h1 tabindex="-1">ສະບາຍດີ, ${m.orgName}</h1><p>${S.config.settings.TaglineText}</p></header>
      ${st === 'Verified' ? html`<a class="ask" href="#/post-notice">${icon('plus')}<span><strong>ລົງປະກາດ</strong>ຮັບອາສາສະໝັກ, ກິດຈະກຳ, ກອງປະຊຸມ, ຝຶກອົບຮົມ, ງົບປະມານ ຫຼື ອຸປະກອນ</span>${icon('next')}</a>` : html`<div class="nudge">${icon('shield')}<p><strong>${st === 'Pending' ? 'ຜູ້ດູແລກຳລັງກວດໃບອະນຸຍາດຂອງອົງກອນ' : st === 'Rejected' ? 'ໃບອະນຸຍາດບໍ່ຜ່ານ' : 'ກະລຸນາສົ່ງໃບອະນຸຍາດອົງກອນ'}</strong><br>ທ່ານຈະລົງປະກາດໄດ້ຫຼັງຈາກຜ່ານການກວດ.</p>${st !== 'Pending' && html`<a class="btn small" href="#/document">ສົ່ງໃບອະນຸຍາດ</a>`}</div>`}
      <section aria-labelledby="h-own"><h2 id="h-own">ປະກາດຂອງພວກເຮົາ</h2>${list.length ? html`<ul class="list">${list.slice(0, 10).map(noticeCard)}</ul>` : html`<p class="quietbox">ຍັງບໍ່ມີປະກາດ.</p>`}</section>` };
  }
  const forms = {
    notice: async (d, f) => {
      const old = f.dataset.id ? await api('GET', '/notices/' + f.dataset.id) : { images: [], files: [] }, kept = (name) => new Set([...f.querySelectorAll(`[name=${name}]:checked`)].map((x) => Number(x.value)));
      const ki = kept('keepImage'), kf = kept('keepFile'), images = old.images.filter((_, i) => ki.has(i)), files = old.files.filter((_, i) => kf.has(i)), newI = [...f.elements.images.files], newF = [...f.elements.files.files];
      if (images.length + newI.length > 4) throw new Error('ແນບຮູບໄດ້ສູງສຸດ 4 ຮູບ'); if (files.length + newF.length > 3) throw new Error('ແນບເອກະສານໄດ້ສູງສຸດ 3 ໄຟລ໌');
      for (const x of newF) { if (!/\.(pdf|docx|xlsx|pptx)$/i.test(x.name)) throw new Error(`“${x.name}” ໃຊ້ບໍ່ໄດ້. ໃຊ້ PDF, Word, Excel ຫຼື PowerPoint`); if (x.size > 5 * 1048576) throw new Error(`“${x.name}” ໃຫຍ່ເກີນ 5 MB`); }
      if (newI.length + newF.length) toast('ກຳລັງສົ່ງຮູບ ແລະ ເອກະສານ ກະລຸນາລໍຖ້າ');
      for (const x of newI) images.push((await api('POST', '/me/uploads', await shrinkImage(x, 1600))).url);
      for (const x of newF) files.push(await api('POST', '/me/files?name=' + encodeURIComponent(x.name), x.slice(0, x.size, 'application/octet-stream')));
      const n = await api(f.dataset.id ? 'PUT' : 'POST', '/notices' + (f.dataset.id && '/' + f.dataset.id), { ...d, images, files, joinable: !!d.joinable });
      toast(f.dataset.id ? 'ບັນທຶກແລ້ວ' : 'ລົງປະກາດແລ້ວ'); go('#/notice/' + n.id);
    },
    reportNotice: async (d, f) => { await api('POST', `/notices/${f.dataset.id}/report`, d); toast('ສົ່ງລາຍງານແລ້ວ ຜູ້ດູແລຈະກວດເບິ່ງ'); go('#/notice/' + f.dataset.id); }
  };
  const share = async (title, link) => { try { if (isNative()) window.HouseAsaNative.shareText(title, title + '\n' + link); else if (navigator.share) await navigator.share({ title, url: link }); else { await navigator.clipboard.writeText(link); toast('ຄັດລອກລິ້ງແລ້ວ'); } } catch (e) { if (e.name !== 'AbortError') toast('ແຊບໍ່ສຳເລັດ', { kind: 'error' }); } };
  const actions = (page) => ({
    'login-join': () => { S.next = location.hash; },
    'notice-join': async (b) => {
      const sure = ask({ title: 'ສະໝັກເຂົ້າຮ່ວມບໍ?', text: `ຊື່ ແລະ ເບີໂທຂອງທ່ານ (${S.me.phone}) ຈະສົ່ງໃຫ້ ${page().notice.org.name}.`, body: field('message', 'ຂໍ້ຄວາມເຖິງອົງກອນ', { required: false, maxlength: 300, hint: 'ເຊັ່ນ ໃຊ້ລໍ້ເລື່ອນ, ຕ້ອງການເອກະສານອັກສອນນູນ' }), yes: 'ສະໝັກ' }), msg = $('dialog #f-message');
      if (await sure) { await busy(b, async () => { await api('POST', `/notices/${b.dataset.id}/join`, { message: msg.value }); toast('ສະໝັກແລ້ວ ພວກເຮົາຈະເຕືອນທ່ານ 1 ມື້ກ່ອນ'); }); await render(); }
    },
    'notice-leave': async (b) => { if (await ask({ title: 'ຍົກເລີກການສະໝັກບໍ?', yes: 'ຍົກເລີກການສະໝັກ', danger: true })) { await busy(b, async () => { await api('DELETE', `/notices/${b.dataset.id}/join`); toast('ຍົກເລີກແລ້ວ'); }); await render(); } },
    'notice-open': (b) => busy(b, async () => { await api('POST', `/notices/${b.dataset.id}/open`, { open: !!b.dataset.open }); toast(b.dataset.open ? 'ເປີດປະກາດແລ້ວ' : 'ປິດປະກາດແລ້ວ'); await render(); }),
    'notice-del': async (b) => { if (await ask({ title: 'ລຶບປະກາດນີ້ບໍ?', text: 'ຮູບ, ເອກະສານ ແລະ ລາຍຊື່ຜູ້ສະໝັກຈະຖືກລຶບ. ຜູ້ທີ່ສະໝັກແລ້ວຈະໄດ້ຮັບແຈ້ງວ່າຍົກເລີກ.', yes: 'ລຶບປະກາດ', danger: true })) await busy(b, async () => { await api('DELETE', '/notices/' + b.dataset.id); toast('ລຶບປະກາດແລ້ວ'); go('#/notices/mine'); }); },
    'notice-share': (b) => share(b.dataset.title, b.dataset.link),
    file: (b) => { const u = location.origin + b.dataset.url; if (window.HouseAsaNative.openFile) window.HouseAsaNative.openFile(u); else { toast('ແອັບລຸ້ນນີ້ເປີດໄຟລ໌ບໍ່ໄດ້. ສົ່ງລິ້ງໄປ Chrome ຫຼື WhatsApp ແລ້ວເປີດ'); share(b.dataset.name, u); } },
    'notice-csv': () => {
      const q = (v) => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; }, a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob(['\ufeff' + [['ຊື່', 'ເບີໂທ', 'ຂໍ້ຄວາມ', 'ສະໝັກເມື່ອ'], ...page().attendees.map((x) => [x.name, x.phone, x.message, x.createdAt])].map((r) => r.map(q).join(',')).join('\r\n')], { type: 'text/csv' })); a.download = `houseasa-notice-${page().notice.id}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    }
  });
  const onFilter = (e, page) => { if (e.target.id === 'areaFilter') area = e.target.value; else filter = e.target.value; $('#noticeList').innerHTML = html`${listHtml(page.notices)}`; };
  return { views, forms, actions, orgHome, onFilter };
}
