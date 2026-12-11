import { BADGES, currentUser, json, sameOrigin } from '../_lib/shared.js';

const SELECT = `SELECT k.id, k.badge, k.message, k.created_at,
  s.id AS sender_id, s.username AS sender_username, s.avatar AS sender_avatar,
  r.id AS recipient_id, r.username AS recipient_username, r.avatar AS recipient_avatar
  FROM kudos k JOIN users s ON s.id = k.sender_id JOIN users r ON r.id = k.recipient_id`;
function format(row) {
  return { id: row.id, badge: row.badge, message: row.message, created_at: row.created_at,
    sender: { id: row.sender_id, username: row.sender_username, avatar: row.sender_avatar },
    recipient: { id: row.recipient_id, username: row.recipient_username, avatar: row.recipient_avatar } };
}

export async function onRequestGet({ request, env }) {
  const params = new URL(request.url).searchParams;
  const direction = params.get('direction');
  const userId = params.get('user_id');
  if ((direction || userId) && (!['received', 'sent'].includes(direction) || !/^\d{1,22}$/.test(userId || ''))) {
    return json({ error: 'Informe um perfil e o filtro recebido ou enviado.' }, 400);
  }
  let statement = env.DB.prepare(`${SELECT}${userId ? ` WHERE k.${direction === 'sent' ? 'sender_id' : 'recipient_id'} = ?` : ''} ORDER BY k.created_at DESC, k.id DESC LIMIT 100`);
  if (userId) statement = statement.bind(userId);
  const { results } = await statement.all();
  return json({ kudos: results.map(format) });
}

export async function onRequestPost({ request, env }) {
  if (!sameOrigin(request)) return json({ error: 'Origem não permitida.' }, 403);
  const user = await currentUser(request, env);
  if (!user) return json({ error: 'Faça login para enviar um reconhecimento.' }, 401);
  if (!(request.headers.get('Content-Type') || '').toLowerCase().startsWith('application/json')) return json({ error: 'Envie dados em JSON.' }, 415);
  let body;
  try { body = await request.json(); } catch { return json({ error: 'JSON inválido.' }, 400); }
  const { recipient_id: recipientId, badge, message } = body || {};
  if (typeof recipientId !== 'string' || !/^\d{1,22}$/.test(recipientId)) return json({ error: 'Destinatário inválido.' }, 400);
  if (recipientId === user.id) return json({ error: 'Você não pode enviar um reconhecimento para si mesmo.' }, 400);
  if (!BADGES.includes(badge)) return json({ error: 'Selecione um selo válido.' }, 400);
  if (typeof message !== 'string' || !message.trim() || [...message.trim()].length > 280) return json({ error: 'A mensagem deve conter entre 1 e 280 caracteres.' }, 400);
  const recipient = await env.DB.prepare('SELECT id FROM users WHERE id = ?').bind(recipientId).first();
  if (!recipient) return json({ error: 'Destinatário não encontrado. Ele precisa entrar no mural primeiro.' }, 404);
  const result = await env.DB.prepare('INSERT INTO kudos (sender_id, recipient_id, badge, message) VALUES (?, ?, ?, ?)').bind(user.id, recipientId, badge, message.trim()).run();
  const row = await env.DB.prepare(`${SELECT} WHERE k.id = ?`).bind(result.meta.last_row_id).first();
  return json({ kudos: format(row) }, 201);
}
