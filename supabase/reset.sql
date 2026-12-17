-- ลบตารางและข้อมูลทั้งหมดของระบบนี้ เพื่อรัน setup.sql ใหม่ กู้คืนไม่ได้
-- บัญชีเข้าสู่ระบบเดิมยังอยู่ ให้ลบที่ Authentication > Users แล้วสมัครใหม่
begin;
drop trigger if exists on_auth_user_created on auth.users;
drop view if exists public.loans;
drop table if exists public.borrows, public.books, public.categories, public.members;
drop function if exists public.handle_new_user(), public.list_books(), public.borrow_book(integer),
  public.return_book(integer), public.my_member_id(), public.is_admin(), public.today();
commit;
