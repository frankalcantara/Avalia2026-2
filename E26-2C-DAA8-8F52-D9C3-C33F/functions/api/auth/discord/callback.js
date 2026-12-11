import { rand, sha, cookie } from '../../../lib/util.js';
export async function onRequestGet({ request, env }) {
  const url = new URL(request.url);
  const code = url.searchParams.get('code'), state = url.searchParams.get('state');
  if (!code || !state || state !== cookie(request, '__Host-oauth')) return new Response('Estado OAuth inválido. Tente entrar de novo.', { status: 400 });
  const tk = await fetch('https://discord.com/api/oauth2/token', {
    method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: env.DISCORD_CLIENT_ID, client_secret: env.DISCORD_CLIENT_SECRET,
      grant_type: 'authorization_code', code, redirect_uri: url.origin + '/api/auth/discord/callback'
    })
  });
  if (!tk.ok) return new Response('Falha ao trocar o código com o Discord.', { status: 502 });
  const { access_token } = await tk.json();
  const me = await (await fetch('https://discord.com/api/users/@me', { headers: { authorization: 'Bearer ' + access_token } })).json();
  if (!me.id) return new Response('Falha ao ler o perfil do Discord.', { status: 502 });
  const avatar = me.avatar
    ? `https://cdn.discordapp.com/avatars/${me.id}/${me.avatar}.png?size=64`
    : `https://cdn.discordapp.com/embed/avatars/${Number((BigInt(me.id) >> 22n) % 6n)}.png`;
  const token = rand(), maxAge = 7 * 86400;
  await env.DB.batch([
    env.DB.prepare('DELETE FROM sessions WHERE expires_at < ?').bind(Date.now()),
    env.DB.prepare('INSERT INTO users(id,username,name,avatar) VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET username=excluded.username, name=excluded.name, avatar=excluded.avatar')
      .bind(me.id, me.username, me.global_name || me.username, avatar),
    env.DB.prepare('INSERT INTO sessions(token_hash,user_id,expires_at) VALUES(?,?,?)').bind(await sha(token), me.id, Date.now() + maxAge * 1000)
  ]);
  const h = new Headers({ location: '/' });
  h.append('set-cookie', `__Host-session=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`);
  h.append('set-cookie', '__Host-oauth=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0');
  return new Response(null, { status: 302, headers: h });
}
