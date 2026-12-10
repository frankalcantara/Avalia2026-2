import {
  constantTimeEqual,
  cookie,
  createSessionCookie,
  getCookie,
  json,
  requireDatabase,
  upsertDiscordUser,
} from "../../../_lib/backend.js";

function redirect(request, code, cookies = []) {
  const headers = new Headers({
    Location: new URL(`/?auth_error=${encodeURIComponent(code)}`, new URL(request.url).origin).href,
    "Cache-Control": "no-store",
  });
  for (const value of cookies) headers.append("Set-Cookie", value);
  return new Response(null, { status: 302, headers });
}

export async function onRequestGet({ request, env }) {
  const url = new URL(request.url);
  const clearState = cookie("discord_oauth_state", "", url.protocol === "https:", 0, "/api/auth/discord");
  const stateCookie = getCookie(request, "discord_oauth_state");
  const state = url.searchParams.get("state");
  const code = url.searchParams.get("code");

  if (!stateCookie || !state || !constantTimeEqual(stateCookie, state)) return redirect(request, "state_mismatch", [clearState]);
  if (url.searchParams.has("error") || !code) return redirect(request, "authorization_denied", [clearState]);
  if (!env.DISCORD_CLIENT_ID || !env.DISCORD_CLIENT_SECRET ||
    typeof env.DISCORD_SESSION_SECRET !== "string" || new TextEncoder().encode(env.DISCORD_SESSION_SECRET).byteLength < 32) {
    return json({ error: { code: "auth_not_configured", message: "A autenticação Discord não está configurada no servidor." } }, 503, { "Set-Cookie": clearState });
  }

  try {
    const db = requireDatabase(env);
    const redirectUri = new URL("/api/auth/discord/callback", url.origin).href;
    const tokenResponse = await fetch("https://discord.com/api/oauth2/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
      body: new URLSearchParams({
        client_id: env.DISCORD_CLIENT_ID,
        client_secret: env.DISCORD_CLIENT_SECRET,
        grant_type: "authorization_code",
        code,
        redirect_uri: redirectUri,
      }),
    });
    if (!tokenResponse.ok) return redirect(request, "oauth_exchange_failed", [clearState]);
    const tokenData = await tokenResponse.json();
    if (typeof tokenData.access_token !== "string" || !tokenData.access_token) {
      return redirect(request, "oauth_exchange_failed", [clearState]);
    }

    const profileResponse = await fetch("https://discord.com/api/users/@me", {
      headers: { Authorization: `Bearer ${tokenData.access_token}`, Accept: "application/json" },
    });
    if (!profileResponse.ok) return redirect(request, "profile_fetch_failed", [clearState]);
    const profile = await profileResponse.json();
    if (typeof profile.id !== "string" || !/^\d{1,20}$/.test(profile.id) ||
      typeof profile.username !== "string" || !profile.username.trim() || profile.username.length > 80) {
      return redirect(request, "invalid_profile", [clearState]);
    }

    const username = (typeof profile.global_name === "string" && profile.global_name.trim()
      ? profile.global_name
      : profile.username).trim().slice(0, 80);
    const avatarHash = typeof profile.avatar === "string" && /^[A-Za-z0-9_]{1,128}$/.test(profile.avatar)
      ? profile.avatar
      : null;
    const avatar = avatarHash
      ? `https://cdn.discordapp.com/avatars/${profile.id}/${avatarHash}.${avatarHash.startsWith("a_") ? "gif" : "png"}`
      : `https://cdn.discordapp.com/embed/avatars/${Number(profile.discriminator || 0) % 6}.png`;
    const user = { userId: profile.id, username, avatar };

    await upsertDiscordUser(db, user);
    const sessionCookie = await createSessionCookie(env, user, request);
    const headers = new Headers({
      Location: new URL("/?login=success", url.origin).href,
      "Cache-Control": "no-store",
    });
    headers.append("Set-Cookie", sessionCookie);
    headers.append("Set-Cookie", clearState);
    return new Response(null, { status: 302, headers });
  } catch {
    return redirect(request, "authentication_failed", [clearState]);
  }
}
