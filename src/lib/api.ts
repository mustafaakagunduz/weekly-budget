/**
 * Sunucu API istemcisi ve cihazdaki oturum kaydı.
 *
 * Oturum (belirteç + kullanıcı adı) localStorage'da `SESSION_KEY` altında tutulur; böylece
 * kullanıcı bir kez girdikten sonra bu cihazda hatırlanır.
 */
import type { AppData } from '../types';

export const SESSION_KEY = 'kisisel-butce:session';

export interface Session {
  token: string;
  username: string;
}

/** Sunucunun döndürdüğü hata kodları (server/http.ts) + ağ hatası. */
export type ApiErrorCode = 'invalidUsername' | 'usernameTaken' | 'userNotFound' | 'unauthorized' | 'badRequest' | 'methodNotAllowed' | 'server' | 'network';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: ApiErrorCode,
  ) {
    super(code);
  }
}

export function loadSession(): Session | null {
  try {
    const raw = window.localStorage.getItem(SESSION_KEY);
    const s: unknown = raw ? JSON.parse(raw) : null;
    if (s && typeof s === 'object' && typeof (s as Session).token === 'string' && typeof (s as Session).username === 'string') return s as Session;
  } catch {
    // erişilemiyor / bozuk
  }
  return null;
}

export function storeSession(s: Session | null): void {
  try {
    if (s) window.localStorage.setItem(SESSION_KEY, JSON.stringify(s));
    else window.localStorage.removeItem(SESSION_KEY);
  } catch {
    // gizli mod vb.: oturum yalnızca bu sekmede yaşar
  }
}

async function request<T>(path: string, init: RequestInit & { token?: string } = {}): Promise<T> {
  const { token, ...rest } = init;
  const headers = new Headers(rest.headers);
  if (token) headers.set('authorization', `Bearer ${token}`);
  if (rest.body !== undefined) headers.set('content-type', 'application/json');
  let res: Response;
  try {
    res = await fetch(path, { ...rest, headers });
  } catch {
    throw new ApiError(0, 'network');
  }
  const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) throw new ApiError(res.status, (typeof body.error === 'string' ? body.error : 'server') as ApiErrorCode);
  return body as T;
}

export async function authenticate(action: 'register' | 'login', username: string): Promise<Session> {
  const r = await request<{ token: string; user: { username: string } }>('/api/auth', {
    method: 'POST',
    body: JSON.stringify({ action, username }),
  });
  return { token: r.token, username: r.user.username };
}

export async function logout(token: string): Promise<void> {
  await request('/api/auth', { method: 'DELETE', token }).catch(() => undefined);
}

export async function fetchBudget(token: string): Promise<AppData> {
  return (await request<{ data: AppData }>('/api/budget', { token })).data;
}

export async function saveBudget(token: string, data: AppData, opts: { keepalive?: boolean } = {}): Promise<void> {
  await request('/api/budget', { method: 'PUT', token, body: JSON.stringify({ data }), keepalive: opts.keepalive });
}
