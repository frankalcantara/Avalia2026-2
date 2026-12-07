
import { readSessionUser } from "../_lib/session.js";

export async function onRequest(context) {
  const { request, env } = context;
  const user = await readSessionUser(request, env.SESSION_SECRET);

  if (!user) {
    return Response.json(
      { ok: false, error: "Faça login com o Discord." },
      { status: 401 }
    );
  }

  if (!env.DB) {
    return Response.json(
      { ok: false, error: "Banco de dados indisponível." },
      { status: 503 }
    );
  }

  if (request.method !== "GET" && request.method !== "POST") {
    return Response.json(
      { ok: false, error: "Método não permitido." },
      { status: 405, headers: { Allow: "GET, POST" } }
    );
  }

  const url = new URL(request.url);
  const projectId = Number(url.searchParams.get("projectId"));

  if (!Number.isSafeInteger(projectId) || projectId <= 0) {
    return Response.json(
      { ok: false, error: "Informe um projectId válido." },
      { status: 400 }
    );
  }

  const project = await env.DB.prepare(
    "SELECT id, created_by FROM projects WHERE id = ?"
  ).bind(projectId).first();

  if (!project) {
    return Response.json(
      { ok: false, error: "Projeto não encontrado." },
      { status: 404 }
    );
  }

  if (request.method === "GET") {
    const result = await env.DB.prepare(
      `SELECT id, project_id, name, estimated_minutes, created_at
       FROM project_modules
       WHERE project_id = ?
       ORDER BY id DESC`
    ).bind(projectId).all();

    return Response.json({
      ok: true,
      modules: result.results || []
    });
  }

  if (project.created_by !== user.userId) {
    return Response.json(
      { ok: false, error: "Somente quem criou o projeto pode cadastrar módulos." },
      { status: 403 }
    );
  }

  const body = await request.json().catch(() => null);
  const name = String(body?.name || "").trim();
  const estimatedHours = Number(body?.estimatedHours);

  if (!name || name.length > 100) {
    return Response.json(
      { ok: false, error: "O nome deve ter entre 1 e 100 caracteres." },
      { status: 400 }
    );
  }

  if (
    !Number.isFinite(estimatedHours) ||
    estimatedHours < 0 ||
    estimatedHours > 10000
  ) {
    return Response.json(
      { ok: false, error: "Informe uma estimativa entre 0 e 10.000 horas." },
      { status: 400 }
    );
  }

  const estimatedMinutes = Math.round(estimatedHours * 60);

  const result = await env.DB.prepare(
    `INSERT INTO project_modules
     (project_id, name, estimated_minutes)
     VALUES (?, ?, ?)`
  ).bind(projectId, name, estimatedMinutes).run();

  return Response.json({
    ok: true,
    module: {
      id: result.meta.last_row_id,
      project_id: projectId,
      name,
      estimated_minutes: estimatedMinutes
    }
  }, { status: 201 });
}
