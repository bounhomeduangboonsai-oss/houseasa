// ອັດ ແລະ ຟັງສຽງ (ຄຳຂໍ ແລະ ຂໍ້ຄວາມ). ມີສຽງບີບບອກຕອນເລີ່ມ ແລະ ຢຸດ ເພື່ອຄົນທີ່ໃຊ້ screen reader
import { html, icon, $, busy, toast } from './lib.js';
import { isNative } from './push.js';

const MAX = 120, TYPES = ['audio/mp4;codecs=mp4a.40.2', 'audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/mp4'];
export const canRecord = () => !!(navigator.mediaDevices?.getUserMedia && window.MediaRecorder && window.isSecureContext) && (!isNative() || !!window.HouseAsaNative.canRecord?.());
let take = null, live = null;
export const voiceTake = () => take;
export function resetVoice() { if (live) { live.cancelled = true; live.stop(); } take = null; }

export const recorder = (hint) => canRecord() && html`<div class="recorder"><button type="button" class="btn" id="rec" data-do="rec">${icon('mic')}<span>ອັດສຽງ</span></button><p class="hint" id="rec-h">${hint}</p><p id="rec-say" role="status"></p><div id="rec-take"></div></div>`;
export const player = (src, label) => html`<div class="voice"><button type="button" class="btn small" data-do="play" data-src="${src}">${icon('sound')}ຟັງສຽງ<span class="sr"> ${label}</span></button></div>`;

function beep(freq) {
  return new Promise((done) => {
    try {
      const c = new AudioContext(), o = c.createOscillator(), g = c.createGain(); o.frequency.value = freq; g.gain.value = 0.15;
      o.connect(g).connect(c.destination); o.start(); o.stop(c.currentTime + 0.15); o.onended = () => { c.close(); done(); }; setTimeout(done, 500);
    } catch { done(); }
  });
}
const paint = (b, on) => { b.innerHTML = html`${icon(on ? 'stop' : 'mic')}<span>${on ? 'ຢຸດອັດ' : take ? 'ອັດໃໝ່' : 'ອັດສຽງ'}</span>`; b.classList.toggle('danger', on); };

export async function toggleRecord(b, changed) {
  if (live) { live.stop(); return; }
  await busy(b, async () => {
    let mic;
    try { mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); }
    catch (e) { throw new Error(e.name === 'NotFoundError' ? 'ບໍ່ພົບໄມໂຄຣໂຟນໃນເຄື່ອງນີ້' : 'ຍັງບໍ່ໄດ້ອະນຸຍາດໃຫ້ໃຊ້ໄມໂຄຣໂຟນ. ເປີດໄດ້ໃນການຕັ້ງຄ່າຂອງ browser ຫຼື ໂທລະສັບ'); }
    if (!b.isConnected) { mic.getTracks().forEach((t) => t.stop()); return; }
    await beep(880);
    const type = TYPES.find((t) => MediaRecorder.isTypeSupported(t)), r = new MediaRecorder(mic, { ...(type && { mimeType: type }), audioBitsPerSecond: 32000 }), parts = [], t0 = Date.now();
    const say = $('#rec-say'), end = setTimeout(() => r.state !== 'inactive' && r.stop(), MAX * 1000);
    r.ondataavailable = (e) => e.data.size && parts.push(e.data);
    r.onstop = async () => {
      clearTimeout(end); mic.getTracks().forEach((t) => t.stop()); const dead = live?.cancelled; live = null; if (dead || !b.isConnected) return;
      const sec = Math.round((Date.now() - t0) / 1000);
      await beep(440);
      if (sec < 1 || !parts.length) { paint(b, false); say.textContent = 'ສຽງສັ້ນເກີນໄປ ກະລຸນາອັດໃໝ່'; return; }
      take = new Blob(parts, { type: r.mimeType }); paint(b, false); say.textContent = `ອັດສຽງແລ້ວ ${sec} ວິນາທີ. ກົດຫຼິ້ນເພື່ອຟັງກ່ອນສົ່ງໄດ້.`;
      $('#rec-take').innerHTML = html`<audio controls src="${URL.createObjectURL(take)}"></audio><button type="button" class="btn small plain red" data-do="rec-drop">ລຶບສຽງນີ້</button>`; changed?.();
    };
    live = { stop: () => { if (r.state !== 'inactive') r.stop(); }, cancelled: false };
    r.start(1000); paint(b, true);
  });
}
export function dropTake(changed) { take = null; $('#rec-take').innerHTML = ''; $('#rec-say').textContent = 'ລຶບສຽງແລ້ວ'; paint($('#rec'), false); $('#rec').focus(); changed?.(); }
export const play = (b, api) => busy(b, async () => {
  const a = document.createElement('audio'); a.controls = true; a.src = URL.createObjectURL(await api('GET', b.dataset.src));
  a.onerror = () => toast('ເຄື່ອງນີ້ຫຼິ້ນສຽງນີ້ບໍ່ໄດ້', { kind: 'error' });
  const box = b.parentElement; b.replaceWith(a); a.focus(); if (box.isConnected) a.play().catch(() => {});
});
