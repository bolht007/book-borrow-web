// ส่วนที่ทุกหน้าใช้ร่วมกัน: เชื่อมต่อ Supabase, เมนู, ข้อความแจ้ง, ฟอร์ม
const db = supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
const main = document.querySelector('main');
const $ = (selector) => document.querySelector(selector);

/** แปลงอักขระพิเศษก่อนใส่ใน HTML เพื่อกัน XSS ต้องใช้กับข้อมูลจากผู้ใช้ทุกครั้ง */
const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const MONTHS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
/** 2026-12-17 -> 17 ธ.ค. 2569 */
function thaiDate(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return `${d} ${MONTHS[m - 1]} ${y + 543}`;
}
/** วันที่ตามเวลาไทย รูปแบบ YYYY-MM-DD */
function today(addDays = 0) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok' }).format(Date.now() + addDays * 86400000);
}

// ---------- ข้อผิดพลาด ----------
const MESSAGES = {
  invalid_credentials: 'อีเมลหรือรหัสผ่านไม่ถูกต้อง',
  email_not_confirmed: 'ยังไม่ได้ยืนยันอีเมล ให้เปิดอีเมลแล้วกดลิงก์ยืนยันก่อน',
  user_already_exists: 'อีเมลนี้มีคนใช้แล้ว',
  email_exists: 'อีเมลนี้มีคนใช้แล้ว',
  email_address_invalid: 'ใช้อีเมลนี้ไม่ได้ ลองใช้อีเมลอื่น',
  weak_password: 'รหัสผ่านเดาง่ายเกินไป',
  over_email_send_rate_limit: 'สมัครถี่เกินไป รอสักพักแล้วลองใหม่',
  over_request_rate_limit: 'ลองถี่เกินไป รอสักพักแล้วลองใหม่',
  23505: 'รหัสหนังสือนี้มีอยู่แล้ว',
  42501: 'คุณไม่มีสิทธิ์ทำรายการนี้',
  PGRST202: 'ยังไม่ได้สร้างฐานข้อมูล ให้รัน supabase/setup.sql ก่อน',
  PGRST205: 'ยังไม่ได้สร้างฐานข้อมูล ให้รัน supabase/setup.sql ก่อน',
};
function explain(error) {
  if (error.code === 'P0001') return error.message; // ข้อความจากฟังก์ชันใน setup.sql
  if (MESSAGES[error.code]) return MESSAGES[error.code];
  console.error(error);
  if (/fetch|network/i.test(error.message)) return 'เชื่อมต่อฐานข้อมูลไม่ได้ ตรวจอินเทอร์เน็ตแล้วลองใหม่';
  return 'ทำรายการไม่สำเร็จ กรุณาลองใหม่';
}
/** รอผลจาก Supabase คืนเฉพาะข้อมูล ถ้าผิดพลาดให้หยุดแล้วแจ้งผู้ใช้ */
async function ask(query) {
  const { data, error } = await query;
  if (error) throw error;
  return data;
}

// ---------- ข้อความแจ้ง ----------
function showFlash(type, text) {
  $('#flash')?.remove();
  const box = document.createElement('div');
  box.id = 'flash';
  box.className = 'wrap';
  box.innerHTML = `<p class="flash ${type}" role="${type === 'ok' ? 'status' : 'alert'}">${esc(text)}</p>`;
  main.prepend(box);
}
/** ไปหน้าอื่นพร้อมข้อความที่จะแสดงในหน้านั้น */
function go(page, type, text) {
  if (text) sessionStorage.setItem('flash', JSON.stringify({ type, text }));
  location.href = page;
}

// ---------- ผู้ใช้และเมนู ----------
/** ข้อมูลสมาชิกของคนที่เข้าสู่ระบบอยู่ ถ้าไม่ได้เข้าสู่ระบบได้ null */
async function currentMember() {
  const { data: { session } } = await db.auth.getSession();
  if (!session) return null;
  return ask(db.from('members').select('*').eq('user_id', session.user.id).maybeSingle());
}
async function logout(page = 'index.html', type, text) {
  await db.auth.signOut({ scope: 'local' });
  go(page, type, text);
}
function drawHeader(user) {
  const menu = user?.role === 'admin'
    ? [['admin-borrowed.html', 'ถูกยืม'], ['admin-members.html', 'สมาชิก'], ['books.html', 'หนังสือ'], ['admin-add-book.html', 'เพิ่มหนังสือ']]
    : user ? [['books.html', 'หนังสือ'], ['loans.html', 'คืนหนังสือ'], ['history.html', 'ประวัติ']]
    : [['index.html', 'หน้าหลัก'], ['books.html', 'หนังสือ']];
  const here = `${document.body.dataset.page}.html`;
  $('header').innerHTML = `<div class="wrap">
    <a class="brand" href="index.html"><img src="icon.svg" alt="" width="28" height="28">ห้องสมุดวิทยาลัย</a>
    <nav class="nav" aria-label="เมนูหลัก">${menu.map(([href, label]) =>
      `<a href="${href}"${href === here ? ' aria-current="page"' : ''}>${label}</a>`).join('')}</nav>
    <div class="account">${user
      ? `<span class="who">${esc(user.full_name)}</span><button class="link" id="logout">ออกจากระบบ</button>`
      : '<a href="login.html">เข้าสู่ระบบ</a><a class="join-link" href="register.html">สมัครสมาชิก</a>'}</div></div>`;
  $('#logout')?.addEventListener('click', () => logout());
  $('footer').innerHTML = `<div class="wrap"><p>ห้องสมุดวิทยาลัย</p>${user ? '' : '<a href="admin-login.html">เข้าสู่ระบบผู้ดูแล</a>'}</div>`;
}

// ---------- ฟอร์ม ----------
function setError(input, message) {
  clearError(input);
  input.setAttribute('aria-invalid', 'true');
  input.setAttribute('aria-describedby', `${input.id}-error`);
  input.insertAdjacentHTML('afterend', `<p class="error" id="${input.id}-error">${esc(message)}</p>`);
}
function clearError(input) {
  input.removeAttribute('aria-invalid');
  input.removeAttribute('aria-describedby');
  document.getElementById(`${input.id}-error`)?.remove();
}
/**
 * ตรวจข้อมูลด้วย rules แล้วเรียก save
 * rules เช่น { title: (value, all) => value ? '' : 'กรุณากรอกชื่อ' } คืนข้อความว่างเมื่อถูกต้อง
 */
function onSubmit(rules, save) {
  const form = $('form.form');
  form.addEventListener('input', (e) => clearError(e.target));
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const values = {};
    for (const name of Object.keys(rules)) {
      const input = form.elements[name];
      values[name] = input.type === 'password' ? input.value : input.value.trim();
    }
    let firstWrong;
    for (const [name, check] of Object.entries(rules)) {
      const input = form.elements[name];
      const message = check(values[name], values);
      clearError(input);
      if (message) {
        setError(input, message);
        firstWrong ??= input;
      }
    }
    if (firstWrong) return firstWrong.focus();
    await busy(form.querySelector('button'), () => save(values));
  });
}
/** กันกดปุ่มซ้ำระหว่างรอ และแจ้งเมื่อผิดพลาด */
async function busy(button, work) {
  if (button.getAttribute('aria-busy') === 'true') return;
  button.setAttribute('aria-busy', 'true');
  try {
    await work();
  } catch (error) {
    showFlash('warn', explain(error));
    scrollTo(0, 0);
  } finally {
    button.removeAttribute('aria-busy');
  }
}

// ---------- เริ่มทำงานของแต่ละหน้า ----------
/**
 * need: 'member' หรือ 'admin' = ต้องเข้าสู่ระบบด้วยสิทธิ์นั้น, 'guest' = เฉพาะคนที่ยังไม่เข้าสู่ระบบ
 * เป็นการอำนวยความสะดวกเท่านั้น การกันข้อมูลจริงอยู่ที่ RLS ในฐานข้อมูล
 */
async function start(need, draw) {
  drawHeader(null);
  try {
    const user = await currentMember();
    drawHeader(user);
    if (need === 'guest' && user) return go(user.role === 'admin' ? 'admin-borrowed.html' : 'books.html');
    if ((need === 'member' || need === 'admin') && user?.role !== need) {
      return go(need === 'admin' ? 'admin-login.html' : 'login.html', 'warn',
        user ? 'บัญชีนี้ไม่มีสิทธิ์เปิดหน้านั้น' : 'กรุณาเข้าสู่ระบบก่อน');
    }
    await draw(user);
    main.hidden = false;
    // ลบข้อความเมื่อได้แสดงแล้วเท่านั้น เพราะบางครั้งถูกส่งต่อหลายหน้าก่อนถึงหน้าที่แสดง
    const saved = sessionStorage.getItem('flash');
    if (saved) {
      sessionStorage.removeItem('flash');
      const { type, text } = JSON.parse(saved);
      showFlash(type, text);
    }
  } catch (error) {
    main.hidden = false;
    showFlash('warn', explain(error));
  }
}
// กดย้อนกลับหลังออกจากระบบ ต้องตรวจสิทธิ์ใหม่ ไม่ใช้หน้าที่เบราว์เซอร์จำไว้
addEventListener('pageshow', (e) => { if (e.persisted) location.reload(); });
