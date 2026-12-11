import { ensureGameSchema } from "../lib/ttt.js";

export async function onRequest(context) {
  const { request, env } = context;
  const chave = "E26-3A-D002-FA8A-4833-07CD";
  const projectId = 1;
  const projectTitle = "Jogo da Velha Assíncrono com Ranking";
  const db = env.db_e26_3a_d002_fa8a_4833_07cd;

  const cookieHeader = request.headers.get("Cookie") || "";
  let sessionUser = null;
  const sessionMatch = cookieHeader.match(/discord_session=([^;]+)/);
  if (sessionMatch) {
    try {
      sessionUser = JSON.parse(decodeURIComponent(atob(sessionMatch[1])));
    } catch {}
  }

  if (request.method === "GET") {
    let dbConnected = false;
    if (db) {
      try {
        await ensureGameSchema(db);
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
      discordOAuthConfigured: Boolean(env.DISCORD_CLIENT_ID && env.DISCORD_CLIENT_SECRET),
      sessionUser,
      serverTimestamp: new Date().toISOString(),
    });
  }

  return Response.json({ ok: false, error: "Method not allowed" }, { status: 405 });
}
