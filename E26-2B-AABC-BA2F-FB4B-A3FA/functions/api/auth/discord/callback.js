import { json } from "../../../_utils/http.js";
import { createSessionCookie, getCookie } from "../../../_utils/session.js";

export async function onRequestGet(context) {
  const { request, env } = context;
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const error = url.searchParams.get("error");
  const returnedState = url.searchParams.get("state");
  const expectedState = getCookie(request, "discord_oauth_state");

  if (!returnedState || !expectedState || returnedState !== expectedState) {
    return Response.redirect(new URL("/?auth_error=invalid_state", url.origin).href, 302);
  }

  if (error || !code) {
    return Response.redirect(new URL("/?auth_error=" + encodeURIComponent(error || "missing_code"), url.origin).href, 302);
  }

  if (!env.DISCORD_CLIENT_ID || !env.DISCORD_CLIENT_SECRET || !env.SESSION_SECRET || !env.DB) {
    return json({
      ok: false,
      error: "missing_configuration",
      message: "Configure DISCORD_CLIENT_ID, DISCORD_CLIENT_SECRET, SESSION_SECRET e o binding D1 DB no Cloudflare Pages.",
    }, { status: 500 });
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
    const userId = discordUser.id;
    const username = discordUser.global_name || discordUser.username;
    const avatar = discordUser.avatar
      ? `https://cdn.discordapp.com/avatars/${userId}/${discordUser.avatar}.png`
      : "https://cdn.discordapp.com/embed/avatars/0.png";

    await env.DB.prepare(
      "INSERT INTO discord_users (user_id, username, avatar, updated_at) VALUES (?, ?, ?, CURRENT_TIMESTAMP) ON CONFLICT(user_id) DO UPDATE SET username = excluded.username, avatar = excluded.avatar, updated_at = CURRENT_TIMESTAMP"
    ).bind(userId, username, avatar).run();

    const sessionCookie = await createSessionCookie(env, { userId, username, avatar });

    const headers = new Headers({ Location: "/?login=success" });
    headers.append("Set-Cookie", sessionCookie);
    headers.append("Set-Cookie", "discord_oauth_state=; Path=/api/auth/discord/callback; HttpOnly; Secure; SameSite=Lax; Max-Age=0");
    return new Response(null, { status: 302, headers });
  } catch (err) {
    return Response.redirect(new URL("/?auth_error=exception", url.origin).href, 302);
  }
}
