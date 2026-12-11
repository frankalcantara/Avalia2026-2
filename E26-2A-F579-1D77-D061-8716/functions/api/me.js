import { getSessionUser, jsonResponse } from "../_lib/auth.js";

export async function onRequestGet({ request, env }) {
  const session = getSessionUser(request);
  if (!session) {
    return jsonResponse({ authenticated: false, user: null }, 200);
  }

  let totalScore = 0;
  let totalAnswered = 0;
  if (env.DB) {
    try {
      const row = await env.DB.prepare(
        `SELECT COALESCE(SUM(points_awarded), 0) AS score,
                COUNT(CASE WHEN status = 'ANSWERED' THEN 1 END) AS answered
         FROM quiz_attempts WHERE user_id = ?`
      ).bind(session.user_id).first();
      totalScore = Number(row?.score || 0);
      totalAnswered = Number(row?.answered || 0);
    } catch {}
  }

  return jsonResponse({
    authenticated: true,
    user: { ...session, score: totalScore, answered: totalAnswered }
  });
}
