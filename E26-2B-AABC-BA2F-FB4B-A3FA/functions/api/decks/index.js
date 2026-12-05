import { cleanText, json, readJson, validateJsonRequest } from "../../_utils/http.js";
import { readSession } from "../../_utils/session.js";

export async function onRequest(context) {
  const { request, env } = context;
  const session = await readSession(request, env);
  if (!session) return json({ ok: false, error: "unauthenticated" }, 401);
  if (!env.DB) return json({ ok: false, error: "database_unavailable" }, 503);

  if (request.method === "GET") {
    const result = await env.DB.prepare(
      `SELECT d.id, d.name, d.category_id, d.created_at,
        c.name AS category_name, c.color AS category_color, c.icon AS category_icon,
        COUNT(cards.id) AS card_count
       FROM decks d
       JOIN categories c ON c.id = d.category_id AND c.user_id = d.user_id
       LEFT JOIN cards ON cards.deck_id = d.id AND cards.user_id = d.user_id
       WHERE d.user_id = ?
       GROUP BY d.id
       ORDER BY d.created_at DESC, d.name COLLATE NOCASE ASC`
    ).bind(session.userId).all();
    return json({ ok: true, decks: result.results || [] });
  }

  if (request.method === "POST") {
    const csrfError = validateJsonRequest(request);
    if (csrfError) return json({ ok: false, error: csrfError }, 403);
    const body = await readJson(request);
    if (!body) return json({ ok: false, error: "invalid_json" }, 400);
    const name = cleanText(body.name, 80);
    const categoryId = cleanText(body.categoryId ?? body.category_id, 100);
    const cards = Array.isArray(body.cards) ? body.cards : [];
    if (!name || !categoryId) return json({ ok: false, error: "name_and_category_required" }, 400);
    if (cards.length < 1 || cards.length > 500) {
      return json({ ok: false, error: "deck_requires_1_to_500_cards" }, 400);
    }
    const hasImportFormat = Object.prototype.hasOwnProperty.call(body, "importFormat");
    if (hasImportFormat && !["txt", "pdf"].includes(body.importFormat)) {
      return json({ ok: false, error: "unsupported_import_format" }, 400);
    }
    if (cards.length > 1 && !hasImportFormat) {
      return json({ ok: false, error: "import_format_required" }, 400);
    }
    const normalizedCards = cards.map((card) => ({
      front: cleanText(card && (card.front ?? card.question ?? card.pergunta), 1000),
      back: cleanText(card && (card.back ?? card.answer ?? card.resposta), 2000),
    }));
    if (normalizedCards.some((card) => !card.front || !card.back)) {
      return json({ ok: false, error: "invalid_card_content" }, 400);
    }
    const category = await env.DB.prepare(
      "SELECT id FROM categories WHERE id = ? AND user_id = ?"
    ).bind(categoryId, session.userId).first();
    if (!category) return json({ ok: false, error: "category_not_found" }, 404);

    const deckId = crypto.randomUUID();
    const statements = [
      env.DB.prepare(
        "INSERT INTO decks (id, user_id, category_id, name) VALUES (?, ?, ?, ?)"
      ).bind(deckId, session.userId, categoryId, name),
      ...normalizedCards.map((card) => env.DB.prepare(
        "INSERT INTO cards (id, user_id, category_id, deck_id, front, back, next_review_at) VALUES (?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)"
      ).bind(crypto.randomUUID(), session.userId, categoryId, deckId, card.front, card.back)),
    ];
    await env.DB.batch(statements);
    return json({ ok: true, deck: { id: deckId, name, categoryId, cardCount: normalizedCards.length } }, 201);
  }

  return json({ ok: false, error: "method_not_allowed" }, 405);
}
