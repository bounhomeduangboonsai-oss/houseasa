// ເສັ້ນທາງໄປຫາເຊີບເວີ. ບາງເຄືອຂ່າຍເປີດ onrender.com ບໍ່ໄດ້ ຈຶ່ງມີທາງສຳຮອງຜ່ານ Supabase (supabase/functions/houseasa)
const HOST = 'houseasa.onrender.com', KEY = 'houseasa_route';
const GATEWAY = 'https://bdoednaisgwysmkzxpvi.supabase.co/functions/v1/houseasa';
const app = () => { try { return window.HouseAsaNative?.gateway?.() === true; } catch { return false; } };
const local = /^(localhost|127\.|\[)/.test(location.hostname);
/** '' = ທາງກົງ. ແອັບ Android ໃຊ້ທາງ Supabase ກ່ອນ, browser ໃຊ້ທາງກົງກ່ອນ */
const routes = local ? [''] : location.hostname !== HOST ? [GATEWAY] : app() ? [GATEWAY, ''] : ['', GATEWAY];
let at = 0; try { if (!app() && localStorage.getItem(KEY) === GATEWAY) at = Math.max(0, routes.indexOf(GATEWAY)); } catch { /* ໂໝດສ່ວນຕົວ */ }
const use = (i) => { at = i; try { localStorage.setItem(KEY, routes[i]); } catch { /* ໂໝດສ່ວນຕົວ */ } };
const send = (i, path, init) => fetch(routes[i] + path, init);
const up = (i) => send(i, '/healthz', { cache: 'no-store', signal: AbortSignal.timeout(80000) }).then((r) => r.ok, () => false);

export const base = () => routes[at];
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
