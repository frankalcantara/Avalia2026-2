import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { onRequestGet as listKudos, onRequestPost as createKudos } from '../functions/api/kudos.js';
import { onRequestGet as getMe } from '../functions/api/me.js';
import { onRequestPost as logout } from '../functions/api/auth/logout.js';
import { onRequestGet as callback } from '../functions/api/auth/callback.js';
import { hashToken, signSession } from '../functions/_lib/shared.js';

const base = 'https://board.example';
const secret = 'test-secret-with-more-than-32-characters';
function database() {
  const sql = new DatabaseSync(':memory:');
  sql.exec(readFileSync(new URL('../migrations/0001_init.sql', import.meta.url), 'utf8'));
  return {
    sql,
    prepare(query) {
      let values = [];
      return {
        bind(...v) { values = v; return this; },
        async first() { return sql.prepare(query).get(...values) ?? null; },
        async all() { return { results: sql.prepare(query).all(...values) }; },
        async run() { const info = sql.prepare(query).run(...values); return { meta: { last_row_id: Number(info.lastInsertRowid) } }; }
      };
    }
  };
}
async function setup() {
  const DB = database();
  const env = { DB, SESSION_SECRET: secret };
  DB.sql.prepare('INSERT INTO users (id, username) VALUES (?, ?)').run('1', 'Alice');
  DB.sql.prepare('INSERT INTO users (id, username) VALUES (?, ?)').run('2', 'Bob');
  const token = 'a'.repeat(64);
  DB.sql.prepare('INSERT INTO sessions VALUES (?, ?, ?)').run(await hashToken(token), '1', Math.floor(Date.now() / 1000) + 3600);
  const cookie = 'kudos_session=' + await signSession(token, secret);
  return { DB, env, cookie };
}
function req(path, { method = 'GET', cookie, origin, body, type = 'application/json' } = {}) {
  const headers = new Headers();
  if (cookie) headers.set('Cookie', cookie);
  if (origin) headers.set('Origin', origin);
  if (body !== undefined && type) headers.set('Content-Type', type);
  return new Request(base + path, { method, headers, ...(body === undefined ? {} : { body: typeof body === 'string' ? body : JSON.stringify(body) }) });
}
const valid = { recipient_id: '2', badge: 'Ajuda no projeto', message: 'Obrigado pela ajuda!' };

test('mutações exigem sessão e mesma origem; rejeitam conteúdo inválido', async () => {
  const { env, cookie, DB } = await setup();
  const post = (body, opts = {}) => createKudos({ env, request: req('/api/kudos', { method: 'POST', body, cookie, ...opts }) });
  assert.equal((await post(valid, { cookie: undefined })).status, 401);
  assert.equal((await post(valid, { origin: 'https://attacker.example' })).status, 403);
  assert.equal((await post(valid, { type: 'text/plain' })).status, 415);
  assert.equal((await post('{bad json')).status, 400);
  assert.equal((await post({ ...valid, recipient_id: '1' })).status, 400);
  assert.equal((await post({ ...valid, recipient_id: 'not-an-id' })).status, 400);
  assert.equal((await post({ ...valid, recipient_id: '999' })).status, 404);
  assert.equal((await post({ ...valid, badge: 'forjado' })).status, 400);
  assert.equal((await post({ ...valid, message: ' '.repeat(10) })).status, 400);
  assert.equal((await post({ ...valid, message: 'x'.repeat(281) })).status, 400);
  assert.equal(DB.sql.prepare('SELECT COUNT(*) AS n FROM kudos').get().n, 0);
  assert.throws(() => DB.sql.prepare('INSERT INTO kudos (sender_id, recipient_id, badge, message) VALUES (?, ?, ?, ?)').run('1', '1', valid.badge, valid.message));
});

test('salva reconhecimento e filtra por enviados e recebidos', async () => {
  const { env, cookie } = await setup();
  const created = await createKudos({ env, request: req('/api/kudos', { method: 'POST', cookie, body: { ...valid, message: '  Valeu!  ' } }) });
  assert.equal(created.status, 201);
  assert.equal((await created.json()).kudos.message, 'Valeu!');
  for (const query of ['?direction=sent&user_id=1', '?direction=received&user_id=2']) {
    const result = await listKudos({ env, request: req('/api/kudos' + query) });
    assert.equal((await result.json()).kudos.length, 1);
  }
  const empty = await listKudos({ env, request: req('/api/kudos?direction=received&user_id=1') });
  assert.equal((await empty.json()).kudos.length, 0);
  assert.equal((await listKudos({ env, request: req('/api/kudos?direction=sent&user_id=1%20OR%201=1') })).status, 400);
});

test('sessão adulterada ou expirada não autentica; logout invalida sessão', async () => {
  const { env, cookie, DB } = await setup();
  assert.equal((await (await getMe({ env, request: req('/api/me', { cookie }) })).json()).user.id, '1');
  assert.equal((await (await getMe({ env, request: req('/api/me', { cookie: cookie.slice(0, -1) + (cookie.endsWith('0') ? '1' : '0') }) })).json()).user, null);
  assert.equal((await logout({ env, request: req('/api/auth/logout', { method: 'POST', cookie, origin: 'https://attacker.example' }) })).status, 403);
  assert.equal((await logout({ env, request: req('/api/auth/logout', { method: 'POST', cookie, origin: base }) })).status, 200);
  assert.equal((await (await getMe({ env, request: req('/api/me', { cookie }) })).json()).user, null);
  DB.sql.prepare('INSERT INTO sessions VALUES (?, ?, ?)').run(await hashToken('a'.repeat(64)), '1', 1);
  assert.equal((await (await getMe({ env, request: req('/api/me', { cookie }) })).json()).user, null);
});

test('callback OAuth rejeita state incompatível antes de chamar Discord', async () => {
  const { env } = await setup();
  const response = await callback({ env, request: req('/api/auth/callback?code=abc&state=' + 'a'.repeat(64), { cookie: 'kudos_oauth_state=' + 'b'.repeat(64) }) });
  assert.equal(response.status, 302);
  assert.equal(response.headers.get('location'), '/?auth_error=invalid_state');
});

test('callback OAuth válido importa perfil e cria sessão utilizável', async () => {
  const { env } = await setup();
  Object.assign(env, { DISCORD_CLIENT_ID: 'client', DISCORD_CLIENT_SECRET: 'secret', DISCORD_REDIRECT_URI: base + '/api/auth/discord/callback' });
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, options) => {
    calls.push({ url, options });
    if (url === 'https://discord.com/api/oauth2/token') return Response.json({ access_token: 'mock-access-token' });
    if (url === 'https://discord.com/api/users/@me') return Response.json({ id: '3', username: 'Carla', avatar: 'abc123' });
    throw new Error('Unexpected network request');
  };
  try {
    const state = 'c'.repeat(64);
    const response = await callback({ env, request: req('/api/auth/discord/callback?code=abc&state=' + state, { cookie: 'kudos_oauth_state=' + state }) });
    assert.equal(response.status, 302);
    assert.equal(response.headers.get('location'), '/');
    assert.equal(calls.length, 2);
    assert.equal(calls[1].options.headers.Authorization, 'Bearer mock-access-token');
    const cookie = response.headers.getSetCookie().find(value => value.startsWith('kudos_session='));
    assert.match(cookie, /HttpOnly/);
    assert.match(cookie, /Secure/);
    const me = await getMe({ env, request: req('/api/me', { cookie: cookie.split(';')[0] }) });
    assert.deepEqual(await me.json(), { user: { id: '3', username: 'Carla', avatar: 'https://cdn.discordapp.com/avatars/3/abc123.png?size=128' } });
  } finally { globalThis.fetch = originalFetch; }
});
