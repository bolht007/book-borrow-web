# ระบบการยืมคืนหนังสือ (Web Application)

Node.js + Express + EJS ใช้ฐานข้อมูลได้สองแบบ: SQLite (ค่าเริ่มต้น) และ Supabase (PostgreSQL)

## วิธีเปิด

ต้องมี Node.js รุ่น 22.13 ขึ้นไป

1. ดับเบิลคลิก `start.bat` แล้วเบราว์เซอร์จะเปิด http://localhost:3000 ให้เอง
2. ปิดระบบโดยปิดหน้าต่างสีดำ

หรือพิมพ์ `npm start` ในโฟลเดอร์นี้

## เปิดแบบ Supabase

1. สร้างโปรเจกต์ใหม่ที่ https://supabase.com ตั้งรหัสผ่านฐานข้อมูลเป็นตัวอักษรอังกฤษกับตัวเลข
2. กดปุ่ม **Connect** เลือก **Session pooler** แล้วคัดลอก connection string
3. ดับเบิลคลิก `start-supabase.bat` วางข้อความหลัง `DATABASE_URL=` แทน `[YOUR-PASSWORD]` ด้วยรหัสผ่าน บันทึกแล้วปิด Notepad
4. ระบบเปิดที่ http://localhost:3001 และสร้างตารางกับข้อมูลตัวอย่างให้เองครั้งแรก

ใช้ Session pooler เพราะแบบ Direct connection ใช้ IPv6 ซึ่งหลายเครือข่ายรวมถึง Render ต่อไม่ได้

รหัสเชื่อมต่ออยู่ในไฟล์ `.env` ซึ่งไม่ขึ้น GitHub ห้ามส่งให้ใคร ข้อมูลของสองแบบแยกจากกัน

## เปิดออนไลน์ด้วย Render

เข้า https://render.com/deploy?repo=https://github.com/bolht007/book-borrow-web แล้วเข้าสู่ระบบด้วย GitHub ค่าทั้งหมดอยู่ใน `render.yaml`

ใส่ connection string ของ Supabase ในช่อง `DATABASE_URL` ข้อมูลจะอยู่ถาวร ถ้าไม่มีค่านี้ระบบจะใช้ SQLite ซึ่งข้อมูลหายเมื่อ Render แบบฟรีเริ่มระบบใหม่

ไม่ควรกรอกข้อมูลจริง เพราะรหัสของบัญชีตัวอย่างเปิดเผยอยู่ด้านล่าง

## บัญชีตัวอย่าง

| สิทธิ์ | ชื่อผู้ใช้ | รหัสผ่าน | หน้าเข้าสู่ระบบ |
|---|---|---|---|
| สมาชิก | somchai, suda, anan | test1234 | /login |
| ผู้ดูแล | admin | admin1234 | /admin/login |

เป็นรหัสสำหรับสาธิตเท่านั้น ต้องเปลี่ยนก่อนใช้งานจริง

## โครงสร้าง

- `src/schema.sql` คำสั่งสร้างตารางของ SQLite
- `src/schema.postgres.sql` คำสั่งสร้างตารางของ Supabase
- `src/sqlite.js`, `src/postgres.js` ตัวเชื่อมฐานข้อมูลแต่ละแบบ
- `src/db.js` คำสั่ง SQL ทั้งหมดและข้อมูลตัวอย่าง
- `src/validate.js` ตรวจข้อมูลที่กรอก
- `src/app.js` เส้นทาง (route) และสิทธิ์การเข้าถึง
- `views/` หน้าเว็บ, `public/` CSS และ JavaScript ฝั่งเบราว์เซอร์
- `test/` ชุดทดสอบ รันด้วย `npm test`

ข้อมูลแบบ SQLite เก็บใน `data/library.db` ถ้าต้องการเริ่มใหม่ ให้ปิดระบบแล้วลบโฟลเดอร์ `data`
