
import { readSessionUser } from "../_lib/session.js";

const CHAVE = "E26-2A-14E1-3327-A70F-A407";

export async function onRequest(context) {
  const { request, env } = context;

  const user = await readSessionUser(
    request,
    env.SESSION_SECRET
  );

  if (request.method === "GET") {
    let totalRegistros = 0;
    let ultimosRegistros = [];

    if (env.DB && user) {
      const count = await env.DB.prepare(
        "SELECT COUNT(*) AS total FROM project_records WHERE user_id = ?"
      ).bind(user.userId).first();

      const result = await env.DB.prepare(
        `SELECT id, user_id, username, conteudo, created_at
         FROM project_records
         WHERE user_id = ?
         ORDER BY id DESC
         LIMIT 10`
      ).bind(user.userId).all();

      totalRegistros = Number(count?.total || 0);
      ultimosRegistros = result.results || [];
    }

    return Response.json({
      ok: true,
      chave: CHAVE,
      projectId: 40,
      projectTitle: "Timesheet e Apontamento de Horas em Projetos de Software",
      authenticated: Boolean(user),
      sessionUser: user,
      d1Connected: Boolean(env.DB),
      totalRegistros,
      ultimosRegistros
    });
  }

  if (request.method === "POST") {
    if (!user) {
      return Response.json(
        { ok: false, error: "Autenticação necessária." },
        { status: 401 }
      );
    }

    if (!env.DB) {
      return Response.json(
        { ok: false, error: "Banco de dados indisponível." },
        { status: 503 }
      );
    }

    const body = await request.json().catch(() => null);
    const conteudo = String(body?.conteudo || "").trim();

    if (!conteudo || conteudo.length > 500) {
      return Response.json(
        { ok: false, error: "Conteúdo inválido." },
        { status: 400 }
      );
    }

    await env.DB.prepare(
      `INSERT INTO project_records
       (user_id, username, chave_projeto, conteudo)
       VALUES (?, ?, ?, ?)`
    ).bind(user.userId, user.username, CHAVE, conteudo).run();

    return Response.json(
      { ok: true, saved: true },
      { status: 201 }
    );
  }

  return Response.json(
    { ok: false, error: "Método não permitido." },
    { status: 405, headers: { Allow: "GET, POST" } }
  );
}
