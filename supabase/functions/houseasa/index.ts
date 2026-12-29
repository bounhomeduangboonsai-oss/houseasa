// ທາງເຂົ້າສຳຮອງຂອງ ເຮົາອາສາ: ບາງເຄືອຂ່າຍໃນລາວເປີດ onrender.com ບໍ່ໄດ້ ແຕ່ເປີດ supabase.co ໄດ້.
// ສົ່ງຕໍ່ໄປຫາເຊີບເວີຂອງເຮົາບ່ອນດຽວເທົ່ານັ້ນ. ການກວດສິດຢູ່ໃນເຊີບເວີ (token ຂອງສະມາຊິກ), ຈຶ່ງບໍ່ໃຊ້ JWT ຂອງ Supabase.
const UP = 'https://houseasa.onrender.com';
const PATH = /^\/(api\/[\w\-./]+|files\/[a-f0-9]{24}|healthz|ui\.json|(js|css|fonts|icons)\/[\w.\-]+)$/;
const METHODS = 'GET, POST, PUT, PATCH, DELETE', MAX = 12 * 1024 * 1024;
const PASS = ['authorization', 'content-type', 'accept', 'range', 'if-none-match'];
const BACK = ['content-type', 'content-disposition', 'cache-control', 'etag', 'accept-ranges', 'content-range', 'retry-after'];
const ORIGINS = new Set([UP, 'https://house-asa.web.app', 'https://house-asa.firebaseapp.com']);
const CORS = {
  vary: 'Origin', 'access-control-allow-methods': METHODS, 'access-control-allow-headers': 'authorization, content-type, range',
  'access-control-expose-headers': 'content-disposition, content-range, accept-ranges', 'access-control-max-age': '7200', 'x-content-type-options': 'nosniff',
};
const say = (status: number, code: string, message: string) => new Response(JSON.stringify({ error: { code, message } }), { status, headers: { ...CORS, 'content-type': 'application/json; charset=utf-8' } });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

let key: Promise<string> | null = null;
const gatewayKey = () => key ??= (async () => {
  const k = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  const r = await fetch(Deno.env.get('SUPABASE_URL') + '/rest/v1/rpc/hs_gateway_edge', { method: 'POST', headers: { apikey: k, authorization: 'Bearer ' + k, 'content-type': 'application/json' }, body: '{}' });
  if (!r.ok) throw new Error('hs_gateway_edge ' + r.status);
  return await r.json();
})().catch((e) => { key = null; console.error(String(e)); return ''; });
let ready = '';
const warm = () => gatewayKey().then((k) => { ready = k; });
warm();

Deno.serve(async (req) => {
  const res = await handle(req), o = req.headers.get('origin') ?? '';
  res.headers.set('access-control-allow-origin', ORIGINS.has(o) ? o : UP);
  return res;
});

async function handle(req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  const u = new URL(req.url), path = u.pathname.replace(/^(\/functions\/v1)?\/houseasa/, '');
  if (!PATH.test(path) || path.includes('..')) return say(404, 'not_found', 'ບໍ່ພົບທີ່ຢູ່ນີ້');
  if (!METHODS.split(', ').includes(req.method)) return say(405, 'invalid', 'ຄຳສັ່ງບໍ່ຖືກຕ້ອງ');
  if (Number(req.headers.get('content-length') ?? 0) > MAX) return say(413, 'too_large', 'ຂໍ້ມູນ ຫຼື ໄຟລ໌ໃຫຍ່ເກີນໄປ');
  const headers = new Headers();
  for (const h of PASS) { const v = req.headers.get(h); if (v) headers.set(h, v); }
  // ຫາກໍ່ເລີ່ມ: ການອ່ານທົ່ວໄປບໍ່ຕ້ອງລໍກະແຈ (ກະແຈໃຊ້ບອກ IP ແທ້ ສຳລັບຈຳກັດການລອງລະຫັດຜ່ານ ແລະ ກວດໃບຢັ້ງຢືນ)
  const k = ready || (req.method === 'GET' && !path.startsWith('/api/certificates/') ? '' : (await warm(), ready)), ip = req.headers.get('cf-connecting-ip') || req.headers.get('x-real-ip') || (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim();
  if (k && ip) { headers.set('x-houseasa-gateway', k); headers.set('x-houseasa-ip', ip); }
  const get = req.method === 'GET', stream = path === '/api/events', ctl = new AbortController();
  // function ຟຣີຢູ່ໄດ້ 150 ວິນາທີ: ປິດເອງກ່ອນ ແລ້ວແອັບຈະຕໍ່ຄືນ
  const timer = setTimeout(() => ctl.abort(), stream ? 140000 : 120000);
  try {
    const body = get ? undefined : await req.arrayBuffer();
    let r: Response;
    for (let i = 0; ; i++) {
      r = await fetch(UP + path + u.search, { method: req.method, headers, body, redirect: 'manual', signal: ctl.signal });
      // ເຊີບເວີກຳລັງຕື່ນ: Render ຕອບໜ້າລໍຖ້າ (html) ແທນແອັບ
      if (!get || i >= 12 || ![502, 503, 504].includes(r.status) || /json/.test(r.headers.get('content-type') ?? '')) break;
      await r.body?.cancel(); await sleep(5000);
    }
    const out = new Headers(CORS);
    for (const h of BACK) { const v = r.headers.get(h); if (v) out.set(h, v); }
    if (!stream) clearTimeout(timer);
    return new Response([204, 304].includes(r.status) ? null : r.body, { status: r.status, headers: out });
  } catch (e) {
    clearTimeout(timer); console.error(req.method, path, String(e));
    return say(502, 'gateway', 'ຕິດຕໍ່ເຊີບເວີບໍ່ໄດ້ ກະລຸນາລອງໃໝ່');
  }
}
