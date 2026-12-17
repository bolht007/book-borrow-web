// คำสั่ง SQL ทั้งหมดอยู่ที่นี่ ใช้ได้ทั้ง SQLite และ Supabase
// ทุกคำสั่งใช้ ? แทนค่าที่ผู้ใช้กรอก เพื่อกัน SQL Injection
const { randomBytes, scryptSync, timingSafeEqual } = require('node:crypto');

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

function createStore(query, isDuplicate) {
  /** เพิ่มข้อมูลแล้วคืนรหัสใหม่ ถ้าซ้ำให้แจ้งด้วยข้อความที่ผู้ใช้เข้าใจ */
  async function insert(duplicateMessage, idColumn, sql, ...args) {
    try {
      const [row] = await query(`${sql} RETURNING ${idColumn} AS id`, ...args);
      return row.id;
    } catch (e) {
      if (isDuplicate(e)) throw new AppError(duplicateMessage);
      throw e;
    }
  }

  return {
    // ---------- สมาชิก ----------
    addMember({ username, password, fullName, phone, role = 'member', createdAt = today() }) {
      const salt = randomBytes(16).toString('hex');
      return insert('ชื่อผู้ใช้นี้มีคนใช้แล้ว', 'member_id',
        `INSERT INTO members (username, password_hash, password_salt, full_name, phone, role, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        username, hashPassword(password, salt), salt, fullName, phone, role, createdAt);
    },
    /** role แยกทางเข้าของสมาชิกกับผู้ดูแลออกจากกัน */
    async login(username, password, role) {
      const [m] = await query('SELECT * FROM members WHERE lower(username) = lower(?) AND role = ?', username, role);
      const ok = m && timingSafeEqual(
        Buffer.from(hashPassword(password, m.password_salt)), Buffer.from(m.password_hash));
      if (!ok) throw new AppError('ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง');
      return { id: m.member_id, name: m.full_name, role: m.role };
    },
    members: () => query(`
      SELECT m.member_id, m.username, m.full_name, m.phone, m.created_at, COUNT(b.borrow_id) AS open_loans
      FROM members m
      LEFT JOIN borrows b ON b.member_id = m.member_id AND b.return_date IS NULL
      WHERE m.role = 'member'
      GROUP BY m.member_id ORDER BY m.member_id`),

    // ---------- หนังสือ ----------
    categories: () => query('SELECT * FROM categories ORDER BY category_id'),
    addCategory: (name) => insert('หมวดหมู่นี้มีอยู่แล้ว', 'category_id',
      'INSERT INTO categories (category_name) VALUES (?)', name),
    books(q = '') {
      const like = `%${q.toLowerCase().replace(/[\\%_]/g, '\\$&')}%`;
      return query(`${BOOKS}
        WHERE lower(k.title) LIKE ? ESCAPE '\\' OR lower(k.author) LIKE ? ESCAPE '\\' OR lower(k.book_code) LIKE ? ESCAPE '\\'
        ORDER BY k.book_id DESC`, like, like, like);
    },
    book: async (id) => (await query(`${BOOKS} WHERE k.book_id = ?`, id))[0],
    addBook: ({ code, title, author, year, categoryId }) => insert('รหัสหนังสือนี้มีอยู่แล้ว', 'book_id',
      'INSERT INTO books (book_code, title, author, publish_year, category_id) VALUES (?, ?, ?, ?, ?)',
      code, title, author, year, categoryId),

    // ---------- ยืมและคืน ----------
    async borrow(memberId, bookId, borrowDate = today(), dueDate = today(LOAN_DAYS), returnDate = null) {
      await insert('หนังสือเล่มนี้ถูกยืมไปแล้ว', 'borrow_id',
        'INSERT INTO borrows (member_id, book_id, borrow_date, due_date, return_date) VALUES (?, ?, ?, ?, ?)',
        memberId, bookId, borrowDate, dueDate, returnDate);
      return dueDate;
    },
    async returnBook(memberId, borrowId) {
      const done = await query(`UPDATE borrows SET return_date = ?
        WHERE borrow_id = ? AND member_id = ? AND return_date IS NULL RETURNING borrow_id`, today(), borrowId, memberId);
      if (done.length === 0) throw new AppError('ไม่พบรายการยืมนี้ หรือคืนไปแล้ว');
    },
    openLoans: (memberId) => query(`${LOANS} WHERE b.member_id = ? AND b.return_date IS NULL ORDER BY b.due_date`, memberId),
    history: (memberId) => query(`${LOANS} WHERE b.member_id = ? ORDER BY b.borrow_id DESC`, memberId),
    borrowed: () => query(`${LOANS} WHERE b.return_date IS NULL ORDER BY b.due_date`),
  };
}

/** มี url ใช้ Supabase ไม่มีใช้ไฟล์ SQLite */
async function openDb({ url, file }) {
  const driver = url
    ? require('./postgres').connectPostgres(url)
    : require('./sqlite').connectSqlite(file);
  try {
    await driver.setup((query) => seed(createStore(query, driver.isDuplicate)));
  } catch (e) {
    await driver.close();
    throw e;
  }
  return { ...createStore(driver.query, driver.isDuplicate), name: driver.name, close: driver.close };
}

/** ข้อมูลตัวอย่าง เพิ่มให้เมื่อสร้างฐานข้อมูลครั้งแรก */
async function seed(store) {
  await store.addMember({ username: 'admin', password: 'admin1234', fullName: 'ผู้ดูแลห้องสมุด', phone: '0800000000', role: 'admin', createdAt: today(-60) });
  const m = [], c = [], b = [];
  for (const [username, fullName, phone, d] of [
    ['somchai', 'สมชาย ใจดี', '0811111111', -40],
    ['suda', 'สุดา รักเรียน', '0822222222', -35],
    ['anan', 'อนันต์ ตั้งใจ', '0833333333', -30],
  ]) m.push(await store.addMember({ username, password: 'test1234', fullName, phone, createdAt: today(d) }));
  for (const name of ['คอมพิวเตอร์', 'วรรณกรรม', 'ความรู้ทั่วไป']) c.push(await store.addCategory(name));
  for (const [code, title, author, year, cat] of [
    ['B001', 'พื้นฐานการเขียนเว็บแอปพลิเคชัน', 'ธนา วิทยากร', 2566, 0],
    ['B002', 'ออกแบบฐานข้อมูลเชิงสัมพันธ์', 'ปรียา ข้อมูลดี', 2565, 0],
    ['B003', 'เครือข่ายคอมพิวเตอร์เบื้องต้น', 'วิชัย สายแลน', 2564, 0],
    ['B004', 'รวมเรื่องสั้นริมคลอง', 'มาลี เขียนงาม', 2560, 1],
    ['B005', 'รู้รอบเรื่องดาวและอวกาศ', 'กานต์ ฟ้ากว้าง', 2567, 2],
    ['B006', 'กลอนเก่าเล่าใหม่', 'มาลี เขียนงาม', 2562, 1],
  ]) b.push(await store.addBook({ code, title, author, year, categoryId: c[cat] }));
  for (const [who, book, from, back] of [[0, 0, -20, -15], [1, 3, -12, -6], [2, 2, -10, null], [1, 1, -3, null]]) {
    await store.borrow(m[who], b[book], today(from), today(from + LOAN_DAYS), back === null ? null : today(back));
  }
}

module.exports = { openDb, today, AppError, LOAN_DAYS };
