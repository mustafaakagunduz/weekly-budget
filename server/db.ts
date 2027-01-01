/**
 * Sunucu tarafı veritabanı erişimi (Neon serverless Postgres, HTTP üzerinden).
 * Yalnızca Vercel fonksiyonlarından (api/) ve geliştirme sunucusundan kullanılır; tarayıcıya girmez.
 */
import { neon } from '@neondatabase/serverless';
import type { NeonQueryFunction } from '@neondatabase/serverless';

let client: NeonQueryFunction<false, false> | null = null;

export function db(): NeonQueryFunction<false, false> {
  if (client) return client;
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL tanımlı değil.');
  client = neon(url);
  return client;
}
