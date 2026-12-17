// ตัวเชื่อม SQLite: ข้อมูลอยู่ในไฟล์เดียวในเครื่อง
const { DatabaseSync } = require('node:sqlite');
const fs = require('node:fs');
const path = require('node:path');

function connectSqlite(file) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA foreign_keys = ON');
  const query = async (sql, ...args) => db.prepare(sql).all(...args);
  return {
    name: 'SQLite',
    query,
    isDuplicate: (e) => e.errcode === 2067,
    /** สร้างตารางและข้อมูลตัวอย่างเมื่อยังไม่มีตาราง ถ้าพลาดกลางทางให้ยกเลิกทั้งหมด */
    async setup(seed) {
      // ดูจากตารางจริง ไม่ดูแค่ว่ามีไฟล์ เพราะไฟล์อาจว่างเปล่าถ้าโปรแกรมปิดระหว่างสร้าง
      if (db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'books'").get()) return;
      db.exec('BEGIN');
      try {
        db.exec(fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8'));
        await seed(query);
        db.exec('COMMIT');
      } catch (e) {
        db.exec('ROLLBACK');
        throw e;
      }
    },
    close: async () => db.close(),
  };
}

module.exports = { connectSqlite };
