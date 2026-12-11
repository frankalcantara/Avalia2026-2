/** Contrato: GET /api/me — retorna o usuário autenticado. */
import { requireSession } from "../_lib/session.js";

export async function onRequestGet(context) {
  const session = await requireSession(context.request, context.env);
  if (!session) {
    return Response.json({ ok: false, error: "Unauthorized", message: "Usuário não autenticado." }, { status: 401 });
  }

  return Response.json({
    ok: true,
    user: {
      userId: session.userId,
      username: session.username,
      avatar: session.avatar,
    },
  });
}
