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
    name: 'library.sid',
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

  /** ตรวจฟอร์ม แล้วทำงาน ถ้าผิดให้แสดงฟอร์มเดิมพร้อมค่าที่กรอกและข้อความเตือน */
  const submit = (view, check, locals, action) => (req, res, next) => {
    const { values, errors } = check(req.body ?? {});
    const again = (extra) => res.status(422).render(view, { ...locals(), values, errors, ...extra });
    if (Object.keys(errors).length) return again();
    try {
      action(req, res, values, next);
    } catch (e) {
      if (!(e instanceof AppError)) throw e;
      again({ formError: e.message });
    }
  };
  const signIn = (role, home) => (req, res, values, next) => {
    const user = db.login(values.username, values.password, role);
    // เปลี่ยน session ID หลังเข้าสู่ระบบ ป้องกัน Session Fixation
    req.session.regenerate((err) => {
      if (err) return next(err);
      req.session.user = user;
      res.redirect(home);
    });
  };

  // ---------- หน้าหลักและบัญชี ----------
  app.get('/', (req, res) => {
    const books = db.books();
    res.render('home', { title: 'หน้าหลัก', books, free: books.filter((b) => !b.borrower_id).length, LOAN_DAYS });
  });

  const registerPage = () => ({ title: 'สมัครสมาชิก' });
  app.get('/register', guest, (req, res) => res.render('register', registerPage()));
  app.post('/register', submit('register', registerForm, registerPage, (req, res, v) => {
    db.addMember(v);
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
  app.get('/books', (req, res) => {
    const q = String(req.query.q ?? '').trim().slice(0, 100);
    res.render('books', { title: 'รายการหนังสือ', q, books: db.books(q) });
  });
  app.get('/books/:id', (req, res, next) => {
    const book = db.book(Number(req.params.id));
    if (!book) return next();
    res.render('borrow', { title: 'ยืมหนังสือ', book, due: today(LOAN_DAYS) });
  });
  app.post('/books/:id/borrow', member, (req, res, next) => {
    const book = db.book(Number(req.params.id));
    if (!book) return next();
    try {
      const due = db.borrow(req.session.user.id, book.book_id);
      req.session.flash = { type: 'ok', text: `ยืม "${book.title}" แล้ว กำหนดคืน ${thaiDate(due)}` };
      res.redirect('/loans');
    } catch (e) {
      if (!(e instanceof AppError)) throw e;
      req.session.flash = { type: 'warn', text: e.message };
      res.redirect(`/books/${book.book_id}`);
    }
  });
  app.get('/loans', member, (req, res) =>
    res.render('loans', { title: 'คืนหนังสือ', loans: db.openLoans(req.session.user.id) }));
  app.post('/loans/:id/return', member, (req, res) => {
    try {
      db.returnBook(req.session.user.id, Number(req.params.id));
      req.session.flash = { type: 'ok', text: 'คืนหนังสือแล้ว' };
    } catch (e) {
      if (!(e instanceof AppError)) throw e;
      req.session.flash = { type: 'warn', text: e.message };
    }
    res.redirect('/loans');
  });
  app.get('/history', member, (req, res) =>
    res.render('history', { title: 'ประวัติการยืมคืน', loans: db.history(req.session.user.id) }));

  // ---------- ผู้ดูแลระบบ ----------
  app.get('/admin', admin, (req, res) => res.redirect('/admin/borrowed'));
  app.get('/admin/borrowed', admin, (req, res) =>
    res.render('admin-borrowed', { title: 'หนังสือที่ถูกยืม', loans: db.borrowed() }));
  app.get('/admin/members', admin, (req, res) =>
    res.render('admin-members', { title: 'ข้อมูลสมาชิก', members: db.members() }));
  const addPage = () => ({ title: 'เพิ่มหนังสือ', categories: db.categories() });
  app.get('/admin/books/new', admin, (req, res) => res.render('admin-book-new', addPage()));
  app.post('/admin/books', admin, submit('admin-book-new',
    (body) => bookForm(body, db.categories()), addPage, (req, res, v) => {
      db.addBook(v);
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
