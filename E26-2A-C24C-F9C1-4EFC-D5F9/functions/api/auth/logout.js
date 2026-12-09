import { cookie, hashToken, json, sameOrigin, sessionToken, SESSION_COOKIE } from '../../_lib/shared.js';

export async function onRequestPost({ request, env }) {
  if (!sameOrigin(request)) return json({ error: 'Origem não permitida.' }, 403);
  const token = await sessionToken(request, env.SESSION_SECRET);
  if (token) await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(await hashToken(token)).run();
  return new Response(JSON.stringify({ ok: true }), { headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'Set-Cookie': cookie(SESSION_COOKIE, '', 0, request) } });
}
