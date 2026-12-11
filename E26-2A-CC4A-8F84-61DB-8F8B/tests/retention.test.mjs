/**
 * tests/retention.test.mjs — expurgo best-effort das tabelas de retenção.
 *
 * Prova que:
 *  1. `consumeRateLimit` remove janelas antigas e continua aplicando o limite
 *     dentro da janela corrente;
 *  2. `createSession` remove sessões expiradas/revogadas antigas e mantém a
 *     sessão recém-criada válida;
 *  3. falha do `DELETE` de limpeza não derruba `consumeRateLimit` nem
 *     `createSession`;
 *  4. `/api/auth/discord` sem `DISCORD_CLIENT_ID` devolve 503 CONFIG_MISSING e
 *     não grava state (e, quando configurado, expurga states expirados).
 *
 * Nenhuma migração foi alterada: todas as tabelas já existem em 0001/0002.
 */

import test from "node:test";
import assert from "node:assert/strict";

import { createTestDb } from "./helpers/sqlite-d1.mjs";
import { context, makeRequest, readBody, seedUser } from "./helpers/api.mjs";
import { consumeRateLimit } from "../lib/http.js";
import { SESSION_COOKIE, createSession, randomToken, readSession, sha256Hex } from "../lib/session.js";
import { onRequestGet as discordStartGet } from "../functions/api/auth/discord.js";

const WINDOW_SECONDS = 60;

function windowStartOf(seconds, nowMs = Date.now()) {
  const nowSec = Math.floor(nowMs / 1000);
  return nowSec - (nowSec % seconds);
}

/**
 * Executa `fn(windowStart)` garantindo que a janela fixa não mudou durante o
 * teste (evita flakiness na virada de minuto). `attempt` permite buckets únicos.
 */
async function withStableWindow(seconds, fn) {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const before = windowStartOf(seconds);
    const result = await fn(before, attempt);
    const after = windowStartOf(seconds);
    if (before === after) return result;
  }
  throw new Error("não foi possível estabilizar a janela de teste");
}

async function insertRateLimit(env, bucket, windowStart, count) {
  await env.DB.prepare("INSERT OR REPLACE INTO rate_limits (bucket, window_start, count) VALUES (?, ?, ?)")
    .bind(bucket, windowStart, count)
    .run();
}

async function insertSession(env, { userId, expiresAt, revokedAt = null, createdAt }) {
  const token = randomToken(32);
  const tokenHash = await sha256Hex(token);
  await env.DB.prepare(
    `INSERT INTO sessions (token_hash, user_id, created_at, expires_at, last_seen_at, revoked_at, user_agent)
     VALUES (?, ?, ?, ?, ?, ?, NULL)`,
  )
    .bind(tokenHash, String(userId), createdAt, expiresAt, createdAt, revokedAt)
    .run();
  return { token, tokenHash };
}

/**
 * DB falso que lança em qualquer `DELETE FROM rate_limits|sessions`, delegando o
 * resto ao adapter sqlite real. Prova que a limpeza é best-effort.
 */
function failingDeleteDb(baseDb) {
  const isCleanupDelete = (sql) => /^DELETE\s+FROM\s+(rate_limits|sessions)\b/i.test(String(sql).trim());
  return {
    prepare(sql) {
      if (isCleanupDelete(sql)) {
        return {
          bind() {
            return this;
          },
          async run() {
            throw new Error("D1 delete unavailable");
          },
          async first() {
            throw new Error("D1 delete unavailable");
          },
          async all() {
            throw new Error("D1 delete unavailable");
          },
        };
      }
      return baseDb.prepare(sql);
    },
    batch: (statements) => baseDb.batch(statements),
    exec: (sql) => baseDb.exec(sql),
  };
}

// ---------------------------------------------------------------------------
// 1. Rate limit: expurgo de janelas antigas + limite continua valendo
// ---------------------------------------------------------------------------

test("1) consumeRateLimit expurga janelas antigas e mantém o limite na janela atual", async () => {
  const { env, close } = createTestDb();
  try {
    const outcome = await withStableWindow(WINDOW_SECONDS, async (currentStart, attempt) => {
      const bucket = `games:create:retention:${attempt}`;

      // Janela muito antiga (25 h atrás) — fora da retenção de 24 h, deve sair.
      await insertRateLimit(env, "stale:window", currentStart - 90000, 9);
      // Janela corrente de outro bucket — nunca pode ser tocada.
      await insertRateLimit(env, "other:current", currentStart, 2);

      const results = [];
      for (let i = 0; i < 4; i += 1) {
        results.push(await consumeRateLimit(env, bucket, 3, WINDOW_SECONDS));
      }
      return { bucket, currentStart, results };
    });

    assert.deepEqual(
      outcome.results.map((r) => r.allowed),
      [true, true, true, false],
      "limite 3 deve permitir 3 chamadas e negar a 4ª",
    );
    assert.deepEqual(outcome.results.map((r) => r.remaining), [2, 1, 0, 0]);

    const stale = await env.DB.prepare("SELECT COUNT(*) AS total FROM rate_limits WHERE bucket = ?")
      .bind("stale:window")
      .first();
    assert.equal(Number(stale.total), 0, "janela antiga deve ser removida");

    const other = await env.DB.prepare("SELECT window_start, count FROM rate_limits WHERE bucket = ?")
      .bind("other:current")
      .first();
    assert.ok(other, "janela corrente de outro bucket não pode ser apagada");
    assert.equal(Number(other.window_start), outcome.currentStart);
    assert.equal(Number(other.count), 2);

    const own = await env.DB.prepare("SELECT window_start, count FROM rate_limits WHERE bucket = ?")
      .bind(outcome.bucket)
      .first();
    assert.equal(Number(own.window_start), outcome.currentStart);
    assert.equal(Number(own.count), 3, "contador da janela corrente deve permanecer correto");
  } finally {
    close();
  }
});

// ---------------------------------------------------------------------------
// 2. Sessões: expurgo de expiradas/revogadas antigas + nova sessão válida
// ---------------------------------------------------------------------------

test("2) createSession expurga sessões mortas antigas e mantém a nova sessão válida", async () => {
  const { env, close } = createTestDb();
  try {
    await seedUser(env, "1001", "Host");

    const now = Date.now();
    const iso = (ms) => new Date(ms).toISOString();
    const created = iso(now - 3 * 24 * 60 * 60 * 1000);

    // Expirada há muito tempo.
    const expired = await insertSession(env, {
      userId: "1001",
      createdAt: created,
      expiresAt: iso(now - 2 * 24 * 60 * 60 * 1000),
    });
    // Revogada há mais de um dia.
    const revokedOld = await insertSession(env, {
      userId: "1001",
      createdAt: created,
      expiresAt: iso(now + 60 * 60 * 1000),
      revokedAt: iso(now - 2 * 24 * 60 * 60 * 1000),
    });
    // Revogada agora: fica dentro da carência de 1 dia e deve sobreviver.
    const revokedRecent = await insertSession(env, {
      userId: "1001",
      createdAt: created,
      expiresAt: iso(now + 60 * 60 * 1000),
      revokedAt: iso(now - 1000),
    });

    const { token, expiresAt } = await createSession(env, "1001", makeRequest("/api/me"));

    const rows = await env.DB.prepare("SELECT token_hash FROM sessions").all();
    const hashes = rows.results.map((row) => row.token_hash);
    assert.ok(!hashes.includes(expired.tokenHash), "sessão expirada deve ser removida");
    assert.ok(!hashes.includes(revokedOld.tokenHash), "sessão revogada há >1 dia deve ser removida");
    assert.ok(hashes.includes(revokedRecent.tokenHash), "sessão revogada recente deve permanecer");
    assert.equal(hashes.length, 2, "sobram apenas a revogada recente e a nova sessão");

    assert.ok(new Date(expiresAt).getTime() > Date.now());
    assert.equal(hashes.includes(await sha256Hex(token)), true);

    const session = await readSession(makeRequest("/api/me", { cookie: `${SESSION_COOKIE}=${token}` }), env);
    assert.deepEqual(session, { user_id: "1001", username: "Host", avatar: null });
  } finally {
    close();
  }
});

// ---------------------------------------------------------------------------
// 3. Falha do DELETE de limpeza não quebra a operação principal
// ---------------------------------------------------------------------------

test("3a) falha do DELETE não derruba consumeRateLimit (limite continua valendo)", async () => {
  const { env, close } = createTestDb();
  try {
    const brokenEnv = { ...env, DB: failingDeleteDb(env.DB) };

    const outcome = await withStableWindow(WINDOW_SECONDS, async (_currentStart, attempt) => {
      const bucket = `shots:retention:${attempt}`;
      const results = [];
      for (let i = 0; i < 3; i += 1) {
        results.push(await consumeRateLimit(brokenEnv, bucket, 2, WINDOW_SECONDS));
      }
      return results;
    });

    assert.deepEqual(
      outcome.map((r) => r.allowed),
      [true, true, false],
      "a limpeza falhou, mas o rate limit deve seguir contando normal",
    );
    assert.deepEqual(outcome.map((r) => r.remaining), [1, 0, 0]);
  } finally {
    close();
  }
});

test("3b) falha do DELETE não derruba createSession e a sessão nasce válida", async () => {
  const { env, close } = createTestDb();
  try {
    await seedUser(env, "1002", "Guest");
    const expired = await insertSession(env, {
      userId: "1002",
      createdAt: new Date(Date.now() - 86400000).toISOString(),
      expiresAt: "2020-01-01T00:00:00.000Z",
    });

    const brokenEnv = { ...env, DB: failingDeleteDb(env.DB) };
    const { token } = await createSession(brokenEnv, "1002", makeRequest("/api/me"));

    // Login não foi interrompido e a sessão nova autentica normalmente.
    const session = await readSession(makeRequest("/api/me", { cookie: `${SESSION_COOKIE}=${token}` }), env);
    assert.deepEqual(session, { user_id: "1002", username: "Guest", avatar: null });

    // O DELETE falhou de fato: a linha morta continua lá (nada foi apagado à força).
    const still = await env.DB.prepare("SELECT COUNT(*) AS total FROM sessions WHERE token_hash = ?")
      .bind(expired.tokenHash)
      .first();
    assert.equal(Number(still.total), 1);
  } finally {
    close();
  }
});

// ---------------------------------------------------------------------------
// 5. O expurgo é global: janela curta NÃO pode apagar a janela corrente longa
// ---------------------------------------------------------------------------

test("5) expurgo disparado por janela de 60 s preserva a janela corrente de 1 h", async () => {
  const { env, close } = createTestDb();
  try {
    const nowSec = Math.floor(Date.now() / 1000);
    const longStart = nowSec - (nowSec % 3600); // janela CORRENTE de 1 h
    await insertRateLimit(env, "long:window", longStart, 4);

    // Abrir janela nova de um bucket de 60 s dispara o expurgo global.
    const short = await consumeRateLimit(env, "short:window", 5, 60);
    assert.equal(short.allowed, true);

    const long = await env.DB.prepare("SELECT window_start, count FROM rate_limits WHERE bucket = ?")
      .bind("long:window")
      .first();
    assert.ok(long, "a janela corrente de 1 h não pode ser apagada por um bucket de 60 s");
    assert.equal(Number(long.window_start), longStart);
    assert.equal(Number(long.count), 4, "o contador da janela longa deve permanecer intacto");
  } finally {
    close();
  }
});

// ---------------------------------------------------------------------------
// 4. /api/auth/discord — CONFIG_MISSING não grava state
// ---------------------------------------------------------------------------

test("4a) GET /api/auth/discord sem DISCORD_CLIENT_ID devolve 503 CONFIG_MISSING e não grava state", async () => {
  const { env, close } = createTestDb();
  try {
    // Um state expirado pré-existente: como a rota aborta antes de qualquer
    // escrita, nada é inserido nem removido.
    await env.DB.prepare(
      `INSERT INTO oauth_states (state_hash, created_at, expires_at, consumed_at, redirect_to)
       VALUES (?, ?, ?, NULL, '/')`,
    )
      .bind(await sha256Hex("state-expirado"), "2020-01-01T00:00:00.000Z", "2020-01-01T00:10:00.000Z")
      .run();

    const res = await discordStartGet(
      context(makeRequest("/api/auth/discord"), { DB: env.DB }),
    );
    assert.equal(res.status, 503);
    const body = await readBody(res);
    assert.equal(body.ok, false);
    assert.equal(body.error.code, "CONFIG_MISSING");
    assert.equal(res.headers.get("Cache-Control"), "no-store");

    const count = await env.DB.prepare("SELECT COUNT(*) AS total FROM oauth_states").first();
    assert.equal(Number(count.total), 1, "nenhum state novo pode ser gravado");
    assert.equal(
      "Location" in Object.fromEntries(res.headers.entries()),
      false,
      "não pode redirecionar ao Discord sem configuração",
    );
  } finally {
    close();
  }
});

test("4b) com DISCORD_CLIENT_ID o início do OAuth expurga states expirados", async () => {
  const { env, close } = createTestDb();
  try {
    const now = Date.now();
    await env.DB.prepare(
      `INSERT INTO oauth_states (state_hash, created_at, expires_at, consumed_at, redirect_to)
       VALUES (?, ?, ?, NULL, '/')`,
    )
      .bind(await sha256Hex("state-expirado"), "2020-01-01T00:00:00.000Z", "2020-01-01T00:10:00.000Z")
      .run();

    const fullEnv = { ...env, DISCORD_CLIENT_ID: "fixture-not-a-real-client-id" };
    const res = await discordStartGet(context(makeRequest("/api/auth/discord"), fullEnv));

    assert.equal(res.status, 302);
    assert.match(res.headers.get("Location"), /^https:\/\/discord\.com\/api\/oauth2\/authorize\?/);

    const rows = await env.DB.prepare("SELECT state_hash, expires_at FROM oauth_states").all();
    assert.equal(rows.results.length, 1, "o state expirado deve sair e o novo entrar");
    assert.ok(new Date(rows.results[0].expires_at).getTime() > now, "o state novo ainda é válido");
  } finally {
    close();
  }
});
