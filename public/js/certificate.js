// ແຕ້ມໃບຢັ້ງຢືນ A4 ແນວນອນ ເປັນຮູບ (ດາວໂຫຼດ, ພິມ ຫຼື ແຊໄດ້)
const W = 2480, H = 1754, GREEN = '#0F3D2E', LEAF = '#1C6A4A', SUN = '#E9B400', INK = '#14251D', SOFT = '#4C6156';
const MONTHS = ['ມັງກອນ', 'ກຸມພາ', 'ມີນາ', 'ເມສາ', 'ພຶດສະພາ', 'ມິຖຸນາ', 'ກໍລະກົດ', 'ສິງຫາ', 'ກັນຍາ', 'ຕຸລາ', 'ພະຈິກ', 'ທັນວາ'];
export const longDay = (s) => { const [y, m, d] = String(s).slice(0, 10).split('-').map(Number); return d ? `${d} ${MONTHS[m - 1]} ${y}` : ''; };
export const monthName = (s) => { const [y, m] = s.split('-').map(Number); return `${MONTHS[m - 1]} ${y}`; };
const image = (src) => new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); if (!src.startsWith('/')) i.crossOrigin = 'anonymous'; i.src = src; });

export async function drawCertificate(c, { logo, address }) {
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const g = cv.getContext('2d');
  await Promise.all(['700 80px LaoHead', '400 60px Lao', '700 60px Lao'].map((f) => document.fonts.load(f, 'ກA'))).catch(() => {});
  g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
  g.strokeStyle = GREEN; g.lineWidth = 26; g.strokeRect(58, 58, W - 116, H - 116);
  // ເສັ້ນຝ້າຍ: ດ້າຍຜູກແຂນ 2 ເສັ້ນຟັ່ນກັນອ້ອມກອບ
  const twist = (x0, y0, len, down) => { for (const [col, ph] of [[SUN, 0], [LEAF, Math.PI]]) { g.beginPath(); for (let i = 0; i <= len; i += 4) { const o = Math.sin(i / len * Math.PI * 2 * Math.round(len / 60) + ph) * 9; down ? g.lineTo(x0 + o, y0 + i) : g.lineTo(x0 + i, y0 + o); } g.strokeStyle = col; g.lineWidth = 6; g.stroke(); } };
  twist(105, 105, W - 210); twist(105, H - 105, W - 210); twist(105, 105, H - 210, true); twist(W - 105, 105, H - 210, true);
  const im = await image(/^\/|\/files\/[a-f0-9]{24}$/.test(logo) ? logo : '/icons/icon.svg'); if (im) { const k = Math.min(190 / im.width, 190 / im.height); g.drawImage(im, W / 2 - im.width * k / 2, 175, im.width * k, im.height * k); }
  g.textAlign = 'center';
  const line = (t, y, font, col = INK, max = W - 420) => { g.font = font; g.fillStyle = col; g.fillText(t, W / 2, y, max); };
  line('ໂຄງການ ເຮົາອາສາ', 445, '700 54px LaoHead', LEAF);
  line('ໃບຢັ້ງຢືນການເປັນອາສາສະໝັກ', 590, '700 112px LaoHead', GREEN);
  line('ຂໍຢັ້ງຢືນວ່າ', 710, '400 52px Lao', SOFT);
  line(c.name, c.org ? 825 : 850, '700 104px LaoHead');
  if (c.org) line(`ໃນນາມ ${c.org}`, 900, '700 48px Lao', LEAF);
  line('ໄດ້ສະຫຼະເວລາຊ່ວຍເຫຼືອຜູ້ທີ່ຕ້ອງການຄວາມຊ່ວຍເຫຼືອດ້ວຍຄວາມສະໝັກໃຈ', 965, '400 54px Lao');
  line(`ຈຳນວນ ${c.jobs} ຄັ້ງ ລວມ ${c.hours} ຊົ່ວໂມງ`, 1085, '700 78px LaoHead', LEAF);
  line(c.from === c.to ? `ວັນທີ ${longDay(c.from)}` : `ລະຫວ່າງວັນທີ ${longDay(c.from)} ຫາ ${longDay(c.to)}`, 1180, '400 50px Lao');
  const col = (x, a, b, rule) => { if (rule) { g.fillStyle = INK; g.fillRect(x - 300, 1420, 600, 3); } g.font = '700 46px Lao'; g.fillStyle = INK; g.fillText(a, x, 1485, 760); g.font = '400 40px Lao'; g.fillStyle = SOFT; g.fillText(b, x, 1545, 760); };
  col(640, longDay(c.issuedAt), 'ວັນທີອອກໃບຢັ້ງຢືນ', false); col(W - 640, c.signer || 'ຜູ້ຮັບຜິດຊອບໂຄງການ', c.signerTitle || (c.signer ? 'ຜູ້ຮັບຜິດຊອບໂຄງການ' : 'ລາຍເຊັນ'), true);
  line(`ກວດຄວາມຖືກຕ້ອງທີ່ ${address}`, 1625, '400 36px Lao', SOFT);
  return new Promise((ok) => cv.toBlob(ok, 'image/png'));
}
