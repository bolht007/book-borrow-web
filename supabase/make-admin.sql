-- ตั้งผู้ดูแลระบบ: สมัครสมาชิกผ่านหน้าเว็บก่อน แล้วเปลี่ยนอีเมลข้างล่างเป็นอีเมลที่สมัคร
update public.members set role = 'admin'
where email = lower('ใส่อีเมลที่นี่') and user_id is not null
returning member_id, full_name, email, role; -- ต้องเห็น 1 แถว ถ้าไม่มีแถวแปลว่าอีเมลไม่ตรง
