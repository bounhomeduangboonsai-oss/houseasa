// ເສັ້ນທາງໄປຫາເຊີບເວີ. ບາງເຄືອຂ່າຍເປີດ onrender.com ບໍ່ໄດ້ ຈຶ່ງມີທາງສຳຮອງຜ່ານ Supabase (supabase/functions/houseasa)
const HOST = 'houseasa.onrender.com', DIRECT = 'https://' + HOST, KEY = 'houseasa_route';
const GATEWAY = 'https://bdoednaisgwysmkzxpvi.supabase.co/functions/v1/houseasa';
const app = () => { try { return window.HouseAsaNative?.gateway?.() === true; } catch { return false; } };
const local = /^(localhost|127\.|\[)/.test(location.hostname);
const here = location.hostname === HOST;
/** ທີ່ຢູ່ສາທາລະນະ (Firebase Hosting) ໃຊ້ໃນລິ້ງທີ່ແຊ. ລາວໂທລະຄົມເປີດ firebaseapp.com ໄດ້ ແຕ່ web.app ບໍ່ໄດ້ (ກວດ 29 ທັນວາ 2026, #/nettest) */
export const SITE = local ? location.origin : 'https://house-asa.firebaseapp.com';
// ຜູ້ທີ່ເຂົ້າທາງຊື່ເກົ່າ ໄປທີ່ຢູ່ດຽວກັນ ເພື່ອບໍ່ໃຫ້ຕິດຕັ້ງ ຫຼື ບັນທຶກຊື່ທີ່ເປີດໃນເນັດມືຖືບໍ່ໄດ້
if (location.hostname === 'house-asa.web.app' && !matchMedia('(display-mode: standalone)').matches && !navigator.standalone)
  fetch(SITE + '/robots.txt', { mode: 'no-cors', cache: 'no-store' }).then(() => location.replace(SITE + location.pathname + location.search + location.hash), () => {});
/** '' = ທາງກົງ. ໜ້າທີ່ເປີດຈາກເຊີບເວີເອງໃຊ້ທາງກົງກ່ອນ, ນອກນັ້ນໃຊ້ທາງ Supabase ກ່ອນ */
const routes = local ? [''] : here ? (app() ? [GATEWAY, ''] : ['', GATEWAY]) : [GATEWAY, DIRECT];
let at = 0; try { if (!app() && localStorage.getItem(KEY) === GATEWAY) at = Math.max(0, routes.indexOf(GATEWAY)); } catch { /* ໂໝດສ່ວນຕົວ */ }
const use = (i) => { at = i; try { localStorage.setItem(KEY, routes[i]); } catch { /* ໂໝດສ່ວນຕົວ */ } };
const send = (i, path, init) => fetch(routes[i] + path, init);
const up = (i) => send(i, '/healthz', { cache: 'no-store', signal: AbortSignal.timeout(80000) }).then((r) => r.ok, () => false);

export const base = () => routes[at];
// ຮູບ ແລະ ສຽງ (/files/…) ບໍ່ໄດ້ຢູ່ໃນ Firebase Hosting: ໃສ່ທີ່ຢູ່ເຕັມຕອນຮັບ ແລະ ຕັດອອກຕອນສົ່ງຄືນ
export const inbound = (t) => (local || here ? t : t.replaceAll('"/files/', `"${routes[at]}/files/`));
export const outbound = (t) => (local || here ? t : routes.reduce((s, r) => s.replaceAll(`"${r}/files/`, '"/files/'), t));
/** fetch ທີ່ປ່ຽນເສັ້ນທາງເອງເມື່ອທາງປັດຈຸບັນຂາດ */
export async function reach(path, init = {}) {
  const from = at, other = 1 - from;
  if (routes.length < 2) return send(from, path, init);
  if ((init.method || 'GET') !== 'GET') {
    try { return await send(from, path, init); } catch (e) {
      // ສົ່ງຄືນສະເພາະເມື່ອທາງເກົ່າຂາດແທ້: ຖ້າຍັງດີ ຄຳສັ່ງອາດໄປຮອດແລ້ວ ຢ່າບັນທຶກຊ້ຳ
      if (init.signal?.aborted || navigator.onLine === false || await up(from) || !(await up(other))) throw e;
      use(other); return send(other, path, init);
    }
  }
  let done = false;
  const first = send(from, path, init);
  const second = Promise.race([new Promise((r) => setTimeout(r, 6000)), first.then(() => new Promise(() => {}), () => {})]).then(async () => {
    if (done || navigator.onLine === false || !(await up(other)) || done) throw new Error('route');
    return send(other, path, init);
  });
  second.catch(() => {});
  const [res, i] = await Promise.any([first.then((r) => [r, from]), second.then((r) => [r, other])]);
  done = true; if (i !== from && at === from) use(i);
  return res;
}
