// ກວດວ່າເຄືອຂ່າຍນີ້ເປີດທີ່ຢູ່ໃດໄດ້ແດ່ (src/app.js ມີລາຍຊື່ດຽວກັນໃນ CSP)
export const HOSTS = {
  supabase: ['ເຊີບເວີຂອງແອັບ', 'bdoednaisgwysmkzxpvi.supabase.co'], firebaseapp: ['ໜ້າເວັບ ເຮົາອາສາ', 'house-asa.firebaseapp.com'], webapp: ['ໜ້າເວັບ ຊື່ສຳຮອງ', 'house-asa.web.app'],
  onrender: ['ທີ່ຢູ່ເກົ່າ', 'house-asa.onrender.com'], github: ['ທາງເລືອກ 1', 'bounhomeduangboonsai-oss.github.io'], netlify: ['ທາງເລືອກ 2', 'house-asa.netlify.app'], vercel: ['ທາງເລືອກ 3', 'house-asa.vercel.app'],
  pages: ['ທາງເລືອກ 4', 'pages.dev'], blogspot: ['ທາງເລືອກ 5', 'house-asa.blogspot.com'], ownfirebase: ['ຊື່ເວັບຂອງຕົນເອງ, ແບບ 1', 'flutter.dev'], ownrender: ['ຊື່ເວັບຂອງຕົນເອງ, ແບບ 2', 'render.com']
};
const try1 = async (host) => { const t = performance.now(); try { await fetch(`https://${host}/favicon.ico?t=${Date.now()}`, { mode: 'no-cors', cache: 'no-store', signal: AbortSignal.timeout(15000) }); return Math.max(1, Math.round(performance.now() - t)); } catch { return 0; } };
/** ຄືນ { ຊື່: ມິນລິວິນາທີ } ໂດຍ 0 = ເປີດບໍ່ໄດ້ */
export const testNetwork = async () => Object.fromEntries(await Promise.all(Object.entries(HOSTS).map(async ([k, [, h]]) => [k, await try1(h)])));
