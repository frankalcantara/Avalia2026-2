import { getUser, json } from "../../../lib/auth.js";

// DELETE /api/habits/:id — exclui o hábito e seus registros
export async function onRequestDelete({ request, env, params }) {
  const user = await getUser(request, env);
  if (!user) return json({ error: "não autenticado" }, 401);

  const habit = await env.DB.prepare("SELECT id FROM habits WHERE id = ? AND user_id = ?")
    .bind(params.id, user.id).first();
  if (!habit) return json({ error: "não encontrado" }, 404);

  await env.DB.prepare("DELETE FROM completions WHERE habit_id = ?").bind(habit.id).run();
  await env.DB.prepare("DELETE FROM habits WHERE id = ?").bind(habit.id).run();
  return new Response(null, { status: 204 });
}
