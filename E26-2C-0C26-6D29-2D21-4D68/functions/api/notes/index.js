import { auth, json, validate } from '../../_lib/util.js';

export async function onRequestGet(ctx) {
  const { user, err } = await auth(ctx); if (err) return err;
  const sp = new URL(ctx.request.url).searchParams;
  const q = (sp.get('q') || '').trim().slice(0, 100), tag = (sp.get('tag') || '').trim().toLowerCase();
  let sql = `SELECT n.id, n.title, n.updated_at, (SELECT group_concat(tag, ',') FROM cad_note_tags WHERE note_id = n.id) AS tags FROM cad_notes n WHERE n.user_id = ?`;
  const args = [user.uid];
  if (q) {
    const like = '%' + q.replace(/[\\%_]/g, '\\$&') + '%';
    sql += ` AND (n.title LIKE ? ESCAPE '\\' OR n.content LIKE ? ESCAPE '\\')`;
    args.push(like, like);
  }
  if (tag) { sql += ' AND EXISTS (SELECT 1 FROM cad_note_tags t WHERE t.note_id = n.id AND t.tag = ?)'; args.push(tag); }
  const { results } = await ctx.env.DB.prepare(sql + ' ORDER BY n.updated_at DESC LIMIT 200').bind(...args).all();
  return json(results);
}

export async function onRequestPost(ctx) {
  const { user, err } = await auth(ctx); if (err) return err;
  const v = validate(await ctx.request.json().catch(() => null)); if (v.error) return json(v, 400);
  const db = ctx.env.DB;
  const { count } = await db.prepare('SELECT COUNT(*) AS count FROM cad_notes WHERE user_id = ?').bind(user.uid).first();
  if (count >= 500) return json({ error: 'Limite de 500 notas atingido.' }, 409);
  const r = await db.prepare('INSERT INTO cad_notes (user_id, title, content) VALUES (?, ?, ?)').bind(user.uid, v.title, v.content).run();
  const id = r.meta.last_row_id;
  if (v.tags.length) await db.batch(v.tags.map((t) => db.prepare('INSERT INTO cad_note_tags (note_id, tag) VALUES (?, ?)').bind(id, t)));
  return json({ id }, 201);
}
