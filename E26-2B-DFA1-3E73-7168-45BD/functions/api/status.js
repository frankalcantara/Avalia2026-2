import { json } from "../_shared/session.js";

// Diagnóstico público e somente leitura: não grava nada e não expõe dados de usuários.
export async function onRequestGet({ env }) {
  let d1Connected = false;
  try {
    if (env.DB) {
      await env.DB.prepare("SELECT 1").first();
      d1Connected = true;
    }
  } catch {}
  return json({
    ok: true,
    projeto: "E26-2B-DFA1-3E73-7168-45BD",
    d1Connected,
    discordOAuthConfigured: Boolean(env.DISCORD_CLIENT_ID),
  });
}
