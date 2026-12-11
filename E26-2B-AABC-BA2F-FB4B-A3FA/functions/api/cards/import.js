import { cleanText, json, readJson, validateJsonRequest } from "../../_utils/http.js";
import { readSession } from "../../_utils/session.js";

export async function onRequestPost(context) {
  const { request, env } = context;
  const session = await readSession(request, env);
  if (!session) return json({ ok: false, error: "unauthenticated" }, 401);
  const csrfError = validateJsonRequest(request);
  if (csrfError) return json({ ok: false, error: csrfError }, 403);
  if (!env.DB) return json({ ok: false, error: "database_unavailable" }, 503);
  const body = await readJson(request);
  if (!body) return json({ ok: false, error: "invalid_json" }, 400);
  if (!Object.prototype.hasOwnProperty.call(body, "importFormat")) {
    return json({ ok: false, error: "import_format_required" }, 400);
  }
  if (!["txt", "pdf"].includes(body.importFormat)) {
    return json({ ok: false, error: "unsupported_import_format" }, 400);
  }
  const deckId = cleanText(body.deckId ?? body.deck_id, 100);
  if (!deckId) return json({ ok: false, error: "deck_required" }, 400);
  const deck = await env.DB.prepare(
    "SELECT id, category_id FROM decks WHERE id = ? AND user_id = ?"
  ).bind(deckId, session.userId).first();
  if (!deck) return json({ ok: false, error: "deck_not_found" }, 404);
  const items = Array.isArray(body.cards) ? body.cards.slice(0, 500) : [];
  const validItems = items.map((item) => ({
    front: cleanText(item && (item.front ?? item.question ?? item.pergunta), 1000),
    back: cleanText(item && (item.back ?? item.answer ?? item.resposta), 2000),
  })).filter((item) => item.front && item.back);
  if (!validItems.length) return json({ ok: false, error: "no_valid_cards" }, 400);
  await env.DB.batch(validItems.map((item) => env.DB.prepare(
    "INSERT INTO cards (id, user_id, category_id, deck_id, front, back, next_review_at) VALUES (?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)"
  ).bind(crypto.randomUUID(), session.userId, deck.category_id, deckId, item.front, item.back)));
  return json({ ok: true, imported: validItems.length }, 201);
}
