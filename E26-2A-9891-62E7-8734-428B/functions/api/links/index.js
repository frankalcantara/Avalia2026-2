import { guard } from '../../_lib/auth.js';
import { badRequest, json, notFound, readJson } from '../../_lib/http.js';
import { LINK_COLUMNS, MAX_LINKS_PER_USER } from '../../_lib/queries.js';
import { parseId, STATUSES, validateLinkInput } from '../../_lib/validate.js';

export async function onRequestGet({ request, env }) {
  const { user, response } = await guard(request, env);
  if (response) {
    return response;
  }
  const url = new URL(request.url);
  const conditions = ['user_id = ?'];
  const bindings = [user.id];

  const collectionParam = url.searchParams.get('collection_id');
  if (collectionParam) {
    const collectionId = parseId(collectionParam);
    if (!collectionId) {
      return badRequest('Filtro de coleção inválido.');
    }
    conditions.push('collection_id = ?');
    bindings.push(collectionId);
  }

  const statusParam = url.searchParams.get('status');
  if (statusParam) {
    if (!STATUSES.includes(statusParam)) {
      return badRequest('Filtro de status inválido.');
    }
    conditions.push('status = ?');
    bindings.push(statusParam);
  }

  const { results } = await env.DB.prepare(
    `SELECT ${LINK_COLUMNS} FROM links WHERE ${conditions.join(' AND ')} ORDER BY updated_at DESC, id DESC LIMIT ${MAX_LINKS_PER_USER}`
  )
    .bind(...bindings)
    .all();
  return json({ links: results });
}

export async function onRequestPost({ request, env }) {
  const { user, response } = await guard(request, env);
  if (response) {
    return response;
  }
  const body = await readJson(request);
  if (!body) {
    return badRequest('Envie os dados em JSON.');
  }
  const { values, error } = validateLinkInput(body);
  if (error) {
    return badRequest(error);
  }
  const owned = await env.DB.prepare('SELECT id FROM collections WHERE id = ? AND user_id = ?')
    .bind(values.collection_id, user.id)
    .first();
  if (!owned) {
    return notFound('Coleção não encontrada.');
  }
  const count = await env.DB.prepare('SELECT COUNT(*) AS total FROM links WHERE user_id = ?')
    .bind(user.id)
    .first();
  if (count.total >= MAX_LINKS_PER_USER) {
    return json({ error: `Você atingiu o limite de ${MAX_LINKS_PER_USER} links.` }, 409);
  }
  const now = Date.now();
  const result = await env.DB.prepare(
    'INSERT INTO links (user_id, collection_id, url, title, summary, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
  )
    .bind(user.id, values.collection_id, values.url, values.title, values.summary, values.status, now, now)
    .run();
  const link = await env.DB.prepare(`SELECT ${LINK_COLUMNS} FROM links WHERE id = ?`)
    .bind(result.meta.last_row_id)
    .first();
  return json({ link }, 201);
}
