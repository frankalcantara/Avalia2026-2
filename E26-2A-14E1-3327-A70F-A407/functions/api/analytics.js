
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

  if (request.method !== "GET") {
    return Response.json(
      { ok: false, error: "Método não permitido." },
      { status: 405, headers: { Allow: "GET" } }
    );
  }

  const projectIdParam = new URL(request.url).searchParams.get("projectId");
  let projectFilter = "";
  const bindings = [];

  if (projectIdParam !== null) {
    const projectId = Number(projectIdParam);

    if (!Number.isSafeInteger(projectId) || projectId <= 0) {
      return Response.json(
        { ok: false, error: "Projeto inválido." },
        { status: 400 }
      );
    }

    projectFilter = " AND te.project_id = ?";
    bindings.push(projectId);
  }

  const personalResult = await env.DB.prepare(
    `SELECT
       COALESCE(SUM(te.duration_minutes), 0) AS total_minutes,
       COUNT(*) AS total_entries
     FROM time_entries te
     WHERE te.user_id = ?${projectFilter}`
  ).bind(user.userId, ...bindings).first();

  const teamResult = await env.DB.prepare(
    `SELECT
       COALESCE(SUM(te.duration_minutes), 0) AS total_minutes,
       COUNT(DISTINCT te.user_id) AS total_users,
       COUNT(*) AS total_entries
     FROM time_entries te
     WHERE 1 = 1${projectFilter}`
  ).bind(...bindings).first();

  const moduleResult = await env.DB.prepare(
    `SELECT
       pm.id AS module_id,
       pm.name AS module_name,
       p.id AS project_id,
       p.name AS project_name,
       pm.estimated_minutes,
       COALESCE(SUM(te.duration_minutes), 0) AS actual_minutes,
       COALESCE(SUM(
         CASE WHEN te.user_id = ? THEN te.duration_minutes ELSE 0 END
       ), 0) AS personal_minutes
     FROM project_modules pm
     JOIN projects p ON p.id = pm.project_id
     LEFT JOIN time_entries te ON te.module_id = pm.id
     WHERE 1 = 1${projectFilter.replaceAll("te.project_id", "pm.project_id")}
     GROUP BY pm.id, pm.name, p.id, p.name, pm.estimated_minutes
     ORDER BY p.name, pm.name`
  ).bind(user.userId, ...bindings).all();

  const phaseResult = await env.DB.prepare(
    `SELECT
       te.phase,
       COALESCE(SUM(te.duration_minutes), 0) AS total_minutes
     FROM time_entries te
     WHERE 1 = 1${projectFilter}
     GROUP BY te.phase
     ORDER BY te.phase`
  ).bind(...bindings).all();

  const usersResult = await env.DB.prepare(
    `SELECT
       te.user_id,
       du.username,
       COALESCE(SUM(te.duration_minutes), 0) AS total_minutes,
       COUNT(*) AS total_entries
     FROM time_entries te
     LEFT JOIN discord_users du ON du.user_id = te.user_id
     WHERE 1 = 1${projectFilter}
     GROUP BY te.user_id, du.username
     ORDER BY total_minutes DESC`
  ).bind(...bindings).all();

  const personalMinutes = Number(personalResult?.total_minutes || 0);
  const teamMinutes = Number(teamResult?.total_minutes || 0);

  const modules = (moduleResult.results || []).map((item) => {
    const estimated = Number(item.estimated_minutes || 0);
    const actual = Number(item.actual_minutes || 0);

    return {
      ...item,
      estimated_minutes: estimated,
      actual_minutes: actual,
      personal_minutes: Number(item.personal_minutes || 0),
      deviation_minutes: actual - estimated,
      deviation_percent: estimated > 0
        ? Math.round(((actual - estimated) / estimated) * 100)
        : null
    };
  });

  return Response.json({
    ok: true,
    summary: {
      personal_minutes: personalMinutes,
      personal_hours: Number((personalMinutes / 60).toFixed(2)),
      team_minutes: teamMinutes,
      team_hours: Number((teamMinutes / 60).toFixed(2)),
      total_users: Number(teamResult?.total_users || 0),
      personal_entries: Number(personalResult?.total_entries || 0),
      team_entries: Number(teamResult?.total_entries || 0)
    },
    modules,
    phases: phaseResult.results || [],
    users: usersResult.results || []
  });
}
