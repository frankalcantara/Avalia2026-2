import { getUser, json } from "../../lib/auth.js";

// GET /api/habits?month=2026-12 — hábitos do usuário com as datas cumpridas no mês
export async function onRequestGet({ request, env }) {
  const user = await getUser(request, env);
  if (!user) return json({ error: "não autenticado" }, 401);

  const month = new URL(request.url).searchParams.get("month");
  if (!/^\d{4}-\d{2}$/.test(month || "")) return json({ error: "month inválido" }, 400);

  const habits = (await env.DB.prepare(
    "SELECT id, name FROM habits WHERE user_id = ? ORDER BY id"
  ).bind(user.id).all()).results;

  const comps = (await env.DB.prepare(
    `SELECT c.habit_id, c.date FROM completions c
       JOIN habits h ON h.id = c.habit_id
      WHERE h.user_id = ? AND c.date LIKE ?`
  ).bind(user.id, month + "-%").all()).results;

  return json({
    habits: habits.map((h) => ({
      id: h.id,
      name: h.name,
      dates: comps.filter((c) => c.habit_id === h.id).map((c) => c.date),
    })),
  });
}

// POST /api/habits — cria um hábito { name }
export async function onRequestPost({ request, env }) {
  const user = await getUser(request, env);
  if (!user) return json({ error: "não autenticado" }, 401);

  const body = await request.json().catch(() => ({}));
  const name = String(body.name || "").trim();
  if (name.length === 0 || name.length > 60) {
    return json({ error: "O nome deve ter de 1 a 60 caracteres." }, 400);
  }

  const total = await env.DB.prepare("SELECT COUNT(*) AS n FROM habits WHERE user_id = ?")
    .bind(user.id).first();
  if (total.n >= 30) return json({ error: "Limite de 30 hábitos atingido." }, 400);

  const r = await env.DB.prepare("INSERT INTO habits (user_id, name) VALUES (?, ?)")
    .bind(user.id, name).run();
  return json({ id: r.meta.last_row_id, name }, 201);
}
