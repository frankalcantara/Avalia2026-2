/**
 * Cloudflare Pages Function — GET /api/scoreboard
 *
 * Placar DERIVADO de partidas `finished` (sem tabela de contadores, portanto
 * sem risco de dessincronização). `?limit=10` (1..50).
 *
 * Expõe `user_id`, `username`, `avatar` e contagens agregadas.
 *  - `user_id` e `username`/`avatar` são o **snowflake e o perfil público do
 *    Discord**, já visíveis em qualquer partida e previstos no contrato
 *    (`docs/api-contract.md`), que fixa `user_id` como identificador na API.
 *  - Nada sensível (e-mail, token, sessão, IP) é lido nem devolvido.
 *  - O endpoint é público por decisão de contrato; por isso não há PII extra.
 */

import { handle, json, requireDb } from "../../lib/http.js";

const DEFAULT_LIMIT = 10;
const MAX_LIMIT = 50;

export const onRequestGet = handle(async ({ request, env }) => {
  const db = requireDb(env);

  const url = new URL(request.url);
  const rawLimit = url.searchParams.get("limit");
  let limit = DEFAULT_LIMIT;
  if (rawLimit !== null) {
    const parsed = Number(rawLimit);
    if (!Number.isInteger(parsed) || parsed < 1 || parsed > MAX_LIMIT) {
      limit = DEFAULT_LIMIT;
    } else {
      limit = parsed;
    }
  }

  const rows = await db
    .prepare(
      `SELECT agg.user_id      AS user_id,
              u.username       AS username,
              u.avatar         AS avatar,
              agg.wins         AS wins,
              agg.losses       AS losses,
              agg.games        AS games
         FROM (
           SELECT user_id, SUM(wins) AS wins, SUM(losses) AS losses, COUNT(*) AS games
             FROM (
               SELECT g.winner_id AS user_id, 1 AS wins, 0 AS losses
                 FROM games g
                WHERE g.status = 'finished' AND g.winner_id IS NOT NULL
               UNION ALL
               SELECT gp.user_id AS user_id, 0 AS wins, 1 AS losses
                 FROM games g
                 JOIN game_players gp ON gp.game_id = g.id
                WHERE g.status = 'finished'
                  AND g.winner_id IS NOT NULL
                  AND g.winner_id <> gp.user_id
             )
            GROUP BY user_id
         ) agg
         LEFT JOIN discord_users u ON u.user_id = agg.user_id
        ORDER BY agg.wins DESC, agg.losses ASC, agg.games DESC, agg.user_id ASC
        LIMIT ?`,
    )
    .bind(limit)
    .all();

  const players = (rows?.results || []).map((row, index) => ({
    position: index + 1,
    user_id: String(row.user_id),
    username: row.username == null ? "Jogador" : String(row.username),
    avatar: row.avatar == null ? null : String(row.avatar),
    wins: Number(row.wins ?? 0),
    losses: Number(row.losses ?? 0),
    games: Number(row.games ?? 0),
  }));

  return json({ ok: true, limit, players });
});
