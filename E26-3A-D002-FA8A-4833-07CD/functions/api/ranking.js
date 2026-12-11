import { ensureGameSchema } from "../lib/ttt.js";

export async function onRequestGet(context) {
  const { env } = context;
  const db = env.db_e26_3a_d002_fa8a_4833_07cd;

  if (!db) {
    return Response.json({ ok: false, error: "Binding db_e26_3a_d002_fa8a_4833_07cd ausente." }, { status: 500 });
  }

  await ensureGameSchema(db);
  const res = await db.prepare(
    `SELECT user_id, username, avatar, points, wins, losses, draws, updated_at
     FROM ttt_rankings
     ORDER BY points DESC, wins DESC, username ASC
     LIMIT 20`
  ).all();

  return Response.json({
    ok: true,
    ranking: res.results || [],
  });
}
