// ที่เดียวที่ติดต่อกับฐานข้อมูล ทุกคำสั่งใช้ ? แทนค่าที่ผู้ใช้กรอก เพื่อกัน SQL Injection
const { DatabaseSync } = require('node:sqlite');
const { randomBytes, scryptSync, timingSafeEqual } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const LOAN_DAYS = 7;

/** ข้อผิดพลาดที่แสดงให้ผู้ใช้อ่านได้โดยตรง */
class AppError extends Error {}

/** วันที่ตามเวลาเครื่อง รูปแบบ YYYY-MM-DD เลื่อนไปข้างหน้าได้ด้วย addDays */
function today(addDays = 0) {
  const d = new Date();
  d.setDate(d.getDate() + addDays);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

const hashPassword = (password, salt) => scryptSync(password, salt, 32).toString('hex');

function openDb(file) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA foreign_keys = ON');

  // ดูจากตารางจริง ไม่ดูแค่ว่ามีไฟล์ เพราะไฟล์อาจว่างเปล่าถ้าโปรแกรมปิดระหว่างสร้าง
  const isNew = !db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'books'").get();

  const all = (sql, ...args) => db.prepare(sql).all(...args);
  const get = (sql, ...args) => db.prepare(sql).get(...args);
  const run = (sql, ...args) => db.prepare(sql).run(...args);

  /** แปลงข้อผิดพลาด "ข้อมูลซ้ำ" ของ SQLite เป็นข้อความที่ผู้ใช้เข้าใจ */
  function insertUnique(message, sql, ...args) {
    try {
      return Number(run(sql, ...args).lastInsertRowid);
    } catch (e) {
      if (e.errcode === 2067) throw new AppError(message);
      throw e;
    }
  }

  const BOOKS = `
    SELECT k.*, c.category_name, b.member_id AS borrower_id, b.due_date
    FROM books k
    JOIN categories c ON c.category_id = k.category_id
    LEFT JOIN borrows b ON b.book_id = k.book_id AND b.return_date IS NULL`;
  const LOANS = `
    SELECT b.*, k.title, k.book_code, m.full_name, m.phone
    FROM borrows b
    JOIN books k ON k.book_id = b.book_id
    JOIN members m ON m.member_id = b.member_id`;

  const store = {
    // ---------- สมาชิก ----------
    addMember({ username, password, fullName, phone, role = 'member', createdAt = today() }) {
      const salt = randomBytes(16).toString('hex');
      return insertUnique('ชื่อผู้ใช้นี้มีคนใช้แล้ว',
        `INSERT INTO members (username, password_hash, password_salt, full_name, phone, role, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        username, hashPassword(password, salt), salt, fullName, phone, role, createdAt);
    },
    /** role แยกทางเข้าของสมาชิกกับผู้ดูแลออกจากกัน */
    login(username, password, role) {
      const m = get('SELECT * FROM members WHERE username = ? AND role = ?', username, role);
      const ok = m && timingSafeEqual(
        Buffer.from(hashPassword(password, m.password_salt)), Buffer.from(m.password_hash));
      if (!ok) throw new AppError('ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง');
      return { id: m.member_id, name: m.full_name, role: m.role };
    },
    members: () => all(`
      SELECT m.member_id, m.username, m.full_name, m.phone, m.created_at, COUNT(b.borrow_id) AS open_loans
      FROM members m
      LEFT JOIN borrows b ON b.member_id = m.member_id AND b.return_date IS NULL
      WHERE m.role = 'member'
      GROUP BY m.member_id ORDER BY m.member_id`),

    // ---------- หนังสือ ----------
    categories: () => all('SELECT * FROM categories ORDER BY category_id'),
    books(q = '') {
      const like = `%${q.replace(/[\\%_]/g, '\\$&')}%`;
      return all(`${BOOKS}
        WHERE k.title LIKE ? ESCAPE '\\' OR k.author LIKE ? ESCAPE '\\' OR k.book_code LIKE ? ESCAPE '\\'
        ORDER BY k.book_id DESC`, like, like, like);
    },
    book: (id) => get(`${BOOKS} WHERE k.book_id = ?`, id),
    addBook: ({ code, title, author, year, categoryId }) => insertUnique('รหัสหนังสือนี้มีอยู่แล้ว',
      'INSERT INTO books (book_code, title, author, publish_year, category_id) VALUES (?, ?, ?, ?, ?)',
      code, title, author, year, categoryId),

    // ---------- ยืมและคืน ----------
    borrow(memberId, bookId) {
      const due = today(LOAN_DAYS);
      insertUnique('หนังสือเล่มนี้ถูกยืมไปแล้ว',
        'INSERT INTO borrows (member_id, book_id, borrow_date, due_date) VALUES (?, ?, ?, ?)',
        memberId, bookId, today(), due);
      return due;
    },
    returnBook(memberId, borrowId) {
      const r = run(`UPDATE borrows SET return_date = ?
        WHERE borrow_id = ? AND member_id = ? AND return_date IS NULL`, today(), borrowId, memberId);
      if (Number(r.changes) === 0) throw new AppError('ไม่พบรายการยืมนี้ หรือคืนไปแล้ว');
    },
    openLoans: (memberId) => all(`${LOANS} WHERE b.member_id = ? AND b.return_date IS NULL ORDER BY b.due_date`, memberId),
    history: (memberId) => all(`${LOANS} WHERE b.member_id = ? ORDER BY b.borrow_id DESC`, memberId),
    borrowed: () => all(`${LOANS} WHERE b.return_date IS NULL ORDER BY b.due_date`),
    close: () => db.close(),
  };

  if (isNew) {
    db.exec('BEGIN');
    db.exec(fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8'));
    seed(store, run);
    db.exec('COMMIT');
  }
  return store;
}

/** ข้อมูลตัวอย่าง เพิ่มให้เมื่อสร้างฐานข้อมูลครั้งแรก */
function seed(store, run) {
  store.addMember({ username: 'admin', password: 'admin1234', fullName: 'ผู้ดูแลห้องสมุด', phone: '0800000000', role: 'admin', createdAt: today(-60) });
  const m = [
    ['somchai', 'สมชาย ใจดี', '0811111111', -40],
    ['suda', 'สุดา รักเรียน', '0822222222', -35],
    ['anan', 'อนันต์ ตั้งใจ', '0833333333', -30],
  ].map(([username, fullName, phone, d]) =>
    store.addMember({ username, password: 'test1234', fullName, phone, createdAt: today(d) }));
  const c = ['คอมพิวเตอร์', 'วรรณกรรม', 'ความรู้ทั่วไป'].map((n) =>
    Number(run('INSERT INTO categories (category_name) VALUES (?)', n).lastInsertRowid));
  const b = [
    ['B001', 'พื้นฐานการเขียนเว็บแอปพลิเคชัน', 'ธนา วิทยากร', 2566, c[0]],
    ['B002', 'ออกแบบฐานข้อมูลเชิงสัมพันธ์', 'ปรียา ข้อมูลดี', 2565, c[0]],
    ['B003', 'เครือข่ายคอมพิวเตอร์เบื้องต้น', 'วิชัย สายแลน', 2564, c[0]],
    ['B004', 'รวมเรื่องสั้นริมคลอง', 'มาลี เขียนงาม', 2560, c[1]],
    ['B005', 'รู้รอบเรื่องดาวและอวกาศ', 'กานต์ ฟ้ากว้าง', 2567, c[2]],
    ['B006', 'กลอนเก่าเล่าใหม่', 'มาลี เขียนงาม', 2562, c[1]],
  ].map(([code, title, author, year, categoryId]) => store.addBook({ code, title, author, year, categoryId }));
  for (const [who, book, from, back] of [[0, 0, -20, -15], [1, 3, -12, -6], [2, 2, -10, null], [1, 1, -3, null]]) {
    run('INSERT INTO borrows (member_id, book_id, borrow_date, due_date, return_date) VALUES (?, ?, ?, ?, ?)',
      m[who], b[book], today(from), today(from + LOAN_DAYS), back === null ? null : today(back));
  }
}

module.exports = { openDb, today, AppError, LOAN_DAYS };
