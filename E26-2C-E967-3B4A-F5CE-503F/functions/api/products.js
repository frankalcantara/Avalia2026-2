import { json } from '../../lib/util.js';

export async function onRequestGet({ env }) {
  const { results } = await env.DB.prepare(
    'SELECT id, name, description, category, price, stock, icon FROM products ORDER BY id'
  ).all();
  return json({ products: results });
}
