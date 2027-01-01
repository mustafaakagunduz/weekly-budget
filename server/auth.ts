/**
 * Şifresiz, yalnızca kullanıcı adıyla kimlik doğrulama.
 *
 * Kayıt/giriş bir oturum belirteci döner; istemci bunu saklar ve her istekte
 * `Authorization: Bearer <belirteç>` olarak gönderir. Veritabanında belirtecin yalnızca özeti tutulur.
 * Not: şifre olmadığından kullanıcı adını bilen herkes o hesaba girebilir (bilinçli tercih).
 */
import { createHash, randomBytes } from 'node:crypto';
import { db } from './db.js';
import { ApiError } from './http.js';

export const USERNAME_PATTERN = /^[a-z0-9_.-]{3,30}$/;

export interface SessionUser {
  id: string;
  username: string;
}

export function normalizeUsername(raw: unknown): string {
  const name = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  if (!USERNAME_PATTERN.test(name)) throw new ApiError(400, 'invalidUsername');
  return name;
}

const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

async function createSession(userId: string): Promise<string> {
  const token = randomBytes(32).toString('base64url');
  await db().query('insert into sessions (token_hash, user_id) values ($1, $2)', [hashToken(token), userId]);
  return token;
}

export async function register(rawUsername: unknown): Promise<{ token: string; user: SessionUser }> {
  const username = normalizeUsername(rawUsername);
  const rows = await db().query('insert into users (username) values ($1) on conflict (username) do nothing returning id', [username]);
  const id = rows[0]?.id as string | undefined;
  if (!id) throw new ApiError(409, 'usernameTaken');
  return { token: await createSession(id), user: { id, username } };
}

export async function login(rawUsername: unknown): Promise<{ token: string; user: SessionUser }> {
  const username = normalizeUsername(rawUsername);
  const rows = await db().query('select id from users where username = $1', [username]);
  const id = rows[0]?.id as string | undefined;
  if (!id) throw new ApiError(404, 'userNotFound');
  return { token: await createSession(id), user: { id, username } };
}

function bearer(request: Request): string | null {
  const m = /^Bearer\s+(\S+)$/i.exec(request.headers.get('authorization') ?? '');
  return m?.[1] ?? null;
}

/** İsteğin oturumunu doğrular; geçersizse 401 fırlatır. */
export async function requireUser(request: Request): Promise<SessionUser> {
  const token = bearer(request);
  if (!token) throw new ApiError(401, 'unauthorized');
  const rows = await db().query(
    `with s as (update sessions set last_seen_at = now() where token_hash = $1 returning user_id)
     select u.id, u.username from s join users u on u.id = s.user_id`,
    [hashToken(token)],
  );
  const row = rows[0];
  if (!row) throw new ApiError(401, 'unauthorized');
  return { id: row.id as string, username: row.username as string };
}

export async function logout(request: Request): Promise<void> {
  const token = bearer(request);
  if (token) await db().query('delete from sessions where token_hash = $1', [hashToken(token)]);
}
