/**
 * Cloudflare Pages Function — POST /api/games/[id]/resign
 *
 * Desistência. Nenhum dado é lido do corpo.
 *
 *  - Com oponente (`placing`/`playing`) -> `finished`, `finish_reason='resign'`,
 *    `winner_id` = oponente. Conta no placar.
 *  - Sem oponente (`waiting`) -> `abandoned`, `winner_id=NULL`,
 *    `finish_reason='abandoned'`. NÃO conta no placar (as queries de placar
 *    filtram `status='finished'`).
 *
 * Encerrar uma partida vazia como `finished` com vencedor nulo deixaria um
 * registro inconsistente e sem sentido competitivo; por isso `abandoned`.
 */

import { assertSameOrigin, handle, HttpError, json, requireDb } from "../../../../lib/http.js";
import { requireSession } from "../../../../lib/session.js";
import { parseGameId } from "../../../../lib/game-rules.js";

export const onRequestPost = handle(async ({ request, env, params }) => {
  assertSameOrigin(request);
  const db = requireDb(env);
  const { user } = await requireSession(request, env);
  const me = user.user_id;

  const gameId = parseGameId(params && params.id);
  if (gameId === null) throw new HttpError("GAME_NOT_FOUND", 404, "Partida não encontrada.");

  const game = await db
    .prepare(
      `SELECT g.id, g.status,
              (SELECT COUNT(*) FROM game_players WHERE game_id = g.id AND user_id <> ?) AS opponents
         FROM games g
         JOIN game_players gp ON gp.game_id = g.id AND gp.user_id = ?
        WHERE g.id = ?`,
    )
    .bind(me, me, gameId)
    .first();

  if (!game) throw new HttpError("GAME_NOT_FOUND", 404, "Partida não encontrada.");
  if (String(game.status) === "finished" || String(game.status) === "abandoned") {
    throw new HttpError("GAME_FINISHED", 409, "A partida já foi encerrada.");
  }

  const nowIso = new Date().toISOString();
  const hasOpponent = Number(game.opponents ?? 0) > 0;

  const statements = hasOpponent
    ? [
        db
          .prepare(
            `UPDATE games
                SET status = 'finished',
                    winner_id = (SELECT user_id FROM game_players WHERE game_id = ? AND user_id <> ? LIMIT 1),
                    finish_reason = 'resign',
                    current_turn = NULL,
                    finished_at = ?,
                    updated_at = ?
              WHERE id = ? AND status IN ('placing','playing')`,
          )
          .bind(gameId, me, nowIso, nowIso, gameId),
      ]
    : [
        db
          .prepare(
            `UPDATE games
                SET status = 'abandoned',
                    winner_id = NULL,
                    finish_reason = 'abandoned',
                    current_turn = NULL,
                    finished_at = ?,
                    updated_at = ?
              WHERE id = ? AND status = 'waiting'`,
          )
          .bind(nowIso, nowIso, gameId),
      ];

  const results = await db.batch(statements);

  if (Number(results?.[0]?.meta?.changes ?? 0) !== 1) {
    throw new HttpError("GAME_FINISHED", 409, "A partida já foi encerrada.");
  }

  const state = await db
    .prepare("SELECT status, winner_id, finish_reason, finished_at FROM games WHERE id = ?")
    .bind(gameId)
    .first();

  return json({
    ok: true,
    game: {
      id: gameId,
      status: state ? String(state.status) : hasOpponent ? "finished" : "abandoned",
      winnerId: state && state.winner_id != null ? String(state.winner_id) : null,
      finishReason:
        state && state.finish_reason != null
          ? String(state.finish_reason)
          : hasOpponent
            ? "resign"
            : "abandoned",
      finishedAt: state && state.finished_at != null ? String(state.finished_at) : nowIso,
    },
  });
});
