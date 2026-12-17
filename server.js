const path = require('node:path');
const { openDb } = require('./src/db');
const { createApp } = require('./src/app');

const port = Number(process.env.PORT) || 3000;
// ค่าเริ่มต้นเปิดเฉพาะเครื่องนี้ ตั้ง HOST=0.0.0.0 เมื่อต้องการให้มือถือใน Wi-Fi เดียวกันเข้าได้
const host = process.env.HOST || '127.0.0.1';

async function main() {
  const url = process.env.DATABASE_URL?.trim(); // มีค่านี้ใช้ Supabase ไม่มีใช้ SQLite
  if (process.env.DB === 'supabase' && !url) throw new Error('ยังไม่ได้ใส่ DATABASE_URL ในไฟล์ .env');
  const db = await openDb({ url, file: path.join(__dirname, 'data', 'library.db') });
  createApp(db)
    .listen(port, host, () => {
      console.log(`ฐานข้อมูล: ${db.name}`);
      console.log(`ระบบพร้อมใช้งานที่ http://localhost:${port}  (กด Ctrl+C เพื่อปิด)`);
    })
    .on('error', (e) => {
      console.error(e.code === 'EADDRINUSE' ? `พอร์ต ${port} ถูกใช้อยู่ ระบบอาจเปิดไว้แล้ว ลองเข้า http://localhost:${port}` : e.message);
      process.exit(1);
    });
}

main().catch((e) => {
  console.error(`เปิดระบบไม่ได้: ${e.message || e.code}`);
  process.exit(1);
});
