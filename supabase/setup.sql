-- ระบบการยืมคืนหนังสือ: วางทั้งไฟล์ใน Supabase > SQL Editor แล้วกด Run ครั้งเดียว
-- ถ้าพลาดกลางทาง จะยกเลิกทั้งหมดให้เอง
begin;

do $$ begin
  if to_regclass('public.members') is not null or to_regclass('public.books') is not null then
    raise exception 'มีตารางของระบบอยู่แล้ว ถ้าต้องการเริ่มใหม่ ให้รัน reset.sql ก่อน (ข้อมูลเดิมจะหายทั้งหมด)';
  end if;
end $$;

-- ========== 1. ตาราง ==========
create table public.members (
  member_id  integer generated always as identity primary key,
  user_id    uuid unique references auth.users (id) on delete set null, -- บัญชีเข้าสู่ระบบ รหัสผ่านเก็บใน auth.users
  email      varchar(100) not null unique,
  full_name  varchar(100) not null check (full_name <> ''),
  phone      char(10)     not null check (phone ~ '^0[0-9]{9}$'),
  role       varchar(6)   not null default 'member' check (role in ('member', 'admin')),
  created_at date         not null default (now() at time zone 'Asia/Bangkok')::date
);

create table public.categories (
  category_id   integer generated always as identity primary key,
  category_name varchar(50) not null unique check (category_name <> '')
);

create table public.books (
  book_id      integer generated always as identity primary key,
  category_id  integer      not null references public.categories (category_id),
  book_code    varchar(13)  not null check (book_code <> ''),
  title        varchar(150) not null check (title <> ''),
  author       varchar(100) not null check (author <> ''),
  publish_year integer      not null check (publish_year between 2400 and 2700)
);

create table public.borrows (
  borrow_id   integer generated always as identity primary key,
  member_id   integer not null references public.members (member_id),
  book_id     integer not null references public.books (book_id),
  borrow_date date    not null,
  due_date    date    not null,
  return_date date
);

create unique index ux_books_code on public.books (lower(book_code));
-- หนังสือหนึ่งเล่มมีรายการที่ยังไม่คืนได้ครั้งละหนึ่งรายการ จึงยืมซ้ำไม่ได้แม้กดพร้อมกัน
create unique index ux_borrows_open on public.borrows (book_id) where return_date is null;
create index ix_borrows_member on public.borrows (member_id);
create index ix_books_category on public.books (category_id);

-- ========== 2. ฟังก์ชัน ==========
-- security definer = ทำงานด้วยสิทธิ์เจ้าของ จึงต้องตรวจสิทธิ์ผู้เรียกเองทุกครั้ง

create function public.today() returns date
language sql stable set search_path = '' as $$
  select (now() at time zone 'Asia/Bangkok')::date;
$$;

-- รหัสสมาชิกของคนที่เข้าสู่ระบบอยู่
create function public.my_member_id() returns integer
language sql stable security definer set search_path = '' as $$
  select member_id from public.members where user_id = (select auth.uid());
$$;

create function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.members where user_id = (select auth.uid()) and role = 'admin');
$$;

-- สมัครสมาชิกแล้วเพิ่มแถวใน members ให้อัตโนมัติ สิทธิ์เริ่มต้นเป็น member เสมอ
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.members (user_id, email, full_name, phone)
  values (new.id, new.email, trim(new.raw_user_meta_data ->> 'full_name'), new.raw_user_meta_data ->> 'phone');
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
for each row execute function public.handle_new_user();

-- รายการหนังสือพร้อมสถานะ ทุกคนดูได้ แต่ไม่บอกว่าใครเป็นผู้ยืม
create function public.list_books()
returns table (book_id integer, book_code varchar, title varchar, author varchar, publish_year integer,
               category_id integer, category_name varchar, due_date date, is_mine boolean)
language sql stable security definer set search_path = '' as $$
  select k.book_id, k.book_code, k.title, k.author, k.publish_year, c.category_id, c.category_name,
         b.due_date, coalesce(b.member_id = public.my_member_id(), false)
  from public.books k
  join public.categories c on c.category_id = k.category_id
  left join public.borrows b on b.book_id = k.book_id and b.return_date is null
  order by k.book_id desc;
$$;

-- ยืมหนังสือ 7 วัน คืนค่าเป็นวันกำหนดคืน
create function public.borrow_book(p_book_id integer) returns date
language plpgsql security definer set search_path = '' as $$
declare
  v_member integer := public.my_member_id();
  v_due    date    := public.today() + 7;
begin
  if v_member is null or public.is_admin() then
    raise exception 'เฉพาะสมาชิกที่เข้าสู่ระบบแล้วจึงยืมได้';
  end if;
  insert into public.borrows (member_id, book_id, borrow_date, due_date)
  values (v_member, p_book_id, public.today(), v_due);
  return v_due;
exception
  when unique_violation then raise exception 'หนังสือเล่มนี้ถูกยืมไปแล้ว';
  when foreign_key_violation then raise exception 'ไม่พบหนังสือเล่มนี้';
end $$;

-- คืนหนังสือ ได้เฉพาะรายการของตัวเองที่ยังไม่คืน
create function public.return_book(p_borrow_id integer) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.borrows set return_date = public.today()
  where borrow_id = p_borrow_id and member_id = public.my_member_id() and return_date is null;
  if not found then raise exception 'ไม่พบรายการยืมนี้ หรือคืนไปแล้ว'; end if;
end $$;

-- รายการยืมพร้อมชื่อหนังสือและผู้ยืม security_invoker ทำให้ใช้กฎ RLS ของคนที่เปิดดู
create view public.loans with (security_invoker = true) as
  select b.borrow_id, b.member_id, b.borrow_date, b.due_date, b.return_date,
         k.title, k.book_code, m.full_name, m.phone
  from public.borrows b
  join public.books k on k.book_id = b.book_id
  join public.members m on m.member_id = b.member_id;

-- ========== 3. สิทธิ์การเข้าถึง (RLS) ==========
alter table public.members    enable row level security;
alter table public.categories enable row level security;
alter table public.books      enable row level security;
alter table public.borrows    enable row level security;

create policy "สมาชิกเห็นข้อมูลตัวเอง ผู้ดูแลเห็นทุกคน" on public.members
  for select to authenticated using (user_id = (select auth.uid()) or (select public.is_admin()));
create policy "ทุกคนดูหมวดหมู่ได้" on public.categories
  for select to anon, authenticated using (true);
create policy "ทุกคนดูหนังสือได้" on public.books
  for select to anon, authenticated using (true);
create policy "ผู้ดูแลเพิ่มหนังสือได้" on public.books
  for insert to authenticated with check ((select public.is_admin()));
create policy "สมาชิกเห็นการยืมของตัวเอง ผู้ดูแลเห็นทั้งหมด" on public.borrows
  for select to authenticated using (member_id = (select public.my_member_id()) or (select public.is_admin()));

-- เริ่มจากปิดทั้งหมด แล้วเปิดเท่าที่หน้าเว็บใช้
revoke all on public.members, public.categories, public.books, public.borrows, public.loans from anon, authenticated;
grant select on public.categories, public.books to anon, authenticated;
grant select on public.members, public.borrows, public.loans to authenticated;
grant insert on public.books to authenticated;

revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function public.list_books() to anon, authenticated;
grant execute on function public.my_member_id(), public.is_admin(), public.borrow_book(integer), public.return_book(integer) to authenticated;

-- ========== 4. ข้อมูลตัวอย่าง ==========
-- สมาชิก 3 คนนี้ไม่มีบัญชีเข้าสู่ระบบ มีไว้ให้เห็นข้อมูลในตาราง
insert into public.members (email, full_name, phone, created_at) values
  ('somchai@example.com', 'สมชาย ใจดี',    '0811111111', public.today() - 40),
  ('suda@example.com',    'สุดา รักเรียน', '0822222222', public.today() - 35),
  ('anan@example.com',    'อนันต์ ตั้งใจ', '0833333333', public.today() - 30);

insert into public.categories (category_name) values ('คอมพิวเตอร์'), ('วรรณกรรม'), ('ความรู้ทั่วไป');

insert into public.books (book_code, title, author, publish_year, category_id)
select v.code, v.title, v.author, v.year, c.category_id
from (values
  (1, 'B001', 'พื้นฐานการเขียนเว็บแอปพลิเคชัน', 'ธนา วิทยากร',    2566, 'คอมพิวเตอร์'),
  (2, 'B002', 'ออกแบบฐานข้อมูลเชิงสัมพันธ์',    'ปรียา ข้อมูลดี', 2565, 'คอมพิวเตอร์'),
  (3, 'B003', 'เครือข่ายคอมพิวเตอร์เบื้องต้น',  'วิชัย สายแลน',   2564, 'คอมพิวเตอร์'),
  (4, 'B004', 'รวมเรื่องสั้นริมคลอง',           'มาลี เขียนงาม',  2560, 'วรรณกรรม'),
  (5, 'B005', 'รู้รอบเรื่องดาวและอวกาศ',        'กานต์ ฟ้ากว้าง', 2567, 'ความรู้ทั่วไป'),
  (6, 'B006', 'กลอนเก่าเล่าใหม่',               'มาลี เขียนงาม',  2562, 'วรรณกรรม')
) as v (n, code, title, author, year, category)
join public.categories c on c.category_name = v.category
order by v.n;

insert into public.borrows (member_id, book_id, borrow_date, due_date, return_date)
select m.member_id, k.book_id, public.today() - v.ago, public.today() - v.ago + 7, public.today() - v.back
from (values
  ('somchai@example.com', 'B001', 20, 15),
  ('suda@example.com',    'B004', 12, 6),
  ('anan@example.com',    'B003', 10, null::integer),
  ('suda@example.com',    'B002', 3,  null)
) as v (email, code, ago, back)
join public.members m on m.email = v.email
join public.books k on k.book_code = v.code;

commit;
