import { json, getUser, sameOrigin } from '../../lib/util.js';

const MAX_LINES = 50;
const MAX_QTY = 99;

export async function onRequestPost({ request, env }) {
  if (!sameOrigin(request)) return json({ error: 'Origem inválida.' }, 403);
  const user = await getUser(request, env);
  if (!user) return json({ error: 'Faça login com o Discord.' }, 401);

  const body = await request.json().catch(() => null);
  if (!body || !Array.isArray(body.items) || !body.items.length || body.items.length > MAX_LINES) {
    return json({ error: 'Carrinho inválido.' }, 400);
  }

  // Normaliza: ids e quantidades inteiros e positivos; soma linhas duplicadas.
  const wanted = new Map();
  for (const it of body.items) {
    const id = Number(it?.id), qty = Number(it?.qty);
    if (!Number.isInteger(id) || !Number.isInteger(qty) || qty < 1 || qty > MAX_QTY) {
      return json({ error: 'Item ou quantidade inválidos.' }, 400);
    }
    wanted.set(id, (wanted.get(id) || 0) + qty);
  }

  // Preços e estoque vêm SEMPRE do banco, nunca do cliente.
  const ids = [...wanted.keys()];
  const rows = (await env.DB.prepare(
    `SELECT id, name, price, stock FROM products WHERE id IN (${ids.map(() => '?').join()})`
  ).bind(...ids).all()).results;
  if (rows.length !== ids.length) return json({ error: 'Produto inexistente no carrinho.' }, 400);

  let total = 0;
  for (const p of rows) {
    const qty = wanted.get(p.id);
    if (qty > p.stock) return json({ error: `Estoque insuficiente para "${p.name}" (restam ${p.stock}).` }, 409);
    total += p.price * qty;
  }
  if (total > user.balance) {
    return json({ error: `Saldo insuficiente: o total é ${total} e você tem ${user.balance} créditos.` }, 402);
  }

  const orderId = crypto.randomUUID();
  const now = Date.now();
  const stmts = [
    env.DB.prepare('UPDATE users SET balance = balance - ? WHERE id = ?').bind(total, user.id),
    ...rows.map((p) => env.DB.prepare('UPDATE products SET stock = stock - ? WHERE id = ?').bind(wanted.get(p.id), p.id)),
    env.DB.prepare('INSERT INTO orders (id, user_id, total, created_at) VALUES (?, ?, ?, ?)').bind(orderId, user.id, total, now),
    ...rows.map((p) =>
      env.DB.prepare('INSERT INTO order_items (order_id, product_id, name, price, qty) VALUES (?, ?, ?, ?, ?)')
        .bind(orderId, p.id, p.name, p.price, wanted.get(p.id))
    ),
  ];

  try {
    // batch() é transacional; os CHECK (balance >= 0, stock >= 0) do schema
    // desfazem tudo se outra compra simultânea consumir saldo/estoque antes.
    await env.DB.batch(stmts);
  } catch {
    return json({ error: 'Saldo ou estoque mudou durante a compra. Nada foi cobrado; tente de novo.' }, 409);
  }

  return json({
    receipt: {
      id: orderId,
      total,
      created_at: now,
      items: rows.map((p) => ({ product_id: p.id, name: p.name, price: p.price, qty: wanted.get(p.id) })),
    },
    balance: user.balance - total,
  });
}
