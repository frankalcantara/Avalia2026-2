import { cookie, cookieValue, hashToken, randomToken, redirect, signSession, SESSION_COOKIE, STATE_COOKIE } from '../../_lib/shared.js';

const SESSION_SECONDS = 7 * 24 * 60 * 60;

async function discordProfile(code, env) {
  const form = new URLSearchParams();
  form.set('client_id', env.DISCORD_CLIENT_ID);
  form.set('client_secret', env.DISCORD_CLIENT_SECRET);
  form.set('grant_type', 'authorization_code');
  form.set('code', code);
  form.set('redirect_uri', env.DISCORD_REDIRECT_URI);
  const tokenResponse = await fetch('https://discord.com/api/oauth2/token', {
    method:'POST', headers:{'Content-Type':'application/x-www-form-urlencoded'}, body:form
  });
  if (!tokenResponse.ok) throw new Error('Token Discord indisponível');
  const token = await tokenResponse.json();
  if (typeof token.access_token !== 'string' || !token.access_token) throw new Error('Token Discord inválido');
  const profileResponse = await fetch('https://discord.com/api/users/@me', { headers:{Authorization:'Bearer ' + token.access_token} });
  if (!profileResponse.ok) throw new Error('Perfil Discord indisponível');
  const profile = await profileResponse.json();
  if (typeof profile.id !== 'string' || !/^\d{1,22}$/.test(profile.id) || typeof profile.username !== 'string' || !profile.username.trim()) throw new Error('Perfil Discord inválido');
  const hash = profile.avatar;
  const avatar = typeof hash === 'string' && /^[a-zA-Z0-9_]+$/.test(hash)
    ? 'https://cdn.discordapp.com/avatars/' + profile.id + '/' + hash + '.png?size=128' : null;
  return {id:profile.id, username:profile.username, avatar};
}

export async function onRequestGet({request,env}) {
  const clear = cookie(STATE_COOKIE, '', 0, request);
  const params = new URL(request.url).searchParams;
  const supplied = params.get('state') ?? '';
  const code = params.get('code') ?? '';
  if (!code || !/^[a-f0-9]{64}$/.test(supplied) || supplied !== cookieValue(request, STATE_COOKIE)) {
    return redirect('/?auth_error=invalid_state', [clear]);
  }
  if (!env.DISCORD_CLIENT_ID || !env.DISCORD_CLIENT_SECRET || !env.DISCORD_REDIRECT_URI || typeof env.SESSION_SECRET !== 'string' || env.SESSION_SECRET.length < 32) {
    return redirect('/?auth_error=not_configured', [clear]);
  }
  try {
    const profile = await discordProfile(code, env);
    await env.DB.prepare('INSERT INTO users (id,username,avatar) VALUES (?,?,?) ON CONFLICT(id) DO UPDATE SET username=excluded.username,avatar=excluded.avatar,updated_at=CURRENT_TIMESTAMP')
      .bind(profile.id, profile.username, profile.avatar).run();
    const token = randomToken();
    await env.DB.prepare('INSERT INTO sessions (token_hash,user_id,expires_at) VALUES (?,?,?)')
      .bind(await hashToken(token), profile.id, Math.floor(Date.now() / 1000) + SESSION_SECONDS).run();
    const signed = await signSession(token, env.SESSION_SECRET);
    return redirect('/', [clear, cookie(SESSION_COOKIE, signed, SESSION_SECONDS, request)]);
  } catch (error) {
    console.error('Falha no login Discord:', error.message);
    return redirect('/?auth_error=discord', [clear]);
  }
}
