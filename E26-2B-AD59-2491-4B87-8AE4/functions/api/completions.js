import { getUser, json, isValidDate, dayNum } from "../../lib/auth.js";

// POST /api/completions — marca ou desmarca um dia { habitId, date, done }
export async function onRequestPost({ request, env }) {
  const user = await getUser(request, env);
  if (!user) return json({ error: "não autenticado" }, 401);

  const body = await request.json().catch(() => ({}));
  const { habitId, date, done } = body;

  if (!isValidDate(date)) return json({ error: "data inválida" }, 400);
  // Não aceita dias futuros (a folga de 1 dia cobre a diferença de fuso horário)
  if (dayNum(date) > Date.now() / 86400000 + 1) return json({ error: "data no futuro" }, 400);

  const habit = await env.DB.prepare("SELECT id FROM habits WHERE id = ? AND user_id = ?")
    .bind(habitId, user.id).first();
  if (!habit) return json({ error: "hábito não encontrado" }, 404);

  if (done) {
    await env.DB.prepare("INSERT OR IGNORE INTO completions (habit_id, date) VALUES (?, ?)")
      .bind(habit.id, date).run();
  } else {
    await env.DB.prepare("DELETE FROM completions WHERE habit_id = ? AND date = ?")
      .bind(habit.id, date).run();
  }
  return json({ ok: true });
}
