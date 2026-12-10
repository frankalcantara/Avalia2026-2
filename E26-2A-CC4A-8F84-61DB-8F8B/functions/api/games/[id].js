/**
 * Cloudflare Pages Function — GET /api/games/[id]
 *
 * Projeção ESTRITAMENTE pessoal do estado da partida.
 *
 * Anti-cheat / anti-IDOR:
 *  - não participante recebe 404 (não 403), para não confirmar existência;
 *  - a frota do oponente NUNCA sai daqui: nem `ships`, nem `ship_cells`,
 *    nem `ship_id`, nem coordenadas. O único metadado alheio é
 *    `opponent.shipsRemaining`;
 *  - os tiros são devolvidos como coordenadas do tabuleiro do ALVO, o que é
 *    informação legítima de quem disparou / de quem foi atingido.
 */

import { handle, HttpError, json, requireDb } from "../../../lib/http.js";
import { requireSession } from "../../../lib/session.js";
import { parseGameId } from "../../../lib/game-rules.js";

export const onRequestGet = handle(async ({ request, env, params }) => {
  const db = requireDb(env);
  const { user } = await requireSession(request, env);
  const me = user.user_id;

  const gameId = parseGameId(params && params.id);
  if (gameId === null) throw new HttpError("GAME_NOT_FOUND", 404, "Partida não encontrada.");

  const game = await db
    .prepare(
      `SELECT g.id, g.code, g.status, g.current_turn, g.turn_no, g.winner_id,
              g.finish_reason, g.started_at, g.finished_at, g.updated_at,
              gp.slot AS you_slot, gp.ready AS you_ready
         FROM games g
         JOIN game_players gp ON gp.game_id = g.id AND gp.user_id = ?
        WHERE g.id = ?`,
    )
    .bind(me, gameId)
    .first();

  if (!game) throw new HttpError("GAME_NOT_FOUND", 404, "Partida não encontrada.");

  const opponentRow = await db
    .prepare(
      `SELECT gp.user_id AS user_id, gp.ready AS ready, u.username AS username
         FROM game_players gp
         JOIN discord_users u ON u.user_id = gp.user_id
        WHERE gp.game_id = ? AND gp.user_id <> ?
        LIMIT 1`,
    )
    .bind(gameId, me)
    .first();

  const ownShips = await db
    .prepare(
      `SELECT kind, size, row, col, orientation, sunk
         FROM ships
        WHERE game_id = ? AND owner_id = ?
        ORDER BY row, col, kind`,
    )
    .bind(gameId, me)
    .all();

  const yourShots = await db
    .prepare(
      `SELECT row, col, result, turn_no
         FROM shots
        WHERE game_id = ? AND shooter_id = ?
        ORDER BY id`,
    )
    .bind(gameId, me)
    .all();

  const incomingShots = await db
    .prepare(
      `SELECT row, col, result, turn_no
         FROM shots
        WHERE game_id = ? AND target_id = ?
        ORDER BY id`,
    )
    .bind(gameId, me)
    .all();

  let opponentShipsRemaining = 0;
  if (opponentRow) {
    const remaining = await db
      .prepare("SELECT COUNT(*) AS total FROM ships WHERE game_id = ? AND owner_id = ? AND sunk = 0")
      .bind(gameId, String(opponentRow.user_id))
      .first();
    opponentShipsRemaining = Number(remaining?.total ?? 0);
  }

  return json({
    ok: true,
    game: {
      id: Number(game.id),
      code: String(game.code),
      status: String(game.status),
      youSlot: Number(game.you_slot),
      yourTurn: game.current_turn != null && String(game.current_turn) === me,
      turnNo: Number(game.turn_no),
      winnerId: game.winner_id == null ? null : String(game.winner_id),
      finishReason: game.finish_reason == null ? null : String(game.finish_reason),
      startedAt: game.started_at == null ? null : String(game.started_at),
      finishedAt: game.finished_at == null ? null : String(game.finished_at),
      updatedAt: String(game.updated_at),
    },
    you: {
      ready: Number(game.you_ready) === 1,
      ships: (ownShips?.results || []).map((ship) => ({
        kind: String(ship.kind),
        size: Number(ship.size),
        row: Number(ship.row),
        col: Number(ship.col),
        orientation: String(ship.orientation),
        sunk: Number(ship.sunk) === 1,
      })),
    },
    opponent: opponentRow
      ? {
          username: String(opponentRow.username ?? ""),
          ready: Number(opponentRow.ready) === 1,
          shipsRemaining: opponentShipsRemaining,
        }
      : null,
    yourShots: (yourShots?.results || []).map((shot) => ({
      row: Number(shot.row),
      col: Number(shot.col),
      result: String(shot.result),
      turnNo: Number(shot.turn_no),
    })),
    incomingShots: (incomingShots?.results || []).map((shot) => ({
      row: Number(shot.row),
      col: Number(shot.col),
      result: String(shot.result),
      turnNo: Number(shot.turn_no),
    })),
  });
});
