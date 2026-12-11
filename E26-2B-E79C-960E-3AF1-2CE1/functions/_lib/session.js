// Sessao assinada (HMAC-SHA256 com WebCrypto) e utilitarios de cookie e CSRF.
// O cookie guarda "dados.assinatura"; sem o SESSION_SECRET ninguem consegue forjar uma sessao.
export const SESSION_COOKIE = "session";
export const STATE_COOKIE = "oauth_state";
export const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7; // validade: 7 dias

const encoder = new TextEncoder();
const decoder = new TextDecoder();

// Hora atual em segundos (o "exp" da sessão usa segundos).
function agoraEmSegundos() {
  return Math.floor(Date.now() / 1000);
}

// Bytes -> texto seguro para cookie (base64 sem +, / e =).
function toBase64Url(bytes) {
  let binario = "";
  for (const b of bytes) binario += String.fromCharCode(b);
  return btoa(binario).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

// Faz o caminho inverso: texto base64url -> bytes.
function fromBase64Url(text) {
  const padded = text.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (text.length % 4)) % 4);
  const binario = atob(padded);
  const out = new Uint8Array(binario.length);
  for (let i = 0; i < binario.length; i++) out[i] = binario.charCodeAt(i);
  return out;
}

// O segredo precisa existir e ter pelo menos 16 caracteres.
export function secretIsConfigured(env) {
  return typeof env?.SESSION_SECRET === "string" && env.SESSION_SECRET.length >= 16;
}

// Transforma o segredo numa chave HMAC-SHA256 usavel pelo WebCrypto.
function importKey(secret) {
  return crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}

// Cria o cookie: junta os dados com a data de expiracao e assina tudo.
export async function signSession(payload, secret, ttlSeconds = SESSION_TTL_SECONDS) {
  const body = { ...payload, exp: agoraEmSegundos() + ttlSeconds };
  const data = toBase64Url(encoder.encode(JSON.stringify(body)));
  const key = await importKey(secret);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode(data)));
  return `${data}.${toBase64Url(sig)}`;
}

// Confere o cookie: a assinatura precisa bater e a sessao nao pode estar vencida.
export async function verifySession(token, secret) {
  if (typeof token !== "string" || !secret) return null;
  const parts = token.split(".");
  if (parts.length !== 2 || !parts[0] || !parts[1]) return null;
  try {
    const key = await importKey(secret);
    const ok = await crypto.subtle.verify("HMAC", key, fromBase64Url(parts[1]), encoder.encode(parts[0]));
    if (!ok) return null; // assinatura falsa ou adulterada
    const payload = JSON.parse(decoder.decode(fromBase64Url(parts[0])));
    if (!payload || typeof payload.uid !== "string" || typeof payload.exp !== "number") return null;
    if (payload.exp < agoraEmSegundos()) return null; // vencida
    return payload;
  } catch {
    return null;
  }
}

// Transforma o cabecalho "a=1; b=2" num objeto { a: "1", b: "2" }.
export function parseCookies(header) {
  const out = {};
  for (const part of String(header || "").split(";")) {
    const idx = part.indexOf("=");
    if (idx < 0) continue;
    out[part.slice(0, idx).trim()] = part.slice(idx + 1).trim();
  }
  return out;
}

// Monta o Set-Cookie: HttpOnly (JS nao le), Secure (so HTTPS), SameSite=Lax (ajuda contra CSRF).
export function buildCookie(name, value, { maxAge, path = "/" } = {}) {
  return `${name}=${value}; Path=${path}; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;
}

// Apaga um cookie (Max-Age=0).
export function clearCookie(name, path = "/") {
  return buildCookie(name, "", { maxAge: 0, path });
}

// Devolve { uid, name, avatar, exp } se o cookie for valido; se nao null.
export async function getSession(request, env) {
  if (!secretIsConfigured(env)) return null;
  const token = parseCookies(request.headers.get("Cookie"))[SESSION_COOKIE];
  return verifySession(token, env.SESSION_SECRET);
}

// Defesa contra CSRF: o Origin do pedido tem que ser o do proprio site.
export function isSameOrigin(request) {
  const origin = request.headers.get("Origin");
  if (!origin) return false;
  try {
    return origin === new URL(request.url).origin;
  } catch {
    return false;
  }
}

// Atalho para responder JSON sem cache (respostas privadas nao podem ser guardadas).
export function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...headers },
  });
}

// Gera um texto aleatorio (usado como "state" do login OAuth).
export function randomToken(bytes = 24) {
  return toBase64Url(crypto.getRandomValues(new Uint8Array(bytes)));
}