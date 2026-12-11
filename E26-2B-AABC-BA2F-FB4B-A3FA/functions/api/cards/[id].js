import { cleanText, json, readJson, validateJsonRequest } from "../../_utils/http.js";
import { readSession } from "../../_utils/session.js";

export async function onRequest(context) {
  const { request, env, params } = context;
  const session = await readSession(request, env);
  if (!session) return json({ ok: false, error: "unauthenticated" }, 401);
  if (!env.DB) return json({ ok: false, error: "database_unavailable" }, 503);
  const cardId = cleanText(params.id, 100);
  const card = await env.DB.prepare(
    "SELECT * FROM cards WHERE id = ? AND user_id = ?"
  ).bind(cardId, session.userId).first();
  if (!card) return json({ ok: false, error: "not_found" }, 404);

  const csrfError = validateJsonRequest(request);
  if (csrfError) return json({ ok: false, error: csrfError }, 403);

  if (request.method === "PUT" || request.method === "PATCH") {
    const body = await readJson(request);
    if (!body) return json({ ok: false, error: "invalid_json" }, 400);
    const front = body.front === undefined ? card.front : cleanText(body.front, 1000);
    const back = body.back === undefined ? card.back : cleanText(body.back, 2000);
    if (!front || !back) return json({ ok: false, error: "missing_card_fields" }, 400);
    let deckId = card.deck_id;
    if (body.deckId !== undefined || body.deck_id !== undefined) {
      deckId = cleanText(body.deckId ?? body.deck_id, 100);
    } else if (body.categoryId !== undefined || body.category_id !== undefined) {
      const categoryId = cleanText(body.categoryId ?? body.category_id, 100);
      const targetDeck = await env.DB.prepare(
        "SELECT id FROM decks WHERE category_id = ? AND user_id = ? ORDER BY created_at ASC LIMIT 1"
      ).bind(categoryId, session.userId).first();
      if (!targetDeck) return json({ ok: false, error: "deck_not_found_for_category" }, 404);
      deckId = targetDeck.id;
    }
    const deck = await env.DB.prepare(
      "SELECT id, category_id FROM decks WHERE id = ? AND user_id = ?"
    ).bind(deckId, session.userId).first();
    if (!deck) return json({ ok: false, error: "deck_not_found" }, 404);
    await env.DB.prepare(
      "UPDATE cards SET front = ?, back = ?, deck_id = ?, category_id = ? WHERE id = ? AND user_id = ?"
    ).bind(front, back, deckId, deck.category_id, cardId, session.userId).run();
    const updated = await env.DB.prepare(
      "SELECT * FROM cards WHERE id = ? AND user_id = ?"
    ).bind(cardId, session.userId).first();
    return json({ ok: true, card: updated });
  }

  if (request.method === "DELETE") {
    await env.DB.prepare(
      "DELETE FROM cards WHERE id = ? AND user_id = ?"
    ).bind(cardId, session.userId).run();
    return json({ ok: true });
  }

  return json({ ok: false, error: "method_not_allowed" }, 405);
}
