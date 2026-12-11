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
import { onRequest as middleware } from '../functions/_middleware.js';

const origin = 'https://curriculo.example';
function setup(t) {
  const DB = createD1();
  t.after(() => DB.close());
  return { DB, SESSION_SECRET: 'local-test-secret-with-more-than-thirty-two-characters', DISCORD_CLIENT_ID: 'local-client', DISCORD_CLIENT_SECRET: 'local-secret' };
}
async function authenticated(env, id = '123456789') {
  const token = randomToken();
  const csrf = randomToken();
  await env.DB.prepare('INSERT INTO discord_users(user_id,username,avatar) VALUES(?,?,?)').bind(id, 'Exemplo', 'https://example.com/avatar.png').run();
  await env.DB.prepare('INSERT INTO sessions(token_hash,user_id,csrf_token,expires_at) VALUES(?,?,?,?)').bind(await hash(token), id, csrf, Date.now() + 60000).run();
  return { Cookie: `portfolio_session=${await sign(token, env)}`, Origin: origin, 'X-CSRF-Token': csrf, 'Content-Type': 'application/json' };
}
const context = (env, path, options) => ({ env, request: new Request(origin + path, options) });

test('API recusa gravação anônima, CSRF incorreto, JSON inválido e payload grande', async t => {
  const env = setup(t);
  assert.equal((await saveResume(context(env, '/api/resume', { method: 'PUT', body: '{}' }))).status, 401);
  assert.deepEqual(await (await me(context(env, '/api/me'))).json(), { user: null, csrfToken: null, resume: null });
  const headers = await authenticated(env);
  assert.equal((await saveResume(context(env, '/api/resume', { method: 'PUT', headers: { ...headers, Origin: 'https://atacante.example' }, body: '{}' }))).status, 403);
  assert.equal((await saveResume(context(env, '/api/resume', { method: 'PUT', headers, body: '{' }))).status, 400);
  assert.equal((await saveResume(context(env, '/api/resume', { method: 'PUT', headers, body: 'x'.repeat(524289) }))).status, 413);
  assert.equal((await saveResume(context(env, '/api/resume', { method: 'PUT', headers: { ...headers, 'Content-Type': 'text/plain' }, body: '{}' }))).status, 415);
});

test('CRUD real preserva proprietário e publicação protege rascunhos', async t => {
  const env = setup(t);
  const first = await authenticated(env, '123456789');
  const second = await authenticated(env, '987654321');
  const resume = { ...emptyResume('Ana Exemplo'), user_id: '987654321', published: false, skills: ['JS'] };
  const save = body => saveResume(context(env, '/api/resume', { method: 'PUT', headers: first, body: JSON.stringify(body) }));
  assert.equal((await save(resume)).status, 200);
  assert.equal((await readResume(context(env, '/api/resume?user=123456789'))).status, 404);
  const own = await (await me(context(env, '/api/me', { headers: first }))).json();
  assert.equal(own.resume.fullName, 'Ana Exemplo');
  assert.equal(own.user.user_id, '123456789');
  const other = await (await me(context(env, '/api/me', { headers: second }))).json();
  assert.equal(other.resume.fullName, 'Exemplo');
  assert.equal(other.resume.user_id, undefined);
  assert.equal((await save({ ...resume, published: true })).status, 200);
  const publicResponse = await readResume(context(env, '/api/resume?user=123456789'));
  assert.equal(publicResponse.status, 200);
  assert.equal((await publicResponse.json()).resume.fullName, 'Ana Exemplo');
  assert.equal((await readResume(context(env, '/api/resume?user=123%27%20OR%201=1'))).status, 400);
  await save({ ...resume, published: false });
  assert.equal((await readResume(context(env, '/api/resume?user=123456789'))).status, 404);
});

test('logout revoga sessão no banco e expira cookie', async t => {
  const env = setup(t);
  const headers = await authenticated(env);
  const response = await logout(context(env, '/api/logout', { method: 'POST', headers }));
  assert.equal(response.status, 200);
  assert.match(response.headers.get('Set-Cookie'), /Max-Age=0/);
  assert.equal((await (await me(context(env, '/api/me', { headers }))).json()).user, null);
});

test('OAuth verifica state, consome uma vez, importa perfil e não armazena access_token', async t => {
  const env = setup(t);
  const start = await login(context(env, '/api/auth/discord'));
  assert.equal(start.status, 302);
  const authorization = new URL(start.headers.get('Location'));
  assert.equal(authorization.origin, 'https://discord.com');
  assert.equal(authorization.searchParams.get('scope'), 'identify');
  const state = authorization.searchParams.get('state');
  const cookie = start.headers.get('Set-Cookie').split(';')[0];
  const noCookie = await callback(context(env, `/api/auth/discord/callback?code=x&state=${state}`));
  assert.match(noCookie.headers.get('Location'), /invalid_state/);
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async url => {
    calls++;
    if (String(url).endsWith('/oauth2/token')) return Response.json({ access_token: 'discord-token-for-test' });
    return Response.json({ id: '123456789', username: 'ana', avatar: 'abcdef123' });
  };
  t.after(() => { globalThis.fetch = originalFetch; });
  const response = await callback(context(env, `/api/auth/discord/callback?code=x&state=${state}`, { headers: { Cookie: cookie } }));
  assert.equal(response.headers.get('Location'), '/?login=success');
  assert.equal(calls, 2);
  const cookies = response.headers.getSetCookie();
  assert.ok(cookies.some(value => value.startsWith('portfolio_session=') && value.includes('HttpOnly') && value.includes('Secure')));
  assert.equal((await env.DB.prepare('SELECT username FROM discord_users WHERE user_id=?').bind('123456789').first()).username, 'ana');
  const stored = await env.DB.prepare('SELECT token_hash,csrf_token FROM sessions').first();
  assert.match(stored.token_hash, /^[a-f0-9]{64}$/);
  assert.ok(!JSON.stringify(stored).includes('discord-token-for-test'));
  const replay = await callback(context(env, `/api/auth/discord/callback?code=x&state=${state}`, { headers: { Cookie: cookie } }));
  assert.match(replay.headers.get('Location'), /expired_state/);
  assert.equal(calls, 2);
});

test('middleware aplica no-store e oculta detalhes de exceções', async () => {
  const request = new Request(origin + '/api/resume');
  const good = await middleware({ request, next: async () => Response.json({ ok: true }) });
  assert.equal(good.headers.get('Cache-Control'), 'no-store');
  assert.equal(good.headers.get('X-Content-Type-Options'), 'nosniff');
  const originalError = console.error;
  console.error = () => {};
  try {
    const failure = await middleware({ request, next: async () => { throw new Error('sensitive-database-secret'); } });
    assert.equal(failure.status, 503);
    assert.ok(!(await failure.text()).includes('sensitive-database-secret'));
  } finally { console.error = originalError; }
});

test('middleware recusa métodos incorretos e APIs inexistentes sem executar a rota', async () => {
  let executed = false;
  const next = async () => { executed = true; return new Response('unexpected'); };
  const wrongMethod = await middleware({ request: new Request(origin + '/api/resume', { method: 'DELETE' }), next });
  assert.equal(wrongMethod.status, 405);
  assert.equal(wrongMethod.headers.get('Allow'), 'GET, PUT');
  const missingRoute = await middleware({ request: new Request(origin + '/api/missing'), next });
  assert.equal(missingRoute.status, 404);
  assert.equal(executed, false);
});
