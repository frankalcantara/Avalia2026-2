import { cleanText, json, readJson, validateJsonRequest } from "../../../_utils/http.js";
import { readSession } from "../../../_utils/session.js";

export async function onRequestPost(context) {
  const { request, env, params } = context;
  const session = await readSession(request, env);
  if (!session) return json({ ok: false, error: "unauthenticated" }, 401);
  if (!env.DB) return json({ ok: false, error: "database_unavailable" }, 503);
  const csrfError = validateJsonRequest(request);
  if (csrfError) return json({ ok: false, error: csrfError }, 403);
  const body = await readJson(request);
  if (!body) return json({ ok: false, error: "invalid_json" }, 400);
  const rating = cleanText(body.rating, 16);
  if (!["difficult", "good", "easy"].includes(rating)) {
    return json({ ok: false, error: "invalid_rating" }, 400);
  }
  const cardId = cleanText(params.id, 100);
  const card = await env.DB.prepare(
    "SELECT * FROM cards WHERE id = ? AND user_id = ?"
  ).bind(cardId, session.userId).first();
  if (!card) return json({ ok: false, error: "not_found" }, 404);

  const config = {
    difficult: { interval: 1, easeDelta: -0.15 },
    good: { interval: card.review_count === 0 ? 3 : 4, easeDelta: 0 },
    easy: { interval: card.review_count === 0 ? 7 : Math.max(8, card.interval_days * 3), easeDelta: 0.15 },
  }[rating];
  const easeFactor = Math.max(1.3, Number(card.ease_factor) + config.easeDelta);
  const intervalDays = rating === "difficult"
    ? 1
    : rating === "good"
      ? (Number(card.interval_days) > 0 ? Math.max(3, Math.ceil(Number(card.interval_days) * easeFactor)) : 3)
      : (Number(card.interval_days) > 0 ? Math.max(7, Math.ceil(Number(card.interval_days) * easeFactor)) : 7);
  const reviewedAt = new Date();
  const nextReviewAt = new Date(reviewedAt);
  nextReviewAt.setUTCDate(nextReviewAt.getUTCDate() + intervalDays);

  await env.DB.batch([
    env.DB.prepare(
      "UPDATE cards SET ease_factor = ?, interval_days = ?, review_count = review_count + 1, last_reviewed_at = ?, next_review_at = ? WHERE id = ? AND user_id = ?"
    ).bind(easeFactor, intervalDays, reviewedAt.toISOString(), nextReviewAt.toISOString(), cardId, session.userId),
    env.DB.prepare(
      "INSERT INTO card_reviews (card_id, user_id, rating, interval_days, ease_factor, next_review_at) VALUES (?, ?, ?, ?, ?, ?)"
    ).bind(cardId, session.userId, rating, intervalDays, easeFactor, nextReviewAt.toISOString()),
  ]);

  return json({
    ok: true,
    review: {
      rating,
      intervalDays,
      easeFactor,
      nextReviewAt: nextReviewAt.toISOString(),
    },
  });
}
