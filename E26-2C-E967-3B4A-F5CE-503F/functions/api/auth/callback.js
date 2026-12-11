import { getCookie, randomId } from '../../../lib/util.js';

const SESSION_MS = 7 * 24 * 3600 * 1000;

export async function onRequestGet({ request, env }) {
  const url = new URL(request.url);
  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');
  if (!code || !state || state !== getCookie(request, 'oauth_state')) {
    return new Response('Estado OAuth inválido. Volte e tente entrar novamente.', { status: 400 });
  }

  const tokenRes = await fetch('https://discord.com/api/oauth2/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: env.DISCORD_CLIENT_ID,
      client_secret: env.DISCORD_CLIENT_SECRET,
      grant_type: 'authorization_code',
      code,
      redirect_uri: `${url.origin}/api/auth/callback`,
    }),
  });
  if (!tokenRes.ok) return new Response('Falha ao trocar o código com o Discord.', { status: 502 });
  const { access_token } = await tokenRes.json();

  const meRes = await fetch('https://discord.com/api/users/@me', {
    headers: { authorization: `Bearer ${access_token}` },
  });
  if (!meRes.ok) return new Response('Falha ao ler o perfil do Discord.', { status: 502 });
  const me = await meRes.json();
  const username = me.global_name || me.username;

  // Primeiro login: cria a conta com saldo inicial (DEFAULT 1000 do schema).
  // Logins seguintes: só atualiza nome e avatar, preservando o saldo.
  const sid = randomId();
  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO users (id, username, avatar, created_at) VALUES (?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET username = excluded.username, avatar = excluded.avatar`
    ).bind(me.id, username, me.avatar ?? null, Date.now()),
    env.DB.prepare('DELETE FROM sessions WHERE expires_at < ?').bind(Date.now()),
    env.DB.prepare('INSERT INTO sessions (id, user_id, expires_at) VALUES (?, ?, ?)').bind(sid, me.id, Date.now() + SESSION_MS),
  ]);

  const headers = new Headers({ location: '/' });
  headers.append('set-cookie', `sid=${sid}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${SESSION_MS / 1000}`);
  headers.append('set-cookie', 'oauth_state=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0');
  return new Response(null, { status: 302, headers });
}
