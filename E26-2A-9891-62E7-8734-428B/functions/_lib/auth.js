import { sha256Hex } from './crypto.js';
import { forbidden, readCookie, sameOrigin, unauthorized } from './http.js';

export function avatarUrl(id, avatar) {
  if (avatar) {
    return `https://cdn.discordapp.com/avatars/${id}/${avatar}.png?size=64`;
  }
  const index = Number((BigInt(id) >> 22n) % 6n);
  return `https://cdn.discordapp.com/embed/avatars/${index}.png`;
}

export async function getSessionUser(request, env) {
  const token = readCookie(request, 'session');
  if (!token) {
    return null;
  }
  const hash = await sha256Hex(token);
  const row = await env.DB.prepare(
    'SELECT u.id, u.username, u.avatar FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.id = ? AND s.expires_at > ?'
  )
    .bind(hash, Date.now())
    .first();
  if (!row) {
    return null;
  }
  return { id: row.id, username: row.username, avatar_url: avatarUrl(row.id, row.avatar) };
}

export async function guard(request, env) {
  if (request.method !== 'GET' && !sameOrigin(request)) {
    return { response: forbidden() };
  }
  const user = await getSessionUser(request, env);
  if (!user) {
    return { response: unauthorized() };
  }
  return { user };
}
