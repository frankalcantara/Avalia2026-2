/**
 * Cloudflare Pages Function — POST /api/games/[id]/fleet
 *
 * Recebe APENAS `kind`, `row`, `col` e `orientation` de cada navio.
 * O tamanho (`size`) é derivado no servidor por `SHIP_SIZES`; qualquer `size`
 * enviado pelo cliente é ignorado.
 *
 * Toda a escrita acontece em UM `env.DB.batch()` (atômico no D1):
 *  1. apaga ship_cells do jogador
 *  2. apaga ships do jogador
 *  3. insere os 5 navios (id determinístico)
 *  4. insere as 17 células
 *  5. marca game_players.ready = 1 + fleet_hash
 *  6. se os 2 jogadores estiverem ready -> status = 'playing'
 */

import {
  assertSameOrigin,
  handle,
  HttpError,
  json,
  readJson,
  requireDb,
} from "../../../../lib/http.js";
import { requireSession } from "../../../../lib/session.js";
import {
  FLEET_TOTAL_CELLS,
  fleetHash,
  parseGameId,
  validateFleet,
} from "../../../../lib/game-rules.js";
import { buildFleetBatch } from "../../../../lib/fleet-batch.js";

const FLEET_CODES = new Set([
  "FLEET_INVALID_BODY",
  "FLEET_INCOMPLETE",
  "FLEET_DUPLICATE_KIND",
  "FLEET_BAD_KIND",
  "FLEET_BAD_ORIENTATION",
  "INVALID_COORDINATES",
  "FLEET_OUT_OF_BOUNDS",
  "FLEET_OVERLAP",
]);

const FLEET_MESSAGES = Object.freeze({
  FLEET_INVALID_BODY: "Formato de frota inválido.",
  FLEET_INCOMPLETE: "A frota deve conter exatamente 5 navios.",
  FLEET_DUPLICATE_KIND: "Há tipos de navio repetidos na frota.",
  FLEET_BAD_KIND: "Tipo de navio desconhecido.",
  FLEET_BAD_ORIENTATION: "Orientação deve ser 'H' ou 'V'.",
  INVALID_COORDINATES: "Coordenadas devem ser inteiros de 0 a 9.",
  FLEET_OUT_OF_BOUNDS: "Navio posicionado fora dos limites do tabuleiro.",
  FLEET_OVERLAP: "Navios não podem se sobrepor.",
});

export const onRequestPost = handle(async ({ request, env, params }) => {
  assertSameOrigin(request);
  const db = requireDb(env);
  const { user } = await requireSession(request, env);
  const me = user.user_id;

  const gameId = parseGameId(params && params.id);
  if (gameId === null) throw new HttpError("GAME_NOT_FOUND", 404, "Partida não encontrada.");

  const row = await db
    .prepare(
      `SELECT g.id, g.status, g.host_id, gp.slot AS slot, gp.ready AS ready, gp.fleet_hash AS fleet_hash
         FROM games g
         JOIN game_players gp ON gp.game_id = g.id AND gp.user_id = ?
        WHERE g.id = ?`,
    )
    .bind(me, gameId)
    .first();

  if (!row) throw new HttpError("GAME_NOT_FOUND", 404, "Partida não encontrada.");

  const status = String(row.status);
  if (status === "playing" || status === "finished" || status === "abandoned") {
    throw new HttpError("FLEET_LOCKED", 409, "A frota já foi travada nesta partida.");
  }

  const body = await readJson(request);
  const validation = validateFleet(body);
  if (!validation.ok) {
    const code = FLEET_CODES.has(validation.code) ? validation.code : "FLEET_INVALID_BODY";
    const httpStatus = code === "FLEET_OVERLAP" ? 409 : 400;
    throw new HttpError(code, httpStatus, FLEET_MESSAGES[code] || "Frota inválida.");
  }

  const ships = validation.ships;
  const slot = Number(row.slot);
  const hash = await fleetHash(ships);

  // Reenvio idempotente: mesma frota + já ready -> nada a fazer.
  if (Number(row.ready) === 1 && row.fleet_hash === hash) {
    return json({
      ok: true,
      ready: true,
      idempotent: true,
      game: { id: gameId, status },
      ships: ships.map(({ kind, size, row: r, col: c, orientation }) => ({
        kind,
        size,
        row: r,
        col: c,
        orientation,
      })),
    });
  }

  const nowIso = new Date().toISOString();
  const statements = buildFleetBatch(db, { gameId, me, slot, ships, hash, nowIso });

  try {
    await db.batch(statements);
  } catch (err) {
    const message = String(err && err.message ? err.message : "");
    if (/UNIQUE constraint failed/i.test(message)) {
      throw new HttpError("FLEET_OVERLAP", 409, FLEET_MESSAGES.FLEET_OVERLAP);
    }
    if (/FOREIGN KEY constraint failed/i.test(message)) {
      throw new HttpError("FLEET_INVALID_BODY", 400, "Frota inconsistente.");
    }
    throw err;
  }

  const after = await db
    .prepare("SELECT status, current_turn, turn_no FROM games WHERE id = ?")
    .bind(gameId)
    .first();

  return json({
    ok: true,
    ready: true,
    idempotent: false,
    game: {
      id: gameId,
      status: after ? String(after.status) : status,
      yourTurn: Boolean(after && after.current_turn != null && String(after.current_turn) === me),
      turnNo: Number(after?.turn_no ?? 0),
    },
    ships: ships.map(({ kind, size, row: r, col: c, orientation }) => ({
      kind,
      size,
      row: r,
      col: c,
      orientation,
    })),
    cells: FLEET_TOTAL_CELLS,
  });
});
