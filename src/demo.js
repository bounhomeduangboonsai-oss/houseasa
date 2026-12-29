// ຂໍ້ມູນຕົວຢ່າງສຳລັບ npm run demo (ເກັບໃນໜ່ວຍຄວາມຈຳເທົ່ານັ້ນ, ບຸກຄົນສົມມຸດ)
import { hashPassword } from './lib/security.js';

export async function seed({ db, now }) {
  const Password = await hashPassword('demo1234');
  const t = (minAgo) => now(new Date(Date.now() - minAgo * 60000));
  const day = (n) => now(new Date(Date.now() + n * 86400000)).slice(0, 10);
  const user = (Username, FullName, Age, Gender, UserType, Phone, HelpedCount = 0, ReceivedHelpCount = 0) => db.insert('Users', {
    Username, Password, FullName, Age, Gender, Phone, WhatsApp: Phone, UserType, CreatedAt: t(60000), PhotoURL: '', HelpedCount, ReceivedHelpCount, FcmTokens: '[]', WebPush: '[]', Status: 'Active', Province: 'VT', District: 'ສີສັດຕະນາກ', HelpModes: 'Online,Offline', DocType: 'ບັດປະຈຳຕົວ (ອັນເກົ່າ)', DocID: '', DocStatus: 'Verified', DocNote: ''
  });
  const v1 = await user('volunteer', 'ສົມພອນ ແກ້ວມະນີ', 29, 'ຊາຍ', 'Volunteer', '020 0000 0001', 14);
  const h1 = await user('helper', 'ບົວຄຳ ສີສະຫວາດ', 67, 'ຍິງ', 'Helper', '020 0000 0002', 0, 5);
  const v2 = await user('noy', 'ນ້ອຍ ພົມມະຈັນ', 34, 'ຍິງ', 'Volunteer', '020 0000 0003', 8);
  const h2 = await user('khamla', 'ຄຳຫຼ້າ ວົງໄຊ', 58, 'ຊາຍ', 'Helper', '020 0000 0004', 0, 2);
  const h3 = await user('dao', 'ດາວ ອິນທະວົງ', 24, 'ຍິງ', 'Helper', '020 0000 0005', 0, 1);
  const req = (u, Topic, Details, OriginName, DestName, d, Time, ago, extra = {}) => db.insert('Requests', {
    Province: 'VT', District: 'ສີສັດຕະນາກ', RequesterID: u.ID, RequesterName: u.FullName, Age: u.Age, Gender: u.Gender, Topic, Details, OriginName, OriginLocation: '', DestName, DestLocation: '', Date: day(d), Time,
    Status: 'Pending', VolunteerID: '', VolunteerName: '', CreatedAt: t(ago), UpdatedAt: t(ago), AcceptedAt: '', CompletedAt: '', CancelledAt: '', ReleasedCount: 0, ...extra
  });
  await req(h1, 'ຂໍລົດໄປໂຮງໝໍ', 'ນັດກວດຕາຕອນເຊົ້າ. ຂ້ອຍເບິ່ງບໍ່ຄ່ອຍເຫັນ ຕ້ອງການຄົນພາຍ່າງເຂົ້າຕຶກ.', 'ບ້ານໂພນທັນ', 'ໂຮງໝໍມິດຕະພາບ', 1, '08:00', 95, { Status: 'Accepted', VolunteerID: v1.ID, VolunteerName: v1.FullName, AcceptedAt: t(40), UpdatedAt: t(40) });
  const done = await req(h2, 'ຂໍຄົນຊ່ວຍຍົກເຄື່ອງ', 'ຍ້າຍຕູ້ ແລະ ໂຕະ 2 ໜ່ວຍ.', 'ບ້ານສີໄຄ', 'ບ້ານດົງໂດກ', -1, '14:00', 2900, { Status: 'Completed', VolunteerID: v1.ID, VolunteerName: v1.FullName, AcceptedAt: t(2800), CompletedAt: t(1500), UpdatedAt: t(1500) });
  await req(h2, 'ຊ່ວຍອ່ານເອກະສານ', 'ມີຈົດໝາຍຈາກທະນາຄານ 3 ໜ້າ ຕ້ອງການຄົນອ່ານໃຫ້ຟັງ.', 'ຕະຫຼາດເຊົ້າ', 'ບ້ານຫາຍໂສກ', 0, '16:30', 18);
  await req(h3, 'ຂໍຄົນພາໄປຕະຫຼາດ', 'ຊື້ເຄື່ອງໃຊ້ໃນເຮືອນ ໃຊ້ເວລາປະມານ 2 ຊົ່ວໂມງ. ໃຊ້ລໍ້ເລື່ອນ.', 'ບ້ານໜອງບອນ', 'ຕະຫຼາດຂົວດິນ', 2, '09:30', 140);
  await db.insert('Ratings', { RequestID: done.ID, RaterID: h2.ID, RateeID: v1.ID, Direction: 'toVolunteer', Stars: 5, Comment: 'ມາຕົງເວລາ ແລະ ໃຈດີຫຼາຍ', CreatedAt: t(1400) });
  for (const [r, s] of [[90, 5], [91, 4]]) await db.insert('Ratings', { RequestID: r, RaterID: v2.ID, RateeID: h1.ID, Direction: 'toRequester', Stars: s, Comment: '', CreatedAt: t(9000) });
  await db.insert('Posts', { Title: 'ອົບຮົມອາສາສະໝັກໃໝ່', Content: 'ອົບຮົມວິທີນຳທາງຄົນຕາບອດ ແລະ ການຊ່ວຍຄົນໃຊ້ລໍ້ເລື່ອນ.\nບໍ່ເສຍຄ່າ ສະໝັກໄດ້ທີ່ຊ່ອງທາງຕິດຕໍ່ໃນແອັບ.', ImageURL: '', CreatedAt: t(600) });
  const p = await db.insert('Posts', { Title: 'ຂອບໃຈອາສາສະໝັກທຸກຄົນ', Content: 'ເດືອນນີ້ ມີອາສາສະໝັກໃໝ່ເຂົ້າຮ່ວມຫຼາຍຂຶ້ນ. ຂອບໃຈທີ່ສະຫຼະເວລາມາຊ່ວຍເຫຼືອກັນ.', ImageURL: '', CreatedAt: t(200) });
  await db.insert('PostLikes', { PostID: p.ID, UserID: v2.ID, CreatedAt: t(100) });
  await db.insert('PostComments', { PostID: p.ID, UserID: h1.ID, UserName: h1.FullName, PhotoURL: '', Text: 'ຂອບໃຈຫຼາຍໆ ທີ່ພາແມ່ໄປໂຮງໝໍ', CreatedAt: t(90) });
  for (const [Key, Value] of [['ProjectAddress', 'ບ້ານຕົວຢ່າງ, ນະຄອນຫຼວງວຽງຈັນ'], ['ProjectMapLink', 'https://maps.google.com/?q=17.97,102.63'], ['ContactPhone', '020 0000 0009'], ['ContactWhatsApp', '020 0000 0009'], ['FacebookLink', 'https://www.facebook.com/']]) await db.insert('Settings', { Key, Value }, { id: Key });
  const org = await user('org', 'ຈັນທະລາ ຕົວຢ່າງ', '', '', 'Org', '020 0000 0008'); await db.update('Users', org.ID, { AccountType: 'CSO', OrgName: 'ສະມາຄົມຕົວຢ່າງ', HelpModes: '', DocType: 'ໃບອະນຸຍາດອົງກອນ' });
  const notice = (n) => db.insert('Notices', { OrgID: org.ID, Content: 'ລາຍລະອຽດຕົວຢ່າງ.', Place: 'ຫ້ອງປະຊຸມຕົວຢ່າງ', MapURL: '', StartTime: '09:00', EndDate: '', Deadline: '', Seats: 20, Phone: '020 0000 0008', WhatsApp: '', Email: '', LinkURL: '', Images: '[]', ImageAlt: '', Files: '[]', Joinable: 'yes', Status: 'Open', Note: '', CreatedAt: t(50), UpdatedAt: t(50), PushedAt: t(50), RemindedAt: '', ...n });
  const n1 = await notice({ Kind: 'Training', Title: 'ຝຶກອົບຮົມການນຳທາງຄົນຕາບອດ', StartDate: day(5) }); await notice({ Kind: 'Volunteer', Title: 'ຮັບອາສາສະໝັກອ່ານໜັງສືໃຫ້ຄົນຕາບອດ', StartDate: '', StartTime: '', Place: 'ອອນລາຍ' });
  await db.insert('Joins', { NoticeID: n1.ID, UserID: v1.ID, Message: 'ສົນໃຈຫຼາຍ', CreatedAt: t(20) });
  await db.insert('AboutTopics', { Title: 'ພວກເຮົາແມ່ນໃຜ', Content: 'ເຄືອຂ່າຍທີ່ເຊື່ອມຜູ້ຕ້ອງການຄວາມຊ່ວຍເຫຼືອກັບອາສາສະໝັກໃກ້ບ້ານ.', SortOrder: 1 });
  const c = await db.insert('ComplaintTopics', { Title: 'ຕິດຕໍ່ໂຄງການ', SortOrder: 1 });
  await db.insert('ComplaintSubTopics', { TopicID: c.ID, Text: 'ຫ້ອງການ ຈັນ ຫາ ສຸກ 8:00 ຫາ 16:00', Phone: '020 0000 0009', URL: '', SortOrder: 1 });
}
