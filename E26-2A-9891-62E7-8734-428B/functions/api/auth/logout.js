import { sha256Hex } from '../../_lib/crypto.js';
import { cookie, forbidden, json, readCookie, sameOrigin } from '../../_lib/http.js';

export async function onRequestPost({ request, env }) {
  if (!sameOrigin(request)) {
    return forbidden();
  }
  const token = readCookie(request, 'session');
  if (token) {
    await env.DB.prepare('DELETE FROM sessions WHERE id = ?').bind(await sha256Hex(token)).run();
  }
  return json({ ok: true }, 200, { 'Set-Cookie': cookie('session', '', 0) });
}
