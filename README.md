# ระบบการยืมคืนหนังสือ (Web Application)

เปิดใช้งาน: https://bolht007.github.io/book-borrow-web/

- **หน้าเว็บ:** HTML, CSS, JavaScript เปิดบน GitHub Pages
- **ฐานข้อมูลและบัญชีผู้ใช้:** Supabase (PostgreSQL)

## ตั้งค่าครั้งแรก

1. Supabase > **SQL Editor** วางทั้งไฟล์ [`supabase/setup.sql`](supabase/setup.sql) แล้วกด **Run**
2. Supabase > **Authentication** > **Sign In / Providers** > **Email** ปิด **Confirm email** แล้วบันทึก
3. สมัครสมาชิกผ่านหน้าเว็บด้วยบัญชีที่จะให้เป็นผู้ดูแล
4. SQL Editor วาง [`supabase/make-admin.sql`](supabase/make-admin.sql) เปลี่ยนเป็นอีเมลที่สมัคร แล้วกด **Run**

ต้องทำข้อ 1 ก่อนสมัครสมาชิก เพราะข้อมูลสมาชิกถูกเพิ่มโดยคำสั่งในไฟล์นั้น

## โครงสร้าง

| ไฟล์ | หน้าที่ |
|---|---|
| `*.html` | หน้าเว็บ ไฟล์ละหนึ่งหน้า |
| `js/config.js` | ที่อยู่ Supabase และ publishable key |
| `js/common.js` | เชื่อมต่อฐานข้อมูล เมนู ข้อความแจ้ง ตรวจฟอร์ม |
| `js/pages.js` | การทำงานของแต่ละหน้า |
| `js/supabase.js` | ไลบรารี supabase-js 2.120.1 |
| `supabase/setup.sql` | ตาราง ฟังก์ชัน สิทธิ์ (RLS) และข้อมูลตัวอย่าง |
| `supabase/reset.sql` | ลบทุกอย่างเพื่อเริ่มใหม่ |
| `docs/` | เอกสารประกอบและ ER Diagram |
| `backup-sqlite/` | แบบสำรอง ใช้ในเครื่องได้โดยไม่ต้องมีเน็ต |

## ความปลอดภัย

publishable key อยู่ในหน้าเว็บได้ เพราะสิทธิ์ถูกคุมในฐานข้อมูลด้วย Row Level Security: สมาชิกเห็นเฉพาะข้อมูลของตัวเอง ผู้ดูแลเห็นทั้งหมด และการยืมคืนต้องผ่านฟังก์ชัน `borrow_book` กับ `return_book`

ห้ามใส่ secret key หรือรหัสผ่านฐานข้อมูลในไฟล์ใดๆ ของโปรเจกต์นี้

## ใช้กับ Vercel

นำเข้า repo นี้ใน Vercel เลือก Framework Preset เป็น **Other** แล้วกด Deploy ได้เลย ไม่ต้องตั้งค่าเพิ่ม
