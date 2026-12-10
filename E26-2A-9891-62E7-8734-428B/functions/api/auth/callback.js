import { randomHex, sha256Hex } from '../../_lib/crypto.js';
import { cookie, readCookie, redirect } from '../../_lib/http.js';
import { SESSION_SECONDS } from '../../_lib/queries.js';

const USER_AGENT = 'Marcador (bookmark-manager, 1.0)';

export async function onRequestGet({ request, env }) {
  const url = new URL(request.url);
  const clearState = cookie('oauth_state', '', 0);
  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');
  const savedState = readCookie(request, 'oauth_state');

  if (url.searchParams.get('error')) {
    return redirect('/?erro=negado', [clearState]);
  }
  if (!code || !state || !savedState || state !== savedState) {
    return redirect('/?erro=estado', [clearState]);
  }

  const tokenResponse = await fetch('https://discord.com/api/oauth2/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': USER_AGENT },
    body: new URLSearchParams({
      client_id: env.DISCORD_CLIENT_ID,
      client_secret: env.DISCORD_CLIENT_SECRET,
      grant_type: 'authorization_code',
      code,
      redirect_uri: `${url.origin}/api/auth/callback`,
    }),
  });
  if (!tokenResponse.ok) {
    return redirect('/?erro=token', [clearState]);
  }
  const { access_token: accessToken } = await tokenResponse.json();

  const profileResponse = await fetch('https://discord.com/api/users/@me', {
    headers: { Authorization: `Bearer ${accessToken}`, 'User-Agent': USER_AGENT },
  });
  if (!profileResponse.ok) {
    return redirect('/?erro=perfil', [clearState]);
  }
  const profile = await profileResponse.json();
  if (!profile.id) {
    return redirect('/?erro=perfil', [clearState]);
  }

  const now = Date.now();
  const username = String(profile.global_name || profile.username || 'Estudante').slice(0, 80);
  const token = randomHex(32);
  const sessionId = await sha256Hex(token);

  await env.DB.batch([
    env.DB.prepare(
      'INSERT INTO users (id, username, avatar, created_at) VALUES (?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET username = excluded.username, avatar = excluded.avatar'
    ).bind(profile.id, username, profile.avatar || null, now),
    env.DB.prepare(
      "INSERT INTO collections (user_id, name, is_public, created_at) SELECT ?, 'Geral', 0, ? WHERE NOT EXISTS (SELECT 1 FROM collections WHERE user_id = ?)"
    ).bind(profile.id, now, profile.id),
    env.DB.prepare('DELETE FROM sessions WHERE expires_at < ?').bind(now),
    env.DB.prepare('INSERT INTO sessions (id, user_id, expires_at) VALUES (?, ?, ?)').bind(
      sessionId,
      profile.id,
      now + SESSION_SECONDS * 1000
    ),
  ]);

  return redirect('/', [cookie('session', token, SESSION_SECONDS), clearState]);
}
