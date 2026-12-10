import { avatarUrl } from '../../../_lib/auth.js';
import { json } from '../../../_lib/http.js';

const LIST_SQL = `
  SELECT c.id, c.name, u.username AS owner_name, u.id AS owner_id, u.avatar AS owner_avatar,
         COUNT(l.id) AS total
  FROM collections c
  JOIN users u ON u.id = c.user_id
  LEFT JOIN links l ON l.collection_id = c.id
  WHERE c.is_public = 1
  GROUP BY c.id
  ORDER BY c.created_at DESC
  LIMIT 100`;

export async function onRequestGet({ env }) {
  const { results } = await env.DB.prepare(LIST_SQL).all();
  const collections = results.map((row) => ({
    id: row.id,
    name: row.name,
    total: row.total,
    owner_name: row.owner_name,
    owner_avatar_url: avatarUrl(row.owner_id, row.owner_avatar),
  }));
  return json({ collections });
}
