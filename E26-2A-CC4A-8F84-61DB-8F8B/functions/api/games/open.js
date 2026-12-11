/**
 * Cloudflare Pages Function — GET /api/games/open
 *
 * Lobby: lista partidas `waiting` que ainda têm vaga e que EU não hospedo.
 *
 * Regras:
 *  - Somente GET; qualquer outro método -> 405 METHOD_NOT_ALLOWED (Allow: GET).
 *  - Autenticado (requireSession) e com D1 (requireDb).
 *  - Nunca expõe `host_id`, `user_id`, avatar, e-mail ou qualquer PII:
 *    apenas `id`, `code`, `hostUsername`, `createdAt`.
 *  - Sem rate limit (GET, resultado pequeno) e sem assertSameOrigin (não mutante).
 *
 * O `join` continua sendo a única porta de entrada e já é atômico; esta rota é
 * só leitura para o jogador enxergar o que existe antes de entrar por código.
 */

import { handle, json, methodNotAllowed, requireDb } from "../../../lib/http.js";
import { requireSession } from "../../../lib/session.js";

const OPEN_LIMIT = 20;

async function openGet({ request, env }) {
  const db = requireDb(env);
  const { user } = await requireSession(request, env);
  const me = user.user_id;

  const rows = await db
    .prepare(
      `SELECT g.id           AS id,
              g.code         AS code,
              g.created_at   AS created_at,
              u.username     AS host_username
         FROM games g
         JOIN game_players gp ON gp.game_id = g.id AND gp.user_id = g.host_id
         JOIN discord_users u ON u.user_id = g.host_id
        WHERE g.status = 'waiting'
          AND g.host_id <> ?
          AND (SELECT COUNT(*) FROM game_players WHERE game_id = g.id) < 2
        ORDER BY g.created_at DESC
        LIMIT ?`,
    )
    .bind(me, OPEN_LIMIT)
    .all();

  const games = (rows?.results || []).map((row) => ({
    id: Number(row.id),
    code: String(row.code),
    hostUsername: row.host_username == null ? "Jogador" : String(row.host_username),
    createdAt: String(row.created_at),
  }));

  return json({ ok: true, games });
}

export const onRequestGet = handle(openGet);

// Fallback para métodos não-GET (e para roteadores que só chamam onRequest).
export const onRequest = handle(async (context) => {
  if (context.request.method.toUpperCase() === "GET") return openGet(context);
  return methodNotAllowed("GET");
});
