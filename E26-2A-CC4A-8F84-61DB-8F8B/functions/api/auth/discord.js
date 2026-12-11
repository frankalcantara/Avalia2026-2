/**
 * Cloudflare Pages Function — GET /api/auth/discord
 *
 * Início do fluxo OAuth2 do Discord:
 *  - gera `state` (32 bytes) e guarda apenas sha256(state) em `oauth_states`
 *    com validade de 10 minutos;
 *  - define o cookie `bn_oauth` (HttpOnly, SameSite=Lax, Max-Age=600) com o
 *    state bruto, para amarrar o callback ao mesmo navegador;
 *  - redireciona ao consentimento com `scope=identify`.
 *
 * Nenhuma credencial é criada ou inventada aqui: só `env.*`.
 */

import { HttpError, consumeRateLimit, handle, requireDb } from "../../../lib/http.js";
import {
  OAUTH_STATE_TTL_SECONDS,
  oauthCookie,
  randomToken,
  sha256Hex,
} from "../../../lib/session.js";

// Limite por IP: inicia o consentimento no máximo 30x por minuto.
// Protege contra varredura/abuso de `oauth_states` sem afetar um login real.
const OAUTH_LIMIT = 30;
const OAUTH_WINDOW_SECONDS = 60;

export const onRequestGet = handle(async ({ request, env }) => {
  const db = requireDb(env);

  if (!env.DISCORD_CLIENT_ID) {
    // Não revela o nome da variável além de um código genérico.
    throw new HttpError("CONFIG_MISSING", 503, "Login indisponível no momento.");
  }

  // O fallback "oauth:global" é intencional: sem `CF-Connecting-IP` o limite
  // fica compartilhado em vez de livre. Em produção na Cloudflare o header
  // sempre existe, então o bucket é sempre por IP real.
  const ip = (request.headers.get("CF-Connecting-IP") || "").trim();
  const bucket = ip ? `oauth:${ip}` : "oauth:global";
  const limit = await consumeRateLimit(env, bucket, OAUTH_LIMIT, OAUTH_WINDOW_SECONDS);
  if (!limit.allowed) {
    throw new HttpError("RATE_LIMITED", 429, "Muitas tentativas de login. Tente novamente em instantes.");
  }

  const url = new URL(request.url);
  const state = randomToken(32);
  const stateHash = await sha256Hex(state);
  const now = Date.now();

  // Best-effort: expurga states OAuth já expirados (vida de 10 min, uso único).
  // Falha aqui nunca impede o início do login.
  try {
    await db
      .prepare("DELETE FROM oauth_states WHERE expires_at < ?")
      .bind(new Date(now).toISOString())
      .run();
  } catch {
    /* opcional: só evita crescimento indefinido da tabela */
  }

  await db
    .prepare(
      `INSERT INTO oauth_states (state_hash, created_at, expires_at, consumed_at, redirect_to)
       VALUES (?, ?, ?, NULL, ?)`,
    )
    .bind(
      stateHash,
      new Date(now).toISOString(),
      new Date(now + OAUTH_STATE_TTL_SECONDS * 1000).toISOString(),
      "/",
    )
    .run();

  const redirectUri = new URL("/api/auth/discord/callback", url.origin).href;

  const authorizeUrl = new URL("https://discord.com/api/oauth2/authorize");
  authorizeUrl.searchParams.set("client_id", env.DISCORD_CLIENT_ID);
  authorizeUrl.searchParams.set("redirect_uri", redirectUri);
  authorizeUrl.searchParams.set("response_type", "code");
  authorizeUrl.searchParams.set("scope", "identify");
  authorizeUrl.searchParams.set("state", state);
  authorizeUrl.searchParams.set("prompt", "consent");

  return new Response(null, {
    status: 302,
    headers: {
      Location: authorizeUrl.href,
      "Set-Cookie": oauthCookie(state, request),
      "Cache-Control": "no-store",
    },
  });
});
