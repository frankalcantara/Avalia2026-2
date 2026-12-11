
import {
  createSessionToken,
  buildSessionCookie
} from "../../../_lib/session.js";

export async function onRequestGet(context) {
  const { request, env } = context;
  const url = new URL(request.url);

  const code = url.searchParams.get("code");
  const returnedState = url.searchParams.get("state");
  const error = url.searchParams.get("error");

  const cookies = request.headers.get("Cookie") || "";
  const stateMatch = cookies.match(
    /(?:^|;\s*)discord_oauth_state=([^;]+)/
  );

  const savedState = stateMatch ? stateMatch[1] : null;

  const headers = new Headers({
    Location: "/",
    "Cache-Control": "no-store"
  });

  headers.append(
    "Set-Cookie",
    "discord_oauth_state=; Path=/api/auth/discord/callback; HttpOnly; Secure; SameSite=Lax; Max-Age=0"
  );

  if (error || !code) {
    headers.set("Location", "/?auth_error=login_cancelled");
    return new Response(null, { status: 302, headers });
  }

  if (!returnedState || !savedState || returnedState !== savedState) {
    headers.set("Location", "/?auth_error=invalid_state");
    return new Response(null, { status: 302, headers });
  }

  if (
    !env.DISCORD_CLIENT_ID ||
    !env.DISCORD_CLIENT_SECRET ||
    !env.SESSION_SECRET
  ) {
    return Response.json({
      ok: false,
      error: "missing_credentials",
      message: "Configure DISCORD_CLIENT_ID, DISCORD_CLIENT_SECRET e SESSION_SECRET no Cloudflare Pages."
    }, { status: 500, headers });
  }

  const redirectUri = new URL(
    "/api/auth/discord/callback",
    url.origin
  ).href;

  try {
    const tokenRes = await fetch(
      "https://discord.com/api/oauth2/token",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded"
        },
        body: new URLSearchParams({
          client_id: env.DISCORD_CLIENT_ID,
          client_secret: env.DISCORD_CLIENT_SECRET,
          grant_type: "authorization_code",
          code,
          redirect_uri: redirectUri
        })
      }
    );

    if (!tokenRes.ok) {
      headers.set("Location", "/?auth_error=token_exchange_failed");
      return new Response(null, { status: 302, headers });
    }

    const tokenData = await tokenRes.json();

    const userRes = await fetch(
      "https://discord.com/api/users/@me",
      {
        headers: {
          Authorization: `Bearer ${tokenData.access_token}`
        }
      }
    );

    if (!userRes.ok) {
      headers.set("Location", "/?auth_error=fetch_user_failed");
      return new Response(null, { status: 302, headers });
    }

    const discordUser = await userRes.json();

    const userId = String(discordUser.id);
    const username = String(
      discordUser.global_name || discordUser.username
    );

    const avatar = discordUser.avatar
      ? `https://cdn.discordapp.com/avatars/${userId}/${discordUser.avatar}.${discordUser.avatar.startsWith("a_") ? "gif" : "png"}`
      : "https://cdn.discordapp.com/embed/avatars/0.png";

    if (!env.DB) {
      return Response.json({
        ok: false,
        error: "database_unavailable"
      }, { status: 503, headers });
    }

    await env.DB.prepare(
      `INSERT INTO discord_users
       (user_id, username, avatar, updated_at)
       VALUES (?, ?, ?, CURRENT_TIMESTAMP)
       ON CONFLICT(user_id) DO UPDATE SET
       username = excluded.username,
       avatar = excluded.avatar,
       updated_at = CURRENT_TIMESTAMP`
    ).bind(userId, username, avatar).run();

    const sessionToken = await createSessionToken(
      { userId, username, avatar },
      env.SESSION_SECRET
    );

    headers.set("Location", "/?login=success");
    headers.append(
      "Set-Cookie",
      buildSessionCookie(sessionToken)
    );

    return new Response(null, {
      status: 302,
      headers
    });
  } catch {
    headers.set("Location", "/?auth_error=exception");
    return new Response(null, {
      status: 302,
      headers
    });
  }
}
