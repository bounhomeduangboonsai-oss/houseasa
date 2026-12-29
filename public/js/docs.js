// ເອກະສານອ້າງອີງ ແລະ ຮູບທີ່ຕ້ອງຖ່າຍຂອງແຕ່ລະຊະນິດ (ໃຊ້ທັງໃນແອັບ ແລະ ເຊີບເວີ)
export const CSO_DOC = 'ໃບອະນຸຍາດອົງກອນ', ID_CARD = 'ບັດປະຈຳຕົວ';
export const ID_KINDS = [['old', 'ອັນເກົ່າ'], ['new', 'ອັນໃໝ່']];
const idType = (kind) => `${ID_CARD} (${Object.fromEntries(ID_KINDS)[kind]})`;
export const SHOTS = {
  [idType('old')]: ['ຮູບບັດປະຈຳຕົວ'],
  [idType('new')]: ['ຮູບບັດປະຈຳຕົວ ເບື້ອງໜ້າ', 'ຮູບບັດປະຈຳຕົວ ເບື້ອງຫຼັງ'],
  'ປຶ້ມສຳມະໂນຄົວ': ['ຮູບປຶ້ມສຳມະໂນຄົວ ໃບທີ 1', 'ຮູບປຶ້ມສຳມະໂນຄົວ ໃບທີ 2', 'ຮູບປຶ້ມສຳມະໂນຄົວ ໃບທີ 3'],
  'ບັດນັກສຶກສາ': ['ຮູບບັດນັກສຶກສາ'],
  'ປຶ້ມຜ່ານແດນ': ['ຮູບປຶ້ມຜ່ານແດນ ເບື້ອງໜ້າ', 'ຮູບປຶ້ມຜ່ານແດນ ເບື້ອງຫຼັງ'],
  [CSO_DOC]: ['ຮູບໃບອະນຸຍາດອົງກອນ']
};
/** ຕົວເລືອກໃນຟອມ: ບັດປະຈຳຕົວ ຂຶ້ນອັນດຽວ ແລ້ວຄ່ອຍຖາມ ເກົ່າ/ໃໝ່ */
export const DOC_CHOICES = [ID_CARD, 'ປຶ້ມສຳມະໂນຄົວ', 'ບັດນັກສຶກສາ', 'ປຶ້ມຜ່ານແດນ'];
export const MAX_SHOTS = 3;
/** ຊະນິດເຕັມ ຈາກຕົວເລືອກໃນຟອມ. '' = ຍັງເລືອກບໍ່ຄົບ */
export const docType = (choice, kind) => (choice === ID_CARD ? (ID_KINDS.some(([k]) => k === kind) ? idType(kind) : '') : SHOTS[choice] ? choice : '');
/** ຕົວເລືອກໃນຟອມ ຈາກຊະນິດທີ່ບັນທຶກໄວ້ */
export const docChoice = (type) => (String(type || '').startsWith(ID_CARD) ? [ID_CARD, ID_KINDS.find(([k]) => idType(k) === type)?.[0] || ''] : [type || '', '']);
