// Diagnóstico exigido pelo roteiro: GET /api/status mostra se o D1 e o OAuth do Discord estão configurados.
import { json, getUser } from '../lib/util.js';

export async function onRequest({ request, env }) {
  if (request.method !== 'GET') return json({ ok: false, error: 'Method not allowed' }, 405);
  let d1Connected = false, totalRegistros = 0, sessionUser = null;
  if (env.DB) {
    try {
      const r = await env.DB.prepare('SELECT COUNT(*) AS total FROM games').first();
      totalRegistros = Number(r ? r.total : 0);
      sessionUser = await getUser(request, env);
      d1Connected = true;
    } catch { d1Connected = false; }
  }
  return json({
    ok: true,
    chave: 'E26-2C-DAA8-8F52-D9C3-C33F',
    projectId: 2,
    projectTitle: 'Clone do Termo (Wordle) Diário',
    d1Connected,
    discordOAuthConfigured: Boolean(env.DISCORD_CLIENT_ID),
    sessionUser,
    totalRegistros,
    ultimosRegistros: [],
    serverTimestamp: new Date().toISOString()
  });
}
