
import { readSessionUser } from "../_lib/session.js";

export async function onRequest(context) {
  const { request, env } = context;

  if (request.method !== "GET" && request.method !== "POST") {
    return Response.json(
      { ok: false, error: "Método não permitido." },
      { status: 405, headers: { Allow: "GET, POST" } }
    );
  }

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
      `SELECT id, name, description, created_by, created_at
       FROM projects
       ORDER BY id DESC`
    ).all();

    return Response.json({
      ok: true,
      projects: result.results || []
    });
  }

  const body = await request.json().catch(() => null);

  const name = String(body?.name || "").trim();
  const description = String(body?.description || "").trim();

  if (!name || name.length > 100) {
    return Response.json(
      { ok: false, error: "O nome deve ter entre 1 e 100 caracteres." },
      { status: 400 }
    );
  }

  if (description.length > 500) {
    return Response.json(
      { ok: false, error: "A descrição deve ter no máximo 500 caracteres." },
      { status: 400 }
    );
  }

  const result = await env.DB.prepare(
    `INSERT INTO projects (name, description, created_by)
     VALUES (?, ?, ?)`
  ).bind(name, description || null, user.userId).run();

  return Response.json({
    ok: true,
    project: {
      id: result.meta.last_row_id,
      name,
      description,
      created_by: user.userId
    }
  }, { status: 201 });
}
