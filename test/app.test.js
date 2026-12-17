const { describe, test, before, after, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { PGlite } = require('@electric-sql/pglite');
const { PGLiteSocketServer } = require('@electric-sql/pglite-socket');
const { openDb, today } = require('../src/db');
const { createApp, thaiDate } = require('../src/app');

// ชุดทดสอบเดียวกันรันกับทั้งสองฐานข้อมูล PGlite คือ PostgreSQL ที่รันในเครื่อง ใช้แทน Supabase
let pg, pgServer;
const PG_URL = 'postgresql://postgres:postgres@127.0.0.1:54329/postgres';
before(async () => {
  pg = await PGlite.create();
  pgServer = new PGLiteSocketServer({ db: pg, port: 54329, host: '127.0.0.1', maxConnections: 20 });
  await pgServer.start();
});
after(async () => { await pgServer.stop(); await pg.close(); });

for (const [name, open, reopen] of [
  ['SQLite', () => openDb({ file: ':memory:' })],
  ['PostgreSQL', async () => {
    await pg.exec('DROP SCHEMA public CASCADE; CREATE SCHEMA public');
    return openDb({ url: PG_URL });
  }, () => openDb({ url: PG_URL })],
]) describe(name, () => {
  let db, server, base;
  beforeEach(async () => {
    db = await open();
    await new Promise((ok) => { server = createApp(db).listen(0, '127.0.0.1', ok); });
    base = `http://127.0.0.1:${server.address().port}`;
  });
  afterEach(async () => { server.closeAllConnections(); server.close(); await db.close(); });

  /** เบราว์เซอร์จำลองที่จำคุกกี้ได้ */
  function client() {
    let cookie = '';
    const send = async (path, body) => {
      const r = await fetch(base + path, {
        method: body ? 'POST' : 'GET', redirect: 'manual', headers: { cookie },
        body: body && new URLSearchParams(body),
      });
      const set = r.headers.get('set-cookie');
      if (set) cookie = set.split(';')[0];
      return { status: r.status, to: r.headers.get('location'), html: await r.text(), cookie };
    };
    return { get: (p) => send(p), post: (p, b = {}) => send(p, b) };
  }
  async function as(username, password = 'test1234', path = '/login') {
    const c = client();
    const r = await c.post(path, { username, password });
    assert.equal(r.status, 302);
    return c;
  }
  const bookId = async (code) => (await db.books(code))[0].book_id;

  test('หน้าหลักและรายการแสดงหนังสือครบพร้อมสถานะ', async () => {
    const c = client();
    assert.equal((await c.get('/')).status, 200);
    const { html } = await c.get('/books');
    for (const b of await db.books()) assert.ok(html.includes(b.title));
    assert.equal(html.match(/tag busy/g).length, 2);
    assert.equal(html.match(/tag free/g).length, 4);
  });

  test('ค้นหาได้ และเครื่องหมาย % ไม่ได้แปลว่าทุกเล่ม', async () => {
    const c = client();
    assert.match((await c.get('/books?q=' + encodeURIComponent('มาลี'))).html, /พบ 2 เล่ม/);
    assert.match((await c.get('/books?q=%25')).html, /ไม่พบหนังสือ/);
  });

  test('สมัครสมาชิก: ข้อมูลไม่ครบ ครบ และชื่อซ้ำ', async () => {
    const c = client();
    const bad = await c.post('/register', { fullName: 'มานี', phone: '12' });
    assert.equal(bad.status, 422);
    assert.match(bad.html, /เบอร์โทร 10 หลัก/);
    assert.match(bad.html, /value="มานี"/);
    const ok = { fullName: 'มานี ทดสอบ', phone: '0891234567', username: 'manee', password: 'pass1234', confirm: 'pass1234' };
    assert.equal((await c.post('/register', ok)).to, '/login');
    assert.match((await c.post('/register', { ...ok, username: 'MANEE' })).html, /มีคนใช้แล้ว/);
    await as('manee', 'pass1234');
  });

  test('เข้าสู่ระบบ: รหัสผิด ผิดสิทธิ์ และ SQL Injection เข้าไม่ได้', async () => {
    const c = client();
    for (const [path, username, password] of [
      ['/login', 'suda', 'wrong'], ['/admin/login', 'suda', 'test1234'], ['/login', 'admin', 'admin1234'],
      ['/admin/login', "' OR '1'='1", "' OR '1'='1"]]) {
      assert.match((await c.post(path, { username, password })).html, /ไม่ถูกต้อง/);
    }
  });

  test('ยืม คืน และประวัติบันทึกถูกต้อง', async () => {
    const c = await as('somchai');
    const id = await bookId('B005');
    assert.equal((await c.post(`/books/${id}/borrow`)).to, '/loans');
    assert.ok((await db.book(id)).borrower_id);
    const loan = (await db.openLoans((await db.book(id)).borrower_id))[0];
    assert.equal(loan.due_date, today(7));
    await c.post(`/loans/${loan.borrow_id}/return`);
    assert.equal((await db.book(id)).borrower_id, null);
    const { html } = await c.get('/history');
    assert.ok(html.includes('รู้รอบเรื่องดาวและอวกาศ') && html.includes(thaiDate(today())));
  });

  test('หนังสือที่ถูกยืมแล้ว ยืมซ้ำไม่ได้ แม้กดพร้อมกัน', async () => {
    const [a, b] = [await as('somchai'), await as('suda')];
    const id = await bookId('B005');
    const before = (await db.borrowed()).length;
    const to = (await Promise.all([a.post(`/books/${id}/borrow`), b.post(`/books/${id}/borrow`)])).map((r) => r.to).sort();
    assert.deepEqual(to, [`/books/${id}`, '/loans']);
    assert.equal((await db.borrowed()).length, before + 1);
  });

  test('คืนหนังสือแทนคนอื่นไม่ได้', async () => {
    const c = await as('somchai');
    const other = (await db.borrowed())[0];
    await c.post(`/loans/${other.borrow_id}/return`);
    assert.equal((await db.borrowed()).length, 2);
  });

  test('หน้าที่ต้องมีสิทธิ์เข้าโดยตรงไม่ได้', async () => {
    const guest = client(), m = await as('suda');
    for (const p of ['/loans', '/history']) assert.equal((await guest.get(p)).to, '/login');
    for (const p of ['/admin/borrowed', '/admin/members', '/admin/books/new']) {
      assert.equal((await guest.get(p)).to, '/admin/login');
      assert.equal((await m.get(p)).to, '/admin/login');
    }
    assert.equal((await m.post('/admin/books', { code: 'X' })).to, '/admin/login');
  });

  test('ผู้ดูแล: ดูสมาชิก หนังสือที่ถูกยืม และเพิ่มหนังสือ', async () => {
    const c = await as('admin', 'admin1234', '/admin/login');
    assert.match((await c.get('/admin/members')).html, /สมชาย ใจดี/);
    assert.match((await c.get('/admin/borrowed')).html, /เกินกำหนด/);
    assert.match((await c.post('/admin/books', { code: 'B100' })).html, /กรุณาเลือกหมวดหมู่/);
    const book = { code: 'B100', title: '<script>alert(1)</script>', author: 'ผู้แต่ง', year: '2567', categoryId: '1' };
    assert.equal((await c.post('/admin/books', book)).to, '/books');
    assert.ok(!(await c.get('/books')).html.includes('<script>')); // กัน XSS
    assert.match((await c.post('/admin/books', book)).html, /มีอยู่แล้ว/);
  });

  test('ออกจากระบบแล้วเข้าหน้าสมาชิกไม่ได้ และเปลี่ยน session ID ตอนเข้าสู่ระบบ', async () => {
    const c = client();
    await c.get('/loans');
    const before = (await c.get('/login')).cookie;
    const after = (await c.post('/login', { username: 'suda', password: 'test1234' })).cookie;
    assert.notEqual(before, after);
    await c.post('/logout');
    assert.equal((await c.get('/loans')).to, '/login');
  });

  test('หน้าที่ไม่มีอยู่ตอบ 404', async () => {
    for (const p of ['/nope', '/books/9999', '/books/abc', '/books/1.5', '/books/99999999999']) assert.equal((await client().get(p)).status, 404);
  });

  test('ปีที่พิมพ์รับเฉพาะตัวเลข 4 หลัก', async () => {
    const c = await as('admin', 'admin1234', '/admin/login');
    for (const year of ['2.5e3', '2567.0', '0x9C4']) {
      const r = await c.post('/admin/books', { code: 'Y1', title: 'ทดสอบปี', author: 'ผู้แต่ง', year, categoryId: '1' });
      assert.equal(r.status, 422, year);
    }
  });

  test('เข้าสู่ระบบแล้ว หน้าเข้าสู่ระบบและสมัครสมาชิกพาไปหน้าของตัวเอง', async () => {
    const c = await as('suda');
    for (const p of ['/login', '/register']) assert.equal((await c.get(p)).to, '/books');
  });

  test('เปิดซ้ำแล้วข้อมูลเดิมยังอยู่ ไม่เพิ่มข้อมูลตัวอย่างซ้ำ', async () => {
    if (!reopen) return;
    await db.addBook({ code: 'KEEP', title: 'ต้องยังอยู่', author: 'ผู้แต่ง', year: 2567, categoryId: 1 });
    await db.close();
    db = await reopen();
    assert.equal((await db.books()).length, 7);
  });
});

test('ไฟล์ฐานข้อมูลว่างเปล่า (สร้างค้างไว้) ระบบสร้างตารางให้ใหม่', async () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'library-')), 'library.db');
  fs.writeFileSync(file, '');
  const d = await openDb({ file });
  try { assert.equal((await d.books()).length, 6); } finally { await d.close(); }
});

test('ตารางบน PostgreSQL ปิดการเข้าถึงผ่าน Data API ด้วย RLS ทุกตาราง', async () => {
  const { rows } = await pg.query("SELECT relname, relrowsecurity FROM pg_class WHERE relkind = 'r' AND relnamespace = 'public'::regnamespace");
  assert.equal(rows.length, 4);
  assert.ok(rows.every((r) => r.relrowsecurity));
});

test('DATABASE_URL ที่ยังไม่ใส่รหัสผ่าน แจ้งให้แก้', async () => {
  await assert.rejects(openDb({ url: 'postgresql://postgres.x:[YOUR-PASSWORD]@example.com:5432/postgres' }), /YOUR-PASSWORD/);
});
