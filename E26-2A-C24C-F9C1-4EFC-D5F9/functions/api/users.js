import { json } from '../_lib/shared.js';
export async function onRequestGet({ env }) {
  const { results } = await env.DB.prepare('SELECT id, username, avatar FROM users ORDER BY username COLLATE NOCASE ASC LIMIT 500').all();
  return json({ users: results });
}
