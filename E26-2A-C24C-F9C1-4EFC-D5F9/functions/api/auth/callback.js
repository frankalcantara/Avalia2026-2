import { cookie, cookieValue, hashToken, randomToken, redirect, signSession, SESSION_COOKIE, STATE_COOKIE } from '../../_lib/shared.js';

export async function onRequestGet({ request, env }) {
  const clearState = cookie(STATE_COOKIE, '', 0, request);
  const url = new URL(request.url);
  const state = url.searchParams.get('state');
  const code = url.searchParams.get('code');
  if (!state || !code || !/^[a-f0-9]{64}$/.test(state) || state !== cookieValue(request, STATE_COOKIE)) {
    return redirect('/?auth_error=invalid_state', [clearState]);
  }
  if (!env.DISCORD_CLIENT_ID || !env.DISCORD_CLIENT_SECRET || !env.DISCORD_REDIRECT_URI || !env.SESSION_SECRET || env.SESSION_SECRET.length < 32) {
    return redirect('/?auth_error=not_configured', [clearState]);
  }
  try {
    const tokenResponse = await fetch('https://discord.com/api/oauth2/token', {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: env.DISCORD_CLIENT_ID, client_secret: env.DISCORD_CLIENT_SECRET, grant_type: 'authorization_code', code, redirect_uri: env.DISCORD_REDIRECT_URI })
    });
    if (!tokenResponse.ok) throw new Error('Discord token exchange failed');
    const token = await tokenResponse.json();
    const profileResponse = await fetch('https://discord.com/api/users/@me', { headers: { Authorization: `Bearer ${token.access_token}` } });
    if (!profileResponse.ok) throw new Error('Discord profile fetch failed');
    const profile = await profileResponse.json();
    if (!/^\d{1,22}$/.test(profile.id) || typeof profile.username !== 'string' || !profile.username) throw new Error('Invalid Discord profile');
    const avatar = typeof profile.avatar === 'string' && /^[a-zA-Z0-9_]+$/.test(profile.avatar)
      ? `https://cdn.discordapp.com/avatars/${profile.id}/${profile.avatar}.png?size=128` : null;
    await env.DB.prepare(`INSERT INTO users (id, username, avatar) VALUES (?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET username=excluded.username, avatar=excluded.avatar, updated_at=CURRENT_TIMESTAMP`)
      .bind(profile.id, profile.username, avatar).run();
    const session = randomToken();
    const expires = Math.floor(Date.now() / 1000) + 60 * 60 * 24 * 7;
    await env.DB.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)')
      .bind(await hashToken(session), profile.id, expires).run();
    return redirect('/', [clearState, cookie(SESSION_COOKIE, await signSession(session, env.SESSION_SECRET), 60 * 60 * 24 * 7, request)]);
  } catch (error) {
    console.error('Discord authentication failed', error.message);
    return redirect('/?auth_error=discord', [clearState]);
  }
}
