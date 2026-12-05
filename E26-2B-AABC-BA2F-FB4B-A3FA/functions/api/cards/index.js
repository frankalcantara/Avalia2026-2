import { cleanText, json, readJson, validateJsonRequest } from "../../_utils/http.js";
import { readSession } from "../../_utils/session.js";

export async function onRequest(context) {
  const { request, env } = context;
  const session = await readSession(request, env);
  if (!session) return json({ ok: false, error: "unauthenticated" }, 401);
  if (!env.DB) return json({ ok: false, error: "database_unavailable" }, 503);

  if (request.method === "GET") {
    const categoryId = new URL(request.url).searchParams.get("category");
    const deckId = new URL(request.url).searchParams.get("deck");
    const query = `SELECT cards.*, decks.name AS deck_name, categories.name AS category_name,
      categories.color AS category_color, categories.icon AS category_icon
      FROM cards
      JOIN decks ON decks.id = cards.deck_id AND decks.user_id = cards.user_id
      JOIN categories ON categories.id = decks.category_id AND categories.user_id = decks.user_id`;
    let result;
    if (deckId) {
      result = await env.DB.prepare(
        `${query} WHERE cards.user_id = ? AND cards.deck_id = ? ORDER BY cards.created_at ASC`
      ).bind(session.userId, cleanText(deckId, 100)).all();
    } else if (categoryId) {
      result = await env.DB.prepare(
        `${query} WHERE cards.user_id = ? AND decks.category_id = ? ORDER BY decks.created_at DESC, cards.created_at ASC`
      ).bind(session.userId, cleanText(categoryId, 100)).all();
    } else {
      result = await env.DB.prepare(
        `${query} WHERE cards.user_id = ? ORDER BY decks.created_at DESC, cards.created_at ASC`
      ).bind(session.userId).all();
    }
    return json({ ok: true, cards: result.results || [] });
  }

  if (request.method === "POST") {
    const csrfError = validateJsonRequest(request);
    if (csrfError) return json({ ok: false, error: csrfError }, 403);
    const body = await readJson(request);
    if (!body) return json({ ok: false, error: "invalid_json" }, 400);
    const front = cleanText(body.front ?? body.question, 1000);
    const back = cleanText(body.back ?? body.answer, 2000);
    const deckId = cleanText(body.deckId ?? body.deck_id, 100);
    if (!front || !back || !deckId) return json({ ok: false, error: "missing_card_fields" }, 400);
    const deck = await env.DB.prepare(
      "SELECT id, category_id FROM decks WHERE id = ? AND user_id = ?"
    ).bind(deckId, session.userId).first();
    if (!deck) return json({ ok: false, error: "deck_not_found" }, 404);
    const id = crypto.randomUUID();
    await env.DB.prepare(
      "INSERT INTO cards (id, user_id, category_id, deck_id, front, back, next_review_at) VALUES (?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)"
    ).bind(id, session.userId, deck.category_id, deckId, front, back).run();
    const card = await env.DB.prepare("SELECT * FROM cards WHERE id = ? AND user_id = ?")
      .bind(id, session.userId).first();
    return json({ ok: true, card }, 201);
  }

  return json({ ok: false, error: "method_not_allowed" }, 405);
}
