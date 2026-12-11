import { getCookie, sameOrigin } from '../../../lib/util.js';

export async function onRequestPost({ request, env }) {
  if (!sameOrigin(request)) return new Response('Origem inválida', { status: 403 });
  const sid = getCookie(request, 'sid');
  if (sid) await env.DB.prepare('DELETE FROM sessions WHERE id = ?').bind(sid).run();
  return new Response(JSON.stringify({ ok: true }), {
    headers: {
      'content-type': 'application/json',
      'set-cookie': 'sid=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0',
    },
  });
}
