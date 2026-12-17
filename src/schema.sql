-- โครงสร้างฐานข้อมูล 4 ตาราง ตรงตาม ER Diagram
-- SQLite ไม่บังคับความกว้างของ VARCHAR(n) เอง จึงใช้ CHECK (length(...)) ช่วย
CREATE TABLE members (
  member_id     INTEGER PRIMARY KEY AUTOINCREMENT,
  username      VARCHAR(20)  NOT NULL UNIQUE COLLATE NOCASE CHECK (length(username) BETWEEN 4 AND 20),
  password_hash CHAR(64)     NOT NULL CHECK (length(password_hash) = 64),
  password_salt CHAR(32)     NOT NULL CHECK (length(password_salt) = 32),
  full_name     VARCHAR(100) NOT NULL CHECK (length(full_name) BETWEEN 1 AND 100),
  phone         CHAR(10)     NOT NULL CHECK (length(phone) = 10),
  role          VARCHAR(6)   NOT NULL DEFAULT 'member' CHECK (role IN ('member', 'admin')),
  created_at    DATE         NOT NULL
);

CREATE TABLE categories (
  category_id   INTEGER PRIMARY KEY AUTOINCREMENT,
  category_name VARCHAR(50) NOT NULL UNIQUE CHECK (length(category_name) BETWEEN 1 AND 50)
);

CREATE TABLE books (
  book_id      INTEGER PRIMARY KEY AUTOINCREMENT,
  category_id  INTEGER      NOT NULL REFERENCES categories(category_id),
  book_code    VARCHAR(13)  NOT NULL UNIQUE COLLATE NOCASE CHECK (length(book_code) BETWEEN 1 AND 13),
  title        VARCHAR(150) NOT NULL CHECK (length(title) BETWEEN 1 AND 150),
  author       VARCHAR(100) NOT NULL CHECK (length(author) BETWEEN 1 AND 100),
  publish_year INTEGER      NOT NULL CHECK (publish_year BETWEEN 2400 AND 2700)
);

CREATE TABLE borrows (
  borrow_id   INTEGER PRIMARY KEY AUTOINCREMENT,
  member_id   INTEGER NOT NULL REFERENCES members(member_id),
  book_id     INTEGER NOT NULL REFERENCES books(book_id),
  borrow_date DATE    NOT NULL,
  due_date    DATE    NOT NULL,
  return_date DATE
);

-- หนังสือหนึ่งเล่มมีรายการที่ยังไม่คืนได้ครั้งละหนึ่งรายการ จึงยืมซ้ำไม่ได้แม้กดพร้อมกัน
CREATE UNIQUE INDEX ux_borrows_open ON borrows(book_id) WHERE return_date IS NULL;
CREATE INDEX ix_borrows_member ON borrows(member_id);
