import { guard } from '../../_lib/auth.js';
import { badRequest, json, notFound, readJson } from '../../_lib/http.js';
import { parseId, validateCollectionInput } from '../../_lib/validate.js';

export async function onRequestPatch({ request, env, params }) {
  const { user, response } = await guard(request, env);
  if (response) {
    return response;
  }
  const id = parseId(params.id);
  if (!id) {
    return notFound('Coleção não encontrada.');
  }
  const body = await readJson(request);
  if (!body) {
    return badRequest('Envie os dados em JSON.');
  }
  const { values, error } = validateCollectionInput(body, { partial: true });
  if (error) {
    return badRequest(error);
  }
  const fields = Object.keys(values);
  const assignments = fields.map((field) => `${field} = ?`).join(', ');
  try {
    const result = await env.DB.prepare(`UPDATE collections SET ${assignments} WHERE id = ? AND user_id = ?`)
      .bind(...fields.map((field) => values[field]), id, user.id)
      .run();
    if (result.meta.changes === 0) {
      return notFound('Coleção não encontrada.');
    }
  } catch (err) {
    if (String(err.message).includes('UNIQUE')) {
      return json({ error: 'Você já tem uma coleção com esse nome.' }, 409);
    }
    throw err;
  }
  const collection = await env.DB.prepare('SELECT id, name, is_public FROM collections WHERE id = ?')
    .bind(id)
    .first();
  return json({ collection });
}

export async function onRequestDelete({ request, env, params }) {
  const { user, response } = await guard(request, env);
  if (response) {
    return response;
  }
  const id = parseId(params.id);
  if (!id) {
    return notFound('Coleção não encontrada.');
  }
  const results = await env.DB.batch([
    env.DB.prepare('DELETE FROM links WHERE collection_id = ? AND user_id = ?').bind(id, user.id),
    env.DB.prepare('DELETE FROM collections WHERE id = ? AND user_id = ?').bind(id, user.id),
  ]);
  if (results[1].meta.changes === 0) {
    return notFound('Coleção não encontrada.');
  }
  return json({ ok: true });
}
