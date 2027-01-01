/**
 * GET /api/budget (Bearer)              → { data: AppData }
 * PUT /api/budget (Bearer) { data }     → { ok, droppedItems }
 */
import { requireUser } from '../server/auth.js';
import { loadBudget, saveBudget } from '../server/budget.js';
import { ApiError, handle, json, readJson } from '../server/http.js';

export default {
  fetch: handle(async (request) => {
    const user = await requireUser(request);
    switch (request.method) {
      case 'GET':
        return json({ data: await loadBudget(user.id) });
      case 'PUT':
      case 'POST': {
        const body = await readJson(request);
        return json({ ok: true, ...(await saveBudget(user.id, body.data)) });
      }
      default:
        throw new ApiError(405, 'methodNotAllowed');
    }
  }),
};
