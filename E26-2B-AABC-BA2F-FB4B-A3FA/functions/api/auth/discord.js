import { json } from "../../_utils/http.js";
import { randomToken } from "../../_utils/session.js";

export async function onRequestGet(context) {
  const { request, env } = context;
  const url = new URL(request.url);

  if (!env.DISCORD_CLIENT_ID) {
    return json({
      configured: false,
      error: "missing_client_id",
      message: "Configure DISCORD_CLIENT_ID nas variáveis do Cloudflare Pages.",
    });
  }

  const redirectUri = new URL("/api/auth/discord/callback", url.origin).href;
  const state = randomToken();
  const authorizeUrl = new URL("https://discord.com/api/oauth2/authorize");
  authorizeUrl.searchParams.set("client_id", env.DISCORD_CLIENT_ID);
  authorizeUrl.searchParams.set("redirect_uri", redirectUri);
  authorizeUrl.searchParams.set("response_type", "code");
  authorizeUrl.searchParams.set("scope", "identify");
  authorizeUrl.searchParams.set("state", state);

  return new Response(null, {
    status: 302,
    headers: {
      Location: authorizeUrl.href,
      "Set-Cookie": `discord_oauth_state=${encodeURIComponent(state)}; Path=/api/auth/discord/callback; HttpOnly; Secure; SameSite=Lax; Max-Age=600`,
    },
  });
}
