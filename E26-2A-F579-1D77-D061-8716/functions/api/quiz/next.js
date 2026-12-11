import { getSessionUser, jsonResponse } from "../../_lib/auth.js";

export async function onRequestGet({ request, env }) {
  const user = getSessionUser(request);
  if (!user) {
    return jsonResponse({ error: "Faça login com o Discord para jogar." }, 401);
  }
  if (!env.DB) {
    return jsonResponse({ error: "Banco D1 indisponível." }, 500);
  }

  const url = new URL(request.url);
  const category = (url.searchParams.get("category") || "").trim();
  if (!category) {
    return jsonResponse({ error: "Categoria obrigatória." }, 400);
  }

  const now = Date.now();

  const pending = await env.DB.prepare(
    `SELECT id, question_id, sent_at_ms, deadline_ms
     FROM quiz_attempts
     WHERE user_id = ? AND status = 'PENDING'
     ORDER BY sent_at_ms DESC LIMIT 1`
  ).bind(user.user_id).first();

  if (pending) {
    if (now > Number(pending.deadline_ms)) {
      await env.DB.prepare(
        `UPDATE quiz_attempts
         SET status = 'EXPIRED', answered_at_ms = ?, is_correct = 0, points_awarded = 0
         WHERE id = ?`
      ).bind(now, pending.id).run();
    } else {
      const q = await env.DB.prepare(
        `SELECT id, category, prompt, option_a, option_b, option_c, option_d, time_limit_seconds, base_points
         FROM questions WHERE id = ?`
      ).bind(pending.question_id).first();

      return jsonResponse({
        attempt_id: pending.id,
        category: q.category,
        question: {
          id: q.id,
          prompt: q.prompt,
          options: { A: q.option_a, B: q.option_b, C: q.option_c, D: q.option_d },
          time_limit_seconds: q.time_limit_seconds,
          base_points: q.base_points
        },
        sent_at_ms: Number(pending.sent_at_ms),
        deadline_ms: Number(pending.deadline_ms),
        server_now_ms: now
      });
    }
  }

  const nextQuestion = await env.DB.prepare(
    `SELECT q.id, q.category, q.prompt, q.option_a, q.option_b, q.option_c, q.option_d, q.time_limit_seconds, q.base_points
     FROM questions q
     WHERE q.category = ?
       AND q.id NOT IN (
         SELECT question_id FROM quiz_attempts
         WHERE user_id = ? AND status IN ('ANSWERED', 'EXPIRED')
       )
     ORDER BY q.id ASC LIMIT 1`
  ).bind(category, user.user_id).first();

  if (!nextQuestion) {
    return jsonResponse({ completed: true, message: "Você concluiu todas as perguntas desta categoria!" });
  }

  const attemptId = crypto.randomUUID();
  const limitMs = Number(nextQuestion.time_limit_seconds || 20) * 1000;
  const deadlineMs = now + limitMs;

  await env.DB.prepare(
    `INSERT INTO quiz_attempts (id, user_id, category, question_id, sent_at_ms, deadline_ms, status)
     VALUES (?, ?, ?, ?, ?, ?, 'PENDING')`
  ).bind(attemptId, user.user_id, nextQuestion.category, nextQuestion.id, now, deadlineMs).run();

  return jsonResponse({
    attempt_id: attemptId,
    category: nextQuestion.category,
    question: {
      id: nextQuestion.id,
      prompt: nextQuestion.prompt,
      options: {
        A: nextQuestion.option_a,
        B: nextQuestion.option_b,
        C: nextQuestion.option_c,
        D: nextQuestion.option_d
      },
      time_limit_seconds: nextQuestion.time_limit_seconds,
      base_points: nextQuestion.base_points
    },
    sent_at_ms: now,
    deadline_ms: deadlineMs,
    server_now_ms: now
  });
}
