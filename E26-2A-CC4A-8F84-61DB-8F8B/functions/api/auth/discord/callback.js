/**
 * Cloudflare Pages Function — GET /api/auth/discord/callback
 *
 * Regras de segurança:
 *  - O `state` da query tem de ser idêntico ao cookie `bn_oauth` (mesmo
 *    navegador) E precisa ser consumido atomicamente em `oauth_states`
 *    (uso único, 10 minutos, `consumed_at IS NULL`).
 *  - A troca de código e o `/users/@me` acontecem SOMENTE no servidor.
 *  - `redirect_uri` é idêntica à usada no authorize (derivada da origem).
 *  - Erros do Discord nunca vazam corpo/segredo: só `?auth_error=<código>`.
 *  - O cookie `bn_oauth` é SEMPRE limpo, em qualquer caminho.
 */

import { handle, requireDb } from "../../../../lib/http.js";
import {
  OAUTH_COOKIE,
  SESSION_TTL_SECONDS,
  clearOauthCookie,
  createSession,
  parseCookies,
  sessionCookie,
  sha256Hex,
} from "../../../../lib/session.js";

const STATE_RE = /^[A-Za-z0-9_-]{43}$/;
const USER_ID_RE = /^[0-9]{1,32}$/;
const AVATAR_HASH_RE = /^[0-9a-f]{32}$/i;

const DEFAULT_AVATAR = "https://cdn.discordapp.com/embed/avatars/0.png";

function redirectWith(location, cookies) {
  const headers = new Headers({ Location: location, "Cache-Control": "no-store" });
  for (const cookie of cookies) headers.append("Set-Cookie", cookie);
  return new Response(null, { status: 302, headers });
}

function sanitizeUserId(value) {
  if (typeof value !== "string" || !USER_ID_RE.test(value)) return null;
  return value;
}

function sanitizeUsername(value) {
  if (typeof value !== "string") return "Jogador";
  // Remove caracteres de controle e normaliza espaços; nunca renderizado como HTML.
  const clean = value.replace(/[\u0000-\u001F\u007F]/g, "").replace(/\s+/g, " ").trim();
  return clean.slice(0, 64) || "Jogador";
}

/** Só aceita hash de 32 hex; qualquer outra coisa cai no avatar padrão. */
function buildAvatarUrl(userId, avatarHash) {
  if (typeof avatarHash === "string" && AVATAR_HASH_RE.test(avatarHash)) {
    return `https://cdn.discordapp.com/avatars/${userId}/${avatarHash}.png`;
  }
  return DEFAULT_AVATAR;
}

export const onRequestGet = handle(async ({ request, env }) => {
  const url = new URL(request.url);
  const base = url.origin;

  const failRedirect = (reason) =>
    redirectWith(new URL(`/?auth_error=${encodeURIComponent(reason)}`, base).href, [
      clearOauthCookie(request),
    ]);

  let db;
  try {
    db = requireDb(env);
  } catch {
    return failRedirect("unavailable");
  }

  const cookies = parseCookies(request);
  const cookieState = cookies[OAUTH_COOKIE] || "";
  const queryState = url.searchParams.get("state") || "";
  const code = url.searchParams.get("code") || "";
  const oauthError = url.searchParams.get("error") || "";

  // 1) state precisa existir nos dois lados e ser idêntico (comparação literal).
  if (!queryState || !cookieState || queryState !== cookieState) {
    return failRedirect("state_invalid");
  }
  if (!STATE_RE.test(queryState) || !STATE_RE.test(cookieState)) {
    return failRedirect("state_invalid");
  }

  // 2) consumo atômico e de uso único.
  //    Se o D1 falhar aqui, o cookie `bn_oauth` ainda precisa ser limpo:
  //    failRedirect() já emite `Set-Cookie: bn_oauth=; Max-Age=0`.
  const nowIso = new Date().toISOString();
  const stateHash = await sha256Hex(queryState);
  let claim;
  try {
    claim = await db
      .prepare(
        `UPDATE oauth_states
            SET consumed_at = ?
          WHERE state_hash = ?
            AND consumed_at IS NULL
            AND expires_at > ?`,
      )
      .bind(nowIso, stateHash, nowIso)
      .run();
  } catch {
    return failRedirect("unavailable");
  }

  if ((claim?.meta?.changes ?? 0) !== 1) {
    return failRedirect("state_invalid");
  }

  if (oauthError || !code) {
    return failRedirect("auth_failed");
  }

  // 3) configuração de servidor.
  if (!env.DISCORD_CLIENT_ID || !env.DISCORD_CLIENT_SECRET) {
    return failRedirect("unavailable");
  }

  const redirectUri = new URL("/api/auth/discord/callback", base).href;

  let profile = null;
  try {
    const tokenRes = await fetch("https://discord.com/api/oauth2/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: env.DISCORD_CLIENT_ID,
        client_secret: env.DISCORD_CLIENT_SECRET,
        grant_type: "authorization_code",
        code,
        redirect_uri: redirectUri,
      }),
    });
    if (!tokenRes.ok) return failRedirect("auth_failed");

    const tokenData = await tokenRes.json().catch(() => null);
    const accessToken = tokenData && tokenData.access_token;
    if (typeof accessToken !== "string" || !accessToken) return failRedirect("auth_failed");

    const userRes = await fetch("https://discord.com/api/users/@me", {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!userRes.ok) return failRedirect("auth_failed");

    profile = await userRes.json().catch(() => null);
  } catch {
    return failRedirect("auth_failed");
  }

  const userId = sanitizeUserId(profile && profile.id);
  if (!userId) return failRedirect("auth_failed");

  const username = sanitizeUsername(
    (profile && (profile.global_name || profile.username)) || "",
  );
  const avatar = buildAvatarUrl(userId, profile && profile.avatar);

  try {
    await db
      .prepare(
        `INSERT INTO discord_users (user_id, username, avatar, updated_at)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(user_id) DO UPDATE SET
           username   = excluded.username,
           avatar     = excluded.avatar,
           updated_at = excluded.updated_at`,
      )
      .bind(userId, username, avatar, nowIso)
      .run();

    const { token } = await createSession(env, userId, request);

    return redirectWith(new URL("/", base).href, [
      sessionCookie(token, SESSION_TTL_SECONDS, request),
      clearOauthCookie(request),
    ]);
  } catch {
    return failRedirect("unavailable");
  }
});
