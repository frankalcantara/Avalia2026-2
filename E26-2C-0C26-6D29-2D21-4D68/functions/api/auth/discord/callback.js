import { cookie, getCookie, signSession } from '../../../_lib/util.js';
export async function onRequestGet({ request, env }) {
  const url = new URL(request.url), code = url.searchParams.get('code'), state = url.searchParams.get('state');
  if (!code || !state || state !== getCookie(request, 'oauth_state')) return new Response('Estado OAuth inválido. Tente entrar de novo.', { status: 400 });
  const tk = await fetch('https://discord.com/api/oauth2/token', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: env.DISCORD_CLIENT_ID, client_secret: env.DISCORD_CLIENT_SECRET, grant_type: 'authorization_code', code, redirect_uri: url.origin + '/api/auth/discord/callback' }),
  });
  if (!tk.ok) return new Response('O Discord recusou o código de login.', { status: 502 });
  const { access_token } = await tk.json();
  const me = await fetch('https://discord.com/api/users/@me', { headers: { Authorization: 'Bearer ' + access_token } });
  if (!me.ok) return new Response('Não foi possível ler o perfil do Discord.', { status: 502 });
  const u = await me.json(), name = u.global_name || u.username;
  await env.DB.prepare('INSERT INTO cad_users (id, username, avatar) VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET username = excluded.username, avatar = excluded.avatar')
    .bind(u.id, name, u.avatar ?? null).run();
  const token = await signSession({ uid: u.id, name, avatar: u.avatar ?? null, exp: Date.now() + 7 * 864e5 }, env.SESSION_SECRET);
  const h = new Headers({ Location: '/' });
  h.append('Set-Cookie', cookie('session', token, 604800));
  h.append('Set-Cookie', cookie('oauth_state', '', 0));
  return new Response(null, { status: 302, headers: h });
}
