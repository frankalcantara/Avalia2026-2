export const BADGES = ['Bug resolvido', 'Ótima explicação', 'Ajuda no projeto', 'Trabalho em equipe'];
export const SESSION_COOKIE = 'kudos_session';
export const STATE_COOKIE = 'kudos_oauth_state';

export function json(data, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });
}

export function cookieValue(request, name) {
  const item = (request.headers.get('Cookie') || '').split(';').map(x => x.trim()).find(x => x.startsWith(`${name}=`));
  return item ? item.slice(name.length + 1) : '';
}

export function cookie(name, value, maxAge, request) {
  const secure = new URL(request.url).protocol === 'https:' ? '; Secure' : '';
  return `${name}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`;
}

export function randomToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return Array.from(bytes, n => n.toString(16).padStart(2, '0')).join('');
}

export async function hashToken(token) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
  return Array.from(new Uint8Array(hash), n => n.toString(16).padStart(2, '0')).join('');
}

async function hmacKey(secret) {
  if (typeof secret !== 'string' || secret.length < 32) throw new Error('SESSION_SECRET deve ter pelo menos 32 caracteres.');
  return crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}

export async function signSession(token, secret) {
  const signature = await crypto.subtle.sign('HMAC', await hmacKey(secret), new TextEncoder().encode(token));
  const hex = Array.from(new Uint8Array(signature), n => n.toString(16).padStart(2, '0')).join('');
  return `${token}.${hex}`;
}

export async function sessionToken(request, secret) {
  const value = cookieValue(request, SESSION_COOKIE);
  if (!/^[a-f0-9]{64}\.[a-f0-9]{64}$/.test(value)) return '';
  const [token, signature] = value.split('.');
  const bytes = new Uint8Array(signature.match(/../g).map(x => parseInt(x, 16)));
  const valid = await crypto.subtle.verify('HMAC', await hmacKey(secret), bytes, new TextEncoder().encode(token));
  return valid ? token : '';
}

export async function currentUser(request, env) {
  const token = await sessionToken(request, env.SESSION_SECRET);
  if (!token) return null;
  return await env.DB.prepare('SELECT u.id, u.username, u.avatar FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ?')
    .bind(await hashToken(token), Math.floor(Date.now() / 1000)).first();
}

export function sameOrigin(request) {
  const origin = request.headers.get('Origin');
  return !origin || origin === new URL(request.url).origin;
}

export function redirect(location, cookies = []) {
  const headers = new Headers({ Location: location, 'Cache-Control': 'no-store' });
  for (const c of cookies) headers.append('Set-Cookie', c);
  return new Response(null, { status: 302, headers });
}
