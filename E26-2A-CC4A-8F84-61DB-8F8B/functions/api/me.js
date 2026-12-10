/**
 * Cloudflare Pages Function — GET /api/me
 *
 * Perfil do usuário autenticado + estatísticas derivadas de partidas
 * finalizadas. Nenhuma identidade vem do cliente: só do cookie de sessão.
 */

import { handle, json, requireDb } from "../../lib/http.js";
import { requireSession } from "../../lib/session.js";

export const onRequestGet = handle(async ({ request, env }) => {
  const db = requireDb(env);
  const { user } = await requireSession(request, env);
  const me = user.user_id;

  const stats = await db
    .prepare(
      `SELECT
         (SELECT COUNT(*) FROM games
            WHERE status = 'finished' AND winner_id = ?) AS wins,
         (SELECT COUNT(*) FROM game_players gp
            JOIN games g ON g.id = gp.game_id
           WHERE gp.user_id = ?
             AND g.status = 'finished'
             AND g.winner_id IS NOT NULL
             AND g.winner_id <> ?) AS losses,
         (SELECT COUNT(*) FROM game_players WHERE user_id = ?) AS games`,
    )
    .bind(me, me, me, me)
    .first();

  return json({
    ok: true,
    user: {
      user_id: user.user_id,
      username: user.username,
      avatar: user.avatar,
    },
    stats: {
      wins: Number(stats?.wins ?? 0),
      losses: Number(stats?.losses ?? 0),
      games: Number(stats?.games ?? 0),
    },
  });
});
