/**
 * db/schema.sql dosyasını DATABASE_URL'deki veritabanına uygular.
 * Kullanım: npm run db:migrate   (.env.local okunur)
 */
import { readFileSync } from 'node:fs';
import { neon } from '@neondatabase/serverless';

const url = process.env.DATABASE_URL;
if (!url) {
  console.error('DATABASE_URL tanımlı değil (.env.local).');
  process.exit(1);
}
const sql = neon(url);
const statements = readFileSync(new URL('../db/schema.sql', import.meta.url), 'utf8')
  .replace(/--.*$/gm, '')
  .split(';')
  .map((s) => s.trim())
  .filter(Boolean);

for (const s of statements) await sql.query(s);
console.log(`Şema uygulandı (${statements.length} ifade).`);
