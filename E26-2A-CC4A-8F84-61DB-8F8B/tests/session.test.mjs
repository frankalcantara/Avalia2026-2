/**
 * tests/session.test.mjs — sessão opaca: formato, hash, expiração, revogação.
 */

import test from "node:test";
import assert from "node:assert/strict";

import { createTestDb } from "./helpers/sqlite-d1.mjs";
import { makeRequest, seedUser } from "./helpers/api.mjs";
import {
  SESSION_COOKIE,
  clearSessionCookie,
  createSession,
  destroySession,
  parseCookies,
  randomToken,
  readSession,
  requireSession,
  sessionCookie,
  sha256Hex,
} from "../lib/session.js";

test("randomToken(32) produz 43 chars base64url sem padding", () => {
  for (let i = 0; i < 100; i += 1) {
    const token = randomToken(32);
    assert.equal(token.length, 43);
    assert.match(token, /^[A-Za-z0-9_-]{43}$/);
    assert.ok(!token.includes("="));
  }
  // 100 tokens não devem colidir.
  const set = new Set(Array.from({ length: 100 }, () => randomToken(32)));
  assert.equal(set.size, 100);
});

test("sha256Hex é determinístico e devolve 64 hex", async () => {
  const a = await sha256Hex("abc");
  const b = await sha256Hex("abc");
  assert.equal(a, b);
  assert.match(a, /^[0-9a-f]{64}$/);
  assert.equal(a, "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  assert.notEqual(a, await sha256Hex("abd"));
});

test("criação e leitura de sessão", async () => {
  const { env, close } = createTestDb();
  try {
    await seedUser(env, "1001", "Host");

    const { token, expiresAt } = await createSession(env, "1001", makeRequest("/api/me"));
    assert.equal(token.length, 43);
    assert.ok(new Date(expiresAt).getTime() > Date.now());

    // Só o hash é gravado: o token bruto não aparece no banco.
    const row = await env.DB.prepare("SELECT token_hash, user_id FROM sessions").first();
    assert.equal(row.user_id, "1001");
    assert.equal(row.token_hash, await sha256Hex(token));
    assert.notEqual(row.token_hash, token);

    const request = makeRequest("/api/me", { cookie: `${SESSION_COOKIE}=${token}` });
    const session = await readSession(request, env);
    assert.deepEqual(session, { user_id: "1001", username: "Host", avatar: null });

    const { user } = await requireSession(request, env);
    assert.equal(user.user_id, "1001");
  } finally {
    close();
  }
});

test("sessão expirada não é lida", async () => {
  const { env, close } = createTestDb();
  try {
    await seedUser(env, "1001", "Host");
    const { token } = await createSession(env, "1001", makeRequest("/api/me"));

    await env.DB.prepare("UPDATE sessions SET expires_at = ? WHERE user_id = ?")
      .bind("2020-01-01T00:00:00.000Z", "1001")
      .run();

    const request = makeRequest("/api/me", { cookie: `${SESSION_COOKIE}=${token}` });
    assert.equal(await readSession(request, env), null);
    await assert.rejects(() => requireSession(request, env), (err) => {
      assert.equal(err.code, "UNAUTHENTICATED");
      assert.equal(err.status, 401);
      return true;
    });
  } finally {
    close();
  }
});

test("sessão revogada não é lida", async () => {
  const { env, close } = createTestDb();
  try {
    await seedUser(env, "1001", "Host");
    const { token } = await createSession(env, "1001", makeRequest("/api/me"));

    await env.DB.prepare("UPDATE sessions SET revoked_at = ? WHERE user_id = ?")
      .bind(new Date().toISOString(), "1001")
      .run();

    const request = makeRequest("/api/me", { cookie: `${SESSION_COOKIE}=${token}` });
    assert.equal(await readSession(request, env), null);
  } finally {
    close();
  }
});

test("destroySession revoga de verdade (DELETE da linha)", async () => {
  const { env, close } = createTestDb();
  try {
    await seedUser(env, "1001", "Host");
    const { token } = await createSession(env, "1001", makeRequest("/api/me"));
    const request = makeRequest("/api/me", { cookie: `${SESSION_COOKIE}=${token}` });

    assert.ok(await readSession(request, env));
    assert.equal(await destroySession(request, env), true);
    assert.equal(await readSession(request, env), null);

    const count = await env.DB.prepare("SELECT COUNT(*) AS total FROM sessions").first();
    assert.equal(Number(count.total), 0);
  } finally {
    close();
  }
});

test("cookie forjado (bn_session=abc) devolve null", async () => {
  const { env, close } = createTestDb();
  try {
    await seedUser(env, "1001", "Host");

    assert.equal(await readSession(makeRequest("/api/me", { cookie: "bn_session=abc" }), env), null);
    assert.equal(await readSession(makeRequest("/api/me", { cookie: "" }), env), null);
    assert.equal(await readSession(makeRequest("/api/me"), env), null);

    // 43 chars válidos, mas token desconhecido.
    const fake = randomToken(32);
    assert.equal(
      await readSession(makeRequest("/api/me", { cookie: `${SESSION_COOKIE}=${fake}` }), env),
      null,
    );

    // 43 chars, porém com caracteres fora do alfabeto base64url.
    assert.equal(
      await readSession(makeRequest("/api/me", { cookie: `${SESSION_COOKIE}=${"a".repeat(42)}+` }), env),
      null,
    );
  } finally {
    close();
  }
});

test("readSession nunca lança, mesmo com DB quebrado ou ausente", async () => {
  const brokenEnv = {
    DB: {
      prepare() {
        throw new Error("boom");
      },
    },
  };
  assert.equal(await readSession(makeRequest("/api/me", { cookie: "bn_session=abc" }), brokenEnv), null);
  assert.equal(await readSession(makeRequest("/api/me"), {}), null);
  assert.equal(await readSession(makeRequest("/api/me"), { DB: null }), null);
});

test("cookies: HttpOnly, SameSite=Lax e Secure somente em https", () => {
  const http = makeRequest("/api/me");
  const https = new Request("https://exemplo.pages.dev/api/me");

  const httpCookie = sessionCookie("tok", 3600, http);
  assert.match(httpCookie, /^bn_session=tok; Path=\/; HttpOnly; SameSite=Lax; Max-Age=3600$/);
  assert.ok(!httpCookie.includes("Secure"));

  const httpsCookie = sessionCookie("tok", 3600, https);
  assert.ok(httpsCookie.includes("; Secure"));

  assert.match(clearSessionCookie(), /Max-Age=0/);
  assert.ok(!clearSessionCookie().includes("Secure"));

  assert.deepEqual(Object.assign({}, parseCookies(makeRequest("/api/me", { cookie: "a=1; bn_session=xyz" }))), {
    a: "1",
    bn_session: "xyz",
  });
});
