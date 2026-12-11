import {
  errorResponse,
  HttpError,
  json,
  methodNotAllowed,
  readJson,
  readSession,
  requireDatabase,
  requireSameOrigin,
} from "../_lib/backend.js";

export async function onRequest({ request, env }) {
  if (request.method === "GET") {
    let sessionUser = null;
    try {
      sessionUser = await readSession(env, request, false);
    } catch (error) {
      return errorResponse(error);
    }
    let dbConnected = false;
    let totalRegistros = 0;
    if (env.DB) {
      try {
        await env.DB.prepare("SELECT 1").first();
        dbConnected = true;
        try {
          const row = await env.DB.prepare("SELECT COUNT(*) AS total FROM project_records").first();
          totalRegistros = Number(row?.total || 0);
        } catch {
          totalRegistros = 0;
        }
      } catch {
        dbConnected = false;
      }
    }
    return json({
      ok: true,
      chave: "E26-2A-5AC5-425F-D241-A521",
      projectId: 30,
      projectTitle: "Jukebox e Playlists Colaborativas de Links",
      d1Connected: dbConnected,
      discordOAuthConfigured: Boolean(env.DISCORD_CLIENT_ID && env.DISCORD_CLIENT_SECRET &&
        typeof env.DISCORD_SESSION_SECRET === "string" && new TextEncoder().encode(env.DISCORD_SESSION_SECRET).byteLength >= 32),
      sessionUser: sessionUser ? { userId: sessionUser.userId, username: sessionUser.username, avatar: sessionUser.avatar } : null,
      totalRegistros,
      ultimosRegistros: [],
      serverTimestamp: new Date().toISOString(),
    });
  }

  if (request.method === "POST") {
    try {
      requireSameOrigin(request);
      const user = await readSession(env, request, true);
      const body = await readJson(request, 4096);
      if (typeof body.conteudo !== "string") throw new HttpError(400, "invalid_content", "Conteúdo obrigatório.");
      const conteudo = body.conteudo.trim();
      if (!conteudo || conteudo.length > 500) throw new HttpError(400, "invalid_content", "Conteúdo deve ter de 1 a 500 caracteres.");
      const db = requireDatabase(env);
      await db.prepare(
        "INSERT INTO project_records (user_id, username, chave_projeto, conteudo) VALUES (?, ?, ?, ?)",
      ).bind(user.userId, user.username, "E26-2A-5AC5-425F-D241-A521", conteudo).run();
      return json({ ok: true, saved: true, chave: "E26-2A-5AC5-425F-D241-A521", serverTimestamp: new Date().toISOString() }, 201);
    } catch (error) {
      return errorResponse(error);
    }
  }

  return methodNotAllowed("GET, POST");
}
