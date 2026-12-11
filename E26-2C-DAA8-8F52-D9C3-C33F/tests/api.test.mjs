// Teste de integração: roda as Functions reais contra um SQLite em memória que imita a API do D1.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { sha, dailyWord } from '../functions/lib/util.js';
import { onRequestPost as guess } from '../functions/api/guess.js';
import { onRequestGet as state } from '../functions/api/state.js';
import { onRequestGet as login } from '../functions/api/auth/discord.js';

function d1(db) {
  return {
    prepare(sql) {
      const st = db.prepare(sql);
      const stmt = (...a) => ({
        first: async () => st.get(...a) ?? null,
        all: async () => ({ results: st.all(...a) }),
        run: async () => { st.run(...a); return {}; },
        _run: () => st.run(...a)
      });
      return { bind: stmt, ...stmt() };
    },
    async batch(list) {
      db.exec('BEGIN');
      try { for (const s of list) s._run(); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; }
    }
  };
}
async function setup() {
  const db = new DatabaseSync(':memory:');
  db.exec(fs.readFileSync(new URL('../migrations/0001_init.sql', import.meta.url), 'utf8'));
  db.prepare("INSERT INTO users(id,username,name,avatar) VALUES('1','mt','Mt','x')").run();
  db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(await sha('tok'), '1', Date.now() + 1e6);
  return { DB: d1(db), WORD_SALT: 'segredo-de-teste' };
}
const O = 'https://t.dev';
const post = (env, word, o = {}) => guess({ env, request: new Request(O + '/api/guess', {
  method: 'POST', headers: { origin: o.origin ?? O, cookie: o.cookie ?? '__Host-session=tok', 'content-type': 'application/json' }, body: JSON.stringify({ word })
}) });
const get = env => state({ env, request: new Request(O + '/api/state', { headers: { cookie: '__Host-session=tok' } }) });

test('exige login, origem correta e palavra válida', async () => {
  const env = await setup();
  assert.equal((await post(env, 'ABCDE', { cookie: '' })).status, 401);
  assert.equal((await post(env, 'ABCDE', { origin: 'https://evil.dev' })).status, 403);
  assert.equal((await post(env, 'ABC')).status, 400);
});
test('seis erros terminam o jogo, revelam a resposta e bloqueiam a 7a', async () => {
  const env = await setup(), answer = await dailyWord(env);
  for (let i = 1; i <= 6; i++) {
    const d = await (await post(env, 'ZZZZZ')).json();
    assert.equal(d.attempts, i);
    assert.equal(d.status, i < 6 ? 'playing' : 'lost');
    assert.equal(d.answer, i < 6 ? undefined : answer);
  }
  assert.equal((await post(env, 'ZZZZZ')).status, 409);
});
test('acerto grava estatísticas e bloqueia novas tentativas', async () => {
  const env = await setup(), answer = await dailyWord(env);
  await post(env, 'ZZZZZ');
  const d = await (await post(env, answer)).json();
  assert.deepEqual([d.status, d.attempts, d.stats.won, d.stats.streak], ['won', 2, 1, 1]);
  assert.equal(d.stats.dist[1], 1);
  assert.equal((await post(env, 'ZZZZZ')).status, 409);
});
test('recarregar a página mantém as tentativas e não vaza a resposta', async () => {
  const env = await setup(), answer = await dailyWord(env);
  await post(env, 'ZZZZZ'); await post(env, 'ZZZZZ');
  const txt = await (await get(env)).text(), s = JSON.parse(txt);
  assert.equal(s.guesses.length, 2);
  assert.equal(s.status, 'playing');
  assert.ok(!txt.includes(answer));
});
test('login redireciona ao Discord com state em cookie', async () => {
  const r = await login({ env: { DISCORD_CLIENT_ID: '123' }, request: new Request(O + '/api/auth/discord') });
  assert.equal(r.status, 302);
  assert.match(r.headers.get('location'), /discord\.com\/oauth2\/authorize\?.*client_id=123/);
  assert.match(r.headers.get('set-cookie'), /__Host-oauth=\w+.*HttpOnly/);
});

test('status mostra D1 e OAuth configurados', async () => {
  const { onRequest } = await import('../functions/api/status.js');
  const env = { ...(await setup()), DISCORD_CLIENT_ID: '1' };
  const r = await onRequest({ env, request: new Request(O + '/api/status', { headers: { cookie: '__Host-session=tok' } }) });
  const d = await r.json();
  assert.deepEqual([d.ok, d.d1Connected, d.discordOAuthConfigured, d.sessionUser.id], [true, true, true, '1']);
});
test('callback fica na rota oficial e recusa state inválido', async () => {
  const { onRequestGet } = await import('../functions/api/auth/discord/callback.js');
  const r = await onRequestGet({ env: {}, request: new Request(O + '/api/auth/discord/callback?code=x&state=y') });
  assert.equal(r.status, 400);
});
