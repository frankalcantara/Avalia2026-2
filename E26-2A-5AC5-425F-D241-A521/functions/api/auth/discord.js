import { cookie, json, randomToken, requireDatabase } from "../../_lib/backend.js";

export async function onRequestGet({ request, env }) {
  if (!env.DISCORD_CLIENT_ID || !env.DISCORD_CLIENT_SECRET ||
    typeof env.DISCORD_SESSION_SECRET !== "string" || new TextEncoder().encode(env.DISCORD_SESSION_SECRET).byteLength < 32) {
    return json({ error: { code: "auth_not_configured", message: "A autenticação Discord não está configurada no servidor." } }, 503);
  }
  try {
    requireDatabase(env);
  } catch (error) {
    return json({ error: { code: error.code, message: error.message } }, error.status);
  }

  const state = randomToken();
  const redirectUri = new URL("/api/auth/discord/callback", new URL(request.url).origin).href;
  const authorizeUrl = new URL("https://discord.com/oauth2/authorize");
  authorizeUrl.searchParams.set("client_id", env.DISCORD_CLIENT_ID);
  authorizeUrl.searchParams.set("redirect_uri", redirectUri);
  authorizeUrl.searchParams.set("response_type", "code");
  authorizeUrl.searchParams.set("scope", "identify");
  authorizeUrl.searchParams.set("state", state);

  return new Response(null, {
    status: 302,
    headers: {
      Location: authorizeUrl.href,
      "Cache-Control": "no-store",
      "Set-Cookie": cookie("discord_oauth_state", state, new URL(request.url).protocol === "https:", 600, "/api/auth/discord"),
    },
  });
}
