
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
    const timer = await env.DB.prepare(
      `SELECT
         id,
         project_id,
         module_id,
         phase,
         description,
         started_at
       FROM active_timers
       WHERE user_id = ?`
    ).bind(user.userId).first();

    return Response.json({
      ok: true,
      active: Boolean(timer),
      timer: timer || null
    });
  }

  if (request.method === "POST") {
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

    const startedAt = new Date().toISOString();

    try {
      await env.DB.prepare(
        `INSERT INTO active_timers
         (user_id, project_id, module_id, phase, description, started_at)
         VALUES (?, ?, ?, ?, ?, ?)`
      ).bind(
        user.userId,
        projectId,
        moduleId,
        phase,
        description,
        startedAt
      ).run();
    } catch {
      return Response.json(
        { ok: false, error: "Você já possui um cronômetro em andamento." },
        { status: 409 }
      );
    }

    return Response.json({
      ok: true,
      message: "Cronômetro iniciado.",
      startedAt
    }, { status: 201 });
  }

  if (request.method === "DELETE") {
    const timer = await env.DB.prepare(
      `SELECT
         id,
         project_id,
         module_id,
         phase,
         description,
         started_at
       FROM active_timers
       WHERE user_id = ?`
    ).bind(user.userId).first();

    if (!timer) {
      return Response.json(
        { ok: false, error: "Nenhum cronômetro está em andamento." },
        { status: 404 }
      );
    }

    const startTime = Date.parse(timer.started_at);
    const endTime = Date.now();

    if (!Number.isFinite(startTime) || endTime <= startTime) {
      return Response.json(
        { ok: false, error: "Horário de início inválido." },
        { status: 400 }
      );
    }

    const durationMinutes = Math.max(
      1,
      Math.round((endTime - startTime) / 60000)
    );

    const endedAt = new Date(endTime).toISOString();

    await env.DB.batch([
      env.DB.prepare(
        `INSERT INTO time_entries (
           user_id,
           project_id,
           module_id,
           phase,
           description,
           started_at,
           ended_at,
           duration_minutes
         )
         SELECT ?, ?, ?, ?, ?, ?, ?, ?
         WHERE EXISTS (
           SELECT 1 FROM active_timers
           WHERE id = ? AND user_id = ?
         )`
      ).bind(
        user.userId,
        timer.project_id,
        timer.module_id,
        timer.phase,
        timer.description,
        timer.started_at,
        endedAt,
        durationMinutes,
        timer.id,
        user.userId
      ),
      env.DB.prepare(
        `DELETE FROM active_timers
         WHERE id = ? AND user_id = ?`
      ).bind(timer.id, user.userId)
    ]);

    return Response.json({
      ok: true,
      message: "Cronômetro parado e horas salvas.",
      durationMinutes
    });
  }

  return Response.json(
    { ok: false, error: "Método não permitido." },
    { status: 405, headers: { Allow: "GET, POST, DELETE" } }
  );
}
