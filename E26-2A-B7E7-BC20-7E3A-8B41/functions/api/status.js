/**
 * Endpoint obrigatório de status, compatível com o frontend atual.
 * Dados são isolados pela sessão Discord assinada; o POST nunca aceita userId do cliente.
 */
import { requireSession } from "../_lib/session.js";

export async function onRequest(context) {
  const { request, env } = context;
  const chave = "E26-2A-B7E7-BC20-7E3A-8B41";
  const projectId = 20;
  const projectTitle = "Gerenciador de Horas Complementares";
  const sessionUser = await requireSession(request, env);

  if (request.method === "GET") {
    let dbConnected = false;
    let totalRegistros = 0;
    let ultimosRegistros = [];

    if (env.DB) {
      try {
        await env.DB.prepare(
          "CREATE TABLE IF NOT EXISTS project_records (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id TEXT NOT NULL, username TEXT NOT NULL, chave_projeto TEXT NOT NULL, conteudo TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)"
        ).run();

        if (sessionUser) {
          const countRow = await env.DB.prepare(
            "SELECT COUNT(*) AS total FROM project_records WHERE user_id = ?"
          ).bind(sessionUser.userId).first();
          const listRes = await env.DB.prepare(
            "SELECT id, user_id, username, conteudo, created_at FROM project_records WHERE user_id = ? ORDER BY id DESC LIMIT 10"
          ).bind(sessionUser.userId).all();
          totalRegistros = Number(countRow?.total || 0);
          ultimosRegistros = listRes.results || [];
        }
        dbConnected = true;
      } catch {
        dbConnected = false;
      }
    }

    return Response.json({
      ok: true,
      chave,
      projectId,
      projectTitle,
      d1Connected: dbConnected,
      discordOAuthConfigured: Boolean(env.DISCORD_CLIENT_ID),
      sessionUser: sessionUser ? {
        userId: sessionUser.userId,
        username: sessionUser.username,
        avatar: sessionUser.avatar,
      } : null,
      totalRegistros,
      ultimosRegistros,
      serverTimestamp: new Date().toISOString(),
    });
  }

  if (request.method === "POST") {
    if (!sessionUser) {
      return Response.json({ ok: false, error: "Unauthorized", message: "Usuário não autenticado." }, { status: 401 });
    }

    const body = await request.json().catch(() => ({}));
    const conteudo = typeof body.conteudo === "string" ? body.conteudo.trim().slice(0, 500) : "";

    if (!conteudo) {
      return Response.json({ ok: false, error: "InvalidContent", message: "Conteúdo obrigatório." }, { status: 400 });
    }

    if (!env.DB) {
      return Response.json({ ok: false, error: "D1Unavailable", message: "Banco D1 não configurado." }, { status: 503 });
    }

    await env.DB.prepare(
      "INSERT INTO project_records (user_id, username, chave_projeto, conteudo) VALUES (?, ?, ?, ?)"
    ).bind(sessionUser.userId, sessionUser.username, chave, conteudo).run();

    return Response.json({
      ok: true,
      saved: true,
      chave,
      serverTimestamp: new Date().toISOString(),
    }, { status: 201 });
  }

  return Response.json({ ok: false, error: "MethodNotAllowed", message: "Use GET ou POST." }, { status: 405 });
}
