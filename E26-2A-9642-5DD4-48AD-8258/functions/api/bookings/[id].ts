import { requireUser } from "../../_shared/auth";
import { errorJson, json } from "../../_shared/http";
import type { Env } from "../../_shared/types";

export const onRequestDelete: PagesFunction<Env> = async ({ request, env, params }) => {
  const user = await requireUser(request, env);
  if (user instanceof Response) return user;
  const id = typeof params.id === "string" ? params.id : "";
  if (!/^[0-9a-f-]{36}$/i.test(id)) return errorJson("Agendamento não encontrado.", 404);
  try {
    const result = await env.DB.prepare(
      `UPDATE bookings SET status = 'cancelled'
       WHERE id = ? AND user_id = ? AND status = 'confirmed' AND starts_at > ?`,
    ).bind(id, user.id, Math.floor(Date.now() / 1000)).run();
    if (!result.meta.changes) return errorJson("Esse agendamento não existe mais ou já passou.", 404);
    return json({ cancelled: true, id });
  } catch {
    return errorJson("Não foi possível cancelar o agendamento.", 500);
  }
};
