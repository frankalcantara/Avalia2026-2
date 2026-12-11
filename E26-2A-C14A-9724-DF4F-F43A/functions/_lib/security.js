const encoder = new TextEncoder();
export function oauthConfigured(env) {
  return typeof env.DISCORD_CLIENT_ID === 'string' && Boolean(env.DISCORD_CLIENT_ID.trim()) &&
    typeof env.DISCORD_CLIENT_SECRET === 'string' && Boolean(env.DISCORD_CLIENT_SECRET.trim()) &&
    typeof env.SESSION_SECRET === 'string' && env.SESSION_SECRET.length >= 32;
}
export function fail(status, error, message) { return Response.json({error, message}, {status}); }
export function randomToken() { return Array.from(crypto.getRandomValues(new Uint8Array(32)), n => n.toString(16).padStart(2, '0')).join(''); }
export async function hash(value) { return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(value))), n => n.toString(16).padStart(2, '0')).join(''); }
async function key(env) {
  if (typeof env.SESSION_SECRET !== 'string' || env.SESSION_SECRET.length < 32) throw new Error('SESSION_SECRET não configurado');
  return crypto.subtle.importKey('raw', encoder.encode(env.SESSION_SECRET), {name:'HMAC', hash:'SHA-256'}, false, ['sign','verify']);
}
export async function sign(token, env) {
  const signature = await crypto.subtle.sign('HMAC', await key(env), encoder.encode(token));
  return token + '.' + Array.from(new Uint8Array(signature), n => n.toString(16).padStart(2,'0')).join('');
}
export async function verify(signed, env) {
  const match = /^([a-f0-9]{64})\.([a-f0-9]{64})$/.exec(signed || '');
  if (!match) return null;
  const bytes = Uint8Array.from(match[2].match(/../g), pair => parseInt(pair,16));
  return await crypto.subtle.verify('HMAC', await key(env), bytes, encoder.encode(match[1])) ? match[1] : null;
}
export function cookieValue(request, name) {
  const entry = (request.headers.get('Cookie') || '').split(';').map(s => s.trim()).find(s => s.startsWith(name+'='));
  return entry ? entry.slice(name.length+1) : null;
}
export function cookie(request, name, value, age) {
  const secure = new URL(request.url).protocol === 'https:' ? '; Secure' : '';
  return `${name}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}${secure}`;
}
export async function session(request, env) {
  const token = await verify(cookieValue(request,'portfolio_session'), env);
  if (!token) return null;
  return env.DB.prepare(`SELECT s.token_hash, s.csrf_token, u.user_id, u.username, u.avatar FROM sessions s JOIN discord_users u ON u.user_id=s.user_id WHERE s.token_hash=? AND s.expires_at>?`).bind(await hash(token), Date.now()).first();
}
export function csrf(request, authenticated) { return request.headers.get('Origin') === new URL(request.url).origin && request.headers.get('X-CSRF-Token') === authenticated.csrf_token; }
export function user(row) { return {user_id:row.user_id, username:row.username, avatar:row.avatar}; }
