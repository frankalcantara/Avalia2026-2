// Session identifiers are opaque random values; D1 stores only a SHA-256 digest.
export const SESSION_COOKIE = 'rpg_session';
export const STATE_COOKIE = 'rpg_oauth_state';
const encoder = new TextEncoder();
const toHex = buffer => [...new Uint8Array(buffer)].map(part => part.toString(16).padStart(2, '0')).join('');

export function json(value, status = 200) {
  return Response.json(value, { status, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });
}

export function cookieValue(request, name) {
  for (const entry of (request.headers.get('Cookie') ?? '').split(';')) {
    const separator = entry.indexOf('=');
    if (separator < 0) continue;
    if (entry.slice(0, separator).trim() === name) return entry.slice(separator + 1).trim();
  }
  return '';
}

export function cookie(name, value, maxAge, request) {
  const options = [`${name}=${value}`, 'Path=/', 'HttpOnly', 'SameSite=Lax', `Max-Age=${maxAge}`];
  if (new URL(request.url).protocol === 'https:') options.push('Secure');
  return options.join('; ');
}

export function randomToken() {
  return toHex(crypto.getRandomValues(new Uint8Array(32)));
}

export async function hashToken(value) {
  return toHex(await crypto.subtle.digest('SHA-256', encoder.encode(value)));
}

async function sessionKey(secret) {
  if (typeof secret !== 'string' || secret.length < 32) throw new Error('Configure SESSION_SECRET com no mínimo 32 caracteres.');
  return crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}

export async function signSession(token, secret) {
  const signature = await crypto.subtle.sign('HMAC', await sessionKey(secret), encoder.encode(token));
  return token + '.' + toHex(signature);
}

export async function sessionToken(request, secret) {
  const raw = cookieValue(request, SESSION_COOKIE);
  const parts = raw.split('.');
  if (parts.length !== 2 || !/^[a-f0-9]{64}$/.test(parts[0]) || !/^[a-f0-9]{64}$/.test(parts[1])) return '';
  const signature = Uint8Array.from(parts[1].match(/.{2}/g), byte => parseInt(byte, 16));
  if (!await crypto.subtle.verify('HMAC', await sessionKey(secret), signature, encoder.encode(parts[0]))) return '';
  return parts[0];
}

export async function currentUser(request, env) {
  const token = await sessionToken(request, env.SESSION_SECRET);
  if (!token) return null;
  const digest = await hashToken(token);
  return env.DB.prepare('SELECT u.id, u.username, u.avatar FROM users u INNER JOIN sessions s ON s.user_id = u.id WHERE s.token_hash = ? AND s.expires_at > ?')
    .bind(digest, Math.floor(Date.now() / 1000)).first();
}

export function sameOrigin(request) {
  const origin = request.headers.get('Origin');
  return origin === null || origin === new URL(request.url).origin;
}

export function redirect(location, cookies = []) {
  const headers = new Headers({ Location: location, 'Cache-Control': 'no-store' });
  cookies.forEach(value => headers.append('Set-Cookie', value));
  return new Response(null, { status: 302, headers });
}
