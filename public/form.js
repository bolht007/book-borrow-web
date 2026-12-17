// เมื่อผู้ใช้แก้ช่องที่ผิด ให้เอาข้อความเตือนเดิมของช่องนั้นออก เซิร์ฟเวอร์จะตรวจใหม่ตอนกดส่ง
document.addEventListener('input', (e) => {
  if (!e.target.hasAttribute('aria-invalid')) return;
  e.target.removeAttribute('aria-invalid');
  e.target.removeAttribute('aria-describedby');
  document.getElementById(`${e.target.id}-error`)?.remove();
});
