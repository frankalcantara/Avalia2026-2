/**
 * Cloudflare Pages Function — /api/auth/discord/callback
 * Valida o state OAuth2, autentica o usuário no Discord, atualiza o perfil
 * no Cloudflare D1 e emite uma sessão assinada.
 */
import { createSessionCookie } from "../../../_lib/session.js";

const OAUTH_STATE_COOKIE = "oauth_state";
const OAUTH_STATE_COOKIE_PATH = "/api/auth/discord/callback";

function appendExpiredStateCookie(headers) {
  headers.append(
    "Set-Cookie",
    `${OAUTH_STATE_COOKIE}=; Path=${OAUTH_STATE_COOKIE_PATH}; HttpOnly; Secure; SameSite=Lax; Max-Age=0`
  );
}

function redirectWithAuthError(origin, error) {
  const location = new URL("/", origin);
  location.searchParams.set("auth_error", error);

  const headers = new Headers({ Location: location.href });
  appendExpiredStateCookie(headers);

  return new Response(null, { status: 302, headers });
}

function jsonErrorWithExpiredState(error, message, status) {
  const headers = new Headers({
    "Content-Type": "application/json",
  });
  appendExpiredStateCookie(headers);

  return new Response(JSON.stringify({ ok: false, error, message }), {
    status,
    headers,
  });
}

export async function onRequestGet(context) {
  const { request, env } = context;
  const url = new URL(request.url);
  const receivedState = url.searchParams.get("state") || "";

  const cookieHeader = request.headers.get("Cookie") || "";
  const stateCookieEntry = cookieHeader
    .split(";")
    .map((cookie) => cookie.trim())
    .find((cookie) => cookie.startsWith(`${OAUTH_STATE_COOKIE}=`));

  const cookieState = stateCookieEntry
    ? stateCookieEntry.slice(`${OAUTH_STATE_COOKIE}=`.length)
    : "";

  const validState =
    /^[0-9a-f]{64}$/.test(receivedState) &&
    receivedState === cookieState;

  if (!validState) {
    return jsonErrorWithExpiredState(
      "invalid_state",
      "A validação OAuth2 falhou. Inicie o login novamente.",
      400
    );
  }

  const code = url.searchParams.get("code");
  const error = url.searchParams.get("error");

  if (error || !code) {
    return redirectWithAuthError(
      url.origin,
      error || "missing_code"
    );
  }

  if (!env.DISCORD_CLIENT_ID || !env.DISCORD_CLIENT_SECRET) {
    return jsonErrorWithExpiredState(
      "missing_credentials",
      "Defina DISCORD_CLIENT_ID e DISCORD_CLIENT_SECRET nas variáveis do Cloudflare Pages.",
      500
    );
  }

  if (
    typeof env.SESSION_SECRET !== "string" ||
    new TextEncoder().encode(env.SESSION_SECRET).length < 32
  ) {
    return jsonErrorWithExpiredState(
      "missing_session_secret",
      "Configure SESSION_SECRET como um segredo aleatório de pelo menos 32 bytes no Cloudflare Pages.",
      500
    );
  }

  if (!env.DB) {
    return jsonErrorWithExpiredState(
      "database_unavailable",
      "O binding D1 DB não está disponível.",
      503
    );
  }

  const redirectUri = new URL("/api/auth/discord/callback", url.origin).href;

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

    if (!tokenRes.ok) {
      return redirectWithAuthError(url.origin, "token_exchange_failed");
    }

    const tokenData = await tokenRes.json();

    if (typeof tokenData.access_token !== "string" || !tokenData.access_token) {
      return redirectWithAuthError(url.origin, "invalid_token_response");
    }

    const userRes = await fetch("https://discord.com/api/users/@me", {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
    });

    if (!userRes.ok) {
      return redirectWithAuthError(url.origin, "fetch_user_failed");
    }

    const discordUser = await userRes.json();
    const userId = discordUser.id;
    const username = discordUser.global_name || discordUser.username;
    const avatar = discordUser.avatar
      ? `https://cdn.discordapp.com/avatars/${userId}/${discordUser.avatar}.png`
      : "https://cdn.discordapp.com/embed/avatars/0.png";

    if (
      typeof userId !== "string" ||
      !userId ||
      typeof username !== "string" ||
      !username
    ) {
      return redirectWithAuthError(url.origin, "invalid_discord_profile");
    }

    try {
      await env.DB.prepare(
        "INSERT INTO discord_users (user_id, username, avatar, updated_at) VALUES (?, ?, ?, CURRENT_TIMESTAMP) ON CONFLICT(user_id) DO UPDATE SET username = excluded.username, avatar = excluded.avatar, updated_at = CURRENT_TIMESTAMP"
      ).bind(userId, username, avatar).run();
    } catch (dbError) {
      console.error("Failed to persist Discord user in D1.", dbError);

      return jsonErrorWithExpiredState(
        "database_write_failed",
        "Não foi possível salvar o perfil Discord. Nenhuma sessão foi criada.",
        500
      );
    }

    const sessionCookie = await createSessionCookie(
      { userId, username, avatar },
      env.SESSION_SECRET
    );

    const headers = new Headers({ Location: "/?login=success" });
    appendExpiredStateCookie(headers);
    headers.append("Set-Cookie", sessionCookie);

    return new Response(null, {
      status: 302,
      headers,
    });
  } catch (err) {
    console.error(
      "Discord OAuth callback failed.",
      err instanceof Error ? err.message : "Unknown error"
    );

    return redirectWithAuthError(url.origin, "exception");
  }
}