const path = require('node:path');
const { openDb } = require('./src/db');
const { createApp } = require('./src/app');

const port = Number(process.env.PORT) || 3000;
// ค่าเริ่มต้นเปิดเฉพาะเครื่องนี้ ตั้ง HOST=0.0.0.0 เมื่อต้องการให้มือถือใน Wi-Fi เดียวกันเข้าได้
const host = process.env.HOST || '127.0.0.1';
const db = openDb(path.join(__dirname, 'data', 'library.db'));

createApp(db)
  .listen(port, host, () => console.log(`ระบบพร้อมใช้งานที่ http://localhost:${port}  (กด Ctrl+C เพื่อปิด)`))
  .on('error', (e) => {
    console.error(e.code === 'EADDRINUSE' ? `พอร์ต ${port} ถูกใช้อยู่ ระบบอาจเปิดไว้แล้ว ลองเข้า http://localhost:${port}` : e.message);
    process.exit(1);
  });
