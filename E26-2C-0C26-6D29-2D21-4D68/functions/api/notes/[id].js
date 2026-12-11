import { auth, json, validate } from '../../_lib/util.js';
const noteId = (p) => { const n = Number(p.id); return Number.isSafeInteger(n) && n > 0 ? n : null; };
const nf = () => json({ error: 'Nota não encontrada.' }, 404);

export async function onRequestGet(ctx) {
  const { user, err } = await auth(ctx); if (err) return err;
  const id = noteId(ctx.params); if (!id) return nf();
  const n = await ctx.env.DB.prepare('SELECT id, title, content FROM cad_notes WHERE id = ? AND user_id = ?').bind(id, user.uid).first();
  if (!n) return nf();
  const { results } = await ctx.env.DB.prepare('SELECT tag FROM cad_note_tags WHERE note_id = ? ORDER BY tag').bind(id).all();
  return json({ ...n, tags: results.map((r) => r.tag) });
}

export async function onRequestPut(ctx) {
  const { user, err } = await auth(ctx); if (err) return err;
  const id = noteId(ctx.params); if (!id) return nf();
  const v = validate(await ctx.request.json().catch(() => null)); if (v.error) return json(v, 400);
  const db = ctx.env.DB;
  const r = await db.prepare('UPDATE cad_notes SET title = ?, content = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND user_id = ?').bind(v.title, v.content, id, user.uid).run();
  if (!r.meta.changes) return nf();
  await db.batch([db.prepare('DELETE FROM cad_note_tags WHERE note_id = ?').bind(id), ...v.tags.map((t) => db.prepare('INSERT INTO cad_note_tags (note_id, tag) VALUES (?, ?)').bind(id, t))]);
  return json({ ok: true });
}

export async function onRequestDelete(ctx) {
  const { user, err } = await auth(ctx); if (err) return err;
  const id = noteId(ctx.params); if (!id) return nf();
  const db = ctx.env.DB;
  const r = await db.prepare('DELETE FROM cad_notes WHERE id = ? AND user_id = ?').bind(id, user.uid).run();
  if (!r.meta.changes) return nf();
  await db.prepare('DELETE FROM cad_note_tags WHERE note_id = ?').bind(id).run();
  return json({ ok: true });
}
