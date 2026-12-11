import { json } from "../_utils/http.js";
import { readSession } from "../_utils/session.js";

export async function onRequestGet(context) {
  const { request, env } = context;
  const sessionUser = await readSession(request, env);
  let dbConnected = false;
  let totalCards = 0;
  let dueCards = 0;

  if (env.DB) {
    try {
      const cardCount = await env.DB.prepare(
        "SELECT COUNT(*) AS total FROM cards"
      ).first();
      totalCards = Number(cardCount?.total || 0);
      if (sessionUser) {
        const dueCount = await env.DB.prepare(
          "SELECT COUNT(*) AS total FROM cards WHERE user_id = ? AND next_review_at <= ?"
        ).bind(sessionUser.userId, new Date().toISOString()).first();
        dueCards = Number(dueCount?.total || 0);
      }
      dbConnected = true;
    } catch {
      dbConnected = false;
    }
  }

  return json({
    ok: true,
    chave: "E26-2B-AABC-BA2F-FB4B-A3FA",
    projectId: 16,
    projectTitle: "Plataforma de Estudos por Flashcards (Repetição Espaçada)",
    d1Connected: dbConnected,
    discordOAuthConfigured: Boolean(env.DISCORD_CLIENT_ID && env.DISCORD_CLIENT_SECRET),
    sessionUser: sessionUser ? {
      userId: sessionUser.userId,
      username: sessionUser.username,
      avatar: sessionUser.avatar,
    } : null,
    totalCards,
    dueCards,
    serverTimestamp: new Date().toISOString(),
  });
}
