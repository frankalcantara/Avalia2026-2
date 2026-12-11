import { cleanText, json, readJson, validateJsonRequest } from "../../_utils/http.js";
import { readSession } from "../../_utils/session.js";

export async function onRequest(context) {
  const { request, env, params } = context;
  const session = await readSession(request, env);
  if (!session) return json({ ok: false, error: "unauthenticated" }, 401);
  if (!env.DB) return json({ ok: false, error: "database_unavailable" }, 503);
  const categoryId = cleanText(params.id, 100);
  const owned = await env.DB.prepare(
    "SELECT id, name, color, icon FROM categories WHERE id = ? AND user_id = ?"
  ).bind(categoryId, session.userId).first();
  if (!owned) return json({ ok: false, error: "not_found" }, 404);

  const csrfError = validateJsonRequest(request);
  if (csrfError) return json({ ok: false, error: csrfError }, 403);

  if (request.method === "PUT" || request.method === "PATCH") {
    const body = await readJson(request);
    if (!body) return json({ ok: false, error: "invalid_json" }, 400);
    const name = body.name === undefined ? owned.name : cleanText(body.name, 40);
    const color = body.color === undefined ? owned.color : cleanText(body.color, 16);
    const icon = body.icon === undefined ? owned.icon : cleanText(body.icon, 24);
    if (!name) return json({ ok: false, error: "name_required" }, 400);
    if (!/^#[0-9A-Fa-f]{6}$/.test(color)) return json({ ok: false, error: "invalid_color" }, 400);
    if (!["book", "science", "language", "code", "history", "star"].includes(icon)) {
      return json({ ok: false, error: "invalid_icon" }, 400);
    }
    await env.DB.prepare(
      "UPDATE categories SET name = ?, color = ?, icon = ? WHERE id = ? AND user_id = ?"
    ).bind(name, color, icon, categoryId, session.userId).run();
    return json({ ok: true, category: { id: categoryId, name, color, icon } });
  }

  if (request.method === "DELETE") {
    const remaining = await env.DB.prepare(
      "SELECT id FROM categories WHERE user_id = ? AND id != ? ORDER BY created_at ASC LIMIT 1"
    ).bind(session.userId, categoryId).first();
    if (!remaining) {
      const count = await env.DB.prepare(
        "SELECT COUNT(*) AS total FROM decks WHERE category_id = ? AND user_id = ?"
      ).bind(categoryId, session.userId).first();
      if (Number(count?.total || 0) > 0) return json({ ok: false, error: "category_has_decks" }, 409);
    }
    if (remaining) {
      await env.DB.prepare(
        "UPDATE decks SET category_id = ? WHERE category_id = ? AND user_id = ?"
      ).bind(remaining.id, categoryId, session.userId).run();
    }
    await env.DB.prepare(
      "DELETE FROM categories WHERE id = ? AND user_id = ?"
    ).bind(categoryId, session.userId).run();
    return json({ ok: true, movedTo: remaining?.id || null });
  }

  return json({ ok: false, error: "method_not_allowed" }, 405);
}
