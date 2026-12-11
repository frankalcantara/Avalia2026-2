const enc = new TextEncoder(), dec = new TextDecoder();
const b64u = (b) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
async function hmac(secret, data) {
  const k = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return b64u(await crypto.subtle.sign('HMAC', k, enc.encode(data)));
}
const safeEq = (a, b) => a.length === b.length && [...a].reduce((d, c, i) => d | (c.charCodeAt(0) ^ b.charCodeAt(i)), 0) === 0;

export const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
});
export const cookie = (n, v, maxAge) => `${n}=${v}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;
export const getCookie = (req, n) => {
  for (const c of (req.headers.get('Cookie') || '').split(/;\s*/)) {
    const i = c.indexOf('=');
    if (i > 0 && c.slice(0, i) === n) return c.slice(i + 1);
  }
};

export async function signSession(payload, secret) {
  const body = b64u(enc.encode(JSON.stringify(payload)));
  return body + '.' + (await hmac(secret, body));
}
export async function readSession(request, secret) {
  try {
    const [body, sig] = (getCookie(request, 'session') || '').split('.');
    if (!body || !sig || !secret || !safeEq(await hmac(secret, body), sig)) return null;
    const p = JSON.parse(dec.decode(Uint8Array.from(atob(body.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))));
    return p.exp > Date.now() ? p : null;
  } catch { return null; }
}

// Exige sessão válida e, em métodos que alteram dados, Origin igual ao do site (anti-CSRF).
export async function auth({ request, env }) {
  if (!['GET', 'HEAD'].includes(request.method) && request.headers.get('Origin') !== new URL(request.url).origin)
    return { err: json({ error: 'Origem não permitida.' }, 403) };
  const user = await readSession(request, env.SESSION_SECRET);
  return user ? { user } : { err: json({ error: 'Faça login com o Discord.' }, 401) };
}

// Regras de negócio de uma nota: título 1-120, conteúdo até 50 mil, até 8 tags [letras, números, - _].
export function validate(b) {
  const title = String(b?.title ?? '').trim(), content = String(b?.content ?? '');
  if (!title || title.length > 120) return { error: 'O título é obrigatório e tem até 120 caracteres.' };
  if (content.length > 50000) return { error: 'O conteúdo passa de 50.000 caracteres.' };
  const raw = Array.isArray(b?.tags) ? b.tags : [];
  const tags = [...new Set(raw.map((t) => String(t).trim().toLowerCase().replace(/^#/, '')).filter(Boolean))];
  if (tags.length > 8 || tags.some((t) => !/^[\p{L}\p{N}_-]{1,24}$/u.test(t)))
    return { error: 'Use até 8 tags de 1 a 24 caracteres (letras, números, - e _).' };
  return { title, content, tags };
}
