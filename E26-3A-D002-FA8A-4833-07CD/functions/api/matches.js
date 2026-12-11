import { ensureGameSchema, getSessionUser, upsertRankingUser } from "../lib/ttt.js";

export async function onRequest(context) {
  const { request, env } = context;
  const db = env.db_e26_3a_d002_fa8a_4833_07cd;

  if (!db) {
    return Response.json({ ok: false, error: "Binding db_e26_3a_d002_fa8a_4833_07cd ausente." }, { status: 500 });
  }

  await ensureGameSchema(db);
  const sessionUser = getSessionUser(request);

  if (request.method === "GET") {
    const url = new URL(request.url);
    const filterUserId = url.searchParams.get("userId") || sessionUser?.userId || "";

    const rows = filterUserId
      ? await db.prepare(
          `SELECT m.*,
                  COALESCE(ux.username, m.player_x_id) AS player_x_name,
                  COALESCE(uo.username, m.player_o_id) AS player_o_name
           FROM ttt_matches m
           LEFT JOIN discord_users ux ON ux.user_id = m.player_x_id
           LEFT JOIN discord_users uo ON uo.user_id = m.player_o_id
           WHERE m.player_x_id = ? OR m.player_o_id = ?
           ORDER BY m.updated_at DESC LIMIT 30`
        ).bind(filterUserId, filterUserId).all()
      : await db.prepare(
          `SELECT m.*,
                  COALESCE(ux.username, m.player_x_id) AS player_x_name,
                  COALESCE(uo.username, m.player_o_id) AS player_o_name
           FROM ttt_matches m
           LEFT JOIN discord_users ux ON ux.user_id = m.player_x_id
           LEFT JOIN discord_users uo ON uo.user_id = m.player_o_id
           ORDER BY m.updated_at DESC LIMIT 30`
        ).all();

    return Response.json({
      ok: true,
      matches: rows.results || [],
    });
  }

  if (request.method === "POST") {
    const body = await request.json().catch(() => ({}));
    const actorId = sessionUser?.userId || String(body.userId || "").trim().slice(0, 64);
    const actorName = sessionUser?.username || String(body.username || "").trim().slice(0, 80);
    const actorAvatar = sessionUser?.avatar || String(body.avatar || "https://cdn.discordapp.com/embed/avatars/0.png");

    if (!actorId || !actorName) {
      return Response.json({ ok: false, error: "Autenticação Discord obrigatória para criar partida." }, { status: 401 });
    }

    const mode = body.mode === "minimax" ? "minimax" : "async_pvp";
    const opponentId = mode === "minimax"
      ? "minimax_bot"
      : String(body.opponentId || "").trim().slice(0, 64);

    if (!opponentId) {
      return Response.json({ ok: false, error: "Informe o user_id do oponente para partida assíncrona." }, { status: 400 });
    }
    if (opponentId === actorId) {
      return Response.json({ ok: false, error: "Você não pode desafiar o próprio user_id." }, { status: 400 });
    }

    await upsertRankingUser(db, actorId, actorName, actorAvatar);
    if (mode === "async_pvp") {
      await db.prepare(
        "INSERT OR IGNORE INTO discord_users (user_id, username, avatar) VALUES (?, ?, 'https://cdn.discordapp.com/embed/avatars/0.png')"
      ).bind(opponentId, opponentId).run();
      await upsertRankingUser(db, opponentId, opponentId, "https://cdn.discordapp.com/embed/avatars/0.png");
    }

    const matchId = `m_${crypto.randomUUID().slice(0, 12)}`;
    await db.prepare(
      `INSERT INTO ttt_matches (id, mode, player_x_id, player_o_id, board, current_turn, status, winner_id)
       VALUES (?, ?, ?, ?, '---------', 'X', 'in_progress', NULL)`
    ).bind(matchId, mode, actorId, opponentId).run();

    const created = await db.prepare("SELECT * FROM ttt_matches WHERE id = ?").bind(matchId).first();
    return Response.json({ ok: true, match: created }, { status: 201 });
  }

  return Response.json({ ok: false, error: "Method not allowed" }, { status: 405 });
}
