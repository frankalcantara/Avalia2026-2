import { getSessionUser, jsonResponse } from "../../_lib/auth.js";

export async function onRequestPost({ request, env }) {
  const user = getSessionUser(request);
  if (!user) {
    return jsonResponse({ error: "Sessão expirada. Faça login com o Discord." }, 401);
  }
  if (!env.DB) {
    return jsonResponse({ error: "Banco D1 indisponível." }, 500);
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: "JSON inválido." }, 400);
  }

  const attemptId = String(body.attempt_id || "").trim();
  const selectedOption = String(body.selected_option || "").trim().toUpperCase();

  if (!attemptId || !["A", "B", "C", "D"].includes(selectedOption)) {
    return jsonResponse({ error: "Informe attempt_id e selected_option (A, B, C ou D)." }, 400);
  }

  const now = Date.now();

  const attempt = await env.DB.prepare(
    `SELECT id, user_id, question_id, sent_at_ms, deadline_ms, status
     FROM quiz_attempts WHERE id = ? AND user_id = ?`
  ).bind(attemptId, user.user_id).first();

  if (!attempt) {
    return jsonResponse({ error: "Tentativa não encontrada." }, 404);
  }

  if (attempt.status !== "PENDING") {
    return jsonResponse({ error: `Tentativa já encerrada (${attempt.status}).`, expired: attempt.status === "EXPIRED" }, 409);
  }

  if (now > Number(attempt.deadline_ms)) {
    await env.DB.prepare(
      `UPDATE quiz_attempts
       SET status = 'EXPIRED', answered_at_ms = ?, selected_option = ?, is_correct = 0, points_awarded = 0
       WHERE id = ?`
    ).bind(now, selectedOption, attempt.id).run();

    return jsonResponse({
      accepted: false,
      expired: true,
      points_awarded: 0,
      message: "Tempo esgotado no servidor! Resposta bloqueada."
    }, 408);
  }

  const question = await env.DB.prepare(
    `SELECT correct_option, base_points FROM questions WHERE id = ?`
  ).bind(attempt.question_id).first();

  const isCorrect = selectedOption === String(question.correct_option).toUpperCase();
  const totalWindowMs = Math.max(1000, Number(attempt.deadline_ms) - Number(attempt.sent_at_ms));
  const remainingMs = Math.max(0, Number(attempt.deadline_ms) - now);
  const speedRatio = remainingMs / totalWindowMs;

  const pointsAwarded = isCorrect
    ? Math.round(Number(question.base_points || 100) * (0.5 + 0.5 * speedRatio))
    : 0;

  await env.DB.prepare(
    `UPDATE quiz_attempts
     SET status = 'ANSWERED', answered_at_ms = ?, selected_option = ?, is_correct = ?, points_awarded = ?
     WHERE id = ?`
  ).bind(now, selectedOption, isCorrect ? 1 : 0, pointsAwarded, attempt.id).run();

  const scoreRow = await env.DB.prepare(
    `SELECT COALESCE(SUM(points_awarded), 0) AS total_score FROM quiz_attempts WHERE user_id = ?`
  ).bind(user.user_id).first();

  return jsonResponse({
    accepted: true,
    expired: false,
    is_correct: isCorrect,
    correct_option: question.correct_option,
    points_awarded: pointsAwarded,
    total_score: Number(scoreRow?.total_score || 0),
    elapsed_ms: now - Number(attempt.sent_at_ms)
  });
}
