export const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers },
  });

export function getCookie(request, name) {
  const raw = request.headers.get('cookie') || '';
  for (const part of raw.split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) return v.join('=');
  }
  return null;
}

export const avatarUrl = (id, hash) =>
  hash
    ? `https://cdn.discordapp.com/avatars/${id}/${hash}.png?size=128`
    : `https://cdn.discordapp.com/embed/avatars/${Number((BigInt(id) >> 22n) % 6n)}.png`;

// Retorna o usuário logado (ou null) a partir do cookie de sessão armazenado no D1.
export async function getUser(request, env) {
  const sid = getCookie(request, 'sid');
  if (!sid) return null;
  const u = await env.DB.prepare(
    'SELECT u.id, u.username, u.avatar, u.balance FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.id = ? AND s.expires_at > ?'
  ).bind(sid, Date.now()).first();
  return u ? { ...u, avatar_url: avatarUrl(u.id, u.avatar) } : null;
}

// Defesa extra contra CSRF: em POST, o Origin precisa ser o mesmo do site.
export function sameOrigin(request) {
  const origin = request.headers.get('origin');
  return !origin || origin === new URL(request.url).origin;
}

export const hex = (bytes) => [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
export const randomId = () => hex(crypto.getRandomValues(new Uint8Array(32)));
