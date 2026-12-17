// การทำงานของแต่ละหน้า ชื่อตรงกับ data-page ใน <body>

// ---------- ส่วนแสดงผลที่ใช้หลายหน้า ----------
/** ลายบนปก เลือกตามหมวดหมู่ (category_id หาร 5 เอาเศษ) */
const ART = [
  '<path d="M0 130 70 60 110 100 150 60 200 110M0 160 70 90 110 130 150 90 200 140"/>',
  '<path d="M30 120 80 50 140 90 180 30M80 50 60 10M140 90 120 145"/><g class="fill"><circle cx="30" cy="120" r="9"/><circle cx="80" cy="50" r="13"/><circle cx="140" cy="90" r="10"/><circle cx="180" cy="30" r="7"/><circle cx="60" cy="10" r="6"/><circle cx="120" cy="145" r="6"/></g>',
  '<path d="M0 60q25-24 50 0t50 0 50 0 50 0M0 90q25-24 50 0t50 0 50 0 50 0M0 120q25-24 50 0t50 0 50 0 50 0"/><circle class="fill" cx="150" cy="22" r="15"/>',
  '<circle cx="100" cy="80" r="34"/><circle cx="100" cy="80" r="66"/><circle class="fill" cx="100" cy="80" r="12"/><circle class="fill" cx="134" cy="80" r="6"/><circle class="fill" cx="53" cy="34" r="8"/>',
  '<path d="M20 150V80a30 30 0 0 1 60 0v70M120 150V80a30 30 0 0 1 60 0v70M0 150h200"/>',
];
const cover = (b) => `<span class="cover c${b.category_id % 5}" style="--k:${b.book_id % 3}" aria-hidden="true"><b>${esc(b.title)}</b>
  <svg viewBox="0 0 200 160">${ART[b.category_id % 5]}</svg><i>${esc(b.author)}</i></span>`;
/** ชั้นหนังสือหน้าแรก เล่มที่ถูกยืมแสดงเป็นช่องว่างพร้อมวันกำหนดคืน */
const shelf = (books) => `<ul class="shelf" aria-label="หนังสือบนชั้น">${books.map((b, i) => `
  <li style="--i:${i};--h:${[100, 86, 94, 80, 97][b.book_id % 5]}%"><a href="book.html?id=${b.book_id}" title="${esc(b.title)}"
    class="spine ${b.due_date ? 'out' : `c${b.category_id % 5}`}" style="--k:${b.book_id % 3}"
    aria-label="${esc(b.title)} ${b.due_date ? `ถูกยืม คืน ${thaiDate(b.due_date)}` : 'ว่าง'}"><span>${b.due_date ? `คืน ${thaiDate(b.due_date).slice(0, -5)}` : esc(b.title)}</span></a></li>`).join('')}</ul>`;
const status = (b) => (b.due_date ? '<span class="tag busy">ถูกยืม</span>' : '<span class="tag free">ว่าง</span>');
const bookList = (books) => `<ul class="books">${books.map((b) => `
  <li><a href="book.html?id=${b.book_id}">${cover(b)}
    <span class="info"><strong>${esc(b.title)}</strong><span class="muted">${esc(b.author)}</span>
    <span>${status(b)}${b.due_date ? ` <small>คืน ${thaiDate(b.due_date)}</small>` : ''}</span></span></a></li>`).join('')}</ul>`;
const dueDate = (l) => `${thaiDate(l.due_date)}${!l.return_date && l.due_date < today() ? ' <span class="tag busy">เกินกำหนด</span>' : ''}`;

/** ตาราง: columns = [[หัวคอลัมน์, ฟังก์ชันสร้าง HTML ของช่อง], ...] */
const table = (columns, rows) => `<table>
  <thead><tr>${columns.map(([head]) => `<th>${head}</th>`).join('')}</tr></thead>
  <tbody>${rows.map((row) => `<tr>${columns.map(([head, cell], i) =>
    `<td${i && head ? ` data-l="${head}"` : ''}>${i ? cell(row) : `<strong>${cell(row)}</strong>`}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
const empty = (html) => `<p class="empty">${html}</p>`;

// ---------- กฎตรวจฟอร์ม ----------
const required = (label, max) => (v) =>
  !v ? `กรุณากรอก${label}` : max && v.length > max ? `${label}ยาวได้ไม่เกิน ${max} ตัว` : '';
const emailRule = (v) => (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) && v.length <= 100 ? '' : 'กรอกอีเมลให้ถูกต้อง เช่น name@gmail.com');

/** เข้าสู่ระบบ ใช้ร่วมกันทั้งหน้าสมาชิกและผู้ดูแล */
function loginForm(role, home) {
  onSubmit({ email: emailRule, password: required('รหัสผ่าน') }, async ({ email, password }) => {
    await ask(db.auth.signInWithPassword({ email, password }));
    const user = await currentMember();
    if (user?.role === role) return go(home);
    await db.auth.signOut({ scope: 'local' });
    showFlash('warn', !user ? 'บัญชีนี้ไม่มีข้อมูลสมาชิก ให้สมัครใหม่'
      : role === 'admin' ? 'บัญชีนี้ไม่ใช่ผู้ดูแลระบบ' : 'บัญชีผู้ดูแล ให้เข้าสู่ระบบที่หน้าผู้ดูแล');
  });
}

const pages = {
  // ---------- ทุกคน ----------
  index: () => start(null, async () => {
    const books = await ask(db.rpc('list_books'));
    $('#total').textContent = books.length;
    $('#free').textContent = books.filter((b) => !b.due_date).length;
    $('#new-books').innerHTML = bookList(books.slice(0, 4));
    if (books.length) $('#shelf').innerHTML = shelf(books.slice(0, 8));
  }),

  books: () => start(null, async () => {
    const q = (new URLSearchParams(location.search).get('q') ?? '').trim();
    const word = q.toLowerCase();
    const books = (await ask(db.rpc('list_books')))
      .filter((b) => [b.title, b.author, b.book_code].some((text) => text.toLowerCase().includes(word)));
    $('#q').value = q;
    $('#result').innerHTML = (q ? `<p>พบ ${books.length} เล่มจากคำว่า "${esc(q)}" <a href="books.html">ดูทั้งหมด</a></p>` : '')
      + (books.length ? bookList(books) : empty('ไม่พบหนังสือที่ค้นหา ลองใช้คำที่สั้นลง'));
  }),

  book: () => start(null, async (user) => {
    const id = Number(new URLSearchParams(location.search).get('id'));
    const book = (await ask(db.rpc('list_books'))).find((b) => b.book_id === id);
    if (!book) {
      $('#detail').innerHTML = empty('ไม่พบหนังสือเล่มนี้ <a href="books.html">ดูหนังสือทั้งหมด</a>');
      return;
    }
    const canBorrow = user?.role === 'member' && !book.due_date;
    const row = (name, value) => `<dt>${name}</dt><dd>${esc(value)}</dd>`;
    const action = !user ? '<a class="button" href="login.html">เข้าสู่ระบบเพื่อยืม</a>'
      : user.role === 'admin' ? ''
      : book.is_mine ? '<a class="button" href="loans.html">คุณยืมเล่มนี้อยู่ ไปหน้าคืน</a>'
      : book.due_date ? '<button disabled>ถูกยืมไปแล้ว</button>'
      : '<button id="borrow">ยืนยันการยืม</button>';
    $('#detail').innerHTML = `<div class="detail">${cover(book)}<div>
      <h1>${esc(book.title)}</h1><p>${status(book)}</p>
      <dl>${row('ผู้แต่ง', book.author)}${row('รหัสหนังสือ', book.book_code)}${row('หมวดหมู่', book.category_name)}
        ${row('ปีที่พิมพ์', `พ.ศ. ${book.publish_year}`)}
        ${canBorrow ? row('ผู้ยืม', user.full_name) + row('วันที่ยืม', thaiDate(today())) + row('กำหนดคืน', thaiDate(today(7))) : ''}
        ${book.due_date ? row('กำหนดคืน', thaiDate(book.due_date)) : ''}</dl>${action}</div></div>`;
    $('#borrow')?.addEventListener('click', (e) => busy(e.target, async () => {
      const due = await ask(db.rpc('borrow_book', { p_book_id: id }));
      go('loans.html', 'ok', `ยืม "${book.title}" แล้ว กำหนดคืน ${thaiDate(due)}`);
    }));
  }),

  register: () => start('guest', () => onSubmit({
    full_name: required('ชื่อ นามสกุล', 100),
    phone: (v) => (/^0\d{9}$/.test(v) ? '' : 'กรอกเบอร์โทร 10 หลัก ขึ้นต้นด้วย 0'),
    email: emailRule,
    password: (v) => (v.length >= 8 && v.length <= 72 ? '' : 'รหัสผ่านต้องมี 8-72 ตัว'),
    confirm: (v, all) => (v && v === all.password ? '' : 'รหัสผ่านไม่ตรงกัน'),
  }, async ({ full_name, phone, email, password }) => {
    const { session } = await ask(db.auth.signUp({ email, password, options: { data: { full_name, phone } } }));
    if (session) return go('books.html', 'ok', 'สมัครสมาชิกสำเร็จ เลือกหนังสือที่จะยืมได้เลย');
    go('login.html', 'ok', 'สมัครแล้ว ให้เปิดอีเมลแล้วกดลิงก์ยืนยัน จากนั้นเข้าสู่ระบบ');
  })),
  login: () => start('guest', () => loginForm('member', 'books.html')),
  'admin-login': () => start('guest', () => loginForm('admin', 'admin-borrowed.html')),

  // ---------- สมาชิก ----------
  loans: () => start('member', async () => {
    const loans = await ask(db.from('loans').select('*').is('return_date', null).order('due_date'));
    $('#result').innerHTML = !loans.length ? empty('ไม่มีหนังสือที่ต้องคืน <a href="books.html">เลือกหนังสือที่จะยืม</a>') : table([
      ['หนังสือ', (l) => esc(l.title)],
      ['วันที่ยืม', (l) => thaiDate(l.borrow_date)],
      ['กำหนดคืน', dueDate],
      ['', (l) => `<button data-return="${l.borrow_id}" aria-label="คืน ${esc(l.title)}">คืนเล่มนี้</button>`],
    ], loans);
    for (const button of document.querySelectorAll('[data-return]')) {
      button.addEventListener('click', () => busy(button, async () => {
        await ask(db.rpc('return_book', { p_borrow_id: Number(button.dataset.return) }));
        go('loans.html', 'ok', 'คืนหนังสือแล้ว');
      }));
    }
  }),
  history: () => start('member', async () => {
    const loans = await ask(db.from('loans').select('*').order('borrow_id', { ascending: false }));
    $('#result').innerHTML = !loans.length ? empty('ยังไม่มีประวัติการยืม') : table([
      ['หนังสือ', (l) => esc(l.title)],
      ['วันที่ยืม', (l) => thaiDate(l.borrow_date)],
      ['กำหนดคืน', (l) => thaiDate(l.due_date)],
      ['วันที่คืน', (l) => (l.return_date ? `${thaiDate(l.return_date)} <span class="tag free">คืนแล้ว</span>` : '<span class="tag busy">ยังไม่คืน</span>')],
    ], loans);
  }),

  // ---------- ผู้ดูแลระบบ ----------
  'admin-borrowed': () => start('admin', async () => {
    const loans = await ask(db.from('loans').select('*').is('return_date', null).order('due_date'));
    $('#result').innerHTML = !loans.length ? empty('ไม่มีหนังสือที่ถูกยืมอยู่') : table([
      ['หนังสือ', (l) => esc(l.title)],
      ['ผู้ยืม', (l) => esc(l.full_name)],
      ['เบอร์โทร', (l) => esc(l.phone)],
      ['วันที่ยืม', (l) => thaiDate(l.borrow_date)],
      ['กำหนดคืน', dueDate],
    ], loans);
  }),
  'admin-members': () => start('admin', async () => {
    const [members, loans] = await Promise.all([
      ask(db.from('members').select('*').eq('role', 'member').order('member_id')),
      ask(db.from('loans').select('*').is('return_date', null)),
    ]);
    $('#result').innerHTML = table([
      ['ชื่อ นามสกุล', (m) => esc(m.full_name)],
      ['รหัส', (m) => m.member_id],
      ['อีเมล', (m) => esc(m.email)],
      ['เบอร์โทร', (m) => esc(m.phone)],
      ['วันที่สมัคร', (m) => thaiDate(m.created_at)],
      ['กำลังยืม', (m) => `${loans.filter((l) => l.member_id === m.member_id).length} เล่ม`],
    ], members);
  }),
  'admin-add-book': () => start('admin', async () => {
    const categories = await ask(db.from('categories').select('*').order('category_id'));
    $('#category_id').insertAdjacentHTML('beforeend',
      categories.map((c) => `<option value="${c.category_id}">${esc(c.category_name)}</option>`).join(''));
    const maxYear = Number(today().slice(0, 4)) + 543;
    onSubmit({
      book_code: required('รหัสหนังสือ', 13),
      title: required('ชื่อหนังสือ', 150),
      author: required('ชื่อผู้แต่ง', 100),
      publish_year: (v) => (/^\d{4}$/.test(v) && v >= 2400 && v <= maxYear ? '' : `กรอกปี พ.ศ. ระหว่าง 2400 ถึง ${maxYear}`),
      category_id: (v) => (v ? '' : 'กรุณาเลือกหมวดหมู่'),
    }, async (book) => {
      await ask(db.from('books').insert({ ...book, publish_year: Number(book.publish_year), category_id: Number(book.category_id) }));
      go('books.html', 'ok', `เพิ่ม "${book.title}" แล้ว`);
    });
  }),
};

pages[document.body.dataset.page]();
