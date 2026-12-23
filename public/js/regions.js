// 18 ແຂວງຂອງ ສປປ ລາວ (ລະຫັດ ISO 3166-2:LA). ໃຊ້ຮ່ວມກັນທັງເຊີບເວີ ແລະ ໜ້າເວັບ
export const PROVINCES = [['VT', 'ນະຄອນຫຼວງວຽງຈັນ'], ['PH', 'ຜົ້ງສາລີ'], ['LM', 'ຫຼວງນ້ຳທາ'], ['OU', 'ອຸດົມໄຊ'], ['BK', 'ບໍ່ແກ້ວ'], ['LP', 'ຫຼວງພະບາງ'], ['HO', 'ຫົວພັນ'], ['XA', 'ໄຊຍະບູລີ'], ['XI', 'ຊຽງຂວາງ'], ['VI', 'ວຽງຈັນ'], ['BL', 'ບໍລິຄຳໄຊ'], ['KH', 'ຄຳມ່ວນ'], ['SV', 'ສະຫວັນນະເຂດ'], ['SL', 'ສາລະວັນ'], ['XE', 'ເຊກອງ'], ['CH', 'ຈຳປາສັກ'], ['AT', 'ອັດຕະປື'], ['XS', 'ໄຊສົມບູນ']];
export const CODES = PROVINCES.map(([c]) => c);
export const provinceName = (c) => (PROVINCES.find(([x]) => x === c) || [])[1] || '';
/** "ເມືອງ ..., ແຂວງ ..." */
export const areaText = (district, code) => [district && 'ເມືອງ' + String(district).replace(/^ເມືອງ\s*/, ''), code && (code === 'VT' ? '' : 'ແຂວງ') + provinceName(code)].filter(Boolean).join(', ');
