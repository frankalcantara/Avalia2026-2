// /api/status | diagnostico so de leitura, sem dados de usuarios.
// Mostra se o D1, o Discord OAuth2 e o segredo de sessao estao configurados.
import { json, secretIsConfigured } from "../_lib/session.js";

export async function onRequestGet(contexto) {
  const env = contexto.env;

  // Testa o banco com uma consulta minima; qualquer erro conta como "desconectado".
  let d1Connected = false;
  if (env.DB) {
    try {
      await env.DB.prepare("SELECT 1 AS ok").first();
      d1Connected = true;
    } catch {
      d1Connected = false;
    }
  }

  // So devolve true/false; nunca os valores dos segredos.
  return json({
    ok: true,
    chave: "E26-2B-E79C-960E-3AF1-2CE1",
    projectId: 39,
    projectTitle: "Construtor de Portfolio e Curriculo Academico",
    d1Connected,
    discordOAuthConfigured: Boolean(env.DISCORD_CLIENT_ID && env.DISCORD_CLIENT_SECRET),
    sessionSecretConfigured: secretIsConfigured(env),
    serverTimestamp: new Date().toISOString(),
  });
}