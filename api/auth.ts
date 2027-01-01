/**
 * POST   /api/auth  { action: 'register' | 'login', username }  → { token, user }
 * GET    /api/auth  (Bearer)                                      → { user }
 * DELETE /api/auth  (Bearer)                                      → { ok }  (çıkış)
 */
import { login, logout, register, requireUser } from '../server/auth.js';
import { ApiError, handle, json, readJson } from '../server/http.js';

export default {
  fetch: handle(async (request) => {
    switch (request.method) {
      case 'POST': {
        const body = await readJson(request);
        if (body.action === 'register') return json(await register(body.username), 201);
        if (body.action === 'login') return json(await login(body.username));
        throw new ApiError(400, 'badRequest');
      }
      case 'GET':
        return json({ user: await requireUser(request) });
      case 'DELETE':
        await logout(request);
        return json({ ok: true });
      default:
        throw new ApiError(405, 'methodNotAllowed');
    }
  }),
};
