/**
 * Cloudflare Pages Function — POST /api/games/[id]/shots
 *
 * Entrada: `{ "row": 4, "col": 4 }`. Nada mais é lido do cliente.
 *
 * O resultado é calculado EXCLUSIVAMENTE no servidor:
 *  - célula pertence a `ship_cells` do alvo  -> `acerto`
 *  - e todas as células daquele navio já têm tiro -> `afundado`
 *  - caso contrário -> `agua`
 *
 * Atomicidade: um único `env.DB.batch()` em que o INSERT do tiro é condicionado
 * ao claim de turno (`status='playing' AND current_turn=? AND turn_no=?`).
 * Se outro request já consumiu o turno, o INSERT grava 0 linhas e todo o resto
 * do batch (avanço de turno, sunk, fim de jogo) também não altera nada, pois
 * cada statement seguinte exige EXISTS do tiro daquele turno.
 *
 * A resposta nunca contém coordenada de navio: só `{row, col, result, display}`.
 */

import {
  assertSameOrigin,
  consumeRateLimit,
  handle,
  HttpError,
  json,
  readJson,
  requireDb,
  toIntCoord,
} from "../../../../lib/http.js";
import { requireSession } from "../../../../lib/session.js";
import { isSunk, parseGameId, SHOT_DISPLAY } from "../../../../lib/game-rules.js";
import { buildShotBatch } from "../../../../lib/shot-batch.js";

const RESULT_AGUA = "agua";
const RESULT_ACERTO = "acerto";
const RESULT_AFUNDADO = "afundado";

// Uma partida completa tem ~40–70 tiros; 120/min por usuário não atrapalha
// o jogo normal e ainda corta scripts de força bruta/varredura.
const SHOTS_LIMIT = 120;
const SHOTS_WINDOW_SECONDS = 60;

export const onRequestPost = handle(async ({ request, env, params }) => {
  assertSameOrigin(request);
  const db = requireDb(env);
  const { user } = await requireSession(request, env);
  const me = user.user_id;

  const limit = await consumeRateLimit(env, `shots:${me}`, SHOTS_LIMIT, SHOTS_WINDOW_SECONDS);
  if (!limit.allowed) {
    throw new HttpError("RATE_LIMITED", 429, "Muitos disparos em pouco tempo. Aguarde alguns segundos.");
  }

  const gameId = parseGameId(params && params.id);
  if (gameId === null) throw new HttpError("GAME_NOT_FOUND", 404, "Partida não encontrada.");

  const game = await db
    .prepare(
      `SELECT g.id, g.status, g.current_turn, g.turn_no, g.host_id, gp.slot AS slot
         FROM games g
         JOIN game_players gp ON gp.game_id = g.id AND gp.user_id = ?
        WHERE g.id = ?`,
    )
    .bind(me, gameId)
    .first();

  // Não participante -> 404 (não confirma existência da partida).
  if (!game) throw new HttpError("GAME_NOT_FOUND", 404, "Partida não encontrada.");

  const status = String(game.status);
  if (status === "finished" || status === "abandoned") {
    throw new HttpError("GAME_FINISHED", 409, "A partida já foi encerrada.");
  }
  if (status !== "playing") {
    throw new HttpError("INVALID_STATE", 409, "A partida ainda não está em fase de combate.");
  }

  if (game.current_turn == null || String(game.current_turn) !== me) {
    throw new HttpError("NOT_YOUR_TURN", 409, "Não é a sua vez.");
  }

  const body = await readJson(request);
  const row = toIntCoord(body.row);
  const col = toIntCoord(body.col);
  if (row === null || col === null) {
    throw new HttpError("INVALID_COORDINATES", 400, "Coordenadas devem ser inteiros de 0 a 9.");
  }

  const opponent = await db
    .prepare("SELECT user_id FROM game_players WHERE game_id = ? AND user_id <> ? LIMIT 1")
    .bind(gameId, me)
    .first();
  if (!opponent) throw new HttpError("INVALID_STATE", 409, "Partida sem oponente.");

  const targetId = String(opponent.user_id);
  const turnNo = Number(game.turn_no);

  // Tiro repetido: verificação explícita (o UNIQUE também protege).
  const duplicate = await db
    .prepare("SELECT id FROM shots WHERE game_id = ? AND target_id = ? AND row = ? AND col = ?")
    .bind(gameId, targetId, row, col)
    .first();
  if (duplicate) throw new HttpError("DUPLICATE_SHOT", 409, "Esta coordenada já foi atingida.");

  // Cálculo do resultado — só o servidor conhece ship_cells do alvo.
  const cell = await db
    .prepare("SELECT ship_id FROM ship_cells WHERE game_id = ? AND owner_id = ? AND row = ? AND col = ?")
    .bind(gameId, targetId, row, col)
    .first();

  let result = RESULT_AGUA;
  let shipId = null;
  let sunkNow = false;

  if (cell && cell.ship_id != null) {
    shipId = String(cell.ship_id);
    const ship = await db
      .prepare("SELECT size FROM ships WHERE id = ? AND game_id = ? AND owner_id = ?")
      .bind(shipId, gameId, targetId)
      .first();
    if (!ship) throw new HttpError("INVALID_STATE", 409, "Estado da partida inconsistente.");

    const priorHits = await db
      .prepare("SELECT row, col FROM shots WHERE game_id = ? AND target_id = ? AND ship_id = ?")
      .bind(gameId, targetId, shipId)
      .all();

    const hitCells = (priorHits?.results || []).map((hit) => [Number(hit.row), Number(hit.col)]);
    hitCells.push([row, col]);

    if (isSunk(hitCells, Number(ship.size))) {
      result = RESULT_AFUNDADO;
      sunkNow = true;
    } else {
      result = RESULT_ACERTO;
    }
  }

  const nowIso = new Date().toISOString();
  const statements = buildShotBatch(db, {
    gameId,
    me,
    targetId,
    row,
    col,
    turnNo,
    result,
    shipId,
    sunkNow,
    nowIso,
  });

  let results;
  try {
    results = await db.batch(statements);
  } catch (err) {
    const message = String(err && err.message ? err.message : "");
    if (/UNIQUE constraint failed/i.test(message)) {
      throw new HttpError("DUPLICATE_SHOT", 409, "Esta coordenada já foi atingida.");
    }
    throw err;
  }

  const inserted = Number(results?.[0]?.meta?.changes ?? 0);
  if (inserted !== 1) {
    // Diagnóstico: por que o claim falhou?
    const again = await db
      .prepare("SELECT id FROM shots WHERE game_id = ? AND target_id = ? AND row = ? AND col = ?")
      .bind(gameId, targetId, row, col)
      .first();
    if (again) throw new HttpError("DUPLICATE_SHOT", 409, "Esta coordenada já foi atingida.");

    const current = await db
      .prepare("SELECT status, current_turn FROM games WHERE id = ?")
      .bind(gameId)
      .first();
    if (current && (current.status === "finished" || current.status === "abandoned")) {
      throw new HttpError("GAME_FINISHED", 409, "A partida já foi encerrada.");
    }
    if (current && String(current.status) !== "playing") {
      throw new HttpError("INVALID_STATE", 409, "A partida não está em fase de combate.");
    }
    throw new HttpError("NOT_YOUR_TURN", 409, "Não é a sua vez.");
  }

  const state = await db
    .prepare("SELECT status, current_turn, turn_no, winner_id, finished_at FROM games WHERE id = ?")
    .bind(gameId)
    .first();

  const remaining = await db
    .prepare("SELECT COUNT(*) AS total FROM ships WHERE game_id = ? AND owner_id = ? AND sunk = 0")
    .bind(gameId, targetId)
    .first();

  return json({
    ok: true,
    shot: {
      row,
      col,
      result,
      display: SHOT_DISPLAY[result] || result,
    },
    game: {
      id: gameId,
      status: state ? String(state.status) : status,
      yourTurn: Boolean(state && state.current_turn != null && String(state.current_turn) === me),
      turnNo: Number(state?.turn_no ?? turnNo + 1),
      shipsRemaining: Number(remaining?.total ?? 0),
      winnerId: state && state.winner_id != null ? String(state.winner_id) : null,
      finishedAt: state && state.finished_at != null ? String(state.finished_at) : null,
    },
  });
});
