import { cleanText, json, readJson, validateJsonRequest } from "../../_utils/http.js";
import { readSession } from "../../_utils/session.js";

export async function onRequest(context) {
  const { request, env } = context;
  const session = await readSession(request, env);
  if (!session) return json({ ok: false, error: "unauthenticated" }, 401);
  if (!env.DB) return json({ ok: false, error: "database_unavailable" }, 503);

  if (request.method === "GET") {
    const result = await env.DB.prepare(
      "SELECT id, name, color, icon, created_at FROM categories WHERE user_id = ? ORDER BY created_at ASC"
    ).bind(session.userId).all();
    return json({ ok: true, categories: result.results || [] });
  }

  if (request.method === "POST") {
    const csrfError = validateJsonRequest(request);
    if (csrfError) return json({ ok: false, error: csrfError }, 403);
    const body = await readJson(request);
    if (!body) return json({ ok: false, error: "invalid_json" }, 400);
    const name = cleanText(body.name, 40);
    const color = cleanText(body.color, 16);
    const icon = cleanText(body.icon, 24);
    if (!name) return json({ ok: false, error: "name_required" }, 400);
    if (!/^#[0-9A-Fa-f]{6}$/.test(color)) return json({ ok: false, error: "invalid_color" }, 400);
    if (!["book", "science", "language", "code", "history", "star"].includes(icon)) {
      return json({ ok: false, error: "invalid_icon" }, 400);
    }
    const id = crypto.randomUUID();
    await env.DB.prepare(
      "INSERT INTO categories (id, user_id, name, color, icon) VALUES (?, ?, ?, ?, ?)"
    ).bind(id, session.userId, name, color, icon).run();
    return json({ ok: true, category: { id, name, color, icon } }, 201);
  }

  return json({ ok: false, error: "method_not_allowed" }, 405);
}
