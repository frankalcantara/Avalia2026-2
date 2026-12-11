import test from 'node:test';
import assert from 'node:assert/strict';
import { createD1 } from './d1.mjs';
import { randomToken, hash, sign } from '../functions/_lib/security.js';
import { emptyResume } from '../functions/_lib/resume.js';
import { onRequestGet as me } from '../functions/api/me.js';
import { onRequestGet as readResume, onRequestPut as saveResume } from '../functions/api/resume.js';
import { onRequestPost as logout } from '../functions/api/logout.js';
import { onRequestGet as login } from '../functions/api/auth/discord.js';
import { onRequestGet as callback } from '../functions/api/auth/discord/callback.js';
import { onRequestGet as status } from '../functions/api/status.js';

const origin = 'https://curriculo.example';
const context = (env, path, options) => ({ env, request: new Request(origin + path, options) });
function setup(t) {
  const DB = createD1(); t.after(() => DB.close());
  return { DB, SESSION_SECRET: 'local-test-secret-with-more-than-thirty-two-characters', DISCORD_CLIENT_ID: 'local-client', DISCORD_CLIENT_SECRET: 'local-secret' };
}
async function auth(env, id) {
  const token = randomToken(), csrf = randomToken();
  await env.DB.prepare('INSERT INTO discord_users(user_id,username,avatar) VALUES(?,?,?)').bind(id, 'Exemplo', 'https://example.com/avatar.png').run();
  await env.DB.prepare('INSERT INTO sessions(token_hash,user_id,csrf_token,expires_at) VALUES(?,?,?,?)').bind(await hash(token), id, csrf, Date.now() + 60000).run();
  return { Cookie: `portfolio_session=${await sign(token, env)}`, Origin: origin, 'X-CSRF-Token': csrf, 'Content-Type': 'application/json' };
}
async function oauthStart(env) {
  const response = await login(context(env, '/api/auth/discord'));
  return { state: new URL(response.headers.get('Location')).searchParams.get('state'), Cookie: response.headers.get('Set-Cookie').split(';')[0] };
}

test('OAuth expirado e consentimento negado não criam sessões e invalidam state', async t => {
  const env = setup(t);
  const expired = await oauthStart(env);
  await env.DB.prepare('UPDATE oauth_states SET expires_at=0').run();
  const timeout = await callback(context(env, `/api/auth/discord/callback?code=x&state=${expired.state}`, { headers: { Cookie: expired.Cookie } }));
  assert.match(timeout.headers.get('Location'), /expired_state/);
  assert.match(timeout.headers.get('Set-Cookie'), /Max-Age=0/);
  const denied = await oauthStart(env);
  const response = await callback(context(env, `/api/auth/discord/callback?error=access_denied&state=${denied.state}`, { headers: { Cookie: denied.Cookie } }));
  assert.match(response.headers.get('Location'), /access_denied/);
  assert.equal((await env.DB.prepare('SELECT count(*) AS total FROM sessions').first()).total, 0);
  assert.equal((await env.DB.prepare('SELECT count(*) AS total FROM oauth_states').first()).total, 0);
});

test('OAuth rejeita falha de troca de token e perfil Discord inválido sem autenticar', async t => {
  const env = setup(t), originalFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = originalFetch; });
  for (const scenario of ['token', 'profile']) {
    const { state, Cookie } = await oauthStart(env);
    globalThis.fetch = async url => String(url).endsWith('/oauth2/token')
      ? scenario === 'token' ? Response.json({ error: 'invalid_grant' }, { status: 400 }) : Response.json({ access_token: 'test-token' })
      : Response.json({ id: 'not-a-discord-id', username: 'Exemplo', avatar: null });
    const response = await callback(context(env, `/api/auth/discord/callback?code=x&state=${state}`, { headers: { Cookie } }));
    assert.match(response.headers.get('Location'), scenario === 'token' ? /token_exchange_failed/ : /invalid_profile/);
    assert.ok(!response.headers.getSetCookie().some(c => c.startsWith('portfolio_session=') && !c.includes('Max-Age=0')));
  }
  assert.equal((await env.DB.prepare('SELECT count(*) AS total FROM sessions').first()).total, 0);
  assert.equal((await env.DB.prepare('SELECT count(*) AS total FROM discord_users').first()).total, 0);
});

test('Logout requer CSRF e revoga somente a sessão atual', async t => {
  const env = setup(t), first = await auth(env, '123456789'), second = await auth(env, '987654321');
  assert.equal((await logout(context(env, '/api/logout', { method: 'POST' }))).status, 401);
  assert.equal((await logout(context(env, '/api/logout', { method: 'POST', headers: { ...first, 'X-CSRF-Token': second['X-CSRF-Token'] } }))).status, 403);
  assert.equal((await logout(context(env, '/api/logout', { method: 'POST', headers: first }))).status, 200);
  assert.equal((await (await me(context(env, '/api/me', { headers: first }))).json()).user, null);
  assert.equal((await (await me(context(env, '/api/me', { headers: second }))).json()).user.user_id, '987654321');
});

test('Configuração OAuth incompleta ou segredo curto retorna 503 sem anunciar prontidão', async t => {
  const env = setup(t);
  for (const config of [{ SESSION_SECRET: 'curto' }, { DISCORD_CLIENT_ID: '' }, { DISCORD_CLIENT_SECRET: '' }]) {
    const incomplete = { ...env, ...config };
    assert.equal((await login(context(incomplete, '/api/auth/discord'))).status, 503);
    assert.equal((await callback(context(incomplete, '/api/auth/discord/callback'))).status, 503);
    assert.equal((await (await status({ env: incomplete })).json()).discordOAuthConfigured, false);
  }
});

test('Currículo grande dentro dos limites por campo persiste e reaparece integralmente', async t => {
  const env = setup(t), headers = await auth(env, '123456789');
  const resume = { ...emptyResume('Currículo extenso'), published: true,
    projects: Array.from({ length: 20 }, (_, i) => ({ name: `Projeto ${i}`, description: 'ç'.repeat(2000), url: 'https://example.com' })),
    experience: Array.from({ length: 20 }, (_, i) => ({ role: `Atuação ${i}`, company: 'Organização', start: '2020', end: '2026', description: 'ç'.repeat(2000) })) };
  const body = JSON.stringify(resume);
  assert.ok(new TextEncoder().encode(body).length > 65536);
  const response = await saveResume(context(env, '/api/resume', { method: 'PUT', headers, body }));
  assert.equal(response.status, 200);
  const publicResume = await (await readResume(context(env, '/api/resume?user=123456789'))).json();
  assert.equal(publicResume.resume.experience[19].description.length, 2000);
  assert.equal(publicResume.resume.projects[19].description.length, 2000);
});

test('Media type JSON deve ser exato e aceita parâmetro charset', async t => {
  const env = setup(t), headers = await auth(env, '123456789');
  const body = JSON.stringify(emptyResume('Ana Exemplo'));
  for (const contentType of ['application/json-malicious', 'application/jsonp', 'text/json']) {
    assert.equal((await saveResume(context(env, '/api/resume', { method: 'PUT', headers: { ...headers, 'Content-Type': contentType }, body }))).status, 415);
  }
  assert.equal((await saveResume(context(env, '/api/resume', { method: 'PUT', headers: { ...headers, 'Content-Type': 'application/json; charset=utf-8' }, body }))).status, 200);
});
