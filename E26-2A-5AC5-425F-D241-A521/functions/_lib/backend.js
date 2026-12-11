const SESSION_COOKIE = "discord_session";
const SESSION_TTL_SECONDS = 86400;

export class HttpError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function json(data, status = 200, extraHeaders = {}) {
  const headers = new Headers(extraHeaders);
  headers.set("Content-Type", "application/json; charset=utf-8");
  headers.set("Cache-Control", "no-store");
  return new Response(JSON.stringify(data), { status, headers });
}

export function errorResponse(error) {
  if (error instanceof HttpError) {
    return json({ error: { code: error.code, message: error.message } }, error.status);
  }
  return json({ error: { code: "internal_error", message: "Ocorreu um erro interno." } }, 500);
}

export function methodNotAllowed(allow) {
  return json(
    { error: { code: "method_not_allowed", message: "Método HTTP não permitido." } },
    405,
    { Allow: allow },
  );
}

export async function readJson(request, maxBytes = 8192) {
  const contentType = request.headers.get("Content-Type") || "";
  if (!/^application\/json(?:\s*;|\s*$)/i.test(contentType)) {
    throw new HttpError(415, "unsupported_media_type", "Envie o corpo como application/json.");
  }
  const contentLength = Number(request.headers.get("Content-Length") || 0);
  if (contentLength > maxBytes) {
    throw new HttpError(413, "payload_too_large", "O corpo da requisição excede o limite permitido.");
  }

  let text;
  if (request.body) {
    const reader = request.body.getReader();
    const chunks = [];
    let total = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.byteLength;
        if (total > maxBytes) {
          await reader.cancel();
          throw new HttpError(413, "payload_too_large", "O corpo da requisição excede o limite permitido.");
        }
        chunks.push(value);
      }
    } finally {
      reader.releaseLock();
    }
    const bytes = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    }
    try {
      text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    } catch {
      throw new HttpError(400, "invalid_json", "O corpo deve conter JSON válido.");
    }
  } else {
    text = "";
  }

  let body;
  try {
    body = JSON.parse(text);
  } catch {
    throw new HttpError(400, "invalid_json", "O corpo deve conter JSON válido.");
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new HttpError(400, "invalid_body", "O corpo JSON deve ser um objeto.");
  }
  return body;
}

export function requireDatabase(env) {
  if (!env.DB) throw new HttpError(503, "database_unavailable", "O banco de dados não está configurado.");
  return env.DB;
}

export function requireSameOrigin(request) {
  const origin = request.headers.get("Origin");
  if (!origin || origin !== new URL(request.url).origin) {
    throw new HttpError(403, "origin_not_allowed", "Origem da requisição não autorizada.");
  }
}

export function positiveId(value, field = "id") {
  if (typeof value !== "string" || !/^[1-9]\d{0,14}$/.test(value)) {
    throw new HttpError(400, "invalid_id", `O parâmetro ${field} é inválido.`);
  }
  const id = Number(value);
  if (!Number.isSafeInteger(id)) throw new HttpError(400, "invalid_id", `O parâmetro ${field} é inválido.`);
  return id;
}

function base64UrlEncode(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
}

function base64UrlDecode(value) {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) throw new Error("invalid base64url");
  const base64 = value.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(base64 + "=".repeat((4 - base64.length % 4) % 4));
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

function sessionSecret(env) {
  const secret = env.DISCORD_SESSION_SECRET;
  if (typeof secret !== "string" || new TextEncoder().encode(secret).byteLength < 32) {
    throw new HttpError(503, "session_not_configured", "A sessão segura não está configurada no servidor.");
  }
  return new TextEncoder().encode(secret);
}

async function hmacKey(env) {
  return crypto.subtle.importKey("raw", sessionSecret(env), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}

export function getCookie(request, name) {
  const header = request.headers.get("Cookie") || "";
  for (const part of header.split(";")) {
    const separator = part.indexOf("=");
    if (separator > 0 && part.slice(0, separator).trim() === name) return part.slice(separator + 1).trim();
  }
  return null;
}

export async function readSession(env, request, required = false) {
  const token = getCookie(request, SESSION_COOKIE);
  if (!token) {
    if (required) throw new HttpError(401, "authentication_required", "É necessário entrar com o Discord.");
    return null;
  }
  const parts = token.split(".");
  if (parts.length !== 2) throw new HttpError(401, "invalid_session", "A sessão é inválida ou expirou.");
  try {
    const key = await hmacKey(env);
    const payloadBytes = base64UrlDecode(parts[0]);
    const signature = base64UrlDecode(parts[1]);
    const valid = await crypto.subtle.verify("HMAC", key, signature, new TextEncoder().encode(parts[0]));
    if (!valid) throw new Error("invalid signature");
    const session = JSON.parse(new TextDecoder().decode(payloadBytes));
    if (!session || typeof session.userId !== "string" || typeof session.username !== "string" ||
      !Number.isInteger(session.exp) || session.exp <= Math.floor(Date.now() / 1000)) {
      throw new Error("invalid session claims");
    }
    return { userId: session.userId, username: session.username, avatar: session.avatar || null };
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw new HttpError(401, "invalid_session", "A sessão é inválida ou expirou.");
  }
}

export async function createSessionCookie(env, user, request) {
  const payload = base64UrlEncode(new TextEncoder().encode(JSON.stringify({
    userId: user.userId,
    username: user.username,
    avatar: user.avatar,
    exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS,
  })));
  const key = await hmacKey(env);
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(payload));
  const secure = new URL(request.url).protocol === "https:";
  return cookie(SESSION_COOKIE, `${payload}.${base64UrlEncode(new Uint8Array(signature))}`, secure);
}

export function cookie(name, value, secure, maxAge = SESSION_TTL_SECONDS, path = "/") {
  return `${name}=${value}; Path=${path}; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure ? "; Secure" : ""}`;
}

export function secureCookie(request, name, value, maxAge, path = "/") {
  return cookie(name, value, new URL(request.url).protocol === "https:", maxAge, path);
}

export function randomToken(byteLength = 32) {
  return base64UrlEncode(crypto.getRandomValues(new Uint8Array(byteLength)));
}

export function constantTimeEqual(left, right) {
  if (typeof left !== "string" || typeof right !== "string") return false;
  let difference = left.length ^ right.length;
  const length = Math.max(left.length, right.length);
  for (let index = 0; index < length; index += 1) {
    difference |= (left.charCodeAt(index) || 0) ^ (right.charCodeAt(index) || 0);
  }
  return difference === 0;
}

export async function upsertDiscordUser(db, user) {
  await db.prepare(
    "INSERT INTO discord_users (user_id, username, avatar, updated_at) VALUES (?, ?, ?, CURRENT_TIMESTAMP) ON CONFLICT(user_id) DO UPDATE SET username = excluded.username, avatar = excluded.avatar, updated_at = CURRENT_TIMESTAMP",
  ).bind(user.userId, user.username, user.avatar).run();
}