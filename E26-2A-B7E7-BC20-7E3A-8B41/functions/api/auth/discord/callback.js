import { createSession, getCookie, clearCookie, secureCookie, cookies } from "../../../_lib/session.js";

/**
 * Cloudflare Pages Function — /api/auth/discord/callback
 * Troca o authorization code pelo token de acesso do Discord, obtém o perfil (@me)
 * e persiste no Cloudflare D1 com cookie de sessão.
 */
export async function onRequestGet(context) {
  const { request, env } = context;
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const error = url.searchParams.get("error");
  const returnedState = url.searchParams.get("state");
  const expectedState = getCookie(request, cookies.state);

  if (error || !code) {
    return Response.redirect(new URL("/?auth_error=" + encodeURIComponent(error || "missing_code"), url.origin).href, 302);
  }

  if (!returnedState || !expectedState || returnedState !== expectedState) {
    return Response.redirect(new URL("/?auth_error=invalid_state", url.origin).href, 302);
  }

  if (!env.DISCORD_CLIENT_ID || !env.DISCORD_CLIENT_SECRET) {
    return Response.json({
      ok: false,
      error: "missing_credentials",
      message: "Defina DISCORD_CLIENT_ID e DISCORD_CLIENT_SECRET nas variáveis do Cloudflare Pages.",
    }, { status: 500 });
  }

  if (!env.SESSION_SECRET) {
    return Response.json({ ok: false, error: "missing_session_secret", message: "Defina SESSION_SECRET." }, { status: 500 });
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
      return Response.redirect(new URL("/?auth_error=token_exchange_failed", url.origin).href, 302);
    }

    const tokenData = await tokenRes.json();
    const userRes = await fetch("https://discord.com/api/users/@me", {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
    });

    if (!userRes.ok) {
      return Response.redirect(new URL("/?auth_error=fetch_user_failed", url.origin).href, 302);
    }

    const discordUser = await userRes.json();
    const userId = String(discordUser.id || "").trim();
    const username = String(discordUser.global_name || discordUser.username || "").trim().slice(0, 80);
    if (!/^\d+$/.test(userId) || !username) {
      return Response.redirect(new URL("/?auth_error=invalid_profile", url.origin).href, 302);
    }

    const avatar = discordUser.avatar
      ? `https://cdn.discordapp.com/avatars/${encodeURIComponent(userId)}/${encodeURIComponent(discordUser.avatar)}.png`
      : "https://cdn.discordapp.com/embed/avatars/0.png";

    if (!env.DB) {
      return Response.redirect(new URL("/?auth_error=db_unavailable", url.origin).href, 302);
    }

    try {
      await env.DB.prepare(
        "INSERT INTO discord_users (user_id, username, avatar, updated_at) VALUES (?, ?, ?, CURRENT_TIMESTAMP) ON CONFLICT(user_id) DO UPDATE SET username = excluded.username, avatar = excluded.avatar, updated_at = CURRENT_TIMESTAMP"
      ).bind(userId, username, avatar).run();
    } catch {
      return Response.redirect(new URL("/?auth_error=db_persistence_failed", url.origin).href, 302);
    }

    const session = await createSession(env, { userId, username, avatar });
    const isHttps = url.protocol === "https:";

    const headers = new Headers();
    headers.set("Location", "/?login=success");
    headers.append("Set-Cookie", secureCookie(cookies.session, session, 24 * 60 * 60, isHttps));
    headers.append("Set-Cookie", clearCookie(cookies.state, isHttps));

    return new Response(null, {
      status: 302,
      headers,
    });
  } catch (error) {
    return Response.redirect(new URL("/?auth_error=exception", url.origin).href, 302);
  }
}
