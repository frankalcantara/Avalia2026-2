import { guard } from '../../_lib/auth.js';
import { badRequest, json, notFound, readJson } from '../../_lib/http.js';
import { LINK_COLUMNS } from '../../_lib/queries.js';
import { parseId, validateLinkInput } from '../../_lib/validate.js';

export async function onRequestPatch({ request, env, params }) {
  const { user, response } = await guard(request, env);
  if (response) {
    return response;
  }
  const id = parseId(params.id);
  if (!id) {
    return notFound('Link não encontrado.');
  }
  const body = await readJson(request);
  if (!body) {
    return badRequest('Envie os dados em JSON.');
  }
  const { values, error } = validateLinkInput(body, { partial: true });
  if (error) {
    return badRequest(error);
  }
  if (values.collection_id !== undefined) {
    const owned = await env.DB.prepare('SELECT id FROM collections WHERE id = ? AND user_id = ?')
      .bind(values.collection_id, user.id)
      .first();
    if (!owned) {
      return notFound('Coleção não encontrada.');
    }
  }
  const fields = Object.keys(values);
  const assignments = fields.map((field) => `${field} = ?`).join(', ');
  const result = await env.DB.prepare(`UPDATE links SET ${assignments}, updated_at = ? WHERE id = ? AND user_id = ?`)
    .bind(...fields.map((field) => values[field]), Date.now(), id, user.id)
    .run();
  if (result.meta.changes === 0) {
    return notFound('Link não encontrado.');
  }
  const link = await env.DB.prepare(`SELECT ${LINK_COLUMNS} FROM links WHERE id = ?`).bind(id).first();
  return json({ link });
}

export async function onRequestDelete({ request, env, params }) {
  const { user, response } = await guard(request, env);
  if (response) {
    return response;
  }
  const id = parseId(params.id);
  if (!id) {
    return notFound('Link não encontrado.');
  }
  const result = await env.DB.prepare('DELETE FROM links WHERE id = ? AND user_id = ?').bind(id, user.id).run();
  if (result.meta.changes === 0) {
    return notFound('Link não encontrado.');
  }
  return json({ ok: true });
}
