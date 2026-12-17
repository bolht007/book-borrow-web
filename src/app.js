const express = require('express');
const session = require('express-session');
const { randomBytes } = require('node:crypto');
const path = require('node:path');
const { AppError, today, LOAN_DAYS } = require('./db');
const { registerForm, bookForm, loginForm } = require('./validate');

const MONTHS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
/** 2026-12-17 -> 17 ธ.ค. 2569 */
function thaiDate(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return `${d} ${MONTHS[m - 1]} ${y + 543}`;
}

function createApp(db) {
  const app = express();
  app.set('view engine', 'ejs');
  app.set('views', path.join(__dirname, '..', 'views'));
  app.disable('x-powered-by');
  if (process.env.RENDER) app.set('trust proxy', 1); // บน Render มี HTTPS อยู่หน้าเซิร์ฟเวอร์
  app.use(express.static(path.join(__dirname, '..', 'public')));
  app.use(express.urlencoded({ extended: false, limit: '20kb' }));
  app.use(session({
    name: db.name === 'SQLite' ? 'library.sid' : 'library.pg.sid', // เปิดสองแบบพร้อมกันได้
    secret: process.env.SESSION_SECRET || randomBytes(32).toString('hex'),
    resave: false,
    saveUninitialized: false,
    cookie: { httpOnly: true, sameSite: 'strict', secure: 'auto', maxAge: 2 * 60 * 60 * 1000 },
  }));

  // ค่าที่ทุกหน้าใช้ร่วมกัน
  app.use((req, res, next) => {
    Object.assign(res.locals, {
      user: req.session.user, flash: req.session.flash, path: req.path,
      thaiDate, today: today(), values: {}, errors: {}, formError: null,
    });
    delete req.session.flash;
    res.set('Cache-Control', 'no-store'); // กดย้อนกลับหลังออกจากระบบแล้วต้องไม่เห็นข้อมูลเดิม
    next();
  });

  const only = (role) => (req, res, next) => {
    if (req.session.user?.role === role) return next();
    req.session.flash = { type: 'warn', text: 'กรุณาเข้าสู่ระบบก่อน' };
    res.redirect(role === 'admin' ? '/admin/login' : '/login');
  };
  const member = only('member');
  const admin = only('admin');

  /** คนที่เข้าสู่ระบบอยู่แล้วไม่ต้องเห็นหน้าเข้าสู่ระบบหรือสมัครอีก */
  const guest = (req, res, next) => {
    const role = req.session.user?.role;
    if (!role) return next();
    res.redirect(role === 'admin' ? '/admin/borrowed' : '/books');
  };

  /** รหัสใน URL ต้องเป็นเลขจำนวนเต็ม อย่างอื่นให้เป็น 0 ซึ่งไม่มีในตาราง */
  const idOf = (req) => (/^\d{1,9}$/.test(req.params.id) ? Number(req.params.id) : 0);

  /** ตรวจฟอร์ม แล้วทำงาน ถ้าผิดให้แสดงฟอร์มเดิมพร้อมค่าที่กรอกและข้อความเตือน */
  const submit = (view, check, locals, action) => async (req, res, next) => {
    const { values, errors } = await check(req.body ?? {});
    const again = async (extra) => res.status(422).render(view, { ...await locals(), values, errors, ...extra });
    if (Object.keys(errors).length) return again();
    try {
      await action(req, res, values, next);
    } catch (e) {
      if (!(e instanceof AppError)) throw e;
      await again({ formError: e.message });
    }
  };
  const signIn = (role, home) => async (req, res, values, next) => {
    const user = await db.login(values.username, values.password, role);
    // เปลี่ยน session ID หลังเข้าสู่ระบบ ป้องกัน Session Fixation
    req.session.regenerate((err) => {
      if (err) return next(err);
      req.session.user = user;
      res.redirect(home);
    });
  };

  // ---------- หน้าหลักและบัญชี ----------
  app.get('/', async (req, res) => {
    const books = await db.books();
    res.render('home', { title: 'หน้าหลัก', books, free: books.filter((b) => !b.borrower_id).length, LOAN_DAYS });
  });

  const registerPage = () => ({ title: 'สมัครสมาชิก' });
  app.get('/register', guest, (req, res) => res.render('register', registerPage()));
  app.post('/register', submit('register', registerForm, registerPage, async (req, res, v) => {
    await db.addMember(v);
    req.session.flash = { type: 'ok', text: 'สมัครสมาชิกสำเร็จ เข้าสู่ระบบได้เลย' };
    res.redirect('/login');
  }));

  const loginPage = (isAdmin) => () => ({ title: isAdmin ? 'เข้าสู่ระบบผู้ดูแล' : 'เข้าสู่ระบบสมาชิก', isAdmin });
  app.get('/login', guest, (req, res) => res.render('login', loginPage(false)()));
  app.post('/login', submit('login', loginForm, loginPage(false), signIn('member', '/books')));
  app.get('/admin/login', guest, (req, res) => res.render('login', loginPage(true)()));
  app.post('/admin/login', submit('login', loginForm, loginPage(true), signIn('admin', '/admin/borrowed')));
  app.post('/logout', (req, res, next) => req.session.destroy((err) => (err ? next(err) : res.redirect('/'))));

  // ---------- สมาชิก ----------
  app.get('/books', async (req, res) => {
    const q = String(req.query.q ?? '').trim().slice(0, 100);
    res.render('books', { title: 'รายการหนังสือ', q, books: await db.books(q) });
  });
  app.get('/books/:id', async (req, res, next) => {
    const book = await db.book(idOf(req));
    if (!book) return next();
    res.render('borrow', { title: 'ยืมหนังสือ', book, due: today(LOAN_DAYS) });
  });
  app.post('/books/:id/borrow', member, async (req, res, next) => {
    const book = await db.book(idOf(req));
    if (!book) return next();
    try {
      const due = await db.borrow(req.session.user.id, book.book_id);
      req.session.flash = { type: 'ok', text: `ยืม "${book.title}" แล้ว กำหนดคืน ${thaiDate(due)}` };
      res.redirect('/loans');
    } catch (e) {
      if (!(e instanceof AppError)) throw e;
      req.session.flash = { type: 'warn', text: e.message };
      res.redirect(`/books/${book.book_id}`);
    }
  });
  app.get('/loans', member, async (req, res) =>
    res.render('loans', { title: 'คืนหนังสือ', loans: await db.openLoans(req.session.user.id) }));
  app.post('/loans/:id/return', member, async (req, res) => {
    try {
      await db.returnBook(req.session.user.id, idOf(req));
      req.session.flash = { type: 'ok', text: 'คืนหนังสือแล้ว' };
    } catch (e) {
      if (!(e instanceof AppError)) throw e;
      req.session.flash = { type: 'warn', text: e.message };
    }
    res.redirect('/loans');
  });
  app.get('/history', member, async (req, res) =>
    res.render('history', { title: 'ประวัติการยืมคืน', loans: await db.history(req.session.user.id) }));

  // ---------- ผู้ดูแลระบบ ----------
  app.get('/admin', admin, (req, res) => res.redirect('/admin/borrowed'));
  app.get('/admin/borrowed', admin, async (req, res) =>
    res.render('admin-borrowed', { title: 'หนังสือที่ถูกยืม', loans: await db.borrowed() }));
  app.get('/admin/members', admin, async (req, res) =>
    res.render('admin-members', { title: 'ข้อมูลสมาชิก', members: await db.members() }));
  const addPage = async () => ({ title: 'เพิ่มหนังสือ', categories: await db.categories() });
  app.get('/admin/books/new', admin, async (req, res) => res.render('admin-book-new', await addPage()));
  app.post('/admin/books', admin, submit('admin-book-new',
    async (body) => bookForm(body, await db.categories()), addPage, async (req, res, v) => {
      await db.addBook(v);
      req.session.flash = { type: 'ok', text: `เพิ่ม "${v.title}" แล้ว` };
      res.redirect('/books');
    }));

  app.use((req, res) => res.status(404).render('message', { title: 'ไม่พบหน้านี้', text: 'ลิงก์อาจผิดหรือข้อมูลถูกย้าย' }));
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    const status = err.status >= 400 && err.status < 500 ? err.status : 500;
    if (status === 500) console.error(err);
    res.status(status).render('message', { title: 'ระบบขัดข้อง', text: 'ทำรายการไม่สำเร็จ กรุณาลองใหม่' });
  });
  return app;
}

module.exports = { createApp, thaiDate };
