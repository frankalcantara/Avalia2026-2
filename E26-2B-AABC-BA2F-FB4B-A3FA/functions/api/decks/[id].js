import { cleanText, json, readJson, validateJsonRequest } from "../../_utils/http.js";
import { readSession } from "../../_utils/session.js";

export async function onRequest(context) {
  const { request, env, params } = context;
  const session = await readSession(request, env);
  if (!session) return json({ ok: false, error: "unauthenticated" }, 401);
  if (!env.DB) return json({ ok: false, error: "database_unavailable" }, 503);
  const deckId = cleanText(params.id, 100);
  const deck = await env.DB.prepare(
    "SELECT id, name, category_id FROM decks WHERE id = ? AND user_id = ?"
  ).bind(deckId, session.userId).first();
  if (!deck) return json({ ok: false, error: "not_found" }, 404);

  if (request.method === "GET") {
    const result = await env.DB.prepare(
      "SELECT id, deck_id, category_id, front, back, created_at, last_reviewed_at, next_review_at, interval_days, ease_factor, review_count FROM cards WHERE deck_id = ? AND user_id = ? ORDER BY created_at ASC"
    ).bind(deckId, session.userId).all();
    return json({ ok: true, deck, cards: result.results || [] });
  }

  const csrfError = validateJsonRequest(request);
  if (csrfError) return json({ ok: false, error: csrfError }, 403);

  if (request.method === "PATCH" || request.method === "PUT") {
    const body = await readJson(request);
    if (!body) return json({ ok: false, error: "invalid_json" }, 400);
    const name = body.name === undefined ? deck.name : cleanText(body.name, 80);
    const categoryId = body.categoryId === undefined
      ? deck.category_id
      : cleanText(body.categoryId, 100);
    if (!name) return json({ ok: false, error: "name_required" }, 400);
    const category = await env.DB.prepare(
      "SELECT id FROM categories WHERE id = ? AND user_id = ?"
    ).bind(categoryId, session.userId).first();
    if (!category) return json({ ok: false, error: "category_not_found" }, 404);
    await env.DB.prepare(
      "UPDATE decks SET name = ?, category_id = ? WHERE id = ? AND user_id = ?"
    ).bind(name, categoryId, deckId, session.userId).run();
    return json({ ok: true, deck: { id: deckId, name, categoryId } });
  }

  if (request.method === "DELETE") {
    await env.DB.prepare(
      "DELETE FROM decks WHERE id = ? AND user_id = ?"
    ).bind(deckId, session.userId).run();
    return json({ ok: true, deletedDeckId: deckId });
  }

  return json({ ok: false, error: "method_not_allowed" }, 405);
}
