# ເຮົາອາສາ (House Asa) v3

ເຄືອຂ່າຍອາສາສະໝັກ: ເຊີບເວີ Node.js + Supabase (Postgres) + ໜ້າເວັບ PWA. Firebase ໃຊ້ສະເພາະການແຈ້ງເຕືອນໃນ Android.

```
npm install
npm run demo   # ຂໍ້ມູນຕົວຢ່າງ ທີ່ http://localhost:3000
npm test
```

ຄ່າຕັ້ງຄ່າເບິ່ງໃນ `.env.example`. ຫ້າມໃສ່ກຸນແຈ ຫຼື ລະຫັດຜ່ານໃນ repository ນີ້.

## ຖານຂໍ້ມູນ

- ຕາຕະລາງຢູ່ໃນ schema `houseasa` (`supabase/schema.sql`). ເບິ່ງຂໍ້ມູນໄດ້ຈາກ view `members`, `requests`, `volunteer_hours`, `announcements`.
- ກຸນແຈຂອງເຊີບເວີຄິດໄລ່ຈາກກຸນແຈ Firebase. ຖ້າປ່ຽນກຸນແຈ Firebase ເຊີບເວີຈະເປີດຖານຂໍ້ມູນ ແລະ ເອກະສານທີ່ເຂົ້າລະຫັດໄວ້ບໍ່ໄດ້.
- ເຊີບເວີທີ່ລົງທະບຽນກຸນແຈແລ້ວ ຈະບໍ່ກັບໄປໃຊ້ Firestore ເອງ. `DATABASE=firestore` ບັງຄັບໃຫ້ກັບ ແຕ່ຂໍ້ມູນຫຼັງວັນຍ້າຍຈະບໍ່ມີຢູ່ໃນນັ້ນ.

## ເສັ້ນທາງສຳຮອງ

ບາງເຄືອຂ່າຍເປີດ onrender.com ບໍ່ໄດ້. Edge Function `supabase/functions/houseasa` ຮັບຄຳຂໍທາງ supabase.co ແລ້ວສົ່ງຕໍ່ຫາເຊີບເວີ. `public/js/route.js` ເລືອກທາງທີ່ໃຊ້ໄດ້ເອງ. ແອັບ Android 3.3 ຂຶ້ນໄປເກັບໜ້າຈໍໄວ້ໃນເຄື່ອງ (`/ui.json`) ແລະ ໃຊ້ທາງນີ້ກ່ອນ.

## ທີ່ຢູ່ເວັບ

- `https://house-asa.firebaseapp.com`: ທີ່ຢູ່ສາທາລະນະ (Firebase Hosting). ເຊີບເວີເອົາ `public/` ແລະ `config.json` ຂຶ້ນເອງຕອນເປີດ ຖ້າໜ້າຈໍປ່ຽນ (`src/lib/hosting.js`).
- `https://house-asa.firebaseapp.com/info/`: ໜ້າແນະນຳ. `site/` ເປັນສຳເນົາດຽວກັນທີ່ house-asa.onrender.com.
- `https://houseasa.onrender.com`: ເຊີບເວີ. ແອັບ Android ໃຊ້ຊື່ນີ້ພາຍໃນ ແຕ່ຮັບສົ່ງຂໍ້ມູນທາງ Supabase.

