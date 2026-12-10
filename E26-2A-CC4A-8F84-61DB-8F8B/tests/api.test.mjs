/**
 * tests/api.test.mjs — prova, chamando os handlers diretamente, que:
 *   1. POST /api/status não grava identidade e devolve 405;
 *   2. sem env.DB as rotas de jogo devolvem 503 DB_UNAVAILABLE;
 *   3. GET /api/me sem cookie -> 401;
 *   4. POST /shots sem sessão -> 401;
 *   5. POST /shots de quem não é da partida -> 404;
 *   6. POST /shots fora da vez -> 409;
 *   7. POST /shots repetido -> 409 DUPLICATE_SHOT;
 *   8. GET /api/games/:id não serializa a frota do oponente;
 *   9. callback com state inválido não cria sessão e state reutilizado falha.
 */

import test from "node:test";
import assert from "node:assert/strict";

import { createTestDb } from "./helpers/sqlite-d1.mjs";
import {
  context,
  loginAs,
  makeRequest,
  makeRequestWithoutOrigin,
  readBody,
  seedUser,
} from "./helpers/api.mjs";

import { onRequest as statusHandler } from "../functions/api/status.js";
import { onRequestGet as meGet } from "../functions/api/me.js";
import { onRequestGet as gamesGet, onRequestPost as gamesPost } from "../functions/api/games.js";
import { onRequestPost as joinPost } from "../functions/api/games/join.js";
import { onRequestGet as gameGet } from "../functions/api/games/[id].js";
import { onRequestPost as fleetPost } from "../functions/api/games/[id]/fleet.js";
import { onRequestPost as shotsPost } from "../functions/api/games/[id]/shots.js";
import { onRequestPost as resignPost } from "../functions/api/games/[id]/resign.js";
import { onRequestPost as logoutPost } from "../functions/api/auth/logout.js";
import { onRequestGet as callbackGet } from "../functions/api/auth/discord/callback.js";
import { onRequestGet as scoreboardGet } from "../functions/api/scoreboard.js";
import { onRequestGet as discordStartGet } from "../functions/api/auth/discord.js";
import { onRequest as openRequest } from "../functions/api/games/open.js";

import { randomToken, sha256Hex } from "../lib/session.js";
import { buildShotBatch } from "../lib/shot-batch.js";
import { buildFleetBatch } from "../lib/fleet-batch.js";

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

/** Frota A: linhas 0..4, horizontal a partir da coluna 0. */
const FLEET_A = {
  ships: [
    { kind: "porta_avioes", row: 0, col: 0, orientation: "H" },
    { kind: "encouracado", row: 1, col: 0, orientation: "H" },
    { kind: "cruzador", row: 2, col: 0, orientation: "H" },
    { kind: "submarino", row: 3, col: 0, orientation: "H" },
    { kind: "destroyer", row: 4, col: 0, orientation: "H" },
  ],
};

/** Frota B: linhas 5..9, horizontal a partir da coluna 0 (longe da frota A). */
const FLEET_B = {
  ships: [
    { kind: "porta_avioes", row: 5, col: 0, orientation: "H" },
    { kind: "encouracado", row: 6, col: 0, orientation: "H" },
    { kind: "cruzador", row: 7, col: 0, orientation: "H" },
    { kind: "submarino", row: 8, col: 0, orientation: "H" },
    { kind: "destroyer", row: 9, col: 0, orientation: "H" },
  ],
};

/** Tamanho oficial de cada navio (o cliente nunca envia `size`). */
const SHIP_SIZES = {
  porta_avioes: 5,
  encouracado: 4,
  cruzador: 3,
  submarino: 3,
  destroyer: 2,
};

/** Todas as células ocupadas pela frota B (rows 5..9, col 0..size-1). */
const FLEET_B_CELLS = new Set(
  FLEET_B.ships.flatMap((ship) =>
    Array.from({ length: SHIP_SIZES[ship.kind] }, (_, i) => `${ship.row}:${ship.col + i}`),
  ),
);

/** 16 células de água no tabuleiro do host (rows 8 e 9), para o guest atirar. */
const GUEST_WATER_SHOTS = Array.from({ length: 16 }, (_, i) =>
  i < 10 ? [9, i] : [8, i - 10],
);

async function setupPlayingGame(env) {
  await seedUser(env, "1001", "Host");
  await seedUser(env, "2002", "Guest");

  const host = await loginAs(env, "1001");
  const guest = await loginAs(env, "2002");

  const created = await gamesPost(
    context(makeRequest("/api/games", { method: "POST", body: {}, cookie: host.cookie }), env),
  );
  assert.equal(created.status, 201);
  const createdBody = await readBody(created);
  const gameId = createdBody.game.id;
  const code = createdBody.game.code;

  const joined = await joinPost(
    context(makeRequest("/api/games/join", { method: "POST", body: { code }, cookie: guest.cookie }), env),
  );
  assert.equal(joined.status, 200);

  const fleetHost = await fleetPost(
    context(
      makeRequest(`/api/games/${gameId}/fleet`, { method: "POST", body: FLEET_A, cookie: host.cookie }),
      env,
      { id: String(gameId) },
    ),
  );
  assert.equal(fleetHost.status, 200);

  const fleetGuest = await fleetPost(
    context(
      makeRequest(`/api/games/${gameId}/fleet`, { method: "POST", body: FLEET_B, cookie: guest.cookie }),
      env,
      { id: String(gameId) },
    ),
  );
  assert.equal(fleetGuest.status, 200);

  const game = await env.DB.prepare("SELECT status, current_turn, turn_no FROM games WHERE id = ?")
    .bind(gameId)
    .first();
  assert.equal(game.status, "playing");
  assert.equal(game.current_turn, "1001");

  return { gameId, code, host, guest };
}

// ---------------------------------------------------------------------------
// 1. POST /api/status -> 405 e nenhuma identidade gravada
// ---------------------------------------------------------------------------

test("1) POST /api/status devolve 405 e não grava identidade do corpo", async () => {
  const { env, sqlite, close } = createTestDb();
  try {
    const res = await statusHandler(
      context(
        makeRequest("/api/status", { method: "POST", body: { userId: "999", username: "Invasor" } }),
        env,
      ),
    );
    assert.equal(res.status, 405);
    const body = await readBody(res);
    assert.equal(body.ok, false);
    assert.equal(body.error.code, "METHOD_NOT_ALLOWED");
    assert.equal(res.headers.get("Allow"), "GET");

    const records = sqlite.prepare("SELECT COUNT(*) AS total FROM project_records").get();
    assert.equal(Number(records.total), 0, "project_records não pode ser escrita");

    const users = sqlite.prepare("SELECT COUNT(*) AS total FROM discord_users").get();
    assert.equal(Number(users.total), 0, "nenhum usuário deve ser criado pelo corpo");

    const sessions = sqlite.prepare("SELECT COUNT(*) AS total FROM sessions").get();
    assert.equal(Number(sessions.total), 0, "nenhuma sessão deve ser criada pelo corpo");

    // GET continua funcionando e é honesto sobre o D1.
    const ok = await statusHandler(context(makeRequest("/api/status"), env));
    assert.equal(ok.status, 200);
    const okBody = await readBody(ok);
    assert.equal(okBody.ok, true);
    assert.equal(okBody.d1Connected, true);
    assert.equal(okBody.chave, "E26-2A-CC4A-8F84-61DB-8F8B");
    assert.equal(okBody.projectId, 3);
    assert.ok(!("sessionUser" in okBody), "status não pode expor sessão");
    assert.ok(!("ultimosRegistros" in okBody), "status não pode expor PII");
  } finally {
    close();
  }
});

test("1b) GET /api/status sem D1 reporta d1Connected:false (sem quebrar)", async () => {
  const res = await statusHandler(context(makeRequest("/api/status"), {}));
  assert.equal(res.status, 200);
  const body = await readBody(res);
  assert.equal(body.ok, true);
  assert.equal(body.d1Connected, false);
});

// ---------------------------------------------------------------------------
// 2. Sem env.DB -> 503 DB_UNAVAILABLE
// ---------------------------------------------------------------------------

test("2) sem env.DB as rotas de jogo devolvem 503 DB_UNAVAILABLE", async () => {
  const noDb = {};

  const cases = [
    ["GET /api/games", () => gamesGet(context(makeRequest("/api/games"), noDb))],
    [
      "POST /api/games",
      () => gamesPost(context(makeRequest("/api/games", { method: "POST", body: {} }), noDb)),
    ],
    [
      "POST /api/games/join",
      () =>
        joinPost(
          context(makeRequest("/api/games/join", { method: "POST", body: { code: "ABC234" } }), noDb),
        ),
    ],
    [
      "GET /api/games/:id",
      () => gameGet(context(makeRequest("/api/games/1"), noDb, { id: "1" })),
    ],
    [
      "POST /api/games/:id/fleet",
      () =>
        fleetPost(
          context(makeRequest("/api/games/1/fleet", { method: "POST", body: FLEET_A }), noDb, { id: "1" }),
        ),
    ],
    [
      "POST /api/games/:id/shots",
      () =>
        shotsPost(
          context(
            makeRequest("/api/games/1/shots", { method: "POST", body: { row: 0, col: 0 } }),
            noDb,
            { id: "1" },
          ),
        ),
    ],
    [
      "POST /api/games/:id/resign",
      () =>
        resignPost(
          context(makeRequest("/api/games/1/resign", { method: "POST" }), noDb, { id: "1" }),
        ),
    ],
    ["GET /api/me", () => meGet(context(makeRequest("/api/me"), noDb))],
    ["GET /api/scoreboard", () => scoreboardGet(context(makeRequest("/api/scoreboard"), noDb))],
    ["POST /api/auth/logout", () => logoutPost(context(makeRequest("/api/auth/logout", { method: "POST" }), noDb))],
    ["GET /api/auth/discord", () => discordStartGet(context(makeRequest("/api/auth/discord"), noDb))],
  ];

  for (const [label, run] of cases) {
    const res = await run();
    assert.equal(res.status, 503, `${label} deveria devolver 503`);
    const body = await readBody(res);
    assert.equal(body.ok, false, label);
    assert.equal(body.error.code, "DB_UNAVAILABLE", label);
  }
});

// ---------------------------------------------------------------------------
// 3. GET /api/me sem cookie -> 401
// ---------------------------------------------------------------------------

test("3) GET /api/me sem cookie devolve 401 UNAUTHENTICATED", async () => {
  const { env, close } = createTestDb();
  try {
    const res = await meGet(context(makeRequest("/api/me"), env));
    assert.equal(res.status, 401);
    const body = await readBody(res);
    assert.equal(body.ok, false);
    assert.equal(body.error.code, "UNAUTHENTICATED");
    assert.equal(res.headers.get("Cache-Control"), "no-store");

    // Cookie forjado também é 401.
    const forged = await meGet(context(makeRequest("/api/me", { cookie: "bn_session=abc" }), env));
    assert.equal(forged.status, 401);

    // Com sessão real devolve o perfil e as estatísticas.
    await seedUser(env, "1001", "Host");
    const { cookie } = await loginAs(env, "1001");
    const ok = await meGet(context(makeRequest("/api/me", { cookie }), env));
    assert.equal(ok.status, 200);
    const okBody = await readBody(ok);
    assert.equal(okBody.user.user_id, "1001");
    assert.equal(okBody.user.username, "Host");
    assert.deepEqual(okBody.stats, { wins: 0, losses: 0, games: 0 });
  } finally {
    close();
  }
});

// ---------------------------------------------------------------------------
// 4. POST /shots sem sessão -> 401
// ---------------------------------------------------------------------------

test("4) POST /shots sem sessão devolve 401", async () => {
  const { env, close } = createTestDb();
  try {
    const { gameId } = await setupPlayingGame(env);
    const res = await shotsPost(
      context(
        makeRequest(`/api/games/${gameId}/shots`, { method: "POST", body: { row: 0, col: 0 } }),
        env,
        { id: String(gameId) },
      ),
    );
    assert.equal(res.status, 401);
    const body = await readBody(res);
    assert.equal(body.error.code, "UNAUTHENTICATED");
  } finally {
    close();
  }
});

// ---------------------------------------------------------------------------
// 5. POST /shots de quem não é da partida -> 404
// ---------------------------------------------------------------------------

test("5) POST /shots de não participante devolve 404 (anti-IDOR)", async () => {
  const { env, close } = createTestDb();
  try {
    const { gameId } = await setupPlayingGame(env);

    await seedUser(env, "3003", "Intruso");
    const intruder = await loginAs(env, "3003");

    const res = await shotsPost(
      context(
        makeRequest(`/api/games/${gameId}/shots`, {
          method: "POST",
          body: { row: 0, col: 0 },
          cookie: intruder.cookie,
        }),
        env,
        { id: String(gameId) },
      ),
    );
    assert.equal(res.status, 404);
    const body = await readBody(res);
    assert.equal(body.error.code, "GAME_NOT_FOUND");

    // GET também é 404 para não participante.
    const getRes = await gameGet(
      context(makeRequest(`/api/games/${gameId}`, { cookie: intruder.cookie }), env, {
        id: String(gameId),
      }),
    );
    assert.equal(getRes.status, 404);

    // Nenhum tiro registrado.
    const shots = await env.DB.prepare("SELECT COUNT(*) AS total FROM shots").bind().first();
    assert.equal(Number(shots.total), 0);
  } finally {
    close();
  }
});

// ---------------------------------------------------------------------------
// 6. POST /shots fora da vez -> 409
// ---------------------------------------------------------------------------

test("6) POST /shots fora da vez devolve 409 NOT_YOUR_TURN", async () => {
  const { env, close } = createTestDb();
  try {
    const { gameId, guest } = await setupPlayingGame(env); // current_turn = host (1001)

    const res = await shotsPost(
      context(
        makeRequest(`/api/games/${gameId}/shots`, {
          method: "POST",
          body: { row: 5, col: 0 },
          cookie: guest.cookie,
        }),
        env,
        { id: String(gameId) },
      ),
    );
    assert.equal(res.status, 409);
    const body = await readBody(res);
    assert.equal(body.error.code, "NOT_YOUR_TURN");

    const shots = await env.DB.prepare("SELECT COUNT(*) AS total FROM shots").first();
    assert.equal(Number(shots.total), 0);
  } finally {
    close();
  }
});

// ---------------------------------------------------------------------------
// 7. POST /shots repetido -> 409 DUPLICATE_SHOT
// ---------------------------------------------------------------------------

test("7) POST /shots repetido devolve 409 DUPLICATE_SHOT", async () => {
  const { env, close } = createTestDb();
  try {
    const { gameId, host } = await setupPlayingGame(env);

    const first = await shotsPost(
      context(
        makeRequest(`/api/games/${gameId}/shots`, {
          method: "POST",
          body: { row: 9, col: 9 },
          cookie: host.cookie,
        }),
        env,
        { id: String(gameId) },
      ),
    );
    assert.equal(first.status, 200);
    const firstBody = await readBody(first);
    assert.equal(firstBody.shot.result, "agua");
    assert.equal(firstBody.shot.display, "Água");
    assert.equal(firstBody.game.yourTurn, false);

    // Devolve o turno ao host para que o único motivo de recusa seja o repetido.
    await env.DB.prepare("UPDATE games SET current_turn = ?, turn_no = turn_no + 1 WHERE id = ?")
      .bind("1001", gameId)
      .run();

    const second = await shotsPost(
      context(
        makeRequest(`/api/games/${gameId}/shots`, {
          method: "POST",
          body: { row: 9, col: 9 },
          cookie: host.cookie,
        }),
        env,
        { id: String(gameId) },
      ),
    );
    assert.equal(second.status, 409);
    const secondBody = await readBody(second);
    assert.equal(secondBody.error.code, "DUPLICATE_SHOT");

    const shots = await env.DB.prepare("SELECT COUNT(*) AS total FROM shots").first();
    assert.equal(Number(shots.total), 1);
  } finally {
    close();
  }
});

test("7b) coordenada inválida é 400 e não consome o turno", async () => {
  const { env, close } = createTestDb();
  try {
    const { gameId, host } = await setupPlayingGame(env);

    for (const bad of [{ row: 10, col: 0 }, { row: 0, col: -1 }, { row: "0", col: 0 }, { row: 0.5, col: 1 }]) {
      const res = await shotsPost(
        context(
          makeRequest(`/api/games/${gameId}/shots`, { method: "POST", body: bad, cookie: host.cookie }),
          env,
          { id: String(gameId) },
        ),
      );
      assert.equal(res.status, 400, JSON.stringify(bad));
      const body = await readBody(res);
      assert.equal(body.error.code, "INVALID_COORDINATES");
    }

    const game = await env.DB.prepare("SELECT turn_no FROM games WHERE id = ?").bind(gameId).first();
    assert.equal(Number(game.turn_no), 0);
  } finally {
    close();
  }
});

// ---------------------------------------------------------------------------
// 8. GET /api/games/:id nunca serializa a frota do oponente
// ---------------------------------------------------------------------------

test("8) GET /api/games/:id não serializa a frota do oponente", async () => {
  const { env, close } = createTestDb();
  try {
    const { gameId, host } = await setupPlayingGame(env);

    // Host dispara apenas em (9,9) — água, longe da frota do guest.
    const shot = await shotsPost(
      context(
        makeRequest(`/api/games/${gameId}/shots`, {
          method: "POST",
          body: { row: 9, col: 9 },
          cookie: host.cookie,
        }),
        env,
        { id: String(gameId) },
      ),
    );
    assert.equal(shot.status, 200);

    const res = await gameGet(
      context(makeRequest(`/api/games/${gameId}`, { cookie: host.cookie }), env, { id: String(gameId) }),
    );
    assert.equal(res.status, 200);
    const raw = await res.text();
    const body = JSON.parse(raw);

    // O objeto `opponent` só pode ter estes três campos.
    assert.deepEqual(Object.keys(body.opponent).sort(), ["ready", "shipsRemaining", "username"]);
    assert.equal(body.opponent.username, "Guest");
    assert.equal(body.opponent.shipsRemaining, 5);

    // Nenhum rastro de ship_id / ship_cells na resposta inteira.
    assert.ok(!raw.includes("ship_id"), "resposta não pode conter ship_id");
    assert.ok(!raw.includes("ship_cells"), "resposta não pode conter ship_cells");

    // A própria frota vem completa (é do jogador).
    assert.equal(body.you.ships.length, 5);
    assert.deepEqual(
      body.you.ships.map((s) => s.kind).sort(),
      ["cruzador", "destroyer", "encouracado", "porta_avioes", "submarino"],
    );
    assert.ok(body.you.ready);

    // Nenhuma coordenada de navio do oponente aparece no JSON.
    const exposedCells = new Set(
      [...body.yourShots, ...body.incomingShots].map((s) => `${s.row}:${s.col}`),
    );
    for (const cell of exposedCells) {
      assert.ok(!FLEET_B_CELLS.has(cell), `coordenada de navio do oponente vazou: ${cell}`);
    }
    assert.equal(body.yourShots.length, 1);
    assert.equal(body.incomingShots.length, 0);

    // O JSON do oponente não contém a chave "ships".
    const opponentJson = JSON.stringify(body.opponent);
    assert.ok(!opponentJson.includes('"ships"'), 'objeto opponent não pode ter "ships"');
    assert.ok(!opponentJson.includes('"row"'), "opponent não pode ter coordenadas");
    assert.ok(!opponentJson.includes('"col"'), "opponent não pode ter coordenadas");
  } finally {
    close();
  }
});

test("8b) partida completa: afundar toda a frota encerra o jogo com placar", async () => {
  const { env, close } = createTestDb();
  try {
    const { gameId, host, guest } = await setupPlayingGame(env);

    const targets = [...FLEET_B_CELLS].map((cell) => cell.split(":").map(Number));
    assert.equal(targets.length, 17);

    let last = null;
    for (let i = 0; i < targets.length; i += 1) {
      const [row, col] = targets[i];
      const res = await shotsPost(
        context(
          makeRequest(`/api/games/${gameId}/shots`, {
            method: "POST",
            body: { row, col },
            cookie: host.cookie,
          }),
          env,
          { id: String(gameId) },
        ),
      );
      assert.equal(res.status, 200, `tiro em ${row},${col}`);
      last = await readBody(res);

      // Enquanto o jogo não acabou, o guest atira em água para devolver o turno.
      if (i < targets.length - 1) {
        const [grow, gcol] = GUEST_WATER_SHOTS[i];
        const guestRes = await shotsPost(
          context(
            makeRequest(`/api/games/${gameId}/shots`, {
              method: "POST",
              body: { row: grow, col: gcol },
              cookie: guest.cookie,
            }),
            env,
            { id: String(gameId) },
          ),
        );
        assert.equal(guestRes.status, 200, `tiro do guest em ${grow},${gcol}`);
        assert.equal((await readBody(guestRes)).shot.result, "agua");
      }
    }

    assert.ok(last);
    assert.equal(last.game.status, "finished");
    assert.equal(last.game.shipsRemaining, 0);
    assert.equal(last.game.winnerId, "1001");
    assert.equal(last.shot.result, "afundado");

    const game = await env.DB.prepare("SELECT status, winner_id, finish_reason FROM games WHERE id = ?")
      .bind(gameId)
      .first();
    assert.equal(game.status, "finished");
    assert.equal(game.winner_id, "1001");
    assert.equal(game.finish_reason, "fleet_destroyed");

    // Placar derivado.
    const board = await scoreboardGet(context(makeRequest("/api/scoreboard"), env));
    assert.equal(board.status, 200);
    const boardBody = await readBody(board);
    const hostRow = boardBody.players.find((p) => p.user_id === "1001");
    assert.ok(hostRow);
    assert.equal(hostRow.wins, 1);
    assert.equal(hostRow.losses, 0);

    // Tiro depois do fim -> 409 GAME_FINISHED.
    const after = await shotsPost(
      context(
        makeRequest(`/api/games/${gameId}/shots`, {
          method: "POST",
          body: { row: 0, col: 0 },
          cookie: host.cookie,
        }),
        env,
        { id: String(gameId) },
      ),
    );
    assert.equal(after.status, 409);
    assert.equal((await readBody(after)).error.code, "GAME_FINISHED");
  } finally {
    close();
  }
});

// ---------------------------------------------------------------------------
// 9. Callback OAuth: state inválido e state reutilizado
// ---------------------------------------------------------------------------

function stubDiscordFetch() {
  const original = globalThis.fetch;
  globalThis.fetch = async (input) => {
    const url = String(input);
    if (url.includes("/api/oauth2/token")) {
      return new Response(JSON.stringify({ access_token: "fake-access-token", token_type: "Bearer" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    if (url.includes("/api/users/@me")) {
      return new Response(
        JSON.stringify({ id: "1001", username: "Host", global_name: "Host", avatar: null }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }
    return new Response("not found", { status: 404 });
  };
  return () => {
    globalThis.fetch = original;
  };
}

function oauthEnv(env) {
  // Valores de teste, NÃO são credenciais: `fetch` está stubado logo abaixo e
  // nenhuma requisição sai para o Discord. Existem apenas para exercitar o
  // ramo "configuração presente" do callback.
  return {
    ...env,
    DISCORD_CLIENT_ID: "fixture-not-a-real-client-id",
    DISCORD_CLIENT_SECRET: "fixture-not-a-real-client-secret",
  };
}

async function seedOauthState(env, state) {
  const now = Date.now();
  await env.DB.prepare(
    `INSERT INTO oauth_states (state_hash, created_at, expires_at, consumed_at, redirect_to)
     VALUES (?, ?, ?, NULL, '/')`,
  )
    .bind(
      await sha256Hex(state),
      new Date(now).toISOString(),
      new Date(now + 10 * 60 * 1000).toISOString(),
    )
    .run();
}

test("9) callback com state inválido não cria sessão", async () => {
  const { env, close } = createTestDb();
  const restore = stubDiscordFetch();
  try {
    await seedUser(env, "1001", "Host");
    const fullEnv = oauthEnv(env);

    const state = randomToken(32);
    const other = randomToken(32);
    await seedOauthState(env, state);

    // (a) state da query diverge do cookie.
    const mismatch = await callbackGet(
      context(
        makeRequest(`/api/auth/discord/callback?code=abc&state=${state}`, {
          cookie: `bn_oauth=${other}`,
        }),
        fullEnv,
      ),
    );
    assert.equal(mismatch.status, 302);
    assert.match(mismatch.headers.get("Location"), /auth_error=state_invalid/);

    // (b) sem cookie nenhum.
    const noCookie = await callbackGet(
      context(makeRequest(`/api/auth/discord/callback?code=abc&state=${state}`), fullEnv),
    );
    assert.equal(noCookie.status, 302);
    assert.match(noCookie.headers.get("Location"), /auth_error=state_invalid/);

    // (c) state com formato inválido.
    const malformed = await callbackGet(
      context(
        makeRequest("/api/auth/discord/callback?code=abc&state=curto", { cookie: "bn_oauth=curto" }),
        fullEnv,
      ),
    );
    assert.equal(malformed.status, 302);
    assert.match(malformed.headers.get("Location"), /auth_error=state_invalid/);

    // (d) state bem formado, mas inexistente no banco.
    const unknown = randomToken(32);
    const ghost = await callbackGet(
      context(
        makeRequest(`/api/auth/discord/callback?code=abc&state=${unknown}`, {
          cookie: `bn_oauth=${unknown}`,
        }),
        fullEnv,
      ),
    );
    assert.equal(ghost.status, 302);
    assert.match(ghost.headers.get("Location"), /auth_error=state_invalid/);

    // Em todos os casos o cookie bn_oauth é limpo.
    for (const res of [mismatch, noCookie, malformed, ghost]) {
      const setCookie = res.headers.getSetCookie().join(";");
      assert.match(setCookie, /bn_oauth=;/, "bn_oauth deve ser limpo");
    }

    const sessions = await env.DB.prepare("SELECT COUNT(*) AS total FROM sessions").first();
    assert.equal(Number(sessions.total), 0, "nenhuma sessão pode ser criada");
  } finally {
    restore();
    close();
  }
});

test("9b) state válido cria sessão e o mesmo state falha na segunda vez", async () => {
  const { env, close } = createTestDb();
  const restore = stubDiscordFetch();
  try {
    const fullEnv = oauthEnv(env);
    const state = randomToken(32);
    await seedOauthState(env, state);

    const make = () =>
      makeRequest(`/api/auth/discord/callback?code=abc&state=${state}`, {
        cookie: `bn_oauth=${state}`,
      });

    const first = await callbackGet(context(make(), fullEnv));
    assert.equal(first.status, 302);
    assert.equal(new URL(first.headers.get("Location")).pathname, "/");
    assert.ok(!first.headers.get("Location").includes("auth_error"));

    const setCookies = first.headers.getSetCookie();
    const sessionCookieHeader = setCookies.find((c) => c.startsWith("bn_session="));
    assert.ok(sessionCookieHeader, "deve definir bn_session");
    assert.match(sessionCookieHeader, /HttpOnly/);
    assert.match(sessionCookieHeader, /SameSite=Lax/);
    assert.ok(setCookies.some((c) => c.startsWith("bn_oauth=;")), "deve limpar bn_oauth");

    const sessions = await env.DB.prepare("SELECT COUNT(*) AS total FROM sessions").first();
    assert.equal(Number(sessions.total), 1);

    // O token do cookie autentica de verdade.
    const token = sessionCookieHeader.split(";")[0].slice("bn_session=".length);
    assert.match(token, /^[A-Za-z0-9_-]{43}$/);
    const me = await meGet(context(makeRequest("/api/me", { cookie: `bn_session=${token}` }), env));
    assert.equal(me.status, 200);
    assert.equal((await readBody(me)).user.user_id, "1001");

    // Replay do mesmo state -> state_invalid, e nenhuma sessão nova.
    const second = await callbackGet(context(make(), fullEnv));
    assert.equal(second.status, 302);
    assert.match(second.headers.get("Location"), /auth_error=state_invalid/);

    const sessionsAfter = await env.DB.prepare("SELECT COUNT(*) AS total FROM sessions").first();
    assert.equal(Number(sessionsAfter.total), 1, "state reutilizado não pode criar sessão");
  } finally {
    restore();
    close();
  }
});

// ---------------------------------------------------------------------------
// Extras: CSRF, logout, estados e métodos
// ---------------------------------------------------------------------------

test("extra) _middleware aplica headers de segurança e valida Origin", async () => {
  const { onRequest: middleware } = await import("../functions/_middleware.js");

  // Resposta normal recebe todos os headers.
  const ok = await middleware({
    request: makeRequest("/api/status"),
    next: async () =>
      new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
  });
  assert.equal(ok.status, 200);
  assert.equal(ok.headers.get("X-Content-Type-Options"), "nosniff");
  assert.equal(ok.headers.get("Referrer-Policy"), "strict-origin-when-cross-origin");
  assert.equal(ok.headers.get("X-Frame-Options"), "DENY");
  assert.equal(ok.headers.get("Strict-Transport-Security"), "max-age=31536000; includeSubDomains");
  assert.equal(ok.headers.get("Permissions-Policy"), "geolocation=(), microphone=(), camera=()");
  assert.match(ok.headers.get("Content-Security-Policy"), /default-src 'self'/);
  assert.match(ok.headers.get("Content-Security-Policy"), /frame-ancestors 'none'/);

  // POST sem Origin -> 403, sem chamar next().
  let nextCalled = false;
  const blocked = await middleware({
    request: makeRequestWithoutOrigin("/api/games", { method: "POST", body: {} }),
    next: async () => {
      nextCalled = true;
      return new Response(null, { status: 200 });
    },
  });
  assert.equal(blocked.status, 403);
  assert.equal(nextCalled, false);
  assert.equal((await readBody(blocked)).error.code, "ORIGIN_MISMATCH");
  assert.equal(blocked.headers.get("X-Frame-Options"), "DENY");

  // OPTIONS na própria origem -> 204.
  const preflight = await middleware({
    request: makeRequest("/api/games", { method: "OPTIONS" }),
    next: async () => new Response(null, { status: 500 }),
  });
  assert.equal(preflight.status, 204);

  // OPTIONS de origem estranha -> 403.
  const badPreflight = await middleware({
    request: makeRequest("/api/games", { method: "OPTIONS", origin: "https://evil.example" }),
    next: async () => new Response(null, { status: 500 }),
  });
  assert.equal(badPreflight.status, 403);

  // Set-Cookie múltiplo sobrevive ao re-empacotamento (crítico no callback OAuth).
  const withCookies = await middleware({
    request: makeRequest("/api/auth/discord/callback"),
    next: async () => {
      const headers = new Headers({ Location: "/" });
      headers.append("Set-Cookie", "bn_session=aaa; Path=/; HttpOnly");
      headers.append("Set-Cookie", "bn_oauth=; Path=/; Max-Age=0");
      return new Response(null, { status: 302, headers });
    },
  });
  assert.equal(withCookies.status, 302);
  const cookies = withCookies.headers.getSetCookie();
  assert.equal(cookies.length, 2, `esperava 2 Set-Cookie, veio ${JSON.stringify(cookies)}`);
  assert.ok(cookies[0].startsWith("bn_session=aaa"));
  assert.ok(cookies[1].startsWith("bn_oauth=;"));
  assert.equal(withCookies.headers.get("Location"), "/");
  assert.equal(withCookies.headers.get("X-Frame-Options"), "DENY");
});

test("extra) rota mutante sem Origin devolve 403 ORIGIN_MISMATCH", async () => {
  const { env, close } = createTestDb();
  try {
    const { gameId, host } = await setupPlayingGame(env);

    const noOrigin = await shotsPost(
      context(
        makeRequestWithoutOrigin(`/api/games/${gameId}/shots`, {
          method: "POST",
          body: { row: 0, col: 0 },
          cookie: host.cookie,
        }),
        env,
        { id: String(gameId) },
      ),
    );
    assert.equal(noOrigin.status, 403);
    assert.equal((await readBody(noOrigin)).error.code, "ORIGIN_MISMATCH");

    const wrongOrigin = await shotsPost(
      context(
        makeRequest(`/api/games/${gameId}/shots`, {
          method: "POST",
          body: { row: 0, col: 0 },
          cookie: host.cookie,
          origin: "https://evil.example",
        }),
        env,
        { id: String(gameId) },
      ),
    );
    assert.equal(wrongOrigin.status, 403);
    assert.equal((await readBody(wrongOrigin)).error.code, "ORIGIN_MISMATCH");
  } finally {
    close();
  }
});

test("extra) logout revoga a sessão no banco", async () => {
  const { env, close } = createTestDb();
  try {
    await seedUser(env, "1001", "Host");
    const { cookie } = await loginAs(env, "1001");

    const before = await meGet(context(makeRequest("/api/me", { cookie }), env));
    assert.equal(before.status, 200);

    const res = await logoutPost(context(makeRequest("/api/auth/logout", { method: "POST", cookie }), env));
    assert.equal(res.status, 204);
    assert.match(res.headers.getSetCookie().join(";"), /bn_session=;/);

    const after = await meGet(context(makeRequest("/api/me", { cookie }), env));
    assert.equal(after.status, 401);

    const sessions = await env.DB.prepare("SELECT COUNT(*) AS total FROM sessions").first();
    assert.equal(Number(sessions.total), 0);
  } finally {
    close();
  }
});

test("extra) resign encerra a partida com vitória do oponente", async () => {
  const { env, close } = createTestDb();
  try {
    const { gameId, host, guest } = await setupPlayingGame(env);

    const res = await resignPost(
      context(makeRequest(`/api/games/${gameId}/resign`, { method: "POST", cookie: guest.cookie }), env, {
        id: String(gameId),
      }),
    );
    assert.equal(res.status, 200);
    const body = await readBody(res);
    assert.equal(body.game.status, "finished");
    assert.equal(body.game.winnerId, "1001");
    assert.equal(body.game.finishReason, "resign");

    const again = await resignPost(
      context(makeRequest(`/api/games/${gameId}/resign`, { method: "POST", cookie: host.cookie }), env, {
        id: String(gameId),
      }),
    );
    assert.equal(again.status, 409);
    assert.equal((await readBody(again)).error.code, "GAME_FINISHED");
  } finally {
    close();
  }
});

test("extra) frota inválida é rejeitada no servidor e não trava a partida", async () => {
  const { env, close } = createTestDb();
  try {
    await seedUser(env, "1001", "Host");
    const host = await loginAs(env, "1001");

    const created = await gamesPost(
      context(makeRequest("/api/games", { method: "POST", body: {}, cookie: host.cookie }), env),
    );
    const { game } = await readBody(created);

    const overlapping = {
      ships: FLEET_A.ships.map((ship, index) =>
        index === 4 ? { ...ship, row: 0, col: 3 } : ship,
      ),
    };
    const res = await fleetPost(
      context(
        makeRequest(`/api/games/${game.id}/fleet`, { method: "POST", body: overlapping, cookie: host.cookie }),
        env,
        { id: String(game.id) },
      ),
    );
    assert.equal(res.status, 409);
    assert.equal((await readBody(res)).error.code, "FLEET_OVERLAP");

    const ships = await env.DB.prepare("SELECT COUNT(*) AS total FROM ships").first();
    assert.equal(Number(ships.total), 0, "nada deve ser gravado em frota inválida");

    // Fora do tabuleiro -> 400 FLEET_OUT_OF_BOUNDS.
    const outOfBounds = {
      ships: FLEET_A.ships.map((ship, index) =>
        index === 0 ? { ...ship, col: 6 } : ship,
      ),
    };
    const oob = await fleetPost(
      context(
        makeRequest(`/api/games/${game.id}/fleet`, { method: "POST", body: outOfBounds, cookie: host.cookie }),
        env,
        { id: String(game.id) },
      ),
    );
    assert.equal(oob.status, 400);
    assert.equal((await readBody(oob)).error.code, "FLEET_OUT_OF_BOUNDS");

    // Reenvio idempotente da frota correta.
    const ok1 = await fleetPost(
      context(
        makeRequest(`/api/games/${game.id}/fleet`, { method: "POST", body: FLEET_A, cookie: host.cookie }),
        env,
        { id: String(game.id) },
      ),
    );
    assert.equal(ok1.status, 200);
    const ok2 = await fleetPost(
      context(
        makeRequest(`/api/games/${game.id}/fleet`, { method: "POST", body: FLEET_A, cookie: host.cookie }),
        env,
        { id: String(game.id) },
      ),
    );
    assert.equal(ok2.status, 200);
    assert.equal((await readBody(ok2)).idempotent, true);

    const cells = await env.DB.prepare("SELECT COUNT(*) AS total FROM ship_cells").first();
    assert.equal(Number(cells.total), 17, "reenvio não pode duplicar células");
  } finally {
    close();
  }
});

// ---------------------------------------------------------------------------
// Contratos de nomenclatura (identidade = user_id; opponent vs opponentUsername)
// ---------------------------------------------------------------------------

test("contrato) scoreboard devolve user_id (nunca userId) com contagens corretas", async () => {
  const { env, close } = createTestDb();
  try {
    // Partida real até o fim: o guest desiste, o host vence.
    const { gameId, guest } = await setupPlayingGame(env);
    const resigned = await resignPost(
      context(makeRequest(`/api/games/${gameId}/resign`, { method: "POST", cookie: guest.cookie }), env, {
        id: String(gameId),
      }),
    );
    assert.equal(resigned.status, 200);

    const res = await scoreboardGet(context(makeRequest("/api/scoreboard?limit=10"), env));
    assert.equal(res.status, 200);

    const raw = await res.text();
    const body = JSON.parse(raw);

    // Nomenclatura: snake_case em toda a API.
    assert.ok(!raw.includes('"userId"'), "scoreboard não pode usar `userId`");
    assert.ok(!raw.includes('"userid"'), "scoreboard não pode usar `userid`");

    assert.equal(body.players.length, 2);
    for (const player of body.players) {
      assert.ok("user_id" in player, "cada linha deve ter `user_id`");
      assert.ok(!("userId" in player), "cada linha NÃO pode ter `userId`");
      assert.deepEqual(Object.keys(player).sort(), [
        "avatar",
        "games",
        "losses",
        "position",
        "user_id",
        "username",
        "wins",
      ]);
    }

    const hostRow = body.players.find((p) => p.user_id === "1001");
    const guestRow = body.players.find((p) => p.user_id === "2002");
    assert.ok(hostRow, "host deve aparecer no placar");
    assert.ok(guestRow, "guest deve aparecer no placar");

    assert.equal(hostRow.position, 1);
    assert.equal(hostRow.username, "Host");
    assert.equal(hostRow.wins, 1);
    assert.equal(hostRow.losses, 0);
    assert.equal(hostRow.games, 1);

    assert.equal(guestRow.position, 2);
    assert.equal(guestRow.username, "Guest");
    assert.equal(guestRow.wins, 0);
    assert.equal(guestRow.losses, 1);
    assert.equal(guestRow.games, 1);
  } finally {
    close();
  }
});

test("contrato) GET /api/games expõe opponentUsername (string/null) e nunca `opponent`", async () => {
  const { env, close } = createTestDb();
  try {
    await seedUser(env, "1001", "Host");
    await seedUser(env, "2002", "Guest");
    const host = await loginAs(env, "1001");
    const guest = await loginAs(env, "2002");

    const created = await gamesPost(
      context(makeRequest("/api/games", { method: "POST", body: {}, cookie: host.cookie }), env),
    );
    assert.equal(created.status, 201);
    const { game } = await readBody(created);

    // (a) partida em `waiting`, sem 2º jogador -> null
    const aloneRes = await gamesGet(context(makeRequest("/api/games", { cookie: host.cookie }), env));
    assert.equal(aloneRes.status, 200);
    const aloneRaw = await aloneRes.text();
    const aloneBody = JSON.parse(aloneRaw);
    assert.equal(aloneBody.games.length, 1);

    const aloneEntry = aloneBody.games[0];
    assert.ok("opponentUsername" in aloneEntry, "lista deve expor `opponentUsername`");
    assert.ok(!("opponent" in aloneEntry), "lista NÃO pode expor `opponent`");
    assert.equal(aloneEntry.opponentUsername, null);
    assert.ok(!aloneRaw.includes('"opponent"'), "JSON da lista não pode conter a chave `opponent`");

    // (b) depois do 2º jogador entrar -> string
    const joined = await joinPost(
      context(makeRequest("/api/games/join", { method: "POST", body: { code: game.code }, cookie: guest.cookie }), env),
    );
    assert.equal(joined.status, 200);

    const withRes = await gamesGet(context(makeRequest("/api/games", { cookie: host.cookie }), env));
    const withBody = await readBody(withRes);
    const entry = withBody.games[0];
    assert.equal(typeof entry.opponentUsername, "string");
    assert.equal(entry.opponentUsername, "Guest");
    assert.ok(!("opponent" in entry), "lista NÃO pode expor `opponent`");

    // (c) a lista do guest enxerga o host pelo mesmo campo
    const guestList = await readBody(
      await gamesGet(context(makeRequest("/api/games", { cookie: guest.cookie }), env)),
    );
    assert.equal(guestList.games[0].opponentUsername, "Host");

    // (d) o detalhe continua com `opponent` OBJETO (contrato diferente, nome diferente)
    const detail = await readBody(
      await gameGet(
        context(makeRequest(`/api/games/${game.id}`, { cookie: host.cookie }), env, { id: String(game.id) }),
      ),
    );
    assert.equal(typeof detail.opponent, "object");
    assert.ok(detail.opponent !== null, "no detalhe, `opponent` é objeto");
    assert.deepEqual(Object.keys(detail.opponent).sort(), ["ready", "shipsRemaining", "username"]);
    assert.ok(!("opponentUsername" in detail), "detalhe usa `opponent`, não `opponentUsername`");
  } finally {
    close();
  }
});

test("contrato) identidade é `user_id` em /api/me, /api/scoreboard e /api/games/:id", async () => {
  const { env, close } = createTestDb();
  try {
    const { gameId, host } = await setupPlayingGame(env);

    const me = await readBody(await meGet(context(makeRequest("/api/me", { cookie: host.cookie }), env)));
    assert.equal(me.user.user_id, "1001");
    assert.ok(!("userId" in me.user));

    const board = await readBody(await scoreboardGet(context(makeRequest("/api/scoreboard"), env)));
    // Nenhuma partida finalizada ainda -> lista vazia, mas o formato é o mesmo.
    assert.ok(Array.isArray(board.players));

    const detail = await readBody(
      await gameGet(
        context(makeRequest(`/api/games/${gameId}`, { cookie: host.cookie }), env, { id: String(gameId) }),
      ),
    );
    assert.ok(!("userId" in detail.game), "detalhe não pode usar `userId`");
    assert.ok(!("user_id" in detail.game), "o detalhe identifica o vencedor por `winnerId`");
  } finally {
    close();
  }
});

// ---------------------------------------------------------------------------
// C1 — corrida do tiro: o request perdedor não pode afundar navio nem encerrar
// ---------------------------------------------------------------------------

test("C1) request que perde a corrida do tiro não afunda navio nem encerra a partida", async () => {
  const { env, close } = createTestDb();
  try {
    const { gameId } = await setupPlayingGame(env);
    const nowIso = new Date().toISOString();
    const destroyerId = `${gameId}:1:destroyer`;

    // Estado: 4 dos 5 navios do guest já afundados. O destroyer (row 9, col 0..1)
    // tem só a célula (9,0) atingida — (9,1) seria o tiro que o afunda.
    await env.DB.prepare(
      "UPDATE ships SET sunk = 1, sunk_at = ? WHERE game_id = ? AND owner_id = ? AND kind <> 'destroyer'",
    )
      .bind(nowIso, gameId, "2002")
      .run();
    await env.DB.prepare(
      `INSERT INTO shots (game_id, shooter_id, target_id, row, col, result, ship_id, turn_no, created_at)
       VALUES (?, '1001', '2002', 9, 0, 'acerto', ?, 0, ?)`,
    )
      .bind(gameId, destroyerId, nowIso)
      .run();

    // "O outro request venceu": gravou o tiro do turn_no=1 em (0,0) e avançou o turno.
    await env.DB.batch([
      env.DB.prepare(
        `INSERT INTO shots (game_id, shooter_id, target_id, row, col, result, ship_id, turn_no, created_at)
         VALUES (?, '1001', '2002', 0, 0, 'agua', NULL, 1, ?)`,
      ).bind(gameId, nowIso),
      env.DB.prepare("UPDATE games SET turn_no = 1, current_turn = '2002' WHERE id = ?").bind(gameId),
    ]);

    const beforeShots = await env.DB.prepare("SELECT COUNT(*) AS total FROM shots WHERE game_id = ?")
      .bind(gameId)
      .first();
    const beforeShip = await env.DB.prepare("SELECT sunk FROM ships WHERE id = ?").bind(destroyerId).first();
    assert.equal(Number(beforeShip.sunk), 0, "pré-condição: destroyer ainda não afundado");

    // Request PERDEDOR: mesmo turn_no=1, célula (9,1), resultado que afundaria.
    const statements = buildShotBatch(env.DB, {
      gameId,
      me: "1001",
      targetId: "2002",
      row: 9,
      col: 1,
      turnNo: 1,
      result: "afundado",
      shipId: destroyerId,
      sunkNow: true,
      nowIso,
    });
    await env.DB.batch(statements);

    const afterShip = await env.DB.prepare("SELECT sunk FROM ships WHERE id = ?").bind(destroyerId).first();
    assert.equal(Number(afterShip.sunk), 0, "o navio NÃO pode ser marcado como afundado");

    const game = await env.DB.prepare("SELECT status, winner_id, finish_reason FROM games WHERE id = ?")
      .bind(gameId)
      .first();
    assert.equal(game.status, "playing", "a partida NÃO pode ser encerrada");
    assert.equal(game.winner_id, null);
    assert.equal(game.finish_reason, null);

    const afterShots = await env.DB.prepare("SELECT COUNT(*) AS total FROM shots WHERE game_id = ?")
      .bind(gameId)
      .first();
    assert.equal(Number(afterShots.total), Number(beforeShots.total), "nenhum tiro novo pode ser gravado");
  } finally {
    close();
  }
});

// ---------------------------------------------------------------------------
// M1 — join concorrente: 409 GAME_FULL, nunca 500
// ---------------------------------------------------------------------------

test("M1) join que viola UNIQUE(game_id, slot) devolve 409 GAME_FULL (não 500)", async () => {
  const { env, close } = createTestDb();
  try {
    await seedUser(env, "1001", "Host");
    await seedUser(env, "2002", "Guest");
    await seedUser(env, "3003", "Rival");
    const host = await loginAs(env, "1001");
    const guest = await loginAs(env, "2002");

    const created = await readBody(
      await gamesPost(context(makeRequest("/api/games", { method: "POST", body: {}, cookie: host.cookie }), env)),
    );
    const gameId = created.game.id;

    // Corrida: o slot 1 já foi ocupado, mas o `status` lido pelo guest era 'waiting'.
    await env.DB.prepare(
      "INSERT INTO game_players (game_id, user_id, slot, ready, joined_at) VALUES (?, '3003', 1, 0, ?)",
    )
      .bind(gameId, new Date().toISOString())
      .run();

    const res = await joinPost(
      context(
        makeRequest("/api/games/join", {
          method: "POST",
          body: { code: created.game.code },
          cookie: guest.cookie,
        }),
        env,
      ),
    );

    assert.equal(res.status, 409, "corrida de join deve ser 409, não 500");
    assert.equal((await readBody(res)).error.code, "GAME_FULL");

    const players = await env.DB.prepare("SELECT COUNT(*) AS total FROM game_players WHERE game_id = ?")
      .bind(gameId)
      .first();
    assert.equal(Number(players.total), 2, "o batch deve ser revertido (host + rival, sem o guest)");
    const guestRow = await env.DB.prepare(
      "SELECT user_id FROM game_players WHERE game_id = ? AND user_id = '2002'",
    )
      .bind(gameId)
      .first();
    assert.equal(guestRow, null, "o guest não pode ter sido inserido");
    const game = await env.DB.prepare("SELECT status FROM games WHERE id = ?").bind(gameId).first();
    assert.equal(game.status, "waiting", "o status não pode avançar sem o INSERT");
  } finally {
    close();
  }
});

// ---------------------------------------------------------------------------
// M2 — rate limit em join e shots
// ---------------------------------------------------------------------------

test("M2) join tem rate limit de 20/min por usuário (21ª tentativa -> 429)", async () => {
  const { env, close } = createTestDb();
  try {
    await seedUser(env, "1001", "Host");
    const host = await loginAs(env, "1001");

    for (let i = 0; i < 20; i += 1) {
      const res = await joinPost(
        context(
          makeRequest("/api/games/join", { method: "POST", body: { code: "ZZZ999" }, cookie: host.cookie }),
          env,
        ),
      );
      assert.notEqual(res.status, 429, `tentativa ${i + 1} não deveria ser limitada`);
    }

    const blocked = await joinPost(
      context(
        makeRequest("/api/games/join", { method: "POST", body: { code: "ZZZ999" }, cookie: host.cookie }),
        env,
      ),
    );
    assert.equal(blocked.status, 429);
    assert.equal((await readBody(blocked)).error.code, "RATE_LIMITED");
  } finally {
    close();
  }
});

test("M2) shots tem rate limit de 120/min por usuário (121ª tentativa -> 429)", async () => {
  const { env, close } = createTestDb();
  try {
    await seedUser(env, "1001", "Host");
    const host = await loginAs(env, "1001");

    for (let i = 0; i < 120; i += 1) {
      const res = await shotsPost(
        context(
          makeRequest("/api/games/abc/shots", {
            method: "POST",
            body: { row: 0, col: 0 },
            cookie: host.cookie,
          }),
          env,
          { id: "abc" },
        ),
      );
      assert.notEqual(res.status, 429, `tiro ${i + 1} não deveria ser limitado`);
    }

    const blocked = await shotsPost(
      context(
        makeRequest("/api/games/abc/shots", {
          method: "POST",
          body: { row: 0, col: 0 },
          cookie: host.cookie,
        }),
        env,
        { id: "abc" },
      ),
    );
    assert.equal(blocked.status, 429);
    assert.equal((await readBody(blocked)).error.code, "RATE_LIMITED");
  } finally {
    close();
  }
});

// ---------------------------------------------------------------------------
// M5 — escrita da frota condicionada ao estado
// ---------------------------------------------------------------------------

test("M5) batch de frota em partida 'playing' não escreve nada", async () => {
  const { env, close } = createTestDb();
  try {
    const { gameId } = await setupPlayingGame(env);

    const snapshot = async () =>
      env.DB.prepare(
        `SELECT
           (SELECT COUNT(*) FROM ships WHERE game_id = ? AND owner_id = ?) AS ships,
           (SELECT COUNT(*) FROM ship_cells WHERE game_id = ? AND owner_id = ?) AS cells,
           (SELECT fleet_hash FROM game_players WHERE game_id = ? AND user_id = ?) AS hash`,
      )
        .bind(gameId, "2002", gameId, "2002", gameId, "2002")
        .first();

    const before = await snapshot();

    const altShips = FLEET_A.ships.map((ship) => ({
      ...ship,
      size: SHIP_SIZES[ship.kind],
      cells: Array.from({ length: SHIP_SIZES[ship.kind] }, (_, i) => [ship.row, ship.col + i]),
    }));

    const statements = buildFleetBatch(env.DB, {
      gameId,
      me: "2002",
      slot: 1,
      ships: altShips,
      hash: "hash-alternativo",
      nowIso: new Date().toISOString(),
    });
    await env.DB.batch(statements);

    const after = await snapshot();
    assert.equal(Number(after.ships), Number(before.ships), "navios não podem ser reescritos");
    assert.equal(Number(after.cells), Number(before.cells), "células não podem ser reescritas");
    assert.equal(after.hash, before.hash, "fleet_hash não pode mudar");

    const game = await env.DB.prepare("SELECT status FROM games WHERE id = ?").bind(gameId).first();
    assert.equal(game.status, "playing");
  } finally {
    close();
  }
});

// ---------------------------------------------------------------------------
// B1 — falha do D1 ao consumir o state ainda limpa o cookie bn_oauth
// ---------------------------------------------------------------------------

test("B1) falha do D1 ao consumir o state limpa o cookie bn_oauth (302)", async () => {
  const { env, close } = createTestDb();
  try {
    const state = randomToken(32);

    // Injeta falha apenas no UPDATE de consumo do state.
    const failingDb = {
      prepare(sql) {
        if (/UPDATE\s+oauth_states/i.test(sql)) {
          return {
            bind() {
              return this;
            },
            async run() {
              throw new Error("D1 unavailable");
            },
          };
        }
        return env.DB.prepare(sql);
      },
      batch: (statements) => env.DB.batch(statements),
      exec: (sql) => env.DB.exec(sql),
    };

    const res = await callbackGet(
      context(
        makeRequest(`/api/auth/discord/callback?state=${state}&code=abc`, {
          cookie: `bn_oauth=${state}`,
        }),
        { DB: failingDb },
      ),
    );

    assert.equal(res.status, 302);
    assert.match(res.headers.get("Location"), /auth_error=unavailable/);

    const cookies = res.headers.getSetCookie();
    assert.ok(
      cookies.some((c) => c.startsWith("bn_oauth=;") && /Max-Age=0/.test(c)),
      `esperava bn_oauth limpo, veio ${JSON.stringify(cookies)}`,
    );
  } finally {
    close();
  }
});

// ---------------------------------------------------------------------------
// B4 — resign sem oponente vira 'abandoned' e não conta no placar
// ---------------------------------------------------------------------------

test("B4) resign em partida 'waiting' vira 'abandoned' e não conta no placar", async () => {
  const { env, close } = createTestDb();
  try {
    await seedUser(env, "1001", "Host");
    const host = await loginAs(env, "1001");

    const created = await readBody(
      await gamesPost(context(makeRequest("/api/games", { method: "POST", body: {}, cookie: host.cookie }), env)),
    );
    const gameId = created.game.id;

    const res = await resignPost(
      context(
        makeRequest(`/api/games/${gameId}/resign`, { method: "POST", body: {}, cookie: host.cookie }),
        env,
        { id: String(gameId) },
      ),
    );

    assert.equal(res.status, 200);
    const body = await readBody(res);
    assert.equal(body.game.status, "abandoned");
    assert.equal(body.game.winnerId, null);
    assert.equal(body.game.finishReason, "abandoned");

    const row = await env.DB.prepare("SELECT status, winner_id, finish_reason FROM games WHERE id = ?")
      .bind(gameId)
      .first();
    assert.equal(row.status, "abandoned");
    assert.equal(row.winner_id, null);
    assert.equal(row.finish_reason, "abandoned");

    const board = await readBody(await scoreboardGet(context(makeRequest("/api/scoreboard"), env)));
    assert.equal(board.players.length, 0, "partida abandonada não entra no placar");
  } finally {
    close();
  }
});

// ---------------------------------------------------------------------------
// Lobby: GET /api/games/open
// ---------------------------------------------------------------------------

test("open) sem sessão devolve 401 UNAUTHENTICATED", async () => {
  const { env, close } = createTestDb();
  try {
    const res = await openRequest(context(makeRequest("/api/games/open"), env));
    assert.equal(res.status, 401);
    assert.equal((await readBody(res)).error.code, "UNAUTHENTICATED");
  } finally {
    close();
  }
});

test("open) sem env.DB devolve 503 DB_UNAVAILABLE", async () => {
  const res = await openRequest(context(makeRequest("/api/games/open"), {}));
  assert.equal(res.status, 503);
  assert.equal((await readBody(res)).error.code, "DB_UNAVAILABLE");
});

test("open) lista só partidas 'waiting' (placing/playing não aparecem)", async () => {
  const { env, close } = createTestDb();
  try {
    await seedUser(env, "1001", "Host");
    await seedUser(env, "2002", "Guest");
    await seedUser(env, "3003", "Viewer");
    const host = await loginAs(env, "1001");
    const guest = await loginAs(env, "2002");
    const viewer = await loginAs(env, "3003");

    // (a) waiting — deve aparecer
    const waiting = await readBody(
      await gamesPost(context(makeRequest("/api/games", { method: "POST", body: {}, cookie: host.cookie }), env)),
    );

    // (b) placing — NÃO deve aparecer
    const placing = await readBody(
      await gamesPost(context(makeRequest("/api/games", { method: "POST", body: {}, cookie: host.cookie }), env)),
    );
    const joined = await joinPost(
      context(
        makeRequest("/api/games/join", {
          method: "POST",
          body: { code: placing.game.code },
          cookie: guest.cookie,
        }),
        env,
      ),
    );
    assert.equal(joined.status, 200);

    // (c) playing — NÃO deve aparecer
    const playing = await setupPlayingGame(env);

    const res = await openRequest(
      context(makeRequest("/api/games/open", { cookie: viewer.cookie }), env),
    );
    assert.equal(res.status, 200);
    const body = await readBody(res);
    assert.equal(body.ok, true);
    assert.equal(body.games.length, 1, JSON.stringify(body.games));
    assert.equal(body.games[0].id, waiting.game.id);
    assert.ok(!body.games.some((g) => g.id === placing.game.id), "placing não pode aparecer");
    assert.ok(!body.games.some((g) => g.id === playing.gameId), "playing não pode aparecer");
  } finally {
    close();
  }
});

test("open) não lista a partida que eu mesmo hospedo", async () => {
  const { env, close } = createTestDb();
  try {
    await seedUser(env, "1001", "Host");
    const host = await loginAs(env, "1001");

    const created = await readBody(
      await gamesPost(context(makeRequest("/api/games", { method: "POST", body: {}, cookie: host.cookie }), env)),
    );

    const res = await openRequest(
      context(makeRequest("/api/games/open", { cookie: host.cookie }), env),
    );
    assert.equal(res.status, 200);
    const body = await readBody(res);
    assert.deepEqual(body.games, []);
    assert.ok(!body.games.some((g) => g.id === created.game.id));
  } finally {
    close();
  }
});

test("open) outro usuário vê a partida com code e hostUsername corretos", async () => {
  const { env, close } = createTestDb();
  try {
    await seedUser(env, "1001", "Host");
    await seedUser(env, "4004", "Viewer");
    const host = await loginAs(env, "1001");
    const viewer = await loginAs(env, "4004");

    const created = await readBody(
      await gamesPost(context(makeRequest("/api/games", { method: "POST", body: {}, cookie: host.cookie }), env)),
    );

    const res = await openRequest(
      context(makeRequest("/api/games/open", { cookie: viewer.cookie }), env),
    );
    assert.equal(res.status, 200);
    const body = await readBody(res);
    const entry = body.games.find((g) => g.id === created.game.id);
    assert.ok(entry, JSON.stringify(body.games));
    assert.equal(entry.code, created.game.code);
    assert.equal(entry.hostUsername, "Host");
    assert.equal(typeof entry.createdAt, "string");
  } finally {
    close();
  }
});

test("open) não expõe host_id, user_id nem avatar", async () => {
  const { env, close } = createTestDb();
  try {
    await seedUser(env, "1001", "Host", "https://cdn.discordapp.com/avatars/1001/aaa.png");
    await seedUser(env, "4004", "Viewer");
    const host = await loginAs(env, "1001");
    const viewer = await loginAs(env, "4004");

    await gamesPost(context(makeRequest("/api/games", { method: "POST", body: {}, cookie: host.cookie }), env));

    const res = await openRequest(
      context(makeRequest("/api/games/open", { cookie: viewer.cookie }), env),
    );
    const raw = await res.text();

    for (const forbidden of ['"host_id"', '"user_id"', '"avatar"', '"hostId"', '"userId"']) {
      assert.ok(!raw.includes(forbidden), `resposta não pode conter ${forbidden}: ${raw}`);
    }

    const body = JSON.parse(raw);
    assert.deepEqual(Object.keys(body.games[0]).sort(), [
      "code",
      "createdAt",
      "hostUsername",
      "id",
    ]);
  } finally {
    close();
  }
});

test("open) POST devolve 405 METHOD_NOT_ALLOWED", async () => {
  const { env, close } = createTestDb();
  try {
    const res = await openRequest(
      context(makeRequest("/api/games/open", { method: "POST", body: {} }), env),
    );
    assert.equal(res.status, 405);
    assert.equal(res.headers.get("Allow"), "GET");
    assert.equal((await readBody(res)).error.code, "METHOD_NOT_ALLOWED");
  } finally {
    close();
  }
});
