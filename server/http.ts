/** API hata kodları; istemci bunları `auth.errors.<kod>` çeviri anahtarlarına eşler. */
export type ApiErrorCode = 'invalidUsername' | 'usernameTaken' | 'userNotFound' | 'unauthorized' | 'badRequest' | 'methodNotAllowed' | 'server';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: ApiErrorCode,
  ) {
    super(code);
  }
}

export function json(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: { 'cache-control': 'no-store' } });
}

export async function readJson(request: Request): Promise<Record<string, unknown>> {
  try {
    const body: unknown = await request.json();
    if (body && typeof body === 'object' && !Array.isArray(body)) return body as Record<string, unknown>;
  } catch {
    // aşağıda
  }
  throw new ApiError(400, 'badRequest');
}

/** İşleyiciyi sarar: ApiError → ilgili durum kodu, diğer hatalar → 500 (ayrıntı günlüğe yazılır). */
export function handle(fn: (request: Request) => Promise<Response>): (request: Request) => Promise<Response> {
  return async (request) => {
    try {
      return await fn(request);
    } catch (e) {
      if (e instanceof ApiError) return json({ error: e.code }, e.status);
      console.error(e);
      return json({ error: 'server' }, 500);
    }
  };
}
