/**
 * lib/session.js — sessão opaca em cookie HttpOnly.
 *
 * Modelo:
 *  - Token bruto = 32 bytes aleatórios em base64url (43 chars), só no cookie.
 *  - No D1 grava-se apenas sha256(token) em hex (tabela `sessions`).
 *  - Revogação real: DELETE da linha (logout).
 *  - Não depende de SESSION_SECRET nem de rotação de segredo.
 *  - `readSession` NUNCA lança: qualquer falha (cookie inválido, D1 fora) -> null.
 */

import { HttpError, requireDb } from "./http.js";

export const SESSION_COOKIE = "bn_session";
export const OAUTH_COOKIE = "bn_oauth";

/** 7 dias. */
export const SESSION_TTL_SECONDS = 7 * 24 * 60 * 60;
const SESSION_TTL_MS = SESSION_TTL_SECONDS * 1000;

/** Carência antes de apagar sessões revogadas (1 dia). */
const REVOKED_RETENTION_MS = 24 * 60 * 60 * 1000;

/** 10 minutos — vida útil do state OAuth. */
export const OAUTH_STATE_TTL_SECONDS = 10 * 60;

/** 43 caracteres base64url sem padding (32 bytes). */
const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;

const LAST_SEEN_THROTTLE_MS = 60 * 60 * 1000;

/** Token aleatório em base64url sem padding. */
export function randomToken(bytes = 32) {
  const buffer = new Uint8Array(bytes);
  crypto.getRandomValues(buffer);
  let binary = "";
  for (let i = 0; i < buffer.length; i += 1) binary += String.fromCharCode(buffer[i]);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** sha256 em hexadecimal minúsculo (WebCrypto — Workers e Node 26). */
export async function sha256Hex(value) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(String(value)));
  const bytes = new Uint8Array(digest);
  let hex = "";
  for (let i = 0; i < bytes.length; i += 1) hex += bytes[i].toString(16).padStart(2, "0");
  return hex;
}

/** Lê o header Cookie em um mapa simples. */
export function parseCookies(request) {
  const header = request?.headers?.get?.("Cookie") || "";
  const out = Object.create(null);
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx < 0) continue;
    const name = part.slice(0, idx).trim();
    if (!name || name in out) continue;
    out[name] = part.slice(idx + 1).trim();
  }
  return out;
}

function secureFlag(request) {
  try {
    return request && new URL(request.url).protocol === "https:" ? "; Secure" : "";
  } catch {
    return "";
  }
}

/** `Set-Cookie` da sessão. `Secure` só em HTTPS (permite teste local em http). */
export function sessionCookie(token, maxAgeSeconds, request) {
  const maxAge = Number.isFinite(maxAgeSeconds) ? Math.trunc(maxAgeSeconds) : SESSION_TTL_SECONDS;
  return `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secureFlag(request)}`;
}

/** `Set-Cookie` que apaga a sessão. */
export function clearSessionCookie(request) {
  return `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secureFlag(request)}`;
}

/** `Set-Cookie` do state OAuth (vida curta, uso único). */
export function oauthCookie(state, request) {
  return `${OAUTH_COOKIE}=${state}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${OAUTH_STATE_TTL_SECONDS}${secureFlag(request)}`;
}

/** `Set-Cookie` que apaga o state OAuth. */
export function clearOauthCookie(request) {
  return `${OAUTH_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secureFlag(request)}`;
}

/**
 * Expurgo best-effort de sessões mortas: expiradas ou revogadas há mais de um
 * dia. Nunca lança — falha de limpeza não pode impedir o login.
 */
async function sweepDeadSessions(db, nowIso, revokedBeforeIso) {
  try {
    await db
      .prepare(
        `DELETE FROM sessions
          WHERE expires_at < ? OR (revoked_at IS NOT NULL AND revoked_at < ?)`,
      )
      .bind(nowIso, revokedBeforeIso)
      .run();
  } catch {
    /* opcional: só evita crescimento indefinido da tabela */
  }
}

/**
 * Cria a sessão para `userId` e devolve o token bruto (que vai para o cookie).
 * @returns {Promise<{token: string, expiresAt: string}>}
 */
export async function createSession(env, userId, request) {
  const db = requireDb(env);
  const token = randomToken(32);
  const tokenHash = await sha256Hex(token);
  const nowIso = new Date().toISOString();
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS).toISOString();
  const userAgent = (request?.headers?.get?.("User-Agent") || "").slice(0, 255) || null;

  await sweepDeadSessions(db, nowIso, new Date(Date.now() - REVOKED_RETENTION_MS).toISOString());

  await db
    .prepare(
      `INSERT INTO sessions (token_hash, user_id, created_at, expires_at, last_seen_at, revoked_at, user_agent)
       VALUES (?, ?, ?, ?, ?, NULL, ?)`,
    )
    .bind(tokenHash, String(userId), nowIso, expiresAt, nowIso, userAgent)
    .run();

  return { token, expiresAt };
}

/**
 * Lê a sessão do cookie. Nunca lança.
 * @returns {Promise<{user_id: string, username: string, avatar: string|null}|null>}
 */
export async function readSession(request, env) {
  try {
    const db = env?.DB;
    if (!db || typeof db.prepare !== "function") return null;

    const token = parseCookies(request)[SESSION_COOKIE];
    if (!token || !TOKEN_RE.test(token)) return null;

    const tokenHash = await sha256Hex(token);
    const nowIso = new Date().toISOString();

    const row = await db
      .prepare(
        `SELECT s.user_id AS user_id, u.username AS username, u.avatar AS avatar
           FROM sessions s
           JOIN discord_users u ON u.user_id = s.user_id
          WHERE s.token_hash = ?
            AND s.revoked_at IS NULL
            AND s.expires_at > ?`,
      )
      .bind(tokenHash, nowIso)
      .first();

    if (!row || !row.user_id) return null;

    // Best-effort: atualiza last_seen_at no máximo 1x por hora. Falha é ignorada.
    try {
      const cutoff = new Date(Date.now() - LAST_SEEN_THROTTLE_MS).toISOString();
      await db
        .prepare("UPDATE sessions SET last_seen_at = ? WHERE token_hash = ? AND (last_seen_at IS NULL OR last_seen_at < ?)")
        .bind(nowIso, tokenHash, cutoff)
        .run();
    } catch {
      /* irrelevante para autenticação */
    }

    return {
      user_id: String(row.user_id),
      username: String(row.username ?? ""),
      avatar: row.avatar == null ? null : String(row.avatar),
    };
  } catch {
    return null;
  }
}

/** Apaga a sessão do cookie (logout). */
export async function destroySession(request, env) {
  const db = requireDb(env);
  const token = parseCookies(request)[SESSION_COOKIE];
  if (!token || !TOKEN_RE.test(token)) return false;
  const tokenHash = await sha256Hex(token);
  await db.prepare("DELETE FROM sessions WHERE token_hash = ?").bind(tokenHash).run();
  return true;
}

/**
 * Exige sessão válida.
 * @throws {HttpError} UNAUTHENTICATED (401)
 */
export async function requireSession(request, env) {
  const user = await readSession(request, env);
  if (!user) {
    throw new HttpError("UNAUTHENTICATED", 401, "Sessão ausente, inválida ou expirada.");
  }
  return { user };
}
