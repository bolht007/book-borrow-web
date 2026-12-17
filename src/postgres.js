// ตัวเชื่อม PostgreSQL ใช้กับ Supabase
const { Pool, types } = require('pg');
const fs = require('node:fs');
const path = require('node:path');

types.setTypeParser(types.builtins.DATE, (v) => v); // ให้วันที่เป็นข้อความ YYYY-MM-DD เหมือน SQLite
types.setTypeParser(types.builtins.INT8, Number); // ผลของ COUNT(*)

/** เปลี่ยน ? ตัวที่ 1, 2, 3 เป็น $1, $2, $3 ตามรูปแบบของ PostgreSQL */
const numbered = (sql) => {
  let n = 0;
  return sql.replace(/\?/g, () => `$${++n}`);
};

function connectPostgres(connectionString) {
  let url;
  try {
    url = new URL(connectionString);
  } catch {
    throw new Error('DATABASE_URL ไม่ถูกต้อง ให้คัดลอกใหม่จากปุ่ม Connect ใน Supabase');
  }
  if (/YOUR-PASSWORD/i.test(connectionString)) {
    throw new Error('DATABASE_URL ยังเป็น [YOUR-PASSWORD] อยู่ ให้แทนด้วยรหัสผ่านฐานข้อมูล');
  }
  url.searchParams.delete('sslmode'); // กำหนด SSL เองด้านล่าง
  const local = ['localhost', '127.0.0.1'].includes(url.hostname);
  // เข้ารหัสการเชื่อมต่อเสมอ ถ้าใส่ไฟล์ใบรับรองของ Supabase ใน DATABASE_CA จะตรวจตัวตนเซิร์ฟเวอร์ด้วย
  const ca = process.env.DATABASE_CA && fs.readFileSync(process.env.DATABASE_CA, 'utf8');
  const pool = new Pool({
    connectionString: url.href,
    ssl: local ? false : { ca: ca || undefined, rejectUnauthorized: Boolean(ca) },
    max: local ? 1 : 5,
    connectionTimeoutMillis: 15000,
  });
  // Supabase ตัดการเชื่อมต่อที่ไม่ได้ใช้ได้ ต้องรับเหตุการณ์นี้ไว้ ไม่อย่างนั้นโปรแกรมจะปิด
  pool.on('error', (e) => console.error('การเชื่อมต่อฐานข้อมูลหลุด:', e.message));
  const queryOn = (c) => async (sql, ...args) => (await c.query(numbered(sql), args)).rows;

  return {
    name: 'Supabase (PostgreSQL)',
    query: queryOn(pool),
    isDuplicate: (e) => e.code === '23505',
    async setup(seed) {
      const c = await pool.connect();
      try {
        await c.query('BEGIN');
        await c.query('SELECT pg_advisory_xact_lock(25690001)'); // กันสองเครื่องสร้างตารางพร้อมกัน
        const { rows } = await c.query("SELECT to_regclass('public.books') AS found");
        if (!rows[0].found) {
          await c.query(fs.readFileSync(path.join(__dirname, 'schema.postgres.sql'), 'utf8'));
          await seed(queryOn(c));
        }
        await c.query('COMMIT');
      } catch (e) {
        await c.query('ROLLBACK').catch(() => {});
        throw e;
      } finally {
        c.release();
      }
    },
    close: () => pool.end(),
  };
}

module.exports = { connectPostgres };
