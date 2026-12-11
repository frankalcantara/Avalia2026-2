import { json } from "../../_utils/http.js";
import { readSession } from "../../_utils/session.js";

export async function onRequestGet(context) {
  const { request, env } = context;
  const session = await readSession(request, env);
  if (!session) return json({ ok: false, error: "unauthenticated" }, 401);
  if (!env.DB) return json({ ok: false, error: "database_unavailable" }, 503);
  const now = new Date().toISOString();
  const result = await env.DB.prepare(
    "SELECT * FROM cards WHERE user_id = ? AND next_review_at <= ? ORDER BY next_review_at ASC, created_at ASC"
  ).bind(session.userId, now).all();
  return json({ ok: true, cards: result.results || [], count: (result.results || []).length });
}
