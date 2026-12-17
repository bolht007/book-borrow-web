-- โครงสร้างเดียวกับ schema.sql เขียนตามรูปแบบของ PostgreSQL สำหรับ Supabase
CREATE TABLE public.members (
  member_id     INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  username      VARCHAR(20)  NOT NULL CHECK (length(username) >= 4),
  password_hash CHAR(64)     NOT NULL CHECK (length(password_hash) = 64),
  password_salt CHAR(32)     NOT NULL CHECK (length(password_salt) = 32),
  full_name     VARCHAR(100) NOT NULL CHECK (full_name <> ''),
  phone         CHAR(10)     NOT NULL CHECK (length(phone) = 10),
  role          VARCHAR(6)   NOT NULL DEFAULT 'member' CHECK (role IN ('member', 'admin')),
  created_at    DATE         NOT NULL
);

CREATE TABLE public.categories (
  category_id   INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  category_name VARCHAR(50) NOT NULL UNIQUE CHECK (category_name <> '')
);

CREATE TABLE public.books (
  book_id      INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  category_id  INTEGER      NOT NULL REFERENCES public.categories(category_id),
  book_code    VARCHAR(13)  NOT NULL CHECK (book_code <> ''),
  title        VARCHAR(150) NOT NULL CHECK (title <> ''),
  author       VARCHAR(100) NOT NULL CHECK (author <> ''),
  publish_year INTEGER      NOT NULL CHECK (publish_year BETWEEN 2400 AND 2700)
);

CREATE TABLE public.borrows (
  borrow_id   INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  member_id   INTEGER NOT NULL REFERENCES public.members(member_id),
  book_id     INTEGER NOT NULL REFERENCES public.books(book_id),
  borrow_date DATE    NOT NULL,
  due_date    DATE    NOT NULL,
  return_date DATE
);

-- ห้ามซ้ำโดยไม่สนตัวพิมพ์เล็กใหญ่
CREATE UNIQUE INDEX ux_members_username ON public.members (lower(username));
CREATE UNIQUE INDEX ux_books_code ON public.books (lower(book_code));
-- หนังสือหนึ่งเล่มมีรายการที่ยังไม่คืนได้ครั้งละหนึ่งรายการ
CREATE UNIQUE INDEX ux_borrows_open ON public.borrows (book_id) WHERE return_date IS NULL;
CREATE INDEX ix_borrows_member ON public.borrows (member_id);
CREATE INDEX ix_books_category ON public.books (category_id);

-- ปิดไม่ให้อ่านหรือแก้ตารางผ่าน Data API ของ Supabase เข้าถึงได้ผ่านเซิร์ฟเวอร์ของเราเท่านั้น
ALTER TABLE public.members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.books ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.borrows ENABLE ROW LEVEL SECURITY;
