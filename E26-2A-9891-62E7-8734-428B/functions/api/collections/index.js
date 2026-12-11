import { guard } from '../../_lib/auth.js';
import { badRequest, json, readJson } from '../../_lib/http.js';
import { MAX_COLLECTIONS_PER_USER } from '../../_lib/queries.js';
import { validateCollectionInput } from '../../_lib/validate.js';

const LIST_SQL = `
  SELECT c.id, c.name, c.is_public, COUNT(l.id) AS total,
         COALESCE(SUM(CASE WHEN l.status = 'Concluído' THEN 1 ELSE 0 END), 0) AS done
  FROM collections c
  LEFT JOIN links l ON l.collection_id = c.id
  WHERE c.user_id = ?
  GROUP BY c.id
  ORDER BY c.name`;

export async function onRequestGet({ request, env }) {
  const { user, response } = await guard(request, env);
  if (response) {
    return response;
  }
  const { results } = await env.DB.prepare(LIST_SQL).bind(user.id).all();
  return json({ collections: results });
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
  const { values, error } = validateCollectionInput(body);
  if (error) {
    return badRequest(error);
  }
  const count = await env.DB.prepare('SELECT COUNT(*) AS total FROM collections WHERE user_id = ?')
    .bind(user.id)
    .first();
  if (count.total >= MAX_COLLECTIONS_PER_USER) {
    return json({ error: `Você atingiu o limite de ${MAX_COLLECTIONS_PER_USER} coleções.` }, 409);
  }
  try {
    const result = await env.DB.prepare(
      'INSERT INTO collections (user_id, name, is_public, created_at) VALUES (?, ?, ?, ?)'
    )
      .bind(user.id, values.name, values.is_public, Date.now())
      .run();
    return json(
      {
        collection: {
          id: result.meta.last_row_id,
          name: values.name,
          is_public: values.is_public,
          total: 0,
          done: 0,
        },
      },
      201
    );
  } catch (err) {
    if (String(err.message).includes('UNIQUE')) {
      return json({ error: 'Você já tem uma coleção com esse nome.' }, 409);
    }
    throw err;
  }
}
