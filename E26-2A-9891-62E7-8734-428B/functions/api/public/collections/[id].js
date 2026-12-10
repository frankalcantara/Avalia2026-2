import { avatarUrl } from '../../../_lib/auth.js';
import { json, notFound } from '../../../_lib/http.js';
import { parseId } from '../../../_lib/validate.js';

export async function onRequestGet({ env, params }) {
  const id = parseId(params.id);
  if (!id) {
    return notFound('Trilha não encontrada.');
  }
  const collection = await env.DB.prepare(
    'SELECT c.id, c.name, u.username AS owner_name, u.id AS owner_id, u.avatar AS owner_avatar FROM collections c JOIN users u ON u.id = c.user_id WHERE c.id = ? AND c.is_public = 1'
  )
    .bind(id)
    .first();
  if (!collection) {
    return notFound('Trilha não encontrada ou não é pública.');
  }
  const { results } = await env.DB.prepare(
    'SELECT id, url, title, summary FROM links WHERE collection_id = ? ORDER BY created_at ASC, id ASC'
  )
    .bind(id)
    .all();
  return json({
    collection: {
      id: collection.id,
      name: collection.name,
      owner_name: collection.owner_name,
      owner_avatar_url: avatarUrl(collection.owner_id, collection.owner_avatar),
    },
    links: results,
  });
}
