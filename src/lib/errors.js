export class AppError extends Error {
  constructor(status, code, message) { super(message); this.status = status; this.code = code; }
}
export const bad = (m, code = 'invalid') => new AppError(400, code, m);
export const unauthorized = (m = 'ກະລຸນາເຂົ້າສູ່ລະບົບໃໝ່') => new AppError(401, 'unauthorized', m);
export const forbidden = (m = 'ທ່ານບໍ່ມີສິດເຮັດລາຍການນີ້', code = 'forbidden') => new AppError(403, code, m);
export const notFound = (m = 'ບໍ່ພົບຂໍ້ມູນ') => new AppError(404, 'not_found', m);
export const conflict = (m, code = 'conflict') => new AppError(409, code, m);
export const tooMany = (m = 'ເຮັດລາຍການຫຼາຍເກີນໄປ ກະລຸນາລໍຖ້າສັກຄູ່ ແລ້ວລອງໃໝ່') => new AppError(429, 'too_many', m);
