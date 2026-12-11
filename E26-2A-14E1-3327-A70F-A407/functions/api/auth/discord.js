
/**
 * Inicia a autenticação OAuth2 do Discord.
 * Utiliza state aleatório para proteger o fluxo contra CSRF.
 */
export async function onRequestGet(context) {
  const { request, env } = context;
  const url = new URL(request.url);

  if (!env.DISCORD_CLIENT_ID) {
    return Response.json({
      configured: false,
      message: "Configure DISCORD_CLIENT_ID nas variáveis do Cloudflare Pages."
    }, { status: 503 });
  }

  const randomBytes = crypto.getRandomValues(new Uint8Array(32));
  const state = Array.from(randomBytes)
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");

  const redirectUri = new URL(
    "/api/auth/discord/callback",
    url.origin
  ).href;

  const authorizeUrl = new URL(
    "https://discord.com/oauth2/authorize"
  );

  authorizeUrl.searchParams.set("client_id", env.DISCORD_CLIENT_ID);
  authorizeUrl.searchParams.set("redirect_uri", redirectUri);
  authorizeUrl.searchParams.set("response_type", "code");
  authorizeUrl.searchParams.set("scope", "identify");
  authorizeUrl.searchParams.set("state", state);

  return new Response(null, {
    status: 302,
    headers: {
      Location: authorizeUrl.href,
      "Set-Cookie":
        `discord_oauth_state=${state}; Path=/api/auth/discord/callback; HttpOnly; Secure; SameSite=Lax; Max-Age=600`
    }
  });
}
