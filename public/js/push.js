// ແຈ້ງເຕືອນໃນເຄື່ອງນີ້: ແອັບ Android ໃຊ້ FCM, browser ໃຊ້ Web Push
const native = () => { try { return window.HouseAsaNative?.isApp?.() ? window.HouseAsaNative : null; } catch { return null; } };
export const isNative = () => !!native();
const bytes = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const supported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
let current = null;
/** iPhone/iPad ທີ່ເປີດໃນ browser: ຕ້ອງເພີ່ມໄປໜ້າຈໍຫຼັກກ່ອນ ຈຶ່ງຮັບແຈ້ງເຕືອນໄດ້ */
export const iosBrowser = () => (/iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) && !(navigator.standalone || matchMedia('(display-mode: standalone)').matches);

/** on | off | denied | unsupported */
export async function pushState() {
  const n = native();
  if (n) return n.notificationsAllowed() ? 'on' : 'off';
  if (!supported()) return 'unsupported';
  if (Notification.permission === 'denied') return 'denied';
  const reg = await navigator.serviceWorker.getRegistration();
  return Notification.permission === 'granted' && reg && await reg.pushManager.getSubscription() ? 'on' : 'off';
}
/** ask = true ເມື່ອຜູ້ໃຊ້ກົດເປີດເອງ; false = ລົງທະບຽນຄືນງຽບໆຫຼັງເຂົ້າລະບົບ */
export async function enablePush(api, vapidKey, ask) {
  const n = native();
  if (n) {
    if (!n.notificationsAllowed()) { if (!ask) return; n.requestNotificationPermission(); }
    for (let i = 0; i < 40; i++) {
      const token = n.getToken();
      if (token) { current = { type: 'fcm', token }; await api('POST', '/push', current, { quiet: true }); return; }
      await new Promise((r) => setTimeout(r, 1500));
    }
    return;
  }
  if (!supported()) { if (ask) throw new Error('browser ນີ້ບໍ່ຮອງຮັບການແຈ້ງເຕືອນ. ໃນ iPhone ໃຫ້ເພີ່ມແອັບໄປໜ້າຈໍຫຼັກກ່ອນ'); return; }
  if (Notification.permission !== 'granted') {
    if (!ask) return;
    if (await Notification.requestPermission() !== 'granted') throw new Error('ຍັງບໍ່ໄດ້ອະນຸຍາດການແຈ້ງເຕືອນ. ເປີດໄດ້ໃນການຕັ້ງຄ່າຂອງ browser');
  }
  const reg = await navigator.serviceWorker.ready, key = bytes(vapidKey);
  let sub = await reg.pushManager.getSubscription();
  if (!sub && !ask) return;                                      // ຜູ້ໃຊ້ປິດໄວ້
  const old = sub?.options?.applicationServerKey && new Uint8Array(sub.options.applicationServerKey);
  if (old && (old.length !== key.length || old.some((x, i) => x !== key[i]))) { await sub.unsubscribe(); sub = null; }
  sub ||= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  current = { type: 'web', subscription: sub.toJSON() };
  await api('POST', '/push', current, { quiet: true });
}
export async function disablePush(api, { unsubscribe = true } = {}) {
  const n = native();
  if (n) { const token = current?.token || n.getToken(); if (token) await api('POST', '/push/remove', { type: 'fcm', token }, { quiet: true }); return; }
  if (!supported()) return;
  const sub = await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription();
  if (!sub) return;
  await api('POST', '/push/remove', { type: 'web', endpoint: sub.endpoint }, { quiet: true });
  if (unsubscribe) await sub.unsubscribe();
}
/** ອຸປະກອນນີ້ (ໃຊ້ຖາມເຊີບເວີວ່າລົງທະບຽນແລ້ວບໍ່) */
export async function thisDevice() {
  const n = native();
  if (n) { const token = n.getToken(); return token ? { type: 'fcm', token } : null; }
  if (!supported() || Notification.permission !== 'granted') return null;
  const sub = await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription();
  return sub ? { type: 'web', endpoint: sub.endpoint } : null;
}
