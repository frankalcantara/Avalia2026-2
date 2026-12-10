import {
  errorResponse,
  HttpError,
  json,
  methodNotAllowed,
  positiveId,
  readJson,
  readSession,
  requireDatabase,
  requireSameOrigin,
} from "../../../_lib/backend.js";

export async function onRequest({ request, env, params }) {
  if (request.method !== "POST") return methodNotAllowed("POST");
  try {
    requireSameOrigin(request);
    const user = await readSession(env, request, true);
    const trackId = positiveId(params.trackId, "trackId");
    const body = await readJson(request, 1024);
    if (body.value !== 1 && body.value !== -1) {
      throw new HttpError(400, "invalid_vote", "O voto deve ser 1 (positivo) ou -1 (negativo).");
    }
    const db = requireDatabase(env);
    const track = await db.prepare("SELECT id FROM tracks WHERE id = ?").bind(trackId).first();
    if (!track) throw new HttpError(404, "track_not_found", "A faixa não foi encontrada.");

    await db.prepare(
      "INSERT INTO votes (track_id, user_id, value) VALUES (?, ?, ?) ON CONFLICT(track_id, user_id) DO UPDATE SET value = excluded.value, updated_at = CURRENT_TIMESTAMP",
    ).bind(trackId, user.userId, body.value).run();
    const totals = await db.prepare(
      "SELECT COALESCE(SUM(value), 0) AS score, COALESCE(SUM(CASE WHEN value = 1 THEN 1 ELSE 0 END), 0) AS upvotes, COALESCE(SUM(CASE WHEN value = -1 THEN 1 ELSE 0 END), 0) AS downvotes FROM votes WHERE track_id = ?",
    ).bind(trackId).first();
    return json({ vote: body.value, score: totals.score, upvotes: totals.upvotes, downvotes: totals.downvotes });
  } catch (error) {
    return errorResponse(error);
  }
}