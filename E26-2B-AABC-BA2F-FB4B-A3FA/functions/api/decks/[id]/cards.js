import { cleanText, json, readJson, validateJsonRequest } from "../../../_utils/http.js";
import { readSession } from "../../../_utils/session.js";

export async function onRequestPost(context) {
  const { request, env, params } = context;
  const session = await readSession(request, env);
  if (!session) return json({ ok: false, error: "unauthenticated" }, 401);
  const csrfError = validateJsonRequest(request);
  if (csrfError) return json({ ok: false, error: csrfError }, 403);
  if (!env.DB) return json({ ok: false, error: "database_unavailable" }, 503);
  const deckId = cleanText(params.id, 100);
  const deck = await env.DB.prepare(
    "SELECT id, category_id FROM decks WHERE id = ? AND user_id = ?"
  ).bind(deckId, session.userId).first();
  if (!deck) return json({ ok: false, error: "deck_not_found" }, 404);
  const body = await readJson(request);
  if (!body) return json({ ok: false, error: "invalid_json" }, 400);
  const incoming = Array.isArray(body.cards) ? body.cards : [body];
  if (incoming.length < 1 || incoming.length > 500) {
    return json({ ok: false, error: "card_count_out_of_range" }, 400);
  }
  const cards = incoming.map((card) => ({
    front: cleanText(card && (card.front ?? card.question ?? card.pergunta), 1000),
    back: cleanText(card && (card.back ?? card.answer ?? card.resposta), 2000),
  }));
  if (cards.some((card) => !card.front || !card.back)) {
    return json({ ok: false, error: "invalid_card_content" }, 400);
  }
  await env.DB.batch(cards.map((card) => env.DB.prepare(
    "INSERT INTO cards (id, user_id, category_id, deck_id, front, back, next_review_at) VALUES (?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)"
  ).bind(crypto.randomUUID(), session.userId, deck.category_id, deckId, card.front, card.back)));
  return json({ ok: true, added: cards.length, deckId }, 201);
}
