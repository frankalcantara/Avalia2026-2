/**
 * Cloudflare Pages Function — POST /api/games/join
 *
 * Entrada: `{ "code": "ABC234" }`.
 * A identidade vem da sessão. `status` só avança `waiting -> placing` quando
 * a transição lógica (UPDATE guardado + INSERT guardado) realmente acontece.
 */

import {
  assertSameOrigin,
  consumeRateLimit,
  handle,
  HttpError,
  json,
  readJson,
  requireDb,
} from "../../../lib/http.js";
import { requireSession } from "../../../lib/session.js";
import { isValidGameCode } from "../../../lib/game-rules.js";

const JOIN_LIMIT = 20;
const JOIN_WINDOW_SECONDS = 60;

export const onRequestPost = handle(async ({ request, env }) => {
  assertSameOrigin(request);
  const db = requireDb(env);
  const { user } = await requireSession(request, env);
  const me = user.user_id;

  const limit = await consumeRateLimit(env, `join:${me}`, JOIN_LIMIT, JOIN_WINDOW_SECONDS);
  if (!limit.allowed) {
    throw new HttpError("RATE_LIMITED", 429, "Muitas tentativas de entrada. Tente novamente em instantes.");
  }

  const body = await readJson(request);
  const rawCode = typeof body.code === "string" ? body.code.trim().toUpperCase() : "";
  if (!isValidGameCode(rawCode)) {
    throw new HttpError("INVALID_CODE", 400, "Código de partida inválido.");
  }

  const game = await db
    .prepare("SELECT id, code, status, host_id FROM games WHERE code = ?")
    .bind(rawCode)
    .first();

  if (!game) throw new HttpError("GAME_NOT_FOUND", 404, "Partida não encontrada.");
  if (String(game.host_id) === me) throw new HttpError("SELF_JOIN", 409, "Você já está nesta partida.");
  if (String(game.status) !== "waiting") {
    throw new HttpError("GAME_NOT_JOINABLE", 409, "Esta partida não está mais aceitando jogadores.");
  }

  const gameId = Number(game.id);
  const nowIso = new Date().toISOString();

  let results;
  try {
    results = await db.batch([
      db
        .prepare(
          `UPDATE games
              SET status = 'placing', updated_at = ?
            WHERE id = ?
              AND status = 'waiting'
              AND (SELECT COUNT(*) FROM game_players WHERE game_id = ?) < 2`,
        )
        .bind(nowIso, gameId, gameId),
      db
        .prepare(
          `INSERT INTO game_players (game_id, user_id, slot, ready, fleet_hash, joined_at, ready_at)
           SELECT ?, ?, 1, 0, NULL, ?, NULL
            WHERE EXISTS (SELECT 1 FROM games WHERE id = ? AND status = 'placing')
              AND NOT EXISTS (SELECT 1 FROM game_players WHERE game_id = ? AND user_id = ?)`,
        )
        .bind(gameId, me, nowIso, gameId, gameId, me),
    ]);
  } catch (err) {
    // Corrida real: dois jogadores leem `waiting` e entram juntos. O segundo
    // viola UNIQUE(game_id, slot) e o batch aborta. Sem este catch o erro
    // viraria 500 INTERNAL_ERROR e o cliente perderia o diagnóstico.
    const message = String(err && err.message ? err.message : "");
    if (/UNIQUE constraint failed/i.test(message)) {
      throw new HttpError("GAME_FULL", 409, "A partida já está cheia.");
    }
    throw err;
  }

  const statusChanged = Number(results?.[0]?.meta?.changes ?? 0);
  const playerInserted = Number(results?.[1]?.meta?.changes ?? 0);

  if (statusChanged !== 1 || playerInserted !== 1) {
    // Diagnóstico sem vazar estado alheio.
    const count = await db
      .prepare("SELECT COUNT(*) AS total FROM game_players WHERE game_id = ?")
      .bind(gameId)
      .first();
    if (Number(count?.total ?? 0) >= 2) {
      throw new HttpError("GAME_FULL", 409, "A partida já está cheia.");
    }
    throw new HttpError("GAME_NOT_JOINABLE", 409, "Esta partida não está mais aceitando jogadores.");
  }

  return json({
    ok: true,
    game: { id: gameId, code: String(game.code), status: "placing", youSlot: 1 },
  });
});
