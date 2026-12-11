import { cookie, hashToken, json, sameOrigin, sessionToken, SESSION_COOKIE } from '../../_lib/shared.js';

export async function onRequestPost({request,env}) {
  if (!sameOrigin(request)) return json({error:'Origem não permitida.'},403);
  const token = await sessionToken(request, env.SESSION_SECRET);
  if (token) {
    const digest = await hashToken(token);
    await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(digest).run();
  }
  return Response.json({ok:true}, {headers:{
    'Cache-Control':'no-store', 'X-Content-Type-Options':'nosniff',
    'Set-Cookie':cookie(SESSION_COOKIE, '', 0, request)
  }});
}
