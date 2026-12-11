import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { onRequestGet as getMe } from '../functions/api/me.js';
import { onRequestPost as logout } from '../functions/api/auth/logout.js';
import { onRequestGet as callback } from '../functions/api/auth/callback.js';
import { onRequestGet as listCharacters, onRequestPost as createCharacter } from '../functions/api/characters.js';
import { onRequestPut as updateCharacter, onRequestDelete as deleteCharacter } from '../functions/api/characters/[id].js';
import { onRequestGet as listRolls, onRequestPost as createRoll } from '../functions/api/rolls.js';
import { hashToken, signSession } from '../functions/_lib/shared.js';

const base = 'https://rpg.example';
const secret = 'integration-test-session-secret-at-least-32-bytes';
function database() {
  const sql = new DatabaseSync(':memory:');
  sql.exec(readFileSync(new URL('../migrations/0001_init.sql', import.meta.url), 'utf8'));
  return { sql, prepare(query) { let values = []; return {
    bind(...v) { values = v; return this; },
    async first() { return sql.prepare(query).get(...values) ?? null; },
    async all() { return { results: sql.prepare(query).all(...values) }; },
    async run() { const result = sql.prepare(query).run(...values); return { success: true, meta: { last_row_id: Number(result.lastInsertRowid), changes: Number(result.changes) } }; }
  }; } };
}
async function setup() {
  const DB = database();
  const env = { DB, SESSION_SECRET: secret };
  const cookies = {};
  for (const [id, name, letter] of [['1', 'Alice', 'a'], ['2', 'Bob', 'b']]) {
    DB.sql.prepare('INSERT INTO users (id, username) VALUES (?, ?)').run(id, name);
    const token = letter.repeat(64);
    DB.sql.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)').run(await hashToken(token), id, Math.floor(Date.now() / 1000) + 3600);
    cookies[id] = 'rpg_session=' + await signSession(token, secret);
  }
  return { env, DB, cookies };
}
function req(path, { method = 'GET', cookie, origin, body, type = 'application/json' } = {}) {
  const headers = new Headers();
  if (cookie) headers.set('Cookie', cookie);
  if (origin) headers.set('Origin', origin);
  if (body !== undefined && type) headers.set('Content-Type', type);
  return new Request(base + path, { method, headers, ...(body === undefined ? {} : { body: typeof body === 'string' ? body : JSON.stringify(body) }) });
}
const valid = { name: 'Lina', class_name: 'Maga', attributes: { strength: 13, dexterity: 8, constitution: 10, intelligence: 17, wisdom: 12, charisma: 9 } };
const rejected = response => assert.ok(response.status >= 400 && response.status < 500, `Esperava erro 4xx, recebi ${response.status}`);
function context(env, cookie, method, path, body, params = {}) { return { env, request: req(path, { method, cookie, body }), params }; }

test('sessão assinada, sessão adulterada, encerramento e state OAuth', async () => {
  const { env, cookies } = await setup();
  const me = async cookie => (await (await getMe(context(env, cookie, 'GET', '/api/me'))).json()).user;
  assert.equal((await me(cookies['1'])).id, '1');
  assert.equal(await me(cookies['1'].slice(0, -1) + (cookies['1'].endsWith('0') ? '1' : '0')), null);
  const state = 'a'.repeat(64);
  const denied = await callback({ env, request: req('/api/auth/callback?code=abc&state=' + state, { cookie: 'rpg_oauth_state=' + 'b'.repeat(64) }) });
  assert.equal(denied.status, 302);
  assert.equal(denied.headers.get('location'), '/?auth_error=invalid_state');
  assert.equal((await logout(context(env, cookies['1'], 'POST', '/api/auth/logout'))).status, 200);
  assert.equal(await me(cookies['1']), null);
});

test('OAuth importa ID, nome e avatar e cria sessão autenticada', async () => {
  const { env } = await setup();
  Object.assign(env, { DISCORD_CLIENT_ID: 'client', DISCORD_CLIENT_SECRET: 'secret', DISCORD_REDIRECT_URI: base + '/api/auth/discord/callback' });
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, options) => {
    if (url === 'https://discord.com/api/oauth2/token') return Response.json({ access_token: 'mock-access-token' });
    if (url === 'https://discord.com/api/users/@me') {
      assert.equal(options.headers.Authorization, 'Bearer mock-access-token');
      return Response.json({ id: '3', username: 'Carla', avatar: 'abc123' });
    }
    throw new Error('Unexpected network request');
  };
  try {
    const state = 'c'.repeat(64);
    const response = await callback({ env, request: req('/api/auth/discord/callback?code=abc&state=' + state, { cookie: 'rpg_oauth_state=' + state }) });
    assert.equal(response.status, 302);
    assert.equal(response.headers.get('location'), '/');
    const session = response.headers.getSetCookie().find(value => value.startsWith('rpg_session='));
    assert.match(session, /HttpOnly/);
    assert.match(session, /Secure/);
    const me = await getMe(context(env, session.split(';')[0], 'GET', '/api/me'));
    assert.deepEqual(await me.json(), { user: { id: '3', username: 'Carla', avatar: 'https://cdn.discordapp.com/avatars/3/abc123.png?size=128' } });
  } finally { globalThis.fetch = originalFetch; }
});

test('criação rejeita sessão ausente, origem cruzada e atributos manipulados', async () => {
  const { env, cookies, DB } = await setup();
  const call = (body, options = {}) => createCharacter({ env, request: req('/api/characters', { method: 'POST', cookie: cookies['1'], body, ...options }) });
  rejected(await call(valid, { cookie: undefined }));
  rejected(await call(valid, { origin: 'https://untrusted.example' }));
  rejected(await call('{not-json'));
  rejected(await call({ ...valid, name: '' }));
  rejected(await call({ ...valid, attributes: { ...valid.attributes, strength: 99 } }));
  rejected(await call({ ...valid, attributes: { ...valid.attributes, strength: 1.5 } }));
  assert.equal(DB.sql.prepare('SELECT COUNT(*) AS n FROM characters').get().n, 0);
});

test('cada jogador altera e consulta somente as próprias fichas', async () => {
  const { env, cookies } = await setup();
  const created = await createCharacter(context(env, cookies['1'], 'POST', '/api/characters', valid));
  assert.equal(created.status, 201);
  const character = (await created.json()).character;
  assert.equal(character.name, valid.name);
  assert.equal(character.attributes.strength, 13);
  const id = String(character.id);
  const params = { id };
  let alice = (await (await listCharacters(context(env, cookies['1'], 'GET', '/api/characters'))).json()).characters;
  let bob = (await (await listCharacters(context(env, cookies['2'], 'GET', '/api/characters'))).json()).characters;
  assert.equal(alice.length, 1);
  assert.equal(bob.length, 0);
  rejected(await updateCharacter(context(env, cookies['2'], 'PUT', '/api/characters/' + id, { ...valid, name: 'Intruso' }, params)));
  rejected(await deleteCharacter(context(env, cookies['2'], 'DELETE', '/api/characters/' + id, undefined, params)));
  const updated = await updateCharacter(context(env, cookies['1'], 'PUT', '/api/characters/' + id, { ...valid, name: 'Lina alterada' }, params));
  assert.equal(updated.status, 200);
  assert.equal((await updated.json()).character.name, 'Lina alterada');
});

test('dados e modificadores são calculados no servidor e aparecem no histórico compartilhado', async () => {
  const { env, cookies } = await setup();
  const created = await createCharacter(context(env, cookies['1'], 'POST', '/api/characters', valid));
  const id = String((await created.json()).character.id);
  const roll = (body, cookie = cookies['1']) => createRoll(context(env, cookie, 'POST', '/api/rolls', body));
  rejected(await roll({ character_id: id, die: 100, attribute: 'strength' }));
  rejected(await roll({ character_id: id, die: 20, attribute: 'hacked' }));
  rejected(await roll({ character_id: id, die: 20, attribute: 'strength' }, cookies['2']));
  for (const die of [4, 6, 8, 10, 12, 20]) {
    const response = await roll({ character_id: id, die, attribute: 'strength', value: 999, modifier: 999, total: 999 });
    assert.equal(response.status, 201);
    const result = (await response.json()).roll;
    assert.ok(Number.isInteger(result.value) && result.value >= 1 && result.value <= die);
    assert.equal(result.modifier, 1);
    assert.equal(result.total, result.value + 1);
    assert.equal(result.author_id, '1');
    assert.ok(result.created_at);
  }
  const history = await listRolls(context(env, cookies['2'], 'GET', '/api/rolls'));
  const rolls = (await history.json()).rolls;
  assert.equal(rolls.length, 6);
  assert.ok(rolls.every(entry => entry.author_name === 'Alice'));
});

test('histórico sobrevive à exclusão da ficha', async () => {
  const { env, cookies } = await setup();
  const created = await createCharacter(context(env, cookies['1'], 'POST', '/api/characters', valid));
  const id = String((await created.json()).character.id);
  assert.equal((await createRoll(context(env, cookies['1'], 'POST', '/api/rolls', { character_id: id, die: 20, attribute: 'intelligence' }))).status, 201);
  assert.equal((await deleteCharacter(context(env, cookies['1'], 'DELETE', '/api/characters/' + id, undefined, { id }))).status, 200);
  const rolls = (await (await listRolls(context(env, cookies['2'], 'GET', '/api/rolls'))).json()).rolls;
  assert.equal(rolls.length, 1);
  assert.equal(rolls[0].character_name, 'Lina');
});
