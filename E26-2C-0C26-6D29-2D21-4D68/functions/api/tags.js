import { auth, json } from '../_lib/util.js';
export async function onRequestGet(ctx) {
  const { user, err } = await auth(ctx); if (err) return err;
  const { results } = await ctx.env.DB.prepare(
    'SELECT tag, COUNT(*) AS c FROM cad_note_tags WHERE note_id IN (SELECT id FROM cad_notes WHERE user_id = ?) GROUP BY tag ORDER BY tag'
  ).bind(user.uid).all();
  return json(results);
}
