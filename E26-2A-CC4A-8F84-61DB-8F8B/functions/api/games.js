/**
 * Cloudflare Pages Function — /api/games
 *
 *  GET  -> lista as partidas do usuário autenticado (sem nenhum dado de frota).
 *  POST -> cria uma partida `waiting` com o host vindo da sessão (slot 0).
 *
 * Nunca lê identidade do corpo: `host_id` é sempre `session.user_id`.
 */

import {
  consumeRateLimit,
  handle,
  HttpError,
  json,
  readJson,
  requireDb,
  assertSameOrigin,
} from "../../lib/http.js";
import { requireSession } from "../../lib/session.js";
import { generateGameCode } from "../../lib/game-rules.js";

const CREATE_LIMIT = 10;
const CREATE_WINDOW_SECONDS = 60;
const CODE_RETRIES = 5;

export const onRequestGet = handle(async ({ request, env }) => {
  const db = requireDb(env);
  const { user } = await requireSession(request, env);
  const me = user.user_id;

  const rows = await db
    .prepare(
      `SELECT
         g.id                       AS id,
         g.code                     AS code,
         g.status                   AS status,
         g.turn_no                  AS turn_no,
         g.updated_at               AS updated_at,
         gp.slot                    AS you_slot,
         CASE WHEN g.current_turn = ? THEN 1 ELSE 0 END AS your_turn,
         (SELECT u.username
            FROM game_players gp2
            JOIN discord_users u ON u.user_id = gp2.user_id
           WHERE gp2.game_id = g.id
             AND gp2.user_id <> ?
           LIMIT 1)                 AS opponent_username
       FROM games g
       JOIN game_players gp ON gp.game_id = g.id AND gp.user_id = ?
      ORDER BY g.updated_at DESC
      LIMIT 50`,
    )
    .bind(me, me, me)
    .all();

  const games = (rows?.results || []).map((row) => ({
    id: Number(row.id),
    code: String(row.code),
    status: String(row.status),
    youSlot: Number(row.you_slot),
    opponentUsername: row.opponent_username == null ? null : String(row.opponent_username),
    yourTurn: Number(row.your_turn) === 1,
    turnNo: Number(row.turn_no),
    updatedAt: String(row.updated_at),
  }));

  return json({ ok: true, games });
});

export const onRequestPost = handle(async ({ request, env }) => {
  assertSameOrigin(request);
  const db = requireDb(env);
  const { user } = await requireSession(request, env);
  const me = user.user_id;

  // Corpo é opcional (não há campo confiável a ler); valida apenas a forma.
  await readJson(request).catch((err) => {
    if (err instanceof HttpError && err.code === "PAYLOAD_TOO_LARGE") throw err;
    return {};
  });

  const limit = await consumeRateLimit(env, `games:create:${me}`, CREATE_LIMIT, CREATE_WINDOW_SECONDS);
  if (!limit.allowed) {
    throw new HttpError("RATE_LIMITED", 429, "Muitas partidas criadas em pouco tempo. Tente novamente em instantes.");
  }

  const nowIso = new Date().toISOString();

  let created = null;
  for (let attempt = 0; attempt < CODE_RETRIES && !created; attempt += 1) {
    const code = generateGameCode();
    try {
      await db.batch([
        db
          .prepare(
            `INSERT INTO games (code, status, host_id, current_turn, turn_no, winner_id, finish_reason, created_at, updated_at)
             VALUES (?, 'waiting', ?, NULL, 0, NULL, NULL, ?, ?)`,
          )
          .bind(code, me, nowIso, nowIso),
        db
          .prepare(
            `INSERT INTO game_players (game_id, user_id, slot, ready, fleet_hash, joined_at, ready_at)
             SELECT id, ?, 0, 0, NULL, ?, NULL FROM games WHERE code = ?`,
          )
          .bind(me, nowIso, code),
      ]);

      const row = await db
        .prepare("SELECT id, code, status, created_at FROM games WHERE code = ?")
        .bind(code)
        .first();

      if (row) {
        created = {
          id: Number(row.id),
          code: String(row.code),
          status: String(row.status),
          youSlot: 0,
          createdAt: String(row.created_at),
        };
      }
    } catch (err) {
      const message = String(err && err.message ? err.message : "");
      if (!/UNIQUE constraint failed/i.test(message)) throw err;
      // colisão de código: tenta outro
    }
  }

  if (!created) {
    throw new HttpError("CODE_COLLISION", 503, "Não foi possível gerar um código de partida. Tente novamente.");
  }

  return json({ ok: true, game: created }, 201);
});
