/**
 * tests/helpers/api.mjs
 *
 * Utilidades de teste para chamar handlers de Pages Functions diretamente,
 * sem Wrangler e sem rede.
 */

import { createSession, sessionCookie, SESSION_TTL_SECONDS } from "../../lib/session.js";

export const ORIGIN = "http://localhost";

/** Request sintética com a origem da própria URL. */
export function makeRequest(path, { method = "GET", body, headers = {}, cookie, origin } = {}) {
  const url = new URL(path, ORIGIN);
  const finalHeaders = new Headers(headers);

  if (origin !== null) finalHeaders.set("Origin", origin ?? url.origin);
  if (cookie) finalHeaders.set("Cookie", cookie);

  let payload;
  if (body !== undefined) {
    finalHeaders.set("Content-Type", "application/json");
    payload = typeof body === "string" ? body : JSON.stringify(body);
  }

  return new Request(url.href, {
    method,
    headers: finalHeaders,
    body: payload,
  });
}

/** Request sem Origin/Referer — para provar o bloqueio de CSRF. */
export function makeRequestWithoutOrigin(path, options = {}) {
  return makeRequest(path, { ...options, origin: null });
}

/** Cria uma sessão real no banco e devolve o header Cookie pronto. */
export async function loginAs(env, userId, request = undefined) {
  const { token } = await createSession(env, userId, request);
  return {
    token,
    cookie: sessionCookie(token, SESSION_TTL_SECONDS, undefined).split(";")[0],
  };
}

/** Insere um usuário do Discord (a 0001 já criou a tabela). */
export async function seedUser(env, userId, username = `user${userId}`, avatar = null) {
  await env.DB.prepare(
    "INSERT INTO discord_users (user_id, username, avatar, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(user_id) DO UPDATE SET username = excluded.username, avatar = excluded.avatar",
  )
    .bind(userId, username, avatar, new Date().toISOString())
    .run();
  return { user_id: userId, username, avatar };
}

/** Lê o corpo JSON de uma Response. */
export async function readBody(response) {
  const text = await response.text();
  if (!text) return null;
  return JSON.parse(text);
}

/** Contexto de Pages Function. */
export function context(request, env, params = {}) {
  return { request, env, params, next: async () => new Response(null, { status: 404 }) };
}
