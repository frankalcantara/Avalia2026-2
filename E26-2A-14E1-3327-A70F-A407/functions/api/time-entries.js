
import { readSessionUser } from "../_lib/session.js";

const VALID_PHASES = [
  "Requirements",
  "Architecture",
  "Coding",
  "Tests"
];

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

  if (request.method === "GET") {
    const result = await env.DB.prepare(
      `SELECT
         te.id,
         te.project_id,
         p.name AS project_name,
         te.module_id,
         pm.name AS module_name,
         te.phase,
         te.description,
         te.started_at,
         te.ended_at,
         te.duration_minutes,
         te.created_at
       FROM time_entries te
       JOIN projects p ON p.id = te.project_id
       JOIN project_modules pm ON pm.id = te.module_id
       WHERE te.user_id = ?
       ORDER BY te.started_at DESC
       LIMIT 200`
    ).bind(user.userId).all();

    return Response.json({
      ok: true,
      entries: result.results || []
    });
  }

  if (request.method !== "POST") {
    return Response.json(
      { ok: false, error: "Método não permitido." },
      { status: 405, headers: { Allow: "GET, POST" } }
    );
  }

  const body = await request.json().catch(() => null);

  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return Response.json(
      { ok: false, error: "Envie dados válidos." },
      { status: 400 }
    );
  }

  const projectId = Number(body.projectId);
  const moduleId = Number(body.moduleId);
  const phase = String(body.phase || "");
  const description = String(body.description || "").trim();
  const startedAt = String(body.startedAt || "");
  const endedAt = String(body.endedAt || "");

  if (
    !Number.isSafeInteger(projectId) || projectId <= 0 ||
    !Number.isSafeInteger(moduleId) || moduleId <= 0
  ) {
    return Response.json(
      { ok: false, error: "Projeto ou módulo inválido." },
      { status: 400 }
    );
  }

  if (!VALID_PHASES.includes(phase)) {
    return Response.json(
      { ok: false, error: "Fase de desenvolvimento inválida." },
      { status: 400 }
    );
  }

  if (!description || description.length > 500) {
    return Response.json(
      { ok: false, error: "A descrição deve ter entre 1 e 500 caracteres." },
      { status: 400 }
    );
  }

  const startTime = Date.parse(startedAt);
  const endTime = Date.parse(endedAt);

  if (
    !Number.isFinite(startTime) ||
    !Number.isFinite(endTime) ||
    endTime <= startTime
  ) {
    return Response.json(
      { ok: false, error: "Informe horários de início e término válidos." },
      { status: 400 }
    );
  }

  const durationMinutes = Math.round(
    (endTime - startTime) / 60000
  );

  if (durationMinutes < 1 || durationMinutes > 1440) {
    return Response.json(
      { ok: false, error: "A duração deve ser de 1 minuto até 24 horas." },
      { status: 400 }
    );
  }

  const module = await env.DB.prepare(
    `SELECT id, project_id
     FROM project_modules
     WHERE id = ? AND project_id = ?`
  ).bind(moduleId, projectId).first();

  if (!module) {
    return Response.json(
      { ok: false, error: "O módulo não pertence ao projeto informado." },
      { status: 400 }
    );
  }

  await env.DB.prepare(
    `INSERT INTO time_entries (
       user_id,
       project_id,
       module_id,
       phase,
       description,
       started_at,
       ended_at,
       duration_minutes
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).bind(
    user.userId,
    projectId,
    moduleId,
    phase,
    description,
    new Date(startTime).toISOString(),
    new Date(endTime).toISOString(),
    durationMinutes
  ).run();

  return Response.json({
    ok: true,
    message: "Apontamento registrado com sucesso.",
    durationMinutes
  }, { status: 201 });
}
