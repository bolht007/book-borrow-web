// ตรวจข้อมูลที่ฝั่งเซิร์ฟเวอร์เสมอ เพราะการตรวจในเบราว์เซอร์ข้ามได้
const text = (v) => (typeof v === 'string' ? v : '').trim();

function registerForm(body) {
  const values = {
    fullName: text(body.fullName), phone: text(body.phone), username: text(body.username),
    password: typeof body.password === 'string' ? body.password : '',
  };
  const errors = {};
  if (!values.fullName) errors.fullName = 'กรุณากรอกชื่อ นามสกุล';
  else if (values.fullName.length > 100) errors.fullName = 'ชื่อยาวได้ไม่เกิน 100 ตัว';
  if (!/^0\d{9}$/.test(values.phone)) errors.phone = 'กรอกเบอร์โทร 10 หลัก ขึ้นต้นด้วย 0';
  if (!/^\w{4,20}$/.test(values.username)) errors.username = 'ใช้ a-z, 0-9 หรือ _ จำนวน 4-20 ตัว';
  if (values.password.length < 8 || values.password.length > 72) errors.password = 'รหัสผ่านต้องมี 8-72 ตัว';
  else if (values.password !== body.confirm) errors.confirm = 'รหัสผ่านไม่ตรงกัน';
  return { values, errors };
}

function loginForm(body) {
  const values = { username: text(body.username), password: typeof body.password === 'string' ? body.password.slice(0, 72) : '' };
  const errors = {};
  if (!values.username) errors.username = 'กรุณากรอกชื่อผู้ใช้';
  if (!values.password) errors.password = 'กรุณากรอกรหัสผ่าน';
  return { values, errors };
}

function bookForm(body, categories) {
  const maxYear = new Date().getFullYear() + 543;
  const values = {
    code: text(body.code), title: text(body.title), author: text(body.author),
    year: /^\d{4}$/.test(text(body.year)) ? Number(text(body.year)) : text(body.year), categoryId: Number(text(body.categoryId)),
  };
  const errors = {};
  for (const [key, label, max] of [['code', 'รหัสหนังสือ', 13], ['title', 'ชื่อหนังสือ', 150], ['author', 'ชื่อผู้แต่ง', 100]]) {
    if (!values[key]) errors[key] = `กรุณากรอก${label}`;
    else if (values[key].length > max) errors[key] = `${label}ยาวได้ไม่เกิน ${max} ตัว`;
  }
  if (!Number.isInteger(values.year) || values.year < 2400 || values.year > maxYear) {
    errors.year = `กรอกปี พ.ศ. ระหว่าง 2400 ถึง ${maxYear}`;
  }
  if (!categories.some((c) => c.category_id === values.categoryId)) errors.categoryId = 'กรุณาเลือกหมวดหมู่';
  return { values, errors };
}

module.exports = { registerForm, loginForm, bookForm };
