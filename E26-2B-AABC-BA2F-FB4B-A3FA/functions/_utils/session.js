function bytesToBase64Url(bytes) {
  let binary = "";
  bytes.forEach((byte) => { binary += String.fromCharCode(byte); });
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

function base64UrlToBytes(value) {
  const base64 = value.replaceAll("-", "+").replaceAll("_", "/");
  const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, "=");
  const binary = atob(padded);
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

export function randomToken(bytesLength = 32) {
  return bytesToBase64Url(crypto.getRandomValues(new Uint8Array(bytesLength)));
}

async function sign(value, secret) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(value));
  return bytesToBase64Url(new Uint8Array(signature));
}

export function getCookie(request, name) {
  const cookies = (request.headers.get("Cookie") || "").split(";").map((item) => item.trim());
  const prefix = `${name}=`;
  const cookie = cookies.find((item) => item.startsWith(prefix));
  return cookie ? decodeURIComponent(cookie.slice(prefix.length)) : null;
}

export async function createSessionCookie(env, session, maxAgeSeconds = 86400) {
  if (!env.SESSION_SECRET) throw new Error("SESSION_SECRET não configurado.");
  const payload = bytesToBase64Url(
    new TextEncoder().encode(JSON.stringify({ ...session, exp: Math.floor(Date.now() / 1000) + maxAgeSeconds }))
  );
  const signature = await sign(payload, env.SESSION_SECRET);
  return `discord_session=${encodeURIComponent(`${payload}.${signature}`)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAgeSeconds}`;
}

export async function readSession(request, env) {
  if (!env.SESSION_SECRET) return null;
  const cookie = getCookie(request, "discord_session");
  if (!cookie) return null;
  const separator = cookie.lastIndexOf(".");
  if (separator < 1) return null;
  const payload = cookie.slice(0, separator);
  const signature = cookie.slice(separator + 1);
  const expected = await sign(payload, env.SESSION_SECRET);
  if (signature.length !== expected.length) return null;
  let different = 0;
  for (let index = 0; index < signature.length; index += 1) {
    different |= signature.charCodeAt(index) ^ expected.charCodeAt(index);
  }
  if (different !== 0) return null;
  try {
    const decoded = JSON.parse(new TextDecoder().decode(base64UrlToBytes(payload)));
    if (!decoded.exp || decoded.exp < Math.floor(Date.now() / 1000)) return null;
    if (!decoded.userId) return null;
    return decoded;
  } catch {
    return null;
  }
}

export function sessionCookieForLogout() {
  return "discord_session=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0";
}
