import { json, getUser } from '../../lib/util.js';

export async function onRequestGet({ request, env }) {
  const user = await getUser(request, env);
  if (!user) return json({ error: 'Faça login com o Discord.' }, 401);

  const orders = (await env.DB.prepare(
    'SELECT id, total, created_at FROM orders WHERE user_id = ? ORDER BY created_at DESC LIMIT 50'
  ).bind(user.id).all()).results;
  if (!orders.length) return json({ orders: [] });

  const ids = orders.map((o) => o.id);
  const items = (await env.DB.prepare(
    `SELECT order_id, product_id, name, price, qty FROM order_items WHERE order_id IN (${ids.map(() => '?').join()})`
  ).bind(...ids).all()).results;

  const byOrder = {};
  for (const it of items) (byOrder[it.order_id] ||= []).push(it);
  return json({ orders: orders.map((o) => ({ ...o, items: byOrder[o.id] || [] })) });
}
