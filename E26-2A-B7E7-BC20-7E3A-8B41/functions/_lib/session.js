const COOKIE_NAME = "discord_session";
const STATE_COOKIE_NAME = "discord_oauth_state";
const SESSION_SECONDS = 24 * 60 * 60;

function toBase64Url(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function fromBase64Url(value) {
  const base64 = value.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (value.length % 4)) % 4);
  const binary = atob(base64);
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

async function hmac(secret, value) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  return new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(value)));
}

function safeEqual(a, b) {
  if (a.length !== b.length) return false;
  let difference = 0;
  for (let i = 0; i < a.length; i++) difference |= a[i] ^ b[i];
  return difference === 0;
}

export function getCookie(request, name) {
  const cookieHeader = request.headers.get("Cookie") || "";
  const match = cookieHeader.match(new RegExp(`(?:^|;\\s*)${name}=([^;]*)`));
  return match ? decodeURIComponent(match[1]) : null;
}

export function secureCookie(name, value, maxAge, isHttps = true) {
  const parts = [`${name}=${encodeURIComponent(value)}`, "Path=/", "HttpOnly"];
  if (isHttps) parts.push("Secure");
  parts.push("SameSite=Lax", `Max-Age=${maxAge}`);
  return parts.join("; ");
}

export function clearCookie(name, isHttps = true) {
  const parts = [`${name}=`, "Path=/", "HttpOnly"];
  if (isHttps) parts.push("Secure");
  parts.push("SameSite=Lax", "Max-Age=0");
  return parts.join("; ");
}

export async function createSession(env, user) {
  if (!env.SESSION_SECRET) throw new Error("SESSION_SECRET não configurado");
  const exp = Math.floor(Date.now() / 1000) + SESSION_SECONDS;
  const payload = toBase64Url(new TextEncoder().encode(JSON.stringify({
    userId: String(user.userId),
    username: String(user.username),
    avatar: user.avatar ? String(user.avatar) : null,
    exp,
  })));
  const signature = toBase64Url(await hmac(env.SESSION_SECRET, payload));
  return `${payload}.${signature}`;
}

export async function readSession(request, env) {
  if (!env.SESSION_SECRET) return null;
  const value = getCookie(request, COOKIE_NAME);
  if (!value) return null;
  const parts = value.split(".");
  if (parts.length !== 2) return null;

  try {
    const signature = await hmac(env.SESSION_SECRET, parts[0]);
    if (!safeEqual(signature, fromBase64Url(parts[1]))) return null;

    const binary = fromBase64Url(parts[0]);
    const payload = JSON.parse(new TextDecoder().decode(binary));
    if (!payload.userId || !payload.username || !Number.isInteger(payload.exp)) return null;
    if (payload.exp <= Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch {
    return null;
  }
}

export function requireSession(request, env) {
  return readSession(request, env);
}

export const cookies = {
  session: COOKIE_NAME,
  state: STATE_COOKIE_NAME,
};

export const sessionSeconds = SESSION_SECONDS;
