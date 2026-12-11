/**
 * tests/hardening.test.mjs — lacunas de cobertura identificadas na revisão.
 *
 * Complementa `api.test.mjs` sem repetir os cenários já provados ali:
 *   1. Entrada em partida: auto-entrada, partida já iniciada, código inválido,
 *      código inexistente e tentativa de SQL injection pelo `code`.
 *   2. Leitura de partida: não participante recebe 404 (anti-IDOR de leitura)
 *      e `:id` malformado/SQLi não vira 500.
 *   3. Desistência: partida já encerrada e não participante.
 *   4. Frota e tiro em estado errado.
 *   5. Validação de corpo: 413 e Content-Type inválido.
 *   6. Placar: `limit` fora da faixa cai no padrão e não há PII.
 *   7. Listagem: ninguém vê a partida de outro jogador.
 */

import test from "node:test";
import assert from "node:assert/strict";

import { createTestDb } from "./helpers/sqlite-d1.mjs";
import { context, loginAs, makeRequest, readBody, seedUser } from "./helpers/api.mjs";

import { onRequestGet as gamesGet, onRequestPost as gamesPost } from "../functions/api/games.js";
import { onRequestPost as joinPost } from "../functions/api/games/join.js";
import { onRequestGet as gameGet } from "../functions/api/games/[id].js";
import { onRequestPost as fleetPost } from "../functions/api/games/[id]/fleet.js";
import { onRequestPost as shotsPost } from "../functions/api/games/[id]/shots.js";
import { onRequestPost as resignPost } from "../functions/api/games/[id]/resign.js";
import { onRequestGet as scoreboardGet } from "../functions/api/scoreboard.js";

const FLEET = {
  ships: [
    { kind: "porta_avioes", row: 0, col: 0, orientation: "H" },
    { kind: "encouracado", row: 1, col: 0, orientation: "H" },
    { kind: "cruzador", row: 2, col: 0, orientation: "H" },
    { kind: "submarino", row: 3, col: 0, orientation: "H" },
    { kind: "destroyer", row: 4, col: 0, orientation: "H" },
  ],
};

/** Sobe 3 usuários: host, guest e intruso. */
async function setupUsers(env) {
  await seedUser(env, "1001", "Host");
  await seedUser(env, "2002", "Guest");
  await seedUser(env, "3003", "Intruso");
  return {
    host: await loginAs(env, "1001"),
    guest: await loginAs(env, "2002"),
    intruso: await loginAs(env, "3003"),
  };
}

/** Cria uma partida `waiting` e devolve `{id, code}`. */
async function createGame(env, cookie) {
  const res = await gamesPost(
    context(makeRequest("/api/games", { method: "POST", body: {}, cookie }), env),
  );
  assert.equal(res.status, 201);
  const body = await readBody(res);
  return body.game;
}

async function joinGame(env, code, cookie, gameId = undefined) {
  const res = await joinPost(
    context(
      makeRequest("/api/games/join", { method: "POST", body: { code }, cookie }),
      env,
      gameId === undefined ? {} : { id: String(gameId) },
    ),
  );
  return { res, body: await readBody(res) };
}

/** Partida em `playing` com as duas frotas enviadas. */
async function setupPlaying(env) {
  const users = await setupUsers(env);
  const game = await createGame(env, users.host.cookie);

  const joined = await joinGame(env, game.code, users.guest.cookie);
  assert.equal(joined.res.status, 200);

  for (const [cookie, role] of [
    [users.host.cookie, "host"],
    [users.guest.cookie, "guest"],
  ]) {
    const res = await fleetPost(
      context(
        makeRequest(`/api/games/${game.id}/fleet`, { method: "POST", body: FLEET, cookie }),
        env,
        { id: String(game.id) },
      ),
    );
    assert.equal(res.status, 200, `frota do ${role} deveria ser aceita`);
  }

  return { ...users, game };
}

// ---------------------------------------------------------------------------
// 1. Entrada em partida
// ---------------------------------------------------------------------------

test("join) host não pode entrar na própria partida (SELF_JOIN)", async () => {
  const { env, close } = createTestDb();
  try {
    const { host } = await setupUsers(env);
    const game = await createGame(env, host.cookie);

    const { res, body } = await joinGame(env, game.code, host.cookie);
    assert.equal(res.status, 409);
    assert.equal(body.error.code, "SELF_JOIN");
  } finally {
    close();
  }
});

test("join) partida já em placing devolve GAME_NOT_JOINABLE", async () => {
  const { env, close } = createTestDb();
  try {
    const { host, guest, intruso } = await setupUsers(env);
    const game = await createGame(env, host.cookie);

    const first = await joinGame(env, game.code, guest.cookie);
    assert.equal(first.res.status, 200);
    assert.equal(first.body.game.status, "placing");

    const second = await joinGame(env, game.code, intruso.cookie);
    assert.equal(second.res.status, 409);
    assert.equal(second.body.error.code, "GAME_NOT_JOINABLE");
  } finally {
    close();
  }
});

test("join) código com formato inválido devolve 400 INVALID_CODE", async () => {
  const { env, close } = createTestDb();
  try {
    const { guest } = await setupUsers(env);

    for (const code of ["abc", "ABC23", "ABC2345", "", "ABC-23", "      "]) {
      const { res, body } = await joinGame(env, code, guest.cookie);
      assert.equal(res.status, 400, `código ${JSON.stringify(code)} deveria ser 400`);
      assert.equal(body.error.code, "INVALID_CODE");
    }
  } finally {
    close();
  }
});

test("join) código válido inexistente devolve 404 GAME_NOT_FOUND", async () => {
  const { env, close } = createTestDb();
  try {
    const { guest } = await setupUsers(env);

    const { res, body } = await joinGame(env, "ZZZZ99", guest.cookie);
    assert.equal(res.status, 404);
    assert.equal(body.error.code, "GAME_NOT_FOUND");
  } finally {
    close();
  }
});

test("join) SQL injection no code é barrada e não altera o schema", async () => {
  const { env, sqlite, close } = createTestDb();
  try {
    const { guest } = await setupUsers(env);

    const payloads = [
      "' OR 1=1--",
      "'; DROP TABLE shots;--",
      "ABC' UNION SELECT 1,2,3--",
    ];

    for (const code of payloads) {
      const { res } = await joinGame(env, code, guest.cookie);
      assert.equal(res.status, 400, `payload ${code} deveria ser rejeitado pelo formato`);
    }

    // As tabelas continuam existindo e íntegras.
    const tables = sqlite
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")
      .all()
      .map((row) => row.name);
    for (const table of ["discord_users", "game_players", "games", "sessions", "ship_cells", "ships", "shots"]) {
      assert.ok(tables.includes(table), `tabela ${table} deveria existir`);
    }
    const gamesCount = sqlite.prepare("SELECT COUNT(*) AS total FROM games").get();
    assert.equal(Number(gamesCount.total), 0);
  } finally {
    close();
  }
});

// ---------------------------------------------------------------------------
// 2. Leitura da partida (anti-IDOR)
// ---------------------------------------------------------------------------

test("GET /api/games/:id) não participante recebe 404, não 403", async () => {
  const { env, close } = createTestDb();
  try {
    const { host, intruso } = await setupUsers(env);
    const game = await createGame(env, host.cookie);

    const res = await gameGet(
      context(makeRequest(`/api/games/${game.id}`, { cookie: intruso.cookie }), env, {
        id: String(game.id),
      }),
    );
    const body = await readBody(res);

    assert.equal(res.status, 404);
    assert.equal(body.error.code, "GAME_NOT_FOUND");
  } finally {
    close();
  }
});

test("GET /api/games/:id) id malformado ou com SQLi devolve 404 (nunca 500)", async () => {
  const { env, sqlite, close } = createTestDb();
  try {
    const { host } = await setupUsers(env);
    await createGame(env, host.cookie);

    for (const id of ["1 OR 1=1", "abc", "01", "1e3", "-1", "0", " 1", "1;DROP TABLE games--"]) {
      const res = await gameGet(
        context(makeRequest("/api/games/x", { cookie: host.cookie }), env, { id }),
      );
      const body = await readBody(res);
      assert.equal(res.status, 404, `id ${JSON.stringify(id)} deveria ser 404`);
      assert.equal(body.error.code, "GAME_NOT_FOUND");
    }

    const remaining = sqlite.prepare("SELECT COUNT(*) AS total FROM games").get();
    assert.equal(Number(remaining.total), 1, "games não pode ser afetada");
  } finally {
    close();
  }
});

// ---------------------------------------------------------------------------
// 3. Desistência
// ---------------------------------------------------------------------------

test("resign) partida já encerrada devolve 409 GAME_FINISHED", async () => {
  const { env, close } = createTestDb();
  try {
    const { host, guest, game } = await setupPlaying(env);

    const first = await resignPost(
      context(makeRequest(`/api/games/${game.id}/resign`, { method: "POST", cookie: host.cookie }), env, {
        id: String(game.id),
      }),
    );
    assert.equal(first.status, 200);
    const firstBody = await readBody(first);
    assert.equal(firstBody.game.status, "finished");
    assert.equal(firstBody.game.winnerId, "2002");

    const second = await resignPost(
      context(makeRequest(`/api/games/${game.id}/resign`, { method: "POST", cookie: guest.cookie }), env, {
        id: String(game.id),
      }),
    );
    const secondBody = await readBody(second);
    assert.equal(second.status, 409);
    assert.equal(secondBody.error.code, "GAME_FINISHED");
  } finally {
    close();
  }
});

test("resign) não participante recebe 404", async () => {
  const { env, close } = createTestDb();
  try {
    const { host, intruso } = await setupUsers(env);
    const game = await createGame(env, host.cookie);

    const res = await resignPost(
      context(makeRequest(`/api/games/${game.id}/resign`, { method: "POST", cookie: intruso.cookie }), env, {
        id: String(game.id),
      }),
    );
    const body = await readBody(res);
    assert.equal(res.status, 404);
    assert.equal(body.error.code, "GAME_NOT_FOUND");
  } finally {
    close();
  }
});

// ---------------------------------------------------------------------------
// 4. Frota e tiro em estado errado
// ---------------------------------------------------------------------------

test("fleet) partida encerrada devolve 409 FLEET_LOCKED", async () => {
  const { env, close } = createTestDb();
  try {
    const { host, game } = await setupPlaying(env);

    await resignPost(
      context(makeRequest(`/api/games/${game.id}/resign`, { method: "POST", cookie: host.cookie }), env, {
        id: String(game.id),
      }),
    );

    const res = await fleetPost(
      context(
        makeRequest(`/api/games/${game.id}/fleet`, { method: "POST", body: FLEET, cookie: host.cookie }),
        env,
        { id: String(game.id) },
      ),
    );
    const body = await readBody(res);
    assert.equal(res.status, 409);
    assert.equal(body.error.code, "FLEET_LOCKED");
  } finally {
    close();
  }
});

test("shots) partida em placing devolve 409 INVALID_STATE", async () => {
  const { env, close } = createTestDb();
  try {
    const { host, guest } = await setupUsers(env);
    const game = await createGame(env, host.cookie);
    await joinGame(env, game.code, guest.cookie);

    const res = await shotsPost(
      context(
        makeRequest(`/api/games/${game.id}/shots`, {
          method: "POST",
          body: { row: 0, col: 0 },
          cookie: host.cookie,
        }),
        env,
        { id: String(game.id) },
      ),
    );
    const body = await readBody(res);
    assert.equal(res.status, 409);
    assert.equal(body.error.code, "INVALID_STATE");
  } finally {
    close();
  }
});

// ---------------------------------------------------------------------------
// 5. Validação de corpo
// ---------------------------------------------------------------------------

test("corpo) remessa acima de 8 KB devolve 413 PAYLOAD_TOO_LARGE", async () => {
  const { env, close } = createTestDb();
  try {
    const { host } = await setupUsers(env);
    const game = await createGame(env, host.cookie);

    const huge = { ships: FLEET.ships, pad: "x".repeat(9000) };
    const res = await fleetPost(
      context(
        makeRequest(`/api/games/${game.id}/fleet`, { method: "POST", body: huge, cookie: host.cookie }),
        env,
        { id: String(game.id) },
      ),
    );
    const body = await readBody(res);
    assert.equal(res.status, 413);
    assert.equal(body.error.code, "PAYLOAD_TOO_LARGE");
  } finally {
    close();
  }
});

test("corpo) Content-Type não-JSON devolve 400 INVALID_BODY", async () => {
  const { env, close } = createTestDb();
  try {
    const { host } = await setupUsers(env);
    const game = await createGame(env, host.cookie);

    const request = new Request(`http://localhost/api/games/${game.id}/fleet`, {
      method: "POST",
      headers: { Origin: "http://localhost", Cookie: host.cookie, "Content-Type": "text/plain" },
      body: JSON.stringify(FLEET),
    });

    const res = await fleetPost(context(request, env, { id: String(game.id) }));
    const body = await readBody(res);
    assert.equal(res.status, 400);
    assert.equal(body.error.code, "INVALID_BODY");
  } finally {
    close();
  }
});

// ---------------------------------------------------------------------------
// 6. Placar
// ---------------------------------------------------------------------------

test("scoreboard) limit fora da faixa cai no padrão 10 e não expõe PII", async () => {
  const { env, close } = createTestDb();
  try {
    const { game } = await setupPlaying(env);

    // Uma partida finished para popular o agregado.
    await env.DB.prepare(
      "UPDATE games SET status = 'finished', winner_id = '1001', finish_reason = 'fleet_destroyed' WHERE id = ?",
    )
      .bind(game.id)
      .run();

    for (const raw of ["0", "-3", "51", "abc", "1.5", ""]) {
      const res = await scoreboardGet(
        context(makeRequest(`/api/scoreboard?limit=${encodeURIComponent(raw)}`), env),
      );
      assert.equal(res.status, 200);
      const body = await readBody(res);
      assert.equal(body.limit, 10, `limit=${raw} deveria cair em 10`);
    }

    const ok = await scoreboardGet(context(makeRequest("/api/scoreboard?limit=5"), env));
    const okBody = await readBody(ok);
    assert.equal(okBody.limit, 5);
    assert.ok(okBody.players.length >= 1);

    const serialized = JSON.stringify(okBody).toLowerCase();
    for (const forbidden of ["token", "email", "session", "access_token", "password"]) {
      assert.ok(!serialized.includes(forbidden), `placar não pode conter "${forbidden}"`);
    }
    for (const player of okBody.players) {
      assert.ok(!("avatar" in player) || player.avatar === null || /^https:\/\//.test(player.avatar));
      assert.equal(typeof player.wins, "number");
      assert.equal(typeof player.losses, "number");
    }
  } finally {
    close();
  }
});

// ---------------------------------------------------------------------------
// 7. Isolamento da listagem
// ---------------------------------------------------------------------------

test("GET /api/games) jogador não vê partida de outro", async () => {
  const { env, close } = createTestDb();
  try {
    const { host, intruso } = await setupUsers(env);
    const game = await createGame(env, host.cookie);

    const hostRes = await gamesGet(
      context(makeRequest("/api/games", { cookie: host.cookie }), env),
    );
    const hostBody = await readBody(hostRes);
    assert.equal(hostRes.status, 200);
    assert.equal(hostBody.games.length, 1);
    assert.equal(hostBody.games[0].id, game.id);

    const intrusoRes = await gamesGet(
      context(makeRequest("/api/games", { cookie: intruso.cookie }), env),
    );
    const intrusoBody = await readBody(intrusoRes);
    assert.equal(intrusoRes.status, 200);
    assert.equal(intrusoBody.games.length, 0, "intruso não pode ver a partida do host");
  } finally {
    close();
  }
});

test("GET /api/games) a listagem nunca carrega dados de frota", async () => {
  const { env, close } = createTestDb();
  try {
    const { host, game } = await setupPlaying(env);

    const res = await gamesGet(context(makeRequest("/api/games", { cookie: host.cookie }), env));
    const body = await readBody(res);
    assert.equal(res.status, 200);
    assert.equal(body.games.length, 1);
    assert.equal(body.games[0].id, game.id);

    const serialized = JSON.stringify(body).toLowerCase();
    for (const forbidden of ["ships", "ship_cells", "orientation", "fleet", "fleet_hash"]) {
      assert.ok(!serialized.includes(forbidden), `listagem não pode conter "${forbidden}"`);
    }
  } finally {
    close();
  }
});
