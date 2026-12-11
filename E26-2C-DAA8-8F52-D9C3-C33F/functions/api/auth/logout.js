import { cookie, sha } from '../../lib/util.js';
export async function onRequestPost({ request, env }) {
  const t = cookie(request, '__Host-session');
  if (t) await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(await sha(t)).run();
  return new Response(null, { status: 204, headers: { 'set-cookie': '__Host-session=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0' } });
}
